import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../models/conversation.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';

/// 02 Gender: the optional badge. "Skip" means unspecified.
class GenderScreen extends ConsumerStatefulWidget {
  const GenderScreen({super.key});

  @override
  ConsumerState<GenderScreen> createState() => _GenderScreenState();
}

class _GenderScreenState extends ConsumerState<GenderScreen> {
  Gender? _selected;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final settings = ref.read(settingsProvider.notifier);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) settings.revokeConsent();
      },
      child: Scaffold(
        body: SafeArea(
          child: ScreenColumn(
            children: [
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: Semantics(
                  button: true,
                  label: l10n.back,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: settings.revokeConsent,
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
              ),
              const SizedBox(height: 28),
              Text(
                l10n.genderTitle,
                style: TextStyle(fontSize: 28, height: 1.35, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              Text(
                l10n.genderSubtitle,
                style: TextStyle(fontSize: 15, height: 1.7, color: AppColors.muted),
              ),
              const SizedBox(height: 28),
              _GenderOption(
                gender: Gender.male,
                label: l10n.genderMale,
                icon: AppIconData.male,
                tint: AppColors.maleTint,
                color: AppColors.male,
                selected: _selected == Gender.male,
                onTap: _select,
              ),
              const SizedBox(height: 12),
              _GenderOption(
                gender: Gender.female,
                label: l10n.genderFemale,
                icon: AppIconData.female,
                tint: AppColors.femaleTint,
                color: AppColors.female,
                selected: _selected == Gender.female,
                onTap: _select,
              ),
              const SizedBox(height: 12),
              _GenderOption(
                gender: Gender.unspecified,
                label: l10n.genderUnspecified,
                icon: AppIconData.neutral,
                tint: AppColors.surface2,
                color: AppColors.muted,
                selected: _selected == Gender.unspecified,
                onTap: _select,
              ),
              const SizedBox(height: 20),
              Container(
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
                        l10n.genderWhy,
                        style: TextStyle(fontSize: 14, height: 1.7, color: AppColors.infoText),
                      ),
                    ),
                  ],
                ),
              ),
              const Spacer(),
              const SizedBox(height: 24),
              PrimaryButton(
                label: l10n.continueLabel,
                onPressed: _selected == null ? null : () => settings.setGender(_selected!),
              ),
              const SizedBox(height: 10),
              QuietButton(label: l10n.skip, onPressed: () => settings.setGender(Gender.unspecified)),
            ],
          ),
        ),
      ),
    );
  }

  void _select(Gender gender) => setState(() => _selected = gender);
}

class _GenderOption extends StatelessWidget {
  const _GenderOption({
    required this.gender,
    required this.label,
    required this.icon,
    required this.tint,
    required this.color,
    required this.selected,
    required this.onTap,
  });

  final Gender gender;
  final String label;
  final AppIconData icon;
  final Color tint;
  final Color color;
  final bool selected;
  final ValueChanged<Gender> onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      child: Material(
        color: AppColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: BorderSide(color: selected ? AppColors.accent : AppColors.border, width: selected ? 1.5 : 1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => onTap(gender),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                IconTile(icon, size: 44, radius: 14, background: tint, color: color, iconSize: 22),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(label, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w500)),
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
