import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/l10n/l10n.dart';
import 'package:ghareeb/legal_pages.dart';
import 'package:ghareeb/widgets/legal_links.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

final _privacy = find.byKey(const Key('link-privacy'));
final _terms = find.byKey(const Key('link-terms'));

const _site = 'https://denver6-d.github.io/ghareeb-showcase';

void main() {
  group('legalPageUri', () {
    test('Arabic pages are under /ar/, English pages at the top', () {
      expect(legalPageUri(LegalPage.privacy, AppLanguage.en).toString(), '$_site/privacy/');
      expect(legalPageUri(LegalPage.terms, AppLanguage.en).toString(), '$_site/terms/');
      expect(legalPageUri(LegalPage.privacy, AppLanguage.ar).toString(), '$_site/ar/privacy/');
      expect(legalPageUri(LegalPage.terms, AppLanguage.ar).toString(), '$_site/ar/terms/');
    });

    test('every address is the permalink of a page in docs/', () {
      // The pages are published from docs/ of the repository: the app must link to pages that exist.
      const files = {
        '/privacy/': '../docs/privacy.md',
        '/terms/': '../docs/terms.md',
        '/ar/privacy/': '../docs/ar/privacy.md',
        '/ar/terms/': '../docs/ar/terms.md',
      };
      final baseUrl = RegExp(r'^baseurl: (\S+)$', multiLine: true)
          .firstMatch(File('../docs/_config.yml').readAsStringSync().replaceAll('\r\n', '\n'))!
          .group(1)!;
      final siteHost = RegExp(r'^url: (\S+)$', multiLine: true)
          .firstMatch(File('../docs/_config.yml').readAsStringSync().replaceAll('\r\n', '\n'))!
          .group(1)!;
      expect('$siteHost$baseUrl', legalSiteUrl);

      for (final language in AppLanguage.values) {
        for (final page in LegalPage.values) {
          final uri = legalPageUri(page, language);
          expect(uri.scheme, 'https');
          final permalink = uri.toString().substring(legalSiteUrl.length);
          final file = files[permalink];
          expect(file, isNotNull, reason: 'no page for $permalink');
          final text = File(file!).readAsStringSync().replaceAll('\r\n', '\n');
          expect(text, contains('\npermalink: $permalink\n'));
          expect(text, contains('\nlang: ${language.code}\n'));
        }
      }
    });
  });

  testWidgets('Welcome: the links open the Arabic pages when the app is in Arabic', (tester) async {
    final opened = <Uri>[];
    await pumpApp(tester, connection: FakeConnection(), opened: opened);

    expect(find.text(consentOf(ar), findRichText: true), findsOneWidget);
    expect(find.descendant(of: _privacy, matching: find.text(ar.privacyPolicy)), findsOneWidget);
    expect(find.descendant(of: _terms, matching: find.text(ar.termsOfUse)), findsOneWidget);

    await tapOn(tester, _privacy);
    await tapOn(tester, _terms);

    expect(opened.map((uri) => uri.toString()), ['$_site/ar/privacy/', '$_site/ar/terms/']);
    // Reading a page changes nothing: still on Welcome, consent not given.
    expect(find.text(consentOf(ar), findRichText: true), findsOneWidget);
  });

  testWidgets('Welcome: after switching to English the links open the English pages', (tester) async {
    final opened = <Uri>[];
    await pumpApp(tester, connection: FakeConnection(), opened: opened);

    await tapOn(tester, find.byKey(const Key('language-switch')));
    expect(find.descendant(of: _privacy, matching: find.text(en.privacyPolicy)), findsOneWidget);
    expect(find.descendant(of: _terms, matching: find.text(en.termsOfUse)), findsOneWidget);

    await tapOn(tester, _privacy);
    await tapOn(tester, _terms);

    expect(opened.map((uri) => uri.toString()), ['$_site/privacy/', '$_site/terms/']);
  });

  testWidgets('Home: the links are reachable after onboarding, in the saved language', (tester) async {
    final opened = <Uri>[];
    await pumpApp(
      tester,
      connection: FakeConnection(),
      preferences: {...onboardedPreferences, 'language': 'en'},
      opened: opened,
    );
    expect(find.text(en.homeTitle), findsOneWidget);

    // The links are the last thing on Home, below the four cards.
    await tester.scrollUntilVisible(_terms, 100, scrollable: find.byType(Scrollable).first);
    await tapOn(tester, _terms);
    await tapOn(tester, _privacy);
    expect(opened.map((uri) => uri.toString()), ['$_site/terms/', '$_site/privacy/']);

    // The language switch is at the top of the list, the links at the bottom.
    final list = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.byKey(const Key('language-switch')), -100, scrollable: list);
    await tapOn(tester, find.byKey(const Key('language-switch')));
    await tester.scrollUntilVisible(_privacy, 100, scrollable: list);
    await tapOn(tester, _privacy);
    expect(opened.last.toString(), '$_site/ar/privacy/');
  });

  for (final language in ['ar', 'en']) {
    for (final onboarded in [false, true]) {
      final screen = onboarded ? 'Home' : 'Welcome';
      testWidgets('$screen ($language): each link has a tap area of at least 44x44', (tester) async {
        await pumpApp(
          tester,
          connection: FakeConnection(),
          preferences: {if (onboarded) ...onboardedPreferences, 'language': language},
        );
        await tester.scrollUntilVisible(_terms, 100, scrollable: find.byType(Scrollable).first);
        await tester.pumpAndSettle();

        for (final link in [_privacy, _terms]) {
          final size = tester.getSize(link);
          expect(size.width, greaterThanOrEqualTo(44));
          expect(size.height, greaterThanOrEqualTo(44));
        }
      });
    }
  }

  testWidgets('with a very large font in a narrow space the links wrap instead of overflowing', (tester) async {
    await pumpApp(tester, connection: FakeConnection(), preferences: {'language': 'en'});
    final links = find.byType(LegalLinks);
    final oneLine = tester.getSize(links).height;

    tester.platformDispatcher.textScaleFactorTestValue = 4;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pump();

    // Other rows of this screen are not made for a font this large: only the links are judged.
    final errors = <String>[];
    for (Object? error = tester.takeException(); error != null; error = tester.takeException()) {
      errors.add(error.toString());
    }
    expect(tester.getSize(links).height, greaterThan(oneLine * 1.5), reason: 'the second link is on its own line');
    expect(tester.getSize(links).width, lessThanOrEqualTo(390 - 48));
    expect(errors.where((error) => error.contains('legal_links.dart')), isEmpty);
  });
}
