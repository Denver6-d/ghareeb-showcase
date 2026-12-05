import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../legal_pages.dart';
import '../state/providers.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';

/// Two small links, "Privacy · Terms". Each opens its web page in the browser, in the app's
/// language. On the Welcome screen (before the consent) and at the bottom of Home.
class LegalLinks extends ConsumerWidget {
  const LegalLinks({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final language = ref.watch(settingsProvider.select((s) => s.language));
    void open(LegalPage page) => ref.read(linkOpenerProvider)(legalPageUri(page, language));

    // A Wrap: with a very large system font the second link moves to its own line.
    return Wrap(
      alignment: WrapAlignment.center,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        _Link(key: const Key('link-privacy'), label: l10n.privacyPolicy, onPressed: () => open(LegalPage.privacy)),
        const ExcludeSemantics(child: Text('·', style: TextStyle(fontSize: 13, color: AppColors.dim))),
        _Link(key: const Key('link-terms'), label: l10n.termsOfUse, onPressed: () => open(LegalPage.terms)),
      ],
    );
  }
}

class _Link extends StatelessWidget {
  const _Link({super.key, required this.label, required this.onPressed});

  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return TextButton(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        foregroundColor: AppColors.muted,
        // The visible text is small; the tap area is at least 44x44.
        minimumSize: const Size(44, 44),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: const TextStyle(
          fontFamily: appFontFamily,
          fontSize: 13,
          fontWeight: FontWeight.w500,
          decoration: TextDecoration.underline,
        ),
      ),
      child: Text(label),
    );
  }
}
