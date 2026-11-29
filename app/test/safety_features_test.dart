import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/l10n/l10n.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:ghareeb/state/session.dart';
import 'package:ghareeb/widgets/app_icon.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

/// I am the venter and the partner is a female listener.
const _matched = Matched(
  chatId: 'chat-1',
  kind: ChatKind.venting,
  yourRole: ChatRole.venter,
  partnerGender: Gender.female,
);

void main() {
  final input = find.byKey(const Key('message-input'));
  final sendButton = find.byKey(const Key('send'));
  final optionsButton = find.byKey(const Key('chat-options'));
  final reportLink = find.byKey(const Key('report-link'));
  final blockLink = find.byKey(const Key('block-link'));
  final helpSheet = find.byKey(const Key('help-sheet'));
  final inputError = find.byKey(const Key('input-error'));

  SessionState sessionOf(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(MaterialApp))).read(sessionProvider);

  Future<FakeConnection> openChat(
    WidgetTester tester, {
    Matched matched = _matched,
    String helplineNumber = '',
    List<String>? dialed,
  }) async {
    final connection = FakeConnection();
    await pumpApp(
      tester,
      connection: connection,
      preferences: onboardedPreferences,
      helplineNumber: helplineNumber,
      dialed: dialed,
    );
    await tapOn(tester, find.byKey(const Key('kind-boredom')));
    connection.emit(matched);
    await tester.pumpAndSettle();
    expect(input, findsOneWidget);
    return connection;
  }

  /// Types and sends a message. Returns the request, without answering it.
  Future<SendMessageRequest> sendText(WidgetTester tester, FakeConnection connection, String text) async {
    await tester.enterText(input, text);
    await tester.pump();
    await tapOn(tester, sendButton);
    return connection.sent.whereType<SendMessageRequest>().last;
  }

  /// One delivered message from each side: mine gets id "mine-1", the partner's "theirs-1".
  Future<void> exchange(WidgetTester tester, FakeConnection connection) async {
    final mine = await sendText(tester, connection, 'رسالتي');
    connection.emit(
      MessageAck(clientMessageId: mine.clientMessageId, messageId: 'mine-1', sentAt: DateTime.utc(2026)),
    );
    connection.emit(
      IncomingMessage(chatId: 'chat-1', messageId: 'theirs-1', text: 'رسالته', sentAt: DateTime.utc(2026)),
    );
    await tester.pumpAndSettle();
  }

  Future<void> endChat(WidgetTester tester, FakeConnection connection, [ChatEndReason reason = ChatEndReason.partnerEnded]) async {
    connection.emit(ChatEnded(chatId: 'chat-1', reason: reason));
    await tester.pumpAndSettle();
    expect(find.text(ar.chatEndedTitle), findsOneWidget);
  }

  Future<void> letNoticesExpire(WidgetTester tester) async {
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
  }

  List<(String, String, bool)> transcriptOf(List<TranscriptEntry> entries) => [
    for (final entry in entries) (entry.messageId, entry.text, entry.mine),
  ];

  group('transcript for reports', () {
    testWidgets('keeps the messageId, text and side of every delivered message, from both sides', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);

      expect(transcriptOf(sessionOf(tester).chat!.transcript), [
        ('mine-1', 'رسالتي', true),
        ('theirs-1', 'رسالته', false),
      ]);
    });

    testWidgets('leaves out messages that were not delivered', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);

      final refused = await sendText(tester, connection, 'رسالة مرفوضة');
      connection.emit(ServerError(code: 'links_not_allowed', clientMessageId: refused.clientMessageId));
      await sendText(tester, connection, 'رسالة بلا رد');
      await tester.pumpAndSettle();

      expect(sessionOf(tester).chat!.transcript.map((e) => e.messageId), ['mine-1', 'theirs-1']);
    });

    testWidgets('is kept on the chat-ended screen and dropped after 10 minutes', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);
      await endChat(tester, connection);

      expect(sessionOf(tester).endedChat!.transcript, hasLength(2));
      expect(reportLink, findsOneWidget);
      expect(blockLink, findsOneWidget);

      await tester.pump(const Duration(minutes: 9, seconds: 59));
      expect(sessionOf(tester).endedChat!.transcript, hasLength(2));
      expect(reportLink, findsOneWidget);

      await tester.pump(const Duration(seconds: 2));
      await tester.pumpAndSettle();
      expect(sessionOf(tester).endedChat!.transcript, isEmpty);
      expect(sessionOf(tester).endedChat!.actionsOpen, isFalse);
      // The server no longer accepts them, so the options are gone. The screen itself stays.
      expect(reportLink, findsNothing);
      expect(blockLink, findsNothing);
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
    });

    testWidgets('is dropped when the user leaves the chat-ended screen', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);
      await endChat(tester, connection);

      await tapOn(tester, find.widgetWithText(FilledButton, ar.newChat));
      expect(sessionOf(tester).endedChat, isNull);
      expect(sessionOf(tester).chat, isNull);
    });
  });

  group('report', () {
    testWidgets('from the chat: reasons, a clear notice, then report with both sides\' messages', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);

      await tapOn(tester, optionsButton);
      expect(find.text(ar.reportTitle), findsOneWidget);
      expect(find.text(ar.blockThisPerson), findsOneWidget);
      await tapOn(tester, find.byKey(const Key('option-report')));

      // The seven reasons, in Arabic.
      for (final label in [
        'إساءة أو تحرش',
        'محتوى جنسي',
        'كراهية أو تمييز',
        'إزعاج أو إعلانات',
        'طلب أو نشر معلومات شخصية',
        'يبدو أنه دون 18 سنة',
        'سبب آخر',
      ]) {
        expect(find.text(label), findsOneWidget);
      }
      // What will happen, said before sending.
      expect(
        find.text('سيُرسل نص هذه المحادثة للمراجعة، وستنتهي المحادثة، ولن تُطابَق مع هذا الشخص مرة أخرى.'),
        findsOneWidget,
      );
      // Nothing can be sent before a reason is chosen.
      final send = find.widgetWithText(FilledButton, ar.reportSend);
      expect(tester.widget<FilledButton>(send).onPressed, isNull);

      await tapOn(tester, find.byKey(const Key('reason-sexual')));
      expect(connection.sent.whereType<ReportRequest>(), isEmpty);
      await tapOn(tester, send);

      expect(connection.sentJson.last, {
        'type': 'report',
        'chatId': 'chat-1',
        'reason': 'sexual',
        'messages': [
          {'messageId': 'mine-1', 'text': 'رسالتي'},
          {'messageId': 'theirs-1', 'text': 'رسالته'},
        ],
      });

      // The server ends the chat first, then confirms.
      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.youEnded));
      await tester.pumpAndSettle();
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
      expect(find.byKey(const Key('report-confirmation')), findsNothing);

      connection.emit(const ReportReceived('chat-1'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('report-confirmation')), findsOneWidget);
      expect(find.text('وصلنا بلاغك'), findsOneWidget);
      expect(find.text('شكرًا لك. سنراجع البلاغ، ولن تلتقي بهذا الشخص مرة أخرى.'), findsOneWidget);
      // Nothing more to report or block, and no thanks button for a reported partner.
      expect(reportLink, findsNothing);
      expect(blockLink, findsNothing);
      expect(find.byKey(const Key('thanks-card')), findsNothing);
      expect(connection.sent.whereType<ReportRequest>(), hasLength(1));
    });

    for (final reason in ReportReason.values) {
      testWidgets('the reason "${ar.reportReason(reason)}" is sent as ${reason.wire}', (tester) async {
        final connection = await openChat(tester);
        await endChat(tester, connection);
        await tapOn(tester, reportLink);
        await tapOn(tester, find.text(ar.reportReason(reason)));
        await tapOn(tester, find.widgetWithText(FilledButton, ar.reportSend));
        expect(connection.sent.whereType<ReportRequest>().single.reason, reason);
        expect(connection.sentJson.last['reason'], reason.wire);
      });
    }

    testWidgets('sends the newest 50 messages, oldest first', (tester) async {
      final connection = await openChat(tester);
      for (var i = 0; i < 60; i++) {
        connection.emit(
          IncomingMessage(chatId: 'chat-1', messageId: 'theirs-$i', text: 'رسالة $i', sentAt: DateTime.utc(2026)),
        );
      }
      await tester.pumpAndSettle();
      final mine = await sendText(tester, connection, 'ردّي');
      connection.emit(
        MessageAck(clientMessageId: mine.clientMessageId, messageId: 'mine-last', sentAt: DateTime.utc(2026)),
      );
      await tester.pumpAndSettle();

      await tapOn(tester, optionsButton);
      await tapOn(tester, find.byKey(const Key('option-report')));
      await tapOn(tester, find.byKey(const Key('reason-harassment')));
      await tapOn(tester, find.widgetWithText(FilledButton, ar.reportSend));

      final report = connection.sent.whereType<ReportRequest>().single;
      expect(report.messages, hasLength(50));
      expect(report.messages.first.messageId, 'theirs-11');
      expect(report.messages[48].messageId, 'theirs-59');
      expect(report.messages.last.messageId, 'mine-last');
      expect(report.messages.last.text, 'ردّي');
    });

    testWidgets('from the chat-ended screen: no second chat_ended, just the confirmation', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);
      await endChat(tester, connection);

      await tapOn(tester, reportLink);
      await tapOn(tester, find.byKey(const Key('reason-harassment')));
      await tapOn(tester, find.widgetWithText(FilledButton, ar.reportSend));
      expect(connection.sentJson.last['type'], 'report');
      expect((connection.sentJson.last['messages'] as List).length, 2);
      // While waiting for the answer the link is gone, so it cannot be sent twice.
      expect(reportLink, findsNothing);

      connection.emit(const ReportReceived('chat-1'));
      await tester.pumpAndSettle();
      expect(find.text('وصلنا بلاغك'), findsOneWidget);
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
    });

    testWidgets('cancelling the sheet sends nothing', (tester) async {
      final connection = await openChat(tester);
      await tapOn(tester, optionsButton);
      await tapOn(tester, find.byKey(const Key('option-report')));
      await tapOn(tester, find.byKey(const Key('reason-spam')));
      await tapOn(tester, find.text(ar.cancel));

      expect(connection.sent.whereType<ReportRequest>(), isEmpty);
      expect(input, findsOneWidget);
      expect(find.text(ar.reportTitle), findsNothing);
    });

    for (final (code, text, stillOffered) in [
      ('report_expired', 'انتهت مهلة الإبلاغ عن هذه المحادثة.', false),
      ('already_reported', 'سبق أن أبلغت عن هذه المحادثة.', false),
      ('rate_limited', 'وصلت إلى حد البلاغات لهذا اليوم. حاول غدًا.', true),
    ]) {
      testWidgets('$code shows a short Arabic message', (tester) async {
        final connection = await openChat(tester);
        await endChat(tester, connection);
        await tapOn(tester, reportLink);
        await tapOn(tester, find.byKey(const Key('reason-other')));
        await tapOn(tester, find.widgetWithText(FilledButton, ar.reportSend));

        connection.emit(ServerError(code: code));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 800));

        expect(find.text(text), findsOneWidget);
        expect(find.byKey(const Key('report-confirmation')), findsNothing);
        expect(reportLink, stillOffered ? findsOneWidget : findsNothing);
        await letNoticesExpire(tester);
      });
    }

    testWidgets('while offline, reporting shows a message and can be tried again', (tester) async {
      final connection = await openChat(tester);
      await endChat(tester, connection);
      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();

      await tapOn(tester, reportLink);
      await tapOn(tester, find.byKey(const Key('reason-other')));
      await tapOn(tester, find.widgetWithText(FilledButton, ar.reportSend));
      expect(connection.sent.whereType<ReportRequest>(), isEmpty);
      expect(find.text('لا يوجد اتصال بالخادم. حاول بعد قليل.'), findsOneWidget);
      expect(reportLink, findsOneWidget);
      await letNoticesExpire(tester);
    });
  });

  group('block', () {
    testWidgets('from the chat: confirm dialog, then block_partner and a confirmation', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);

      await tapOn(tester, optionsButton);
      await tapOn(tester, find.byKey(const Key('option-block')));
      expect(find.text('حظر هذا الشخص؟'), findsOneWidget);
      expect(find.textContaining('لن تلتقيا مرة أخرى'), findsOneWidget);

      // Cancel sends nothing.
      await tapOn(tester, find.text(ar.cancel));
      expect(connection.sent.whereType<BlockPartnerRequest>(), isEmpty);
      expect(input, findsOneWidget);

      await tapOn(tester, optionsButton);
      await tapOn(tester, find.byKey(const Key('option-block')));
      await tapOn(tester, find.byKey(const Key('confirm-block')));
      expect(connection.sentJson.last, {'type': 'block_partner', 'chatId': 'chat-1'});

      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.youEnded));
      await tester.pumpAndSettle();
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
      expect(find.byKey(const Key('block-confirmation')), findsNothing);

      connection.emit(const Blocked('chat-1'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('block-confirmation')), findsOneWidget);
      expect(find.text('تم الحظر'), findsOneWidget);
      expect(find.text('لن تلتقيا مرة أخرى.'), findsOneWidget);
      expect(blockLink, findsNothing);
      // A blocked partner can still be reported while the window is open.
      expect(reportLink, findsOneWidget);
    });

    testWidgets('from the chat-ended screen', (tester) async {
      final connection = await openChat(tester);
      await endChat(tester, connection);

      await tapOn(tester, blockLink);
      expect(find.text('لن تلتقيا مرة أخرى. لن يعرف الطرف الآخر أنك حظرته.'), findsOneWidget);
      await tapOn(tester, find.byKey(const Key('confirm-block')));
      expect(connection.sentJson.last, {'type': 'block_partner', 'chatId': 'chat-1'});

      connection.emit(const Blocked('chat-1'));
      await tester.pumpAndSettle();
      expect(find.text('تم الحظر'), findsOneWidget);
    });

    testWidgets('block_expired shows a short Arabic message and hides the option', (tester) async {
      final connection = await openChat(tester);
      await endChat(tester, connection);
      await tapOn(tester, blockLink);
      await tapOn(tester, find.byKey(const Key('confirm-block')));

      connection.emit(const ServerError(code: 'block_expired'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 800));
      expect(find.text('انتهت مهلة حظر هذا الشخص.'), findsOneWidget);
      expect(blockLink, findsNothing);
      await letNoticesExpire(tester);
    });
  });

  group('suspension screen', () {
    void expectSuspendedScreen(WidgetTester tester) {
      expect(find.text('حسابك متوقف مؤقتًا'), findsOneWidget);
      expect(find.text(ar.suspendedBody), findsOneWidget);
      // No way to start a chat, and nothing of the other screens.
      expect(find.byType(FilledButton), findsNothing);
      expect(find.byKey(const Key('kind-boredom')), findsNothing);
      expect(find.text(ar.homeTitle), findsNothing);
      expect(find.text(ar.chatEndedTitle), findsNothing);
      expect(find.byType(SnackBar), findsNothing);
    }

    testWidgets('auth_ok with suspended: true', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);
      expect(find.text(ar.homeTitle), findsOneWidget);

      connection.emit(const AuthOk(suspended: true));
      await tester.pumpAndSettle();
      expectSuspendedScreen(tester);
    });

    testWidgets('chat_ended with reason account_suspended', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);

      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.accountSuspended));
      await tester.pumpAndSettle();
      expectSuspendedScreen(tester);
      expect(input, findsNothing);
      expect(sessionOf(tester).chat, isNull);
    });

    testWidgets('join_queue refused with account_suspended', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);
      await tapOn(tester, find.byKey(const Key('kind-boredom')));
      expect(find.text(ar.cancelSearch), findsOneWidget);

      connection.emit(const ServerError(code: 'account_suspended'));
      await tester.pumpAndSettle();
      expectSuspendedScreen(tester);
      expect(find.text(ar.cancelSearch), findsNothing);
    });

    testWidgets('closes an open sheet, and does not send anything afterwards', (tester) async {
      final connection = await openChat(tester);
      await tapOn(tester, optionsButton);
      expect(find.text(ar.reportOptionSubtitle), findsOneWidget);

      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.accountSuspended));
      await tester.pumpAndSettle();
      expectSuspendedScreen(tester);
      expect(find.text(ar.reportOptionSubtitle), findsNothing);
    });

    testWidgets('goes away when a later auth_ok is not suspended', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);
      connection.emit(const AuthOk(suspended: true));
      await tester.pumpAndSettle();
      expectSuspendedScreen(tester);

      connection.emit(const AuthOk());
      await tester.pumpAndSettle();
      expect(find.text('حسابك متوقف مؤقتًا'), findsNothing);
      expect(find.text(ar.homeTitle), findsOneWidget);
    });
  });

  group('help sheet', () {
    testWidgets('shows on help_suggested, once per chat, with no call button without a number', (tester) async {
      final connection = await openChat(tester);
      await exchange(tester, connection);
      await tester.enterText(input, 'مسودة');
      await tester.pump();

      connection.emit(const HelpSuggested('chat-1'));
      await tester.pumpAndSettle();

      expect(helpSheet, findsOneWidget);
      expect(find.text('يبدو أنك تمر بوقت صعب'), findsOneWidget);
      expect(find.text(ar.helpBody), findsOneWidget);
      expect(find.text('هذه الرسالة تظهر لك وحدك، ولا يراها الطرف الآخر.'), findsOneWidget);
      // No number was given at build time: no call button, and no digits anywhere on the sheet.
      expect(find.byKey(const Key('help-call')), findsNothing);
      expect(find.text(ar.helpCall), findsNothing);
      expect(find.byKey(const Key('help-no-number')), findsOneWidget);
      expect(find.text('إذا كنت في خطر الآن، اتصل بخدمات الطوارئ في بلدك أو تواصل مع شخص تثق به.'), findsOneWidget);
      final digits = find.descendant(of: helpSheet, matching: find.textContaining(RegExp(r'\d')));
      expect(digits, findsNothing);

      // "Back to the chat" closes it, and the chat is as it was, draft included.
      await tapOn(tester, find.byKey(const Key('help-back')));
      expect(helpSheet, findsNothing);
      expect(input, findsOneWidget);
      expect(tester.widget<TextField>(input).controller!.text, 'مسودة');
      expect(find.text('رسالته'), findsOneWidget);

      // At most once per chat.
      connection.emit(const HelpSuggested('chat-1'));
      await tester.pumpAndSettle();
      expect(helpSheet, findsNothing);
      // Nothing about it is ever sent to the server.
      expect(connection.sentJson.where((m) => m['type'] != 'join_queue' && m['type'] != 'send_message' && m['type'] != 'typing'), isEmpty);
    });

    testWidgets('with HELPLINE_NUMBER the call button shows it and opens the dialer', (tester) async {
      final dialed = <String>[];
      final connection = await openChat(tester, helplineNumber: '0000 111 222', dialed: dialed);

      connection.emit(const HelpSuggested('chat-1'));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('help-call')), findsOneWidget);
      expect(find.text('اتصل بجهة مساعدة الآن'), findsOneWidget);
      expect(find.text('0000 111 222'), findsOneWidget);
      expect(find.byKey(const Key('help-no-number')), findsNothing);
      expect(dialed, isEmpty);

      await tapOn(tester, find.byKey(const Key('help-call')));
      expect(dialed, ['0000 111 222']);
    });

    testWidgets('waits until the message being sent has finished', (tester) async {
      final connection = await openChat(tester);
      final pending = await sendText(tester, connection, 'اني تعبان كلش');

      // The signal arrives while the message is still on its way: nothing pops up yet.
      connection.emit(const HelpSuggested('chat-1'));
      await tester.pumpAndSettle();
      expect(helpSheet, findsNothing);

      connection.emit(
        MessageAck(clientMessageId: pending.clientMessageId, messageId: 'mine-1', sentAt: DateTime.utc(2026)),
      );
      await tester.pumpAndSettle();
      expect(helpSheet, findsOneWidget);
    });

    testWidgets('can show again in a new chat, and ignores another chat\'s signal', (tester) async {
      final connection = await openChat(tester);
      connection.emit(const HelpSuggested('some-other-chat'));
      await tester.pumpAndSettle();
      expect(helpSheet, findsNothing);

      connection.emit(const HelpSuggested('chat-1'));
      await tester.pumpAndSettle();
      await tapOn(tester, find.byKey(const Key('help-back')));
      await endChat(tester, connection);
      await tapOn(tester, find.widgetWithText(FilledButton, ar.newChat));
      await tapOn(tester, find.byKey(const Key('kind-boredom')));
      connection.emit(
        const Matched(chatId: 'chat-2', kind: ChatKind.boredom, yourRole: null, partnerGender: Gender.male),
      );
      await tester.pumpAndSettle();

      connection.emit(const HelpSuggested('chat-2'));
      await tester.pumpAndSettle();
      expect(helpSheet, findsOneWidget);
    });
  });

  group('messages refused by the safety filter', () {
    for (final (code, draft, text) in [
      ('message_blocked', 'كلام مخالف', 'لم تُرسل الرسالة لأنها تخالف قواعد المحادثة.'),
      (
        'personal_info_not_allowed',
        'رقمي 0770 123 4567',
        'لا يمكن مشاركة الأرقام أو الحسابات أو الإيميلات، حفاظًا على الخصوصية.',
      ),
    ]) {
      testWidgets('$code: the Arabic reason is shown and the draft goes back into the input', (tester) async {
        final connection = await openChat(tester);
        final refused = await sendText(tester, connection, draft);
        expect(tester.widget<TextField>(input).controller!.text, isEmpty);
        final typingBefore = connection.sent.whereType<TypingRequest>().length;

        connection.emit(ServerError(code: code, clientMessageId: refused.clientMessageId));
        await tester.pumpAndSettle();

        // The reason, above the input.
        expect(tester.widget<Text>(inputError).data, text);
        // The draft is back so the user can edit it, and it is no longer in the message list.
        expect(tester.widget<TextField>(input).controller!.text, draft);
        expect(sessionOf(tester).chat!.bubbles, isEmpty);
        expect(tester.widget<InkWell>(sendButton).onTap, isNotNull);
        // Putting the text back is not "typing", and nothing was re-sent.
        expect(connection.sent.whereType<TypingRequest>().length, typingBefore);
        expect(connection.sent.whereType<SendMessageRequest>(), hasLength(1));

        // Once the user edits the text, the reason goes away.
        await tester.enterText(input, 'كلام عادي');
        await tester.pump();
        expect(inputError, findsNothing);
      });
    }

    testWidgets('if the user already typed something else, that is kept and the reason stays under the message', (tester) async {
      final connection = await openChat(tester);
      final refused = await sendText(tester, connection, 'كلام مخالف');
      await tester.enterText(input, 'رسالة جديدة');
      await tester.pump();

      connection.emit(ServerError(code: 'message_blocked', clientMessageId: refused.clientMessageId));
      await tester.pumpAndSettle();

      expect(tester.widget<TextField>(input).controller!.text, 'رسالة جديدة');
      expect(inputError, findsNothing);
      expect(find.text('كلام مخالف'), findsOneWidget);
      expect(find.text('لم تُرسل الرسالة لأنها تخالف قواعد المحادثة.'), findsOneWidget);
    });

    testWidgets('other refusals (a link) keep the message in the list, as before', (tester) async {
      final connection = await openChat(tester);
      final refused = await sendText(tester, connection, 'شوف example.com');
      connection.emit(ServerError(code: 'links_not_allowed', clientMessageId: refused.clientMessageId));
      await tester.pumpAndSettle();

      expect(inputError, findsNothing);
      expect(tester.widget<TextField>(input).controller!.text, isEmpty);
      expect(find.text('الروابط غير مسموحة في المحادثة.'), findsOneWidget);
    });
  });

  group('options menu', () {
    testWidgets('shows a card for report and one for block, each with a title and subtitle, and a cancel button', (tester) async {
      await openChat(tester);
      await tapOn(tester, optionsButton);

      final report = find.byKey(const Key('option-report'));
      final block = find.byKey(const Key('option-block'));
      expect(report, findsOneWidget);
      expect(block, findsOneWidget);
      expect(find.descendant(of: report, matching: find.text('الإبلاغ عن المحادثة')), findsOneWidget);
      expect(find.descendant(of: report, matching: find.text('يُرسل للمراجعة وتنتهي المحادثة')), findsOneWidget);
      expect(find.descendant(of: block, matching: find.text('حظر هذا الشخص')), findsOneWidget);
      expect(find.descendant(of: block, matching: find.text('لن تلتقيا مرة أخرى')), findsOneWidget);
      // Each option is its own card with an icon tile.
      expect(find.descendant(of: report, matching: find.byType(IconTile)), findsOneWidget);
      expect(find.descendant(of: block, matching: find.byType(IconTile)), findsOneWidget);

      // Soft danger: the title is in the danger color, the card is not red.
      final reportTitle = tester.widget<Text>(find.descendant(of: report, matching: find.text('الإبلاغ عن المحادثة')));
      expect(reportTitle.style?.color, const Color(0xFFF2877A));
      final reportCard = tester.widget<Material>(find.descendant(of: report, matching: find.byType(Material)).first);
      expect(reportCard.color, isNot(const Color(0xFFF2877A)));
      final blockTitle = tester.widget<Text>(find.descendant(of: block, matching: find.text('حظر هذا الشخص')));
      expect(blockTitle.style?.color, isNot(const Color(0xFFF2877A)));

      // Cancel is a real full-width outlined button.
      final cancel = find.byKey(const Key('options-cancel'));
      expect(cancel, findsOneWidget);
      expect(find.descendant(of: cancel, matching: find.byType(OutlinedButton)), findsOneWidget);
      expect(tester.getSize(cancel).width, greaterThan(300));
      // The report card comes before (above) the block card, and cancel is last.
      expect(tester.getCenter(report).dy, lessThan(tester.getCenter(block).dy));
      expect(tester.getCenter(block).dy, lessThan(tester.getCenter(cancel).dy));
    });

    testWidgets('cancel closes the menu and sends nothing', (tester) async {
      final connection = await openChat(tester);
      await tapOn(tester, optionsButton);
      await tapOn(tester, find.byKey(const Key('options-cancel')));

      expect(find.byKey(const Key('option-report')), findsNothing);
      expect(connection.sent.whereType<ReportRequest>(), isEmpty);
      expect(connection.sent.whereType<BlockPartnerRequest>(), isEmpty);
      expect(input, findsOneWidget);
    });

    testWidgets('the report card opens the report sheet, the block card the confirm dialog', (tester) async {
      final connection = await openChat(tester);
      await tapOn(tester, optionsButton);
      await tapOn(tester, find.byKey(const Key('option-report')));
      expect(find.text(ar.reportSubtitle), findsOneWidget);
      await tapOn(tester, find.text(ar.cancel));

      await tapOn(tester, optionsButton);
      await tapOn(tester, find.byKey(const Key('option-block')));
      expect(find.text('حظر هذا الشخص؟'), findsOneWidget);
      await tapOn(tester, find.byKey(const Key('confirm-block')));
      expect(connection.sentJson.last, {'type': 'block_partner', 'chatId': 'chat-1'});
    });

    testWidgets('after a block, only the report card is left', (tester) async {
      final connection = await openChat(tester);
      await tapOn(tester, optionsButton);
      await tapOn(tester, find.byKey(const Key('option-block')));
      await tapOn(tester, find.byKey(const Key('confirm-block')));
      // Still in the chat while the answer is on its way: the block option is gone.
      await tapOn(tester, optionsButton);
      expect(find.byKey(const Key('option-report')), findsOneWidget);
      expect(find.byKey(const Key('option-block')), findsNothing);
      await tapOn(tester, find.byKey(const Key('options-cancel')));
      expect(connection.sent.whereType<BlockPartnerRequest>(), hasLength(1));
    });
  });

  group('help escalation', () {
    final helpStrip = find.byKey(const Key('help-strip'));

    /// Delivers a help_suggested and returns whether the sheet appeared. Closes it again.
    Future<bool> signal(WidgetTester tester, FakeConnection connection, HelpLevel level) async {
      connection.emit(HelpSuggested('chat-1', level: level));
      await tester.pumpAndSettle();
      final shown = tester.any(helpSheet);
      if (shown) await tapOn(tester, find.byKey(const Key('help-back')));
      return shown;
    }

    testWidgets('the sheet shows on concern, again on intent, and never a third time', (tester) async {
      final connection = await openChat(tester);

      expect(await signal(tester, connection, HelpLevel.concern), isTrue);
      expect(await signal(tester, connection, HelpLevel.concern), isFalse);
      expect(await signal(tester, connection, HelpLevel.intent), isTrue);
      expect(await signal(tester, connection, HelpLevel.intent), isFalse);
      expect(await signal(tester, connection, HelpLevel.concern), isFalse);
      expect(sessionOf(tester).helpSignal, 2);
    });

    testWidgets('intent first: the sheet shows once, and nothing after it', (tester) async {
      final connection = await openChat(tester);

      expect(await signal(tester, connection, HelpLevel.intent), isTrue);
      expect(await signal(tester, connection, HelpLevel.concern), isFalse);
      expect(await signal(tester, connection, HelpLevel.intent), isFalse);
      expect(sessionOf(tester).helpSignal, 1);
    });

    testWidgets('concern and intent while a message is sending: one sheet, at intent', (tester) async {
      final connection = await openChat(tester);
      final pending = await sendText(tester, connection, 'تعبت');
      connection.emit(const HelpSuggested('chat-1'));
      connection.emit(const HelpSuggested('chat-1', level: HelpLevel.intent));
      await tester.pumpAndSettle();
      expect(helpSheet, findsNothing);

      connection.emit(
        MessageAck(clientMessageId: pending.clientMessageId, messageId: 'mine-1', sentAt: DateTime.utc(2026)),
      );
      await tester.pumpAndSettle();
      expect(helpSheet, findsOneWidget);
      await tapOn(tester, find.byKey(const Key('help-back')));
      expect(sessionOf(tester).chat!.helpLevelShown, HelpLevel.intent);
      expect(await signal(tester, connection, HelpLevel.intent), isFalse);
    });

    testWidgets('the help chip appears after the first signal and opens the sheet at any time', (tester) async {
      final connection = await openChat(tester);
      expect(helpStrip, findsNothing);

      expect(await signal(tester, connection, HelpLevel.concern), isTrue);
      expect(helpStrip, findsOneWidget);
      expect(find.descendant(of: helpStrip, matching: find.text('مساعدة')), findsOneWidget);

      // Opens the sheet as often as the user wants, and never sends anything.
      final sentBefore = connection.sent.length;
      for (var i = 0; i < 3; i++) {
        await tapOn(tester, helpStrip);
        expect(helpSheet, findsOneWidget);
        await tapOn(tester, find.byKey(const Key('help-back')));
        expect(helpSheet, findsNothing);
      }
      expect(connection.sent.length, sentBefore);
      // Opening it by hand does not use up the automatic sheet for intent.
      expect(await signal(tester, connection, HelpLevel.intent), isTrue);
      expect(helpStrip, findsOneWidget);
    });

    testWidgets('the help chip is gone when the chat ends, and absent in the next chat', (tester) async {
      final connection = await openChat(tester);
      expect(await signal(tester, connection, HelpLevel.concern), isTrue);
      expect(helpStrip, findsOneWidget);

      await endChat(tester, connection);
      expect(helpStrip, findsNothing);

      await tapOn(tester, find.widgetWithText(FilledButton, ar.newChat));
      await tapOn(tester, find.byKey(const Key('kind-boredom')));
      connection.emit(
        const Matched(chatId: 'chat-2', kind: ChatKind.boredom, yourRole: null, partnerGender: Gender.male),
      );
      await tester.pumpAndSettle();
      expect(input, findsOneWidget);
      expect(helpStrip, findsNothing);
    });
  });
}
