import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../models/conversation.dart';
import '../state/session.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/language_button.dart';
import '../widgets/legal_links.dart';
import 'role_sheet.dart';

/// 03 Home: the four conversation types.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  static const _kinds = [ChatKind.venting, ChatKind.opinion, ChatKind.boredom, ChatKind.advice];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final online = ref.watch(sessionProvider.select((s) => s.online));
    final onlineCount = ref.watch(sessionProvider.select((s) => s.onlineCount));

    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(24, 24, 24, 32),
          children: [
            // One line on an ordinary phone: the name and the language switch at the start,
            // the presence pill at the end. On a narrow phone or with a large system font the
            // pill moves to a second line, and the name is drawn smaller if it still does not
            // fit: nothing overflows.
            ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 4,
                children: [
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: AlignmentDirectional.centerStart,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(l10n.appName, style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700)),
                        const SizedBox(width: 4),
                        const LanguageButton(),
                      ],
                    ),
                  ),
                  // The presence pill from the design. The server sends null when too few
                  // people are online, and then nothing is shown at all.
                  if (!online)
                    _Pill(text: l10n.connecting, dotColor: AppColors.dim)
                  else if (onlineCount != null)
                    _Pill(
                      key: const Key('presence-pill'),
                      text: l10n.onlineNow(onlineCount),
                      dotColor: AppColors.accent,
                    ),
                ],
              ),
            ),
            const SizedBox(height: 28),
            Text(
              l10n.homeTitle,
              style: TextStyle(fontSize: 28, height: 1.35, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Text(
              l10n.homeSubtitle,
              style: TextStyle(fontSize: 15, height: 1.7, color: AppColors.muted),
            ),
            const SizedBox(height: 24),
            for (final kind in _kinds) ...[
              _KindCard(kind: kind, onTap: () => _choose(context, ref, kind)),
              const SizedBox(height: 12),
            ],
            const SizedBox(height: 4),
            // Always reachable after onboarding: the privacy policy and the terms.
            const LegalLinks(),
          ],
        ),
      ),
    );
  }

  Future<void> _choose(BuildContext context, WidgetRef ref, ChatKind kind) async {
    final session = ref.read(sessionProvider.notifier);
    if (!kind.hasRoles) {
      // Boredom has no roles, so it skips the role sheet.
      session.startSearch(SearchRequest(kind: kind, role: null, sameGenderOnly: false));
      return;
    }
    final request = await showRoleSheet(
      context,
      kind: kind,
      gender: ref.read(settingsProvider).effectiveGender,
    );
    if (request != null) session.startSearch(request);
  }
}

AppIconData kindIcon(ChatKind kind) => switch (kind) {
  ChatKind.venting => AppIconData.venting,
  ChatKind.opinion => AppIconData.opinion,
  ChatKind.boredom => AppIconData.boredom,
  ChatKind.advice => AppIconData.advice,
};

class _Pill extends StatelessWidget {
  const _Pill({super.key, required this.text, required this.dotColor});

  final String text;
  final Color dotColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(color: dotColor, shape: BoxShape.circle),
          ),
          const SizedBox(width: 8),
          Flexible(
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          ),
        ],
      ),
    );
  }
}

class _KindCard extends StatelessWidget {
  const _KindCard({required this.kind, required this.onTap});

  final ChatKind kind;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Material(
      color: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: AppColors.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        key: Key('kind-${kind.wire}'),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              IconTile(
                kindIcon(kind),
                size: 48,
                radius: 14,
                background: AppColors.accentTint,
                color: AppColors.accent,
                iconSize: 24,
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.kindName(kind),
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      l10n.kindDescription(kind),
                      style: const TextStyle(fontSize: 14, color: AppColors.muted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 14),
              const AppIcon(AppIconData.forward, size: 20, color: AppColors.chevron, strokeWidth: 2),
            ],
          ),
        ),
      ),
    );
  }
}
