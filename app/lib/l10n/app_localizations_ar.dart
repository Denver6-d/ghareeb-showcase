// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Arabic (`ar`).
class AppLocalizationsAr extends AppLocalizations {
  AppLocalizationsAr([String locale = 'ar']) : super(locale);

  @override
  String get appName => 'غريب';

  @override
  String get tagline => 'احكِ مع شخص لا يعرفك، ولا تعرفه.';

  @override
  String get featureNoNames => 'بلا أسماء، بلا صور، بلا أصدقاء';

  @override
  String get featureOnDevice => 'محادثاتك تُحفظ على هاتفك فقط';

  @override
  String get featureAdults => 'للبالغين فقط (18 سنة فأكثر)';

  @override
  String get rulesTitle => 'قواعد المحادثة';

  @override
  String get rulesBody =>
      'احترم الطرف الآخر مهما اختلفت معه.\nلا تشارك اسمك أو رقمك أو مكانك.\nالإساءة تؤدي إلى الحظر مباشرة.';

  @override
  String consent(String terms, String privacy) {
    return 'عمري 18 سنة أو أكثر، وأوافق على قواعد المحادثة و$terms و$privacy';
  }

  @override
  String get termsOfUseName => 'شروط الاستخدام';

  @override
  String get privacyPolicyName => 'سياسة الخصوصية';

  @override
  String get start => 'ابدأ';

  @override
  String get back => 'رجوع';

  @override
  String get genderTitle => 'كيف تحب أن تظهر؟';

  @override
  String get genderSubtitle =>
      'يرى الطرف الآخر علامة صغيرة فقط بجانب المحادثة.';

  @override
  String get genderMale => 'ذكر';

  @override
  String get genderFemale => 'أنثى';

  @override
  String get genderUnspecified => 'أفضّل ألّا أحدد';

  @override
  String get genderWhy =>
      'نسأل عن هذا لسبب واحد: ميزة «نفس الجنس فقط». لن نطلب منك أي معلومة أخرى عن نفسك.';

  @override
  String get continueLabel => 'متابعة';

  @override
  String get skip => 'تخطَّ الآن';

  @override
  String get readyTitle => 'كل شيء جاهز';

  @override
  String get readySubtitle =>
      'لا أحد هنا يعرف من أنت. تذكّر هذه القواعد قبل أول محادثة.';

  @override
  String get readyRuleRespect => 'احترم الطرف الآخر مهما اختلفت معه';

  @override
  String get readyEnter => 'ادخل إلى غريب';

  @override
  String get homeTitle => 'مع من تحب أن تتكلم؟';

  @override
  String get homeSubtitle => 'اختر نوع المحادثة، ونجد لك غريبًا مناسبًا.';

  @override
  String get connecting => 'جارٍ الاتصال…';

  @override
  String get chooseRole => 'اختر دورك في هذه المحادثة';

  @override
  String get sameGenderOnly => 'نفس الجنس فقط';

  @override
  String get sameGenderHintDisabled => 'يحتاج أن تكون قد حددت جنسك';

  @override
  String get sameGenderHintEnabled => 'نطابقك مع شخص من نفس جنسك';

  @override
  String get cancel => 'إلغاء';

  @override
  String get waitingSubtitle =>
      'ابقَ في هذه الشاشة، وستبدأ المحادثة فور العثور على شخص.';

  @override
  String get waitingOffline => 'جارٍ الاتصال بالخادم… سنبدأ البحث فور الاتصال.';

  @override
  String get beforeYouStart => 'قبل أن تبدأ';

  @override
  String get tipNoPersonalInfo => 'لا تشارك اسمك أو رقمك أو مكانك';

  @override
  String get tipCanEnd => 'يمكنك إنهاء المحادثة في أي لحظة';

  @override
  String get cancelSearch => 'إلغاء البحث';

  @override
  String get end => 'إنهاء';

  @override
  String get messageHint => 'اكتب رسالتك…';

  @override
  String get messageLabel => 'رسالتك';

  @override
  String get send => 'إرسال';

  @override
  String get endDialogTitle => 'إنهاء المحادثة؟';

