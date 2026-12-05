import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../theme/app_theme.dart';
import '../widgets/account_widgets.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';
import '../widgets/legal_links.dart';

/// Shown instead of every other screen while the account is suspended. It is calm on purpose:
/// it explains that the account is paused and will be reviewed, without blame or details, and
/// offers no way to start a chat.
///
/// A suspended user cannot reach the Account tab, so its contents are here too: the account id
/// to quote when writing to us, the way to write, the terms, and "Delete my account".
class SuspendedScreen extends StatelessWidget {
  const SuspendedScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      body: SafeArea(
        child: ScreenColumn(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            SizedBox(height: 56),
            IconTile(
              AppIconData.pause,
              size: 88,
              radius: 44,
              circle: true,
              background: AppColors.surface,
              border: AppColors.border,
              color: AppColors.muted,
              iconSize: 40,
              strokeWidth: 1.6,
            ),
            SizedBox(height: 24),
            Text(
              l10n.suspendedTitle,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 26, height: 1.4, fontWeight: FontWeight.w700),
            ),
            SizedBox(height: 10),
            Text(
              l10n.suspendedBody,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 15, height: 1.8, color: AppColors.textSoft),
            ),
            SizedBox(height: 16),
            Text(
              l10n.suspendedNote,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14, height: 1.8, color: AppColors.muted),
            ),
            SizedBox(height: 24),
            AccountIdCard(),
            SizedBox(height: 8),
            Wrap(
              alignment: WrapAlignment.center,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [ContactUsButton(), LegalLinks()],
            ),
            Spacer(),
            SizedBox(height: 24),
            SizedBox(width: double.infinity, child: DeleteAccountButton()),
          ],
        ),
      ),
    );
  }
}
