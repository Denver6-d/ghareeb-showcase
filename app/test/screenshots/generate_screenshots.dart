// Draws the screenshots in docs/screenshots from the real app widgets.
//
//   cd app
//   flutter test test/screenshots/generate_screenshots.dart
//
// It starts the whole app (GhareebApp) four times with a fake server connection and made-up
// data, in Arabic, and writes home.png, chat.png, history.png and account.png. Nothing is read
// from the network, the clock is fixed, and the same run always writes the same bytes.
//
// This file is NOT part of the normal test run: `flutter test` only loads files whose name ends
// in _test.dart, and this one must not, because it writes into docs/. Keep the name as it is.
//
// The texts below are invented for the pictures. Never paste a real conversation here.

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/app.dart';
import 'package:ghareeb/history/history_providers.dart';
import 'package:ghareeb/history/history_store.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:ghareeb/state/clock.dart';
import 'package:ghareeb/state/providers.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/fakes.dart';

// ---------- the phone ----------

/// The pictures are 1080 x 2400 pixels at 2.625 pixels per point, the screen of a common
/// Android phone: about 411 x 914 points. On it the account id fits on one line.
const _pixels = Size(1080, 2400);
const _pixelRatio = 2.625;

/// The height of the status bar, in points. The bar itself belongs to Android, not to the app,
/// so it is not drawn: the app only leaves this room at the top, as on a phone.
const _statusBar = 32.0;

/// Where the pictures go, from the app folder (where `flutter test` runs).
const _outputFolder = '../docs/screenshots';

// ---------- the made-up data ----------

/// "Now" in the pictures, in the phone's own time zone: the times on screen are the same on
/// every computer.
final _now = DateTime(2026, 12, 1, 21, 47);

DateTime _today(int hour, int minute) => DateTime(_now.year, _now.month, _now.day, hour, minute);

/// Obviously not a real account.
const _accountId = '00000000-0000-0000-0000-000000000000';

/// A gentle venting chat. `mine` is the person venting, the other side is the listener.
const _chat = <({bool mine, String text, int minute})>[
  (mine: true, text: 'مساء الخير، كان يومي طويلًا ومتعبًا', minute: 41),
  (mine: false, text: 'مساء النور، أنا هنا وأسمعك. ماذا حدث؟', minute: 41),
  (mine: true, text: 'ضغط كبير في العمل، ولم أجد وقتًا لأرتاح', minute: 42),
  (mine: false, text: 'هذا متعب فعلًا. من حقك أن ترتاح، خذ وقتك.', minute: 43),
  (mine: true, text: 'كنت أحتاج فقط أن يسمعني أحد', minute: 45),
  (mine: true, text: 'شكرًا لك، أحسست بالراحة', minute: 46),
];

/// Three calm entries for the Chats tab: type, my role, how many days ago, the last message.
const _history = <({ChatKind kind, ChatRole? role, int daysAgo, String lastMessage})>[
  (kind: ChatKind.venting, role: ChatRole.venter, daysAgo: 0, lastMessage: 'شكرًا لك، أحسست بالراحة'),
  (kind: ChatKind.advice, role: ChatRole.seeker, daysAgo: 1, lastMessage: 'نصيحة مفيدة، سأجرّبها هذا الأسبوع'),
  (kind: ChatKind.boredom, role: null, daysAgo: 3, lastMessage: 'كان حديثًا لطيفًا، أتمنى لك يومًا سعيدًا'),
];

