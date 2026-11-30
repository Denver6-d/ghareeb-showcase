import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../history/history_providers.dart';
import '../history/history_store.dart';
import '../models/conversation.dart';
import '../network/connection.dart';
import '../network/protocol.dart';
import 'account.dart';
import 'clock.dart';
import 'providers.dart';
import 'settings.dart';

// PRIVACY: message text lives only in memory here. Never log it, never write it to disk.

enum SessionPhase { idle, waiting, chatting, ended }

/// Why the chat-ended screen is showing.
enum EndCause {
  youEnded,
  partnerEnded,
  partnerDisconnected,

  /// I was disconnected for longer than the server's grace period.
  reconnectTimeout,

  /// The connection was lost and the server no longer knows the chat.
  connectionLost,
}

/// What the user asked to be matched for.
class SearchRequest {
  const SearchRequest({required this.kind, required this.role, required this.sameGenderOnly});

  final ChatKind kind;
  final ChatRole? role;
  final bool sameGenderOnly;
}

enum BubbleStatus { sending, sent, failed }

class ChatBubble {
  const ChatBubble({
    required this.id,
    required this.text,
    required this.mine,
    required this.status,
    required this.sentAt,
    this.messageId,
    this.errorCode,
  });

  /// Stable key of the bubble: my clientMessageId, or the partner's messageId.
  final String id;
  final String text;
  final bool mine;
  final BubbleStatus status;

  /// When the message was sent: the server's sentAt once it is delivered. Until then (and for
  /// a message that was never delivered), the time it was written on this phone.
  final DateTime sentAt;

  /// The server's id of a delivered message: from `message` for the partner's messages,
  /// from `message_ack` for mine. null until delivered. A report needs it.
  final String? messageId;

  /// The error code of a failed message.
  final String? errorCode;

  ChatBubble copyWith({BubbleStatus? status, DateTime? sentAt, String? messageId, String? errorCode}) => ChatBubble(
    id: id,
    text: text,
    mine: mine,
    status: status ?? this.status,
    sentAt: sentAt ?? this.sentAt,
    messageId: messageId ?? this.messageId,
    errorCode: errorCode ?? this.errorCode,
  );
}

/// One delivered message of a chat, as a report needs it. Kept in memory only.
class TranscriptEntry {
  const TranscriptEntry({required this.messageId, required this.text, required this.mine});

  final String messageId;
  final String text;
  final bool mine;
}

class ActiveChat {
  const ActiveChat({
    required this.chatId,
    required this.kind,
    required this.myRole,
    required this.partnerGender,
    this.partnerThanks = 0,
    this.bubbles = const [],
    this.partnerTyping = false,
    this.partnerAwaySeconds,
    this.partnerJustBack = false,
    this.helpLevelShown,
  });

  final String chatId;
  final ChatKind kind;
  final ChatRole? myRole;
  final Gender partnerGender;

  /// How many times the partner has been thanked.
  final int partnerThanks;

  /// Oldest first.
  final List<ChatBubble> bubbles;

  /// The partner is typing (cleared 4 seconds after the last signal, or by a message).
  final bool partnerTyping;

  /// Seconds left of the partner's grace period, or null if the partner is connected.
  final int? partnerAwaySeconds;

  /// True for a few seconds after the partner came back, to show a short notice.
  final bool partnerJustBack;

  /// The level of the last help sheet shown in this chat, or null if none was shown. The sheet
  /// shows on the first help_suggested, and once more if a later one says "intent" after
  /// "concern": never more than twice per chat.
  final HelpLevel? helpLevelShown;

  /// The "help" chip in the header is shown from the first help_suggested until the chat ends.
  bool get helpAvailable => helpLevelShown != null;

  ChatRole? get partnerRole => myRole?.complement;
  bool get partnerAway => partnerAwaySeconds != null;

  /// Every delivered message, both sides, oldest first.
  List<TranscriptEntry> get transcript => [
    for (final bubble in bubbles)
      if (bubble.messageId != null && bubble.status == BubbleStatus.sent)
        TranscriptEntry(messageId: bubble.messageId!, text: bubble.text, mine: bubble.mine),
  ];

