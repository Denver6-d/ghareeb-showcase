import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_ar.dart';
import 'app_localizations_en.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('ar'),
    Locale('en'),
  ];

  /// The app name.
  ///
  /// In ar, this message translates to:
  /// **'غريب'**
  String get appName;

  /// No description provided for @tagline.
  ///
  /// In ar, this message translates to:
  /// **'احكِ مع شخص لا يعرفك، ولا تعرفه.'**
  String get tagline;

  /// No description provided for @featureNoNames.
  ///
  /// In ar, this message translates to:
  /// **'بلا أسماء، بلا صور، بلا أصدقاء'**
  String get featureNoNames;

  /// No description provided for @featureOnDevice.
  ///
  /// In ar, this message translates to:
  /// **'محادثاتك تُحفظ على هاتفك فقط'**
  String get featureOnDevice;

  /// No description provided for @featureAdults.
  ///
  /// In ar, this message translates to:
  /// **'للبالغين فقط (18 سنة فأكثر)'**
  String get featureAdults;

  /// No description provided for @rulesTitle.
  ///
  /// In ar, this message translates to:
  /// **'قواعد المحادثة'**
  String get rulesTitle;

  /// No description provided for @rulesBody.
  ///
  /// In ar, this message translates to:
  /// **'احترم الطرف الآخر مهما اختلفت معه.\nلا تشارك اسمك أو رقمك أو مكانك.\nالإساءة تؤدي إلى الحظر مباشرة.'**
  String get rulesBody;

  /// The consent checkbox on Welcome. {terms} and {privacy} are replaced by termsOfUseName and privacyPolicyName, shown as links to the two web pages.
  ///
  /// In ar, this message translates to:
  /// **'عمري 18 سنة أو أكثر، وأوافق على قواعد المحادثة و{terms} و{privacy}'**
  String consent(String terms, String privacy);

  /// The name of the terms of use page, as it appears inside the consent sentence.
  ///
  /// In ar, this message translates to:
  /// **'شروط الاستخدام'**
  String get termsOfUseName;

  /// The name of the privacy policy page, as it appears inside the consent sentence.
  ///
  /// In ar, this message translates to:
  /// **'سياسة الخصوصية'**
  String get privacyPolicyName;

  /// No description provided for @start.
  ///
  /// In ar, this message translates to:
  /// **'ابدأ'**
  String get start;

  /// No description provided for @back.
  ///
  /// In ar, this message translates to:
  /// **'رجوع'**
  String get back;

  /// No description provided for @genderTitle.
  ///
  /// In ar, this message translates to:
  /// **'كيف تحب أن تظهر؟'**
  String get genderTitle;

  /// No description provided for @genderSubtitle.
  ///
  /// In ar, this message translates to:
  /// **'يرى الطرف الآخر علامة صغيرة فقط بجانب المحادثة.'**
  String get genderSubtitle;

  /// No description provided for @genderMale.
  ///
  /// In ar, this message translates to:
  /// **'ذكر'**
  String get genderMale;

  /// No description provided for @genderFemale.
  ///
  /// In ar, this message translates to:
  /// **'أنثى'**
  String get genderFemale;

  /// No description provided for @genderUnspecified.
  ///
  /// In ar, this message translates to:
  /// **'أفضّل ألّا أحدد'**
  String get genderUnspecified;

  /// No description provided for @genderWhy.
  ///
  /// In ar, this message translates to:
  /// **'نسأل عن هذا لسبب واحد: ميزة «نفس الجنس فقط». لن نطلب منك أي معلومة أخرى عن نفسك.'**
  String get genderWhy;

  /// No description provided for @continueLabel.
  ///
  /// In ar, this message translates to:
  /// **'متابعة'**
  String get continueLabel;

  /// No description provided for @skip.
  ///
  /// In ar, this message translates to:
  /// **'تخطَّ الآن'**
  String get skip;

  /// No description provided for @readyTitle.
  ///
  /// In ar, this message translates to:
  /// **'كل شيء جاهز'**
  String get readyTitle;

  /// No description provided for @readySubtitle.
  ///
  /// In ar, this message translates to:
  /// **'لا أحد هنا يعرف من أنت. تذكّر هذه القواعد قبل أول محادثة.'**
  String get readySubtitle;

  /// No description provided for @readyRuleRespect.
  ///
  /// In ar, this message translates to:
  /// **'احترم الطرف الآخر مهما اختلفت معه'**
  String get readyRuleRespect;

  /// No description provided for @readyEnter.
  ///
  /// In ar, this message translates to:
  /// **'ادخل إلى غريب'**
  String get readyEnter;

  /// No description provided for @homeTitle.
  ///
  /// In ar, this message translates to:
  /// **'مع من تحب أن تتكلم؟'**
  String get homeTitle;

  /// No description provided for @homeSubtitle.
  ///
  /// In ar, this message translates to:
  /// **'اختر نوع المحادثة، ونجد لك غريبًا مناسبًا.'**
  String get homeSubtitle;

  /// No description provided for @connecting.
  ///
  /// In ar, this message translates to:
  /// **'جارٍ الاتصال…'**
  String get connecting;

  /// No description provided for @chooseRole.
  ///
  /// In ar, this message translates to:
  /// **'اختر دورك في هذه المحادثة'**
  String get chooseRole;

  /// No description provided for @sameGenderOnly.
  ///
  /// In ar, this message translates to:
  /// **'نفس الجنس فقط'**
  String get sameGenderOnly;

  /// No description provided for @sameGenderHintDisabled.
  ///
  /// In ar, this message translates to:
  /// **'يحتاج أن تكون قد حددت جنسك'**
  String get sameGenderHintDisabled;

  /// No description provided for @sameGenderHintEnabled.
  ///
  /// In ar, this message translates to:
  /// **'نطابقك مع شخص من نفس جنسك'**
  String get sameGenderHintEnabled;

  /// No description provided for @cancel.
  ///
  /// In ar, this message translates to:
  /// **'إلغاء'**
  String get cancel;

  /// No description provided for @waitingSubtitle.
  ///
  /// In ar, this message translates to:
  /// **'ابقَ في هذه الشاشة، وستبدأ المحادثة فور العثور على شخص.'**
  String get waitingSubtitle;

  /// No description provided for @waitingOffline.
  ///
  /// In ar, this message translates to:
  /// **'جارٍ الاتصال بالخادم… سنبدأ البحث فور الاتصال.'**
  String get waitingOffline;

  /// No description provided for @beforeYouStart.
  ///
  /// In ar, this message translates to:
  /// **'قبل أن تبدأ'**
  String get beforeYouStart;

  /// No description provided for @tipNoPersonalInfo.
  ///
  /// In ar, this message translates to:
  /// **'لا تشارك اسمك أو رقمك أو مكانك'**
  String get tipNoPersonalInfo;

  /// No description provided for @tipCanEnd.
  ///
  /// In ar, this message translates to:
  /// **'يمكنك إنهاء المحادثة في أي لحظة'**
  String get tipCanEnd;

  /// No description provided for @cancelSearch.
  ///
  /// In ar, this message translates to:
  /// **'إلغاء البحث'**
  String get cancelSearch;

  /// No description provided for @end.
  ///
  /// In ar, this message translates to:
  /// **'إنهاء'**
  String get end;

  /// No description provided for @messageHint.
  ///
  /// In ar, this message translates to:
  /// **'اكتب رسالتك…'**
  String get messageHint;

  /// No description provided for @messageLabel.
  ///
  /// In ar, this message translates to:
  /// **'رسالتك'**
  String get messageLabel;

  /// No description provided for @send.
  ///
  /// In ar, this message translates to:
  /// **'إرسال'**
  String get send;

  /// No description provided for @endDialogTitle.
  ///
  /// In ar, this message translates to:
  /// **'إنهاء المحادثة؟'**
  String get endDialogTitle;

  /// No description provided for @endDialogBody.
  ///
  /// In ar, this message translates to:
  /// **'لن تستطيع العودة إلى هذه المحادثة بعد إنهائها.'**
  String get endDialogBody;

  /// No description provided for @myConnectionLost.
  ///
  /// In ar, this message translates to:
  /// **'انقطع اتصالك، نحاول إعادة الاتصال…'**
  String get myConnectionLost;

  /// No description provided for @partnerAway.
  ///
  /// In ar, this message translates to:
  /// **'انقطع اتصال الطرف الآخر، ننتظره…'**
  String get partnerAway;

  /// No description provided for @partnerBack.
  ///
  /// In ar, this message translates to:
  /// **'عاد الطرف الآخر'**
  String get partnerBack;

  /// No description provided for @chatEndedTitle.
  ///
  /// In ar, this message translates to:
  /// **'انتهت المحادثة'**
  String get chatEndedTitle;

  /// No description provided for @newChat.
  ///
  /// In ar, this message translates to:
  /// **'محادثة جديدة'**
  String get newChat;

  /// No description provided for @thanksQuestion.
  ///
  /// In ar, this message translates to:
  /// **'هل ساعدتك هذه المحادثة؟'**
  String get thanksQuestion;

  /// No description provided for @thanksSent.
  ///
  /// In ar, this message translates to:
  /// **'وصل شكرك'**
  String get thanksSent;

  /// No description provided for @youWereThanked.
  ///
  /// In ar, this message translates to:
  /// **'وصلك شكر من الطرف الآخر. شكرًا لأنك كنت هنا.'**
  String get youWereThanked;

  /// No description provided for @moreOptions.
  ///
  /// In ar, this message translates to:
  /// **'إبلاغ أو حظر'**
  String get moreOptions;

  /// No description provided for @reportThisChat.
  ///
  /// In ar, this message translates to:
  /// **'الإبلاغ عن هذه المحادثة'**
  String get reportThisChat;

  /// No description provided for @blockThisPerson.
  ///
  /// In ar, this message translates to:
  /// **'حظر هذا الشخص'**
  String get blockThisPerson;

  /// No description provided for @reportTitle.
  ///
  /// In ar, this message translates to:
  /// **'الإبلاغ عن المحادثة'**
  String get reportTitle;

  /// No description provided for @reportOptionSubtitle.
  ///
  /// In ar, this message translates to:
  /// **'يُرسل للمراجعة وتنتهي المحادثة'**
  String get reportOptionSubtitle;

  /// No description provided for @blockOptionSubtitle.
  ///
  /// In ar, this message translates to:
  /// **'لن تلتقيا مرة أخرى'**
  String get blockOptionSubtitle;

  /// No description provided for @reportSubtitle.
  ///
  /// In ar, this message translates to:
  /// **'ما سبب البلاغ؟'**
  String get reportSubtitle;

  /// No description provided for @reportNotice.
  ///
  /// In ar, this message translates to:
  /// **'سيُرسل نص هذه المحادثة للمراجعة، وستنتهي المحادثة، ولن تُطابَق مع هذا الشخص مرة أخرى.'**
  String get reportNotice;

  /// No description provided for @reportSend.
  ///
  /// In ar, this message translates to:
  /// **'إرسال البلاغ'**
  String get reportSend;

  /// No description provided for @reportReceivedTitle.
  ///
  /// In ar, this message translates to:
  /// **'وصلنا بلاغك'**
  String get reportReceivedTitle;

  /// No description provided for @reportReceivedBody.
  ///
  /// In ar, this message translates to:
  /// **'شكرًا لك. سنراجع البلاغ، ولن تلتقي بهذا الشخص مرة أخرى.'**
  String get reportReceivedBody;

  /// No description provided for @blockDialogTitle.
  ///
  /// In ar, this message translates to:
  /// **'حظر هذا الشخص؟'**
  String get blockDialogTitle;

  /// No description provided for @blockDialogBodyInChat.
  ///
  /// In ar, this message translates to:
  /// **'لن تلتقيا مرة أخرى. ستنتهي المحادثة، ولن يعرف الطرف الآخر أنك حظرته.'**
  String get blockDialogBodyInChat;

  /// No description provided for @blockDialogBodyAfterChat.
  ///
  /// In ar, this message translates to:
  /// **'لن تلتقيا مرة أخرى. لن يعرف الطرف الآخر أنك حظرته.'**
  String get blockDialogBodyAfterChat;

  /// No description provided for @blockConfirm.
  ///
  /// In ar, this message translates to:
  /// **'حظر'**
  String get blockConfirm;

  /// No description provided for @blockedTitle.
  ///
  /// In ar, this message translates to:
  /// **'تم الحظر'**
  String get blockedTitle;

  /// No description provided for @blockedBody.
  ///
  /// In ar, this message translates to:
  /// **'لن تلتقيا مرة أخرى.'**
  String get blockedBody;

  /// No description provided for @suspendedTitle.
  ///
  /// In ar, this message translates to:
  /// **'حسابك متوقف مؤقتًا'**
  String get suspendedTitle;

  /// No description provided for @suspendedBody.
  ///
  /// In ar, this message translates to:
  /// **'وصلتنا بلاغات تخص هذا الحساب، فأوقفناه مؤقتًا إلى أن نراجعها.'**
  String get suspendedBody;

  /// No description provided for @suspendedNote.
  ///
  /// In ar, this message translates to:
  /// **'لا يمكن بدء محادثات جديدة خلال المراجعة. إذا تبيّن أن الإيقاف غير صحيح فسيعود حسابك كما كان.'**
  String get suspendedNote;

  /// No description provided for @helpTitle.
  ///
  /// In ar, this message translates to:
  /// **'يبدو أنك تمر بوقت صعب'**
  String get helpTitle;

  /// No description provided for @helpBody.
  ///
  /// In ar, this message translates to:
  /// **'لست وحدك، ومن حقك أن تجد دعمًا حقيقيًا. التحدث الآن مع شخص مختص قد يساعدك أكثر من أي غريب.'**
  String get helpBody;

  /// No description provided for @helpCall.
  ///
  /// In ar, this message translates to:
  /// **'اتصل بجهة مساعدة الآن'**
  String get helpCall;

  /// No description provided for @helpNoNumber.
  ///
  /// In ar, this message translates to:
  /// **'إذا كنت في خطر الآن، اتصل بخدمات الطوارئ في بلدك أو تواصل مع شخص تثق به.'**
  String get helpNoNumber;

  /// No description provided for @helpBack.
  ///
  /// In ar, this message translates to:
  /// **'العودة إلى المحادثة'**
  String get helpBack;

  /// No description provided for @helpPrivate.
  ///
  /// In ar, this message translates to:
  /// **'هذه الرسالة تظهر لك وحدك، ولا يراها الطرف الآخر.'**
  String get helpPrivate;

  /// No description provided for @navHome.
  ///
  /// In ar, this message translates to:
  /// **'الرئيسية'**
  String get navHome;

  /// No description provided for @navChats.
  ///
  /// In ar, this message translates to:
  /// **'المحادثات'**
  String get navChats;

  /// No description provided for @navAccount.
  ///
  /// In ar, this message translates to:
  /// **'الحساب'**
  String get navAccount;

  /// No description provided for @accountTitle.
  ///
  /// In ar, this message translates to:
  /// **'حسابك'**
  String get accountTitle;

  /// Above the account id (a random code). The user quotes it when writing to support.
  ///
  /// In ar, this message translates to:
  /// **'معرّف حسابك'**
  String get accountIdLabel;

  /// No description provided for @accountIdHint.
  ///
  /// In ar, this message translates to:
  /// **'حسابك بلا اسم. إذا راسلتنا بشأنه، فاذكر هذا المعرّف لنعرف أي حساب تقصد.'**
  String get accountIdHint;

  /// No description provided for @accountIdUnavailable.
  ///
  /// In ar, this message translates to:
  /// **'يظهر بعد اتصال التطبيق بالخادم.'**
  String get accountIdUnavailable;

  /// No description provided for @copy.
  ///
  /// In ar, this message translates to:
  /// **'نسخ'**
  String get copy;

  /// No description provided for @accountIdCopied.
  ///
  /// In ar, this message translates to:
  /// **'تم نسخ معرّف الحساب'**
  String get accountIdCopied;

  /// No description provided for @contactUs.
  ///
  /// In ar, this message translates to:
  /// **'راسلنا'**
  String get contactUs;

  /// No description provided for @deleteAccount.
  ///
  /// In ar, this message translates to:
  /// **'حذف حسابي'**
  String get deleteAccount;

  /// No description provided for @deleteAccountHint.
  ///
  /// In ar, this message translates to:
  /// **'يحذف حسابك من خادمنا، وكل ما حفظه التطبيق على هذا الهاتف.'**
  String get deleteAccountHint;

  /// No description provided for @deleteAccountTitle.
  ///
  /// In ar, this message translates to:
  /// **'حذف حسابك؟'**
  String get deleteAccountTitle;

  /// The confirmation before deleting the account. It must say that the history on this phone is deleted too, and that reports about the account are kept for 90 days.
  ///
  /// In ar, this message translates to:
  /// **'سيُحذف حسابك من خادمنا نهائيًا، ولا يمكن استرجاعه.\n\nوستُحذف من هذا الهاتف أيضًا محادثاتك المحفوظة وإعداداتك.\n\nإذا كان أحد قد بلّغ عن هذا الحساب، فسيبقى بلاغه محفوظًا حتى يمضي عليه 90 يومًا.'**
  String get deleteAccountBody;

  /// No description provided for @deleteAccountConfirm.
  ///
  /// In ar, this message translates to:
  /// **'حذف الحساب'**
  String get deleteAccountConfirm;

  /// No description provided for @deletingAccount.
  ///
  /// In ar, this message translates to:
  /// **'جارٍ الحذف…'**
  String get deletingAccount;

  /// No description provided for @accountDeleted.
  ///
  /// In ar, this message translates to:
  /// **'حُذف حسابك.'**
  String get accountDeleted;

  /// No description provided for @errorDeleteAccount.
  ///
  /// In ar, this message translates to:
  /// **'تعذّر حذف حسابك. تحقق من اتصالك ثم حاول مرة أخرى.'**
  String get errorDeleteAccount;

  /// No description provided for @historyTitle.
  ///
  /// In ar, this message translates to:
  /// **'محادثاتك'**
  String get historyTitle;

  /// No description provided for @deleteAll.
  ///
  /// In ar, this message translates to:
  /// **'حذف الكل'**
  String get deleteAll;

  /// No description provided for @historyPrivacy.
  ///
  /// In ar, this message translates to:
  /// **'محفوظة على هذا الهاتف فقط، ولا نملك نسخة منها.'**
  String get historyPrivacy;

  /// No description provided for @saveHistoryToggle.
  ///
  /// In ar, this message translates to:
  /// **'حفظ المحادثات على هذا الهاتف'**
  String get saveHistoryToggle;

  /// No description provided for @saveHistoryOn.
  ///
  /// In ar, this message translates to:
  /// **'تُحفظ المحادثات الجديدة مشفّرة على هذا الهاتف.'**
  String get saveHistoryOn;

  /// No description provided for @saveHistoryOff.
  ///
  /// In ar, this message translates to:
  /// **'لن تُحفظ المحادثات الجديدة.'**
  String get saveHistoryOff;

  /// No description provided for @historyEmpty.
  ///
  /// In ar, this message translates to:
  /// **'لا توجد محادثات بعد. محادثاتك القادمة ستظهر هنا.'**
  String get historyEmpty;

  /// No description provided for @historyEmptyOff.
  ///
  /// In ar, this message translates to:
  /// **'حفظ المحادثات متوقف، فلن تظهر هنا محادثات جديدة.'**
  String get historyEmptyOff;

  /// No description provided for @historyNoMessages.
  ///
  /// In ar, this message translates to:
  /// **'لا توجد رسائل'**
  String get historyNoMessages;

  /// No description provided for @historyDelete.
  ///
  /// In ar, this message translates to:
  /// **'حذف'**
  String get historyDelete;

  /// No description provided for @historyDeleteChat.
  ///
  /// In ar, this message translates to:
  /// **'حذف المحادثة'**
  String get historyDeleteChat;

  /// No description provided for @deleteChatTitle.
  ///
  /// In ar, this message translates to:
  /// **'حذف هذه المحادثة؟'**
  String get deleteChatTitle;

  /// No description provided for @deleteChatBody.
  ///
  /// In ar, this message translates to:
  /// **'ستُحذف من هذا الهاتف، ولا يمكن استرجاعها.'**
  String get deleteChatBody;

  /// No description provided for @deleteAllTitle.
  ///
  /// In ar, this message translates to:
  /// **'حذف كل المحادثات؟'**
  String get deleteAllTitle;

  /// No description provided for @deleteAllBody.
  ///
  /// In ar, this message translates to:
  /// **'ستُحذف كل المحادثات المحفوظة من هذا الهاتف، ولا يمكن استرجاعها.'**
  String get deleteAllBody;

  /// No description provided for @stopSavingTitle.
  ///
  /// In ar, this message translates to:
  /// **'إيقاف حفظ المحادثات؟'**
  String get stopSavingTitle;

  /// No description provided for @stopSavingBody.
  ///
  /// In ar, this message translates to:
  /// **'لن تُحفظ المحادثات الجديدة. هل تريد أيضًا حذف المحادثات المحفوظة؟'**
  String get stopSavingBody;

  /// No description provided for @stopSavingAndDelete.
  ///
  /// In ar, this message translates to:
  /// **'إيقاف وحذف الكل'**
  String get stopSavingAndDelete;

  /// No description provided for @stopSavingOnly.
  ///
  /// In ar, this message translates to:
  /// **'إيقاف فقط'**
  String get stopSavingOnly;

  /// No description provided for @savedOnDevice.
  ///
  /// In ar, this message translates to:
  /// **'حُفظت المحادثة على هاتفك فقط'**
  String get savedOnDevice;

  /// No description provided for @unknownError.
  ///
  /// In ar, this message translates to:
  /// **'حدث خطأ غير متوقع. حاول مرة أخرى.'**
  String get unknownError;

  /// No description provided for @onlineNow.
  ///
  /// In ar, this message translates to:
  /// **'المتصلون الآن: {count}'**
  String onlineNow(int count);

  /// No description provided for @kindVenting.
  ///
  /// In ar, this message translates to:
  /// **'فضفضة'**
  String get kindVenting;

  /// No description provided for @kindOpinion.
  ///
  /// In ar, this message translates to:
  /// **'رأي'**
  String get kindOpinion;

  /// No description provided for @kindBoredom.
  ///
  /// In ar, this message translates to:
  /// **'ملل'**
  String get kindBoredom;

  /// No description provided for @kindAdvice.
  ///
  /// In ar, this message translates to:
  /// **'نصيحة'**
  String get kindAdvice;

  /// No description provided for @kindVentingDescription.
  ///
  /// In ar, this message translates to:
  /// **'احكِ ما في قلبك لمستمع'**
  String get kindVentingDescription;

  /// No description provided for @kindOpinionDescription.
  ///
  /// In ar, this message translates to:
  /// **'اعرض فكرتك واسمع رأيًا صريحًا'**
  String get kindOpinionDescription;

  /// No description provided for @kindBoredomDescription.
  ///
  /// In ar, this message translates to:
  /// **'دردشة عفوية مع أي شخص'**
  String get kindBoredomDescription;

  /// No description provided for @kindAdviceDescription.
  ///
  /// In ar, this message translates to:
  /// **'اطلب نصيحة في موضوع يشغلك'**
  String get kindAdviceDescription;

  /// No description provided for @roleVentingVenter.
  ///
  /// In ar, this message translates to:
  /// **'أريد أن أفضفض'**
  String get roleVentingVenter;

  /// No description provided for @roleVentingListener.
  ///
  /// In ar, this message translates to:
  /// **'سأكون المستمع'**
  String get roleVentingListener;

  /// No description provided for @roleOpinionSeeker.
  ///
  /// In ar, this message translates to:
  /// **'أريد رأيًا'**
  String get roleOpinionSeeker;

  /// No description provided for @roleOpinionGiver.
  ///
  /// In ar, this message translates to:
  /// **'سأعطي رأيي'**
  String get roleOpinionGiver;

  /// No description provided for @roleAdviceSeeker.
  ///
  /// In ar, this message translates to:
  /// **'أريد نصيحة'**
  String get roleAdviceSeeker;

  /// No description provided for @roleAdviceGiver.
  ///
  /// In ar, this message translates to:
  /// **'سأقدّم نصيحة'**
  String get roleAdviceGiver;

  /// No description provided for @roleVentingVenterDescription.
  ///
  /// In ar, this message translates to:
  /// **'أحكي، وشخص آخر يسمعني'**
  String get roleVentingVenterDescription;

  /// No description provided for @roleVentingListenerDescription.
  ///
  /// In ar, this message translates to:
  /// **'أسمع وأساند دون أن أحكم'**
  String get roleVentingListenerDescription;

  /// No description provided for @roleOpinionSeekerDescription.
  ///
  /// In ar, this message translates to:
  /// **'أعرض فكرتي وأسمع رأيًا صريحًا'**
  String get roleOpinionSeekerDescription;

  /// No description provided for @roleOpinionGiverDescription.
  ///
  /// In ar, this message translates to:
  /// **'أسمع الفكرة وأقول رأيي بصراحة'**
  String get roleOpinionGiverDescription;

  /// No description provided for @roleAdviceSeekerDescription.
  ///
  /// In ar, this message translates to:
  /// **'أحكي موضوعي وأسمع نصيحة'**
  String get roleAdviceSeekerDescription;

  /// No description provided for @roleAdviceGiverDescription.
  ///
  /// In ar, this message translates to:
  /// **'أسمع الموضوع وأنصح بما أعرف'**
  String get roleAdviceGiverDescription;

  /// No description provided for @searchVentingVenter.
  ///
  /// In ar, this message translates to:
  /// **'ابحث عن مستمع'**
  String get searchVentingVenter;

  /// No description provided for @searchVentingListener.
  ///
  /// In ar, this message translates to:
  /// **'ابحث عن من يفضفض'**
  String get searchVentingListener;

  /// No description provided for @searchOpinionSeeker.
  ///
  /// In ar, this message translates to:
  /// **'ابحث عن صاحب رأي'**
  String get searchOpinionSeeker;

  /// No description provided for @searchOpinionGiver.
  ///
  /// In ar, this message translates to:
  /// **'ابحث عن من يطلب رأيًا'**
  String get searchOpinionGiver;

  /// No description provided for @searchAdviceSeeker.
  ///
  /// In ar, this message translates to:
  /// **'ابحث عن ناصح'**
  String get searchAdviceSeeker;

  /// No description provided for @searchAdviceGiver.
  ///
  /// In ar, this message translates to:
  /// **'ابحث عن من يطلب نصيحة'**
  String get searchAdviceGiver;

  /// No description provided for @waitingVentingVenter.
  ///
  /// In ar, this message translates to:
  /// **'نبحث لك عن مستمع…'**
  String get waitingVentingVenter;

  /// No description provided for @waitingVentingListener.
  ///
  /// In ar, this message translates to:
  /// **'نبحث لك عن من يفضفض…'**
  String get waitingVentingListener;

  /// No description provided for @waitingOpinionSeeker.
  ///
  /// In ar, this message translates to:
  /// **'نبحث لك عن صاحب رأي…'**
  String get waitingOpinionSeeker;

  /// No description provided for @waitingOpinionGiver.
  ///
  /// In ar, this message translates to:
  /// **'نبحث لك عن من يطلب رأيًا…'**
  String get waitingOpinionGiver;

  /// No description provided for @waitingAdviceSeeker.
  ///
  /// In ar, this message translates to:
  /// **'نبحث لك عن ناصح…'**
  String get waitingAdviceSeeker;

  /// No description provided for @waitingAdviceGiver.
  ///
  /// In ar, this message translates to:
  /// **'نبحث لك عن من يطلب نصيحة…'**
  String get waitingAdviceGiver;

  /// No description provided for @waitingBoredom.
  ///
  /// In ar, this message translates to:
  /// **'نبحث لك عن غريب…'**
  String get waitingBoredom;

  /// No description provided for @partnerListener.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{مستمعة} other{مستمع}}'**
  String partnerListener(String gender);

  /// No description provided for @partnerVenter.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{صاحبة المشكلة} other{صاحب المشكلة}}'**
  String partnerVenter(String gender);

  /// No description provided for @partnerOpinionGiver.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{صاحبة رأي} other{صاحب رأي}}'**
  String partnerOpinionGiver(String gender);

  /// No description provided for @partnerOpinionSeeker.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{تطلب رأيًا} other{يطلب رأيًا}}'**
  String partnerOpinionSeeker(String gender);

  /// No description provided for @partnerAdviceGiver.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{ناصحة} other{ناصح}}'**
  String partnerAdviceGiver(String gender);

  /// No description provided for @partnerAdviceSeeker.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{تطلب نصيحة} other{يطلب نصيحة}}'**
  String partnerAdviceSeeker(String gender);

  /// No description provided for @partnerStranger.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{غريبة} other{غريب}}'**
  String partnerStranger(String gender);

  /// The badge under a helper: how many people thanked them.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{{count, plural, =1{ساعدت شخصًا واحدًا} =2{ساعدت شخصين} few{ساعدت {count} أشخاص} many{ساعدت {count} شخصًا} other{ساعدت {count} شخص}}} other{{count, plural, =1{ساعد شخصًا واحدًا} =2{ساعد شخصين} few{ساعد {count} أشخاص} many{ساعد {count} شخصًا} other{ساعد {count} شخص}}}}'**
  String helpedPeople(int count, String gender);

  /// The live countdown while the partner is away.
  ///
  /// In ar, this message translates to:
  /// **'{seconds} ث'**
  String secondsLeft(int seconds);

  /// No description provided for @endYouEnded.
  ///
  /// In ar, this message translates to:
  /// **'أنهيت المحادثة.'**
  String get endYouEnded;

  /// No description provided for @endPartnerEnded.
  ///
  /// In ar, this message translates to:
  /// **'غادر الطرف الآخر المحادثة.'**
  String get endPartnerEnded;

  /// No description provided for @endPartnerDisconnected.
  ///
  /// In ar, this message translates to:
  /// **'انقطع اتصال الطرف الآخر ولم يعد.'**
  String get endPartnerDisconnected;

  /// No description provided for @endReconnectTimeout.
  ///
  /// In ar, this message translates to:
  /// **'انقطع اتصالك أكثر من 30 ثانية، فانتهت المحادثة.'**
  String get endReconnectTimeout;

  /// No description provided for @endConnectionLost.
  ///
  /// In ar, this message translates to:
  /// **'انقطع اتصالك بالخادم.'**
  String get endConnectionLost;

  /// No description provided for @thankListener.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{شكرًا للمستمعة} other{شكرًا للمستمع}}'**
  String thankListener(String gender);

  /// No description provided for @thankOpinionGiver.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{شكرًا لصاحبة الرأي} other{شكرًا لصاحب الرأي}}'**
  String thankOpinionGiver(String gender);

  /// No description provided for @thankAdviceGiver.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{شكرًا للناصحة} other{شكرًا للناصح}}'**
  String thankAdviceGiver(String gender);

  /// No description provided for @thankBoredom.
  ///
  /// In ar, this message translates to:
  /// **'شكرًا'**
  String get thankBoredom;

  /// No description provided for @reasonHarassment.
  ///
  /// In ar, this message translates to:
  /// **'إساءة أو تحرش'**
  String get reasonHarassment;

  /// No description provided for @reasonSexual.
  ///
  /// In ar, this message translates to:
  /// **'محتوى جنسي'**
  String get reasonSexual;

  /// No description provided for @reasonHate.
  ///
  /// In ar, this message translates to:
  /// **'كراهية أو تمييز'**
  String get reasonHate;

  /// No description provided for @reasonSpam.
  ///
  /// In ar, this message translates to:
  /// **'إزعاج أو إعلانات'**
  String get reasonSpam;

  /// No description provided for @reasonPersonalInfo.
  ///
  /// In ar, this message translates to:
  /// **'طلب أو نشر معلومات شخصية'**
  String get reasonPersonalInfo;

  /// No description provided for @reasonMinor.
  ///
  /// In ar, this message translates to:
  /// **'يبدو أنه دون 18 سنة'**
  String get reasonMinor;

  /// No description provided for @reasonOther.
  ///
  /// In ar, this message translates to:
  /// **'سبب آخر'**
  String get reasonOther;

  /// No description provided for @historyRoleVenter.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{كنت صاحبة المشكلة} other{كنت صاحب المشكلة}}'**
  String historyRoleVenter(String gender);

  /// No description provided for @historyRoleListener.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{كنت المستمعة} other{كنت المستمع}}'**
  String historyRoleListener(String gender);

  /// No description provided for @historyRoleOpinionSeeker.
  ///
  /// In ar, this message translates to:
  /// **'طلبت رأيًا'**
  String get historyRoleOpinionSeeker;

  /// No description provided for @historyRoleOpinionGiver.
  ///
  /// In ar, this message translates to:
  /// **'قدّمت رأيي'**
  String get historyRoleOpinionGiver;

  /// No description provided for @historyRoleAdviceSeeker.
  ///
  /// In ar, this message translates to:
  /// **'طلبت نصيحة'**
  String get historyRoleAdviceSeeker;

  /// No description provided for @historyRoleAdviceGiver.
  ///
  /// In ar, this message translates to:
  /// **'قدّمت نصيحة'**
  String get historyRoleAdviceGiver;

  /// No description provided for @historyRoleBoredom.
  ///
  /// In ar, this message translates to:
  /// **'دردشة'**
  String get historyRoleBoredom;

  /// No description provided for @today.
  ///
  /// In ar, this message translates to:
  /// **'اليوم'**
  String get today;

  /// No description provided for @yesterday.
  ///
  /// In ar, this message translates to:
  /// **'أمس'**
  String get yesterday;

  /// No description provided for @weekday1.
  ///
  /// In ar, this message translates to:
  /// **'الاثنين'**
  String get weekday1;

  /// No description provided for @weekday2.
  ///
  /// In ar, this message translates to:
  /// **'الثلاثاء'**
  String get weekday2;

  /// No description provided for @weekday3.
  ///
  /// In ar, this message translates to:
  /// **'الأربعاء'**
  String get weekday3;

  /// No description provided for @weekday4.
  ///
  /// In ar, this message translates to:
  /// **'الخميس'**
  String get weekday4;

  /// No description provided for @weekday5.
  ///
  /// In ar, this message translates to:
  /// **'الجمعة'**
  String get weekday5;

  /// No description provided for @weekday6.
  ///
  /// In ar, this message translates to:
  /// **'السبت'**
  String get weekday6;

  /// No description provided for @weekday7.
  ///
  /// In ar, this message translates to:
  /// **'الأحد'**
  String get weekday7;

  /// No description provided for @month1.
  ///
  /// In ar, this message translates to:
  /// **'يناير'**
  String get month1;

  /// No description provided for @month2.
  ///
  /// In ar, this message translates to:
  /// **'فبراير'**
  String get month2;

  /// No description provided for @month3.
  ///
  /// In ar, this message translates to:
  /// **'مارس'**
  String get month3;

  /// No description provided for @month4.
  ///
  /// In ar, this message translates to:
  /// **'أبريل'**
  String get month4;

  /// No description provided for @month5.
  ///
  /// In ar, this message translates to:
  /// **'مايو'**
  String get month5;

  /// No description provided for @month6.
  ///
  /// In ar, this message translates to:
  /// **'يونيو'**
  String get month6;

  /// No description provided for @month7.
  ///
  /// In ar, this message translates to:
  /// **'يوليو'**
  String get month7;

  /// No description provided for @month8.
  ///
  /// In ar, this message translates to:
  /// **'أغسطس'**
  String get month8;

  /// No description provided for @month9.
  ///
  /// In ar, this message translates to:
  /// **'سبتمبر'**
  String get month9;

  /// No description provided for @month10.
  ///
  /// In ar, this message translates to:
  /// **'أكتوبر'**
  String get month10;

  /// No description provided for @month11.
  ///
  /// In ar, this message translates to:
  /// **'نوفمبر'**
  String get month11;

  /// No description provided for @month12.
  ///
  /// In ar, this message translates to:
  /// **'ديسمبر'**
  String get month12;

  /// No description provided for @dayMonth.
  ///
  /// In ar, this message translates to:
  /// **'{day} {month}'**
  String dayMonth(String day, String month);

  /// No description provided for @dayMonthYear.
  ///
  /// In ar, this message translates to:
  /// **'{day} {month} {year}'**
  String dayMonthYear(String day, String month, String year);

  /// A message time: "10:30" and the AM/PM word.
  ///
  /// In ar, this message translates to:
  /// **'{time} {period}'**
  String clockTime(String time, String period);

  /// Before noon, after a 12-hour time.
  ///
  /// In ar, this message translates to:
  /// **'ص'**
  String get timeAm;

  /// After noon, after a 12-hour time.
  ///
  /// In ar, this message translates to:
  /// **'م'**
  String get timePm;

  /// The language switch: the name of the OTHER language, written in that language.
  ///
  /// In ar, this message translates to:
  /// **'English'**
  String get otherLanguage;

  /// Small link on Welcome and Home: opens the privacy policy web page in the browser.
  ///
  /// In ar, this message translates to:
  /// **'الخصوصية'**
  String get privacyPolicy;

  /// Small link on Welcome and Home: opens the terms of use web page in the browser.
  ///
  /// In ar, this message translates to:
  /// **'الشروط'**
  String get termsOfUse;

  /// No description provided for @errorNotAuthenticated.
  ///
  /// In ar, this message translates to:
  /// **'تعذّر التحقق من حسابك. نعيد الاتصال…'**
  String get errorNotAuthenticated;

  /// No description provided for @errorAuthTimeout.
  ///
  /// In ar, this message translates to:
  /// **'تأخّر الاتصال بالخادم. نعيد المحاولة…'**
  String get errorAuthTimeout;

  /// No description provided for @errorReplaced.
  ///
  /// In ar, this message translates to:
  /// **'فُتح حسابك من اتصال آخر، فأُغلق هذا الاتصال.'**
  String get errorReplaced;

  /// No description provided for @errorAlreadyAuthenticated.
  ///
  /// In ar, this message translates to:
  /// **'أنت متصل بالفعل.'**
  String get errorAlreadyAuthenticated;

  /// No description provided for @errorInvalidRequest.
  ///
  /// In ar, this message translates to:
  /// **'حدث خطأ في إرسال الطلب. حاول مرة أخرى.'**
  String get errorInvalidRequest;

  /// No description provided for @errorInvalidRole.
  ///
  /// In ar, this message translates to:
  /// **'هذا الدور لا يناسب نوع المحادثة.'**
  String get errorInvalidRole;

  /// No description provided for @errorGenderRequired.
  ///
  /// In ar, this message translates to:
  /// **'حدّد جنسك أولًا لتستخدم «نفس الجنس فقط».'**
  String get errorGenderRequired;

  /// No description provided for @errorAlreadyInQueue.
  ///
  /// In ar, this message translates to:
  /// **'أنت في قائمة الانتظار بالفعل.'**
  String get errorAlreadyInQueue;

  /// No description provided for @errorAlreadyInChat.
  ///
  /// In ar, this message translates to:
  /// **'أنت في محادثة بالفعل.'**
  String get errorAlreadyInChat;

  /// No description provided for @errorNotInChat.
  ///
  /// In ar, this message translates to:
  /// **'هذه المحادثة انتهت.'**
  String get errorNotInChat;

  /// No description provided for @errorPartnerAway.
  ///
  /// In ar, this message translates to:
  /// **'الطرف الآخر غير متصل الآن. لم تُرسل الرسالة.'**
  String get errorPartnerAway;

  /// No description provided for @errorTextEmpty.
  ///
  /// In ar, this message translates to:
  /// **'اكتب رسالة أولًا.'**
  String get errorTextEmpty;

  /// No description provided for @errorTextTooLong.
  ///
  /// In ar, this message translates to:
  /// **'الرسالة طويلة جدًا. الحد 1000 حرف.'**
  String get errorTextTooLong;

  /// No description provided for @errorLinksNotAllowed.
  ///
  /// In ar, this message translates to:
  /// **'الروابط غير مسموحة في المحادثة.'**
  String get errorLinksNotAllowed;

  /// No description provided for @errorRateLimited.
  ///
  /// In ar, this message translates to:
  /// **'أنت ترسل بسرعة. انتظر لحظة ثم حاول.'**
  String get errorRateLimited;

  /// No description provided for @errorMessageBlocked.
  ///
  /// In ar, this message translates to:
  /// **'لم تُرسل الرسالة لأنها تخالف قواعد المحادثة.'**
  String get errorMessageBlocked;

  /// No description provided for @errorPersonalInfoNotAllowed.
  ///
  /// In ar, this message translates to:
  /// **'لا يمكن مشاركة الأرقام أو الحسابات أو الإيميلات، حفاظًا على الخصوصية.'**
  String get errorPersonalInfoNotAllowed;

  /// No description provided for @errorThanksNotAllowed.
  ///
  /// In ar, this message translates to:
  /// **'الشكر متاح لمن طلب المساعدة فقط.'**
  String get errorThanksNotAllowed;

  /// No description provided for @errorAlreadyThanked.
  ///
  /// In ar, this message translates to:
  /// **'سبق أن شكرت الطرف الآخر على هذه المحادثة.'**
  String get errorAlreadyThanked;

  /// No description provided for @errorThanksExpired.
  ///
  /// In ar, this message translates to:
  /// **'انتهت مهلة الشكر لهذه المحادثة.'**
  String get errorThanksExpired;

  /// No description provided for @errorAlreadyReported.
  ///
  /// In ar, this message translates to:
  /// **'سبق أن أبلغت عن هذه المحادثة.'**
  String get errorAlreadyReported;

  /// No description provided for @errorReportExpired.
  ///
  /// In ar, this message translates to:
  /// **'انتهت مهلة الإبلاغ عن هذه المحادثة.'**
  String get errorReportExpired;

  /// No description provided for @errorBlockExpired.
  ///
  /// In ar, this message translates to:
  /// **'انتهت مهلة حظر هذا الشخص.'**
  String get errorBlockExpired;

  /// No description provided for @errorAccountSuspended.
  ///
  /// In ar, this message translates to:
  /// **'حسابك متوقف مؤقتًا.'**
  String get errorAccountSuspended;

  /// No description provided for @errorReportLimit.
  ///
  /// In ar, this message translates to:
  /// **'وصلت إلى حد البلاغات لهذا اليوم. حاول غدًا.'**
  String get errorReportLimit;

  /// No description provided for @errorOffline.
  ///
  /// In ar, this message translates to:
  /// **'لا يوجد اتصال بالخادم. لم تُرسل الرسالة.'**
  String get errorOffline;

  /// No description provided for @errorOfflineAction.
  ///
  /// In ar, this message translates to:
  /// **'لا يوجد اتصال بالخادم. حاول بعد قليل.'**
  String get errorOfflineAction;

  /// No description provided for @helpChip.
  ///
  /// In ar, this message translates to:
  /// **'مساعدة'**
  String get helpChip;

  /// No description provided for @typingIndicator.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, male{يكتب…} female{تكتب…} other{جارٍ الكتابة…}}'**
  String typingIndicator(String gender);

  /// No description provided for @chatIntroText.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{أنت الآن مع غريبة. لا تشارك اسمك أو رقمك أو مكانك.} other{أنت الآن مع غريب. لا تشارك اسمك أو رقمك أو مكانك.}}'**
  String chatIntroText(String gender);

  /// No description provided for @thanksCaptionText.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{يُضاف شكرك إلى وسامها، دون أن يعرف أحد من أنت.} other{يُضاف شكرك إلى وسامه، دون أن يعرف أحد من أنت.}}'**
  String thanksCaptionText(String gender);

  /// No description provided for @thanksSentCaptionText.
  ///
  /// In ar, this message translates to:
  /// **'{gender, select, female{أُضيف شكرك إلى وسامها. لفتة جميلة منك.} other{أُضيف شكرك إلى وسامه. لفتة جميلة منك.}}'**
  String thanksSentCaptionText(String gender);
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['ar', 'en'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'ar':
      return AppLocalizationsAr();
    case 'en':
      return AppLocalizationsEn();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
