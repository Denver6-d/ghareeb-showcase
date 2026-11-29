import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:sqlite3/sqlite3.dart';

part 'history_database.g.dart';

// Local chat history, stored ONLY on this phone in an encrypted SQLite database
// (SQLite3MultipleCiphers, selected in pubspec.yaml). Nothing here is ever sent to the server.
// PRIVACY: never log message text or the key.

/// One saved chat.
@DataClassName('SavedChat')
class Chats extends Table {
  IntColumn get id => integer().autoIncrement()();

  /// The server's chat id. Used only to attach messages to the right chat while it is open.
  TextColumn get serverChatId => text().unique()();
  TextColumn get kind => text()();

  /// null for boredom.
  TextColumn get myRole => text().nullable()();
  TextColumn get partnerGender => text()();

  /// Milliseconds since the Unix epoch.
  IntColumn get startedAt => integer()();
  IntColumn get endedAt => integer().nullable()();

  /// Why the chat ended (see HistoryEndReason), or null if the app stopped before it ended.
  TextColumn get endReason => text().nullable()();
}

/// One delivered message of a saved chat.
@DataClassName('SavedMessage')
class Messages extends Table {
  IntColumn get id => integer().autoIncrement()();
  IntColumn get chatId => integer().references(Chats, #id, onDelete: KeyAction.cascade)();

  /// The server's message id, so the same message is never saved twice.
  TextColumn get messageId => text()();
  BoolColumn get mine => boolean()();
  TextColumn get body => text()();

  /// The server time of the message, in milliseconds since the Unix epoch.
  IntColumn get sentAt => integer()();

  @override
  List<Set<Column>> get uniqueKeys => [
    {chatId, messageId},
  ];
}

@DriftDatabase(tables: [Chats, Messages])
class HistoryDatabase extends _$HistoryDatabase {
  HistoryDatabase(super.executor);

  @override
  int get schemaVersion => 1;

  @override
  MigrationStrategy get migration => MigrationStrategy(
    beforeOpen: (details) async {
      // Deleting a chat deletes its messages.
      await customStatement('PRAGMA foreign_keys = ON');
    },
  );
}

/// Thrown when the bundled SQLite has no encryption. History is then never stored.
class EncryptionUnavailable implements Exception {
  const EncryptionUnavailable();

  @override
  String toString() => 'EncryptionUnavailable';
}

/// Applies the key to a freshly opened database. The key is 64 hex characters (32 random bytes).
void applyHistoryKey(Database db, String hexKey) {
  if (!RegExp(r'^[0-9a-f]{64}$').hasMatch(hexKey)) throw ArgumentError('invalid history key');
  // `PRAGMA cipher` exists only in SQLite3MultipleCiphers: refuse to store anything unencrypted.
  if (db.select('PRAGMA cipher;').isEmpty) throw const EncryptionUnavailable();
  db.execute("PRAGMA hexkey = '$hexKey';");
}

/// Opens the encrypted history file. If the file cannot be read with this key (the key was lost,
/// for example after the app's secure storage was reset), the unreadable file is deleted and a
/// new, empty history is started: without the key its content can never be recovered anyway.
QueryExecutor openEncryptedHistory(File file, String hexKey) {
  if (file.existsSync()) {
    final probe = sqlite3.open(file.path);
    var readable = true;
    try {
      applyHistoryKey(probe, hexKey);
      probe.select('SELECT count(*) FROM sqlite_master;');
    } on SqliteException {
      readable = false;
    } finally {
      probe.close();
    }
    if (!readable) file.deleteSync();
  }
  return NativeDatabase.createInBackground(file, setup: (db) => applyHistoryKey(db, hexKey));
}
