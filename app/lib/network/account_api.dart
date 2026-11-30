import 'dart:convert';

import 'package:http/http.dart' as http;

import 'server_config.dart';

class AccountApiException implements Exception {
  const AccountApiException({this.rateLimited = false});

  /// The server answered 429: too many accounts created from this address.
  final bool rateLimited;

  @override
  String toString() => rateLimited ? 'AccountApiException(rate limited)' : 'AccountApiException';
}

/// Creates the anonymous account (docs/protocol.md, section 1).
abstract class AccountApi {
  /// Returns the new account's secret token. The server shows it only once.
  Future<String> createAccount();
}

class HttpAccountApi implements AccountApi {
  HttpAccountApi(this._config, {http.Client? client}) : _client = client ?? http.Client();

  final ServerConfig _config;
  final http.Client _client;

  @override
  Future<String> createAccount() async {
    final http.Response response;
    try {
      // No body and no Content-Type header, as the protocol requires.
      response = await _client.post(_config.accountsUri).timeout(const Duration(seconds: 10));
    } on Exception {
      throw const AccountApiException();
    }
    if (response.statusCode == 429) throw const AccountApiException(rateLimited: true);
    if (response.statusCode != 201) throw const AccountApiException();
    try {
      final body = jsonDecode(response.body);
      if (body is Map<String, dynamic> && body['token'] is String) {
        return body['token'] as String;
      }
    } on FormatException {
      // Falls through to the exception below.
    }
    throw const AccountApiException();
  }

  void close() => _client.close();
}
