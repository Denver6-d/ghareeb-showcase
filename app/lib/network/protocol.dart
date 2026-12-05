import 'dart:convert';

import '../models/conversation.dart';

// Dart side of docs/protocol.md. Keep it in sync with that file and server/src/protocol.ts.

// ---------- client -> server ----------

sealed class ClientMessage {
  const ClientMessage();

  Map<String, Object?> toJson();

  String encode() => jsonEncode(toJson());
}

final class AuthRequest extends ClientMessage {
  const AuthRequest(this.token);
  final String token;

  @override
  Map<String, Object?> toJson() => {'type': 'auth', 'token': token};
}

final class JoinQueueRequest extends ClientMessage {
  const JoinQueueRequest({
    required this.kind,
    required this.role,
    required this.gender,
    required this.sameGenderOnly,
  });

  final ChatKind kind;

  /// null for boredom.
  final ChatRole? role;
  final Gender gender;
  final bool sameGenderOnly;

  @override
  Map<String, Object?> toJson() => {
    'type': 'join_queue',
    'kind': kind.wire,
    if (role != null) 'role': role!.wire,
    'gender': gender.wire,
    'sameGenderOnly': sameGenderOnly,
  };
}

final class LeaveQueueRequest extends ClientMessage {
  const LeaveQueueRequest();

  @override
  Map<String, Object?> toJson() => {'type': 'leave_queue'};
}

final class SendMessageRequest extends ClientMessage {
  const SendMessageRequest({
    required this.chatId,
    required this.clientMessageId,
    required this.text,
  });

  final String chatId;
  final String clientMessageId;
  final String text;

  @override
  Map<String, Object?> toJson() => {
    'type': 'send_message',
    'chatId': chatId,
    'clientMessageId': clientMessageId,
    'text': text,
  };
}

/// "I am typing". It carries no text.
final class TypingRequest extends ClientMessage {
  const TypingRequest(this.chatId);
  final String chatId;

  @override
  Map<String, Object?> toJson() => {'type': 'typing', 'chatId': chatId};
}

final class ThankPartnerRequest extends ClientMessage {
  const ThankPartnerRequest(this.chatId);
  final String chatId;

  @override
  Map<String, Object?> toJson() => {'type': 'thank_partner', 'chatId': chatId};
}

final class EndChatRequest extends ClientMessage {
  const EndChatRequest(this.chatId);
  final String chatId;

  @override
  Map<String, Object?> toJson() => {'type': 'end_chat', 'chatId': chatId};
}

enum ReportReason {
  harassment('harassment'),
  sexual('sexual'),
  hate('hate'),
  spam('spam'),
  personalInfo('personal_info'),
  minor('minor'),
  other('other');

  const ReportReason(this.wire);
  final String wire;
}

/// One message of a report, exactly as it was received or acknowledged.
final class ReportedMessage {
  const ReportedMessage({required this.messageId, required this.text});
  final String messageId;
  final String text;

  Map<String, Object?> toJson() => {'messageId': messageId, 'text': text};
}

/// Reports the partner. The server verifies each message, so the text must be unchanged.
final class ReportRequest extends ClientMessage {
  const ReportRequest({required this.chatId, required this.reason, required this.messages});

  /// The server accepts at most this many messages in one report.
  static const maxMessages = 50;

  final String chatId;
  final ReportReason reason;

  /// Both sides of the chat, oldest first. The partner's messages are the evidence.
  final List<ReportedMessage> messages;

  @override
  Map<String, Object?> toJson() => {
    'type': 'report',
    'chatId': chatId,
    'reason': reason.wire,
    'messages': [for (final message in messages) message.toJson()],
  };
}

final class BlockPartnerRequest extends ClientMessage {
  const BlockPartnerRequest(this.chatId);
  final String chatId;

  @override
  Map<String, Object?> toJson() => {'type': 'block_partner', 'chatId': chatId};
}

