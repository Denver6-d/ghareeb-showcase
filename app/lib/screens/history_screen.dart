import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../history/history_providers.dart';
import '../history/history_store.dart';
import '../l10n/l10n.dart';
import '../models/conversation.dart';
import '../state/clock.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import 'transcript_screen.dart';

/// 09 History: the chats saved on this phone. Nothing here is ever sent to the server.
class HistoryScreen extends ConsumerWidget {
  const HistoryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final chats = ref.watch(historyListProvider);
    final saving = ref.watch(settingsProvider.select((s) => s.saveHistory));
    final list = chats.value ?? const <ChatSummary>[];

    return SafeArea(
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(24, 24, 24, 24),
        children: [
          SizedBox(
            height: 44,
            child: Row(
              children: [
                Expanded(
                  child: Text(l10n.historyTitle, style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700)),
                ),
                if (list.isNotEmpty)
                  TextButton(
                    key: const Key('delete-all'),
                    onPressed: () => _confirmDeleteAll(context, ref),
                    style: TextButton.styleFrom(
                      foregroundColor: AppColors.danger,
                      textStyle: const TextStyle(fontFamily: appFontFamily, fontSize: 14),
                    ),
                    child: Text(l10n.deleteAll),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          _SaveToggle(value: saving, onChanged: (value) => _setSaving(context, ref, value)),
          const SizedBox(height: 12),
          const _PrivacyBanner(),
          const SizedBox(height: 16),
          if (chats.isLoading && chats.value == null)
            const SizedBox.shrink()
          else if (list.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 40),
              child: Text(
                saving ? l10n.historyEmpty : l10n.historyEmptyOff,
                key: const Key('history-empty'),
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 15, height: 1.7, color: AppColors.muted),
              ),
            )
          else
            for (final chat in list) ...[
              _ChatCard(
                chat: chat,
                onOpen: () =>
                    Navigator.of(context)
                        .push(MaterialPageRoute<void>(builder: (_) => TranscriptScreen(chatId: chat.id))),
                onDelete: () => confirmDeleteChat(context, ref, chat.id),
              ),
              const SizedBox(height: 10),
            ],
        ],
      ),
    );
  }

  Future<void> _setSaving(BuildContext context, WidgetRef ref, bool value) async {
    final l10n = context.l10n;
    final settings = ref.read(settingsProvider.notifier);
    if (value) {
      await settings.setSaveHistory(true);
      return;
    }
    // Turning saving off asks whether to also delete what is already saved.
    final choice = await showDialog<_StopChoice>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.stopSavingTitle),
        content: Text(l10n.stopSavingBody),
        actionsOverflowButtonSpacing: 4,
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            style: TextButton.styleFrom(foregroundColor: AppColors.muted),
            child: Text(l10n.cancel),
          ),
          TextButton(
            key: const Key('stop-saving-only'),
            onPressed: () => Navigator.of(context).pop(_StopChoice.keep),
            style: TextButton.styleFrom(foregroundColor: AppColors.text),
            child: Text(l10n.stopSavingOnly),
          ),
          TextButton(
            key: const Key('stop-saving-delete'),
            onPressed: () => Navigator.of(context).pop(_StopChoice.delete),
            style: TextButton.styleFrom(foregroundColor: AppColors.danger),
            child: Text(l10n.stopSavingAndDelete),
          ),
        ],
      ),
    );
    if (choice == null) return;
    await settings.setSaveHistory(false);
    if (choice == _StopChoice.delete) await ref.read(historyActionsProvider).deleteAll();
  }

  Future<void> _confirmDeleteAll(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    final confirmed = await _confirm(
      context,
      title: l10n.deleteAllTitle,
      body: l10n.deleteAllBody,
      action: l10n.deleteAll,
      key: const Key('confirm-delete-all'),
    );
    if (confirmed) await ref.read(historyActionsProvider).deleteAll();
  }
}

enum _StopChoice { keep, delete }