  ActiveChat copyWith({
    int? partnerThanks,
    List<ChatBubble>? bubbles,
    bool? partnerTyping,
    int? partnerAwaySeconds,
    bool partnerPresent = false,
    bool? partnerJustBack,
    HelpLevel? helpLevelShown,
  }) => ActiveChat(
    chatId: chatId,
    kind: kind,
    myRole: myRole,
    partnerGender: partnerGender,
    partnerThanks: partnerThanks ?? this.partnerThanks,
    bubbles: bubbles ?? this.bubbles,
    partnerTyping: partnerTyping ?? this.partnerTyping,
    partnerAwaySeconds: partnerPresent ? null : partnerAwaySeconds ?? this.partnerAwaySeconds,
    partnerJustBack: partnerJustBack ?? this.partnerJustBack,
    helpLevelShown: helpLevelShown ?? this.helpLevelShown,
  );
}

/// What is kept of a chat after it ended, for the thanks, report and block buttons.
class EndedChat {
  const EndedChat({
    required this.chatId,
    required this.kind,
    required this.myRole,
    required this.partnerGender,
    this.transcript = const [],
    this.actionsOpen = true,
  });

  final String chatId;
  final ChatKind kind;
  final ChatRole? myRole;
  final Gender partnerGender;

  /// The delivered messages, kept for a report. Dropped 10 minutes after the chat ended.
  final List<TranscriptEntry> transcript;

  /// False once the server's 10-minute window for reporting and blocking has passed.
  final bool actionsOpen;

  ChatRole? get partnerRole => myRole?.complement;

  /// Only the person who was helped can thank: the venter, or the seeker.
  bool get canThank => myRole == ChatRole.venter || myRole == ChatRole.seeker;

  /// The same chat after the window: no transcript, no report or block.
  EndedChat expired() => EndedChat(
    chatId: chatId,
    kind: kind,
    myRole: myRole,
    partnerGender: partnerGender,
    actionsOpen: false,
  );
}

enum ThanksStatus { idle, sending, sent, failed }

/// Where a report or a block stands.
enum ActionStatus {
  idle,
  sending,

  /// The server confirmed it (report_received, blocked).
  done,

  /// It can no longer be done for this chat (too late, or already reported).
  unavailable,
}

enum NoticeKind { error, thanked }

/// A one-off message to show the user. [id] makes two equal notices distinct events.
class Notice {
  const Notice(this.id, this.kind, [this.code = '']);
  final int id;
  final NoticeKind kind;

  /// The error code, for [NoticeKind.error].
  final String code;
}

/// A message the safety filter refused. The chat screen puts its text back in the input so
/// the user can edit it.
class BlockedDraft {
  const BlockedDraft({required this.id, required this.bubbleId, required this.text, required this.code});
  final int id;
  final String bubbleId;
  final String text;
  final String code;
}

class SessionState {
  const SessionState({
    this.phase = SessionPhase.idle,
    this.online = false,
    this.onlineCount,
    this.resuming = false,
    this.suspended = false,
    this.request,
    this.chat,
    this.endCause,
    this.endedChat,
    this.thanks = ThanksStatus.idle,
    this.thanksError,
    this.report = ActionStatus.idle,
    this.block = ActionStatus.idle,
    this.helpSignal = 0,
    this.blockedDraft,
    this.notice,
  });

  final SessionPhase phase;
  final bool online;

  /// Users online, or null when the server hides the number (or the app is offline).
  final int? onlineCount;

  /// My connection dropped during a chat and the server has not confirmed the chat yet.
  final bool resuming;

  /// The account is suspended after reports: no new chats until it is reviewed.
  final bool suspended;

  final SearchRequest? request;
  final ActiveChat? chat;
  final EndCause? endCause;
  final EndedChat? endedChat;
  final ThanksStatus thanks;

  /// The error code of a refused thank_partner.
  final String? thanksError;

  /// The report and the block of the current chat (or the one that just ended).
  final ActionStatus report;
  final ActionStatus block;

  /// Goes up by one each time the help sheet should be shown.
  final int helpSignal;
  final BlockedDraft? blockedDraft;
  final Notice? notice;

  /// The banner "your connection dropped" shows while this is true.
  bool get myConnectionLost => phase == SessionPhase.chatting && (!online || resuming);

  /// Messages can be sent only when both sides are connected. Nothing is ever queued.
  bool get canSend =>
      phase == SessionPhase.chatting && online && !resuming && chat != null && !chat!.partnerAway;

