import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/l10n/l10n.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

const _onboarded = onboardedPreferences;

const _matched = Matched(
  chatId: 'chat-1',
  kind: ChatKind.venting,
  yourRole: ChatRole.venter,
  partnerGender: Gender.female,
);

void main() {
  /// Home -> role sheet -> Waiting -> Chat, driven by the fake connection.
  Future<FakeConnection> openChat(WidgetTester tester) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: _onboarded);
    await tapOn(tester, find.byKey(const Key('kind-venting')));
    await tapOn(tester, find.byType(FilledButton));
    connection.emit(const Queued());
    connection.emit(_matched);
    await tester.pumpAndSettle();
    return connection;
  }

  Future<void> typeAndSend(WidgetTester tester, String text) async {
    await tester.enterText(find.byKey(const Key('message-input')), text);
    await tester.pump();
    await tapOn(tester, find.byKey(const Key('send')));
  }

  testWidgets('a fake connection drives Waiting -> Chat -> Chat ended', (tester) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: _onboarded);

    // Home -> role sheet -> Waiting
    await tapOn(tester, find.byKey(const Key('kind-venting')));
    await tapOn(tester, find.byType(FilledButton));

    expect(find.text('نبحث لك عن مستمع…'), findsOneWidget);
    expect(find.text('فضفضة · أريد أن أفضفض'), findsOneWidget);
    expect(connection.sentJson.single['type'], 'join_queue');

    connection.emit(const Queued());
    await tester.pumpAndSettle();
    expect(find.text(ar.cancelSearch), findsOneWidget);

    // Waiting -> Chat
    connection.emit(_matched);
    await tester.pumpAndSettle();

    expect(find.text(ar.cancelSearch), findsNothing);
    expect(find.text('مستمعة'), findsOneWidget);
    expect(find.text(ar.chatIntro(Gender.female)), findsOneWidget);
    expect(find.byKey(const Key('message-input')), findsOneWidget);

    // Send a message and get the ack.
    await typeAndSend(tester, '  مرحبا  ');
    final sent = connection.sent.last as SendMessageRequest;
    expect(sent.chatId, 'chat-1');
    expect(sent.text, 'مرحبا');
    expect(find.text('مرحبا'), findsOneWidget);
    expect(tester.widget<TextField>(find.byKey(const Key('message-input'))).controller!.text, isEmpty);

    connection.emit(
      MessageAck(clientMessageId: sent.clientMessageId, messageId: 'm-1', sentAt: DateTime.utc(2026)),
    );
    // Receive a message from the partner.
    connection.emit(
      IncomingMessage(chatId: 'chat-1', messageId: 'm-2', text: 'أهلًا، أنا أسمعك', sentAt: DateTime.utc(2026)),
    );
    await tester.pumpAndSettle();
    expect(find.text('أهلًا، أنا أسمعك'), findsOneWidget);

    // My bubble is on the left and the partner's on the right, as in the design.
    final mine = tester.getCenter(find.text('مرحبا')).dx;
    final theirs = tester.getCenter(find.text('أهلًا، أنا أسمعك')).dx;
    expect(mine, lessThan(195));
    expect(theirs, greaterThan(195));

    // Chat -> Chat ended
    connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.partnerEnded));
    await tester.pumpAndSettle();

    expect(find.text(ar.chatEndedTitle), findsOneWidget);
    expect(find.text('غادر الطرف الآخر المحادثة.'), findsOneWidget);
    expect(find.byKey(const Key('message-input')), findsNothing);

    // "New chat" returns to Home.
    await tapOn(tester, find.widgetWithText(FilledButton, ar.newChat));
    expect(find.text(ar.homeTitle), findsOneWidget);
  });

  testWidgets('Cancel on Waiting sends leave_queue and goes back to Home', (tester) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: _onboarded);
    await tapOn(tester, find.byKey(const Key('kind-boredom')));
    expect(find.text('نبحث لك عن غريب…'), findsOneWidget);

    await tapOn(tester, find.text(ar.cancelSearch));

    expect(connection.sentJson.last, {'type': 'leave_queue'});
    expect(find.text(ar.homeTitle), findsOneWidget);

    // A match that arrives after cancelling is ended at once instead of opening a chat.
    connection.emit(_matched);
    await tester.pumpAndSettle();
    expect(connection.sentJson.last, {'type': 'end_chat', 'chatId': 'chat-1'});
    expect(find.text(ar.homeTitle), findsOneWidget);
  });

  testWidgets('End asks for confirmation before sending end_chat', (tester) async {
    final connection = await openChat(tester);
    final before = connection.sent.length;

    await tapOn(tester, find.byKey(const Key('end-chat')));
    expect(find.text(ar.endDialogTitle), findsOneWidget);
    await tapOn(tester, find.text(ar.cancel));
    expect(connection.sent.length, before);
    expect(find.byKey(const Key('message-input')), findsOneWidget);

    await tapOn(tester, find.byKey(const Key('end-chat')));
    await tapOn(tester, find.byKey(const Key('confirm-end')));
    expect(connection.sentJson.last, {'type': 'end_chat', 'chatId': 'chat-1'});

    connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.youEnded));
    await tester.pumpAndSettle();
    expect(find.text(ar.chatEndedTitle), findsOneWidget);
    expect(find.text('أنهيت المحادثة.'), findsOneWidget);
  });

  testWidgets('the partner disconnecting closes an open confirm dialog too', (tester) async {
    final connection = await openChat(tester);
    await tapOn(tester, find.byKey(const Key('end-chat')));
    expect(find.text(ar.endDialogTitle), findsOneWidget);

    connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.partnerDisconnected));
    await tester.pumpAndSettle();

    expect(find.text(ar.endDialogTitle), findsNothing);
    expect(find.text('انقطع اتصال الطرف الآخر ولم يعد.'), findsOneWidget);
  });

  testWidgets('a socket drop while waiting keeps waiting and re-joins after reconnecting', (tester) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: _onboarded);
    await tapOn(tester, find.byKey(const Key('kind-boredom')));
    expect(connection.sent, hasLength(1));

    connection.setStatus(ConnectionStatus.offline);
    await tester.pumpAndSettle();
    expect(find.text(ar.waitingOffline), findsOneWidget);
    expect(find.text(ar.cancelSearch), findsOneWidget);

    connection.setStatus(ConnectionStatus.online);
    await tester.pumpAndSettle();
    expect(connection.sent, hasLength(2));
    expect(connection.sentJson.last['type'], 'join_queue');
    expect(find.text(ar.waitingSubtitle), findsOneWidget);
  });

  testWidgets('an error for one message is shown in Arabic under that message', (tester) async {
    final connection = await openChat(tester);

    for (final code in ['links_not_allowed', 'rate_limited', 'text_too_long']) {
      await typeAndSend(tester, 'رسالة $code');
      final sent = connection.sent.last as SendMessageRequest;
      connection.emit(ServerError(code: code, clientMessageId: sent.clientMessageId));
      await tester.pumpAndSettle();
      expect(find.text(ar.error(code)), findsOneWidget);
    }
    expect(find.text('الروابط غير مسموحة في المحادثة.'), findsOneWidget);
  });

  testWidgets('an error without a message shows an Arabic snackbar', (tester) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: _onboarded);
    await tapOn(tester, find.byKey(const Key('kind-boredom')));

    connection.emit(const ServerError(code: 'gender_required'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 800));

    expect(find.text(ar.error('gender_required')), findsOneWidget);
    expect(find.text(ar.homeTitle), findsOneWidget, reason: 'the search was refused, so back to Home');

    // Let the snackbar time out so no timer is left pending.
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
  });

  testWidgets('the input accepts at most 1000 characters and Send needs some text', (tester) async {
    final connection = await openChat(tester);
    final before = connection.sent.length;

    // Empty or whitespace-only text is not sent.
    await tapOn(tester, find.byKey(const Key('send')));
    await typeAndSend(tester, '    ');
    expect(connection.sent.length, before);

    await tester.enterText(find.byKey(const Key('message-input')), 'ب' * 1200);
    await tester.pump();
    final field = tester.widget<TextField>(find.byKey(const Key('message-input')));
    expect(field.controller!.text.length, 1000);
  });

  testWidgets('the chat header reflects the partner badge', (tester) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: _onboarded);
    await tapOn(tester, find.byKey(const Key('kind-boredom')));
    connection.emit(
      const Matched(
        chatId: 'chat-2',
        kind: ChatKind.boredom,
        yourRole: null,
        partnerGender: Gender.unspecified,
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('غريب'), findsOneWidget);
    expect(find.text(ar.chatIntro(Gender.unspecified)), findsOneWidget);
  });
}