  @override
  String get endDialogBody => 'لن تستطيع العودة إلى هذه المحادثة بعد إنهائها.';

  @override
  String get myConnectionLost => 'انقطع اتصالك، نحاول إعادة الاتصال…';

  @override
  String get partnerAway => 'انقطع اتصال الطرف الآخر، ننتظره…';

  @override
  String get partnerBack => 'عاد الطرف الآخر';

  @override
  String get chatEndedTitle => 'انتهت المحادثة';

  @override
  String get newChat => 'محادثة جديدة';

  @override
  String get thanksQuestion => 'هل ساعدتك هذه المحادثة؟';

  @override
  String get thanksSent => 'وصل شكرك';

  @override
  String get youWereThanked => 'وصلك شكر من الطرف الآخر. شكرًا لأنك كنت هنا.';

  @override
  String get moreOptions => 'إبلاغ أو حظر';

  @override
  String get reportThisChat => 'الإبلاغ عن هذه المحادثة';

  @override
  String get blockThisPerson => 'حظر هذا الشخص';

  @override
  String get reportTitle => 'الإبلاغ عن المحادثة';

  @override
  String get reportOptionSubtitle => 'يُرسل للمراجعة وتنتهي المحادثة';

  @override
  String get blockOptionSubtitle => 'لن تلتقيا مرة أخرى';

  @override
  String get reportSubtitle => 'ما سبب البلاغ؟';

  @override
  String get reportNotice =>
      'سيُرسل نص هذه المحادثة للمراجعة، وستنتهي المحادثة، ولن تُطابَق مع هذا الشخص مرة أخرى.';

  @override
  String get reportSend => 'إرسال البلاغ';

  @override
  String get reportReceivedTitle => 'وصلنا بلاغك';

  @override
  String get reportReceivedBody =>
      'شكرًا لك. سنراجع البلاغ، ولن تلتقي بهذا الشخص مرة أخرى.';

  @override
  String get blockDialogTitle => 'حظر هذا الشخص؟';

  @override
  String get blockDialogBodyInChat =>
      'لن تلتقيا مرة أخرى. ستنتهي المحادثة، ولن يعرف الطرف الآخر أنك حظرته.';

  @override
  String get blockDialogBodyAfterChat =>
      'لن تلتقيا مرة أخرى. لن يعرف الطرف الآخر أنك حظرته.';

  @override
  String get blockConfirm => 'حظر';

  @override
  String get blockedTitle => 'تم الحظر';

  @override
  String get blockedBody => 'لن تلتقيا مرة أخرى.';

  @override
  String get suspendedTitle => 'حسابك متوقف مؤقتًا';

  @override
  String get suspendedBody =>
      'وصلتنا بلاغات تخص هذا الحساب، فأوقفناه مؤقتًا إلى أن نراجعها.';

  @override
  String get suspendedNote =>
      'لا يمكن بدء محادثات جديدة خلال المراجعة. إذا تبيّن أن الإيقاف غير صحيح فسيعود حسابك كما كان.';

  @override
  String get helpTitle => 'يبدو أنك تمر بوقت صعب';

  @override
  String get helpBody =>
      'لست وحدك، ومن حقك أن تجد دعمًا حقيقيًا. التحدث الآن مع شخص مختص قد يساعدك أكثر من أي غريب.';

  @override
  String get helpCall => 'اتصل بجهة مساعدة الآن';

  @override
  String get helpNoNumber =>
      'إذا كنت في خطر الآن، اتصل بخدمات الطوارئ في بلدك أو تواصل مع شخص تثق به.';

  @override
  String get helpBack => 'العودة إلى المحادثة';

  @override
  String get helpPrivate => 'هذه الرسالة تظهر لك وحدك، ولا يراها الطرف الآخر.';

  @override
  String get navHome => 'الرئيسية';

  @override
  String get navChats => 'المحادثات';

  @override
  String get navAccount => 'الحساب';

  @override
  String get accountTitle => 'حسابك';

  @override
  String get accountIdLabel => 'معرّف حسابك';

