import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'screens/chat_ended_screen.dart';
import 'screens/chat_screen.dart';
import 'screens/gender_screen.dart';
import 'screens/main_tabs.dart';
import 'screens/ready_screen.dart';
import 'screens/suspended_screen.dart';
import 'screens/waiting_screen.dart';
import 'screens/welcome_screen.dart';
import 'l10n/l10n.dart';
import 'state/account.dart';
import 'state/clock.dart';
import 'state/session.dart';
import 'state/settings.dart';
import 'theme/app_theme.dart';
import 'widgets/app_icon.dart';

class GhareebApp extends ConsumerWidget {
  const GhareebApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final language = ref.watch(settingsProvider.select((s) => s.language));
    return MaterialApp(
      onGenerateTitle: (context) => context.l10n.appName,
      debugShowCheckedModeBanner: false,
      // Arabic is right-to-left, English left-to-right: the whole layout mirrors with the
      // language. Changing it rebuilds the app at once, without a restart.
      locale: language.locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [AppLocalizations.delegate, ...GlobalMaterialLocalizations.delegates],
      theme: buildAppTheme(),
      home: const RootFlow(),
    );
  }
}

/// Onboarding first (welcome, gender, ready), then the chat flow.
///
/// The app has a single route and swaps its content, so there is no navigation stack to go
/// back through: once onboarding is done, Back on Home leaves the app and can never return
/// to an onboarding screen.
class RootFlow extends ConsumerWidget {
  const RootFlow({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(settingsProvider);
    if (settings.onboarded) return const SessionFlow();
    if (!settings.consented) return const WelcomeScreen();
    if (!settings.genderChosen) return const GenderScreen();
    // The account is created and the socket opened only after this screen.
    return const ReadyScreen();
  }
}

/// Shows the screen for the current phase: Home -> Waiting -> Chat -> Chat ended.
class SessionFlow extends ConsumerStatefulWidget {
  const SessionFlow({super.key});

  @override
  ConsumerState<SessionFlow> createState() => _SessionFlowState();
}

class _SessionFlowState extends ConsumerState<SessionFlow> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Back in the foreground: reconnect at once instead of waiting for the backoff.
    if (state == AppLifecycleState.resumed) {
      ref.read(sessionProvider.notifier).appResumed();
      // The phone may have slept past midnight: "today" and "yesterday" labels catch up.
      ref.read(todayProvider.notifier).refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    // A phase change replaces the whole screen, so close any open sheet or dialog first.
    ref.listen(sessionProvider.select((s) => s.phase), (_, _) {
      Navigator.of(context).popUntil((route) => route.isFirst);
    });

    // Short messages that can appear on any screen: server errors that are not tied to one
    // message, and "you were thanked".
    ref.listen(sessionProvider.select((s) => s.notice), (_, notice) {
      if (notice == null) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(switch (notice.kind) {
          NoticeKind.error => SnackBar(content: Text(context.l10n.error(notice.code))),
          NoticeKind.thanked => SnackBar(
            key: const Key('thanked-notice'),
            backgroundColor: AppColors.accentTint,
            shape: const RoundedRectangleBorder(
              borderRadius: BorderRadius.all(Radius.circular(14)),
              side: BorderSide(color: AppColors.accentBorder),
            ),
            content: Row(
              children: [
                const AppIcon(AppIconData.heart, size: 20, color: AppColors.accent, strokeWidth: 2),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(context.l10n.youWereThanked, style: const TextStyle(color: AppColors.infoText)),
                ),
              ],
            ),
          ),
        });
    });

    // The account was deleted: say so. The app is about to show the Welcome screen, and this
    // message stays visible over it for a few seconds.
    ref.listen(accountProvider.select((account) => account.deletion), (_, status) {
      if (status != DeletionStatus.done) return;
      Navigator.of(context).popUntil((route) => route.isFirst);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(key: const Key('account-deleted-notice'), content: Text(context.l10n.accountDeleted)));
    });

    // A suspension replaces every screen, whatever was open.
    ref.listen(sessionProvider.select((s) => s.suspended), (_, _) {
      Navigator.of(context).popUntil((route) => route.isFirst);
    });
    if (ref.watch(sessionProvider.select((s) => s.suspended))) return const SuspendedScreen();

    final phase = ref.watch(sessionProvider.select((s) => s.phase));
    return switch (phase) {
      SessionPhase.idle => const MainTabs(),
      SessionPhase.waiting => const WaitingScreen(),
      SessionPhase.chatting => const ChatScreen(),
      SessionPhase.ended => const ChatEndedScreen(),
    };
  }
}
