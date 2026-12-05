import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:drift/drift.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../models/conversation.dart';
import 'history_database.dart';

// PRIVACY: history stays on this phone. Never log message text or the key, and never send any
// of it to the server.

/// At most this many chats are kept. Older ones are deleted automatically.
const maxSavedChats = 200;

/// Why a saved chat ended. Stored as text.
enum HistoryEndReason {
  youEnded('you_ended'),
  partnerEnded('partner_ended'),
  partnerDisconnected('partner_disconnected'),
  reconnectTimeout('reconnect_timeout'),
  connectionLost('connection_lost'),
  suspended('account_suspended');

  const HistoryEndReason(this.wire);
  final String wire;
}

/// A saved chat as the history list shows it.
class ChatSummary {
  const ChatSummary({
    required this.id,
    required this.kind,
    required this.myRole,
    required this.partnerGender,
    required this.startedAt,
    required this.endedAt,
    required this.lastMessage,
  });

  final int id;
  final ChatKind kind;
  final ChatRole? myRole;
  final Gender partnerGender;
  final DateTime startedAt;
  final DateTime? endedAt;

  /// The text of the newest message, or null if the chat has none.
  final String? lastMessage;
}

/// One saved message.
class HistoryMessage {
  const HistoryMessage({required this.mine, required this.text, required this.sentAt});
  final bool mine;
  final String text;
  final DateTime sentAt;
}

/// Reads and writes the encrypted history database.
class HistoryStore {
  HistoryStore(this.db);

  final HistoryDatabase db;

  /// Records the start of a chat and returns its local id. Keeps only the newest 200 chats.
  Future<int> startChat({
    required String serverChatId,
    required ChatKind kind,
    required ChatRole? myRole,
    required Gender partnerGender,
    required DateTime startedAt,
  }) async {
    return db.transaction(() async {
      final id = await db
          .into(db.chats)
          .insert(
            ChatsCompanion.insert(
              serverChatId: serverChatId,
              kind: kind.wire,
              myRole: Value(myRole?.wire),
              partnerGender: partnerGender.wire,
              startedAt: startedAt.millisecondsSinceEpoch,
            ),
            mode: InsertMode.insertOrIgnore,
          );
      // Deletes everything older than the newest 200 chats (their messages go with them).
      await db.customStatement(
        'DELETE FROM chats WHERE id NOT IN (SELECT id FROM chats ORDER BY started_at DESC, id DESC LIMIT ?)',
        [maxSavedChats],
      );
      if (id != 0) return id;
      // The same chat was started before (should not happen): use the existing record.
      final existing = await (db.select(
        db.chats,
      )..where((c) => c.serverChatId.equals(serverChatId))).getSingle();
      return existing.id;
    });
  }

  /// Saves one delivered message. Saving the same message twice changes nothing.
  Future<void> addMessage({
    required int chatId,
    required String messageId,
    required bool mine,
    required String text,
    required DateTime sentAt,
  }) async {
    await db
        .into(db.messages)
        .insert(
          MessagesCompanion.insert(
            chatId: chatId,
            messageId: messageId,
            mine: mine,
            body: text,
            sentAt: sentAt.millisecondsSinceEpoch,
          ),
          mode: InsertMode.insertOrIgnore,
        );
  }

  Future<void> endChat({
    required int chatId,
    required DateTime endedAt,
    required HistoryEndReason reason,
  }) async {
    await (db.update(db.chats)..where((c) => c.id.equals(chatId))).write(
      ChatsCompanion(endedAt: Value(endedAt.millisecondsSinceEpoch), endReason: Value(reason.wire)),
    );
  }

  /// Every saved chat, newest first, with its last message.
  Future<List<ChatSummary>> listChats() async {
    final rows = await db
        .customSelect(
          'SELECT c.*, '
          '(SELECT m.body FROM messages m WHERE m.chat_id = c.id ORDER BY m.sent_at DESC, m.id DESC LIMIT 1) '
          'AS last_message '
          'FROM chats c ORDER BY c.started_at DESC, c.id DESC',
          readsFrom: {db.chats, db.messages},
        )
        .get();
    return [
      for (final row in rows)
        if (ChatKind.fromWire(row.read<String>('kind')) case final kind?)
          ChatSummary(
            id: row.read<int>('id'),
            kind: kind,
            myRole: ChatRole.fromWire(row.readNullable<String>('my_role')),
            partnerGender: Gender.fromWire(row.read<String>('partner_gender')) ?? Gender.unspecified,
            startedAt: DateTime.fromMillisecondsSinceEpoch(row.read<int>('started_at')),
            endedAt: switch (row.readNullable<int>('ended_at')) {
              final ms? => DateTime.fromMillisecondsSinceEpoch(ms),
              null => null,
            },
            lastMessage: row.readNullable<String>('last_message'),
          ),
    ];
  }

