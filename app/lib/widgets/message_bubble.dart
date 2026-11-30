import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../theme/app_theme.dart';

/// A chat bubble, shared by the live chat and the saved transcript.
///
/// Its side follows the app language only: my messages sit at the end of the line (the left in
/// Arabic, the right in English), the partner's at the start. The text inside takes its own
/// direction from its first letter, so an English message in the Arabic app still reads
/// left to right, with its "?" in the right place.
class MessageBubble extends StatelessWidget {
  const MessageBubble({
    super.key,
    required this.text,
    required this.mine,
    this.time,
    this.dimmed = false,
    this.errorText,
  });

  final String text;
  final bool mine;

  /// The message time, shown small and muted under the bubble.
  final String? time;

  /// Still sending, or not sent: shown fainter.
  final bool dimmed;

  /// Why the message was not sent, shown under it.
  final String? errorText;

  @override
  Widget build(BuildContext context) {
    const big = Radius.circular(18);
    const small = Radius.circular(6);

    return Align(
      alignment: mine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
      child: Column(
        crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          Opacity(
            opacity: dimmed ? 0.6 : 1,
            child: Container(
              constraints: const BoxConstraints(maxWidth: 270),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: mine ? AppColors.accent : AppColors.surface2,
                borderRadius: BorderRadiusDirectional.only(
                  topStart: big,
                  topEnd: big,
                  bottomStart: mine ? small : big,
                  bottomEnd: mine ? big : small,
                ),
              ),
              child: Text(
                text,
                textDirection: textDirectionOf(text),
                style: TextStyle(
                  fontSize: 15,
                  height: 1.6,
                  color: mine ? AppColors.onAccent : AppColors.text,
                ),
              ),
            ),
          ),
          if (time != null)
            Padding(
              padding: const EdgeInsets.only(top: 3, left: 6, right: 6),
              child: Text(
                time!,
                key: const Key('message-time'),
                style: const TextStyle(
                  fontSize: 11,
                  height: 1.3,
                  color: AppColors.dim,
                  fontFeatures: [FontFeature.tabularFigures()],
                ),
              ),
            ),
          if (errorText != null)
            Padding(
              padding: const EdgeInsets.only(top: 4, left: 4, right: 4),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 270),
                child: Text(
                  errorText!,
                  style: const TextStyle(fontSize: 12, height: 1.5, color: AppColors.danger),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// The small centered chip of the chat: the "you're now with a stranger" notice, and the date
/// before the first message of each day.
class NoticeChip extends StatelessWidget {
  const NoticeChip(this.text, {super.key, this.maxWidth = 300});

  final String text;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        constraints: BoxConstraints(maxWidth: maxWidth),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(color: AppColors.surface, borderRadius: BorderRadius.circular(12)),
        child: Text(
          text,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 13, height: 1.6, color: AppColors.muted),
        ),
      ),
    );
  }
}

/// One row of a chat list: a date chip or a message. [ChatTimeline.build] puts a date chip
/// before the first message and wherever the day changes between two messages.
sealed class TimelineItem<T> {
  const TimelineItem();
}

class DateItem<T> extends TimelineItem<T> {
  const DateItem(this.day);

  /// Local midnight of the day.
  final DateTime day;
}

class MessageItem<T> extends TimelineItem<T> {
  const MessageItem(this.message);
  final T message;
}

abstract final class ChatTimeline {
  /// [messages] oldest first; the result is oldest first too.
  static List<TimelineItem<T>> build<T>(List<T> messages, DateTime Function(T) timeOf) {
    final items = <TimelineItem<T>>[];
    DateTime? previous;
    for (final message in messages) {
      final day = localDay(timeOf(message));
      if (day != previous) items.add(DateItem<T>(day));
      previous = day;
      items.add(MessageItem<T>(message));
    }
    return items;
  }
}
