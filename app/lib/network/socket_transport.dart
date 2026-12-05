import 'package:web_socket_channel/io.dart';

/// One open WebSocket. [incoming] closes when the socket closes.
abstract class SocketLink {
  Stream<String> get incoming;
  void send(String frame);
  Future<void> close();
}

/// Opens WebSockets. Tests replace it with a fake.
abstract class SocketTransport {
  /// Throws if the connection cannot be opened.
  Future<SocketLink> connect(Uri uri);
}

class WebSocketTransport implements SocketTransport {
  const WebSocketTransport();

  @override
  Future<SocketLink> connect(Uri uri) async {
    final channel = IOWebSocketChannel.connect(
      uri,
      // Client-side pings: a dead network closes the socket instead of hanging forever.
      pingInterval: const Duration(seconds: 20),
      connectTimeout: const Duration(seconds: 10),
    );
    await channel.ready;
    return _ChannelLink(channel);
  }
}

class _ChannelLink implements SocketLink {
  _ChannelLink(this._channel);

  final IOWebSocketChannel _channel;

  @override
  Stream<String> get incoming =>
      _channel.stream.where((frame) => frame is String).cast<String>();

  @override
  void send(String frame) => _channel.sink.add(frame);

  @override
  Future<void> close() async {
    await _channel.sink.close();
  }
}