  /// Report is offered during the chat, and after it while the server's window is open.
  bool get canReport =>
      report == ActionStatus.idle &&
      (phase == SessionPhase.chatting || (phase == SessionPhase.ended && (endedChat?.actionsOpen ?? false)));

  /// Block is offered like report. A report already blocks, so it hides the block option.
  bool get canBlock =>
      block == ActionStatus.idle &&
      (report == ActionStatus.idle || report == ActionStatus.unavailable) &&
      (phase == SessionPhase.chatting || (phase == SessionPhase.ended && (endedChat?.actionsOpen ?? false)));

  SessionState _with({
    SessionPhase? phase,
    bool? online,
    int? onlineCount,
    bool clearOnlineCount = false,
    bool? resuming,
    bool? suspended,
    ActiveChat? chat,
    EndedChat? endedChat,
    ThanksStatus? thanks,
    String? thanksError,
    ActionStatus? report,
    ActionStatus? block,
    int? helpSignal,
    BlockedDraft? blockedDraft,
    Notice? notice,
  }) => SessionState(
    phase: phase ?? this.phase,
    online: online ?? this.online,
    onlineCount: clearOnlineCount ? null : onlineCount ?? this.onlineCount,
    resuming: resuming ?? this.resuming,
    suspended: suspended ?? this.suspended,
    request: request,
    chat: chat ?? this.chat,
    endCause: endCause,
    endedChat: endedChat ?? this.endedChat,
    thanks: thanks ?? this.thanks,
    thanksError: thanksError ?? this.thanksError,
    report: report ?? this.report,
    block: block ?? this.block,
    helpSignal: helpSignal ?? this.helpSignal,
    blockedDraft: blockedDraft ?? this.blockedDraft,
    notice: notice ?? this.notice,
  );
}

/// Drives the flow Home -> Waiting -> Chat -> Chat ended from the server's messages.
class SessionController extends Notifier<SessionState> {
  /// The server accepts one typing signal per 2 seconds.
  static const typingInterval = Duration(seconds: 2);

  /// The typing bubble disappears this long after the last partner_typing.
  static const typingVisibleFor = Duration(seconds: 4);

  /// How long the "partner is back" notice stays.
  static const partnerBackNoticeFor = Duration(seconds: 3);

  /// After reconnecting, the server answers at once with chat_resumed or chat_ended.
  /// If neither arrives in this time, the server no longer knows the chat.
  static const resumeAnswerTimeout = Duration(seconds: 5);

  /// The server allows thanks, report and block for this long after a chat ends. The app
  /// keeps the transcript for the same time, then drops it.
  static const afterChatWindow = Duration(minutes: 10);

  late ChatConnection _connection;

  /// Saves delivered messages to the encrypted history on this phone, when saving is ON.
  late HistoryRecorder _history;
  int _noticeCount = 0;
  int _messageCount = 0;
  int _draftCount = 0;

  /// help_suggested arrived, and the sheet waits for the message being sent to finish. Holds the
  /// level to show.
  HelpLevel? _pendingHelp;

  Timer? _typingCooldown;
  Timer? _typingHide;
  Timer? _awayTicker;
  Timer? _partnerBackHide;
  Timer? _resumeTimeout;
  Timer? _afterChat;

  @override
  SessionState build() {
    _connection = ref.watch(chatConnectionProvider);
    _history = ref.watch(historyRecorderProvider);
    final subscriptions = <StreamSubscription<void>>[
      _connection.messages.listen(_onMessage),
      _connection.status.listen(_onStatus),
    ];
    ref.onDispose(() {
      for (final subscription in subscriptions) {
        unawaited(subscription.cancel());
      }
      _cancelChatTimers();
      _afterChat?.cancel();
    });
    // Created before the first sign-in, so it hears the account id in auth_ok.
    ref.read(accountProvider);
    // The connection (and with it the account) exists only for a user who has finished the
    // welcome screens. Watching this starts the session afresh when that changes: after the
    // account was deleted the app is back on Welcome with no connection, and finishing the
    // welcome screens again connects, which creates a new account.
    if (ref.watch(settingsProvider.select((settings) => settings.onboarded))) _connection.start();
    return SessionState(online: _connection.currentStatus == ConnectionStatus.online);
  }

  // ---------- user actions ----------

