import 'dart:async';
import 'dart:convert';

import 'package:drift/drift.dart' show driftRuntimeOptions;
import 'package:drift/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/app.dart';
import 'package:ghareeb/history/history_database.dart';
import 'package:ghareeb/history/history_providers.dart';
import 'package:ghareeb/history/history_store.dart';
import 'package:ghareeb/l10n/l10n.dart';
import 'package:ghareeb/network/account_api.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:ghareeb/network/socket_transport.dart';
import 'package:ghareeb/network/token_store.dart';
import 'package:ghareeb/state/clock.dart';
import 'package:ghareeb/state/providers.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Stands in for the server connection in widget tests.
class FakeConnection implements ChatConnection {
  FakeConnection({this.currentStatus = ConnectionStatus.online});

  final _status = StreamController<ConnectionStatus>.broadcast(sync: true);
  final _messages = StreamController<ServerMessage>.broadcast(sync: true);

  /// Everything the app sent, oldest first.
  final sent = <ClientMessage>[];
  bool started = false;

  /// How many times the app asked to connect. Each one may create an account.
  int startCalls = 0;
  int reconnectNowCalls = 0;

  @override
  ConnectionStatus currentStatus;

  @override
  Stream<ConnectionStatus> get status => _status.stream;

  @override
  Stream<ServerMessage> get messages => _messages.stream;

  @override
  void start() {
    started = true;
    startCalls++;
  }

  @override
  bool send(ClientMessage message) {
    if (currentStatus != ConnectionStatus.online) return false;
    sent.add(message);
    return true;
  }

  @override
  void reconnectNow() => reconnectNowCalls++;

  @override
  void dispose() {}

  /// Delivers a message as if the server had sent it.
  void emit(ServerMessage message) => _messages.add(message);

  void setStatus(ConnectionStatus status) {
    currentStatus = status;
    _status.add(status);
  }

  List<Map<String, Object?>> get sentJson => [for (final message in sent) message.toJson()];
}

/// The app's texts, for finding them on screen.
final ar = lookupAppLocalizations(const Locale('ar'));
final en = lookupAppLocalizations(const Locale('en'));

/// The consent sentence on Welcome as it reads on screen, with the names of the two pages in it.
String consentOf(AppLocalizations l10n) => l10n.consent(l10n.termsOfUseName, l10n.privacyPolicyName);

/// Saved preferences of a user who has finished onboarding (gender: male).
const onboardedPreferences = <String, Object>{
  'consent_18': true,
  'gender': 'male',
  'onboarding_done': true,
};

/// Starts the whole app on a phone-sized screen with the given saved preferences.
///
/// By default the system "reduce animations" setting is on, so nothing animates forever
/// and pumpAndSettle works on every screen. Pass [animations] true to test real motion.
Future<SharedPreferences> pumpApp(
  WidgetTester tester, {
  required FakeConnection connection,
  Map<String, Object> preferences = const {},
  bool animations = false,
  String helplineNumber = '',
  List<String>? dialed,
  List<Uri>? opened,
  HistoryStore? history,
  Locale? deviceLocale = const Locale('ar'),
  DateTime Function()? now,
}) async {
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(
    disableAnimations: !animations,
  );
  addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);

  SharedPreferences.setMockInitialValues(preferences);
  final prefs = await SharedPreferences.getInstance();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        chatConnectionProvider.overrideWithValue(connection),
        // No helpline number unless a test gives one, and never a real phone call.
        helplineNumberProvider.overrideWithValue(helplineNumber),
        // History in an encrypted in-memory database: no file, no secure storage.
        historyStoreProvider.overrideWithValue(history ?? memoryHistoryStore(tester)),
        // The phone's language. null: the test sets tester.platformDispatcher.localeTestValue.
        if (deviceLocale != null) deviceLocaleProvider.overrideWithValue(deviceLocale),
        if (now != null) nowProvider.overrideWithValue(now),
        dialerProvider.overrideWithValue((number) async {
          dialed?.add(number);
          return true;
        }),
        // Never a real browser: the test reads the addresses the app asked to open.
        linkOpenerProvider.overrideWithValue((uri) async {
          opened?.add(uri);
          return true;
        }),
      ],
      child: const GhareebApp(),
    ),
  );
  await tester.pump();
  return prefs;
}

/// Scrolls the widget into view if needed, taps it, and lets animations finish.
Future<void> tapOn(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

// ---------- fakes for ServerConnection unit tests ----------

class FakeLink implements SocketLink {
  final _incoming = StreamController<String>();
  final sent = <String>[];
  bool closed = false;

  @override
  Stream<String> get incoming => _incoming.stream;

  @override
  void send(String frame) => sent.add(frame);

  @override
  Future<void> close() async {
    closed = true;
    if (!_incoming.isClosed) await _incoming.close();
  }

  List<Map<String, dynamic>> get sentJson => [
    for (final frame in sent) jsonDecode(frame) as Map<String, dynamic>,
  ];

  void serverSends(Map<String, Object?> message) => _incoming.add(jsonEncode(message));
  void serverSendsRaw(String frame) => _incoming.add(frame);
  Future<void> serverCloses() => _incoming.close();
}

class FakeTransport implements SocketTransport {
  final links = <FakeLink>[];
  final uris = <Uri>[];
  bool failing = false;

  @override
  Future<SocketLink> connect(Uri uri) async {
    uris.add(uri);
    if (failing) throw Exception('cannot connect');
    final link = FakeLink();
    links.add(link);
    return link;
  }
}

class MemoryTokenStore implements TokenStore {
  MemoryTokenStore([this.token]);

  String? token;
  int deletes = 0;

  /// When set, delete() waits for it: the real secure storage takes a moment too.
  Future<void>? deleteGate;

  @override
  Future<String?> read() async => token;

  @override
  Future<void> write(String token) async => this.token = token;

  @override
  Future<void> delete() async {
    final gate = deleteGate;
    if (gate != null) await gate;
    deletes++;
    token = null;
  }
}

class FakeAccountApi implements AccountApi {
  int created = 0;
  bool failing = false;

  @override
  Future<String> createAccount() async {
    if (failing) throw const AccountApiException();
    return 'token-${++created}';
  }
}

/// An in-memory history database for one test. Closed when the test ends.
///
/// SQLite3MultipleCiphers cannot put a key on an in-memory database (nothing is written to
/// disk), so this one has none. Encryption of the real file is tested in history_store_test.dart.
HistoryStore memoryHistoryStore([WidgetTester? tester]) {
  // Each test opens its own database on purpose.
  driftRuntimeOptions.dontWarnAboutMultipleDatabases = true;
  final store = HistoryStore(HistoryDatabase(NativeDatabase.memory()));
  addTearDown(store.close);
  return store;
}
