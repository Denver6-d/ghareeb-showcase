import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/history/history_store.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:ghareeb/network/server_config.dart';
import 'package:ghareeb/state/account.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fakes.dart';

// The user's own account: its id on screen, "Delete my account", and what the app does when
// the server confirms the deletion (wipe this phone, go back to Welcome).

const _accountId = '0b6f6a52-8c1e-4d4f-9a53-3f1f2f0b7c11';
const _site = 'https://denver6-d.github.io/ghareeb-showcase';

final _navAccount = find.byKey(const Key('nav-account'));
final _idText = find.byKey(const Key('account-id'));
final _copy = find.byKey(const Key('copy-account-id'));
final _delete = find.byKey(const Key('delete-account'));
final _confirm = find.byKey(const Key('confirm-delete-account'));
final _error = find.byKey(const Key('delete-account-error'));
final _consentBox = find.byKey(const Key('consent-box'));

AccountState _accountOf(WidgetTester tester) =>
    ProviderScope.containerOf(tester.element(find.byType(MaterialApp))).read(accountProvider);

/// Lets work that needs real time (the history database) finish, then redraws.
Future<void> _settleReal(WidgetTester tester) async {
  await tester.pumpAndSettle();
  await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
  await tester.pumpAndSettle();
}

/// The app on Home, signed in as [_accountId], with one saved chat and non-default settings.
Future<(FakeConnection, HistoryStore, SharedPreferences)> _signedIn(
  WidgetTester tester, {
  String language = 'en',
  List<Uri>? opened,
}) async {
  final connection = FakeConnection();
  final store = memoryHistoryStore(tester);
  await tester.runAsync(() async {
    final id = await store.startChat(
      serverChatId: 'saved-chat',
      kind: ChatKind.venting,
      myRole: ChatRole.venter,
      partnerGender: Gender.male,
      startedAt: DateTime.now(),
    );
    await store.addMessage(chatId: id, messageId: 'm-1', mine: true, text: 'a saved message', sentAt: DateTime.now());
  });
  final prefs = await pumpApp(
    tester,
    connection: connection,
    history: store,
    opened: opened,
    preferences: {...onboardedPreferences, 'language': language, 'save_history': false},
  );
  connection.emit(const AuthOk(accountId: _accountId));
  await tester.pumpAndSettle();
  return (connection, store, prefs);
}

Future<int> _savedChatCount(WidgetTester tester, HistoryStore store) async {
  await tester.pump();
  return (await tester.runAsync(store.listChats))!.length;
}