/// Deletes this account for good. The server answers [AccountDeleted] and closes the socket.
final class DeleteAccountRequest extends ClientMessage {
  const DeleteAccountRequest();

  @override
  Map<String, Object?> toJson() => {'type': 'delete_account'};
}

// ---------- server -> client ----------

sealed class ServerMessage {
  const ServerMessage();
}

final class AuthOk extends ServerMessage {
  const AuthOk({this.suspended = false, this.accountId});

  /// True when the account is suspended: it cannot start new chats.
  final bool suspended;

  /// The account's own id, shown to its owner to quote when writing to support. null from a
  /// server that does not send it.
  final String? accountId;
}

/// The answer to [DeleteAccountRequest]: the account no longer exists on the server.
final class AccountDeleted extends ServerMessage {
  const AccountDeleted();
}

/// How many users are online. [online] is null when the server hides the number.
final class Presence extends ServerMessage {
  const Presence(this.online);
  final int? online;
}

final class Queued extends ServerMessage {
  const Queued();
}

final class QueueLeft extends ServerMessage {
  const QueueLeft();
}

final class Matched extends ServerMessage {
  const Matched({
    required this.chatId,
    required this.kind,
    required this.yourRole,
    required this.partnerGender,
    this.partnerThanks = 0,
  });

  final String chatId;
  final ChatKind kind;

  /// null for boredom.
  final ChatRole? yourRole;
  final Gender partnerGender;

  /// How many times the partner has been thanked.
  final int partnerThanks;
}

/// Sent after a reconnect when the chat is still alive. Same fields as [Matched].
final class ChatResumed extends ServerMessage {
  const ChatResumed({
    required this.chatId,
    required this.kind,
    required this.yourRole,
    required this.partnerGender,
    this.partnerThanks = 0,
  });

  final String chatId;
  final ChatKind kind;
  final ChatRole? yourRole;
  final Gender partnerGender;
  final int partnerThanks;
}

final class IncomingMessage extends ServerMessage {
  const IncomingMessage({
    required this.chatId,
    required this.messageId,
    required this.text,
    required this.sentAt,
  });

  final String chatId;
  final String messageId;
  final String text;
  final DateTime sentAt;
}

final class MessageAck extends ServerMessage {
  const MessageAck({
    required this.clientMessageId,
    required this.messageId,
    required this.sentAt,
  });

  final String clientMessageId;
  final String messageId;
  final DateTime sentAt;
}

final class PartnerTyping extends ServerMessage {
  const PartnerTyping(this.chatId);
  final String chatId;
}

/// The partner's connection dropped. The chat waits [graceSeconds] for them.
final class PartnerAway extends ServerMessage {
  const PartnerAway({required this.chatId, required this.graceSeconds});
  final String chatId;
  final int graceSeconds;
}

final class PartnerBack extends ServerMessage {
  const PartnerBack(this.chatId);
  final String chatId;
}

final class ThanksSent extends ServerMessage {
  const ThanksSent(this.chatId);
  final String chatId;
}

final class YouWereThanked extends ServerMessage {
  const YouWereThanked(this.chatId);
  final String chatId;
}

/// The server noticed a possible self-harm signal in a message this user sent.
/// Only the sender gets it. The app shows its help sheet.
/// How strong a self-harm signal is.
enum HelpLevel {
  /// Wishing to die, not wanting to live.
  concern,

  /// An explicit intention or plan to kill or hurt oneself.
  intent,
}

final class HelpSuggested extends ServerMessage {
  const HelpSuggested(this.chatId, {this.level = HelpLevel.concern});
  final String chatId;
  final HelpLevel level;
}

final class ReportReceived extends ServerMessage {
  const ReportReceived(this.chatId);
  final String chatId;
}

final class Blocked extends ServerMessage {
  const Blocked(this.chatId);
  final String chatId;
}

