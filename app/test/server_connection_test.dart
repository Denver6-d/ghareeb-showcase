import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/network/connection.dart';
import 'package:ghareeb/network/protocol.dart';
import 'package:ghareeb/network/server_config.dart';

import 'support/fakes.dart';

void main() {
  late FakeTransport transport;
  late MemoryTokenStore tokens;
  late FakeAccountApi api;
  late ServerConnection connection;
  late List<ConnectionStatus> statuses;
  late List<ServerMessage> messages;

  void build({String? savedToken, Duration backoff = Duration.zero}) {
    transport = FakeTransport();
    tokens = MemoryTokenStore(savedToken);
    api = FakeAccountApi();
    connection = ServerConnection(
      config: const ServerConfig('http://10.0.2.2:8080'),
      tokenStore: tokens,
      accountApi: api,
      transport: transport,
      backoff: (_) => backoff,
    );
    statuses = [];
    messages = [];
    connection.status.listen(statuses.add);
    connection.messages.listen(messages.add);
    addTearDown(connection.dispose);
  }

  Future<void> settle() => pumpEventQueue();

  test('first launch: creates an account, stores the token, and sends auth first', () async {
    build();
    connection.start();
    await settle();

    expect(api.created, 1);
    expect(tokens.token, 'token-1');
    expect(transport.uris.single.toString(), 'ws://10.0.2.2:8080/v1/ws');
    expect(transport.uris.single.hasQuery, isFalse, reason: 'the token must never be in the URL');
    expect(transport.links.single.sentJson, [
      {'type': 'auth', 'token': 'token-1'},
    ]);
    expect(connection.currentStatus, ConnectionStatus.connecting);
    expect(connection.send(const LeaveQueueRequest()), isFalse, reason: 'not authenticated yet');

    transport.links.single.serverSends({'type': 'auth_ok'});
    await settle();

    expect(connection.currentStatus, ConnectionStatus.online);
    expect(statuses, [ConnectionStatus.connecting, ConnectionStatus.online]);
    expect(connection.send(const LeaveQueueRequest()), isTrue);
    expect(transport.links.single.sentJson.last, {'type': 'leave_queue'});
  });

  test('a saved token is reused without creating an account', () async {
    build(savedToken: 'saved');
    connection.start();
    await settle();

    expect(api.created, 0);
    expect(transport.links.single.sentJson.single, {'type': 'auth', 'token': 'saved'});
  });

  test('auth_failed deletes the token, creates one new account, and retries', () async {
    build(savedToken: 'stale', backoff: const Duration(hours: 1));
    connection.start();
    await settle();

    transport.links[0].serverSends({'type': 'error', 'code': 'auth_failed'});
    await settle();

    expect(tokens.deletes, 1);
    expect(api.created, 1);
    expect(tokens.token, 'token-1');
    expect(transport.links, hasLength(2));
    expect(transport.links[1].sentJson.single, {'type': 'auth', 'token': 'token-1'});

    transport.links[1].serverSends({'type': 'auth_ok'});
    await settle();
    expect(connection.currentStatus, ConnectionStatus.online);
  });

  test('a second auth_failed in a row does not create yet another account', () async {
    build(savedToken: 'stale', backoff: const Duration(hours: 1));
    connection.start();
    await settle();
    transport.links[0].serverSends({'type': 'error', 'code': 'auth_failed'});
    await settle();
    transport.links[1].serverSends({'type': 'error', 'code': 'auth_failed'});
    await settle();

    expect(api.created, 1);
    expect(tokens.deletes, 1);
    expect(transport.links, hasLength(2), reason: 'it waits for the backoff before trying again');
    expect(connection.currentStatus, ConnectionStatus.offline);
  });

  test('a dropped socket goes offline, then reconnects and authenticates again', () async {
    build(savedToken: 'saved');
    connection.start();
    await settle();
    transport.links[0].serverSends({'type': 'auth_ok'});
    await settle();

    await transport.links[0].serverCloses();
    await settle();

    expect(statuses, containsAllInOrder([ConnectionStatus.online, ConnectionStatus.offline]));
    expect(transport.links, hasLength(2));
    expect(transport.links[1].sentJson.single, {'type': 'auth', 'token': 'saved'});
    expect(api.created, 0, reason: 'a drop is not an auth failure');

    transport.links[1].serverSends({'type': 'auth_ok'});
    await settle();
    expect(connection.currentStatus, ConnectionStatus.online);
  });

  test('retries when the server cannot be reached', () async {
    build(savedToken: 'saved');
    transport.failing = true;
    connection.start();
    await settle();
    expect(transport.uris.length, greaterThan(1));
    expect(connection.currentStatus, isNot(ConnectionStatus.online));

    transport.failing = false;
    await settle();
    transport.links.last.serverSends({'type': 'auth_ok'});
    await settle();
    expect(connection.currentStatus, ConnectionStatus.online);
  });

  test('waits with backoff when the account cannot be created', () async {
    build(backoff: const Duration(hours: 1));
    api.failing = true;
    connection.start();
    await settle();

    expect(tokens.token, isNull);
    expect(transport.uris, isEmpty);
    expect(connection.currentStatus, ConnectionStatus.offline);
  });

  test('forwards server messages after auth and ignores unknown frames', () async {
    build(savedToken: 'saved');
    connection.start();
    await settle();
    final link = transport.links.single;
    link.serverSends({'type': 'auth_ok'});
    link.serverSendsRaw('garbage');
    link.serverSends({'type': 'something_new'});
    link.serverSends({'type': 'queued'});
    link.serverSends({'type': 'chat_ended', 'chatId': 'c1', 'reason': 'partner_ended'});
    await settle();

    // auth_ok is passed on too, so the session learns whether the account is suspended.
    expect(messages, hasLength(3));
    expect(messages[0], isA<AuthOk>());
    expect((messages[0] as AuthOk).suspended, isFalse);
    expect(messages[1], isA<Queued>());
    expect(messages[2], isA<ChatEnded>());
    expect(connection.currentStatus, ConnectionStatus.online);
  });

  test('passes on auth_ok with suspended: true', () async {
    build(savedToken: 'saved');
    connection.start();
    await settle();
    transport.links.single.serverSends({'type': 'auth_ok', 'suspended': true});
    await settle();

    expect(connection.currentStatus, ConnectionStatus.online);
    expect((messages.single as AuthOk).suspended, isTrue);
  });

  test('"replaced" stops reconnecting until start() is called again', () async {
    build(savedToken: 'saved');
    connection.start();
    await settle();
    transport.links[0].serverSends({'type': 'auth_ok'});
    await settle();

    transport.links[0].serverSends({'type': 'error', 'code': 'replaced'});
    await transport.links[0].serverCloses();
    await settle();

    expect(messages, hasLength(2));
    expect(messages.last, isA<ServerError>());
    expect(connection.currentStatus, ConnectionStatus.offline);
    expect(transport.links, hasLength(1));

    connection.start();
    await settle();
    expect(transport.links, hasLength(2));
  });

  test('a dropped connection is retried at once; a second quick drop waits for the backoff', () async {
    build(savedToken: 'saved', backoff: const Duration(hours: 1));
    connection.start();
    await settle();
    transport.links[0].serverSends({'type': 'auth_ok'});
    await settle();

    await transport.links[0].serverCloses();
    await settle();
    expect(transport.links, hasLength(2), reason: 'no waiting after the first drop');
    expect(transport.links[1].sentJson.single, {'type': 'auth', 'token': 'saved'});

    // The new connection drops again right away: now it waits, so a flapping server is not hammered.
    transport.links[1].serverSends({'type': 'auth_ok'});
    await settle();
    await transport.links[1].serverCloses();
    await settle();
    expect(transport.links, hasLength(2));
    expect(connection.currentStatus, ConnectionStatus.offline);
  });

  test('reconnectNow skips the backoff wait (used when the app returns to the foreground)', () async {
    build(savedToken: 'saved', backoff: const Duration(hours: 1));
    transport.failing = true;
    connection.start();
    await settle();
    expect(transport.uris, hasLength(1));
    expect(connection.currentStatus, ConnectionStatus.offline);

    transport.failing = false;
    connection.reconnectNow();
    await settle();
    expect(transport.uris, hasLength(2));
    transport.links.single.serverSends({'type': 'auth_ok'});
    await settle();
    expect(connection.currentStatus, ConnectionStatus.online);

    // While online it changes nothing.
    connection.reconnectNow();
    await settle();
    expect(transport.uris, hasLength(2));
    expect(connection.currentStatus, ConnectionStatus.online);
  });

  test('reconnectNow starts again after "replaced" stopped the connection', () async {
    build(savedToken: 'saved');
    connection.start();
    await settle();
    transport.links[0].serverSends({'type': 'auth_ok'});
    await settle();
    transport.links[0].serverSends({'type': 'error', 'code': 'replaced'});
    await transport.links[0].serverCloses();
    await settle();
    expect(transport.links, hasLength(1));

    connection.reconnectNow();
    await settle();
    expect(transport.links, hasLength(2));
  });

  test('backoff starts short and is capped at 30 seconds', () {
    expect([for (var i = 0; i < 7; i++) defaultBackoff(i).inSeconds], [1, 2, 3, 5, 8, 15, 30]);
    expect(defaultBackoff(50), const Duration(seconds: 30));
    // Five retries fit inside the server's 30-second grace period: at 0, 1, 3, 6, 11 and 19 s.
    expect([for (var i = 0; i < 5; i++) defaultBackoff(i).inSeconds].reduce((a, b) => a + b), lessThan(30));
  });
}