  void startSearch(SearchRequest request) {
    if (state.suspended) return;
    if (state.phase == SessionPhase.waiting || state.phase == SessionPhase.chatting) return;
    _afterChat?.cancel();
    state = SessionState(
      phase: SessionPhase.waiting,
      online: state.online,
      onlineCount: state.onlineCount,
      request: request,
      helpSignal: state.helpSignal,
      notice: state.notice,
    );
    // After a "replaced" error the connection is stopped; searching starts it again.
    _connection.start();
    _sendJoin();
  }

  void cancelSearch() {
    if (state.phase != SessionPhase.waiting) return;
    _connection.send(const LeaveQueueRequest());
    _goIdle();
  }

  void sendText(String rawText) {
    final chat = state.chat;
    final text = rawText.trim();
    // Not sendable right now: the message is dropped, never kept for later.
    if (!state.canSend || chat == null || text.isEmpty) return;

    final id = 'c-${DateTime.now().microsecondsSinceEpoch}-${_messageCount++}';
    final sent = _connection.send(
      SendMessageRequest(chatId: chat.chatId, clientMessageId: id, text: text),
    );
    final bubble = ChatBubble(
      id: id,
      text: text,
      mine: true,
      status: sent ? BubbleStatus.sending : BubbleStatus.failed,
      sentAt: ref.read(nowProvider)(),
      errorCode: sent ? null : LocalErrorCodes.offline,
    );
    state = state._with(chat: chat.copyWith(bubbles: [...chat.bubbles, bubble]));
  }

  /// Removes a failed bubble, after its text went back into the input.
  void discardBubble(String id) {
    final chat = state.chat;
    if (chat == null) return;
    state = state._with(
      chat: chat.copyWith(bubbles: [for (final bubble in chat.bubbles) if (bubble.id != id) bubble]),
    );
  }

  /// Call whenever the user changes a non-empty draft. Sends at most one signal per 2 seconds.
  void userIsTyping() {
    final chat = state.chat;
    if (!state.canSend || chat == null) return;
    if (_typingCooldown?.isActive ?? false) return;
    if (_connection.send(TypingRequest(chat.chatId))) {
      _typingCooldown = Timer(typingInterval, () {});
    }
  }

  void endChat() {
    final chat = state.chat;
    if (state.phase != SessionPhase.chatting || chat == null) return;
    if (!_connection.send(EndChatRequest(chat.chatId))) {
      // Offline: leave now. If the server still has the chat when we reconnect, it sends
      // chat_resumed and we end it then (see _onChatResumed).
      _finish(EndCause.connectionLost);
    }
    // Otherwise the server answers with chat_ended (you_ended).
  }

  void thankPartner() {
    final ended = state.endedChat;
    if (state.phase != SessionPhase.ended || ended == null || !ended.canThank) return;
    if (state.thanks == ThanksStatus.sending || state.thanks == ThanksStatus.sent) return;
    if (_connection.send(ThankPartnerRequest(ended.chatId))) {
      state = state._with(thanks: ThanksStatus.sending);
    } else {
      _notifyError(LocalErrorCodes.offlineAction);
    }
  }

  /// Reports the partner with the newest 50 messages of BOTH sides. The partner's messages
  /// are the evidence: the server ignores a report without them. The server then ends the
  /// chat (chat_ended) and confirms (report_received).
  void reportPartner(ReportReason reason) {
    if (!state.canReport) return;
    final chatId = state.chat?.chatId ?? state.endedChat?.chatId;
    final transcript = state.chat?.transcript ?? state.endedChat?.transcript ?? const <TranscriptEntry>[];
    if (chatId == null) return;

    final newest = transcript.length > ReportRequest.maxMessages
        ? transcript.sublist(transcript.length - ReportRequest.maxMessages)
        : transcript;
    final sent = _connection.send(
      ReportRequest(
        chatId: chatId,
        reason: reason,
        messages: [
          for (final entry in newest) ReportedMessage(messageId: entry.messageId, text: entry.text),
        ],
      ),
    );
    if (sent) {
      state = state._with(report: ActionStatus.sending);
    } else {
      _notifyError(LocalErrorCodes.offlineAction);
    }
  }

