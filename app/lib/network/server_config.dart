/// Where the server is. Set at build time with `--dart-define=SERVER_URL=http://192.168.1.20:8080`.
class ServerConfig {
  const ServerConfig(this.baseUrl);

  /// The default is the Android emulator's address for the PC it runs on.
  static const defaultBaseUrl = 'http://10.0.2.2:8080';

  static const fromEnvironment = ServerConfig(
    String.fromEnvironment('SERVER_URL', defaultValue: defaultBaseUrl),
  );

  /// Whether SERVER_URL was given at build time (`--dart-define=SERVER_URL=...`).
  static const isDefinedAtBuild = bool.hasEnvironment('SERVER_URL');

  /// Why a release build must not start with this server address, or null when it may.
  /// A release talks only to an https:// server named at build time: never to the emulator
  /// default, and never in cleartext. The message is for the developer (logcat), not the user.
  static String? releaseProblem({required bool defined, required String baseUrl}) {
    if (!defined) {
      return 'SERVER_URL is missing: build the release with '
          '--dart-define=SERVER_URL=https://ghareeb.example.com (see docs/release.md)';
    }
    final uri = Uri.tryParse(baseUrl.trim());
    if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) {
      return 'SERVER_URL must be an https:// address in a release build, got "$baseUrl" '
          '(see docs/release.md)';
    }
    return null;
  }

  final String baseUrl;

  Uri get _base => Uri.parse(baseUrl.trim());

  /// `POST` here to create the anonymous account.
  Uri get accountsUri {
    final base = _base;
    final scheme = base.scheme == 'https' || base.scheme == 'wss' ? 'https' : 'http';
    return _build(scheme, base, '/v1/accounts');
  }

  /// The WebSocket endpoint: http becomes ws, https becomes wss. The token never goes in this URL.
  Uri get webSocketUri {
    final base = _base;
    final scheme = base.scheme == 'https' || base.scheme == 'wss' ? 'wss' : 'ws';
    return _build(scheme, base, '/v1/ws');
  }

  static Uri _build(String scheme, Uri base, String path) =>
      Uri(scheme: scheme, host: base.host, port: base.hasPort ? base.port : null, path: path);
}
