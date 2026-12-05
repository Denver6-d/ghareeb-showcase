import 'package:material_ui/material_ui.dart';

import '../models/conversation.dart';
import '../network/protocol.dart';
import '../state/session.dart';
import 'app_localizations.dart';

export 'app_localizations.dart';

// Every user-facing text is in lib/l10n/app_ar.arb (the source) and app_en.arb. This file only
// picks the right text for an enum, and formats times and dates. It holds no text of its own.

/// The two languages of the app. Arabic is the default.
enum AppLanguage {
  ar('ar'),
  en('en');

  const AppLanguage(this.code);
  final String code;

  Locale get locale => Locale(code);

  AppLanguage get other => this == ar ? en : ar;

  static AppLanguage? fromCode(String? code) {
    for (final language in values) {
      if (language.code == code) return language;
    }
    return null;
  }
}

extension L10nContext on BuildContext {
  AppLocalizations get l10n => AppLocalizations.of(this);
}

/// For the ICU "select" messages: Arabic words change with the gender, English ones do not.
String _gender(Gender gender) => gender == Gender.female ? 'female' : 'other';

extension AppTexts on AppLocalizations {
  String kindName(ChatKind kind) => switch (kind) {
    ChatKind.venting => kindVenting,
    ChatKind.opinion => kindOpinion,
    ChatKind.boredom => kindBoredom,
    ChatKind.advice => kindAdvice,
  };

  String kindDescription(ChatKind kind) => switch (kind) {
    ChatKind.venting => kindVentingDescription,
    ChatKind.opinion => kindOpinionDescription,
    ChatKind.boredom => kindBoredomDescription,
    ChatKind.advice => kindAdviceDescription,
  };

  String roleTitle(ChatKind kind, ChatRole role) => switch ((kind, role)) {
    (ChatKind.venting, ChatRole.venter) => roleVentingVenter,
    (ChatKind.venting, _) => roleVentingListener,
    (ChatKind.opinion, ChatRole.seeker) => roleOpinionSeeker,
    (ChatKind.opinion, _) => roleOpinionGiver,
    (ChatKind.advice, ChatRole.seeker) => roleAdviceSeeker,
    (_, _) => roleAdviceGiver,
  };

  String roleDescription(ChatKind kind, ChatRole role) => switch ((kind, role)) {
    (ChatKind.venting, ChatRole.venter) => roleVentingVenterDescription,
    (ChatKind.venting, _) => roleVentingListenerDescription,
    (ChatKind.opinion, ChatRole.seeker) => roleOpinionSeekerDescription,
    (ChatKind.opinion, _) => roleOpinionGiverDescription,
    (ChatKind.advice, ChatRole.seeker) => roleAdviceSeekerDescription,
    (_, _) => roleAdviceGiverDescription,
  };

  /// The button of the role sheet: who I am looking for.
  String searchButton(ChatKind kind, ChatRole role) => switch ((kind, role)) {
    (ChatKind.venting, ChatRole.venter) => searchVentingVenter,
    (ChatKind.venting, _) => searchVentingListener,
    (ChatKind.opinion, ChatRole.seeker) => searchOpinionSeeker,
    (ChatKind.opinion, _) => searchOpinionGiver,
    (ChatKind.advice, ChatRole.seeker) => searchAdviceSeeker,
    (_, _) => searchAdviceGiver,
  };

  String waitingChip(ChatKind kind, ChatRole? role) =>
      role == null ? kindName(kind) : '${kindName(kind)} · ${roleTitle(kind, role)}';

  String waitingTitle(ChatKind kind, ChatRole? role) => switch ((kind, role)) {
    (ChatKind.venting, ChatRole.venter) => waitingVentingVenter,
    (ChatKind.venting, _) => waitingVentingListener,
    (ChatKind.opinion, ChatRole.seeker) => waitingOpinionSeeker,
    (ChatKind.opinion, _) => waitingOpinionGiver,
    (ChatKind.advice, ChatRole.seeker) => waitingAdviceSeeker,
    (ChatKind.advice, _) => waitingAdviceGiver,
    (ChatKind.boredom, _) => waitingBoredom,
  };

