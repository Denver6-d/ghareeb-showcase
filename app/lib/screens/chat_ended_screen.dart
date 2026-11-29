import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../state/session.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';
import 'report_sheet.dart';

/// 07 Chat ended. The thanks card shows only for the person who was helped (the venter, or
/// the seeker). Report and block are offered while the server still accepts them (10 minutes
/// after the chat), and are replaced by a short confirmation once done.
class ChatEndedScreen extends ConsumerWidget {
  const ChatEndedScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final state = ref.watch(sessionProvider);
    final cause = state.endCause ?? EndCause.partnerEnded;
    final ended = state.endedChat;
    final session = ref.read(sessionProvider.notifier);
    final reported = state.report == ActionStatus.done;
    final blocked = state.block == ActionStatus.done;
    // Thanking someone you have just reported or blocked makes no sense.
    final showThanks =
        ended != null &&
        ended.canThank &&
        !reported &&
        !blocked &&
        state.report != ActionStatus.sending &&
        state.block != ActionStatus.sending;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) session.backToHome();
      },
      child: Scaffold(
        body: SafeArea(
          child: ScreenColumn(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              const SizedBox(height: 88),
              const IconTile(
                AppIconData.chatEnded,
                size: 88,
                radius: 44,
                circle: true,
                background: AppColors.surface,
                border: AppColors.border,
                color: AppColors.muted,
                iconSize: 40,
                strokeWidth: 1.6,
              ),
              const SizedBox(height: 24),
              Text(
                l10n.chatEndedTitle,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 26, height: 1.4, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              Text(
                l10n.endCause(cause),
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 15, height: 1.7, color: AppColors.muted),
              ),
              if (reported) ...[
                const SizedBox(height: 32),
                _Confirmation(
                  key: Key('report-confirmation'),
                  icon: AppIconData.check,
                  title: l10n.reportReceivedTitle,
                  body: l10n.reportReceivedBody,
                ),
              ] else if (blocked) ...[
                const SizedBox(height: 32),
                _Confirmation(
                  key: Key('block-confirmation'),
                  icon: AppIconData.block,
                  title: l10n.blockedTitle,
                  body: l10n.blockedBody,
                ),
              ],
              if (showThanks) ...[
                const SizedBox(height: 32),
                _ThanksCard(
                  ended: ended,
                  status: state.thanks,
                  errorCode: state.thanksError,
                  onThank: session.thankPartner,
                ),
              ],
              // True now that chats are really saved: shown only while saving is ON.
              if (ref.watch(settingsProvider.select((s) => s.saveHistory))) ...[
                const SizedBox(height: 20),
                Row(
                  key: Key('saved-on-device'),
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    AppIcon(AppIconData.lock, size: 16, color: AppColors.muted, strokeWidth: 2),
                    SizedBox(width: 8),
                    Flexible(
                      child: Text(l10n.savedOnDevice, style: TextStyle(fontSize: 13, color: AppColors.muted)),
                    ),
                  ],
                ),
              ],
              const Spacer(),
              const SizedBox(height: 24),
              PrimaryButton(label: l10n.newChat, onPressed: session.backToHome),
              if (state.canReport) ...[
                const SizedBox(height: 10),
                SizedBox(
                  height: 46,
                  child: TextButton.icon(
                    key: const Key('report-link'),
                    onPressed: () => startReport(context, ref),
                    icon: const AppIcon(AppIconData.flag, size: 18, color: AppColors.danger, strokeWidth: 2),
                    label: Text(l10n.reportThisChat),
                    style: TextButton.styleFrom(
                      foregroundColor: AppColors.danger,
                      textStyle: const TextStyle(fontFamily: appFontFamily, fontSize: 15),
                    ),
                  ),
                ),
              ],
              if (state.canBlock)
                QuietButton(
                  key: const Key('block-link'),
                  label: l10n.blockThisPerson,
                  height: 46,
                  onPressed: () => startBlock(context, ref, inChat: false),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A short, calm confirmation after a report or a block.
class _Confirmation extends StatelessWidget {
  const _Confirmation({super.key, required this.icon, required this.title, required this.body});

  final AppIconData icon;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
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
            padding: const EdgeInsets.only(top: 3),
            child: AppIcon(icon, size: 20, color: AppColors.accent, strokeWidth: 2),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(body, style: const TextStyle(fontSize: 14, height: 1.7, color: AppColors.infoText)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ThanksCard extends StatelessWidget {
  const _ThanksCard({
    required this.ended,
    required this.status,
    required this.errorCode,
    required this.onThank,
  });

  final EndedChat ended;
  final ThanksStatus status;
  final String? errorCode;
  final VoidCallback onThank;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final sent = status == ThanksStatus.sent;
    final failed = status == ThanksStatus.failed;
    // One thank per chat: after it is sent, or refused by the server, the button stays off.
    final enabled = status == ThanksStatus.idle;
    final color = enabled || sent ? AppColors.accent : AppColors.dim;

    return Container(
      key: const Key('thanks-card'),
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        children: [
          Text(
            l10n.thanksQuestion,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 48,
            child: OutlinedButton.icon(
              key: const Key('thank-button'),
              onPressed: enabled ? onThank : null,
              icon: AppIcon(
                sent ? AppIconData.check : AppIconData.heart,
                size: 20,
                color: color,
                strokeWidth: 2,
              ),
              label: Text(sent ? l10n.thanksSent : l10n.thankButton(ended.kind, ended.partnerGender)),
              style: OutlinedButton.styleFrom(
                foregroundColor: AppColors.accent,
                disabledForegroundColor: color,
                backgroundColor: AppColors.accentTint,
                disabledBackgroundColor: sent ? AppColors.accentTint : AppColors.surface2,
                side: BorderSide(color: enabled || sent ? AppColors.accent : AppColors.border, width: 1.5),
                padding: const EdgeInsets.symmetric(horizontal: 22),
                shape: const StadiumBorder(),
                textStyle: const TextStyle(
                  fontFamily: appFontFamily,
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text(
            failed
                ? l10n.error(errorCode ?? '')
                : sent
                ? l10n.thanksSentCaption(ended.partnerGender)
                : l10n.thanksCaption(ended.partnerGender),
            key: const Key('thanks-caption'),
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, height: 1.6, color: failed ? AppColors.danger : AppColors.muted),
          ),
        ],
      ),
    );
  }
}