  Future<ChatSummary?> chat(int id) async {
    final all = await listChats();
    for (final summary in all) {
      if (summary.id == id) return summary;
    }
    return null;
  }

  /// The messages of one chat, oldest first.
  Future<List<HistoryMessage>> messages(int chatId) async {
    final rows =
        await (db.select(db.messages)
              ..where((m) => m.chatId.equals(chatId))
              ..orderBy([(m) => OrderingTerm.asc(m.sentAt), (m) => OrderingTerm.asc(m.id)]))
            .get();
    return [
      for (final row in rows)
        HistoryMessage(
          mine: row.mine,
          text: row.body,
          sentAt: DateTime.fromMillisecondsSinceEpoch(row.sentAt),
        ),
    ];
  }

  Future<void> deleteChat(int id) async {
    await (db.delete(db.chats)..where((c) => c.id.equals(id))).go();
  }

  Future<void> deleteAll() async {
    await db.transaction(() async {
      await db.delete(db.messages).go();
      await db.delete(db.chats).go();
    });
  }

  /// After the account was deleted: deletes every chat, then rewrites the file so that the
  /// deleted rows are not left behind in its unused pages.
  Future<void> wipe() async {
    await deleteAll();
    await db.customStatement('VACUUM');
  }

  Future<void> close() => db.close();
}

/// Keeps the database key in secure storage only. 32 random bytes, as 64 hex characters.
abstract class HistoryKeyStore {
  Future<String> readOrCreate();
}

class SecureHistoryKeyStore implements HistoryKeyStore {
  const SecureHistoryKeyStore([this._storage = const FlutterSecureStorage()]);

  static const _key = 'history_db_key';
  final FlutterSecureStorage _storage;

  @override
  Future<String> readOrCreate() async {
    final existing = await _storage.read(key: _key);
    if (existing != null && RegExp(r'^[0-9a-f]{64}$').hasMatch(existing)) return existing;
    final key = newHistoryKey();
    await _storage.write(key: _key, value: key);
    return key;
  }
}

/// A new random key: 32 bytes from the secure random generator, as hex.
String newHistoryKey() {
  final random = Random.secure();
  final bytes = List<int>.generate(32, (_) => random.nextInt(256));
  return hex.encode(bytes);
}

/// Hex encoding, without pulling in another package.
const hex = _Hex();

class _Hex extends Converter<List<int>, String> {
  const _Hex();

  String encode(List<int> bytes) => convert(bytes);

  @override
  String convert(List<int> input) => input.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
}

/// Saves the chats of a session as they happen, one write after another, never blocking the UI.
///
/// A chat is saved only if saving was ON when it started, and each message only if saving is
/// still ON. Only delivered messages reach this class: refused or unsent ones are never saved.
class HistoryRecorder {
  HistoryRecorder({required this.store, required this.isEnabled, this.onChanged});

  final HistoryStore store;
  final bool Function() isEnabled;

  /// Called after each write, so screens showing history can reload.
  final void Function()? onChanged;

  /// Local chat id by server chat id. null: this chat is not being saved.
  final _chats = <String, Future<int?>>{};
  Future<void> _queue = Future.value();

  void chatStarted({
    required String serverChatId,
    required ChatKind kind,
    required ChatRole? myRole,
    required Gender partnerGender,
    required DateTime at,
  }) {
    if (!isEnabled()) {
      _chats[serverChatId] = Future.value(null);
      return;
    }
    final completer = Completer<int?>();
    _chats[serverChatId] = completer.future;
    _enqueue(() async {
      try {
        completer.complete(
          await store.startChat(
            serverChatId: serverChatId,
            kind: kind,
            myRole: myRole,
            partnerGender: partnerGender,
            startedAt: at,
          ),
        );
      } on Object {
        completer.complete(null);
        rethrow;
      }
    });
  }

  void messageDelivered({
    required String serverChatId,
    required String messageId,
    required bool mine,
    required String text,
    required DateTime sentAt,
  }) {
    final chat = _chats[serverChatId];
    if (chat == null || !isEnabled()) return;
    _enqueue(() async {
      final id = await chat;
      if (id == null) return;
      await store.addMessage(chatId: id, messageId: messageId, mine: mine, text: text, sentAt: sentAt);
    });
  }

  void chatEnded({required String serverChatId, required HistoryEndReason reason, required DateTime at}) {
    final chat = _chats.remove(serverChatId);
    if (chat == null) return;
    _enqueue(() async {
      final id = await chat;
      if (id == null) return;
      await store.endChat(chatId: id, endedAt: at, reason: reason);
    });
  }

  /// Waits until every write so far is done. For tests.
  Future<void> flush() => _queue;

  void _enqueue(Future<void> Function() write) {
    _queue = _queue.then((_) async {
      try {
        await write();
        onChanged?.call();
      } on Object {
        // A failed write is dropped. Nothing is logged: the error could quote message text.
      }
    });
  }
}