void main() {
  group('protocol', () {
    test('delete_account carries a type and nothing else', () {
      expect(const DeleteAccountRequest().toJson(), {'type': 'delete_account'});
    });

    test('auth_ok carries the account id; an old server sends none', () {
      final withId = parseServerMessage('{ "type": "auth_ok", "accountId": "$_accountId" }') as AuthOk;
      expect(withId.accountId, _accountId);
      expect(withId.suspended, isFalse);

      final suspended =
          parseServerMessage('{ "type": "auth_ok", "accountId": "$_accountId", "suspended": true }') as AuthOk;
      expect(suspended.accountId, _accountId);
      expect(suspended.suspended, isTrue);

      expect((parseServerMessage('{ "type": "auth_ok" }') as AuthOk).accountId, isNull);
      expect((parseServerMessage('{ "type": "auth_ok", "accountId": 7 }') as AuthOk).accountId, isNull);
      expect((parseServerMessage('{ "type": "auth_ok", "accountId": "" }') as AuthOk).accountId, isNull);
    });

    test('account_deleted', () {
      expect(parseServerMessage('{ "type": "account_deleted" }'), isA<AccountDeleted>());
    });
  });

  group('the connection after account_deleted', () {
    late FakeTransport transport;
    late MemoryTokenStore tokens;
    late FakeAccountApi api;
    late ServerConnection connection;
    late List<ServerMessage> messages;

    Future<void> connect() async {
      transport = FakeTransport();
      tokens = MemoryTokenStore('saved');
      api = FakeAccountApi();
      connection = ServerConnection(
        config: const ServerConfig('http://10.0.2.2:8080'),
        tokenStore: tokens,
        accountApi: api,
        transport: transport,
        backoff: (_) => Duration.zero,
      );
      messages = [];
      connection.messages.listen(messages.add);
      addTearDown(connection.dispose);
      connection.start();
      await pumpEventQueue();
      transport.links.single.serverSends({'type': 'auth_ok', 'accountId': _accountId});
      await pumpEventQueue();
      expect(connection.currentStatus, ConnectionStatus.online);
    }

    test('throws the token away, tells the app, and does not reconnect', () async {
      await connect();
      expect(connection.send(const DeleteAccountRequest()), isTrue);
      expect(transport.links.single.sentJson.last, {'type': 'delete_account'});

      transport.links.single.serverSends({'type': 'account_deleted'});
      await pumpEventQueue();

      expect(tokens.token, isNull);
      expect(tokens.deletes, 1);
      expect(messages.last, isA<AccountDeleted>());
      expect(connection.currentStatus, ConnectionStatus.offline);

      // The server closes the socket afterwards. Nothing reconnects, and no account is created:
      // with a zero backoff a reconnect would have happened by now.
      await transport.links.single.serverCloses();
      await pumpEventQueue();
      expect(transport.links, hasLength(1));
      expect(api.created, 0);
      expect(connection.send(const LeaveQueueRequest()), isFalse);
    });

    test('the server closes the socket while the token is still being erased: no reconnect, no new account', () async {
      await connect();
      final gate = Completer<void>();
      tokens.deleteGate = gate.future;

      // As the real server does: the message, then the close, with nothing in between.
      transport.links.single.serverSends({'type': 'account_deleted'});
      await transport.links.single.serverCloses();
      await pumpEventQueue();

      // The token is not erased yet. Nothing may happen until it is.
      expect(tokens.token, 'saved');
      expect(transport.links, hasLength(1), reason: 'the close is not treated as a dropped connection');
      expect(api.created, 0);
      expect(messages.whereType<AccountDeleted>(), isEmpty);

      gate.complete();
      await pumpEventQueue();
      expect(tokens.token, isNull);
      expect(messages.last, isA<AccountDeleted>());
      expect(transport.links, hasLength(1));
      expect(api.created, 0);
      expect(connection.currentStatus, ConnectionStatus.offline);
    });

    test('the token is gone before the app is told', () async {
      await connect();
      String? tokenWhenTold = 'not told';
      connection.messages.listen((message) {
        if (message is AccountDeleted) tokenWhenTold = tokens.token;
      });
      transport.links.single.serverSends({'type': 'account_deleted'});
      await pumpEventQueue();
      expect(tokenWhenTold, isNull);
    });

    test('start() afterwards creates a new account: only the welcome screens lead there', () async {
      await connect();
      transport.links.single.serverSends({'type': 'account_deleted'});
      await pumpEventQueue();
      expect(api.created, 0);

      connection.start();
      await pumpEventQueue();
      expect(api.created, 1);
      expect(tokens.token, 'token-1');
      expect(transport.links, hasLength(2));
      expect(transport.links.last.sentJson.single, {'type': 'auth', 'token': 'token-1'});
    });

    test('a socket that closes with no account_deleted is an ordinary drop: the token is kept', () async {
      await connect();
      connection.send(const DeleteAccountRequest());
      await transport.links.single.serverCloses();
      await pumpEventQueue();
      expect(tokens.token, 'saved');
      expect(transport.links, hasLength(2), reason: 'it reconnects with the same token');
      expect(transport.links.last.sentJson.single, {'type': 'auth', 'token': 'saved'});
    });
  });

  group('the Account tab', () {
    testWidgets('shows the account id from auth_ok, left to right, with what it is for', (tester) async {
      await _signedIn(tester, language: 'ar');
      await tapOn(tester, _navAccount);

      expect(find.text(ar.accountTitle), findsOneWidget);
      expect(find.text(ar.accountIdLabel), findsOneWidget);
      expect(find.text(ar.accountIdHint), findsOneWidget);
      expect(tester.widget<Text>(_idText).data, _accountId);
      expect(tester.widget<Text>(_idText).textDirection, TextDirection.ltr);
      // The id is kept in memory only, never in the saved settings.
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getKeys().map(prefs.get).join(' '), isNot(contains(_accountId)));
    });

    testWidgets('before the first sign-in it says when the id will appear, and offers no copy button', (
      tester,
    ) async {
      final connection = FakeConnection(currentStatus: ConnectionStatus.connecting);
      await pumpApp(tester, connection: connection, preferences: {...onboardedPreferences, 'language': 'en'});
      await tapOn(tester, _navAccount);

      expect(find.text(en.accountIdUnavailable), findsOneWidget);
      expect(_idText, findsNothing);
      expect(_copy, findsNothing);

      connection.setStatus(ConnectionStatus.online);
      connection.emit(const AuthOk(accountId: _accountId));
      await tester.pumpAndSettle();
      expect(tester.widget<Text>(_idText).data, _accountId);
      expect(find.text(en.accountIdUnavailable), findsNothing);
    });

    testWidgets('Copy puts the id on the clipboard and says so', (tester) async {
      final copied = <String>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied.add((call.arguments as Map)['text'] as String);
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));

      await _signedIn(tester);
      await tapOn(tester, _navAccount);
      await tapOn(tester, _copy);

      expect(copied, [_accountId]);
      expect(find.text(en.accountIdCopied), findsOneWidget);
    });

    testWidgets('Contact us opens an email to the address in the policy; the links open the pages', (tester) async {
      final opened = <Uri>[];
      await _signedIn(tester, opened: opened);
      await tapOn(tester, _navAccount);

      await tapOn(tester, find.byKey(const Key('contact-us')));
      await tapOn(tester, find.byKey(const Key('link-privacy')));
      await tapOn(tester, find.byKey(const Key('link-terms')));
      expect(opened.map((uri) => uri.toString()), ['mailto:ghareebapp6@gmail.com', '$_site/privacy/', '$_site/terms/']);
    });

    testWidgets('Back on the Account tab goes to Home', (tester) async {
      await _signedIn(tester);
      await tapOn(tester, _navAccount);
      expect(find.text(en.accountTitle), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text(en.homeTitle), findsOneWidget);
    });
  });

  group('Delete my account', () {
    for (final language in ['ar', 'en']) {
      testWidgets('$language: the confirmation says what is deleted, on the server and on this phone', (
        tester,
      ) async {
        final texts = language == 'en' ? en : ar;
        final (connection, _, _) = await _signedIn(tester, language: language);
        await tapOn(tester, _navAccount);
        expect(find.text(texts.deleteAccountHint), findsOneWidget);

        await tapOn(tester, _delete);
        expect(find.text(texts.deleteAccountTitle), findsOneWidget);
        expect(find.text(texts.deleteAccountBody), findsOneWidget);
        // It names the phone's history, and the 90 days a report about the account is kept.
        expect(texts.deleteAccountBody, contains(language == 'en' ? 'this phone' : 'هذا الهاتف'));
        expect(texts.deleteAccountBody, contains(language == 'en' ? 'saved chats' : 'محادثاتك المحفوظة'));
        expect(texts.deleteAccountBody, contains('90'));
        expect(connection.sent, isEmpty, reason: 'nothing is sent before the user confirms');
      });
    }

    testWidgets('Cancel sends nothing and deletes nothing', (tester) async {
      final (connection, store, prefs) = await _signedIn(tester);
      await tapOn(tester, _navAccount);
      await tapOn(tester, _delete);
      await tapOn(tester, find.text(en.cancel));

      expect(connection.sent, isEmpty);
      expect(await _savedChatCount(tester, store), 1);
      expect(prefs.getBool('onboarding_done'), isTrue);
      expect(find.text(en.accountTitle), findsOneWidget);
    });

    testWidgets('confirming sends delete_account and waits: nothing on the phone is touched yet', (tester) async {
      final (connection, store, prefs) = await _signedIn(tester);
      await tapOn(tester, _navAccount);
      await tapOn(tester, _delete);
      await tapOn(tester, _confirm);

      expect(connection.sentJson, [
        {'type': 'delete_account'},
      ]);
      expect(_accountOf(tester).deletion, DeletionStatus.sending);
      expect(find.text(en.deletingAccount), findsOneWidget);
      expect(tester.widget<OutlinedButton>(_delete).onPressed, isNull, reason: 'no second request');
      expect(await _savedChatCount(tester, store), 1);
      expect(prefs.getBool('onboarding_done'), isTrue);
    });

    testWidgets('account_deleted: the history and every setting are wiped, and the app is back on Welcome', (
      tester,
    ) async {
      final (connection, store, prefs) = await _signedIn(tester);
      final startsBefore = connection.startCalls;
      expect(prefs.getKeys(), containsAll(['consent_18', 'gender', 'onboarding_done', 'language', 'save_history']));
      await tapOn(tester, _navAccount);
      await tapOn(tester, _delete);
      await tapOn(tester, _confirm);

      connection.emit(const AccountDeleted());
      connection.setStatus(ConnectionStatus.offline);
      await _settleReal(tester);

      // The phone: nothing is left.
      expect(await _savedChatCount(tester, store), 0);
      expect(prefs.getKeys(), isEmpty);
      expect(_accountOf(tester).accountId, isNull);
      expect(_accountOf(tester).deletion, DeletionStatus.idle);

      // The screen: Welcome, as on a first start, in the phone's language (Arabic here). The
      // confirmation is still in the language the user was reading when they asked.
      expect(find.text(consentOf(ar), findRichText: true), findsOneWidget);
      expect(find.text(en.accountDeleted), findsOneWidget);
      expect(find.byKey(const Key('nav-account')), findsNothing);
      expect(tester.widget<FilledButton>(find.widgetWithText(FilledButton, ar.start)).onPressed, isNull);

      // No new account behind the user's back: nothing connects until onboarding is done again.
      expect(connection.startCalls, startsBefore);
      await tester.pump(const Duration(seconds: 30));
      expect(connection.startCalls, startsBefore);
    });

    testWidgets('after the deletion, going through the welcome screens again connects (a new account)', (
      tester,
    ) async {
      final (connection, _, prefs) = await _signedIn(tester);
      await tapOn(tester, _navAccount);
      await tapOn(tester, _delete);
      await tapOn(tester, _confirm);
      connection.emit(const AccountDeleted());
      connection.setStatus(ConnectionStatus.offline);
      await _settleReal(tester);
      final startsBefore = connection.startCalls;

      await tapOn(tester, _consentBox);
      await tapOn(tester, find.widgetWithText(FilledButton, ar.start));
      await tapOn(tester, find.text(ar.skip));
      expect(connection.startCalls, startsBefore, reason: 'still no connection on the ready screen');
      await tapOn(tester, find.widgetWithText(FilledButton, ar.readyEnter));

      expect(find.text(ar.homeTitle), findsOneWidget);
      expect(connection.startCalls, startsBefore + 1);
      expect(prefs.getBool('onboarding_done'), isTrue);

      // The new account's id replaces the old one.
      connection.setStatus(ConnectionStatus.online);
      connection.emit(const AuthOk(accountId: 'a-new-account-id'));
      await tester.pumpAndSettle();
      await tapOn(tester, _navAccount);
      expect(tester.widget<Text>(_idText).data, 'a-new-account-id');
      // The history starts empty and is saved again by default.
      expect(prefs.getBool('save_history'), isNull);
    });

    testWidgets('offline: it says so, sends nothing, and deletes nothing', (tester) async {
      final (connection, store, prefs) = await _signedIn(tester);
      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();
      await tapOn(tester, _navAccount);
      await tapOn(tester, _delete);
      await tapOn(tester, _confirm);

      expect(connection.sent, isEmpty);
      expect(find.text(en.errorDeleteAccount), findsOneWidget);
      expect(_accountOf(tester).deletion, DeletionStatus.failed);
      expect(await _savedChatCount(tester, store), 1);
      expect(prefs.getBool('onboarding_done'), isTrue);
      expect(tester.widget<OutlinedButton>(_delete).onPressed, isNotNull, reason: 'the user can try again');
    });

    testWidgets('the connection drops before the answer: it failed, nothing is deleted, and a retry works', (
      tester,
    ) async {
      final (connection, store, prefs) = await _signedIn(tester);
      await tapOn(tester, _navAccount);
      await tapOn(tester, _delete);
      await tapOn(tester, _confirm);
      expect(find.text(en.deletingAccount), findsOneWidget);

      connection.setStatus(ConnectionStatus.offline);
      await tester.pumpAndSettle();
      expect(_error, findsOneWidget);
      expect(find.text(en.deleteAccount), findsOneWidget);
      expect(await _savedChatCount(tester, store), 1);
      expect(prefs.getBool('onboarding_done'), isTrue);

      // Back online: asking again clears the message and sends a new request.
      connection.setStatus(ConnectionStatus.online);
      connection.emit(const AuthOk(accountId: _accountId));
      await tester.pumpAndSettle();
      await tapOn(tester, _delete);
      expect(_error, findsNothing);
      await tapOn(tester, _confirm);
      expect(connection.sentJson, [
        {'type': 'delete_account'},
        {'type': 'delete_account'},
      ]);
      connection.emit(const AccountDeleted());
      await _settleReal(tester);
      expect(find.text(consentOf(ar), findRichText: true), findsOneWidget);
      expect(prefs.getKeys(), isEmpty);
    });

    testWidgets('no answer within 20 seconds: it failed, and nothing is deleted', (tester) async {
      final (_, store, prefs) = await _signedIn(tester);
      await tapOn(tester, _navAccount);
      await tapOn(tester, _delete);
      await tapOn(tester, _confirm);

      await tester.pump(AccountController.answerTimeout - const Duration(seconds: 1));
      expect(find.text(en.deletingAccount), findsOneWidget);
      await tester.pump(const Duration(seconds: 2));
      await tester.pumpAndSettle();

      expect(_error, findsOneWidget);
      expect(await _savedChatCount(tester, store), 1);
      expect(prefs.getBool('onboarding_done'), isTrue);
    });
  });

  group('a suspended account', () {
    testWidgets('sees its account id, how to contact us, and can delete the account', (tester) async {
      final opened = <Uri>[];
      final connection = FakeConnection();
      final prefs = await pumpApp(
        tester,
        connection: connection,
        opened: opened,
        preferences: {...onboardedPreferences, 'language': 'en'},
      );
      connection.emit(const AuthOk(accountId: _accountId, suspended: true));
      await tester.pumpAndSettle();

      expect(find.text(en.suspendedTitle), findsOneWidget);
      expect(find.byKey(const Key('nav-account')), findsNothing);
      expect(tester.widget<Text>(_idText).data, _accountId);
      await tapOn(tester, find.byKey(const Key('contact-us')));
      expect(opened.single.toString(), 'mailto:ghareebapp6@gmail.com');

      await tapOn(tester, _delete);
      expect(find.text(en.deleteAccountBody), findsOneWidget);
      await tapOn(tester, _confirm);
      expect(connection.sentJson, [
        {'type': 'delete_account'},
      ]);

      connection.emit(const AccountDeleted());
      connection.setStatus(ConnectionStatus.offline);
      await _settleReal(tester);
      expect(find.text(en.suspendedTitle), findsNothing);
      expect(find.text(consentOf(ar), findRichText: true), findsOneWidget);
      expect(prefs.getKeys(), isEmpty);
    });
  });

  group('the consent on Welcome', () {
    for (final language in ['ar', 'en']) {
      testWidgets('$language: names the chat rules, the terms of use and the privacy policy', (tester) async {
        final texts = language == 'en' ? en : ar;
        await pumpApp(tester, connection: FakeConnection(), preferences: {'language': language});

        final sentence = consentOf(texts);
        expect(find.text(sentence, findRichText: true), findsOneWidget);
        expect(sentence, contains(texts.termsOfUseName));
        expect(sentence, contains(texts.privacyPolicyName));
        expect(sentence, contains(language == 'en' ? 'chat rules' : 'قواعد المحادثة'));
        expect(sentence, contains('18'));
        // No placeholder is left in the text on screen.
        expect(sentence, isNot(matches(RegExp('[{}\u{E000}\u{E001}]'))));

        // A screen reader hears the whole sentence, once, as a checkbox.
        expect(
          tester.getSemantics(find.byKey(const Key('consent'))),
          isSemantics(label: sentence, hasCheckedState: true, isChecked: false),
        );
      });

      testWidgets('$language: the two names are links; tapping one opens its page and does not tick the box', (
        tester,
      ) async {
        final texts = language == 'en' ? en : ar;
        final prefix = language == 'en' ? '' : '/ar';
        final opened = <Uri>[];
        await pumpApp(tester, connection: FakeConnection(), preferences: {'language': language}, opened: opened);
        FilledButton start() => tester.widget<FilledButton>(find.widgetWithText(FilledButton, texts.start));

        await tester.ensureVisible(find.byKey(const Key('consent-text')));
        await tester.pumpAndSettle();
        await tester.tapOnText(find.textRange.ofSubstring(texts.termsOfUseName));
        await tester.pumpAndSettle();
        await tester.tapOnText(find.textRange.ofSubstring(texts.privacyPolicyName));
        await tester.pumpAndSettle();

        expect(opened.map((uri) => uri.toString()), ['$_site$prefix/terms/', '$_site$prefix/privacy/']);
        expect(start().onPressed, isNull, reason: 'reading a page is not consent');

        // The box, and the rest of the sentence, tick it.
        await tapOn(tester, _consentBox);
        expect(start().onPressed, isNotNull);
        await tester.tapOnText(
          find.textRange.ofSubstring('18', descendentOf: find.byKey(const Key('consent-text'))),
        );
        await tester.pumpAndSettle();
        expect(start().onPressed, isNull);
        expect(opened, hasLength(2));
      });
    }

    testWidgets('the link spans really carry a tap recogniser each', (tester) async {
      await pumpApp(tester, connection: FakeConnection(), preferences: {'language': 'en'});
      final rich = tester.widget<Text>(find.byKey(const Key('consent-text'))).textSpan! as TextSpan;
      final links = rich.children!.whereType<TextSpan>().where((span) => span.recognizer != null).toList();
      expect(links.map((span) => span.text), [en.termsOfUseName, en.privacyPolicyName]);
      expect(links.every((span) => span.recognizer is TapGestureRecognizer), isTrue);
    });
  });
}
