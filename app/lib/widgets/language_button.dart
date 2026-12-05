import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';

/// The small language switch: it shows the name of the other language ("English" in Arabic,
/// "العربية" in English). Tapping it switches at once and remembers the choice on this phone.
class LanguageButton extends ConsumerWidget {
  const LanguageButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final language = ref.watch(settingsProvider.select((s) => s.language));
    final label = context.l10n.otherLanguage;
    return TextButton(
      key: const Key('language-switch'),
      onPressed: () => ref.read(settingsProvider.notifier).setLanguage(language.other),
      style: TextButton.styleFrom(
        foregroundColor: AppColors.muted,
        // The visible text is small; the tap area is at least 44x44.
        minimumSize: const Size(44, 44),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: const TextStyle(fontFamily: appFontFamily, fontSize: 14, fontWeight: FontWeight.w500),
      ),
      // The other language's name, in its own script and direction.
      child: Text(label, locale: language.other.locale, textDirection: textDirectionOf(label)),
    );
  }
}
