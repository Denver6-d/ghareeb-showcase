import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:ghareeb/widgets/app_icon.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

void main() {
  final pill = find.byKey(const Key('presence-pill'));

  group('presence pill on Home', () {
    testWidgets('is hidden until the server sends a number', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);

      expect(pill, findsNothing);
      expect(find.text(ar.connecting), findsNothing);
    });

    testWidgets('shows the count when online is a number', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);

      connection.emit(const Presence(128));
      await tester.pumpAndSettle();

      expect(pill, findsOneWidget);
      expect(find.text('المتصلون الآن: 128'), findsOneWidget);

      // A later update replaces the number.
      connection.emit(const Presence(131));
      await tester.pumpAndSettle();
      expect(find.text('المتصلون الآن: 131'), findsOneWidget);
      expect(find.text('المتصلون الآن: 128'), findsNothing);
    });

    testWidgets('is hidden when online is null', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);

      connection.emit(const Presence(null));
      await tester.pumpAndSettle();
      expect(pill, findsNothing);

      // A number followed by null hides it again.
      connection.emit(const Presence(12));
      await tester.pumpAndSettle();
      expect(pill, findsOneWidget);
      connection.emit(const Presence(null));
      await tester.pumpAndSettle();
      expect(pill, findsNothing);
      expect(find.textContaining('المتصلون'), findsNothing);
    });

    testWidgets('is replaced by "connecting" while offline, and the old number is not kept', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);
      connection.emit(const Presence(50));
      await tester.pumpAndSettle();

      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();
      expect(pill, findsNothing);
      expect(find.text(ar.connecting), findsOneWidget);

      connection.setStatus(ConnectionStatus.online);
      await tester.pumpAndSettle();
      expect(pill, findsNothing, reason: 'waits for a fresh presence message');
      expect(find.text(ar.connecting), findsNothing);
    });
  });

  group('waiting screen animation', () {
    final pulse = find.byKey(const Key('waiting-pulse'));
    final staticRings = find.byKey(const Key('waiting-rings-static'));
    final searchIcon = find.byWidgetPredicate((w) => w is AppIcon && w.icon == AppIconData.search);

    testWidgets('the rings pulse and the search icon moves', (tester) async {
      final connection = FakeConnection();
      await pumpApp(
        tester,
        connection: connection,
        preferences: onboardedPreferences,
        animations: true,
      );

      // pumpAndSettle would never finish here: the animation loops forever.
      await tester.tap(find.byKey(const Key('kind-boredom')));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text(ar.cancelSearch), findsOneWidget);
      expect(pulse, findsOneWidget);
      expect(staticRings, findsNothing);
      expect(tester.binding.hasScheduledFrame, isTrue, reason: 'the animation keeps running');

      final positions = <Offset>[];
      for (var i = 0; i < 4; i++) {
        positions.add(tester.getCenter(searchIcon));
        await tester.pump(const Duration(milliseconds: 500));
      }
      expect(positions.toSet(), hasLength(4), reason: 'the icon is somewhere new every half second');
      // A gentle movement: the icon stays within a few pixels of the centre.
      final centre = tester.getCenter(pulse);
      for (final position in positions) {
        expect((position - centre).distance, closeTo(5, 0.01));
      }

      // The loop is continuous: still animating much later.
      await tester.pump(const Duration(seconds: 30));
      expect(tester.binding.hasScheduledFrame, isTrue);
    });

    testWidgets('with "reduce animations" on, nothing moves', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);

      // pumpAndSettle finishes, which already proves there is no endless animation.
      await tapOn(tester, find.byKey(const Key('kind-boredom')));

      expect(find.text(ar.cancelSearch), findsOneWidget);
      expect(staticRings, findsOneWidget);
      expect(pulse, findsNothing);
      expect(tester.binding.transientCallbackCount, 0);
      expect(tester.binding.hasScheduledFrame, isFalse);

      final before = tester.getCenter(searchIcon);
      await tester.pump(const Duration(seconds: 2));
      expect(tester.getCenter(searchIcon), before);
      expect(tester.getCenter(searchIcon), tester.getCenter(staticRings));
      expect(tester.binding.hasScheduledFrame, isFalse);
    });
  });
}
