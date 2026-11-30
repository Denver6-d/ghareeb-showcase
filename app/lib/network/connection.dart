import 'dart:async';

import 'account_api.dart';
import 'protocol.dart';
import 'server_config.dart';
import 'socket_transport.dart';
import 'token_store.dart';

// PRIVACY: nothing in this file may log the token or any message text.

enum ConnectionStatus {
  /// Opening the socket or waiting for auth_ok.
  connecting,

  /// Authenticated: messages can be sent.
  online,

  /// No usable connection right now.
  offline,
}

/// What the rest of the app needs from the server connection. Tests use a fake.
abstract class ChatConnection {
  ConnectionStatus get currentStatus;
  Stream<ConnectionStatus> get status;

  /// Every server message from auth_ok onward.
  Stream<ServerMessage> get messages;

  /// Starts connecting (and reconnecting). Safe to call again.
  ///
  /// After the server confirmed that the account was deleted (AccountDeleted), the connection
  /// has thrown the token away and stopped. Calling start() again creates a NEW account: the
  /// app does that only after the user has gone through the welcome screens again.
  void start();

  /// Sends a message. Returns false if the connection is not online.
  bool send(ClientMessage message);

  /// Skips any reconnect wait and tries to connect now. Does nothing while online.
  /// Called when the app returns to the foreground.
  void reconnectNow();

  void dispose();
}

enum _Outcome { dropped, failed, authFailed, rateLimited, replaced, accountDeleted }

const _backoffSeconds = [1, 2, 3, 5, 8, 15, 30];

/// How long to wait before reconnect attempt number [attempt] (0-based): 1, 2, 3, 5, 8, 15,
/// then 30 seconds. It starts short so a dropped chat can resume inside the server's
/// 30-second grace period.
Duration defaultBackoff(int attempt) {
  final index = attempt.clamp(0, _backoffSeconds.length - 1);
  return Duration(seconds: _backoffSeconds[index]);
}

/// A connection must stay online this long before the next drop may be retried instantly.
const _stableAfter = Duration(seconds: 5);

/// The real connection: creates the account when needed, authenticates first,
/// and reconnects with backoff when the socket drops.
class ServerConnection implements ChatConnection {
  ServerConnection({
    required this._config,
    required this._tokenStore,
    required this._accountApi,
    required this._transport,
    this._backoff = defaultBackoff,
  });

  final ServerConfig _config;
  final TokenStore _tokenStore;
  final AccountApi _accountApi;
  final SocketTransport _transport;
  final Duration Function(int attempt) _backoff;

  final _statusController = StreamController<ConnectionStatus>.broadcast();
  final _messageController = StreamController<ServerMessage>.broadcast();

  ConnectionStatus _status = ConnectionStatus.offline;
  SocketLink? _link;
  bool _running = false;
  bool _disposed = false;
  Completer<void>? _wait;
  bool _wokenEarly = false;

  /// True when the next drop may be retried with no wait. Used up by one instant retry and
  /// given back once a connection has been stable, so a flapping server is not hammered.
  bool _instantRetryAvailable = true;
  Timer? _stableTimer;

  @override
  ConnectionStatus get currentStatus => _status;

  @override
  Stream<ConnectionStatus> get status => _statusController.stream;

  @override
  Stream<ServerMessage> get messages => _messageController.stream;

  @override
  void start() {
    if (_running || _disposed) return;
    _running = true;
    unawaited(_run());
  }

  @override
  bool send(ClientMessage message) {
    final link = _link;
    if (_status != ConnectionStatus.online || link == null) return false;
    link.send(message.encode());
    return true;
  }