  /// Blocks the partner. The server ends the chat (chat_ended) and confirms (blocked).
  void blockPartner() {
    if (!state.canBlock) return;
    final chatId = state.chat?.chatId ?? state.endedChat?.chatId;
    if (chatId == null) return;
    if (_connection.send(BlockPartnerRequest(chatId))) {
      state = state._with(block: ActionStatus.sending);
    } else {
      _notifyError(LocalErrorCodes.offlineAction);
    }
  }

  void backToHome() => _goIdle();

  /// The app came back to the foreground: do not wait for the reconnect backoff.
  void appResumed() => _connection.reconnectNow();

  // ---------- connection status ----------

  void _onStatus(ConnectionStatus status) {
    final online = status == ConnectionStatus.online;
    if (online == state.online) return;

    if (!online) {
      _typingCooldown?.cancel();
      // An answer to a report or block in flight will not come on this connection.
      final report = state.report == ActionStatus.sending ? ActionStatus.idle : state.report;
      final block = state.block == ActionStatus.sending ? ActionStatus.idle : state.block;
      final chat = state.chat;
      if (state.phase == SessionPhase.chatting && chat != null) {
        // Stay in the chat and try to come back. Whatever was still being sent is lost:
        // it is marked as failed and never re-sent automatically.
        _typingHide?.cancel();
        _awayTicker?.cancel();
        _partnerBackHide?.cancel();
        state = state._with(
          online: false,
          clearOnlineCount: true,
          resuming: true,
          report: report,
          block: block,
          chat: chat.copyWith(
            bubbles: [
              for (final bubble in chat.bubbles)
                bubble.status == BubbleStatus.sending
                    ? bubble.copyWith(status: BubbleStatus.failed, errorCode: LocalErrorCodes.offline)
                    : bubble,
            ],
            partnerTyping: false,
            partnerPresent: true,
            partnerJustBack: false,
          ),
        );
        _maybeShowHelp();
      } else {
        state = state._with(online: false, clearOnlineCount: true, report: report, block: block);
      }
      return;
    }

    state = state._with(online: true);
    if (state.phase == SessionPhase.waiting) {
      // The server dropped our queue entry with the old socket: join again.
      _sendJoin();
    } else if (state.phase == SessionPhase.chatting && state.resuming) {
      // The server now sends chat_resumed or chat_ended. Silence means it forgot the chat.
      _resumeTimeout?.cancel();
      _resumeTimeout = Timer(resumeAnswerTimeout, () {
        if (state.phase == SessionPhase.chatting && state.resuming) {
          _finish(EndCause.connectionLost);
        }
      });
    }
  }

  // ---------- server messages ----------

