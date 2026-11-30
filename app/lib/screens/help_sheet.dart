import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../state/providers.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';
import 'report_sheet.dart' show SheetFrame;

/// 08 Help: shown to this user only, when the server suggests help after one of their own
/// messages. The partner never sees it.
///
/// No phone number is built into the app. The call button appears only when a helpline was
/// given at build time (--dart-define=HELPLINE_NUMBER=...).
Future<void> showHelpSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    barrierColor: AppColors.scrim,
    builder: (_) => const HelpSheet(),
  );
}

class HelpSheet extends ConsumerWidget {
  const HelpSheet({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final helpline = ref.watch(helplineNumberProvider);

    return SheetFrame(
      key: const Key('help-sheet'),
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        const SizedBox(height: 24),
        const IconTile(
          AppIconData.heart,
          size: 64,
          radius: 32,
          circle: true,
          background: AppColors.accentTint,
          color: AppColors.accent,
          iconSize: 30,
        ),
        const SizedBox(height: 18),
        Text(
          l10n.helpTitle,
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 22, height: 1.45, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        Text(
          l10n.helpBody,
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 15, height: 1.8, color: AppColors.textSoft),
        ),
        const SizedBox(height: 24),
        if (helpline.isNotEmpty)
          _CallButton(number: helpline, onCall: () => ref.read(dialerProvider)(helpline))
        else
          Text(
            l10n.helpNoNumber,
            key: Key('help-no-number'),
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 15, height: 1.8, color: AppColors.text),
          ),
        const SizedBox(height: 6),
        QuietButton(
          key: const Key('help-back'),
          label: l10n.helpBack,
          height: 46,
          onPressed: () => Navigator.of(context).pop(),
        ),
        const SizedBox(height: 6),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AppIcon(AppIconData.lock, size: 14, color: AppColors.dim, strokeWidth: 2),
            SizedBox(width: 8),
            Flexible(
              child: Text(
                l10n.helpPrivate,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, height: 1.6, color: AppColors.dim),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _CallButton extends StatelessWidget {
  const _CallButton({required this.number, required this.onCall});

  final String number;
  final VoidCallback onCall;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return SizedBox(
      width: double.infinity,
      child: FilledButton(
        key: const Key('help-call'),
        onPressed: onCall,
        style: FilledButton.styleFrom(
          backgroundColor: AppColors.accent,
          foregroundColor: AppColors.onAccent,
          minimumSize: const Size.fromHeight(60),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              l10n.helpCall,
              style: TextStyle(fontFamily: appFontFamily, fontSize: 17, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 2),
            // Phone numbers read left to right, also in Arabic text.
            Text(
              number,
              textDirection: TextDirection.ltr,
              style: const TextStyle(fontFamily: appFontFamily, fontSize: 13),
            ),
          ],
        ),
      ),
    );
  }
}
