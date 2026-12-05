import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/l10n/l10n.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:material_ui/material_ui.dart';

import 'support/fakes.dart';

/// I am the venter and the partner is a female listener.
const _venting = Matched(
  chatId: 'chat-1',
  kind: ChatKind.venting,
  yourRole: ChatRole.venter,
  partnerGender: Gender.female,
);

const _resumed = ChatResumed(
  chatId: 'chat-1',
  kind: ChatKind.venting,
  yourRole: ChatRole.venter,
  partnerGender: Gender.female,
);

void main() {
  final banner = find.byKey(const Key('chat-banner'));
  final typingBubble = find.byKey(const Key('typing-bubble'));
  final input = find.byKey(const Key('message-input'));
  final sendButton = find.byKey(const Key('send'));
  final thanksCard = find.byKey(const Key('thanks-card'));
  final thankButton = find.byKey(const Key('thank-button'));
  final helpedBadge = find.byKey(const Key('helped-badge'));

  /// Home -> Waiting -> Chat. The app shows whatever chat the server announces.
  Future<FakeConnection> openChat(WidgetTester tester, [Matched matched = _venting]) async {
    final connection = FakeConnection();
    await pumpApp(tester, connection: connection, preferences: onboardedPreferences);
    await tapOn(tester, find.byKey(const Key('kind-boredom')));
    connection.emit(matched);
    await tester.pumpAndSettle();
    expect(input, findsOneWidget);
    return connection;
  }

  /// Opens a chat and ends it, landing on the chat-ended screen.
  Future<FakeConnection> openEndedChat(WidgetTester tester, [Matched matched = _venting]) async {
    final connection = await openChat(tester, matched);
    connection.emit(ChatEnded(chatId: matched.chatId, reason: ChatEndReason.partnerEnded));
    await tester.pumpAndSettle();
    expect(find.text(ar.chatEndedTitle), findsOneWidget);
    return connection;
  }

  Future<void> type(WidgetTester tester, String text) async {
    await tester.enterText(input, text);
    await tester.pump();
  }

  int count<T extends ClientMessage>(FakeConnection connection) => connection.sent.whereType<T>().length;

  bool sendEnabled(WidgetTester tester) => tester.widget<InkWell>(sendButton).onTap != null;

  /// Lets a snackbar time out so no timer is left pending at the end of a test.
  Future<void> letNoticesExpire(WidgetTester tester) async {
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
  }

  group('typing indicator', () {
    testWidgets('sends typing while the user types, at most once every 2 seconds', (tester) async {
      final connection = await openChat(tester);
      expect(count<TypingRequest>(connection), 0);

      await type(tester, 'م');
      expect(count<TypingRequest>(connection), 1);
      expect(connection.sentJson.last, {'type': 'typing', 'chatId': 'chat-1'});

      // More keystrokes inside the 2 seconds send nothing.
      await type(tester, 'مر');
      await tester.pump(const Duration(milliseconds: 1900));
      await type(tester, 'مرح');
      expect(count<TypingRequest>(connection), 1);

      await tester.pump(const Duration(milliseconds: 200));
      await type(tester, 'مرحب');
      expect(count<TypingRequest>(connection), 2);

      // Not typing: nothing more is sent, however long the draft stays.
      await tester.pump(const Duration(seconds: 10));
      expect(count<TypingRequest>(connection), 2);
    });

    testWidgets('an empty or whitespace-only input sends no typing', (tester) async {
      final connection = await openChat(tester);
      await type(tester, '   ');
      await type(tester, '');
      expect(count<TypingRequest>(connection), 0);
    });

    testWidgets('the typing bubble shows on partner_typing and hides after 4 seconds', (tester) async {
      final connection = await openChat(tester);
      expect(typingBubble, findsNothing);

      connection.emit(const PartnerTyping('chat-1'));
      await tester.pump();
      expect(typingBubble, findsOneWidget);
      expect(find.text('تكتب…'), findsOneWidget, reason: 'the partner badge is female');

      await tester.pump(const Duration(milliseconds: 3900));
      expect(typingBubble, findsOneWidget);
      await tester.pump(const Duration(milliseconds: 200));
      expect(typingBubble, findsNothing);
    });

    testWidgets('a new signal restarts the 4 seconds', (tester) async {
      final connection = await openChat(tester);
      connection.emit(const PartnerTyping('chat-1'));
      await tester.pump(const Duration(seconds: 3));
      connection.emit(const PartnerTyping('chat-1'));
      await tester.pump(const Duration(seconds: 3));
      expect(typingBubble, findsOneWidget, reason: '6 s after the first signal, 3 s after the second');
      await tester.pump(const Duration(milliseconds: 1100));
      expect(typingBubble, findsNothing);
    });

    testWidgets('the typing bubble hides as soon as a message arrives', (tester) async {
      final connection = await openChat(tester);
      connection.emit(const PartnerTyping('chat-1'));
      await tester.pump();
      expect(typingBubble, findsOneWidget);

      connection.emit(
        IncomingMessage(chatId: 'chat-1', messageId: 'm-1', text: 'أهلًا', sentAt: DateTime.utc(2026)),
      );
      await tester.pump();
      expect(typingBubble, findsNothing);
      expect(find.text('أهلًا'), findsOneWidget);

      // The old timer does not bring anything back or break later.
      await tester.pump(const Duration(seconds: 5));
      expect(typingBubble, findsNothing);
    });

    testWidgets('the wording follows the partner gender', (tester) async {
      final connection = await openChat(
        tester,
        const Matched(chatId: 'chat-1', kind: ChatKind.boredom, yourRole: null, partnerGender: Gender.male),
      );
      connection.emit(const PartnerTyping('chat-1'));
      await tester.pump();
      expect(find.text('يكتب…'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('the wording is neutral when the partner gender is unspecified', (tester) async {
      final connection = await openChat(
        tester,
        const Matched(
          chatId: 'chat-1',
          kind: ChatKind.boredom,
          yourRole: null,
          partnerGender: Gender.unspecified,
        ),
      );
      connection.emit(const PartnerTyping('chat-1'));
      await tester.pump();
      expect(find.text('جارٍ الكتابة…'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('my connection drops during a chat', () {
    testWidgets('stays on the chat with a banner, disables sending, then chat_resumed restores it', (tester) async {
      final connection = await openChat(tester);
      // One delivered message and one still on its way.
      await type(tester, 'رسالة أولى');
      await tapOn(tester, sendButton);
      final first = connection.sent.whereType<SendMessageRequest>().last;
      connection.emit(MessageAck(clientMessageId: first.clientMessageId, messageId: 'm-1', sentAt: DateTime.utc(2026)));
      await type(tester, 'رسالة ثانية');
      await tapOn(tester, sendButton);
      expect(banner, findsNothing);

      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();

      // Still the chat screen, with the banner.
      expect(find.text(ar.chatEndedTitle), findsNothing);
      expect(input, findsOneWidget);
      expect(find.text('انقطع اتصالك، نحاول إعادة الاتصال…'), findsOneWidget);
      // The message that was on its way is marked as not sent. It is not re-sent later.
      expect(find.text(ar.error('local_offline')), findsOneWidget);

      // Sending is disabled, and the draft is neither sent nor queued.
      final sentBefore = connection.sent.length;
      await type(tester, 'هل تسمعني؟');
      expect(sendEnabled(tester), isFalse);
      await tapOn(tester, sendButton);
      await tester.testTextInput.receiveAction(TextInputAction.send);
      await tester.pump();
      expect(connection.sent.length, sentBefore);
      expect(tester.widget<TextField>(input).controller!.text, 'هل تسمعني؟');

      // Reconnected, but the server has not confirmed the chat yet: still not sendable.
      connection.setStatus(ConnectionStatus.online);
      await tester.pumpAndSettle();
      expect(banner, findsOneWidget);
      expect(sendEnabled(tester), isFalse);

      connection.emit(_resumed);
      await tester.pumpAndSettle();

      // The banner is gone and the chat is as it was.
      expect(banner, findsNothing);
      expect(find.text('رسالة أولى'), findsOneWidget);
      expect(find.text('رسالة ثانية'), findsOneWidget);
      expect(find.text('مستمعة'), findsOneWidget);
      expect(sendEnabled(tester), isTrue);
      expect(connection.sent.length, sentBefore, reason: 'nothing was sent automatically after reconnecting');

      // The user can now send the draft.
      await tapOn(tester, sendButton);
      expect(connection.sent.whereType<SendMessageRequest>().last.text, 'هل تسمعني؟');

      // The 5-second "no answer" timer was cancelled by chat_resumed.
      await tester.pump(const Duration(seconds: 6));
      expect(input, findsOneWidget);
    });

    for (final (reason, text) in [
      (ChatEndReason.reconnectTimeout, 'انقطع اتصالك أكثر من 30 ثانية، فانتهت المحادثة.'),
      (ChatEndReason.partnerEnded, 'غادر الطرف الآخر المحادثة.'),
      (ChatEndReason.partnerDisconnected, 'انقطع اتصال الطرف الآخر ولم يعد.'),
    ]) {
      testWidgets('chat_ended (${reason.wire}) after reconnecting opens the chat-ended screen', (tester) async {
        final connection = await openChat(tester);
        connection.setStatus(ConnectionStatus.offline);
        await tester.pumpAndSettle();
        expect(banner, findsOneWidget);

        connection.setStatus(ConnectionStatus.online);
        connection.emit(ChatEnded(chatId: 'chat-1', reason: reason));
        await tester.pumpAndSettle();

        expect(find.text(ar.chatEndedTitle), findsOneWidget);
        expect(find.text(text), findsOneWidget);
        expect(input, findsNothing);
      });
    }

    testWidgets('if the server says nothing after reconnecting, the chat ends after 5 seconds', (tester) async {
      final connection = await openChat(tester);
      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();
      connection.setStatus(ConnectionStatus.online);
      await tester.pump(const Duration(milliseconds: 4900));
      expect(banner, findsOneWidget);

      await tester.pump(const Duration(milliseconds: 200));
      await tester.pumpAndSettle();
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
      expect(find.text('انقطع اتصالك بالخادم.'), findsOneWidget);
    });

    testWidgets('reconnects at once when the app returns to the foreground', (tester) async {
      final connection = await openChat(tester);
      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();
      expect(connection.reconnectNowCalls, 0);

      // The app goes to the background, in the order Android reports it.
      for (final state in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      expect(connection.reconnectNowCalls, 0);

      // And comes back.
      for (final state in [AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      expect(connection.reconnectNowCalls, 1);
    });

    testWidgets('End while offline leaves the chat, and a later chat_resumed is ended on the server', (tester) async {
      final connection = await openChat(tester);
      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();

      await tapOn(tester, find.byKey(const Key('end-chat')));
      await tapOn(tester, find.byKey(const Key('confirm-end')));
      expect(find.text(ar.chatEndedTitle), findsOneWidget);

      // The server still had the chat: the app closes it instead of ignoring it.
      connection.setStatus(ConnectionStatus.online);
      connection.emit(_resumed);
      await tester.pumpAndSettle();
      expect(connection.sentJson.last, {'type': 'end_chat', 'chatId': 'chat-1'});
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
    });
  });

  group('the partner drops during a chat', () {
    testWidgets('partner_away shows a live 30-second countdown, then partner_back restores sending', (tester) async {
      final connection = await openChat(tester);
      await type(tester, 'مسودة');
      expect(sendEnabled(tester), isTrue);

      connection.emit(const PartnerAway(chatId: 'chat-1', graceSeconds: 30));
      await tester.pump();

      expect(find.text('انقطع اتصال الطرف الآخر، ننتظره…'), findsOneWidget);
      final countdown = find.byKey(const Key('away-countdown'));
      expect(tester.widget<Text>(countdown).data, '30 ث');
      expect(sendEnabled(tester), isFalse);

      await tester.pump(const Duration(seconds: 1));
      expect(tester.widget<Text>(countdown).data, '29 ث');
      await tester.pump(const Duration(seconds: 9));
      expect(tester.widget<Text>(countdown).data, '20 ث');

      // Nothing can be sent, and nothing is kept for later.
      final sentBefore = connection.sent.length;
      await tapOn(tester, sendButton);
      expect(connection.sent.length, sentBefore);
      expect(tester.widget<TextField>(input).controller!.text, 'مسودة');

      connection.emit(const PartnerBack('chat-1'));
      await tester.pump();

      expect(find.text('عاد الطرف الآخر'), findsOneWidget);
      expect(find.text('انقطع اتصال الطرف الآخر، ننتظره…'), findsNothing);
      expect(countdown, findsNothing);
      expect(sendEnabled(tester), isTrue);
      expect(connection.sent.length, sentBefore, reason: 'the draft was not sent by itself');

      // The notice is brief.
      await tester.pump(const Duration(milliseconds: 2900));
      expect(find.text('عاد الطرف الآخر'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 200));
      expect(banner, findsNothing);

      // The countdown stopped with partner_back.
      await tester.pump(const Duration(seconds: 30));
      expect(banner, findsNothing);
      expect(input, findsOneWidget);
    });

    testWidgets('the countdown stops at zero and waits for the server', (tester) async {
      final connection = await openChat(tester);
      connection.emit(const PartnerAway(chatId: 'chat-1', graceSeconds: 3));
      await tester.pump();
      await tester.pump(const Duration(seconds: 10));
      expect(tester.widget<Text>(find.byKey(const Key('away-countdown'))).data, '0 ث');
      expect(input, findsOneWidget, reason: 'only the server ends the chat');
    });

    testWidgets('partner_away followed by chat_ended opens the chat-ended screen', (tester) async {
      final connection = await openChat(tester);
      connection.emit(const PartnerAway(chatId: 'chat-1', graceSeconds: 30));
      await tester.pump(const Duration(seconds: 30));
      expect(banner, findsOneWidget);

      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.partnerDisconnected));
      await tester.pumpAndSettle();

      expect(find.text(ar.chatEndedTitle), findsOneWidget);
      expect(find.text('انقطع اتصال الطرف الآخر ولم يعد.'), findsOneWidget);
      expect(banner, findsNothing);
    });

    testWidgets('End still works while the partner is away', (tester) async {
      final connection = await openChat(tester);
      connection.emit(const PartnerAway(chatId: 'chat-1', graceSeconds: 30));
      await tester.pump();

      await tapOn(tester, find.byKey(const Key('end-chat')));
      await tapOn(tester, find.byKey(const Key('confirm-end')));
      expect(connection.sentJson.last, {'type': 'end_chat', 'chatId': 'chat-1'});

      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.youEnded));
      await tester.pumpAndSettle();
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
    });

    testWidgets('a message refused with partner_away is marked under its bubble', (tester) async {
      final connection = await openChat(tester);
      await type(tester, 'مرحبا');
      await tapOn(tester, sendButton);
      final sent = connection.sent.whereType<SendMessageRequest>().last;
      connection.emit(ServerError(code: 'partner_away', clientMessageId: sent.clientMessageId));
      await tester.pumpAndSettle();
      expect(find.text('الطرف الآخر غير متصل الآن. لم تُرسل الرسالة.'), findsOneWidget);
    });
  });

  group('chat_resumed for a chat the app is not in', () {
    testWidgets('is ended on the server, so the partner is not left waiting', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);

      connection.emit(_resumed);
      await tester.pumpAndSettle();

      expect(connection.sentJson.single, {'type': 'end_chat', 'chatId': 'chat-1'});
      expect(find.text(ar.homeTitle), findsOneWidget);
    });
  });

  group('thanks button on the chat-ended screen', () {
    testWidgets('the venter can thank: sends thank_partner, confirms, and stays disabled', (tester) async {
      final connection = await openEndedChat(tester);

      expect(thanksCard, findsOneWidget);
      expect(find.text('هل ساعدتك هذه المحادثة؟'), findsOneWidget);
      expect(find.text('شكرًا للمستمعة'), findsOneWidget);
      expect(find.text('يُضاف شكرك إلى وسامها، دون أن يعرف أحد من أنت.'), findsOneWidget);
      expect(tester.widget<OutlinedButton>(thankButton).onPressed, isNotNull);

      await tapOn(tester, thankButton);
      expect(connection.sentJson.last, {'type': 'thank_partner', 'chatId': 'chat-1'});
      expect(tester.widget<OutlinedButton>(thankButton).onPressed, isNull, reason: 'disabled while sending');

      connection.emit(const ThanksSent('chat-1'));
      await tester.pumpAndSettle();
      expect(find.text('وصل شكرك'), findsOneWidget);
      expect(find.text('أُضيف شكرك إلى وسامها. لفتة جميلة منك.'), findsOneWidget);
      expect(tester.widget<OutlinedButton>(thankButton).onPressed, isNull);

      // A second tap sends nothing.
      await tapOn(tester, thankButton);
      expect(count<ThankPartnerRequest>(connection), 1);
    });

    testWidgets('the seeker can thank the giver, worded by role and gender', (tester) async {
      await openEndedChat(
        tester,
        const Matched(
          chatId: 'chat-1',
          kind: ChatKind.advice,
          yourRole: ChatRole.seeker,
          partnerGender: Gender.male,
        ),
      );
      expect(thanksCard, findsOneWidget);
      expect(find.text('شكرًا للناصح'), findsOneWidget);
      expect(find.text('يُضاف شكرك إلى وسامه، دون أن يعرف أحد من أنت.'), findsOneWidget);
    });

    for (final (name, matched) in [
      ('the listener', const Matched(chatId: 'chat-1', kind: ChatKind.venting, yourRole: ChatRole.listener, partnerGender: Gender.male)),
      ('the giver', const Matched(chatId: 'chat-1', kind: ChatKind.opinion, yourRole: ChatRole.giver, partnerGender: Gender.female)),
      ('anyone in boredom', const Matched(chatId: 'chat-1', kind: ChatKind.boredom, yourRole: null, partnerGender: Gender.female)),
    ]) {
      testWidgets('$name gets no thanks button', (tester) async {
        final connection = await openEndedChat(tester, matched);
        expect(thanksCard, findsNothing);
        expect(thankButton, findsNothing);
        expect(find.text(ar.thanksQuestion), findsNothing);
        expect(find.widgetWithText(FilledButton, ar.newChat), findsOneWidget);
        expect(count<ThankPartnerRequest>(connection), 0);
      });
    }

    for (final (code, text) in [
      ('thanks_not_allowed', 'الشكر متاح لمن طلب المساعدة فقط.'),
      ('already_thanked', 'سبق أن شكرت الطرف الآخر على هذه المحادثة.'),
      ('thanks_expired', 'انتهت مهلة الشكر لهذه المحادثة.'),
    ]) {
      testWidgets('$code shows a short Arabic message and disables the button', (tester) async {
        final connection = await openEndedChat(tester);
        await tapOn(tester, thankButton);

        connection.emit(ServerError(code: code));
        await tester.pumpAndSettle();

        expect(tester.widget<Text>(find.byKey(const Key('thanks-caption'))).data, text);
        expect(tester.widget<OutlinedButton>(thankButton).onPressed, isNull);
        expect(find.byType(SnackBar), findsNothing, reason: 'shown in the card, not as a passing notice');
        await tapOn(tester, thankButton);
        expect(count<ThankPartnerRequest>(connection), 1);
      });
    }

    testWidgets('while offline, thanking shows a message and can be tried again', (tester) async {
      final connection = await openEndedChat(tester);
      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();

      await tapOn(tester, thankButton);
      expect(count<ThankPartnerRequest>(connection), 0);
      expect(find.text('لا يوجد اتصال بالخادم. حاول بعد قليل.'), findsOneWidget);
      expect(tester.widget<OutlinedButton>(thankButton).onPressed, isNotNull);

      connection.setStatus(ConnectionStatus.online);
      await tester.pumpAndSettle();
      await tapOn(tester, thankButton);
      expect(count<ThankPartnerRequest>(connection), 1);
      await letNoticesExpire(tester);
    });

    testWidgets('the thanks card belongs to one chat: a new chat starts clean', (tester) async {
      final connection = await openEndedChat(tester);
      await tapOn(tester, thankButton);
      connection.emit(const ThanksSent('chat-1'));
      await tester.pumpAndSettle();

      await tapOn(tester, find.widgetWithText(FilledButton, ar.newChat));
      await tapOn(tester, find.byKey(const Key('kind-boredom')));
      connection.emit(
        const Matched(chatId: 'chat-2', kind: ChatKind.venting, yourRole: ChatRole.venter, partnerGender: Gender.male),
      );
      await tester.pumpAndSettle();
      connection.emit(const ChatEnded(chatId: 'chat-2', reason: ChatEndReason.partnerEnded));
      await tester.pumpAndSettle();

      expect(find.text('شكرًا للمستمع'), findsOneWidget);
      expect(tester.widget<OutlinedButton>(thankButton).onPressed, isNotNull);
    });
  });

  group('helped badge in the chat header', () {
    testWidgets('shows for a listener with thanks, worded by gender', (tester) async {
      await openChat(
        tester,
        const Matched(
          chatId: 'chat-1',
          kind: ChatKind.venting,
          yourRole: ChatRole.venter,
          partnerGender: Gender.female,
          partnerThanks: 40,
        ),
      );
      expect(helpedBadge, findsOneWidget);
      expect(find.text('ساعدت 40 شخصًا'), findsOneWidget);
    });

    testWidgets('shows for a giver with thanks', (tester) async {
      await openChat(
        tester,
        const Matched(
          chatId: 'chat-1',
          kind: ChatKind.advice,
          yourRole: ChatRole.seeker,
          partnerGender: Gender.male,
          partnerThanks: 1,
        ),
      );
      expect(find.text('ساعد شخصًا واحدًا'), findsOneWidget);
    });

    testWidgets('is hidden when the partner has no thanks yet', (tester) async {
      await openChat(tester);
      expect(helpedBadge, findsNothing);
    });

    for (final (partner, kind, myRole) in [
      ('the venter', ChatKind.venting, ChatRole.listener),
      ('the seeker', ChatKind.opinion, ChatRole.giver),
      ('a boredom partner', ChatKind.boredom, null),
    ]) {
      testWidgets('is hidden when the partner is $partner, even with thanks', (tester) async {
        await openChat(
          tester,
          Matched(chatId: 'chat-1', kind: kind, yourRole: myRole, partnerGender: Gender.male, partnerThanks: 12),
        );
        expect(helpedBadge, findsNothing);
        expect(find.textContaining('ساعد'), findsNothing);
      });
    }

    testWidgets('chat_resumed updates the count', (tester) async {
      final connection = await openChat(tester);
      expect(helpedBadge, findsNothing);
      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();
      connection.setStatus(ConnectionStatus.online);
      connection.emit(
        const ChatResumed(
          chatId: 'chat-1',
          kind: ChatKind.venting,
          yourRole: ChatRole.venter,
          partnerGender: Gender.female,
          partnerThanks: 3,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('ساعدت 3 أشخاص'), findsOneWidget);
    });
  });

  group('you_were_thanked', () {
    const message = 'وصلك شكر من الطرف الآخر. شكرًا لأنك كنت هنا.';

    testWidgets('shows a short message on Home', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);

      connection.emit(const YouWereThanked('chat-9'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 800));

      expect(find.text(message), findsOneWidget);
      expect(find.text(ar.homeTitle), findsOneWidget, reason: 'it does not take over the screen');

      // It goes away by itself.
      await letNoticesExpire(tester);
      expect(find.text(message), findsNothing);
    });

    testWidgets('shows during a chat without interrupting it', (tester) async {
      final connection = await openChat(tester);
      await type(tester, 'مسودة');

      connection.emit(const YouWereThanked('chat-1'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 800));

      expect(find.text(message), findsOneWidget);
      expect(input, findsOneWidget);
      expect(tester.widget<TextField>(input).controller!.text, 'مسودة');
      await letNoticesExpire(tester);
    });

    testWidgets('shows on the waiting and chat-ended screens too', (tester) async {
      final connection = FakeConnection();
      await pumpApp(tester, connection: connection, preferences: onboardedPreferences);
      await tapOn(tester, find.byKey(const Key('kind-boredom')));
      connection.emit(const YouWereThanked('chat-9'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 800));
      expect(find.text(message), findsOneWidget);
      expect(find.text(ar.cancelSearch), findsOneWidget);
      await letNoticesExpire(tester);

      connection.emit(_venting);
      connection.emit(const ChatEnded(chatId: 'chat-1', reason: ChatEndReason.youEnded));
      await tester.pumpAndSettle();
      connection.emit(const YouWereThanked('chat-1'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 800));
      expect(find.text(message), findsOneWidget);
      expect(find.text(ar.chatEndedTitle), findsOneWidget);
      await letNoticesExpire(tester);
    });
  });
}