  @override
  void reconnectNow() {
    if (_disposed) return;
    if (!_running) {
      start();
      return;
    }
    final wait = _wait;
    if (wait != null && !wait.isCompleted) {
      _wokenEarly = true;
      wait.complete();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _running = false;
    _stableTimer?.cancel();
    final wait = _wait;
    if (wait != null && !wait.isCompleted) wait.complete();
    unawaited(_link?.close());
    _link = null;
    unawaited(_statusController.close());
    unawaited(_messageController.close());
  }

  Future<void> _run() async {
    var attempt = 0;
    var recreatedAccount = false;

    while (!_disposed) {
      _setStatus(ConnectionStatus.connecting);
      var wasOnline = false;
      final outcome = await _connectOnce(
        onOnline: () {
          wasOnline = true;
          _stableTimer = Timer(_stableAfter, () => _instantRetryAvailable = true);
        },
      );
      _stableTimer?.cancel();
      if (_disposed) return;
      _setStatus(ConnectionStatus.offline);

      if (wasOnline) {
        attempt = 0;
        recreatedAccount = false;
      }

      switch (outcome) {
        case _Outcome.replaced:
          // Another connection took over this account. Reconnecting would kick it out
          // in turn, so stop until start() is called again.
          _running = false;
          return;
        case _Outcome.accountDeleted:
          // The account is gone from the server. Stop, and do NOT reconnect: that would
          // create a new account behind the user's back. (The token was deleted the moment
          // the server's answer arrived, see _connectOnce.)
          _running = false;
          return;
        case _Outcome.authFailed when !recreatedAccount:
          // The server no longer knows this token (its in-memory store resets on restart).
          // Create a new account once and retry right away.
          recreatedAccount = true;
          await _tokenStore.delete();
          continue;
        case _Outcome.dropped when wasOnline && _instantRetryAvailable:
          // A working connection dropped: reconnect immediately, once. If that fails,
          // or the new connection drops again at once, fall back to the backoff below.
          _instantRetryAvailable = false;
          continue;
        case _Outcome.rateLimited:
          attempt = attempt < 5 ? 5 : attempt;
        case _Outcome.authFailed || _Outcome.dropped || _Outcome.failed:
          break;
      }

      await _sleep(_backoff(attempt));
      if (_wokenEarly) {
        // reconnectNow() cut the wait short: start the backoff over.
        _wokenEarly = false;
        attempt = 0;
      } else {
        attempt++;
      }
    }
  }

  /// Runs one connection from start to close and reports why it ended.
  Future<_Outcome> _connectOnce({required void Function() onOnline}) async {
    final String token;
    try {
      token = await _tokenStore.read() ?? await _createAccount();
    } on AccountApiException catch (error) {
      return error.rateLimited ? _Outcome.rateLimited : _Outcome.failed;
    } on Exception {
      return _Outcome.failed;
    }
    if (_disposed) return _Outcome.failed;

    final SocketLink link;
    try {
      link = await _transport.connect(_config.webSocketUri);
    } on Object {
      return _Outcome.failed;
    }
    if (_disposed) {
      unawaited(link.close());
      return _Outcome.failed;
    }

    final done = Completer<_Outcome>();
    var authenticated = false;
    // Set the moment account_deleted arrives. The server closes the socket right after that
    // message; without this, the close could be seen as an ordinary drop while the token is
    // still being erased, and the reconnect would create a new account.
    var accountDeleted = false;
    void finish(_Outcome outcome) {
      // Once the account is deleted, only the deletion itself ends this connection.
      if (accountDeleted && outcome != _Outcome.accountDeleted) return;
      if (!done.isCompleted) done.complete(outcome);
    }

    final subscription = link.incoming.listen(
      (frame) {
        final message = parseServerMessage(frame);
        if (message == null) return;

        if (!authenticated) {
          if (message is AuthOk) {
            authenticated = true;
            _link = link;
            onOnline();
            _setStatus(ConnectionStatus.online);
            // Passed on so the session learns whether the account is suspended.
            if (!_messageController.isClosed) _messageController.add(message);
          } else if (message is ServerError) {
            finish(message.code == ErrorCodes.authFailed ? _Outcome.authFailed : _Outcome.failed);
          }
          return;
        }

        if (message is AccountDeleted) {
          accountDeleted = true;
          // The server no longer accepts the token. It is removed before anyone is told, so
          // nothing that happens next (a crash, the app being closed) can leave it behind.
          unawaited(
            _deleteToken().whenComplete(() {
              if (!_messageController.isClosed) _messageController.add(message);
              finish(_Outcome.accountDeleted);
            }),
          );
          return;
        }
        if (!_messageController.isClosed) _messageController.add(message);
        if (message is ServerError && message.code == ErrorCodes.replaced) {
          finish(_Outcome.replaced);
        }
      },
      onError: (Object _) => finish(_Outcome.dropped),
      onDone: () => finish(authenticated ? _Outcome.dropped : _Outcome.failed),
      cancelOnError: true,
    );

    // The first frame must be auth. The token is never put in the URL.
    link.send(AuthRequest(token).encode());

    final outcome = await done.future;
    _link = null;
    await subscription.cancel();
    unawaited(link.close());
    return outcome;
  }

  Future<void> _deleteToken() async {
    try {
      await _tokenStore.delete();
    } on Exception {
      // Unreadable secure storage: the server no longer accepts the token anyway.
    }
  }

  Future<String> _createAccount() async {
    final token = await _accountApi.createAccount();
    await _tokenStore.write(token);
    return token;
  }

  Future<void> _sleep(Duration duration) async {
    if (duration <= Duration.zero) {
      await Future<void>.delayed(Duration.zero);
      return;
    }
    final wait = Completer<void>();
    _wait = wait;
    final timer = Timer(duration, () {
      if (!wait.isCompleted) wait.complete();
    });
    await wait.future;
    timer.cancel();
    _wait = null;
  }

  void _setStatus(ConnectionStatus status) {
    if (_status == status || _statusController.isClosed) return;
    _status = status;
    _statusController.add(status);
  }
}
