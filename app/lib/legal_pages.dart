import 'l10n/l10n.dart' show AppLanguage;

// The privacy policy and the terms of use are web pages (docs/ in the repository, published
// with GitHub Pages). The app only links to them. These addresses are permanent: the pages'
// `permalink` in docs/privacy.md, docs/terms.md, docs/ar/privacy.md and docs/ar/terms.md.

enum LegalPage {
  privacy('privacy'),
  terms('terms');

  const LegalPage(this.path);
  final String path;
}

/// Where users write to us. The same address is in the privacy policy and the terms.
const supportEmail = 'ghareebapp6@gmail.com';

/// Opens the phone's email app with a new message to [supportEmail].
final supportEmailUri = Uri(scheme: 'mailto', path: supportEmail);

/// The website, without a trailing slash.
const legalSiteUrl = 'https://denver6-d.github.io/ghareeb-showcase';

/// The page in the app's language: /privacy/ and /terms/ in English, /ar/... in Arabic.
Uri legalPageUri(LegalPage page, AppLanguage language) {
  final prefix = language == AppLanguage.ar ? '/ar' : '';
  return Uri.parse('$legalSiteUrl$prefix/${page.path}/');
}
