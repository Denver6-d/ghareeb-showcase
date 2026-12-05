// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appName => 'Ghareeb';

  @override
  String get tagline =>
      'Talk to someone who doesn\'t know you, and whom you don\'t know.';

  @override
  String get featureNoNames => 'No names, no photos, no friends';

  @override
  String get featureOnDevice => 'Your chats are saved only on your phone';

  @override
  String get featureAdults => 'Adults only (18+)';

  @override
  String get rulesTitle => 'Chat rules';

  @override
  String get rulesBody =>
      'Respect the other person, even when you disagree.\nDon\'t share your name, number or location.\nAbuse leads to an immediate ban.';

  @override
  String consent(String terms, String privacy) {
    return 'I\'m 18 or older, and I agree to the chat rules, the $terms and the $privacy';
  }

  @override
  String get termsOfUseName => 'Terms of Use';

  @override
  String get privacyPolicyName => 'Privacy Policy';

  @override
  String get start => 'Start';

  @override
  String get back => 'Back';

  @override
  String get genderTitle => 'How would you like to appear?';

  @override
  String get genderSubtitle =>
      'The other person only sees a small badge next to the chat.';

  @override
  String get genderMale => 'Male';

  @override
  String get genderFemale => 'Female';

  @override
  String get genderUnspecified => 'Prefer not to say';

  @override
  String get genderWhy =>
      'We ask for one reason only: the “Same gender only” option. We will never ask you for anything else about yourself.';

  @override
  String get continueLabel => 'Continue';

  @override
  String get skip => 'Skip for now';

  @override
  String get readyTitle => 'You\'re all set';

  @override
  String get readySubtitle =>
      'Nobody here knows who you are. Keep these rules in mind before your first chat.';

  @override
  String get readyRuleRespect =>
      'Respect the other person, even when you disagree';

  @override
  String get readyEnter => 'Enter Ghareeb';

  @override
  String get homeTitle => 'Who would you like to talk to?';

  @override
  String get homeSubtitle =>
      'Choose a type of chat, and we\'ll find you a suitable stranger.';

  @override
  String get connecting => 'Connecting…';

  @override
  String get chooseRole => 'Choose your role in this chat';

  @override
  String get sameGenderOnly => 'Same gender only';

  @override
  String get sameGenderHintDisabled => 'Choose your gender first to use this';

  @override
  String get sameGenderHintEnabled =>
      'We\'ll match you with someone of your gender';

  @override
  String get cancel => 'Cancel';

  @override
  String get waitingSubtitle =>
      'Stay on this screen. The chat starts as soon as we find someone.';

  @override
  String get waitingOffline =>
      'Connecting to the server… We\'ll start searching once connected.';

  @override
  String get beforeYouStart => 'Before you start';

  @override
  String get tipNoPersonalInfo => 'Don\'t share your name, number or location';

  @override
  String get tipCanEnd => 'You can end the chat at any moment';

  @override
  String get cancelSearch => 'Cancel search';

  @override
  String get end => 'End';

  @override
  String get messageHint => 'Type your message…';

  @override
  String get messageLabel => 'Your message';

  @override
  String get send => 'Send';

  @override
  String get endDialogTitle => 'End the chat?';

  @override
  String get endDialogBody =>
      'You won\'t be able to return to this chat after you end it.';

  @override
  String get myConnectionLost => 'Your connection dropped. Reconnecting…';

  @override
  String get partnerAway =>
      'The other person lost their connection. Waiting for them…';

  @override
  String get partnerBack => 'The other person is back';

  @override
  String get chatEndedTitle => 'Chat ended';

  @override
  String get newChat => 'New chat';

  @override
  String get thanksQuestion => 'Did this chat help you?';

  @override
  String get thanksSent => 'Thanks sent';

  @override
  String get youWereThanked =>
      'The other person thanked you. Thank you for being here.';

  @override
  String get moreOptions => 'Report or block';

  @override
  String get reportThisChat => 'Report this chat';

  @override
  String get blockThisPerson => 'Block this person';

  @override
  String get reportTitle => 'Report the chat';

  @override
  String get reportOptionSubtitle => 'Sent for review, and the chat ends';

  @override
  String get blockOptionSubtitle => 'You won\'t be matched again';

  @override
  String get reportSubtitle => 'Why are you reporting?';

  @override
  String get reportNotice =>
      'The text of this chat will be sent for review, the chat will end, and you won\'t be matched with this person again.';

  @override
  String get reportSend => 'Send report';

  @override
  String get reportReceivedTitle => 'We received your report';

  @override
  String get reportReceivedBody =>
      'Thank you. We\'ll review the report, and you won\'t be matched with this person again.';

  @override
  String get blockDialogTitle => 'Block this person?';

  @override
  String get blockDialogBodyInChat =>
      'You won\'t be matched again. The chat will end, and the other person won\'t know you blocked them.';

  @override
  String get blockDialogBodyAfterChat =>
      'You won\'t be matched again. The other person won\'t know you blocked them.';

  @override
  String get blockConfirm => 'Block';

  @override
  String get blockedTitle => 'Blocked';

  @override
  String get blockedBody => 'You won\'t be matched again.';

  @override
  String get suspendedTitle => 'Your account is paused for now';

  @override
  String get suspendedBody =>
      'We received reports about this account, so we paused it until we review them.';

  @override
  String get suspendedNote =>
      'You can\'t start new chats during the review. If the pause turns out to be a mistake, your account will go back to normal.';

  @override
  String get helpTitle => 'It sounds like you\'re going through a hard time';

  @override
  String get helpBody =>
      'You\'re not alone, and you deserve real support. Talking to a professional right now may help you more than any stranger can.';

  @override
  String get helpCall => 'Call a helpline now';

  @override
  String get helpNoNumber =>
      'If you\'re in danger right now, call your local emergency number or reach out to someone you trust.';

  @override
  String get helpBack => 'Back to the chat';

  @override
  String get helpPrivate =>
      'Only you can see this message. The other person can\'t.';

  @override
  String get navHome => 'Home';

  @override
  String get navChats => 'Chats';

  @override
  String get navAccount => 'Account';

  @override
  String get accountTitle => 'Your account';

  @override
  String get accountIdLabel => 'Your account ID';

  @override
  String get accountIdHint =>
      'Your account has no name. If you write to us about it, include this ID so we know which account you mean.';

  @override
  String get accountIdUnavailable =>
      'It appears once the app has connected to the server.';

  @override
  String get copy => 'Copy';

  @override
  String get accountIdCopied => 'Account ID copied';

  @override
  String get contactUs => 'Contact us';

  @override
  String get deleteAccount => 'Delete my account';

  @override
  String get deleteAccountHint =>
      'Deletes your account from our server, and everything the app saved on this phone.';

  @override
  String get deleteAccountTitle => 'Delete your account?';

  @override
  String get deleteAccountBody =>
      'Your account will be deleted from our server for good, and it can\'t be recovered.\n\nYour saved chats and your settings will be deleted from this phone too.\n\nIf someone reported this account, their report is kept until it is 90 days old.';

  @override
  String get deleteAccountConfirm => 'Delete account';

  @override
  String get deletingAccount => 'Deleting…';

  @override
  String get accountDeleted => 'Your account was deleted.';

  @override
  String get errorDeleteAccount =>
      'We couldn\'t delete your account. Check your connection and try again.';

  @override
  String get historyTitle => 'Your chats';

  @override
  String get deleteAll => 'Delete all';

  @override
  String get historyPrivacy =>
      'Saved only on this phone. We don\'t have a copy.';

  @override
  String get saveHistoryToggle => 'Save chats on this phone';

  @override
  String get saveHistoryOn => 'New chats are saved, encrypted, on this phone.';

  @override
  String get saveHistoryOff => 'New chats won\'t be saved.';

  @override
  String get historyEmpty => 'No chats yet. Your next chats will appear here.';

  @override
  String get historyEmptyOff =>
      'Saving chats is off, so new chats won\'t appear here.';

  @override
  String get historyNoMessages => 'No messages';

  @override
  String get historyDelete => 'Delete';

  @override
  String get historyDeleteChat => 'Delete chat';

  @override
  String get deleteChatTitle => 'Delete this chat?';

  @override
  String get deleteChatBody =>
      'It will be deleted from this phone, and it can\'t be recovered.';

  @override
  String get deleteAllTitle => 'Delete all chats?';

  @override
  String get deleteAllBody =>
      'Every saved chat will be deleted from this phone, and they can\'t be recovered.';

  @override
  String get stopSavingTitle => 'Stop saving chats?';

  @override
  String get stopSavingBody =>
      'New chats won\'t be saved. Do you also want to delete the chats already saved?';

  @override
  String get stopSavingAndDelete => 'Stop and delete all';

  @override
  String get stopSavingOnly => 'Stop only';

  @override
  String get savedOnDevice => 'This chat was saved only on your phone';

  @override
  String get unknownError =>
      'Something unexpected went wrong. Please try again.';

  @override
  String onlineNow(int count) {
    return 'Online now: $count';
  }

  @override
  String get kindVenting => 'Venting';

  @override
  String get kindOpinion => 'Opinion';

  @override
  String get kindBoredom => 'Bored';

  @override
  String get kindAdvice => 'Advice';

  @override
  String get kindVentingDescription =>
      'Let out what\'s on your heart to a listener';

  @override
  String get kindOpinionDescription =>
      'Share your idea and hear an honest opinion';

  @override
  String get kindBoredomDescription => 'A casual chat with anyone';

  @override
  String get kindAdviceDescription =>
      'Ask for advice on something that\'s on your mind';

  @override
  String get roleVentingVenter => 'I want to vent';

  @override
  String get roleVentingListener => 'I\'ll be the listener';

  @override
  String get roleOpinionSeeker => 'I want an opinion';

  @override
  String get roleOpinionGiver => 'I\'ll give my opinion';

  @override
  String get roleAdviceSeeker => 'I want advice';

  @override
  String get roleAdviceGiver => 'I\'ll give advice';

  @override
  String get roleVentingVenterDescription => 'I talk, and someone else listens';

  @override
  String get roleVentingListenerDescription =>
      'I listen and support without judging';

  @override
  String get roleOpinionSeekerDescription =>
      'I share my idea and hear an honest opinion';

  @override
  String get roleOpinionGiverDescription =>
      'I hear the idea and say honestly what I think';

  @override
  String get roleAdviceSeekerDescription =>
      'I share my situation and hear advice';

  @override
  String get roleAdviceGiverDescription =>
      'I hear the situation and advise as best I can';

  @override
  String get searchVentingVenter => 'Find a listener';

  @override
  String get searchVentingListener => 'Find someone who needs to vent';

  @override
  String get searchOpinionSeeker => 'Find someone to give an opinion';

  @override
  String get searchOpinionGiver => 'Find someone who wants an opinion';

  @override
  String get searchAdviceSeeker => 'Find an adviser';

  @override
  String get searchAdviceGiver => 'Find someone who wants advice';

  @override
  String get waitingVentingVenter => 'Looking for a listener…';

  @override
  String get waitingVentingListener => 'Looking for someone who needs to vent…';

  @override
  String get waitingOpinionSeeker => 'Looking for someone to give an opinion…';

  @override
  String get waitingOpinionGiver => 'Looking for someone who wants an opinion…';

  @override
  String get waitingAdviceSeeker => 'Looking for an adviser…';

  @override
  String get waitingAdviceGiver => 'Looking for someone who wants advice…';

  @override
  String get waitingBoredom => 'Looking for a stranger…';

  @override
  String partnerListener(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Listener',
      'other': 'Listener',
    });
    return '$_temp0';
  }

  @override
  String partnerVenter(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Wants to vent',
      'other': 'Wants to vent',
    });
    return '$_temp0';
  }

  @override
  String partnerOpinionGiver(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Gives an opinion',
      'other': 'Gives an opinion',
    });
    return '$_temp0';
  }

  @override
  String partnerOpinionSeeker(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Wants an opinion',
      'other': 'Wants an opinion',
    });
    return '$_temp0';
  }

  @override
  String partnerAdviceGiver(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Adviser',
      'other': 'Adviser',
    });
    return '$_temp0';
  }

  @override
  String partnerAdviceSeeker(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Wants advice',
      'other': 'Wants advice',
    });
    return '$_temp0';
  }

  @override
  String partnerStranger(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Stranger',
      'other': 'Stranger',
    });
    return '$_temp0';
  }

  @override
  String helpedPeople(int count, String gender) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Helped $count people',
      one: 'Helped 1 person',
    );
    String _temp1 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Helped $count people',
      one: 'Helped 1 person',
    );
    String _temp2 = intl.Intl.selectLogic(gender, {
      'female': '$_temp0',
      'other': '$_temp1',
    });
    return '$_temp2';
  }

  @override
  String secondsLeft(int seconds) {
    return '${seconds}s';
  }

  @override
  String get endYouEnded => 'You ended the chat.';

  @override
  String get endPartnerEnded => 'The other person left the chat.';

  @override
  String get endPartnerDisconnected =>
      'The other person lost their connection and didn\'t come back.';

  @override
  String get endReconnectTimeout =>
      'You were disconnected for more than 30 seconds, so the chat ended.';

  @override
  String get endConnectionLost => 'You lost your connection to the server.';

  @override
  String thankListener(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Thank the listener',
      'other': 'Thank the listener',
    });
    return '$_temp0';
  }

  @override
  String thankOpinionGiver(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Thank them for their opinion',
      'other': 'Thank them for their opinion',
    });
    return '$_temp0';
  }

  @override
  String thankAdviceGiver(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Thank the adviser',
      'other': 'Thank the adviser',
    });
    return '$_temp0';
  }

  @override
  String get thankBoredom => 'Thanks';

  @override
  String get reasonHarassment => 'Abuse or harassment';

  @override
  String get reasonSexual => 'Sexual content';

  @override
  String get reasonHate => 'Hate or discrimination';

  @override
  String get reasonSpam => 'Spam or advertising';

  @override
  String get reasonPersonalInfo => 'Asking for or sharing personal information';

  @override
  String get reasonMinor => 'Seems to be under 18';

  @override
  String get reasonOther => 'Something else';

  @override
  String historyRoleVenter(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'You vented',
      'other': 'You vented',
    });
    return '$_temp0';
  }

  @override
  String historyRoleListener(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'You listened',
      'other': 'You listened',
    });
    return '$_temp0';
  }

  @override
  String get historyRoleOpinionSeeker => 'You asked for an opinion';

  @override
  String get historyRoleOpinionGiver => 'You gave your opinion';

  @override
  String get historyRoleAdviceSeeker => 'You asked for advice';

  @override
  String get historyRoleAdviceGiver => 'You gave advice';

  @override
  String get historyRoleBoredom => 'Casual chat';

  @override
  String get today => 'Today';

  @override
  String get yesterday => 'Yesterday';

  @override
  String get weekday1 => 'Monday';

  @override
  String get weekday2 => 'Tuesday';

  @override
  String get weekday3 => 'Wednesday';

  @override
  String get weekday4 => 'Thursday';

  @override
  String get weekday5 => 'Friday';

  @override
  String get weekday6 => 'Saturday';

  @override
  String get weekday7 => 'Sunday';

  @override
  String get month1 => 'January';

  @override
  String get month2 => 'February';

  @override
  String get month3 => 'March';

  @override
  String get month4 => 'April';

  @override
  String get month5 => 'May';

  @override
  String get month6 => 'June';

  @override
  String get month7 => 'July';

  @override
  String get month8 => 'August';

  @override
  String get month9 => 'September';

  @override
  String get month10 => 'October';

  @override
  String get month11 => 'November';

  @override
  String get month12 => 'December';

  @override
  String dayMonth(String day, String month) {
    return '$month $day';
  }

  @override
  String dayMonthYear(String day, String month, String year) {
    return '$month $day, $year';
  }

  @override
  String clockTime(String time, String period) {
    return '$time $period';
  }

  @override
  String get timeAm => 'AM';

  @override
  String get timePm => 'PM';

  @override
  String get otherLanguage => 'العربية';

  @override
  String get privacyPolicy => 'Privacy';

  @override
  String get termsOfUse => 'Terms';

  @override
  String get errorNotAuthenticated =>
      'We couldn\'t verify your account. Reconnecting…';

  @override
  String get errorAuthTimeout =>
      'The server took too long to answer. Trying again…';

  @override
  String get errorReplaced =>
      'Your account was opened on another connection, so this one was closed.';

  @override
  String get errorAlreadyAuthenticated => 'You\'re already connected.';

  @override
  String get errorInvalidRequest =>
      'Something went wrong sending the request. Please try again.';

  @override
  String get errorInvalidRole => 'This role doesn\'t match this type of chat.';

  @override
  String get errorGenderRequired =>
      'Choose your gender first to use “Same gender only”.';

  @override
  String get errorAlreadyInQueue => 'You\'re already waiting in the queue.';

  @override
  String get errorAlreadyInChat => 'You\'re already in a chat.';

  @override
  String get errorNotInChat => 'This chat has ended.';

  @override
  String get errorPartnerAway =>
      'The other person isn\'t connected right now. Your message wasn\'t sent.';

  @override
  String get errorTextEmpty => 'Type a message first.';

  @override
  String get errorTextTooLong =>
      'This message is too long. The limit is 1000 characters.';

  @override
  String get errorLinksNotAllowed => 'Links aren\'t allowed in chats.';

  @override
  String get errorRateLimited =>
      'You\'re sending too fast. Wait a moment, then try again.';

  @override
  String get errorMessageBlocked =>
      'Your message wasn\'t sent because it breaks the chat rules.';

  @override
  String get errorPersonalInfoNotAllowed =>
      'To protect your privacy, numbers, accounts and emails can\'t be shared.';

  @override
  String get errorThanksNotAllowed =>
      'Only the person who was helped can send thanks.';

  @override
  String get errorAlreadyThanked =>
      'You\'ve already thanked the other person for this chat.';

  @override
  String get errorThanksExpired =>
      'The time to send thanks for this chat has passed.';

  @override
  String get errorAlreadyReported => 'You\'ve already reported this chat.';

  @override
  String get errorReportExpired => 'The time to report this chat has passed.';

  @override
  String get errorBlockExpired => 'The time to block this person has passed.';

  @override
  String get errorAccountSuspended => 'Your account is paused for now.';

  @override
  String get errorReportLimit =>
      'You\'ve reached today\'s limit of reports. Try again tomorrow.';

  @override
  String get errorOffline =>
      'No connection to the server. Your message wasn\'t sent.';

  @override
  String get errorOfflineAction =>
      'No connection to the server. Try again in a moment.';

  @override
  String get helpChip => 'Help';

  @override
  String typingIndicator(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'male': 'typing…',
      'female': 'typing…',
      'other': 'typing…',
    });
    return '$_temp0';
  }

  @override
  String chatIntroText(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'You\'re now with a stranger. Don\'t share your name, number or location.',
      'other': 'You\'re now with a stranger. Don\'t share your name, number or location.',
    });
    return '$_temp0';
  }

  @override
  String thanksCaptionText(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female':
          'Your thanks is added to their badge, and nobody knows who you are.',
      'other':
          'Your thanks is added to their badge, and nobody knows who you are.',
    });
    return '$_temp0';
  }

  @override
  String thanksSentCaptionText(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'Your thanks was added to their badge. A kind gesture.',
      'other': 'Your thanks was added to their badge. A kind gesture.',
    });
    return '$_temp0';
  }
}
