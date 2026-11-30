import 'dart:io';

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/history/history_store.dart';
import 'package:ghareeb/l10n/l10n.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fakes.dart';

/// I am the venter and the partner is a female listener who was thanked 40 times.
const _matched = Matched(
  chatId: 'chat-1',
  kind: ChatKind.venting,
  yourRole: ChatRole.venter,
  partnerGender: Gender.female,
  partnerThanks: 40,
);

final _input = find.byKey(const Key('message-input'));
final _send = find.byKey(const Key('send'));
final _languageSwitch = find.byKey(const Key('language-switch'));
final _times = find.byKey(const Key('message-time'));

final _arabic = RegExp(r'[؀-ۿ]');
final _latin = RegExp(r'[A-Za-z]');

/// A time on the phone's own clock, as the server sends it (UTC).
DateTime _at(int day, int hour, int minute, [int second = 0]) =>
    DateTime(2026, 11, day, hour, minute, second).toUtc();

Future<FakeConnection> _openChat(
  WidgetTester tester, {
  String language = 'ar',
  DateTime Function()? now,
  Matched matched = _matched,
}) async {
  final connection = FakeConnection();
  await pumpApp(
    tester,
    connection: connection,
    preferences: {...onboardedPreferences, 'language': language},
    now: now,
  );
  await tapOn(tester, find.byKey(const Key('kind-boredom')));
  connection.emit(matched);
  await tester.pumpAndSettle();
  expect(_input, findsOneWidget);
  return connection;
}

/// Sends a message and lets the server acknowledge it at [sentAt].
Future<void> _sendMine(WidgetTester tester, FakeConnection connection, String text, DateTime sentAt) async {
  await tester.enterText(_input, text);
  await tester.pump();
  await tapOn(tester, _send);
  final request = connection.sent.whereType<SendMessageRequest>().last;
  connection.emit(
    MessageAck(clientMessageId: request.clientMessageId, messageId: 'ack-$text', sentAt: sentAt),
  );
  await tester.pumpAndSettle();
}

Future<void> _receive(WidgetTester tester, FakeConnection connection, String text, DateTime sentAt) async {
  connection.emit(IncomingMessage(chatId: 'chat-1', messageId: 'in-$text', text: text, sentAt: sentAt));
  await tester.pumpAndSettle();
}

RenderParagraph _paragraph(WidgetTester tester, Finder text) => tester.renderObject<RenderParagraph>(text);

TextDirection _layoutDirection(WidgetTester tester) =>
    Directionality.of(tester.element(find.byType(Scaffold).first));

/// Every text on screen, except the ones the test itself typed or the server sent.
List<String> _screenTexts(WidgetTester tester, {Set<String> except = const {}}) => [
  for (final widget in tester.widgetList<RichText>(find.byType(RichText)))
    if (!except.contains(widget.text.toPlainText())) widget.text.toPlainText(),
];

/// Checks that nothing of the other language is on screen: no text is left untranslated.
void _expectOnlyLanguage(WidgetTester tester, String language, {Set<String> except = const {}}) {
  final foreign = language == 'en' ? _arabic : _latin;
  final switchLabel = language == 'en' ? 'العربية' : 'English';
  final wrong = _screenTexts(tester, except: {...except, switchLabel}).where(foreign.hasMatch).toList();
  expect(wrong, isEmpty, reason: 'texts in the wrong language on screen');
}

/// The app's real font, so widths are measured as on a phone (the default test font draws
/// every letter as a wide square, in every language).
Future<void> _loadAppFont() async {
  final loader = FontLoader('IBM Plex Sans Arabic');
  for (final weight in ['Regular', 'Medium', 'SemiBold', 'Bold']) {
    loader.addFont(
      File('assets/fonts/IBMPlexSansArabic-$weight.ttf').readAsBytes().then(ByteData.sublistView),
    );
  }
  await loader.load();
}

