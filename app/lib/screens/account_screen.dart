import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../theme/app_theme.dart';
import '../widgets/account_widgets.dart';
import '../widgets/legal_links.dart';

/// The third tab: the account id (to quote when writing to us), how to reach us, the privacy
/// policy and the terms, and "Delete my account". It is not in docs/design; it reuses the
/// tokens and the layout of the History tab.
class AccountScreen extends StatelessWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return SafeArea(
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(24, 24, 24, 24),
        children: [
          ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: Text(l10n.accountTitle, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700)),
            ),
          ),
          const SizedBox(height: 16),
          const AccountIdCard(),
          const SizedBox(height: 8),
          const Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [ContactUsButton(), LegalLinks()],
          ),
          const SizedBox(height: 28),
          Text(
            l10n.deleteAccountHint,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13, height: 1.6, color: AppColors.muted),
          ),
          const SizedBox(height: 12),
          const DeleteAccountButton(),
        ],
      ),
    );
  }
}
