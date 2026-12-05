import 'package:flutter/widgets.dart' show Locale, WidgetsBinding;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import '../network/account_api.dart';
import '../network/connection.dart';
import '../network/server_config.dart';
import '../network/socket_transport.dart';
import '../network/token_store.dart';

/// Loaded in main() before the app starts, then injected here.
final sharedPreferencesProvider = Provider<SharedPreferences>(
  (ref) => throw UnimplementedError('sharedPreferencesProvider must be overridden in main()'),
);

/// The phone's main language, read once at start. Only used until the user picks a language.
final deviceLocaleProvider = Provider<Locale>((ref) => WidgetsBinding.instance.platformDispatcher.locale);

final serverConfigProvider = Provider<ServerConfig>((ref) => ServerConfig.fromEnvironment);

/// The helpline shown on the help sheet. Set at build time with
/// `--dart-define=HELPLINE_NUMBER=...`. No number is built into the app: when this is empty,
/// the sheet has no call button.
final helplineNumberProvider = Provider<String>(
  (ref) => const String.fromEnvironment('HELPLINE_NUMBER').trim(),
);

/// Opens the phone dialer with a number filled in. The user still has to press call.
typedef Dialer = Future<bool> Function(String number);

final dialerProvider = Provider<Dialer>((ref) {
  return (number) async {
    try {
      return await launchUrl(Uri(scheme: 'tel', path: number));
    } on Exception {
      return false;
    }
  };
});

/// Opens a web page (the privacy policy, the terms of use) in the phone's browser.
typedef LinkOpener = Future<bool> Function(Uri uri);

final linkOpenerProvider = Provider<LinkOpener>((ref) {
  return (uri) async {
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } on Exception {
      return false;
    }
  };
});

/// The single connection to the server. Widget tests override it with a fake.
final chatConnectionProvider = Provider<ChatConnection>((ref) {
  final config = ref.watch(serverConfigProvider);
  final accountApi = HttpAccountApi(config);
  final connection = ServerConnection(
    config: config,
    tokenStore: const SecureTokenStore(),
    accountApi: accountApi,
    transport: const WebSocketTransport(),
  );
  ref.onDispose(() {
    connection.dispose();
    accountApi.close();
  });
  return connection;
});
