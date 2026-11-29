import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';

/// The last onboarding step: "you're all set", the key rules, and the way into the app.
/// It is not in docs/design; it reuses the tokens and layout of the other onboarding screens.
/// Shown once: after "enter", the app always opens on Home.
class ReadyScreen extends ConsumerWidget {
  const ReadyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final settings = ref.read(settingsProvider.notifier);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        // Back returns to the gender screen.
        if (!didPop) settings.clearGender();
      },
      child: Scaffold(
        body: SafeArea(
          child: ScreenColumn(
            padding: const EdgeInsets.fromLTRB(24, 64, 24, 32),
            children: [
              const Center(
                child: IconTile(
                  AppIconData.check,
                  size: 88,
                  radius: 44,
                  circle: true,
                  background: AppColors.accentTint,
                  border: AppColors.accentBorder,
                  color: AppColors.accent,
                  iconSize: 40,
                  strokeWidth: 1.8,
                ),
              ),
              const SizedBox(height: 24),
              Text(
                l10n.readyTitle,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 28, height: 1.35, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              Text(
                l10n.readySubtitle,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 15, height: 1.7, color: AppColors.muted),
              ),
              const SizedBox(height: 28),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(l10n.rulesTitle, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                    SizedBox(height: 10),
                    CheckTip(l10n.tipNoPersonalInfo),
                    SizedBox(height: 10),
                    CheckTip(l10n.readyRuleRespect),
                    SizedBox(height: 10),
                    CheckTip(l10n.tipCanEnd),
                  ],
                ),
              ),
              const Spacer(),
              const SizedBox(height: 24),
              PrimaryButton(label: l10n.readyEnter, onPressed: settings.completeOnboarding),
            ],
          ),
        ),
      ),
    );
  }
}