  @override
  String get accountIdHint =>
      'حسابك بلا اسم. إذا راسلتنا بشأنه، فاذكر هذا المعرّف لنعرف أي حساب تقصد.';

  @override
  String get accountIdUnavailable => 'يظهر بعد اتصال التطبيق بالخادم.';

  @override
  String get copy => 'نسخ';

  @override
  String get accountIdCopied => 'تم نسخ معرّف الحساب';

  @override
  String get contactUs => 'راسلنا';

  @override
  String get deleteAccount => 'حذف حسابي';

  @override
  String get deleteAccountHint =>
      'يحذف حسابك من خادمنا، وكل ما حفظه التطبيق على هذا الهاتف.';

  @override
  String get deleteAccountTitle => 'حذف حسابك؟';

  @override
  String get deleteAccountBody =>
      'سيُحذف حسابك من خادمنا نهائيًا، ولا يمكن استرجاعه.\n\nوستُحذف من هذا الهاتف أيضًا محادثاتك المحفوظة وإعداداتك.\n\nإذا كان أحد قد بلّغ عن هذا الحساب، فسيبقى بلاغه محفوظًا حتى يمضي عليه 90 يومًا.';

  @override
  String get deleteAccountConfirm => 'حذف الحساب';

  @override
  String get deletingAccount => 'جارٍ الحذف…';

  @override
  String get accountDeleted => 'حُذف حسابك.';

  @override
  String get errorDeleteAccount =>
      'تعذّر حذف حسابك. تحقق من اتصالك ثم حاول مرة أخرى.';

  @override
  String get historyTitle => 'محادثاتك';

  @override
  String get deleteAll => 'حذف الكل';

  @override
  String get historyPrivacy => 'محفوظة على هذا الهاتف فقط، ولا نملك نسخة منها.';

  @override
  String get saveHistoryToggle => 'حفظ المحادثات على هذا الهاتف';

  @override
  String get saveHistoryOn => 'تُحفظ المحادثات الجديدة مشفّرة على هذا الهاتف.';

  @override
  String get saveHistoryOff => 'لن تُحفظ المحادثات الجديدة.';

  @override
  String get historyEmpty => 'لا توجد محادثات بعد. محادثاتك القادمة ستظهر هنا.';

  @override
  String get historyEmptyOff =>
      'حفظ المحادثات متوقف، فلن تظهر هنا محادثات جديدة.';

  @override
  String get historyNoMessages => 'لا توجد رسائل';

  @override
  String get historyDelete => 'حذف';

  @override
  String get historyDeleteChat => 'حذف المحادثة';

  @override
  String get deleteChatTitle => 'حذف هذه المحادثة؟';

  @override
  String get deleteChatBody => 'ستُحذف من هذا الهاتف، ولا يمكن استرجاعها.';

  @override
  String get deleteAllTitle => 'حذف كل المحادثات؟';

  @override
  String get deleteAllBody =>
      'ستُحذف كل المحادثات المحفوظة من هذا الهاتف، ولا يمكن استرجاعها.';

  @override
  String get stopSavingTitle => 'إيقاف حفظ المحادثات؟';

  @override
  String get stopSavingBody =>
      'لن تُحفظ المحادثات الجديدة. هل تريد أيضًا حذف المحادثات المحفوظة؟';

  @override
  String get stopSavingAndDelete => 'إيقاف وحذف الكل';

  @override
  String get stopSavingOnly => 'إيقاف فقط';

  @override
  String get savedOnDevice => 'حُفظت المحادثة على هاتفك فقط';

  @override
  String get unknownError => 'حدث خطأ غير متوقع. حاول مرة أخرى.';

  @override
  String onlineNow(int count) {
    return 'المتصلون الآن: $count';
  }

  @override
  String get kindVenting => 'فضفضة';

  @override
  String get kindOpinion => 'رأي';

  @override
  String get kindBoredom => 'ملل';

  @override
  String get kindAdvice => 'نصيحة';

  @override
  String get kindVentingDescription => 'احكِ ما في قلبك لمستمع';

  @override
  String get kindOpinionDescription => 'اعرض فكرتك واسمع رأيًا صريحًا';

