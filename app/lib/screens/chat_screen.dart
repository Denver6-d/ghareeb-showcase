import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../models/conversation.dart';
import '../state/clock.dart';
import '../state/session.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/message_bubble.dart';
import 'help_sheet.dart';
import 'report_sheet.dart';

/// The server accepts 1 to 1000 characters per message.
const maxMessageLength = 1000;

/// 06 Chat: the live conversation.
class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key});

  @override
  ConsumerState<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends ConsumerState<ChatScreen> {
  final _input = TextEditingController();
  String _lastText = '';
  bool _hasText = false;

  /// Why the text now in the input was refused (message_blocked, personal_info_not_allowed).
  /// Shown above the input until the user edits the text.
  String? _inputError;

  @override
  void initState() {
    super.initState();
    _input.addListener(_onInputChanged);
  }

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  void _onInputChanged() {
    final text = _input.text;
    if (text == _lastText) return; // Only the cursor moved.
    _lastText = text;
    final hasText = text.trim().isNotEmpty;
    // Tell the partner we are typing. The controller limits this to once per 2 seconds.
    if (hasText) ref.read(sessionProvider.notifier).userIsTyping();
    if (hasText != _hasText || _inputError != null) {
      setState(() {
        _hasText = hasText;
        // The user is editing the refused text: the explanation has done its job.
        _inputError = null;
      });
    }
  }

  /// The safety filter refused a message. Its text goes back into the input so the user can
  /// edit it, with the reason above. If the user has already typed something else, that is
  /// left alone and the refused message stays in the list with the reason under it.
  void _restoreBlockedDraft(BlockedDraft draft) {
    if (_input.text.trim().isNotEmpty) return;
    // Set _lastText first, so putting the text back is not taken for typing.
    _lastText = draft.text;
    _input.value = TextEditingValue(
      text: draft.text,
      selection: TextSelection.collapsed(offset: draft.text.length),
    );
    ref.read(sessionProvider.notifier).discardBubble(draft.bubbleId);
    setState(() {
      _hasText = true;
      _inputError = context.l10n.error(draft.code);
    });
  }

  Future<void> _openOptions() async {
    final session = ref.read(sessionProvider);
    final option = await showChatOptionsSheet(
      context,
      canReport: session.canReport,
      canBlock: session.canBlock,
    );
    if (!mounted || option == null) return;
    switch (option) {
      case ChatOption.report:
        await startReport(context, ref);
      case ChatOption.block:
        await startBlock(context, ref, inChat: true);
    }
  }

  void _send() {
    // While either side is disconnected nothing is sent, and nothing is kept to send later:
    // the draft simply stays in the input.
    if (!_hasText || !ref.read(sessionProvider).canSend) return;
    ref.read(sessionProvider.notifier).sendText(_input.text);
    _input.clear();
  }

  Future<void> _confirmEnd() async {
    final l10n = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.endDialogTitle),
        content: Text(l10n.endDialogBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            style: TextButton.styleFrom(foregroundColor: AppColors.muted),
            child: Text(l10n.cancel),
          ),
          TextButton(
            key: const Key('confirm-end'),
            onPressed: () => Navigator.of(context).pop(true),
            style: TextButton.styleFrom(foregroundColor: AppColors.danger),
            child: Text(l10n.end),
          ),
        ],
      ),
    );
    if (confirmed == true) ref.read(sessionProvider.notifier).endChat();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    // The help sheet: for this user only, after their message has been sent, once per chat.
    ref.listen(sessionProvider.select((s) => s.helpSignal), (previous, next) {
      if (next > (previous ?? 0)) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) showHelpSheet(context);
        });
      }
    });
    ref.listen(sessionProvider.select((s) => s.blockedDraft), (_, draft) {
      if (draft != null) _restoreBlockedDraft(draft);
    });

    final session = ref.watch(sessionProvider);
    final chat = session.chat;
    if (chat == null) return const Scaffold();

    // A date chip before the first message and wherever the day changes. Watching "today"
    // turns "Today" into "Yesterday" at midnight, and the next message gets a new "Today".
    final today = ref.watch(todayProvider);
    // Newest first, because the list is reversed so it stays pinned to the bottom.
    final items = ChatTimeline.build(chat.bubbles, (bubble) => bubble.sentAt).reversed.toList();
    final typingRows = chat.partnerTyping ? 1 : 0;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _confirmEnd();
      },
      child: Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              _Header(
                chat: chat,
                onEnd: _confirmEnd,
                onOptions: session.canReport || session.canBlock ? _openOptions : null,
              ),
              // Visible to this user only, from the first help_suggested until the chat ends.
              if (chat.helpAvailable) _HelpStrip(onTap: () => showHelpSheet(context)),
              _Banner(session: session),
              Expanded(
                child: ListView.separated(
                  reverse: true,
                  padding: const EdgeInsets.all(16),
                  itemCount: typingRows + items.length + 1,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (context, index) {
                    if (index < typingRows) return _TypingBubble(gender: chat.partnerGender);
                    final itemIndex = index - typingRows;
                    if (itemIndex == items.length) return NoticeChip(l10n.chatIntro(chat.partnerGender));
                    return switch (items[itemIndex]) {
                      DateItem(:final day) => NoticeChip(
                        l10n.chatDate(day, today),
                        key: ValueKey('date-chip-${day.toIso8601String()}'),
                      ),
                      MessageItem(:final message) => _Bubble(message),
                    };
                  },
                ),
              ),
              _InputBar(
                controller: _input,
                canSend: _hasText && session.canSend,
                onSend: _send,
                error: _inputError,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.chat, required this.onEnd, required this.onOptions});

  final ActiveChat chat;
  final VoidCallback onEnd;

  /// Opens the report and block menu. null hides the button.
  final VoidCallback? onOptions;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final (icon, tint, color) = switch (chat.partnerGender) {
      Gender.male => (AppIconData.male, AppColors.maleTint, AppColors.male),
      Gender.female => (AppIconData.female, AppColors.femaleTint, AppColors.female),
      Gender.unspecified => (AppIconData.neutral, AppColors.surface2, AppColors.muted),
    };
    // The "helped N people" badge belongs to helpers only, and only once they have thanks.
    final partnerRole = chat.partnerRole;
    final showBadge =
        (partnerRole == ChatRole.listener || partnerRole == ChatRole.giver) && chat.partnerThanks > 0;

    return Container(
      key: const Key('chat-header'),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: AppColors.surface2)),
      ),
      child: Row(
        children: [
          IconTile(icon, size: 44, radius: 22, circle: true, background: tint, color: color, iconSize: 22),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  l10n.partnerTitle(chat.kind, chat.partnerRole, chat.partnerGender),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                ),
                if (showBadge)
                  Row(
                    key: const Key('helped-badge'),
                    children: [
                      const AppIcon(AppIconData.heart, size: 13, color: AppColors.accent, strokeWidth: 2),
                      const SizedBox(width: 4),
                      Flexible(
                        child: Text(
                          l10n.helpedCount(chat.partnerThanks, chat.partnerGender),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12, color: AppColors.muted),
                        ),
                      ),
                    ],
                  ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          SizedBox(
            height: 36,
            child: OutlinedButton(
              key: const Key('end-chat'),
              onPressed: onEnd,
              style: OutlinedButton.styleFrom(
                foregroundColor: AppColors.text,
                side: const BorderSide(color: AppColors.outline),
                padding: const EdgeInsets.symmetric(horizontal: 12),
                shape: const StadiumBorder(),
                textStyle: const TextStyle(fontFamily: appFontFamily, fontSize: 14),
              ),
              child: Text(l10n.end),
            ),
          ),
          if (onOptions != null)
            Semantics(
              button: true,
              label: l10n.moreOptions,
              child: InkWell(
                key: const Key('chat-options'),
                borderRadius: BorderRadius.circular(12),
                onTap: onOptions,
                // At least 44x44, the smallest comfortable tap area.
                child: const SizedBox(
                  width: 44,
                  height: 44,
                  child: Center(child: AppIcon(AppIconData.dots, size: 22, color: AppColors.textSoft)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// The strip under the header: my connection dropped, the partner is away (with a live
/// countdown), or the partner just came back. Empty when everything is normal.
class _Banner extends StatelessWidget {
  const _Banner({required this.session});

  final SessionState session;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final chat = session.chat;
    final Widget? content;
    Color background = AppColors.surface;

    if (session.myConnectionLost) {
      content = _BannerText(l10n.myConnectionLost, color: AppColors.danger);
    } else if (chat != null && chat.partnerAway) {
      content = Row(
        children: [
          Expanded(child: _BannerText(l10n.partnerAway, color: AppColors.textSoft)),
          const SizedBox(width: 12),
          Text(
            l10n.secondsLeft(chat.partnerAwaySeconds ?? 0),
            key: const Key('away-countdown'),
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.accent,
              fontFeatures: [FontFeature.tabularFigures()],
            ),
          ),
        ],
      );
    } else if (chat != null && chat.partnerJustBack) {
      background = AppColors.accentTint;
      content = _BannerText(l10n.partnerBack, color: AppColors.accent);
    } else {
      content = null;
    }

    if (content == null) return const SizedBox.shrink();
    return Semantics(
      liveRegion: true,
      child: Container(
        key: const Key('chat-banner'),
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          color: background,
          border: const Border(bottom: BorderSide(color: AppColors.surface2)),
        ),
        child: content,
      ),
    );
  }
}

class _BannerText extends StatelessWidget {
  const _BannerText(this.text, {required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Text(text, style: TextStyle(fontSize: 13, height: 1.6, color: color));
  }
}

/// The "partner is typing" bubble from the design: three dots and a word, on the partner's side.
class _TypingBubble extends StatelessWidget {
  const _TypingBubble({required this.gender});

  final Gender gender;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    Widget dot() => Container(
      width: 6,
      height: 6,
      decoration: const BoxDecoration(color: AppColors.dim, shape: BoxShape.circle),
    );

    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: Container(
        key: const Key('typing-bubble'),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(18)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            dot(),
            const SizedBox(width: 4),
            dot(),
            const SizedBox(width: 4),
            dot(),
            const SizedBox(width: 8),
            Text(l10n.partnerTyping(gender), style: const TextStyle(fontSize: 13, color: AppColors.muted)),
          ],
        ),
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble(this.bubble);

  final ChatBubble bubble;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return MessageBubble(
      text: bubble.text,
      mine: bubble.mine,
      time: l10n.messageTime(bubble.sentAt),
      dimmed: bubble.status != BubbleStatus.sent,
      errorText: bubble.status == BubbleStatus.failed ? l10n.error(bubble.errorCode ?? '') : null,
    );
  }
}

class _InputBar extends StatelessWidget {
  const _InputBar({
    required this.controller,
    required this.canSend,
    required this.onSend,
    required this.error,
  });

  final TextEditingController controller;
  final bool canSend;
  final VoidCallback onSend;

  /// Why the text in the input was refused, or null.
  final String? error;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
      decoration: const BoxDecoration(
        border: Border(top: BorderSide(color: AppColors.surface2)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8, left: 4, right: 4),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  error!,
                  key: const Key('input-error'),
                  style: const TextStyle(fontSize: 13, height: 1.6, color: AppColors.danger),
                ),
              ),
            ),
          _inputRow(context.l10n),
        ],
      ),
    );
  }

  Widget _inputRow(AppLocalizations l10n) {
    const fieldBorder = OutlineInputBorder(
      borderRadius: BorderRadius.all(Radius.circular(24)),
      borderSide: BorderSide(color: AppColors.border),
    );

    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Expanded(
          child: Semantics(
            label: l10n.messageLabel,
            // The text takes the direction of its first letter, like the bubbles. Empty, it
            // follows the app language, so the hint reads naturally.
            child: ValueListenableBuilder<TextEditingValue>(
              valueListenable: controller,
              builder: (context, value, field) => TextField(
                key: const Key('message-input'),
                textDirection: textDirectionOf(value.text),
                controller: controller,
                minLines: 1,
                maxLines: 4,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => onSend(),
                inputFormatters: [LengthLimitingTextInputFormatter(maxMessageLength)],
                style: const TextStyle(fontSize: 15, height: 1.5, color: AppColors.text),
                cursorColor: AppColors.accent,
                decoration: InputDecoration(
                  hintText: l10n.messageHint,
                  hintStyle: TextStyle(fontSize: 15, color: AppColors.dim),
                  filled: true,
                  fillColor: AppColors.surface,
                  isDense: true,
                  contentPadding: EdgeInsets.symmetric(horizontal: 18, vertical: 13),
                  border: fieldBorder,
                  enabledBorder: fieldBorder,
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.all(Radius.circular(24)),
                    borderSide: BorderSide(color: AppColors.accent),
                  ),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(width: 10),
        Semantics(
          button: true,
          enabled: canSend,
          label: l10n.send,
          child: Material(
            color: canSend ? AppColors.accent : AppColors.surface2,
            shape: const CircleBorder(),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              key: const Key('send'),
              onTap: canSend ? onSend : null,
              child: SizedBox(
                width: 48,
                height: 48,
                child: Center(
                  child: AppIcon(
                    AppIconData.send,
                    size: 22,
                    color: canSend ? AppColors.onAccent : AppColors.dim,
                    strokeWidth: 2,
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// A slim strip directly under the header that reopens the help sheet. It is part of this user's
/// screen only: nothing about it is ever sent to the server or shown to the partner.
class _HelpStrip extends StatelessWidget {
  const _HelpStrip({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Semantics(
      button: true,
      label: l10n.helpChip,
      excludeSemantics: true,
      child: Material(
        color: AppColors.accentTint,
        child: InkWell(
          key: const Key('help-strip'),
          onTap: onTap,
          child: Container(
            height: 44,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            decoration: const BoxDecoration(
              border: Border(bottom: BorderSide(color: AppColors.accentBorder)),
            ),
            child: Row(
              children: [
                const AppIcon(AppIconData.heart, size: 16, color: AppColors.accent, strokeWidth: 2),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.helpChip,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w500,
                      color: AppColors.accent,
                    ),
                  ),
                ),
                const AppIcon(AppIconData.forward, size: 18, color: AppColors.accent, strokeWidth: 2),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
