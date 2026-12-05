import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../legal_pages.dart';
import '../state/account.dart';
import '../state/providers.dart';
import '../theme/app_theme.dart';
import 'app_icon.dart';

// The pieces of the Account tab. The suspension screen shows the same ones, because a
// suspended user cannot reach the tabs and needs them most: the id to quote when writing to
// us, the way to write, and the way out.

/// "Your account ID", the id itself, and a button that copies it.
class AccountIdCard extends ConsumerWidget {
  const AccountIdCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final accountId = ref.watch(accountProvider.select((account) => account.accountId));

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.accountIdLabel, style: const TextStyle(fontSize: 13, color: AppColors.muted)),
          const SizedBox(height: 6),
          if (accountId == null)
            Text(
              l10n.accountIdUnavailable,
              key: const Key('account-id-unavailable'),
              style: const TextStyle(fontSize: 14, height: 1.6, color: AppColors.dim),
            )
          else
            // An id reads left to right, also in Arabic. It may wrap onto a second line.
            SizedBox(
              width: double.infinity,
              child: Text(
                accountId,
                key: const Key('account-id'),
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.start,
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.5,
                  fontWeight: FontWeight.w500,
                  fontFeatures: [FontFeature.tabularFigures()],
                ),
              ),
            ),
          const SizedBox(height: 8),
          Text(l10n.accountIdHint, style: const TextStyle(fontSize: 13, height: 1.6, color: AppColors.muted)),
          if (accountId != null) ...[
            const SizedBox(height: 4),
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: TextButton.icon(
                key: const Key('copy-account-id'),
                onPressed: () => _copy(context, accountId),
                style: _quietStyle(AppColors.accent),
                icon: const AppIcon(AppIconData.copy, size: 18, color: AppColors.accent, strokeWidth: 2),
                label: Text(l10n.copy),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _copy(BuildContext context, String accountId) async {
    final messenger = ScaffoldMessenger.of(context);
    final copied = context.l10n.accountIdCopied;
    await Clipboard.setData(ClipboardData(text: accountId));
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(key: const Key('account-id-copied'), content: Text(copied)));
  }
}

/// "Contact us": opens the phone's email app with our address filled in.
class ContactUsButton extends ConsumerWidget {
  const ContactUsButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return TextButton(
      key: const Key('contact-us'),
      onPressed: () => ref.read(linkOpenerProvider)(supportEmailUri),
      style: _quietStyle(AppColors.muted),
      child: Text(context.l10n.contactUs),
    );
  }
}

/// "Delete my account". It asks first, and says what else is deleted. While the server has not
/// answered it shows "Deleting…"; if the request fails it says so, and nothing was deleted.
class DeleteAccountButton extends ConsumerWidget {
  const DeleteAccountButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final status = ref.watch(accountProvider.select((account) => account.deletion));
    final busy = status == DeletionStatus.sending || status == DeletionStatus.done;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        OutlinedButton(
          key: const Key('delete-account'),
          onPressed: busy ? null : () => _confirm(context, ref),
          style: OutlinedButton.styleFrom(
            foregroundColor: AppColors.danger,
            disabledForegroundColor: AppColors.dim,
            side: const BorderSide(color: AppColors.border),
            minimumSize: const Size.fromHeight(52),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            textStyle: const TextStyle(fontFamily: appFontFamily, fontSize: 16, fontWeight: FontWeight.w600),
          ),
          child: Text(busy ? l10n.deletingAccount : l10n.deleteAccount, textAlign: TextAlign.center),
        ),
        if (status == DeletionStatus.failed) ...[
          const SizedBox(height: 10),
          Text(
            l10n.errorDeleteAccount,
            key: const Key('delete-account-error'),
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 14, height: 1.6, color: AppColors.danger),
          ),
        ],
      ],
    );
  }

  Future<void> _confirm(BuildContext context, WidgetRef ref) async {
    final l10n = context.l10n;
    final account = ref.read(accountProvider.notifier)..clearFailure();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        key: const Key('delete-account-dialog'),
        title: Text(l10n.deleteAccountTitle),
        content: SingleChildScrollView(child: Text(l10n.deleteAccountBody)),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            style: TextButton.styleFrom(foregroundColor: AppColors.muted),
            child: Text(l10n.cancel),
          ),
          TextButton(
            key: const Key('confirm-delete-account'),
            onPressed: () => Navigator.of(context).pop(true),
            style: TextButton.styleFrom(foregroundColor: AppColors.danger),
            child: Text(l10n.deleteAccountConfirm),
          ),
        ],
      ),
    );
    if (confirmed == true) account.deleteAccount();
  }
}

ButtonStyle _quietStyle(Color color) => TextButton.styleFrom(
  foregroundColor: color,
  // The visible text is small; the tap area is at least 44x44.
  minimumSize: const Size(44, 44),
  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
  padding: const EdgeInsets.symmetric(horizontal: 12),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
  textStyle: const TextStyle(fontFamily: appFontFamily, fontSize: 14, fontWeight: FontWeight.w500),
);