void main() {
  setUpAll(_loadAppFont);

  group('language', () {
    for (final (phone, expected) in [
      (const Locale('en', 'US'), 'en'),
      (const Locale('ar', 'IQ'), 'ar'),
      (const Locale('fr', 'FR'), 'ar'),
    ]) {
      testWidgets('on first launch, a phone in $phone opens in $expected', (tester) async {
        tester.platformDispatcher.localeTestValue = phone;
        addTearDown(tester.platformDispatcher.clearLocaleTestValue);
        final prefs = await pumpApp(tester, connection: FakeConnection(), deviceLocale: null);
        await tester.pumpAndSettle();

        final texts = expected == 'en' ? en : ar;
        expect(find.text(texts.tagline), findsOneWidget);
        expect(_layoutDirection(tester), expected == 'en' ? TextDirection.ltr : TextDirection.rtl);
        // Only a choice made with the switch is saved.
        expect(prefs.getString('language'), isNull);
      });
    }

    testWidgets('the switch on Welcome applies at once, without a restart, and is remembered', (
      tester,
    ) async {
      var prefs = await pumpApp(tester, connection: FakeConnection());
      await tester.pumpAndSettle();
      expect(find.text(ar.tagline), findsOneWidget);
      expect(find.text('English'), findsOneWidget);

      await tapOn(tester, _languageSwitch);
      expect(find.text(en.tagline), findsOneWidget);
      expect(find.text(consentOf(en), findRichText: true), findsOneWidget);
      expect(find.text('العربية'), findsOneWidget);
      expect(_layoutDirection(tester), TextDirection.ltr);
      expect(prefs.getString('language'), 'en');
      _expectOnlyLanguage(tester, 'en');

      // The next launch, on an Arabic phone, still opens in English.
      prefs = await _restart(tester, prefs);
      expect(find.text(en.tagline), findsOneWidget);

      // And back to Arabic.
      await tapOn(tester, _languageSwitch);
      expect(find.text(ar.tagline), findsOneWidget);
      expect(_layoutDirection(tester), TextDirection.rtl);
      expect(prefs.getString('language'), 'ar');
    });

    testWidgets('the switch in the Home header applies at once and is remembered', (tester) async {
      final prefs = await pumpApp(tester, connection: FakeConnection(), preferences: onboardedPreferences);
      await tester.pumpAndSettle();
      expect(find.text(ar.homeTitle), findsOneWidget);

      // It sits next to the app name.
      final name = tester.getRect(find.text(ar.appName));
      final button = tester.getRect(_languageSwitch);
      expect((button.center.dy - name.center.dy).abs(), lessThan(4));
      expect(button.right, lessThan(name.left), reason: 'just after the name, in RTL');

      await tapOn(tester, _languageSwitch);
      expect(find.text(en.homeTitle), findsOneWidget);
      expect(find.text(en.navHome), findsOneWidget);
      expect(find.text(en.kindVenting), findsOneWidget);
      expect(prefs.getString('language'), 'en');
      _expectOnlyLanguage(tester, 'en');
      // In English the name is on the left and the switch just after it.
      expect(tester.getRect(_languageSwitch).left, greaterThan(tester.getRect(find.text(en.appName)).right));

      await _restart(tester, prefs);
      expect(find.text(en.homeTitle), findsOneWidget);
    });

    testWidgets('the switch has a tap area of at least 44x44 on both screens, in both languages', (
      tester,
    ) async {
      for (final language in ['ar', 'en']) {
        await pumpApp(tester, connection: FakeConnection(), preferences: {'language': language});
        await tester.pumpAndSettle();
        _expectAtLeast44(tester.getSize(_languageSwitch));

        await pumpApp(
          tester,
          connection: FakeConnection(),
          preferences: {...onboardedPreferences, 'language': language},
        );
        await tester.pumpAndSettle();
        _expectAtLeast44(tester.getSize(_languageSwitch));
      }
    });

    testWidgets('server errors, reasons and safety texts exist in both languages', (tester) async {
      for (final code in [...ErrorCodes.all, 'local_offline', 'local_offline_action', 'local_report_limit']) {
        expect(en.error(code), isNot(en.unknownError), reason: code);
        expect(en.error(code), isNot(matches(_arabic)), reason: code);
        expect(ar.error(code), isNot(ar.unknownError), reason: code);
      }
      for (final reason in ReportReason.values) {
        expect(en.reportReason(reason), isNot(matches(_arabic)));
        expect(ar.reportReason(reason), matches(_arabic));
      }
      for (final texts in [
        en.helpTitle,
        en.helpBody,
        en.helpNoNumber,
        en.helpCall,
        en.helpPrivate,
        en.reportNotice,
      ]) {
        expect(texts, isNot(matches(_arabic)));
      }
      expect(en.rulesBody.split('\n'), hasLength(3));
    });
  });

  group('every screen renders in both languages without overflow', () {
    for (final language in ['ar', 'en']) {
      testWidgets('$language: onboarding, home, role, waiting, chat, sheets, ended, history, suspension', (
        tester,
      ) async {
        final texts = language == 'en' ? en : ar;
        final typed = language == 'en' ? 'hello there' : 'مرحبا';
        final theirs = language == 'en' ? 'hi, how are you?' : 'هلا بيك';
        final except = {typed, theirs};
        final connection = FakeConnection();
        await pumpApp(tester, connection: connection, preferences: {'language': language});
        await tester.pumpAndSettle();

        // Onboarding.
        expect(find.text(texts.tagline), findsOneWidget);
        _expectOnlyLanguage(tester, language);
        await tapOn(tester, find.byKey(const Key('consent-box')));
        await tapOn(tester, find.text(texts.start));
        expect(find.text(texts.genderTitle), findsOneWidget);
        _expectOnlyLanguage(tester, language);
        await tapOn(tester, find.text(texts.genderFemale));
        await tapOn(tester, find.text(texts.continueLabel));
        expect(find.text(texts.readyTitle), findsOneWidget);
        _expectOnlyLanguage(tester, language);
        await tapOn(tester, find.text(texts.readyEnter));

        // Home, the role sheet, waiting.
        connection.emit(const Presence(128));
        await tester.pumpAndSettle();
        expect(find.text(texts.homeTitle), findsOneWidget);
        _expectOnlyLanguage(tester, language);
        await tapOn(tester, find.byKey(const Key('kind-venting')));
        expect(find.text(texts.chooseRole), findsOneWidget);
        _expectOnlyLanguage(tester, language);
        await tapOn(tester, find.text(texts.searchButton(ChatKind.venting, ChatRole.venter)));
        expect(find.text(texts.waitingTitle(ChatKind.venting, ChatRole.venter)), findsOneWidget);
        _expectOnlyLanguage(tester, language);

        // The chat, with everything its header and banners can show at once.
        connection.emit(_matched);
        await tester.pumpAndSettle();
        await _sendMine(tester, connection, typed, DateTime.now().toUtc());
        await _receive(tester, connection, theirs, DateTime.now().toUtc());
        connection.emit(const PartnerTyping('chat-1'));
        connection.emit(const HelpSuggested('chat-1'));
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('help-sheet')), findsOneWidget);
        _expectOnlyLanguage(tester, language, except: except);
        await tapOn(tester, find.byKey(const Key('help-back')));
        connection.emit(const PartnerAway(chatId: 'chat-1', graceSeconds: 30));
        await tester.pump();
        expect(find.byKey(const Key('help-strip')), findsOneWidget);
        expect(find.byKey(const Key('chat-banner')), findsOneWidget);
        expect(find.byKey(const Key('helped-badge')), findsOneWidget);
        expect(find.byKey(const Key('typing-bubble')), findsNothing, reason: 'cleared by the away notice');
        _expectOnlyLanguage(tester, language, except: except);
        connection.emit(const PartnerBack('chat-1'));
        await tester.pumpAndSettle();

        // The options menu, the report sheet and the block dialog.
        await tapOn(tester, find.byKey(const Key('chat-options')));
        expect(find.byKey(const Key('option-report')), findsOneWidget);
        _expectOnlyLanguage(tester, language, except: except);
        await tapOn(tester, find.byKey(const Key('option-report')));
        expect(find.byKey(const Key('report-notice')), findsOneWidget);
        await tester.ensureVisible(find.byKey(const Key('reason-personal_info')));
        _expectOnlyLanguage(tester, language, except: except);
        await tapOn(tester, find.text(texts.cancel).last);
        await tapOn(tester, find.byKey(const Key('chat-options')));
        await tapOn(tester, find.byKey(const Key('option-block')));
        expect(find.text(texts.blockDialogTitle), findsOneWidget);
        _expectOnlyLanguage(tester, language, except: except);
        await tapOn(tester, find.text(texts.cancel));

        // Ending: the dialog, then the chat-ended screen with the thanks card.
        await tapOn(tester, find.byKey(const Key('end-chat')));
        expect(find.text(texts.endDialogTitle), findsOneWidget);
        await tapOn(tester, find.byKey(const Key('confirm-end')));
        connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.youEnded));
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('thanks-card')), findsOneWidget);
        expect(find.byKey(const Key('saved-on-device')), findsOneWidget);
        _expectOnlyLanguage(tester, language);

        // History: the list, the transcript, the dialogs.
        await tapOn(tester, find.text(texts.newChat));
        await tapOn(tester, find.byKey(const Key('nav-history')));
        expect(find.text(texts.historyTitle), findsOneWidget);
        expect(find.text(theirs), findsOneWidget);
        _expectOnlyLanguage(tester, language, except: except);
        await tapOn(tester, find.text(theirs));
        expect(find.byKey(const Key('transcript-list')), findsOneWidget);
        expect(_times, findsNWidgets(2));
        _expectOnlyLanguage(tester, language, except: except);
        await tapOn(tester, find.byKey(const Key('transcript-back')));
        await tapOn(tester, find.byKey(const Key('delete-all')));
        expect(find.text(texts.deleteAllTitle), findsOneWidget);
        await tapOn(tester, find.text(texts.cancel));
        await tapOn(tester, find.byKey(const Key('save-history-switch')));
        expect(find.text(texts.stopSavingTitle), findsOneWidget);
        _expectOnlyLanguage(tester, language, except: except);
        await tapOn(tester, find.text(texts.cancel));

        // An error notice, then the suspension screen.
        connection.emit(const ServerError(code: ErrorCodes.rateLimited));
        await tester.pump();
        expect(find.text(texts.errorRateLimited), findsOneWidget);
        await tester.pump(const Duration(seconds: 5));
        connection.emit(const AuthOk(suspended: true));
        await tester.pumpAndSettle();
        expect(find.text(texts.suspendedTitle), findsOneWidget);
        _expectOnlyLanguage(tester, language);
      });
    }
  });

  group('mirroring', () {
    testWidgets('in English my bubbles are on the right and the partner\'s on the left', (tester) async {
      final connection = await _openChat(tester, language: 'en');
      await _sendMine(tester, connection, 'mine', DateTime.now().toUtc());
      await _receive(tester, connection, 'theirs', DateTime.now().toUtc());

      expect(_layoutDirection(tester), TextDirection.ltr);
      expect(tester.getCenter(find.text('mine')).dx, greaterThan(195));
      expect(tester.getCenter(find.text('theirs')).dx, lessThan(195));
      // The header mirrors too: the partner's badge is on the left, "end" on the right.
      expect(
        tester.getCenter(find.text(en.partnerTitle(ChatKind.venting, ChatRole.listener, Gender.female))).dx,
        lessThan(195),
      );
      expect(tester.getCenter(find.byKey(const Key('end-chat'))).dx, greaterThan(195));
    });

    testWidgets('in Arabic it stays as it was: mine on the left, the partner\'s on the right', (
      tester,
    ) async {
      final connection = await _openChat(tester);
      await _sendMine(tester, connection, 'رسالتي', DateTime.now().toUtc());
      await _receive(tester, connection, 'رسالته', DateTime.now().toUtc());

      expect(_layoutDirection(tester), TextDirection.rtl);
      expect(tester.getCenter(find.text('رسالتي')).dx, lessThan(195));
      expect(tester.getCenter(find.text('رسالته')).dx, greaterThan(195));
    });

    testWidgets('bubble sides follow the app language, not the language of the message', (tester) async {
      final connection = await _openChat(tester);
      await _sendMine(tester, connection, 'see you', DateTime.now().toUtc());
      await _receive(tester, connection, 'ok bye', DateTime.now().toUtc());
      // English messages in the Arabic app: still mine on the left, the partner's on the right.
      expect(tester.getCenter(find.text('see you')).dx, lessThan(195));
      expect(tester.getCenter(find.text('ok bye')).dx, greaterThan(195));
    });
  });

  group('message times', () {
    for (final (language, morning, evening) in [('ar', '9:05 ص', '10:30 م'), ('en', '9:05 AM', '10:30 PM')]) {
      testWidgets('$language: a time under every bubble, 12-hour, Western digits ($morning, $evening)', (
        tester,
      ) async {
        final connection = await _openChat(
          tester,
          language: language,
          now: () => DateTime(2026, 11, 28, 22, 40),
        );
        await _receive(tester, connection, 'one', _at(28, 9, 5));
        await _sendMine(tester, connection, 'two', _at(28, 22, 30));
        await _receive(tester, connection, 'three', _at(28, 0, 15));

        expect(_times, findsNWidgets(3));
        expect(find.text(morning), findsOneWidget);
        expect(find.text(evening), findsOneWidget);
        // Midnight is 12, not 0.
        expect(find.text(language == 'ar' ? '12:15 ص' : '12:15 AM'), findsOneWidget);
        // Under its bubble, on the same side.
        final bubble = tester.getRect(find.text('two'));
        final time = tester.getRect(find.text(evening));
        expect(time.top, greaterThanOrEqualTo(bubble.bottom));
        // Mine sit at the end of the line: the left in Arabic, the right in English.
        final edge = language == 'ar' ? time.left - bubble.left : time.right - bubble.right;
        expect(edge.abs(), lessThan(30));
        // Small and muted.
        final style = tester.widget<Text>(find.text(evening)).style!;
        expect(style.fontSize, lessThan(13));
      });
    }

    testWidgets('my message shows the server time once it is delivered', (tester) async {
      final connection = await _openChat(tester, now: () => DateTime(2026, 11, 28, 20));
      await tester.enterText(_input, 'رسالة');
      await tester.pump();
      await tapOn(tester, _send);
      // Still sending: the time it was written on this phone.
      expect(find.text('8:00 م'), findsOneWidget);
      final request = connection.sent.whereType<SendMessageRequest>().last;
      connection.emit(
        MessageAck(clientMessageId: request.clientMessageId, messageId: 'm', sentAt: _at(28, 20, 1)),
      );
      await tester.pumpAndSettle();
      expect(find.text('8:01 م'), findsOneWidget);
      expect(find.text('8:00 م'), findsNothing);
    });

    testWidgets('the history transcript shows a time under every bubble too', (tester) async {
      final store = await _seed(tester, [
        ('بداية', false, _at(27, 23, 50)),
        ('good night?', true, _at(28, 7, 45)),
      ]);
      await _openTranscript(tester, store, 'en');
      expect(_times, findsNWidgets(2));
      expect(find.text('11:50 PM'), findsOneWidget);
      expect(find.text('7:45 AM'), findsOneWidget);
    });
  });

  group('date chips', () {
    List<String> chipTexts(WidgetTester tester) {
      final chips = find.byWidgetPredicate(
        (w) => w.key is ValueKey<String> && (w.key! as ValueKey<String>).value.startsWith('date-chip-'),
      );
      final elements = chips.evaluate().toList()
        ..sort(
          (a, b) => tester
              .getTopLeft(find.byWidget(a.widget))
              .dy
              .compareTo(tester.getTopLeft(find.byWidget(b.widget)).dy),
        );
      return [
        for (final element in elements)
          tester
              .widget<Text>(find.descendant(of: find.byWidget(element.widget), matching: find.byType(Text)))
              .data!,
      ];
    }

    testWidgets('no chip before the first message; then one per day, oldest at the top', (tester) async {
      // Saturday 28 November 2026, noon.
      final connection = await _openChat(tester, now: () => DateTime(2026, 11, 28, 12));
      // A tall screen, so every message is laid out at once.
      tester.view.physicalSize = const Size(390, 1600);
      await tester.pumpAndSettle();
      expect(chipTexts(tester), isEmpty);

      await _receive(tester, connection, 'a', _at(10, 9, 0));
      await _receive(tester, connection, 'b', _at(26, 23, 50));
      await _receive(tester, connection, 'c', _at(26, 23, 55));
      await _receive(tester, connection, 'd', _at(27, 0, 10));
      await _receive(tester, connection, 'e', _at(28, 9, 0));
      await _sendMine(tester, connection, 'f', _at(28, 11, 0));

      expect(DateTime(2026, 11, 26).weekday, DateTime.thursday);
      expect(chipTexts(tester), ['10 نوفمبر 2026', 'الخميس', 'أمس', 'اليوم']);
      // The chip is above the first message of its day, and below the last of the day before.
      expect(tester.getTopLeft(find.text('أمس')).dy, greaterThan(tester.getBottomLeft(find.text('c')).dy));
      expect(tester.getBottomLeft(find.text('أمس')).dy, lessThan(tester.getTopLeft(find.text('d')).dy));
      // The intro notice stays above everything.
      expect(
        tester.getTopLeft(find.text(ar.chatIntro(Gender.female))).dy,
        lessThan(tester.getTopLeft(find.text('10 نوفمبر 2026')).dy),
      );
    });

    testWidgets('English chips: Today, Yesterday, a weekday, then the full date', (tester) async {
      final connection = await _openChat(tester, language: 'en', now: () => DateTime(2026, 11, 28, 12));
      tester.view.physicalSize = const Size(390, 1600);
      await _receive(tester, connection, 'a', _at(10, 9, 0));
      await _receive(tester, connection, 'b', _at(26, 9, 0));
      await _receive(tester, connection, 'c', _at(27, 9, 0));
      await _receive(tester, connection, 'd', _at(28, 9, 0));
      expect(chipTexts(tester), ['November 10, 2026', 'Thursday', 'Yesterday', 'Today']);
    });

    testWidgets('across midnight: "Today" becomes "Yesterday" and a new "Today" chip appears', (
      tester,
    ) async {
      var now = DateTime(2026, 11, 28, 23, 59);
      final connection = await _openChat(tester, now: () => now);
      await _receive(tester, connection, 'قبل منتصف الليل', _at(28, 23, 58));
      expect(chipTexts(tester), ['اليوم']);

      // The clock passes midnight while the chat stays open.
      now = DateTime(2026, 11, 29, 0, 0, 30);
      await tester.pump(const Duration(minutes: 1, seconds: 1));
      await tester.pumpAndSettle();
      expect(chipTexts(tester), ['أمس']);

      await _receive(tester, connection, 'بعد منتصف الليل', _at(29, 0, 1));
      expect(chipTexts(tester), ['أمس', 'اليوم']);
      expect(
        tester.getTopLeft(find.text('اليوم')).dy,
        greaterThan(tester.getBottomLeft(find.text('قبل منتصف الليل')).dy),
      );
      expect(
        tester.getBottomLeft(find.text('اليوم')).dy,
        lessThan(tester.getTopLeft(find.text('بعد منتصف الليل')).dy),
      );
    });

    testWidgets('the transcript has a chip at the first message and at each day change', (tester) async {
      final store = await _seed(tester, [
        ('أولى', false, _at(27, 23, 50)),
        ('ثانية', true, _at(27, 23, 55)),
        ('ثالثة', false, _at(28, 0, 5)),
      ]);
      await _openTranscript(tester, store, 'ar', now: DateTime(2026, 11, 28, 12));
      expect(chipTexts(tester), ['أمس', 'اليوم']);
    });
  });

  group('text direction', () {
    testWidgets('an English message with "?" reads left to right inside the Arabic layout', (tester) async {
      final connection = await _openChat(tester);
      const english = 'how are u doing tonight?';
      await _receive(tester, connection, english, DateTime.now().toUtc());
      await _receive(tester, connection, 'شلونك؟', DateTime.now().toUtc());

      final paragraph = _paragraph(tester, find.text(english));
      expect(paragraph.textDirection, TextDirection.ltr);
      // The question mark is drawn at the right end of the line, after "tonight".
      final end = paragraph.getOffsetForCaret(const TextPosition(offset: english.length), Rect.zero);
      expect(end.dx, greaterThan(paragraph.size.width * 0.9));
      final start = paragraph.getOffsetForCaret(const TextPosition(offset: 0), Rect.zero);
      expect(start.dx, lessThan(1));

      expect(_paragraph(tester, find.text('شلونك؟')).textDirection, TextDirection.rtl);
      // The partner's bubble is still on the partner's side.
      expect(tester.getCenter(find.text(english)).dx, greaterThan(195));
    });

    testWidgets('an Arabic message reads right to left inside the English layout', (tester) async {
      final connection = await _openChat(tester, language: 'en');
      await _receive(tester, connection, 'مرحبا، كيفك؟', DateTime.now().toUtc());
      expect(_paragraph(tester, find.text('مرحبا، كيفك؟')).textDirection, TextDirection.rtl);
      // Digits and emoji alone have no direction: they follow the app.
      await _receive(tester, connection, '123 :)', DateTime.now().toUtc());
      expect(_paragraph(tester, find.text('123 :)')).textDirection, TextDirection.ltr);
    });

    testWidgets('the input follows the first letter of what is typed', (tester) async {
      await _openChat(tester);
      TextDirection? direction() => tester.widget<EditableText>(find.byType(EditableText)).textDirection;

      await tester.enterText(_input, 'how are u doing tonight?');
      await tester.pump();
      expect(direction(), TextDirection.ltr);
      await tester.enterText(_input, '  شلونك؟');
      await tester.pump();
      expect(direction(), TextDirection.rtl);
      await tester.enterText(_input, '');
      await tester.pump();
      expect(Directionality.of(tester.element(find.byType(EditableText))), TextDirection.rtl);
    });

    testWidgets('the history preview of an English message reads left to right', (tester) async {
      final store = await _seed(tester, [('see you tomorrow?', false, DateTime.now().toUtc())]);
      await pumpApp(tester, connection: FakeConnection(), history: store, preferences: onboardedPreferences);
      await tapOn(tester, find.byKey(const Key('nav-history')));
      expect(tester.widget<Text>(find.text('see you tomorrow?')).textDirection, TextDirection.ltr);
    });
  });

  group('history list row', () {
    for (final language in ['ar', 'en']) {
      testWidgets('$language: the role text uses the free width, and the date stays in full', (tester) async {
        final store = memoryHistoryStore(tester);
        final kinds = [
          (ChatKind.venting, ChatRole.venter),
          (ChatKind.venting, ChatRole.listener),
          (ChatKind.opinion, ChatRole.seeker),
          (ChatKind.advice, ChatRole.giver),
        ];
        // Today, yesterday, a weekday and a date of this year: every date form of a normal row.
        final now = DateTime.now();
        final dates = [
          now,
          for (final days in [1, 3, 20]) DateTime(now.year, now.month, now.day - days, 12),
        ];
        await tester.runAsync(() async {
          for (final (i, (kind, role)) in kinds.indexed) {
            await store.startChat(
              serverChatId: 'c$i',
              kind: kind,
              myRole: role,
              partnerGender: Gender.male,
              startedAt: dates[i],
            );
          }
        });
        await pumpApp(
          tester,
          connection: FakeConnection(),
          history: store,
          preferences: {...onboardedPreferences, 'language': language},
        );
        await tapOn(tester, find.byKey(const Key('nav-history')));

        final texts = language == 'en' ? en : ar;
        for (final (kind, role) in kinds) {
          final role0 = find.text(texts.historyRole(kind, role, female: false));
          expect(role0, findsOneWidget);
          expect(_paragraph(tester, role0).didExceedMaxLines, isFalse, reason: 'cut short: $kind $role');
        }
        for (final date in dates) {
          final label = find.text(texts.relativeDate(date, now));
          expect(_paragraph(tester, label).didExceedMaxLines, isFalse);
        }
      });
    }

    testWidgets('a role text too long for the row is cut short, the date is not', (tester) async {
      final store = memoryHistoryStore(tester);
      await tester.runAsync(() async {
        await store.startChat(
          serverChatId: 'c',
          kind: ChatKind.venting,
          myRole: ChatRole.venter,
          partnerGender: Gender.male,
          startedAt: DateTime.now(),
        );
      });
      await pumpApp(tester, connection: FakeConnection(), history: store, preferences: onboardedPreferences);
      await tapOn(tester, find.byKey(const Key('nav-history')));
      // Bigger system text: now the role really does not fit.
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpAndSettle();
      expect(_paragraph(tester, find.text(ar.historyRoleVenter('other'))).didExceedMaxLines, isTrue);
      expect(_paragraph(tester, find.text(ar.today)).didExceedMaxLines, isFalse);
    });
  });

  group('chat header', () {
    for (final language in ['ar', 'en']) {
      testWidgets('$language: the three-dot button has a tap area of at least 44x44', (tester) async {
        await _openChat(tester, language: language);
        _expectAtLeast44(tester.getSize(find.byKey(const Key('chat-options'))));
      });
    }

    testWidgets(
      'the help strip appears directly under the header, full width, and the header keeps its size',
      (tester) async {
        final connection = await _openChat(tester);
        final header = find.byKey(const Key('chat-header'));
        final strip = find.byKey(const Key('help-strip'));
        final before = {
          for (final key in ['end-chat', 'chat-options']) key: tester.getRect(find.byKey(Key(key))),
        };
        final title = find.text(ar.partnerTitle(ChatKind.venting, ChatRole.listener, Gender.female));
        expect(strip, findsNothing);

        connection.emit(const HelpSuggested('chat-1'));
        await tester.pumpAndSettle();
        await tapOn(tester, find.byKey(const Key('help-back')));

        expect(strip, findsOneWidget);
        expect(find.descendant(of: strip, matching: find.text(ar.helpChip)), findsOneWidget);
        expect(tester.getTopLeft(strip).dy, tester.getBottomLeft(header).dy);
        expect(tester.getSize(strip).width, 390);
        expect(tester.getSize(strip).height, greaterThanOrEqualTo(44));
        // Nothing in the header moved or shrank, and no help chip is left in it.
        for (final entry in before.entries) {
          expect(tester.getRect(find.byKey(Key(entry.key))), entry.value, reason: entry.key);
        }
        expect(_paragraph(tester, title).didExceedMaxLines, isFalse);
        expect(find.descendant(of: header, matching: find.text(ar.helpChip)), findsNothing);

        await tapOn(tester, strip);
        expect(find.byKey(const Key('help-sheet')), findsOneWidget);
      },
    );
  });
}

