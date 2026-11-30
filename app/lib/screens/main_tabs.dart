import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import 'account_screen.dart';
import 'history_screen.dart';
import 'home_screen.dart';

/// Home, History and Account, with the bottom navigation from the design.
class MainTabs extends StatefulWidget {
  const MainTabs({super.key});

  @override
  State<MainTabs> createState() => _MainTabsState();
}

class _MainTabsState extends State<MainTabs> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    return PopScope(
      // Back on the History or Account tab goes to Home; on Home it leaves the app.
      canPop: _index == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => _index = 0);
      },
      child: Scaffold(
        body: IndexedStack(index: _index, children: const [HomeScreen(), HistoryScreen(), AccountScreen()]),
        bottomNavigationBar: _BottomNav(index: _index, onSelect: (index) => setState(() => _index = index)),
      ),
    );
  }
}

class _BottomNav extends StatelessWidget {
  const _BottomNav({required this.index, required this.onSelect});

  final int index;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Container(
      decoration: const BoxDecoration(
        color: AppColors.background,
        border: Border(top: BorderSide(color: AppColors.surface2)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 18),
          // Each tab gets an equal share of the width, whatever the screen and the font size.
          child: Row(
            children: [
              Expanded(
                child: _NavItem(
                  key: const Key('nav-home'),
                  icon: AppIconData.navHome,
                  label: l10n.navHome,
                  selected: index == 0,
                  onTap: () => onSelect(0),
                ),
              ),
              Expanded(
                child: _NavItem(
                  key: const Key('nav-history'),
                  icon: AppIconData.navChats,
                  label: l10n.navChats,
                  selected: index == 1,
                  onTap: () => onSelect(1),
                ),
              ),
              Expanded(
                child: _NavItem(
                  key: const Key('nav-account'),
                  icon: AppIconData.navAccount,
                  label: l10n.navAccount,
                  selected: index == 2,
                  onTap: () => onSelect(2),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    super.key,
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final AppIconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = selected ? AppColors.accent : AppColors.dim;
    return Semantics(
      button: true,
      selected: selected,
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(6),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              AppIcon(icon, size: 24, color: color),
              const SizedBox(height: 4),
              // One line. A label too wide for its tab (a narrow phone, a large system font)
              // is drawn smaller instead of overflowing.
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(label, maxLines: 1, style: TextStyle(fontSize: 12, color: color)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