  void _onMessage(ServerMessage message) {
    switch (message) {
      case Queued() || QueueLeft():
        break;
      case AccountDeleted():
        // Handled by AccountController: it wipes this phone and the app returns to Welcome.
        break;
      case AuthOk():
        if (message.suspended) {
          _suspend();
        } else if (state.suspended) {
          // The suspension was lifted.
          state = state._with(suspended: false);
        }
      case Presence():
        state = message.online == null
            ? state._with(clearOnlineCount: true)
            : state._with(onlineCount: message.online);
      case Matched():
        _onMatched(message);
      case ChatResumed():
        _onChatResumed(message);
      case IncomingMessage():
        final chat = _currentChat(message.chatId);
        if (chat == null) return;
        _typingHide?.cancel();
        final bubble = ChatBubble(
          id: message.messageId,
          text: message.text,
          mine: false,
          status: BubbleStatus.sent,
          sentAt: message.sentAt,
          messageId: message.messageId,
        );
        state = state._with(
          chat: chat.copyWith(bubbles: [...chat.bubbles, bubble], partnerTyping: false),
        );
        _history.messageDelivered(
          serverChatId: chat.chatId,
          messageId: message.messageId,
          mine: false,
          text: message.text,
          sentAt: message.sentAt,
        );
      case MessageAck():
        final chat = state.chat;
        final acked = chat?.bubbles.where((b) => b.id == message.clientMessageId).firstOrNull;
        if (chat != null && acked != null && acked.status == BubbleStatus.sending) {
          // Delivered: only now is my message saved. Refused or unsent ones never are.
          _history.messageDelivered(
            serverChatId: chat.chatId,
            messageId: message.messageId,
            mine: true,
            text: acked.text,
            sentAt: message.sentAt,
          );
        }
        // The ack carries the server's id of my message: a report needs it.
        _updateBubble(
          message.clientMessageId,
          (b) => b.copyWith(status: BubbleStatus.sent, sentAt: message.sentAt, messageId: message.messageId),
        );
        _maybeShowHelp();
      case PartnerTyping():
        final chat = _currentChat(message.chatId);
        if (chat == null) return;
        if (!chat.partnerTyping) state = state._with(chat: chat.copyWith(partnerTyping: true));
        _typingHide?.cancel();
        _typingHide = Timer(typingVisibleFor, () {
          final current = state.chat;
          if (current != null && current.partnerTyping) {
            state = state._with(chat: current.copyWith(partnerTyping: false));
          }
        });
      case PartnerAway():
        _onPartnerAway(message);
      case PartnerBack():
        _onPartnerBack(message);
      case ThanksSent():
        if (state.endedChat?.chatId == message.chatId) {
          state = state._with(thanks: ThanksStatus.sent);
        }
      case YouWereThanked():
        state = state._with(notice: Notice(++_noticeCount, NoticeKind.thanked));
      case HelpSuggested():
        final chat = _currentChat(message.chatId);
        if (chat == null) return;
        final shown = chat.helpLevelShown;
        // Shown for intent already, or concern again: nothing new to say.
        if (shown == HelpLevel.intent) return;
        if (shown == HelpLevel.concern && message.level == HelpLevel.concern) return;
        // Two signals before the sheet could show: one sheet, at the stronger level.
        _pendingHelp = _pendingHelp == HelpLevel.intent ? HelpLevel.intent : message.level;
        _maybeShowHelp();
      case ReportReceived():
        if (_isThisChat(message.chatId)) state = state._with(report: ActionStatus.done);
      case Blocked():
        if (_isThisChat(message.chatId)) state = state._with(block: ActionStatus.done);
      case ChatEnded():
        if (_currentChat(message.chatId) == null) return;
        if (message.reason == ChatEndReason.accountSuspended) {
          _suspend();
          return;
        }
        _finish(switch (message.reason) {
          ChatEndReason.youEnded => EndCause.youEnded,
          ChatEndReason.partnerEnded => EndCause.partnerEnded,
          ChatEndReason.partnerDisconnected => EndCause.partnerDisconnected,
          ChatEndReason.reconnectTimeout => EndCause.reconnectTimeout,
          ChatEndReason.accountSuspended => EndCause.partnerEnded,
        });
      case ServerError():
        _onError(message);
    }
  }

  void _onMatched(Matched message) {
    if (state.phase != SessionPhase.waiting) {
      // A match that arrived after the user cancelled: leave it so the partner is not stuck.
      _connection.send(EndChatRequest(message.chatId));
      return;
    }
    _pendingHelp = null;
    state = SessionState(
      phase: SessionPhase.chatting,
      online: state.online,
      onlineCount: state.onlineCount,
      request: state.request,
      helpSignal: state.helpSignal,
      notice: state.notice,
      chat: ActiveChat(
        chatId: message.chatId,
        kind: message.kind,
        myRole: message.yourRole,
        partnerGender: message.partnerGender,
        partnerThanks: message.partnerThanks,
      ),
    );
    _history.chatStarted(
      serverChatId: message.chatId,
      kind: message.kind,
      myRole: message.yourRole,
      partnerGender: message.partnerGender,
      at: DateTime.now(),
    );
  }

  void _onChatResumed(ChatResumed message) {
    final chat = _currentChat(message.chatId);
    if (chat == null) {
      // The server kept a chat this app has already left (the user ended it while
      // offline, or the app was restarted). End it so the partner is not left waiting.
      _connection.send(EndChatRequest(message.chatId));
      return;
    }
    _resumeTimeout?.cancel();
    state = state._with(
      resuming: false,
      chat: chat.copyWith(partnerThanks: message.partnerThanks, partnerPresent: true),
    );
  }