// ---------- the four pictures ----------

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    if (!File('pubspec.yaml').existsSync() || !Directory(_outputFolder).existsSync()) {
      fail('Run this from the app folder: flutter test test/screenshots/generate_screenshots.dart');
    }
    await _loadBundledFonts();
  });

  _screenshot('home', (tester) async {
    await _startApp(tester);
  });

  _screenshot('chat', (tester) async {
    final connection = await _startApp(tester);

    // Home -> the role sheet (its first role is "I want to vent") -> Waiting -> Chat.
    await tapOn(tester, find.byKey(const Key('kind-venting')));
    await tapOn(tester, find.byType(FilledButton));
    connection.emit(const Queued());
    connection.emit(
      const Matched(
        chatId: 'chat-1',
        kind: ChatKind.venting,
        yourRole: ChatRole.venter,
        partnerGender: Gender.female,
        partnerThanks: 12,
      ),
    );
    await tester.pumpAndSettle();

    final input = find.byKey(const Key('message-input'));
    for (final (index, line) in _chat.indexed) {
      final sentAt = _today(21, line.minute);
      if (line.mine) {
        // Typed and sent like a user does; the fake server then acknowledges it.
        await tester.enterText(input, line.text);
        await tester.pump();
        await tapOn(tester, find.byKey(const Key('send')));
        final request = connection.sent.whereType<SendMessageRequest>().last;
        connection.emit(
          MessageAck(clientMessageId: request.clientMessageId, messageId: 'm-$index', sentAt: sentAt),
        );
      } else {
        connection.emit(
          IncomingMessage(chatId: 'chat-1', messageId: 'm-$index', text: line.text, sentAt: sentAt),
        );
      }
      await tester.pumpAndSettle();
    }
    // No keyboard and no blinking cursor in the picture.
    FocusManager.instance.primaryFocus?.unfocus();
  });

  _screenshot('history', (tester) async {
    final store = memoryHistoryStore(tester);
    await tester.runAsync(() async {
      for (final (index, entry) in _history.indexed) {
        final at = _today(21, 40).subtract(Duration(days: entry.daysAgo));
        final id = await store.startChat(
          serverChatId: 'saved-$index',
          kind: entry.kind,
          myRole: entry.role,
          partnerGender: Gender.unspecified,
          startedAt: at,
        );
        await store.addMessage(
          chatId: id,
          messageId: 'saved-$index-last',
          mine: true,
          text: entry.lastMessage,
          sentAt: at.add(const Duration(minutes: 6)),
        );
      }
    });
    await _startApp(tester, history: store);
    await tapOn(tester, find.byKey(const Key('nav-history')));
    // The list comes from the database: wait until it has been read.
    await tester.runAsync(store.listChats);
  });

  _screenshot('account', (tester) async {
    await _startApp(tester);
    await tapOn(tester, find.byKey(const Key('nav-account')));
  });
}

/// One picture: [arrange] brings the app to the screen, then the screen is written to
/// docs/screenshots/[name].png.
void _screenshot(String name, Future<void> Function(WidgetTester tester) arrange) {
  testWidgets('$name.png', (tester) async {
    // Tests draw shadows as flat black shapes, to compare pictures on any computer. Here the
    // real ones are wanted.
    debugDisableShadows = false;
    try {
      await arrange(tester);
      await tester.pumpAndSettle();
      await _write(tester, name);
    } finally {
      debugDisableShadows = true;
    }
  });
}

// ---------- starting the app ----------

const _screen = Key('screenshot');

/// Starts the whole app after onboarding, in Arabic, signed in with the made-up account.
Future<FakeConnection> _startApp(WidgetTester tester, {HistoryStore? history}) async {
  tester.view.physicalSize = _pixels;
  tester.view.devicePixelRatio = _pixelRatio;
  const insets = FakeViewPadding(top: _statusBar * _pixelRatio);
  tester.view.padding = insets;
  tester.view.viewPadding = insets;
  addTearDown(tester.view.reset);
  // Nothing animates, so every picture shows a settled screen.
  tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
  addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);

  SharedPreferences.setMockInitialValues({...onboardedPreferences, 'language': 'ar'});
  final preferences = await SharedPreferences.getInstance();
  final connection = FakeConnection();

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(preferences),
        chatConnectionProvider.overrideWithValue(connection),
        historyStoreProvider.overrideWithValue(history ?? memoryHistoryStore(tester)),
        deviceLocaleProvider.overrideWithValue(const Locale('ar')),
        nowProvider.overrideWithValue(() => _now),
        helplineNumberProvider.overrideWithValue(''),
        // Nothing leaves the test: no dialer, no browser.
        dialerProvider.overrideWithValue((number) async => true),
        linkOpenerProvider.overrideWithValue((uri) async => true),
      ],
      child: const RepaintBoundary(key: _screen, child: GhareebApp()),
    ),
  );
  connection.emit(const AuthOk(accountId: _accountId));
  await tester.pumpAndSettle();
  return connection;
}