enum ChatEndReason {
  youEnded('you_ended'),
  partnerEnded('partner_ended'),
  partnerDisconnected('partner_disconnected'),

  /// I was disconnected for longer than the grace period.
  reconnectTimeout('reconnect_timeout'),

  /// My account was suspended.
  accountSuspended('account_suspended');

  const ChatEndReason(this.wire);
  final String wire;
}

final class ChatEnded extends ServerMessage {
  const ChatEnded({required this.chatId, required this.reason});

  final String chatId;
  final ChatEndReason reason;
}

final class ServerError extends ServerMessage {
  const ServerError({required this.code, this.clientMessageId});

  /// One of [ErrorCodes.all], or a code added by a newer server.
  final String code;

  /// Present only for errors caused by a send_message.
  final String? clientMessageId;
}

/// Every error code in docs/protocol.md.
abstract final class ErrorCodes {
  static const notAuthenticated = 'not_authenticated';
  static const authFailed = 'auth_failed';
  static const authTimeout = 'auth_timeout';
  static const replaced = 'replaced';
  static const alreadyAuthenticated = 'already_authenticated';
  static const invalidJson = 'invalid_json';
  static const invalidMessage = 'invalid_message';
  static const invalidRole = 'invalid_role';
  static const genderRequired = 'gender_required';
  static const alreadyInQueue = 'already_in_queue';
  static const alreadyInChat = 'already_in_chat';
  static const notInChat = 'not_in_chat';
  static const partnerAway = 'partner_away';
  static const textEmpty = 'text_empty';
  static const textTooLong = 'text_too_long';
  static const linksNotAllowed = 'links_not_allowed';
  static const rateLimited = 'rate_limited';
  static const messageBlocked = 'message_blocked';
  static const personalInfoNotAllowed = 'personal_info_not_allowed';
  static const thanksNotAllowed = 'thanks_not_allowed';
  static const alreadyThanked = 'already_thanked';
  static const thanksExpired = 'thanks_expired';
  static const alreadyReported = 'already_reported';
  static const reportExpired = 'report_expired';
  static const blockExpired = 'block_expired';
  static const accountSuspended = 'account_suspended';

  static const all = <String>[
    notAuthenticated,
    authFailed,
    authTimeout,
    replaced,
    alreadyAuthenticated,
    invalidJson,
    invalidMessage,
    invalidRole,
    genderRequired,
    alreadyInQueue,
    alreadyInChat,
    notInChat,
    partnerAway,
    textEmpty,
    textTooLong,
    linksNotAllowed,
    rateLimited,
    messageBlocked,
    personalInfoNotAllowed,
    thanksNotAllowed,
    alreadyThanked,
    thanksExpired,
    alreadyReported,
    reportExpired,
    blockExpired,
    accountSuspended,
  ];
}