/// Asks before deleting one saved chat. Returns true if it was deleted.
Future<bool> confirmDeleteChat(BuildContext context, WidgetRef ref, int chatId) async {
  final l10n = context.l10n;
  final confirmed = await _confirm(
    context,
    title: l10n.deleteChatTitle,
    body: l10n.deleteChatBody,
    action: l10n.historyDelete,
    key: const Key('confirm-delete-chat'),
  );
  if (confirmed) await ref.read(historyActionsProvider).deleteChat(chatId);
  return confirmed;
}

Future<bool> _confirm(
  BuildContext context, {
  required String title,
  required String body,
  required String action,
  required Key key,
}) async {
  final l10n = context.l10n;
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: Text(body),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          style: TextButton.styleFrom(foregroundColor: AppColors.muted),
          child: Text(l10n.cancel),
        ),
        TextButton(
          key: key,
          onPressed: () => Navigator.of(context).pop(true),
          style: TextButton.styleFrom(foregroundColor: AppColors.danger),
          child: Text(action),
        ),
      ],
    ),
  );
  return confirmed == true;
}

class _SaveToggle extends StatelessWidget {
  const _SaveToggle({required this.value, required this.onChanged});

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(l10n.saveHistoryToggle, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w500)),
                const SizedBox(height: 2),
                Text(
                  value ? l10n.saveHistoryOn : l10n.saveHistoryOff,
                  style: const TextStyle(fontSize: 13, color: AppColors.muted),
                ),
              ],
            ),
          ),
          const SizedBox(width: 14),
          Switch(
            key: const Key('save-history-switch'),
            value: value,
            onChanged: onChanged,
            activeThumbColor: AppColors.onAccent,
            activeTrackColor: AppColors.accent,
            inactiveThumbColor: AppColors.dim,
            inactiveTrackColor: AppColors.surface2,
          ),
        ],
      ),
    );
  }
}

class _PrivacyBanner extends StatelessWidget {
  const _PrivacyBanner();

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: AppColors.accentTint,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.accentBorder),
      ),
      child: Row(
        children: [
          AppIcon(AppIconData.lock, size: 18, color: AppColors.accent, strokeWidth: 2),
          SizedBox(width: 10),
          Expanded(
            child: Text(
              l10n.historyPrivacy,
              style: TextStyle(fontSize: 13, height: 1.6, color: AppColors.infoText),
            ),
          ),
        ],
      ),
    );
  }
}

class _ChatCard extends ConsumerWidget {
  const _ChatCard({required this.chat, required this.onOpen, required this.onDelete});

  final ChatSummary chat;
  final VoidCallback onOpen;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final female = ref.watch(settingsProvider.select((s) => s.gender == Gender.female));
    final preview = chat.lastMessage;

    return Material(
      color: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        key: Key('history-chat-${chat.id}'),
        onTap: onOpen,
        // Long-press to delete one chat.
        onLongPress: onDelete,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  KindChip(kind: chat.kind),
                  const SizedBox(width: 8),
                  // The role takes all the width left by the chip and the date, and is cut
                  // short only when it really does not fit. The date is always shown in full.
                  Expanded(
                    child: Text(
                      l10n.historyRole(chat.kind, chat.myRole, female: female),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 13, color: AppColors.muted),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    l10n.relativeDate(chat.startedAt, ref.watch(todayProvider)),
                    style: const TextStyle(fontSize: 12, color: AppColors.dim),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                preview ?? l10n.historyNoMessages,
                // An English preview reads left to right, also in the Arabic list.
                textDirection: preview == null ? null : textDirectionOf(preview),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 15, color: preview == null ? AppColors.dim : AppColors.textSoft),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The small conversation-type chip from the design.
class KindChip extends StatelessWidget {
  const KindChip({super.key, required this.kind});

  final ChatKind kind;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
      decoration: BoxDecoration(color: AppColors.accentTint, borderRadius: BorderRadius.circular(999)),
      child: Text(
        l10n.kindName(kind),
        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.accent),
      ),
    );
  }
}