  @override
  String get kindBoredomDescription => 'دردشة عفوية مع أي شخص';

  @override
  String get kindAdviceDescription => 'اطلب نصيحة في موضوع يشغلك';

  @override
  String get roleVentingVenter => 'أريد أن أفضفض';

  @override
  String get roleVentingListener => 'سأكون المستمع';

  @override
  String get roleOpinionSeeker => 'أريد رأيًا';

  @override
  String get roleOpinionGiver => 'سأعطي رأيي';

  @override
  String get roleAdviceSeeker => 'أريد نصيحة';

  @override
  String get roleAdviceGiver => 'سأقدّم نصيحة';

  @override
  String get roleVentingVenterDescription => 'أحكي، وشخص آخر يسمعني';

  @override
  String get roleVentingListenerDescription => 'أسمع وأساند دون أن أحكم';

  @override
  String get roleOpinionSeekerDescription => 'أعرض فكرتي وأسمع رأيًا صريحًا';

  @override
  String get roleOpinionGiverDescription => 'أسمع الفكرة وأقول رأيي بصراحة';

  @override
  String get roleAdviceSeekerDescription => 'أحكي موضوعي وأسمع نصيحة';

  @override
  String get roleAdviceGiverDescription => 'أسمع الموضوع وأنصح بما أعرف';

  @override
  String get searchVentingVenter => 'ابحث عن مستمع';

  @override
  String get searchVentingListener => 'ابحث عن من يفضفض';

  @override
  String get searchOpinionSeeker => 'ابحث عن صاحب رأي';

  @override
  String get searchOpinionGiver => 'ابحث عن من يطلب رأيًا';

  @override
  String get searchAdviceSeeker => 'ابحث عن ناصح';

  @override
  String get searchAdviceGiver => 'ابحث عن من يطلب نصيحة';

  @override
  String get waitingVentingVenter => 'نبحث لك عن مستمع…';

  @override
  String get waitingVentingListener => 'نبحث لك عن من يفضفض…';

  @override
  String get waitingOpinionSeeker => 'نبحث لك عن صاحب رأي…';

  @override
  String get waitingOpinionGiver => 'نبحث لك عن من يطلب رأيًا…';

  @override
  String get waitingAdviceSeeker => 'نبحث لك عن ناصح…';

  @override
  String get waitingAdviceGiver => 'نبحث لك عن من يطلب نصيحة…';

  @override
  String get waitingBoredom => 'نبحث لك عن غريب…';