  /// The partner's label in the chat header, by their role and gender badge.
  String partnerTitle(ChatKind kind, ChatRole? partnerRole, Gender gender) {
    final g = _gender(gender);
    return switch ((kind, partnerRole)) {
      (ChatKind.venting, ChatRole.listener) => partnerListener(g),
      (ChatKind.venting, _) => partnerVenter(g),
      (ChatKind.opinion, ChatRole.giver) => partnerOpinionGiver(g),
      (ChatKind.opinion, _) => partnerOpinionSeeker(g),
      (ChatKind.advice, ChatRole.giver) => partnerAdviceGiver(g),
      (ChatKind.advice, _) => partnerAdviceSeeker(g),
      (ChatKind.boredom, _) => partnerStranger(g),
    };
  }

  /// The typing bubble. Arabic verbs are gendered, so "unspecified" has its own neutral form.
  String partnerTyping(Gender gender) => typingIndicator(gender.wire);

  /// The badge under a helper, e.g. "ساعدت 40 شخصًا" / "Helped 40 people".
  String helpedCount(int count, Gender gender) => helpedPeople(count, _gender(gender));

  String chatIntro(Gender gender) => chatIntroText(_gender(gender));

  String endCause(EndCause cause) => switch (cause) {
    EndCause.youEnded => endYouEnded,
    EndCause.partnerEnded => endPartnerEnded,
    EndCause.partnerDisconnected => endPartnerDisconnected,
    EndCause.reconnectTimeout => endReconnectTimeout,
    EndCause.connectionLost => endConnectionLost,
  };

  String thankButton(ChatKind kind, Gender gender) => switch (kind) {
    ChatKind.venting => thankListener(_gender(gender)),
    ChatKind.opinion => thankOpinionGiver(_gender(gender)),
    ChatKind.advice => thankAdviceGiver(_gender(gender)),
    ChatKind.boredom => thankBoredom,
  };

  String thanksCaption(Gender gender) => thanksCaptionText(_gender(gender));

  String thanksSentCaption(Gender gender) => thanksSentCaptionText(_gender(gender));

  String reportReason(ReportReason reason) => switch (reason) {
    ReportReason.harassment => reasonHarassment,
    ReportReason.sexual => reasonSexual,
    ReportReason.hate => reasonHate,
    ReportReason.spam => reasonSpam,
    ReportReason.personalInfo => reasonPersonalInfo,
    ReportReason.minor => reasonMinor,
    ReportReason.other => reasonOther,
  };

  /// My role in a saved chat, as the history list shows it.
  String historyRole(ChatKind kind, ChatRole? role, {required bool female}) {
    final g = female ? 'female' : 'other';
    return switch ((kind, role)) {
      (ChatKind.venting, ChatRole.venter) => historyRoleVenter(g),
      (ChatKind.venting, _) => historyRoleListener(g),
      (ChatKind.opinion, ChatRole.seeker) => historyRoleOpinionSeeker,
      (ChatKind.opinion, _) => historyRoleOpinionGiver,
      (ChatKind.advice, ChatRole.seeker) => historyRoleAdviceSeeker,
      (ChatKind.advice, _) => historyRoleAdviceGiver,
      (ChatKind.boredom, _) => historyRoleBoredom,
    };
  }

  /// Every error code in docs/protocol.md, and the app's own, has a short message.
  String error(String code) => switch (code) {
    ErrorCodes.notAuthenticated || ErrorCodes.authFailed => errorNotAuthenticated,
    ErrorCodes.authTimeout => errorAuthTimeout,
    ErrorCodes.replaced => errorReplaced,
    ErrorCodes.alreadyAuthenticated => errorAlreadyAuthenticated,
    ErrorCodes.invalidJson || ErrorCodes.invalidMessage => errorInvalidRequest,
    ErrorCodes.invalidRole => errorInvalidRole,
    ErrorCodes.genderRequired => errorGenderRequired,
    ErrorCodes.alreadyInQueue => errorAlreadyInQueue,
    ErrorCodes.alreadyInChat => errorAlreadyInChat,
    ErrorCodes.notInChat => errorNotInChat,
    ErrorCodes.partnerAway => errorPartnerAway,
    ErrorCodes.textEmpty => errorTextEmpty,
    ErrorCodes.textTooLong => errorTextTooLong,
    ErrorCodes.linksNotAllowed => errorLinksNotAllowed,
    ErrorCodes.rateLimited => errorRateLimited,
    ErrorCodes.messageBlocked => errorMessageBlocked,
    ErrorCodes.personalInfoNotAllowed => errorPersonalInfoNotAllowed,
    ErrorCodes.thanksNotAllowed => errorThanksNotAllowed,
    ErrorCodes.alreadyThanked => errorAlreadyThanked,
    ErrorCodes.thanksExpired => errorThanksExpired,
    ErrorCodes.alreadyReported => errorAlreadyReported,
    ErrorCodes.reportExpired => errorReportExpired,
    ErrorCodes.blockExpired => errorBlockExpired,
    ErrorCodes.accountSuspended => errorAccountSuspended,
    LocalErrorCodes.reportLimit => errorReportLimit,
    LocalErrorCodes.offline => errorOffline,
    LocalErrorCodes.offlineAction => errorOfflineAction,
    _ => unknownError,
  };

