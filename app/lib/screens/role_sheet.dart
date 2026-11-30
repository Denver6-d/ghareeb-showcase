import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../models/conversation.dart';
import '../state/session.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';
import 'home_screen.dart' show kindIcon;

/// 04 Role: a bottom sheet to pick a role and the "same gender only" option.
/// Returns null if the user cancels.
Future<SearchRequest?> showRoleSheet(
  BuildContext context, {
  required ChatKind kind,
  required Gender gender,
}) {
  return showModalBottomSheet<SearchRequest>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    barrierColor: AppColors.scrim,
    builder: (context) => RoleSheet(kind: kind, gender: gender),
  );
}

class RoleSheet extends StatefulWidget {
  const RoleSheet({super.key, required this.kind, required this.gender});

  final ChatKind kind;
  final Gender gender;

  @override
  State<RoleSheet> createState() => _RoleSheetState();
}

class _RoleSheetState extends State<RoleSheet> {
  late ChatRole _role = widget.kind.roles.first;
  bool _sameGenderOnly = false;

  /// The server rejects "same gender only" without a gender, so the switch is disabled.
  bool get _canUseSameGender => widget.gender != Gender.unspecified;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final kind = widget.kind;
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
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 44,
                  height: 5,
                  decoration: BoxDecoration(
                    color: AppColors.outline,
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  IconTile(
                    kindIcon(kind),
                    size: 44,
                    radius: 14,
                    background: AppColors.accentTint,
                    color: AppColors.accent,
                    iconSize: 22,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.kindName(kind),
                          style: const TextStyle(fontSize: 22, height: 1.3, fontWeight: FontWeight.w700),
                        ),
                        Text(
                          l10n.chooseRole,
                          style: TextStyle(fontSize: 14, color: AppColors.muted),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              for (final role in kind.roles) ...[
                _RoleOption(
                  title: l10n.roleTitle(kind, role),
                  description: l10n.roleDescription(kind, role),
                  selected: _role == role,
                  onTap: () => setState(() => _role = role),
                ),
                if (role != kind.roles.last) const SizedBox(height: 12),
              ],
              const SizedBox(height: 16),
              _SameGenderRow(
                value: _sameGenderOnly && _canUseSameGender,
                enabled: _canUseSameGender,
                onChanged: (value) => setState(() => _sameGenderOnly = value),
              ),
              const SizedBox(height: 20),
              PrimaryButton(
                label: l10n.searchButton(kind, _role),
                onPressed: () => Navigator.of(context).pop(
                  SearchRequest(
                    kind: kind,
                    role: _role,
                    sameGenderOnly: _sameGenderOnly && _canUseSameGender,
                  ),
                ),
              ),
              const SizedBox(height: 8),
              QuietButton(label: l10n.cancel, height: 46, onPressed: () => Navigator.of(context).pop()),
            ],
          ),
        ),
      ),
    );
  }
}

class _RoleOption extends StatelessWidget {
  const _RoleOption({
    required this.title,
    required this.description,
    required this.selected,
    required this.onTap,
  });

  final String title;
  final String description;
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
          borderRadius: BorderRadius.circular(18),
          side: BorderSide(
            color: selected ? AppColors.accent : AppColors.border,
            width: selected ? 1.5 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 2),
                      Text(description, style: const TextStyle(fontSize: 14, color: AppColors.muted)),
                    ],
                  ),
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

class _SameGenderRow extends StatelessWidget {
  const _SameGenderRow({required this.value, required this.enabled, required this.onChanged});

  final bool value;
  final bool enabled;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(
        color: AppColors.background,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.sameGenderOnly,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w500,
                    color: enabled ? AppColors.text : AppColors.dim,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  enabled ? l10n.sameGenderHintEnabled : l10n.sameGenderHintDisabled,
                  style: const TextStyle(fontSize: 13, color: AppColors.muted),
                ),
              ],
            ),
          ),
          const SizedBox(width: 14),
          Switch(
            value: value,
            onChanged: enabled ? onChanged : null,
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