  @override
  String partnerListener(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'مستمعة',
      'other': 'مستمع',
    });
    return '$_temp0';
  }

  @override
  String partnerVenter(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'صاحبة المشكلة',
      'other': 'صاحب المشكلة',
    });
    return '$_temp0';
  }

  @override
  String partnerOpinionGiver(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'صاحبة رأي',
      'other': 'صاحب رأي',
    });
    return '$_temp0';
  }

  @override
  String partnerOpinionSeeker(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'تطلب رأيًا',
      'other': 'يطلب رأيًا',
    });
    return '$_temp0';
  }

  @override
  String partnerAdviceGiver(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'ناصحة',
      'other': 'ناصح',
    });
    return '$_temp0';
  }

  @override
  String partnerAdviceSeeker(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'تطلب نصيحة',
      'other': 'يطلب نصيحة',
    });
    return '$_temp0';
  }

  @override
  String partnerStranger(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'غريبة',
      'other': 'غريب',
    });
    return '$_temp0';
  }

  @override
  String helpedPeople(int count, String gender) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'ساعدت $count شخص',
      many: 'ساعدت $count شخصًا',
      few: 'ساعدت $count أشخاص',
      two: 'ساعدت شخصين',
      one: 'ساعدت شخصًا واحدًا',
    );
    String _temp1 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'ساعد $count شخص',
      many: 'ساعد $count شخصًا',
      few: 'ساعد $count أشخاص',
      two: 'ساعد شخصين',
      one: 'ساعد شخصًا واحدًا',
    );
    String _temp2 = intl.Intl.selectLogic(gender, {
      'female': '$_temp0',
      'other': '$_temp1',
    });
    return '$_temp2';
  }

  @override
  String secondsLeft(int seconds) {
    return '$seconds ث';
  }

  @override
  String get endYouEnded => 'أنهيت المحادثة.';

  @override
  String get endPartnerEnded => 'غادر الطرف الآخر المحادثة.';

  @override
  String get endPartnerDisconnected => 'انقطع اتصال الطرف الآخر ولم يعد.';

  @override
  String get endReconnectTimeout =>
      'انقطع اتصالك أكثر من 30 ثانية، فانتهت المحادثة.';

  @override
  String get endConnectionLost => 'انقطع اتصالك بالخادم.';

  @override
  String thankListener(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'شكرًا للمستمعة',
      'other': 'شكرًا للمستمع',
    });
    return '$_temp0';
  }

  @override
  String thankOpinionGiver(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'شكرًا لصاحبة الرأي',
      'other': 'شكرًا لصاحب الرأي',
    });
    return '$_temp0';
  }

  @override
  String thankAdviceGiver(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'شكرًا للناصحة',
      'other': 'شكرًا للناصح',
    });
    return '$_temp0';
  }

  @override
  String get thankBoredom => 'شكرًا';

  @override
  String get reasonHarassment => 'إساءة أو تحرش';

  @override
  String get reasonSexual => 'محتوى جنسي';

  @override
  String get reasonHate => 'كراهية أو تمييز';

  @override
  String get reasonSpam => 'إزعاج أو إعلانات';

  @override
  String get reasonPersonalInfo => 'طلب أو نشر معلومات شخصية';

  @override
  String get reasonMinor => 'يبدو أنه دون 18 سنة';

  @override
  String get reasonOther => 'سبب آخر';

  @override
  String historyRoleVenter(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'كنت صاحبة المشكلة',
      'other': 'كنت صاحب المشكلة',
    });
    return '$_temp0';
  }

  @override
  String historyRoleListener(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'كنت المستمعة',
      'other': 'كنت المستمع',
    });
    return '$_temp0';
  }

  @override
  String get historyRoleOpinionSeeker => 'طلبت رأيًا';

  @override
  String get historyRoleOpinionGiver => 'قدّمت رأيي';

  @override
  String get historyRoleAdviceSeeker => 'طلبت نصيحة';

  @override
  String get historyRoleAdviceGiver => 'قدّمت نصيحة';

  @override
  String get historyRoleBoredom => 'دردشة';

  @override
  String get today => 'اليوم';

  @override
  String get yesterday => 'أمس';

  @override
  String get weekday1 => 'الاثنين';

  @override
  String get weekday2 => 'الثلاثاء';

  @override
  String get weekday3 => 'الأربعاء';

  @override
  String get weekday4 => 'الخميس';

  @override
  String get weekday5 => 'الجمعة';

  @override
  String get weekday6 => 'السبت';

  @override
  String get weekday7 => 'الأحد';

  @override
  String get month1 => 'يناير';

  @override
  String get month2 => 'فبراير';

  @override
  String get month3 => 'مارس';

  @override
  String get month4 => 'أبريل';

  @override
  String get month5 => 'مايو';

  @override
  String get month6 => 'يونيو';

  @override
  String get month7 => 'يوليو';

  @override
  String get month8 => 'أغسطس';

  @override
  String get month9 => 'سبتمبر';

  @override
  String get month10 => 'أكتوبر';

  @override
  String get month11 => 'نوفمبر';

  @override
  String get month12 => 'ديسمبر';

  @override
  String dayMonth(String day, String month) {
    return '$day $month';
  }

  @override
  String dayMonthYear(String day, String month, String year) {
    return '$day $month $year';
  }

  @override
  String clockTime(String time, String period) {
    return '$time $period';
  }

  @override
  String get timeAm => 'ص';

  @override
  String get timePm => 'م';

  @override
  String get otherLanguage => 'English';

  @override
  String get privacyPolicy => 'الخصوصية';

  @override
  String get termsOfUse => 'الشروط';

  @override
  String get errorNotAuthenticated => 'تعذّر التحقق من حسابك. نعيد الاتصال…';

  @override
  String get errorAuthTimeout => 'تأخّر الاتصال بالخادم. نعيد المحاولة…';

  @override
  String get errorReplaced => 'فُتح حسابك من اتصال آخر، فأُغلق هذا الاتصال.';

  @override
  String get errorAlreadyAuthenticated => 'أنت متصل بالفعل.';

  @override
  String get errorInvalidRequest => 'حدث خطأ في إرسال الطلب. حاول مرة أخرى.';

  @override
  String get errorInvalidRole => 'هذا الدور لا يناسب نوع المحادثة.';

  @override
  String get errorGenderRequired => 'حدّد جنسك أولًا لتستخدم «نفس الجنس فقط».';

  @override
  String get errorAlreadyInQueue => 'أنت في قائمة الانتظار بالفعل.';

  @override
  String get errorAlreadyInChat => 'أنت في محادثة بالفعل.';

  @override
  String get errorNotInChat => 'هذه المحادثة انتهت.';

  @override
  String get errorPartnerAway => 'الطرف الآخر غير متصل الآن. لم تُرسل الرسالة.';

  @override
  String get errorTextEmpty => 'اكتب رسالة أولًا.';

  @override
  String get errorTextTooLong => 'الرسالة طويلة جدًا. الحد 1000 حرف.';

  @override
  String get errorLinksNotAllowed => 'الروابط غير مسموحة في المحادثة.';

  @override
  String get errorRateLimited => 'أنت ترسل بسرعة. انتظر لحظة ثم حاول.';

  @override
  String get errorMessageBlocked =>
      'لم تُرسل الرسالة لأنها تخالف قواعد المحادثة.';

  @override
  String get errorPersonalInfoNotAllowed =>
      'لا يمكن مشاركة الأرقام أو الحسابات أو الإيميلات، حفاظًا على الخصوصية.';

  @override
  String get errorThanksNotAllowed => 'الشكر متاح لمن طلب المساعدة فقط.';

  @override
  String get errorAlreadyThanked => 'سبق أن شكرت الطرف الآخر على هذه المحادثة.';

  @override
  String get errorThanksExpired => 'انتهت مهلة الشكر لهذه المحادثة.';

  @override
  String get errorAlreadyReported => 'سبق أن أبلغت عن هذه المحادثة.';

  @override
  String get errorReportExpired => 'انتهت مهلة الإبلاغ عن هذه المحادثة.';

  @override
  String get errorBlockExpired => 'انتهت مهلة حظر هذا الشخص.';

  @override
  String get errorAccountSuspended => 'حسابك متوقف مؤقتًا.';

  @override
  String get errorReportLimit => 'وصلت إلى حد البلاغات لهذا اليوم. حاول غدًا.';

  @override
  String get errorOffline => 'لا يوجد اتصال بالخادم. لم تُرسل الرسالة.';

  @override
  String get errorOfflineAction => 'لا يوجد اتصال بالخادم. حاول بعد قليل.';

  @override
  String get helpChip => 'مساعدة';

  @override
  String typingIndicator(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'male': 'يكتب…',
      'female': 'تكتب…',
      'other': 'جارٍ الكتابة…',
    });
    return '$_temp0';
  }

  @override
  String chatIntroText(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'أنت الآن مع غريبة. لا تشارك اسمك أو رقمك أو مكانك.',
      'other': 'أنت الآن مع غريب. لا تشارك اسمك أو رقمك أو مكانك.',
    });
    return '$_temp0';
  }

  @override
  String thanksCaptionText(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'يُضاف شكرك إلى وسامها، دون أن يعرف أحد من أنت.',
      'other': 'يُضاف شكرك إلى وسامه، دون أن يعرف أحد من أنت.',
    });
    return '$_temp0';
  }

  @override
  String thanksSentCaptionText(String gender) {
    String _temp0 = intl.Intl.selectLogic(gender, {
      'female': 'أُضيف شكرك إلى وسامها. لفتة جميلة منك.',
      'other': 'أُضيف شكرك إلى وسامه. لفتة جميلة منك.',
    });
    return '$_temp0';
  }
}
