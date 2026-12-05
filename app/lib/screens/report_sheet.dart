import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../network/protocol.dart';
import '../state/session.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';

// Report and block: the options menu of the chat screen, the report sheet with its reasons,
// and the block confirmation. Used from the chat screen and from the chat-ended screen.

enum ChatOption { report, block }

/// The frame shared by the bottom sheets: rounded top, handle, scrollable content.
class SheetFrame extends StatelessWidget {
  const SheetFrame({super.key, required this.children, this.crossAxisAlignment = CrossAxisAlignment.stretch});

  final List<Widget> children;
  final CrossAxisAlignment crossAxisAlignment;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
        border: Border(top: BorderSide(color: AppColors.border)),
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 12, 24, 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: crossAxisAlignment,
            children: [
              Center(
                child: Container(
                  width: 44,
                  height: 5,
                  decoration: BoxDecoration(color: AppColors.outline, borderRadius: BorderRadius.circular(3)),
                ),
              ),
              ...children,
            ],
          ),
        ),
      ),
    );
  }
}

Future<T?> _showSheet<T>(BuildContext context, Widget sheet) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    barrierColor: AppColors.scrim,
    builder: (_) => sheet,
  );
}

/// The options menu behind the three dots of the chat header: report, or block. Styled like the
/// role sheet: one rounded card per option, each with a tinted icon tile, a title and a subtitle,
/// and a full-width outlined cancel button.
Future<ChatOption?> showChatOptionsSheet(
  BuildContext context, {
  required bool canReport,
  required bool canBlock,
}) {
  final l10n = context.l10n;
  return _showSheet<ChatOption>(
    context,
    SheetFrame(
      children: [
        const SizedBox(height: 20),
        if (canReport) ...[
          _OptionCard(
            key: const Key('option-report'),
            icon: AppIconData.flag,
            title: l10n.reportTitle,
            subtitle: l10n.reportOptionSubtitle,
            // Soft danger: only the icon and the title are red, never the card.
            tint: AppColors.dangerTint,
            accent: AppColors.danger,
            onTap: () => Navigator.of(context).pop(ChatOption.report),
          ),
          const SizedBox(height: 12),
        ],
        if (canBlock) ...[
          _OptionCard(
            key: const Key('option-block'),
            icon: AppIconData.block,
            title: l10n.blockThisPerson,
            subtitle: l10n.blockOptionSubtitle,
            tint: AppColors.surface2,
            accent: AppColors.text,
            iconColor: AppColors.muted,
            onTap: () => Navigator.of(context).pop(ChatOption.block),
          ),
          const SizedBox(height: 12),
        ],
        const SizedBox(height: 8),
        SecondaryButton(
          key: const Key('options-cancel'),
          label: l10n.cancel,
          onPressed: () => Navigator.of(context).pop(),
        ),
      ],
    ),
  );
}

class _OptionCard extends StatelessWidget {
  const _OptionCard({
    super.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.tint,
    required this.accent,
    required this.onTap,
    this.iconColor,
  });

  final AppIconData icon;
  final String title;
  final String subtitle;

  /// The background of the icon tile.
  final Color tint;

  /// The color of the title (and of the icon, unless [iconColor] is given).
  final Color accent;
  final Color? iconColor;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      child: Material(
        color: AppColors.background,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: AppColors.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                IconTile(
                  icon,
                  size: 44,
                  radius: 14,
                  background: tint,
                  color: iconColor ?? accent,
                  iconSize: 22,
                  strokeWidth: 2,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: accent),
                      ),
                      const SizedBox(height: 2),
                      Text(subtitle, style: const TextStyle(fontSize: 14, color: AppColors.muted)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The report sheet: pick a reason, read what will happen, then send. Returns the reason, or
/// null if the user cancels.
Future<ReportReason?> showReportSheet(BuildContext context) {
  return _showSheet<ReportReason>(context, const ReportSheet());
}

class ReportSheet extends StatefulWidget {
  const ReportSheet({super.key});

  @override
  State<ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends State<ReportSheet> {
  ReportReason? _reason;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return ConstrainedBox(
      // Leaves the top of the screen visible on short phones; the content scrolls.
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.92),
      child: SheetFrame(
        children: [
          const SizedBox(height: 20),
          Text(l10n.reportTitle, style: TextStyle(fontSize: 22, height: 1.3, fontWeight: FontWeight.w700)),
          const SizedBox(height: 2),
          Text(l10n.reportSubtitle, style: TextStyle(fontSize: 14, color: AppColors.muted)),
          const SizedBox(height: 16),
          for (final reason in ReportReason.values) ...[
            _ReasonOption(
              key: Key('reason-${reason.wire}'),
              label: l10n.reportReason(reason),
              selected: _reason == reason,
              onTap: () => setState(() => _reason = reason),
            ),
            const SizedBox(height: 8),
          ],
          const SizedBox(height: 8),
          // What sending does, said clearly before the user sends.
          Container(
            key: const Key('report-notice'),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            decoration: BoxDecoration(
              color: AppColors.accentTint,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.accentBorder),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: EdgeInsets.only(top: 3),
                  child: AppIcon(AppIconData.info, size: 20, color: AppColors.accent),
                ),
                SizedBox(width: 12),
                Expanded(
                  child: Text(
                    l10n.reportNotice,
                    style: TextStyle(fontSize: 14, height: 1.7, color: AppColors.infoText),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          PrimaryButton(
            label: l10n.reportSend,
            onPressed: _reason == null ? null : () => Navigator.of(context).pop(_reason),
          ),
          const SizedBox(height: 8),
          QuietButton(label: l10n.cancel, height: 46, onPressed: () => Navigator.of(context).pop()),
        ],
      ),
    );
  }
}

class _ReasonOption extends StatelessWidget {
  const _ReasonOption({super.key, required this.label, required this.selected, required this.onTap});

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      child: Material(
        color: selected ? AppColors.accentTint : AppColors.background,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: selected ? AppColors.accent : AppColors.border, width: selected ? 1.5 : 1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: [
                Expanded(
                  child: Text(label, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500)),
                ),
                const SizedBox(width: 14),
                RadioMark(selected: selected),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Asks before blocking. [inChat] changes the wording: an active chat will also end.
Future<bool> showBlockDialog(BuildContext context, {required bool inChat}) async {
  final l10n = context.l10n;
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(l10n.blockDialogTitle),
      content: Text(inChat ? l10n.blockDialogBodyInChat : l10n.blockDialogBodyAfterChat),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          style: TextButton.styleFrom(foregroundColor: AppColors.muted),
          child: Text(l10n.cancel),
        ),
        TextButton(
          key: const Key('confirm-block'),
          onPressed: () => Navigator.of(context).pop(true),
          style: TextButton.styleFrom(foregroundColor: AppColors.danger),
          child: Text(l10n.blockConfirm),
        ),
      ],
    ),
  );
  return confirmed == true;
}

/// Opens the report sheet and sends the report if the user confirms.
Future<void> startReport(BuildContext context, WidgetRef ref) async {
  final reason = await showReportSheet(context);
  if (reason != null) ref.read(sessionProvider.notifier).reportPartner(reason);
}

/// Asks for confirmation and blocks the partner.
Future<void> startBlock(BuildContext context, WidgetRef ref, {required bool inChat}) async {
  if (await showBlockDialog(context, inChat: inChat)) {
    ref.read(sessionProvider.notifier).blockPartner();
  }
}
