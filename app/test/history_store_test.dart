import 'dart:convert';
import 'dart:io';

import 'package:drift/drift.dart' show driftRuntimeOptions;
import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/history/history_database.dart';
import 'package:ghareeb/history/history_store.dart';
import 'package:ghareeb/l10n/l10n.dart';
import 'package:ghareeb/models/conversation.dart';
import 'package:sqlite3/sqlite3.dart';

import 'support/fakes.dart';

void main() {
  setUpAll(() => driftRuntimeOptions.dontWarnAboutMultipleDatabases = true);

  final t0 = DateTime(2026, 11, 20, 10);

  Future<int> startChat(HistoryStore store, String serverId, DateTime at, {ChatKind kind = ChatKind.venting}) =>
      store.startChat(
        serverChatId: serverId,
        kind: kind,
        myRole: kind == ChatKind.boredom ? null : ChatRole.venter,
        partnerGender: Gender.female,
        startedAt: at,
      );

  group('encrypted file', () {
    late Directory dir;
    late File file;

    setUp(() {
      dir = Directory.systemTemp.createTempSync('ghareeb_history_');
      file = File('${dir.path}/history.db');
    });
    tearDown(() => dir.deleteSync(recursive: true));

    test('the database file cannot be read as plain SQLite without the key', () async {
      final key = newHistoryKey();
      final store = HistoryStore(HistoryDatabase(openEncryptedHistory(file, key)));
      final id = await startChat(store, 'chat-1', t0);
      await store.addMessage(chatId: id, messageId: 'm1', mine: false, text: 'سر خاص جدا', sentAt: t0);
      await store.close();

      // No SQLite header, and the text is nowhere in the file.
      final bytes = file.readAsBytesSync();
      expect(String.fromCharCodes(bytes.take(15)), isNot('SQLite format 3'));
      expect(_contains(bytes, utf8.encode('سر خاص جدا')), isFalse);
      expect(_contains(bytes, utf8.encode('messages')), isFalse, reason: 'even the table names are hidden');

      // Plain SQLite, no key: refused.
      final plain = sqlite3.open(file.path);
      expect(() => plain.select('SELECT count(*) FROM sqlite_master'), throwsA(isA<SqliteException>()));
      plain.close();

      // A wrong key: refused too.
      final wrong = sqlite3.open(file.path);
      applyHistoryKey(wrong, newHistoryKey());
      expect(() => wrong.select('SELECT * FROM messages'), throwsA(isA<SqliteException>()));
      wrong.close();

      // The right key reads it.
      final right = sqlite3.open(file.path);
      applyHistoryKey(right, key);
      expect(right.select('SELECT body FROM messages').single['body'], 'سر خاص جدا');
      right.close();
    });

    test('the key is 32 random bytes, as 64 hex characters, different every time', () {
      final a = newHistoryKey();
      final b = newHistoryKey();
      expect(a, matches(RegExp(r'^[0-9a-f]{64}$')));
      expect(a, isNot(b));
      expect(() => applyHistoryKey(sqlite3.openInMemory(), "x'; DROP TABLE chats; --"), throwsArgumentError);
    });

    test('a file that the key cannot open is replaced by an empty history', () async {
      final first = HistoryStore(HistoryDatabase(openEncryptedHistory(file, newHistoryKey())));
      await startChat(first, 'chat-1', t0);
      await first.close();

      // The key was lost: the old content can never be read, so a new history starts.
      final second = HistoryStore(HistoryDatabase(openEncryptedHistory(file, newHistoryKey())));
      expect(await second.listChats(), isEmpty);
      await startChat(second, 'chat-2', t0);
      expect(await second.listChats(), hasLength(1));
      await second.close();
    });
  });

  group('HistoryStore', () {
    test('lists chats newest first with the last message, and messages oldest first', () async {
      final store = memoryHistoryStore();
      final older = await startChat(store, 'a', t0, kind: ChatKind.boredom);
      final newer = await startChat(store, 'b', t0.add(const Duration(hours: 1)));
      await store.addMessage(chatId: newer, messageId: 'm2', mine: true, text: 'الثانية', sentAt: t0.add(const Duration(minutes: 70)));
      await store.addMessage(chatId: newer, messageId: 'm1', mine: false, text: 'الأولى', sentAt: t0.add(const Duration(minutes: 65)));
      // The same message twice is saved once.
      await store.addMessage(chatId: newer, messageId: 'm1', mine: false, text: 'الأولى', sentAt: t0.add(const Duration(minutes: 65)));

      final chats = await store.listChats();
      expect(chats.map((c) => c.id), [newer, older]);
      expect(chats.first.lastMessage, 'الثانية');
      expect(chats.first.kind, ChatKind.venting);
      expect(chats.first.myRole, ChatRole.venter);
      expect(chats.first.partnerGender, Gender.female);
      expect(chats.last.lastMessage, isNull);
      expect(chats.last.myRole, isNull);

      final messages = await store.messages(newer);
      expect(messages.map((m) => (m.text, m.mine)), [('الأولى', false), ('الثانية', true)]);
    });

    test('records how the chat ended', () async {
      final store = memoryHistoryStore();
      final id = await startChat(store, 'a', t0);
      await store.endChat(chatId: id, endedAt: t0.add(const Duration(minutes: 5)), reason: HistoryEndReason.partnerEnded);
      final saved = await (store.db.select(store.db.chats)).getSingle();
      expect(saved.endReason, 'partner_ended');
      expect(saved.endedAt, t0.add(const Duration(minutes: 5)).millisecondsSinceEpoch);
    });

    test('keeps only the newest 200 chats, and deletes the messages of older ones', () async {
      final store = memoryHistoryStore();
      for (var i = 0; i < 205; i++) {
        final id = await startChat(store, 'chat-$i', t0.add(Duration(minutes: i)));
        await store.addMessage(chatId: id, messageId: 'm-$i', mine: false, text: 'رسالة $i', sentAt: t0.add(Duration(minutes: i)));
      }
      final chats = await store.listChats();
      expect(chats, hasLength(200));
      expect(chats.first.lastMessage, 'رسالة 204');
      expect(chats.last.lastMessage, 'رسالة 5');
      expect(await store.db.select(store.db.messages).get(), hasLength(200));
    });

    test('deletes one chat with its messages, or everything', () async {
      final store = memoryHistoryStore();
      final a = await startChat(store, 'a', t0);
      final b = await startChat(store, 'b', t0.add(const Duration(hours: 1)));
      await store.addMessage(chatId: a, messageId: 'm1', mine: true, text: 'نص', sentAt: t0);
      await store.addMessage(chatId: b, messageId: 'm2', mine: true, text: 'نص', sentAt: t0);

      await store.deleteChat(a);
      expect((await store.listChats()).map((c) => c.id), [b]);
      expect(await store.messages(a), isEmpty);
      expect(await store.db.select(store.db.messages).get(), hasLength(1));

      await store.deleteAll();
      expect(await store.listChats(), isEmpty);
      expect(await store.db.select(store.db.messages).get(), isEmpty);
    });
  });

  group('HistoryRecorder', () {
    test('saves nothing while saving is off', () async {
      final store = memoryHistoryStore();
      final recorder = HistoryRecorder(store: store, isEnabled: () => false);
      recorder.chatStarted(serverChatId: 'a', kind: ChatKind.boredom, myRole: null, partnerGender: Gender.male, at: t0);
      recorder.messageDelivered(serverChatId: 'a', messageId: 'm1', mine: false, text: 'x', sentAt: t0);
      recorder.chatEnded(serverChatId: 'a', reason: HistoryEndReason.youEnded, at: t0);
      await recorder.flush();
      expect(await store.listChats(), isEmpty);
    });

    test('saves in order and reports each change', () async {
      final store = memoryHistoryStore();
      var changes = 0;
      final recorder = HistoryRecorder(store: store, isEnabled: () => true, onChanged: () => changes++);
      recorder.chatStarted(serverChatId: 'a', kind: ChatKind.boredom, myRole: null, partnerGender: Gender.male, at: t0);
      recorder.messageDelivered(serverChatId: 'a', messageId: 'm1', mine: false, text: 'مرحبا', sentAt: t0);
      recorder.messageDelivered(serverChatId: 'unknown', messageId: 'm2', mine: false, text: 'x', sentAt: t0);
      recorder.chatEnded(serverChatId: 'a', reason: HistoryEndReason.partnerEnded, at: t0);
      // After the end, nothing more is added to that chat.
      recorder.messageDelivered(serverChatId: 'a', messageId: 'm3', mine: false, text: 'late', sentAt: t0);
      await recorder.flush();

      final chats = await store.listChats();
      expect(chats.single.lastMessage, 'مرحبا');
      expect(chats.single.endedAt, isNotNull);
      expect(changes, 3);
    });
  });

  group('relative dates', () {
    final now = DateTime(2026, 11, 28, 15);

    test('today, yesterday, a weekday, then the date', () {
      expect(ar.relativeDate(DateTime(2026, 11, 28, 1), now), 'اليوم');
      expect(ar.relativeDate(DateTime(2026, 11, 27, 23), now), 'أمس');
      expect(ar.relativeDate(DateTime(2026, 11, 25, 12), now), 'الأربعاء');
      expect(ar.relativeDate(DateTime(2026, 11, 22, 12), now), 'الأحد');
      expect(ar.relativeDate(DateTime(2026, 11, 20, 12), now), '20 نوفمبر');
      expect(ar.relativeDate(DateTime(2025, 12, 31, 12), now), '31 ديسمبر 2025');
    });
  });
}

bool _contains(List<int> haystack, List<int> needle) {
  for (var i = 0; i + needle.length <= haystack.length; i++) {
    var match = true;
    for (var j = 0; j < needle.length; j++) {
      if (haystack[i + j] != needle[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}
