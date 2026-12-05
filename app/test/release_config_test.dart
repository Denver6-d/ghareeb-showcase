import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghareeb/network/server_config.dart';

void main() {
  group('ServerConfig.releaseProblem', () {
    test('accepts the live https server', () {
      expect(
        ServerConfig.releaseProblem(defined: true, baseUrl: 'https://ghareeb.example.com'),
        isNull,
      );
      expect(ServerConfig.releaseProblem(defined: true, baseUrl: ' HTTPS://Example.org:8443/ '), isNull);
    });

    test('refuses a build without SERVER_URL, even though the emulator default exists', () {
      final problem = ServerConfig.releaseProblem(defined: false, baseUrl: ServerConfig.defaultBaseUrl);
      expect(problem, contains('SERVER_URL is missing'));
      expect(problem, contains('--dart-define=SERVER_URL=https://'));
    });

    for (final url in [
      'http://ghareeb.example.com',
      'http://10.0.2.2:8080',
      'wss://ghareeb.example.com',
      'ws://ghareeb.example.com',
      'ghareeb.example.com',
      'https://',
      '',
      'https://[broken',
    ]) {
      test('refuses "$url"', () {
        expect(
          ServerConfig.releaseProblem(defined: true, baseUrl: url),
          contains('must be an https:// address'),
        );
      });
    }

    test('this test run (no SERVER_URL) keeps the debug default', () {
      expect(ServerConfig.isDefinedAtBuild, isFalse);
      expect(ServerConfig.fromEnvironment.baseUrl, ServerConfig.defaultBaseUrl);
    });
  });

  group('Android release configuration', () {
    String read(String path) => File(path).readAsStringSync();

    test('the main manifest (used by release) asks for INTERNET and forbids cleartext', () {
      final manifest = read('android/app/src/main/AndroidManifest.xml');
      expect(manifest, contains('<uses-permission android:name="android.permission.INTERNET"/>'));
      expect(manifest, contains('android:usesCleartextTraffic="false"'));
      expect(manifest, isNot(contains('networkSecurityConfig')));
    });

    test('cleartext is allowed only in the debug source set', () {
      expect(read('android/app/src/debug/AndroidManifest.xml'), contains('android:usesCleartextTraffic="true"'));
      expect(File('android/app/src/main/res/xml/network_security_config.xml').existsSync(), isFalse);
      expect(File('android/app/src/debug/res/xml/network_security_config.xml').existsSync(), isTrue);
      expect(read('android/app/src/profile/AndroidManifest.xml'), isNot(contains('usesCleartextTraffic')));
    });

    test('the launcher icon source PNG is not bundled as a Flutter asset', () {
      final lines = read('pubspec.yaml').split(RegExp(r'\r?\n'));
      final assetsAt = lines.indexOf('  assets:');
      expect(assetsAt, isNot(-1));
      final assets = lines
          .skip(assetsAt + 1)
          .takeWhile((line) => line.startsWith('    - '))
          .map((line) => line.substring(6).trim())
          .toList();
      expect(assets, ['assets/fonts/OFL.txt']);
      expect(assets.where((asset) => asset.startsWith('assets/icon') || asset == 'assets/'), isEmpty);
    });

    test('the adaptive launcher icon: #010101 background, foreground not shrunk', () {
      expect(
        read('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml'),
        allOf(
          contains('@color/ic_launcher_background'),
          contains('@drawable/ic_launcher_foreground'),
          contains('android:inset="0%"'),
        ),
      );
      expect(read('android/app/src/main/res/values/colors.xml'), contains('<color name="ic_launcher_background">#010101</color>'));
      final manifest = read('android/app/src/main/AndroidManifest.xml');
      expect(manifest, contains('android:icon="@mipmap/ic_launcher"'));
      expect(manifest, contains('android:label="غريب"'));
    });

    test('release is signed with the upload key, never the debug key, and is checked first', () {
      final gradle = read('android/app/build.gradle.kts');
      expect(gradle, isNot(contains('signingConfigs.getByName("debug")')));
      expect(gradle, contains('signingConfig = signingConfigs.getByName("release")'));
      expect(gradle, contains('rootProject.file("key.properties")'));
      // The last two belong to the app bundle (flutter build appbundle), the form Google Play takes.
      for (final task in [
        'preReleaseBuild',
        'validateSigningRelease',
        'compileFlutterBuildRelease',
        'signReleaseBundle',
        'bundleRelease',
      ]) {
        expect(gradle, contains('"$task"'));
      }
    });
  });
}
