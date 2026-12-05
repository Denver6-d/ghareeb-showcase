import 'dart:io';

import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../state/settings.dart';
import 'history_database.dart';
import 'history_store.dart';

/// Where the key of the history database is kept: secure storage only.
final historyKeyStoreProvider = Provider<HistoryKeyStore>((ref) => const SecureHistoryKeyStore());

/// The encrypted history database. It is opened on first use. Tests replace it with an
/// in-memory database.
final historyStoreProvider = Provider<HistoryStore>((ref) {
  final keyStore = ref.watch(historyKeyStoreProvider);
  final database = HistoryDatabase(
    LazyDatabase(() async {
      final key = await keyStore.readOrCreate();
      final directory = await getApplicationSupportDirectory();
      return openEncryptedHistory(File(p.join(directory.path, 'history.db')), key);
    }),
  );
  final store = HistoryStore(database);
  ref.onDispose(store.close);
  return store;
});

/// Goes up by one after every change to the history, so the history screens reload.
class HistoryRevision extends Notifier<int> {
  @override
  int build() => 0;

  void bump() => state++;
}

final historyRevisionProvider = NotifierProvider<HistoryRevision, int>(HistoryRevision.new);

/// Saves the chats of this session as they happen.
final historyRecorderProvider = Provider<HistoryRecorder>((ref) {
  return HistoryRecorder(
    store: ref.watch(historyStoreProvider),
    isEnabled: () => ref.read(settingsProvider).saveHistory,
    onChanged: () => ref.read(historyRevisionProvider.notifier).bump(),
  );
});

/// The saved chats, newest first.
final historyListProvider = FutureProvider<List<ChatSummary>>((ref) {
  ref.watch(historyRevisionProvider);
  return ref.watch(historyStoreProvider).listChats();
});

/// One saved chat and its messages, for the transcript screen.
final historyChatProvider = FutureProvider.family<(ChatSummary?, List<HistoryMessage>), int>((ref, id) async {
  ref.watch(historyRevisionProvider);
  final store = ref.watch(historyStoreProvider);
  return (await store.chat(id), await store.messages(id));
});

/// Deletes saved chats, and tells the screens to reload.
class HistoryActions {
  HistoryActions(this._ref);
  final Ref _ref;

  Future<void> deleteChat(int id) async {
    await _ref.read(historyStoreProvider).deleteChat(id);
    _ref.read(historyRevisionProvider.notifier).bump();
  }

  Future<void> deleteAll() async {
    await _ref.read(historyStoreProvider).deleteAll();
    _ref.read(historyRevisionProvider.notifier).bump();
  }

  /// Everything, for good: used when the account is deleted.
  Future<void> wipe() async {
    await _ref.read(historyStoreProvider).wipe();
    _ref.read(historyRevisionProvider.notifier).bump();
  }
}

final historyActionsProvider = Provider<HistoryActions>(HistoryActions.new);
