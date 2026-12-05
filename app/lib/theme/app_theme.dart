import 'package:material_ui/material_ui.dart';

/// Colors from docs/design. The app has a dark theme only.
abstract final class AppColors {
  // Design tokens.
  static const background = Color(0xFF0E1014);
  static const surface = Color(0xFF171A21);
  static const surface2 = Color(0xFF1F232C);
  static const border = Color(0xFF2A2F3A);
  static const text = Color(0xFFEDEFF3);
  static const muted = Color(0xFFA3ABB9);
  static const accent = Color(0xFF5BD6C2);
  static const onAccent = Color(0xFF0B1F1C);
  static const accentTint = Color(0xFF12211F);
  static const danger = Color(0xFFF2877A);
  /// A soft background for danger icons (the report option). Never a loud red surface.
  static const dangerTint = Color(0xFF2A1C1B);

  // Supporting shades used by individual screens in the design.
  static const accentBorder = Color(0xFF1E3A35);
  static const accentRing = Color(0xFF24504A);
  static const outline = Color(0xFF3A404C);
  static const chevron = Color(0xFF6B7383);
  static const dim = Color(0xFF8C94A3);
  static const textSoft = Color(0xFFC9CFDA);
  static const infoText = Color(0xFFCFE9E4);
  static const maleTint = Color(0xFF13202B);
  static const male = Color(0xFF8CC4F2);
  static const femaleTint = Color(0xFF2A1A24);
  static const female = Color(0xFFF0A6C8);
  static const scrim = Color(0xB8050608);
}

const appFontFamily = 'IBM Plex Sans Arabic';

ThemeData buildAppTheme() {
  const scheme = ColorScheme.dark(
    primary: AppColors.accent,
    onPrimary: AppColors.onAccent,
    secondary: AppColors.accent,
    onSecondary: AppColors.onAccent,
    surface: AppColors.surface,
    onSurface: AppColors.text,
    onSurfaceVariant: AppColors.muted,
    outline: AppColors.border,
    error: AppColors.danger,
    onError: AppColors.onAccent,
  );

  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.background,
    fontFamily: appFontFamily,
  );

  return base.copyWith(
    textTheme: base.textTheme.apply(bodyColor: AppColors.text, displayColor: AppColors.text),
    dividerColor: AppColors.surface2,
    snackBarTheme: const SnackBarThemeData(
      backgroundColor: AppColors.surface2,
      contentTextStyle: TextStyle(
        fontFamily: appFontFamily,
        fontSize: 14,
        height: 1.6,
        color: AppColors.text,
      ),
      behavior: SnackBarBehavior.floating,
      elevation: 0,
      // Lifted above the bottom button and the chat input, so a notice never covers them.
      insetPadding: EdgeInsets.fromLTRB(16, 0, 16, 104),
    ),
    dialogTheme: const DialogThemeData(
      backgroundColor: AppColors.surface,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: TextStyle(
        fontFamily: appFontFamily,
        fontSize: 20,
        fontWeight: FontWeight.w700,
        color: AppColors.text,
      ),
      contentTextStyle: TextStyle(
        fontFamily: appFontFamily,
        fontSize: 15,
        height: 1.7,
        color: AppColors.muted,
      ),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: Colors.transparent,
      surfaceTintColor: Colors.transparent,
      modalBarrierColor: AppColors.scrim,
    ),
  );
}