  void _onPartnerAway(PartnerAway message) {
    final chat = _currentChat(message.chatId);
    if (chat == null) return;
    _typingHide?.cancel();
    _partnerBackHide?.cancel();
    _awayTicker?.cancel();
    state = state._with(
      chat: chat.copyWith(
        partnerAwaySeconds: message.graceSeconds,
        partnerTyping: false,
        partnerJustBack: false,
      ),
    );
    // A live countdown. At zero it stays there until the server ends the chat.
    _awayTicker = Timer.periodic(const Duration(seconds: 1), (timer) {
      final current = state.chat;
      final left = current?.partnerAwaySeconds;
      if (current == null || left == null || left <= 0) {
        timer.cancel();
        return;
      }
      state = state._with(chat: current.copyWith(partnerAwaySeconds: left - 1));
    });
  }

  void _onPartnerBack(PartnerBack message) {
    final chat = _currentChat(message.chatId);
    if (chat == null) return;
    _awayTicker?.cancel();
    _partnerBackHide?.cancel();
    state = state._with(chat: chat.copyWith(partnerPresent: true, partnerJustBack: true));
    _partnerBackHide = Timer(partnerBackNoticeFor, () {
      final current = state.chat;
      if (current != null && current.partnerJustBack) {
        state = state._with(chat: current.copyWith(partnerJustBack: false));
      }
    });
  }

  void _onError(ServerError error) {
    final clientMessageId = error.clientMessageId;
    if (clientMessageId != null) {
      // The message was not relayed: mark its bubble and show why under it.
      final refused = state.chat?.bubbles.where((b) => b.id == clientMessageId).firstOrNull;
      _updateBubble(
        clientMessageId,
        (b) => b.copyWith(status: BubbleStatus.failed, errorCode: error.code),
      );
      // Refused by the safety filter: the chat screen gives the text back to the user to edit.
      if (refused != null &&
          (error.code == ErrorCodes.messageBlocked || error.code == ErrorCodes.personalInfoNotAllowed)) {
        state = state._with(
          blockedDraft: BlockedDraft(
            id: ++_draftCount,
            bubbleId: refused.id,
            text: refused.text,
            code: error.code,
          ),
        );
      }
      _maybeShowHelp();
      return;
    }

    switch (error.code) {
      case ErrorCodes.alreadyInQueue:
        // Harmless: happens when join_queue is sent again after a reconnect.
        return;
      case ErrorCodes.accountSuspended:
        // join_queue was refused: the calm full screen explains, no passing notice.
        _suspend();
        return;
      case ErrorCodes.thanksNotAllowed || ErrorCodes.alreadyThanked || ErrorCodes.thanksExpired:
        if (state.phase == SessionPhase.ended && state.thanks == ThanksStatus.sending) {
          // Shown next to the thanks button instead of as a passing notice.
          state = state._with(thanks: ThanksStatus.failed, thanksError: error.code);
          return;
        }
      case ErrorCodes.reportExpired || ErrorCodes.alreadyReported:
        // Reporting this chat is no longer possible: hide the option.
        state = state._with(report: ActionStatus.unavailable);
      case ErrorCodes.blockExpired:
        state = state._with(block: ActionStatus.unavailable);
      case ErrorCodes.rateLimited:
        if (state.report == ActionStatus.sending) {
          // The daily limit of reports. It can be tried again later.
          state = state._with(report: ActionStatus.idle);
          _notifyError(LocalErrorCodes.reportLimit);
          return;
        }
      case ErrorCodes.genderRequired || ErrorCodes.invalidRole || ErrorCodes.alreadyInChat:
        if (state.phase == SessionPhase.waiting) _goIdle();
      case ErrorCodes.notInChat:
        if (state.phase == SessionPhase.chatting) {
          _finish(EndCause.partnerDisconnected);
          return;
        }
        // A reply to an end_chat for a chat the server had already closed: nothing to show.
        return;
      case ErrorCodes.replaced:
        if (state.phase == SessionPhase.waiting) _goIdle();
    }
    _notifyError(error.code);
  }

  // ---------- helpers ----------

  /// The active chat, if the app is in one and it has this id.
  ActiveChat? _currentChat(String chatId) {
    final chat = state.chat;
    if (state.phase != SessionPhase.chatting || chat == null || chat.chatId != chatId) return null;
    return chat;
  }

  /// True for the chat the user is in, or the one on the chat-ended screen.
  bool _isThisChat(String chatId) =>
      state.chat?.chatId == chatId || (state.phase == SessionPhase.ended && state.endedChat?.chatId == chatId);