void _expectAtLeast44(Size size) {
  expect(size.width, greaterThanOrEqualTo(44));
  expect(size.height, greaterThanOrEqualTo(44));
}

/// Starts the app again with what was saved, like the next launch, on an Arabic phone.
Future<SharedPreferences> _restart(WidgetTester tester, SharedPreferences prefs) async {
  final saved = <String, Object>{for (final key in prefs.getKeys()) key: prefs.get(key)!};
  await tester.pumpWidget(const SizedBox());
  final restarted = await pumpApp(tester, connection: FakeConnection(), preferences: saved);
  await tester.pumpAndSettle();
  return restarted;
}

/// One saved chat with these messages (text, mine, sentAt).
Future<HistoryStore> _seed(WidgetTester tester, List<(String, bool, DateTime)> messages) async {
  final store = memoryHistoryStore(tester);
  await tester.runAsync(() async {
    final id = await store.startChat(
      serverChatId: 'seed',
      kind: ChatKind.boredom,
      myRole: null,
      partnerGender: Gender.male,
      startedAt: messages.first.$3,
    );
    for (final (i, (text, mine, at)) in messages.indexed) {
      await store.addMessage(chatId: id, messageId: 'm$i', mine: mine, text: text, sentAt: at);
    }
  });
  return store;
}

Future<void> _openTranscript(
  WidgetTester tester,
  HistoryStore store,
  String language, {
  DateTime? now,
}) async {
  await pumpApp(
    tester,
    connection: FakeConnection(),
    history: store,
    preferences: {...onboardedPreferences, 'language': language},
    now: now == null ? null : () => now,
  );
  await tapOn(tester, find.byKey(const Key('nav-history')));
  await tapOn(tester, find.byKey(const Key('history-chat-1')));
  expect(find.byKey(const Key('transcript-list')), findsOneWidget);
}