  // ---------- times and dates (always Western digits, in the phone's time zone) ----------

  String _weekday(int weekday) => switch (weekday) {
    DateTime.monday => weekday1,
    DateTime.tuesday => weekday2,
    DateTime.wednesday => weekday3,
    DateTime.thursday => weekday4,
    DateTime.friday => weekday5,
    DateTime.saturday => weekday6,
    _ => weekday7,
  };

  String _month(int month) => switch (month) {
    1 => month1,
    2 => month2,
    3 => month3,
    4 => month4,
    5 => month5,
    6 => month6,
    7 => month7,
    8 => month8,
    9 => month9,
    10 => month10,
    11 => month11,
    _ => month12,
  };

  /// A message time on the 12-hour clock: "10:30 م" / "10:30 PM".
  String messageTime(DateTime when) {
    final local = when.toLocal();
    final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
    final minute = local.minute.toString().padLeft(2, '0');
    return clockTime('$hour:$minute', local.hour < 12 ? timeAm : timePm);
  }

  /// The history list: "اليوم", "أمس", a weekday within the last week, then "20 نوفمبر"
  /// (with the year if it is not this year).
  String relativeDate(DateTime when, DateTime now) {
    final local = when.toLocal();
    final daysAgo = daysBetween(local, now);
    if (daysAgo <= 0) return today;
    if (daysAgo == 1) return yesterday;
    if (daysAgo < 7) return _weekday(local.weekday);
    final date = dayMonth('${local.day}', _month(local.month));
    return local.year == now.year ? date : dayMonthYear('${local.day}', _month(local.month), '${local.year}');
  }

  /// The date chip of a chat: "اليوم", "أمس", a weekday within the last week, then the full date.
  String chatDate(DateTime when, DateTime now) {
    final local = when.toLocal();
    final daysAgo = daysBetween(local, now);
    if (daysAgo <= 0) return today;
    if (daysAgo == 1) return yesterday;
    if (daysAgo < 7) return _weekday(local.weekday);
    return dayMonthYear('${local.day}', _month(local.month), '${local.year}');
  }
}

/// The local calendar day of [when].
DateTime localDay(DateTime when) {
  final local = when.toLocal();
  return DateTime(local.year, local.month, local.day);
}

/// Whole calendar days from [from] to [to], in local time. Safe across daylight saving changes
/// (a local day can be 23 or 25 hours long).
int daysBetween(DateTime from, DateTime to) {
  final a = from.toLocal();
  final b = to.toLocal();
  return DateTime.utc(b.year, b.month, b.day).difference(DateTime.utc(a.year, a.month, a.day)).inDays;
}

final _letter = RegExp(r'\p{L}', unicode: true);

/// The direction of a text from its first strong character: Arabic (or Hebrew) letters are
/// right-to-left, every other letter left-to-right. null when the text has no letter at all
/// (digits, emoji, punctuation), so the surrounding direction applies.
TextDirection? textDirectionOf(String text) {
  final match = _letter.firstMatch(text);
  if (match == null) return null;
  final code = match.group(0)!.runes.first;
  final rtl =
      (code >= 0x0590 && code <= 0x08FF) ||
      (code >= 0xFB1D && code <= 0xFDFF) ||
      (code >= 0xFE70 && code <= 0xFEFF) ||
      (code >= 0x10800 && code <= 0x10FFF) ||
      (code >= 0x1E800 && code <= 0x1EFFF);
  return rtl ? TextDirection.rtl : TextDirection.ltr;
}