  /// Shows the help sheet once the message being sent has finished.
  void _maybeShowHelp() {
    final chat = state.chat;
    final level = _pendingHelp;
    if (level == null || chat == null || state.phase != SessionPhase.chatting) return;
    if (chat.bubbles.any((bubble) => bubble.status == BubbleStatus.sending)) return;
    _pendingHelp = null;
    state = state._with(chat: chat.copyWith(helpLevelShown: level), helpSignal: state.helpSignal + 1);
  }

  /// The account is suspended: leave everything and show the suspension screen.
  void _suspend() {
    final chat = state.chat;
    if (chat != null) {
      _history.chatEnded(serverChatId: chat.chatId, reason: HistoryEndReason.suspended, at: DateTime.now());
    }
    _cancelChatTimers();
    _afterChat?.cancel();
    state = SessionState(
      online: state.online,
      onlineCount: state.onlineCount,
      suspended: true,
      helpSignal: state.helpSignal,
      notice: state.notice,
    );
  }

  void _sendJoin() {
    final request = state.request;
    if (request == null) return;
    _connection.send(
      JoinQueueRequest(
        kind: request.kind,
        role: request.role,
        gender: ref.read(settingsProvider).effectiveGender,
        sameGenderOnly: request.sameGenderOnly,
      ),
    );
  }

  void _goIdle() {
    _cancelChatTimers();
    // Leaving the chat-ended screen drops the transcript.
    _afterChat?.cancel();
    state = SessionState(
      online: state.online,
      onlineCount: state.onlineCount,
      suspended: state.suspended,
      helpSignal: state.helpSignal,
      notice: state.notice,
    );
  }

  void _finish(EndCause cause) {
    final chat = state.chat;
    if (chat != null) {
      _history.chatEnded(
        serverChatId: chat.chatId,
        reason: switch (cause) {
          EndCause.youEnded => HistoryEndReason.youEnded,
          EndCause.partnerEnded => HistoryEndReason.partnerEnded,
          EndCause.partnerDisconnected => HistoryEndReason.partnerDisconnected,
          EndCause.reconnectTimeout => HistoryEndReason.reconnectTimeout,
          EndCause.connectionLost => HistoryEndReason.connectionLost,
        },
        at: DateTime.now(),
      );
    }
    _cancelChatTimers();
    state = SessionState(
      phase: SessionPhase.ended,
      online: state.online,
      onlineCount: state.onlineCount,
      request: state.request,
      endCause: cause,
      endedChat: chat == null
          ? null
          : EndedChat(
              chatId: chat.chatId,
              kind: chat.kind,
              myRole: chat.myRole,
              partnerGender: chat.partnerGender,
              transcript: chat.transcript,
            ),
      // A report or block sent just before the chat ended is still waiting for its answer.
      report: state.report,
      block: state.block,
      helpSignal: state.helpSignal,
      notice: state.notice,
    );
    // After the server's window, drop the transcript and stop offering report and block.
    _afterChat?.cancel();
    _afterChat = Timer(afterChatWindow, () {
      final ended = state.endedChat;
      if (state.phase == SessionPhase.ended && ended != null) {
        state = state._with(endedChat: ended.expired());
      }
    });
  }

  void _cancelChatTimers() {
    _pendingHelp = null;
    _typingCooldown?.cancel();
    _typingHide?.cancel();
    _awayTicker?.cancel();
    _partnerBackHide?.cancel();
    _resumeTimeout?.cancel();
  }

  void _updateBubble(String id, ChatBubble Function(ChatBubble) change) {
    final chat = state.chat;
    if (chat == null) return;
    state = state._with(
      chat: chat.copyWith(
        bubbles: [for (final bubble in chat.bubbles) bubble.id == id ? change(bubble) : bubble],
      ),
    );
  }

  void _notifyError(String code) {
    state = state._with(notice: Notice(++_noticeCount, NoticeKind.error, code));
  }
}

/// Error codes produced by the app itself, shown the same way as server codes.
abstract final class LocalErrorCodes {
  /// A message could not be sent because the connection is down.
  static const offline = 'local_offline';

  /// Another action (thanking, reporting, blocking) could not be sent: the connection is down.
  static const offlineAction = 'local_offline_action';

  /// The server's daily limit of reports was reached.
  static const reportLimit = 'local_report_limit';
}

final sessionProvider = NotifierProvider<SessionController, SessionState>(SessionController.new);
