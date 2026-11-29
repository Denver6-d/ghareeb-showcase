import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The current time. Tests replace it with a fake clock.
final nowProvider = Provider<DateTime Function()>((ref) => DateTime.now);

/// Today's date in the phone's time zone (midnight). It changes by itself at midnight, so every
/// "today" and "yesterday" label updates without reopening the screen.
class Today extends Notifier<DateTime> {
  Timer? _midnight;

  @override
  DateTime build() {
    ref.onDispose(() => _midnight?.cancel());
    return _schedule();
  }

  /// Checks the date again, e.g. when the app comes back to the foreground after a long sleep.
  void refresh() {
    final today = _schedule();
    if (today != state) state = today;
  }

  DateTime _schedule() {
    final now = ref.read(nowProvider)();
    final today = DateTime(now.year, now.month, now.day);
    final tomorrow = DateTime(now.year, now.month, now.day + 1);
    _midnight?.cancel();
    _midnight = Timer(tomorrow.difference(now), refresh);
    return today;
  }
}

final todayProvider = NotifierProvider<Today, DateTime>(Today.new);
