import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

void main() {
  FilledButton buttonLabelled(WidgetTester tester, String label) =>
      tester.widget<FilledButton>(find.widgetWithText(FilledButton, label));

  void expectNoOnboardingScreen() {
    expect(find.text(consentOf(ar), findRichText: true), findsNothing);
    expect(find.text(ar.genderTitle), findsNothing);
    expect(find.text(ar.readyTitle), findsNothing);
  }

  testWidgets('Start stays disabled until the 18+ consent is ticked', (tester) async {
    final connection = FakeConnection();
    final prefs = await pumpApp(tester, connection: connection);

    expect(find.text(consentOf(ar), findRichText: true), findsOneWidget);
    expect(buttonLabelled(tester, ar.start).onPressed, isNull);

    // Tapping the disabled button does nothing.
    await tapOn(tester, find.widgetWithText(FilledButton, ar.start));
    expect(find.text(ar.genderTitle), findsNothing);
    expect(prefs.getBool('consent_18'), isNull);

    await tapOn(tester, find.byKey(const Key('consent-box')));
    expect(buttonLabelled(tester, ar.start).onPressed, isNotNull);

    // Unticking disables it again.
    await tapOn(tester, find.byKey(const Key('consent-box')));
    expect(buttonLabelled(tester, ar.start).onPressed, isNull);

    await tapOn(tester, find.byKey(const Key('consent-box')));
    await tapOn(tester, find.widgetWithText(FilledButton, ar.start));

    expect(find.text(ar.genderTitle), findsOneWidget);
    expect(prefs.getBool('consent_18'), isTrue);
    expect(connection.started, isFalse, reason: 'no connection before onboarding is finished');
  });

  testWidgets('the saved consent means the welcome screen shows only once', (tester) async {
    await pumpApp(tester, connection: FakeConnection(), preferences: {'consent_18': true});

    expect(find.text(consentOf(ar), findRichText: true), findsNothing);
    expect(find.text(ar.genderTitle), findsOneWidget);
  });

  testWidgets('the app is Arabic and right-to-left', (tester) async {
    await pumpApp(tester, connection: FakeConnection());

    final context = tester.element(find.text(ar.start));
    expect(Directionality.of(context), TextDirection.rtl);
    expect(Localizations.localeOf(context), const Locale('ar'));
  });

  testWidgets('Skip on the gender screen saves "unspecified" and opens the ready screen', (tester) async {
    final connection = FakeConnection();
    final prefs = await pumpApp(tester, connection: connection, preferences: {'consent_18': true});

    expect(buttonLabelled(tester, ar.continueLabel).onPressed, isNull);
    await tapOn(tester, find.text(ar.skip));

    expect(prefs.getString('gender'), 'unspecified');
    expect(find.text(ar.readyTitle), findsOneWidget);
    expect(find.text(ar.homeTitle), findsNothing);
  });

  testWidgets('choosing a gender saves it and opens the ready screen', (tester) async {
    final prefs = await pumpApp(
      tester,
      connection: FakeConnection(),
      preferences: {'consent_18': true},
    );

    await tapOn(tester, find.text(ar.genderFemale));
    await tapOn(tester, find.widgetWithText(FilledButton, ar.continueLabel));

    expect(prefs.getString('gender'), 'female');
    expect(find.text(ar.readyTitle), findsOneWidget);
  });

  testWidgets('the ready screen shows the message, three rules and the enter button', (tester) async {
    final connection = FakeConnection();
    final prefs = await pumpApp(
      tester,
      connection: connection,
      preferences: {'consent_18': true, 'gender': 'male'},
    );

    expect(find.text(ar.readyTitle), findsOneWidget);
    expect(find.text(ar.readySubtitle), findsOneWidget);
    expect(find.text(ar.tipNoPersonalInfo), findsOneWidget);
    expect(find.text(ar.readyRuleRespect), findsOneWidget);
    expect(find.text(ar.tipCanEnd), findsOneWidget);
    expect(buttonLabelled(tester, ar.readyEnter).onPressed, isNotNull);
    expect(connection.started, isFalse, reason: 'no account or connection before entering the app');
    expect(prefs.getBool('onboarding_done'), isNull);

    await tapOn(tester, find.widgetWithText(FilledButton, ar.readyEnter));

    expect(find.text(ar.homeTitle), findsOneWidget);
    expect(prefs.getBool('onboarding_done'), isTrue);
    expect(connection.started, isTrue);
  });

  testWidgets('after entering Home, Back never returns to onboarding', (tester) async {
    await pumpApp(
      tester,
      connection: FakeConnection(),
      preferences: {'consent_18': true, 'gender': 'male'},
    );
    await tapOn(tester, find.widgetWithText(FilledButton, ar.readyEnter));
    expect(find.text(ar.homeTitle), findsOneWidget);

    // Nothing is left under Home to go back to.
    final navigator = tester.state<NavigatorState>(find.byType(Navigator));
    expect(navigator.canPop(), isFalse);

    // The system Back button: the app would close. No onboarding screen appears.
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expectNoOnboardingScreen();
    expect(find.text(ar.homeTitle), findsOneWidget);
  });

  testWidgets('the ready screen shows once only', (tester) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: onboardedPreferences);

    expectNoOnboardingScreen();
    expect(find.text(ar.homeTitle), findsOneWidget);
    expect(connection.started, isTrue);
  });

  testWidgets('Back on the ready screen returns to the gender screen', (tester) async {
    final prefs = await pumpApp(
      tester,
      connection: FakeConnection(),
      preferences: {'consent_18': true, 'gender': 'male'},
    );
    expect(find.text(ar.readyTitle), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();

    expect(find.text(ar.genderTitle), findsOneWidget);
    expect(prefs.getString('gender'), isNull);
    expect(prefs.getBool('onboarding_done'), isNull);
  });

  testWidgets('Home shows the four conversation types', (tester) async {
    await pumpApp(tester, connection: FakeConnection(), preferences: onboardedPreferences);

    for (final name in ['فضفضة', 'رأي', 'ملل', 'نصيحة']) {
      expect(find.text(name), findsOneWidget);
    }
    expect(find.text(ar.connecting), findsNothing);
  });
}
