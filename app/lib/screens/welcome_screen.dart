import 'package:flutter/gestures.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../legal_pages.dart';
import '../state/providers.dart';
import '../state/settings.dart';
import '../theme/app_theme.dart';
import '../widgets/app_icon.dart';
import '../widgets/controls.dart';
import '../widgets/language_button.dart';
import '../widgets/legal_links.dart';

/// 01 Welcome: the rules and the 18+ consent. Shown once.
class WelcomeScreen extends ConsumerStatefulWidget {
  const WelcomeScreen({super.key});

  @override
  ConsumerState<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends ConsumerState<WelcomeScreen> {
  bool _agreed = false;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      body: SafeArea(
        child: ScreenColumn(
          // The language switch sits in the top padding, so the rest of the screen is unchanged.
          padding: const EdgeInsets.fromLTRB(24, 16, 24, 32),
          children: [
            const Align(alignment: AlignmentDirectional.centerEnd, child: LanguageButton()),
            const SizedBox(height: 4),
            const Center(
              child: IconTile(
                AppIconData.chats,
                size: 72,
                radius: 22,
                background: AppColors.accentTint,
                border: AppColors.accentBorder,
                color: AppColors.accent,
                iconSize: 38,
                strokeWidth: 1.6,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              l10n.appName,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 40, height: 1.2, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 14),
            Text(
              l10n.tagline,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 17, height: 1.6, color: AppColors.muted),
            ),
            const SizedBox(height: 36),
            _Feature(AppIconData.noPerson, l10n.featureNoNames),
            const SizedBox(height: 12),
            _Feature(AppIconData.phoneLock, l10n.featureOnDevice),
            const SizedBox(height: 12),
            _Feature(AppIconData.shieldCheck, l10n.featureAdults),
            const SizedBox(height: 24),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(l10n.rulesTitle, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                  SizedBox(height: 8),
                  Text(
                    l10n.rulesBody,
                    style: TextStyle(fontSize: 14, height: 1.7, color: AppColors.muted),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 4),
            // The privacy policy and the terms, as buttons: easy to tap, and read out by a
            // screen reader. The consent below names the same two pages, as links.
            const LegalLinks(),
            const Spacer(),
            const SizedBox(height: 24),
            _ConsentRow(
              value: _agreed,
              onChanged: (value) => setState(() => _agreed = value),
            ),
            const SizedBox(height: 16),
            PrimaryButton(
              label: l10n.start,
              onPressed: _agreed ? () => ref.read(settingsProvider.notifier).acceptConsent() : null,
            ),
          ],
        ),
      ),
    );
  }
}

class _Feature extends StatelessWidget {
  const _Feature(this.icon, this.text);

  final AppIconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        IconTile(
          icon,
          size: 40,
          radius: 12,
          background: AppColors.surface,
          color: AppColors.accent,
          iconSize: 20,
        ),
        const SizedBox(width: 14),
        Expanded(child: Text(text, style: const TextStyle(fontSize: 15, height: 1.5))),
      ],
    );
  }
}

/// The consent: "I'm 18 or older, and I agree to the chat rules, the Terms of Use and the
/// Privacy Policy". Tapping the row ticks the box. The two names are links: tapping one opens
/// that page in the browser, in the app's language, and does not tick the box.
class _ConsentRow extends ConsumerStatefulWidget {
  const _ConsentRow({required this.value, required this.onChanged});

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  ConsumerState<_ConsentRow> createState() => _ConsentRowState();
}

class _ConsentRowState extends ConsumerState<_ConsentRow> {
  // Private-use characters: they stand where the two names go, in either language's word order.
  static const _termsMark = '\u{E000}';
  static const _privacyMark = '\u{E001}';

  late final TapGestureRecognizer _openTerms = TapGestureRecognizer()..onTap = () => _open(LegalPage.terms);
  late final TapGestureRecognizer _openPrivacy = TapGestureRecognizer()..onTap = () => _open(LegalPage.privacy);

  void _open(LegalPage page) {
    ref.read(linkOpenerProvider)(legalPageUri(page, ref.read(settingsProvider).language));
  }

  @override
  void dispose() {
    _openTerms.dispose();
    _openPrivacy.dispose();
    super.dispose();
  }

  /// The sentence as text and links.
  List<InlineSpan> _spans(AppLocalizations l10n) {
    const link = TextStyle(
      color: AppColors.accent,
      decoration: TextDecoration.underline,
      decorationColor: AppColors.accent,
    );
    final spans = <InlineSpan>[];
    l10n.consent(_termsMark, _privacyMark).splitMapJoin(
      RegExp('[$_termsMark$_privacyMark]'),
      onMatch: (match) {
        final terms = match[0] == _termsMark;
        spans.add(
          TextSpan(
            text: terms ? l10n.termsOfUseName : l10n.privacyPolicyName,
            style: link,
            recognizer: terms ? _openTerms : _openPrivacy,
          ),
        );
        return '';
      },
      onNonMatch: (text) {
        if (text.isNotEmpty) spans.add(TextSpan(text: text));
        return '';
      },
    );
    return spans;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final value = widget.value;
    final onChanged = widget.onChanged;
    return Semantics(
      checked: value,
      label: l10n.consent(l10n.termsOfUseName, l10n.privacyPolicyName),
      excludeSemantics: true,
      child: InkWell(
        key: const Key('consent'),
        borderRadius: BorderRadius.circular(12),
        onTap: () => onChanged(!value),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                key: const Key('consent-box'),
                width: 22,
                height: 22,
                margin: const EdgeInsets.only(top: 2),
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: value ? AppColors.accent : Colors.transparent,
                  borderRadius: BorderRadius.circular(5),
                  border: Border.all(color: value ? AppColors.accent : AppColors.dim, width: 2),
                ),
                child: value
                    ? const AppIcon(
                        AppIconData.check,
                        size: 16,
                        color: AppColors.onAccent,
                        strokeWidth: 3,
                      )
                    : null,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text.rich(
                  TextSpan(children: _spans(l10n)),
                  key: const Key('consent-text'),
                  style: const TextStyle(fontSize: 15, height: 1.6),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
