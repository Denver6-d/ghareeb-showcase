import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../l10n/l10n.dart' show AppLanguage;
import '../models/conversation.dart';
import 'providers.dart';

/// What the user chose during onboarding, and their preferences. Stored on the device only.
class Settings {
  const Settings({
    required this.consented,
    required this.gender,
    required this.onboarded,
    this.saveHistory = true,
    this.language = AppLanguage.ar,
  });

  /// The user confirmed they are 18+ and accepted the chat rules.
  final bool consented;

  /// null until the gender screen has been answered (or skipped).
  final Gender? gender;

  /// The user has passed the "ready" screen. From then on the app opens on Home.
  final bool onboarded;

  /// Chats are saved in the encrypted history on this phone. ON by default.
  final bool saveHistory;

  /// The app language. Until the user picks one, the phone's language if it is Arabic or
  /// English, otherwise Arabic.
  final AppLanguage language;

  bool get genderChosen => gender != null;

  /// The badge sent to the server.
  Gender get effectiveGender => gender ?? Gender.unspecified;

  Settings copyWith({
    bool? consented,
    Gender? gender,
    bool clearGender = false,
    bool? onboarded,
    bool? saveHistory,
    AppLanguage? language,
  }) => Settings(
    consented: consented ?? this.consented,
    gender: clearGender ? null : gender ?? this.gender,
    onboarded: onboarded ?? this.onboarded,
    saveHistory: saveHistory ?? this.saveHistory,
    language: language ?? this.language,
  );
}

class SettingsController extends Notifier<Settings> {
  static const consentKey = 'consent_18';
  static const genderKey = 'gender';
  static const onboardedKey = 'onboarding_done';
  static const saveHistoryKey = 'save_history';
  static const languageKey = 'language';

  @override
  Settings build() {
    final prefs = ref.watch(sharedPreferencesProvider);
    return Settings(
      consented: prefs.getBool(consentKey) ?? false,
      gender: Gender.fromWire(prefs.getString(genderKey)),
      onboarded: prefs.getBool(onboardedKey) ?? false,
      saveHistory: prefs.getBool(saveHistoryKey) ?? true,
      language:
          AppLanguage.fromCode(prefs.getString(languageKey)) ??
          (ref.watch(deviceLocaleProvider).languageCode == 'en' ? AppLanguage.en : AppLanguage.ar),
    );
  }

  Future<void> acceptConsent() async {
    state = state.copyWith(consented: true);
    await ref.read(sharedPreferencesProvider).setBool(consentKey, true);
  }

  /// Used by the back button on the gender screen: returns to the welcome screen.
  Future<void> revokeConsent() async {
    state = state.copyWith(consented: false);
    await ref.read(sharedPreferencesProvider).remove(consentKey);
  }

  Future<void> setGender(Gender gender) async {
    state = state.copyWith(gender: gender);
    await ref.read(sharedPreferencesProvider).setString(genderKey, gender.wire);
  }

  /// Used by Back on the "ready" screen: returns to the gender screen.
  Future<void> clearGender() async {
    state = state.copyWith(clearGender: true);
    await ref.read(sharedPreferencesProvider).remove(genderKey);
  }

  /// The user left the "ready" screen. Onboarding is never shown again.
  Future<void> completeOnboarding() async {
    state = state.copyWith(onboarded: true);
    await ref.read(sharedPreferencesProvider).setBool(onboardedKey, true);
  }

  /// Turns saving chats on this phone on or off. Turning it off does not delete anything.
  Future<void> setSaveHistory(bool value) async {
    state = state.copyWith(saveHistory: value);
    await ref.read(sharedPreferencesProvider).setBool(saveHistoryKey, value);
  }

  /// After the account was deleted: forgets everything saved here (consent, gender, language,
  /// the history switch), so the app is as it was when first installed and opens on Welcome.
  Future<void> wipe() async {
    await ref.read(sharedPreferencesProvider).clear();
    ref.invalidateSelf();
  }

  /// The language switch. Applies at once, and is remembered on this phone.
  Future<void> setLanguage(AppLanguage language) async {
    state = state.copyWith(language: language);
    await ref.read(sharedPreferencesProvider).setString(languageKey, language.code);
  }
}

final settingsProvider = NotifierProvider<SettingsController, Settings>(SettingsController.new);
