import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:ghareeb/screens/account_screen.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

// A small phone (320 x 568) with the system font size at 150%, and at 200%: nothing may
// overflow on Welcome, on the three tabs, or on the suspension screen. The test font is wider
// than the real one (every letter is a full square), so this is stricter than a real phone.

const _accountId = '0b6f6a52-8c1e-4d4f-9a53-3f1f2f0b7c11';

Future<void> _shrink(WidgetTester tester, double textScale) async {
  tester.view.physicalSize = const Size(320, 568);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpAndSettle();
}

/// Fails with the framework's own message if any widget overflowed or failed to lay out.
void _expectNoLayoutError(WidgetTester tester, String where) {
  expect(tester.takeException(), isNull, reason: where);
}

void main() {
  for (final language in ['ar', 'en']) {
    for (final textScale in [1.5, 2.0]) {
      final label = '$language, text x$textScale';

      testWidgets('$label: Home, with the presence pill and while connecting', (tester) async {
        final connection = FakeConnection();
        await pumpApp(tester, connection: connection, preferences: {...onboardedPreferences, 'language': language});
        connection.emit(const Presence(12345));
        await _shrink(tester, textScale);
        _expectNoLayoutError(tester, 'Home with the presence pill');

        // Everything in the header is still there and inside the screen.
        for (final finder in [find.byKey(const Key('language-switch')), find.byKey(const Key('presence-pill'))]) {
          final box = tester.getRect(finder);
          expect(box.left, greaterThanOrEqualTo(0));
          expect(box.right, lessThanOrEqualTo(320));
        }
        // The three tabs share the width, and none reaches outside it.
        for (final key in ['nav-home', 'nav-history', 'nav-account']) {
          final box = tester.getRect(find.byKey(Key(key)));
          expect(box.left, greaterThanOrEqualTo(0));
          expect(box.right, lessThanOrEqualTo(320));
          expect(box.width, greaterThanOrEqualTo(72));
        }

        connection.setStatus(ConnectionStatus.offline);
        await tester.pumpAndSettle();
        _expectNoLayoutError(tester, 'Home while connecting');
        expect(find.text((language == 'en' ? en : ar).connecting), findsOneWidget);
      });

      testWidgets('$label: the Chats tab and the Account tab', (tester) async {
        final connection = FakeConnection();
        await pumpApp(tester, connection: connection, preferences: {...onboardedPreferences, 'language': language});
        connection.emit(const AuthOk(accountId: _accountId));
        await _shrink(tester, textScale);

        await tapOn(tester, find.byKey(const Key('nav-history')));
        _expectNoLayoutError(tester, 'Chats');

        await tapOn(tester, find.byKey(const Key('nav-account')));
        _expectNoLayoutError(tester, 'Account');
        expect(find.byKey(const Key('account-id')), findsOneWidget);

        // The delete button is further down: the tab scrolls. Then the confirmation dialog.
        await tester.scrollUntilVisible(
          find.byKey(const Key('delete-account')),
          80,
          scrollable: find.descendant(of: find.byType(AccountScreen), matching: find.byType(Scrollable)).first,
        );
        _expectNoLayoutError(tester, 'Account, scrolled to the delete button');
        await tapOn(tester, find.byKey(const Key('delete-account')));
        _expectNoLayoutError(tester, 'the delete-account dialog');
        expect(find.byKey(const Key('confirm-delete-account')), findsOneWidget);
      });

      testWidgets('$label: Welcome, with the consent and its links', (tester) async {
        await pumpApp(tester, connection: FakeConnection(), preferences: {'language': language});
        await _shrink(tester, textScale);
        _expectNoLayoutError(tester, 'Welcome');
        await tester.ensureVisible(find.byKey(const Key('consent-text')));
        await tester.pumpAndSettle();
        _expectNoLayoutError(tester, 'Welcome, scrolled to the consent');
      });

      testWidgets('$label: the suspension screen, with the account id and the delete button', (tester) async {
        final connection = FakeConnection();
        await pumpApp(tester, connection: connection, preferences: {...onboardedPreferences, 'language': language});
        connection.emit(const AuthOk(accountId: _accountId, suspended: true));
        await _shrink(tester, textScale);
        _expectNoLayoutError(tester, 'Suspended');
        await tester.ensureVisible(find.byKey(const Key('delete-account')));
        await tester.pumpAndSettle();
        _expectNoLayoutError(tester, 'Suspended, scrolled to the delete button');
      });
    }
  }

  testWidgets('when there is room the Home header is one line: name and language at the start, pill at the end', (
    tester,
  ) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: {...onboardedPreferences, 'language': 'en'});
    connection.emit(const Presence(128));
    // Wide enough for the test font, whose letters are much wider than the real ones.
    tester.view.physicalSize = const Size(700, 844);
    await tester.pumpAndSettle();

    final name = tester.getRect(find.text(en.appName));
    final language = tester.getRect(find.byKey(const Key('language-switch')));
    final pill = tester.getRect(find.byKey(const Key('presence-pill')));
    expect(name.left, 24);
    expect(language.left, greaterThan(name.right));
    expect(pill.right, 700 - 24);
    expect(pill.left, greaterThan(language.right));
    // One line: the three overlap vertically.
    expect(pill.center.dy, closeTo(language.center.dy, 1));
    expect(name.center.dy, closeTo(language.center.dy, 1));
    expect(tester.getSize(find.byKey(const Key('language-switch'))).height, greaterThanOrEqualTo(44));
  });

  testWidgets('when there is no room the pill moves to a second line, whole, instead of being cut', (tester) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: {...onboardedPreferences, 'language': 'en'});
    connection.emit(const Presence(128));
    tester.view.physicalSize = const Size(320, 568);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);

    final language = tester.getRect(find.byKey(const Key('language-switch')));
    final pill = tester.getRect(find.byKey(const Key('presence-pill')));
    expect(pill.top, greaterThanOrEqualTo(language.bottom - 1));
    expect(pill.left, greaterThanOrEqualTo(24));
    expect(pill.right, lessThanOrEqualTo(320 - 24));
    expect(find.text(en.onlineNow(128)), findsOneWidget);
  });
}