/// The fonts of pubspec.yaml (IBM Plex Sans Arabic), as they are bundled in the app. Without
/// this, tests draw every letter as a square.
Future<void> _loadBundledFonts() async {
  final manifest = jsonDecode(await rootBundle.loadString('FontManifest.json')) as List<dynamic>;
  for (final entry in manifest.cast<Map<String, dynamic>>()) {
    final loader = FontLoader(entry['family'] as String);
    for (final font in (entry['fonts'] as List<dynamic>).cast<Map<String, dynamic>>()) {
      loader.addFont(rootBundle.load(font['asset'] as String));
    }
    await loader.load();
  }
}

// ---------- writing the picture ----------

Future<void> _write(WidgetTester tester, String name) async {
  final boundary = tester.renderObject<RenderRepaintBoundary>(find.byKey(_screen));
  await tester.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: _pixelRatio);
    try {
      final rgba = (await image.toByteData(format: ui.ImageByteFormat.rawStraightRgba))!;
      final png = _encodePng(image.width, image.height, rgba.buffer.asUint8List());
      await File('$_outputFolder/$name.png').writeAsBytes(png, flush: true);
    } finally {
      image.dispose();
    }
  });
}

/// A 24-bit PNG (no alpha channel), which is what Google Play asks for. The engine's own PNG
/// encoder always writes an alpha channel, so the few lines of the format are written here.
Uint8List _encodePng(int width, int height, Uint8List rgba) {
  if (width != _pixels.width || height != _pixels.height) {
    throw StateError('the picture is $width x $height, not ${_pixels.width.round()} x ${_pixels.height.round()}');
  }
  // Each row: one filter byte, then red, green, blue for every pixel. Filter 2 ("Up") stores
  // the difference from the pixel above, which makes the flat areas of a screen compress well.
  final rows = Uint8List((width * 3 + 1) * height);
  var out = 0;
  for (var y = 0; y < height; y++) {
    rows[out++] = 2;
    for (var x = 0; x < width; x++) {
      final pixel = (y * width + x) * 4;
      if (rgba[pixel + 3] != 255) throw StateError('the screen is not opaque at $x, $y');
      for (var channel = 0; channel < 3; channel++) {
        final above = y == 0 ? 0 : rgba[pixel - width * 4 + channel];
        rows[out++] = (rgba[pixel + channel] - above) & 0xFF;
      }
    }
  }

  final png = BytesBuilder()..add(const [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  void chunk(String type, List<int> data) {
    final body = [...ascii.encode(type), ...data];
    png
      ..add(_uint32(data.length))
      ..add(body)
      ..add(_uint32(_crc32(body)));
  }

  // Width, height, 8 bits per channel, colour type 2 (RGB), then the three standard zeros.
  chunk('IHDR', [..._uint32(width), ..._uint32(height), 8, 2, 0, 0, 0]);
  chunk('IDAT', ZLibEncoder(level: 9).convert(rows));
  chunk('IEND', const []);
  return png.toBytes();
}

Uint8List _uint32(int value) => Uint8List(4)..buffer.asByteData().setUint32(0, value);

final List<int> _crcTable = List.generate(256, (index) {
  var value = index;
  for (var bit = 0; bit < 8; bit++) {
    value = value.isOdd ? 0xEDB88320 ^ (value >> 1) : value >> 1;
  }
  return value;
});

int _crc32(List<int> bytes) {
  var crc = 0xFFFFFFFF;
  for (final byte in bytes) {
    crc = _crcTable[(crc ^ byte) & 0xFF] ^ (crc >> 8);
  }
  return crc ^ 0xFFFFFFFF;
}
