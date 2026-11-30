import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'network/server_config.dart';
import 'state/providers.dart';

Future<void> main() async {
  // A release build refuses to start without an https:// SERVER_URL (the Gradle release build
  // already stops on this; this is the last line of defence). The error goes to logcat.
  if (kReleaseMode) {
    final problem = ServerConfig.releaseProblem(
      defined: ServerConfig.isDefinedAtBuild,
      baseUrl: ServerConfig.fromEnvironment.baseUrl,
    );
    if (problem != null) throw StateError(problem);
  }

  WidgetsFlutterBinding.ensureInitialized();

  // The bundled font is under the SIL Open Font License: show it on the licenses page.
  LicenseRegistry.addLicense(() async* {
    final license = await rootBundle.loadString('assets/fonts/OFL.txt');
    yield LicenseEntryWithLineBreaks(const ['IBM Plex Sans Arabic'], license);
  });

  final preferences = await SharedPreferences.getInstance();
  runApp(
    ProviderScope(
      overrides: [sharedPreferencesProvider.overrideWithValue(preferences)],
      child: const GhareebApp(),
    ),
  );
}
