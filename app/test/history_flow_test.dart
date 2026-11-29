import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/history/history_store.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

const _matched = Matched(
  chatId: 'chat-1',
  kind: ChatKind.venting,
  yourRole: ChatRole.venter,
  partnerGender: Gender.female,
);

void main() {
  final input = find.byKey(const Key('message-input'));
  final sendButton = find.byKey(const Key('send'));
  final navHistory = find.byKey(const Key('nav-history'));
  final navHome = find.byKey(const Key('nav-home'));
  final savedLine = find.byKey(const Key('saved-on-device'));

  Future<List<ChatSummary>> savedChats(WidgetTester tester, HistoryStore store) async {
    await tester.pump();
    return (await tester.runAsync(store.listChats))!;
  }

  Future<List<HistoryMessage>> savedMessages(WidgetTester tester, HistoryStore store) async {
    final chats = await savedChats(tester, store);
    if (chats.isEmpty) return const [];
    return (await tester.runAsync(() => store.messages(chats.single.id)))!;
  }

  Future<(FakeConnection, HistoryStore)> openChat(WidgetTester tester, {bool saving = true}) async {
    final connection = FakeConnection();
    final store = memoryHistoryStore(tester);
    await pumpApp(
      tester,
      connection: connection,
      history: store,
      preferences: {...onboardedPreferences, 'save_history': saving},
    );
    await tapOn(tester, find.byKey(const Key('kind-boredom')));
    connection.emit(_matched);
    await tester.pumpAndSettle();
    expect(input, findsOneWidget);
    return (connection, store);
  }

  Future<SendMessageRequest> send(WidgetTester tester, FakeConnection connection, String text) async {
    await tester.enterText(input, text);
    await tester.pump();
    await tapOn(tester, sendButton);
    return connection.sent.whereType<SendMessageRequest>().last;
  }

  void ack(FakeConnection connection, SendMessageRequest request, String messageId, DateTime at) {
    connection.emit(MessageAck(clientMessageId: request.clientMessageId, messageId: messageId, sentAt: at));
  }

  /// Puts saved chats in the store before the app starts.
  Future<HistoryStore> seed(WidgetTester tester, List<(ChatKind, ChatRole?, DateTime, List<String>)> chats) async {
    final store = memoryHistoryStore(tester);
    await tester.runAsync(() async {
      var n = 0;
      for (final (kind, role, at, texts) in chats) {
        final id = await store.startChat(
          serverChatId: 'seed-${n++}',
          kind: kind,
          myRole: role,
          partnerGender: Gender.male,
          startedAt: at,
        );
        for (final (i, text) in texts.indexed) {
          await store.addMessage(
            chatId: id,
            messageId: 'm-$n-$i',
            mine: i.isOdd,
            text: text,
            sentAt: at.add(Duration(seconds: i)),
          );
        }
      }
    });
    return store;
  }

  Future<HistoryStore> openHistory(WidgetTester tester, HistoryStore store, {bool saving = true}) async {
    await pumpApp(
      tester,
      connection: FakeConnection(),
      history: store,
      preferences: {...onboardedPreferences, 'save_history': saving},
    );
    await tapOn(tester, navHistory);
    return store;
  }

  group('saving messages', () {
    testWidgets('saves each delivered message as it arrives or is acknowledged, from both sides', (tester) async {
      final (connection, store) = await openChat(tester);

      // The chat is recorded as soon as it starts.
      final started = await savedChats(tester, store);
      expect(started.single.kind, ChatKind.venting);
      expect(started.single.myRole, ChatRole.venter);
      expect(started.single.partnerGender, Gender.female);
      expect(started.single.endedAt, isNull);

      connection.emit(
        IncomingMessage(chatId: 'chat-1', messageId: 'p-1', text: 'هلا بيك', sentAt: DateTime.utc(2026, 11, 28, 10)),
      );
      await tester.pumpAndSettle();
      expect((await savedMessages(tester, store)).map((m) => (m.text, m.mine)), [('هلا بيك', false)]);

      // My message is saved only once the server acknowledges it.
      final mine = await send(tester, connection, 'شكرًا');
      expect(await savedMessages(tester, store), hasLength(1));
      ack(connection, mine, 'me-1', DateTime.utc(2026, 11, 28, 10, 1));
      await tester.pumpAndSettle();

      final messages = await savedMessages(tester, store);
      expect(messages.map((m) => (m.text, m.mine)), [('هلا بيك', false), ('شكرًا', true)]);
      expect(messages.last.sentAt.toUtc(), DateTime.utc(2026, 11, 28, 10, 1));

      // Already saved while the chat is still open: a crash now loses nothing.
      expect((await savedChats(tester, store)).single.endedAt, isNull);

      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.partnerEnded));
      await tester.pumpAndSettle();
      final ended = await tester.runAsync(() => store.db.select(store.db.chats).getSingle());
      expect(ended!.endReason, 'partner_ended');
      expect(ended.endedAt, isNotNull);
    });

    testWidgets('never saves refused or unsent messages', (tester) async {
      final (connection, store) = await openChat(tester);

      for (final code in ['message_blocked', 'personal_info_not_allowed', 'links_not_allowed', 'rate_limited']) {
        final refused = await send(tester, connection, 'رسالة مرفوضة');
        connection.emit(ServerError(code: code, clientMessageId: refused.clientMessageId));
        await tester.pumpAndSettle();
        await tester.enterText(input, '');
      }
      // Sent, but never acknowledged before the connection dropped.
      await send(tester, connection, 'ما وصلت');
      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();

      expect(await savedMessages(tester, store), isEmpty);
    });

    testWidgets('with saving OFF nothing is saved, and the ended screen does not claim it', (tester) async {
      final (connection, store) = await openChat(tester, saving: false);
      connection.emit(IncomingMessage(chatId: 'chat-1', messageId: 'p-1', text: 'هلا', sentAt: DateTime.utc(2026)));
      final mine = await send(tester, connection, 'مرحبا');
      ack(connection, mine, 'me-1', DateTime.utc(2026));
      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.youEnded));
      await tester.pumpAndSettle();

      expect(await savedChats(tester, store), isEmpty);
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
      expect(savedLine, findsNothing);
      expect(find.text('حُفظت المحادثة على هاتفك فقط'), findsNothing);
    });

    testWidgets('with saving ON the ended screen says the chat is saved on this phone only', (tester) async {
      final (connection, _) = await openChat(tester);
      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.youEnded));
      await tester.pumpAndSettle();

      expect(savedLine, findsOneWidget);
      expect(find.text('حُفظت المحادثة على هاتفك فقط'), findsOneWidget);
    });
  });

  group('history screen', () {
    testWidgets('bottom navigation switches between Home and History, and Back returns to Home', (tester) async {
      await openHistory(tester, memoryHistoryStore(tester));
      expect(find.text('محادثاتك'), findsOneWidget);
      expect(find.text(ar.homeTitle), findsNothing);
      expect(find.text('الرئيسية'), findsOneWidget);
      expect(find.text('المحادثات'), findsOneWidget);

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(ar.homeTitle), findsOneWidget);

      await tapOn(tester, navHistory);
      await tapOn(tester, navHome);
      expect(find.text(ar.homeTitle), findsOneWidget);
    });

    testWidgets('the bottom navigation is not shown while waiting or chatting', (tester) async {
      final (_, _) = await openChat(tester);
      expect(navHistory, findsNothing);
    });

    testWidgets('empty state, the saving switch and the privacy banner', (tester) async {
      await openHistory(tester, memoryHistoryStore(tester));

      expect(find.text('حفظ المحادثات على هذا الهاتف'), findsOneWidget);
      expect(find.text('محفوظة على هذا الهاتف فقط، ولا نملك نسخة منها.'), findsOneWidget);
      expect(find.text('لا توجد محادثات بعد. محادثاتك القادمة ستظهر هنا.'), findsOneWidget);
      expect(tester.widget<Switch>(find.byKey(const Key('save-history-switch'))).value, isTrue);
      expect(find.byKey(const Key('delete-all')), findsNothing);
    });

    testWidgets('lists each chat with its type, my role, a relative date and the last message', (tester) async {
      final now = DateTime.now();
      final store = await seed(tester, [
        (ChatKind.advice, ChatRole.giver, now.subtract(const Duration(days: 30)), ['السؤال', 'جرّب تكتب أهدافك بورقة']),
        (ChatKind.venting, ChatRole.venter, now, ['هلا', 'كثرة المواد، وأحس الوقت ما يكفي.']),
        (ChatKind.boredom, null, now.subtract(const Duration(days: 1)), []),
      ]);
      await openHistory(tester, store);

      final cards = find.byWidgetPredicate((w) => w is InkWell && w.key.toString().contains('history-chat-'));
      expect(cards, findsNWidgets(3));
      // Newest first.
      expect(tester.getCenter(find.text('فضفضة')).dy, lessThan(tester.getCenter(find.text('ملل')).dy));
      expect(tester.getCenter(find.text('ملل')).dy, lessThan(tester.getCenter(find.text('نصيحة')).dy));

      expect(find.text('كنت صاحب المشكلة'), findsOneWidget);
      expect(find.text('قدّمت نصيحة'), findsOneWidget);
      expect(find.text('دردشة'), findsOneWidget);
      expect(find.text('اليوم'), findsOneWidget);
      expect(find.text('أمس'), findsOneWidget);
      expect(find.text('كثرة المواد، وأحس الوقت ما يكفي.'), findsOneWidget);
      expect(find.text('جرّب تكتب أهدافك بورقة'), findsOneWidget);
      expect(find.text('لا توجد رسائل'), findsOneWidget);
      // The preview is one line.
      final preview = tester.widget<Text>(find.text('كثرة المواد، وأحس الوقت ما يكفي.'));
      expect(preview.maxLines, 1);
    });

    testWidgets('a chat saved during this session appears in the list', (tester) async {
      final (connection, _) = await openChat(tester);
      connection.emit(IncomingMessage(chatId: 'chat-1', messageId: 'p-1', text: 'أهلًا', sentAt: DateTime.now()));
      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.partnerEnded));
      await tester.pumpAndSettle();
      await tapOn(tester, find.widgetWithText(FilledButton, ar.newChat));
      await tapOn(tester, navHistory);

      expect(find.text('أهلًا'), findsOneWidget);
      expect(find.text('اليوم'), findsOneWidget);
    });

    testWidgets('long-press deletes one chat after confirming', (tester) async {
      final store = await seed(tester, [
        (ChatKind.venting, ChatRole.venter, DateTime.now(), ['أول محادثة']),
        (ChatKind.opinion, ChatRole.seeker, DateTime.now().subtract(const Duration(hours: 1)), ['ثاني محادثة']),
      ]);
      await openHistory(tester, store);

      await tester.longPress(find.text('أول محادثة'));
      await tester.pumpAndSettle();
      expect(find.text('حذف هذه المحادثة؟'), findsOneWidget);
      await tapOn(tester, find.text(ar.cancel));
      expect(find.text('أول محادثة'), findsOneWidget);

      await tester.longPress(find.text('أول محادثة'));
      await tester.pumpAndSettle();
      await tapOn(tester, find.byKey(const Key('confirm-delete-chat')));

      expect(find.text('أول محادثة'), findsNothing);
      expect(find.text('ثاني محادثة'), findsOneWidget);
      expect(await savedChats(tester, store), hasLength(1));
    });

    testWidgets('"delete all" deletes everything after confirming', (tester) async {
      final store = await seed(tester, [
        (ChatKind.venting, ChatRole.venter, DateTime.now(), ['أ']),
        (ChatKind.boredom, null, DateTime.now(), ['ب']),
      ]);
      await openHistory(tester, store);

      await tapOn(tester, find.byKey(const Key('delete-all')));
      expect(find.text('حذف كل المحادثات؟'), findsOneWidget);
      await tapOn(tester, find.text(ar.cancel));
      expect(await savedChats(tester, store), hasLength(2));

      await tapOn(tester, find.byKey(const Key('delete-all')));
      await tapOn(tester, find.byKey(const Key('confirm-delete-all')));
      expect(await savedChats(tester, store), isEmpty);
      expect(find.text(ar.historyEmpty), findsOneWidget);
    });

    testWidgets('turning saving OFF asks whether to delete; "stop only" keeps the history', (tester) async {
      final store = await seed(tester, [(ChatKind.venting, ChatRole.venter, DateTime.now(), ['محفوظة'])]);
      await openHistory(tester, store);

      await tapOn(tester, find.byKey(const Key('save-history-switch')));
      expect(find.text('إيقاف حفظ المحادثات؟'), findsOneWidget);
      // Cancel: still on.
      await tapOn(tester, find.text(ar.cancel));
      expect(tester.widget<Switch>(find.byKey(const Key('save-history-switch'))).value, isTrue);

      await tapOn(tester, find.byKey(const Key('save-history-switch')));
      await tapOn(tester, find.byKey(const Key('stop-saving-only')));
      expect(tester.widget<Switch>(find.byKey(const Key('save-history-switch'))).value, isFalse);
      expect(find.text('محفوظة'), findsOneWidget);
      expect(await savedChats(tester, store), hasLength(1));

      // Back on: no question asked.
      await tapOn(tester, find.byKey(const Key('save-history-switch')));
      expect(find.text('إيقاف حفظ المحادثات؟'), findsNothing);
      expect(tester.widget<Switch>(find.byKey(const Key('save-history-switch'))).value, isTrue);
    });

    testWidgets('turning saving OFF with "stop and delete all" deletes the history, and new chats are not saved', (tester) async {
      final store = await seed(tester, [(ChatKind.venting, ChatRole.venter, DateTime.now(), ['محفوظة'])]);
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, history: store, preferences: onboardedPreferences);
      await tapOn(tester, navHistory);

      await tapOn(tester, find.byKey(const Key('save-history-switch')));
      await tapOn(tester, find.byKey(const Key('stop-saving-delete')));
      expect(await savedChats(tester, store), isEmpty);
      expect(find.text('حفظ المحادثات متوقف، فلن تظهر هنا محادثات جديدة.'), findsOneWidget);

      // A new chat is not saved.
      await tapOn(tester, navHome);
      await tapOn(tester, find.byKey(const Key('kind-boredom')));
      connection.emit(_matched);
      await tester.pumpAndSettle();
      connection.emit(IncomingMessage(chatId: 'chat-1', messageId: 'p-1', text: 'هلا', sentAt: DateTime.now()));
      await tester.pumpAndSettle();
      expect(await savedChats(tester, store), isEmpty);
    });
  });

  group('transcript', () {
    testWidgets('is read-only: the same bubbles, with no input, report, block or end', (tester) async {
      final store = await seed(tester, [
        (ChatKind.venting, ChatRole.venter, DateTime.now(), ['رسالته الأولى', 'ردّي عليه', 'رسالته الثانية']),
      ]);
      await openHistory(tester, store);
      await tapOn(tester, find.text('رسالته الثانية'));

      // The header: type and date. The date is also the chip before the first message.
      expect(find.text('فضفضة'), findsOneWidget);
      expect(find.text('اليوم'), findsNWidgets(2));
      // The messages, as bubbles: mine on the left, the partner's on the right.
      expect(find.text('رسالته الأولى'), findsOneWidget);
      expect(tester.getCenter(find.text('ردّي عليه')).dx, lessThan(195));
      expect(tester.getCenter(find.text('رسالته الأولى')).dx, greaterThan(195));
      expect(
        tester.getCenter(find.text('رسالته الأولى')).dy,
        lessThan(tester.getCenter(find.text('رسالته الثانية')).dy),
      );
      // Nothing to type, send, report, block or end.
      expect(find.byType(TextField), findsNothing);
      expect(find.byKey(const Key('send')), findsNothing);
      expect(find.byKey(const Key('chat-options')), findsNothing);
      expect(find.byKey(const Key('end-chat')), findsNothing);
      expect(find.text(ar.reportThisChat), findsNothing);
      expect(find.text(ar.blockThisPerson), findsNothing);

      // Back returns to the list.
      await tapOn(tester, find.byKey(const Key('transcript-back')));
      expect(find.text('محادثاتك'), findsOneWidget);
    });

    testWidgets('can be deleted from its header after confirming', (tester) async {
      final store = await seed(tester, [(ChatKind.boredom, null, DateTime.now(), ['مرحبا'])]);
      await openHistory(tester, store);
      await tapOn(tester, find.text('مرحبا'));

      await tapOn(tester, find.byKey(const Key('transcript-delete')));
      await tapOn(tester, find.byKey(const Key('confirm-delete-chat')));

      expect(find.text('محادثاتك'), findsOneWidget);
      expect(find.text(ar.historyEmpty), findsOneWidget);
      expect(await savedChats(tester, store), isEmpty);
    });
  });
}