/// Parses one WebSocket text frame. Returns null for anything that is not a known,
/// well-formed server message, so a newer server cannot crash an older app.
ServerMessage? parseServerMessage(String raw) {
  final Object? json;
  try {
    json = jsonDecode(raw);
  } on FormatException {
    return null;
  }
  if (json is! Map<String, dynamic>) return null;

  final chatId = json['chatId'];

  switch (json['type']) {
    case 'auth_ok':
      // `suspended` is present only when it is true.
      final accountId = json['accountId'];
      return AuthOk(
        suspended: json['suspended'] == true,
        accountId: accountId is String && accountId.isNotEmpty ? accountId : null,
      );
    case 'account_deleted':
      return const AccountDeleted();
    case 'presence':
      if (!json.containsKey('online')) return null;
      final online = json['online'];
      if (online == null) return const Presence(null);
      if (online is! int || online < 0) return null;
      return Presence(online);
    case 'queued':
      return const Queued();
    case 'queue_left':
      return const QueueLeft();
    case 'matched':
      final info = _chatInfo(json);
      if (info == null) return null;
      return Matched(
        chatId: info.chatId,
        kind: info.kind,
        yourRole: info.role,
        partnerGender: info.gender,
        partnerThanks: info.thanks,
      );
    case 'chat_resumed':
      final info = _chatInfo(json);
      if (info == null) return null;
      return ChatResumed(
        chatId: info.chatId,
        kind: info.kind,
        yourRole: info.role,
        partnerGender: info.gender,
        partnerThanks: info.thanks,
      );
    case 'message':
      final messageId = json['messageId'];
      final text = json['text'];
      final sentAt = _time(json['sentAt']);
      if (chatId is! String || messageId is! String || text is! String || sentAt == null) {
        return null;
      }
      return IncomingMessage(chatId: chatId, messageId: messageId, text: text, sentAt: sentAt);
    case 'message_ack':
      final clientMessageId = json['clientMessageId'];
      final messageId = json['messageId'];
      final sentAt = _time(json['sentAt']);
      if (clientMessageId is! String || messageId is! String || sentAt == null) return null;
      return MessageAck(clientMessageId: clientMessageId, messageId: messageId, sentAt: sentAt);
    case 'partner_typing':
      return chatId is String ? PartnerTyping(chatId) : null;
    case 'partner_away':
      final graceSeconds = json['graceSeconds'];
      if (chatId is! String || graceSeconds is! int || graceSeconds < 0) return null;
      return PartnerAway(chatId: chatId, graceSeconds: graceSeconds);
    case 'partner_back':
      return chatId is String ? PartnerBack(chatId) : null;
    case 'thanks_sent':
      return chatId is String ? ThanksSent(chatId) : null;
    case 'you_were_thanked':
      return chatId is String ? YouWereThanked(chatId) : null;
    case 'help_suggested':
      // A server without levels, or an unknown level, counts as "concern".
      return chatId is String
          ? HelpSuggested(chatId, level: json['level'] == 'intent' ? HelpLevel.intent : HelpLevel.concern)
          : null;
    case 'report_received':
      return chatId is String ? ReportReceived(chatId) : null;
    case 'blocked':
      return chatId is String ? Blocked(chatId) : null;
    case 'chat_ended':
      final reason = _endReason(json['reason']);
      if (chatId is! String || reason == null) return null;
      return ChatEnded(chatId: chatId, reason: reason);
    case 'error':
      final code = json['code'];
      final clientMessageId = json['clientMessageId'];
      if (code is! String) return null;
      return ServerError(
        code: code,
        clientMessageId: clientMessageId is String ? clientMessageId : null,
      );
    default:
      return null;
  }
}

/// The fields shared by `matched` and `chat_resumed`.
({String chatId, ChatKind kind, ChatRole? role, Gender gender, int thanks})? _chatInfo(
  Map<String, dynamic> json,
) {
  final chatId = json['chatId'];
  final kind = ChatKind.fromWire(json['kind']);
  final rawRole = json['yourRole'];
  final role = ChatRole.fromWire(rawRole);
  final partner = json['partner'];
  if (chatId is! String || kind == null || partner is! Map<String, dynamic>) return null;
  if (rawRole != null && role == null) return null;
  final gender = Gender.fromWire(partner['gender']);
  if (gender == null) return null;
  // Servers before the thanks feature did not send a count.
  final rawThanks = partner['thanks'];
  final thanks = rawThanks is int && rawThanks > 0 ? rawThanks : 0;
  return (chatId: chatId, kind: kind, role: role, gender: gender, thanks: thanks);
}

/// `sentAt` is milliseconds since the Unix epoch.
DateTime? _time(Object? value) {
  if (value is! num) return null;
  return DateTime.fromMillisecondsSinceEpoch(value.toInt(), isUtc: true);
}

ChatEndReason? _endReason(Object? value) {
  for (final reason in ChatEndReason.values) {
    if (reason.wire == value) return reason;
  }
  return null;
}
