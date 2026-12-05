import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../history/history_providers.dart';
import '../l10n/l10n.dart';
import '../models/conversation.dart';
import '../state/clock.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/message_bubble.dart';
import 'history_screen.dart';

/// A saved chat, read-only: the same bubbles as the chat screen, with no input, no report and
/// no block. It only reads from the encrypted history on this phone.
class TranscriptScreen extends ConsumerWidget {
  const TranscriptScreen({super.key, required this.chatId});

  final int chatId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final data = ref.watch(historyChatProvider(chatId)).value;
    final chat = data?.$1;
    final messages = data?.$2 ?? const [];
    final female = ref.watch(settingsProvider.select((s) => s.gender == Gender.female));
    final today = ref.watch(todayProvider);
    // A date chip before the first message and wherever the day changes. Newest first, because
    // the list is reversed so it opens at the end of the chat.
    final items = ChatTimeline.build(messages, (message) => message.sentAt).reversed.toList();

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              decoration: const BoxDecoration(
                border: Border(bottom: BorderSide(color: AppColors.surface2)),
              ),
              child: Row(
                children: [
                  Semantics(
                    button: true,
                    label: l10n.back,
                    child: InkWell(
                      key: const Key('transcript-back'),
                      borderRadius: BorderRadius.circular(14),
                      onTap: () => Navigator.of(context).pop(),
                      child: const IconTile(
                        AppIconData.back,
                        size: 44,
                        radius: 14,
                        background: AppColors.surface,
                        color: AppColors.text,
                        iconSize: 20,
                        strokeWidth: 2,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  if (chat != null)
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              KindChip(kind: chat.kind),
                              const SizedBox(width: 8),
                              Text(
                                l10n.relativeDate(chat.startedAt, today),
                                style: const TextStyle(fontSize: 12, color: AppColors.dim),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            l10n.historyRole(chat.kind, chat.myRole, female: female),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 13, color: AppColors.muted),
                          ),
                        ],
                      ),
                    )
                  else
                    const Spacer(),
                  if (chat != null)
                    Semantics(
                      button: true,
                      label: l10n.historyDeleteChat,
                      child: InkWell(
                        key: const Key('transcript-delete'),
                        borderRadius: BorderRadius.circular(12),
                        onTap: () async {
                          if (await confirmDeleteChat(context, ref, chatId) && context.mounted) {
                            Navigator.of(context).pop();
                          }
                        },
                        child: const SizedBox(
                          width: 44,
                          height: 44,
                          child: Center(
                            child: AppIcon(
                              AppIconData.trash,
                              size: 20,
                              color: AppColors.danger,
                              strokeWidth: 2,
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              child: ListView.separated(
                key: const Key('transcript-list'),
                reverse: true,
                padding: const EdgeInsets.all(16),
                itemCount: items.length,
                separatorBuilder: (_, _) => const SizedBox(height: 10),
                itemBuilder: (context, index) => switch (items[index]) {
                  DateItem(:final day) => NoticeChip(
                    l10n.chatDate(day, today),
                    key: ValueKey('date-chip-${day.toIso8601String()}'),
                  ),
                  MessageItem(:final message) => MessageBubble(
                    text: message.text,
                    mine: message.mine,
                    time: l10n.messageTime(message.sentAt),
                  ),
                },
              ),
            ),
            // The privacy line instead of an input: this chat is only stored here.
            Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
              decoration: const BoxDecoration(
                border: Border(top: BorderSide(color: AppColors.surface2)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  AppIcon(AppIconData.lock, size: 14, color: AppColors.dim, strokeWidth: 2),
                  SizedBox(width: 8),
                  Flexible(
                    child: Text(l10n.historyPrivacy, style: TextStyle(fontSize: 12, color: AppColors.dim)),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
