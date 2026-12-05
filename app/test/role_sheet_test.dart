import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

void main() {
  const searchForListener = 'ابحث عن مستمع';

  testWidgets('"same gender only" is disabled with a hint when gender is unspecified', (tester) async {
    final connection = FakeConnection();
    await pumpApp(
      tester,
      connection: connection,
      preferences: {'consent_18': true, 'gender': 'unspecified', 'onboarding_done': true},
    );

    await tapOn(tester, find.byKey(const Key('kind-venting')));

    expect(find.text(ar.chooseRole), findsOneWidget);
    expect(find.text(ar.sameGenderOnly), findsOneWidget);
    expect(find.text(ar.sameGenderHintDisabled), findsOneWidget);
    expect(tester.widget<Switch>(find.byType(Switch)).onChanged, isNull);
    expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);

    // Tapping the disabled switch changes nothing.
    await tapOn(tester, find.byType(Switch));
    expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);

    await tapOn(tester, find.widgetWithText(FilledButton, searchForListener));

    expect(connection.sentJson.single, {
      'type': 'join_queue',
      'kind': 'venting',
      'role': 'venter',
      'gender': 'unspecified',
      'sameGenderOnly': false,
    });
    expect(find.text(ar.cancelSearch), findsOneWidget);
  });

  testWidgets('"same gender only" can be turned on when a gender is set', (tester) async {
    final connection = FakeConnection();
    await pumpApp(
      tester,
      connection: connection,
      preferences: {'consent_18': true, 'gender': 'female', 'onboarding_done': true},
    );

    await tapOn(tester, find.byKey(const Key('kind-advice')));

    expect(find.text(ar.sameGenderHintDisabled), findsNothing);
    expect(tester.widget<Switch>(find.byType(Switch)).onChanged, isNotNull);

    await tapOn(tester, find.byType(Switch));
    expect(tester.widget<Switch>(find.byType(Switch)).value, isTrue);

    // Pick the second role (giver) before searching.
    await tapOn(tester, find.text('سأقدّم نصيحة'));
    await tapOn(tester, find.byType(FilledButton));

    expect(connection.sentJson.single, {
      'type': 'join_queue',
      'kind': 'advice',
      'role': 'giver',
      'gender': 'female',
      'sameGenderOnly': true,
    });
  });

  testWidgets('cancelling the sheet sends nothing and stays on Home', (tester) async {
    final connection = FakeConnection();
    await pumpApp(
      tester,
      connection: connection,
      preferences: onboardedPreferences,
    );

    await tapOn(tester, find.byKey(const Key('kind-opinion')));
    await tapOn(tester, find.text(ar.cancel));

    expect(connection.sent, isEmpty);
    expect(find.text(ar.homeTitle), findsOneWidget);
    expect(find.text(ar.chooseRole), findsNothing);
  });

  testWidgets('boredom skips the role sheet', (tester) async {
    final connection = FakeConnection();
    await pumpApp(
      tester,
      connection: connection,
      preferences: onboardedPreferences,
    );

    await tapOn(tester, find.byKey(const Key('kind-boredom')));

    expect(find.text(ar.chooseRole), findsNothing);
    expect(connection.sentJson.single, {
      'type': 'join_queue',
      'kind': 'boredom',
      'gender': 'male',
      'sameGenderOnly': false,
    });
    expect(find.text(ar.cancelSearch), findsOneWidget);
  });
}
