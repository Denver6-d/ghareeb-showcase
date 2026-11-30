import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../history/history_providers.dart';
import '../network/connection.dart';
import '../network/protocol.dart';
import 'providers.dart';
import 'settings.dart';

/// Where a "delete my account" request stands.
enum DeletionStatus {
  idle,

  /// Sent to the server, waiting for its answer.
  sending,

  /// Not sent (no connection), or the answer never came. Nothing was deleted on this phone.
  failed,

  /// The server deleted the account. This phone's copy of everything is being removed.
  done,
}

class AccountState {
  const AccountState({this.accountId, this.deletion = DeletionStatus.idle});

  /// This account's id on the server, from the last sign-in. null until the app has connected.
  /// It is shown to the user only, to quote when writing to support. It is not saved on the phone.
  final String? accountId;
  final DeletionStatus deletion;
}

/// The user's own account: its id, and deleting it.
class AccountController extends Notifier<AccountState> {
  /// How long to wait for the server's answer to delete_account.
  static const answerTimeout = Duration(seconds: 20);

  late ChatConnection _connection;
  Timer? _timeout;

  @override
  AccountState build() {
    _connection = ref.watch(chatConnectionProvider);
    final subscriptions = <StreamSubscription<void>>[
      _connection.messages.listen(_onMessage),
      _connection.status.listen(_onStatus),
    ];
    ref.onDispose(() {
      for (final subscription in subscriptions) {
        unawaited(subscription.cancel());
      }
      _timeout?.cancel();
    });
    return const AccountState();
  }

  /// Asks the server to delete this account. The answer arrives as [AccountDeleted]; until then
  /// nothing on this phone is touched.
  void deleteAccount() {
    if (state.deletion == DeletionStatus.sending || state.deletion == DeletionStatus.done) return;
    if (!_connection.send(const DeleteAccountRequest())) {
      state = AccountState(accountId: state.accountId, deletion: DeletionStatus.failed);
      return;
    }
    state = AccountState(accountId: state.accountId, deletion: DeletionStatus.sending);
    _timeout?.cancel();
    _timeout = Timer(answerTimeout, _failIfWaiting);
  }

  /// The user has seen the failure message.
  void clearFailure() {
    if (state.deletion == DeletionStatus.failed) state = AccountState(accountId: state.accountId);
  }

  void _onMessage(ServerMessage message) {
    switch (message) {
      case AuthOk(:final accountId):
        if (accountId != null && accountId != state.accountId) {
          state = AccountState(accountId: accountId, deletion: state.deletion);
        }
      case AccountDeleted():
        unawaited(_wipeThisPhone());
      default:
        break;
    }
  }

  void _onStatus(ConnectionStatus status) {
    // The connection dropped before the answer came: on this connection it never will.
    if (status != ConnectionStatus.online) _failIfWaiting();
  }

  void _failIfWaiting() {
    if (state.deletion != DeletionStatus.sending) return;
    _timeout?.cancel();
    state = AccountState(accountId: state.accountId, deletion: DeletionStatus.failed);
  }

  /// The server has deleted the account (and the connection has already thrown the token away).
  /// Now everything the app saved on this phone goes: the chat history and every setting. The
  /// app then shows the Welcome screen, as on a first start.
  Future<void> _wipeThisPhone() async {
    _timeout?.cancel();
    // "done" first: the screens show the confirmation before they are replaced by Welcome.
    state = const AccountState(deletion: DeletionStatus.done);
    try {
      await ref.read(historyActionsProvider).wipe();
    } on Object {
      // The history could not be opened: there is nothing readable to delete.
    }
    await ref.read(settingsProvider.notifier).wipe();
    state = const AccountState();
  }
}

final accountProvider = NotifierProvider<AccountController, AccountState>(AccountController.new);
