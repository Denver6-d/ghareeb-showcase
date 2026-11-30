import { normalizeText } from "./normalize.js";

// Layer 1b: the app's rule "never share your name, number or place".
// Detects phone numbers, email addresses and social media handles. Pure functions: nothing
// here stores or logs text.

export type PersonalInfoKind = "phone" | "handle";

// ---------- phone numbers ----------

/**
 * 8 or more digits, written together or split by spaces, dashes, dots, slashes, brackets or
 * underscores (up to 3 separator characters between two digits). This covers Iraqi mobile
 * numbers in every common form: 07701234567, 0770 123 4567, 0770-123-4567, +964 770 123 4567,
 * 00964770..., and ٠٧٧٠١٢٣٤٥٦٧ (digits are converted before this runs).
 */
const DIGIT_RUN = /\d(?:[\s.\-()_/]{0,3}\d){7,}/g;

/** A date such as 2026-05-12 or 12/05/2026 has 8 digits but is not a phone number. */
const DATE_YEAR_FIRST = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/;
const DATE_YEAR_LAST = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/;

function isDate(text: string): boolean {
  const yearFirst = DATE_YEAR_FIRST.exec(text);
  const yearLast = DATE_YEAR_LAST.exec(text);
  const parts = yearFirst
    ? [yearFirst[1], yearFirst[2], yearFirst[3]]
    : yearLast
      ? [yearLast[3], yearLast[2], yearLast[1]]
      : null;
  if (!parts) return false;
  const [year, month, day] = parts.map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  if (year < 1900 || year > 2100) return false;
  // Day and month may be in either order (12/05 or 05/12).
  return (month >= 1 && month <= 12 && day >= 1 && day <= 31) || (day >= 1 && day <= 12 && month >= 1 && month <= 31);
}

export function containsPhoneNumber(normalized: string): boolean {
  for (const match of normalized.matchAll(DIGIT_RUN)) {
    if (!isDate(match[0])) return true;
  }
  return false;
}

// ---------- handles and email addresses ----------

/**
 * "@" followed by a name: a social handle (@ahmed_99) or the second half of an email
 * address (ahmed@gmail.com). One space after the "@" is tolerated.
 */
const AT_NAME = /@\s?[\p{L}\p{N}_.]{2,}/u;

/** Platform names, in Latin and Arabic spelling. Matched as whole words. */
const PLATFORMS = new Set(
  [
    "instagram", "insta", "snapchat", "snap", "telegram", "tele", "whatsapp", "watsapp",
    "tiktok", "tik", "facebook", "fb", "messenger", "twitter", "discord", "viber", "kik", "skype",
    "gmail", "hotmail", "yahoo", "outlook", "icloud",
    "انستا", "انستغرام", "انستقرام", "انستكرام", "انستجرام", "سناب", "سنابشات", "تلي", "تيلي", "تليجرام",
    "تليغرام", "تلكرام", "تلغرام", "تيليجرام", "تلجرام", "واتساب", "واتس", "وتساب", "واتسب", "تيكتوك",
    "تيك", "فيسبوك", "فيس", "ماسنجر", "تويتر", "دسكورد", "ديسكورد", "فايبر", "ايمو", "جيميل", "هوتميل",
    "ياهو", "ايميل", "الايميل",
  ].map((name) => normalizeText(name)),
);

/** Arabic prefixes and pronouns people attach to a platform name (بالانستا، سنابي). */
const PLATFORM_PREFIXES = ["", "ال", "بال", "عال", "لل", "وال", "ب", "ع", "و"];
const PLATFORM_SUFFIXES = ["", "ي", "ك", "ج"];

function isPlatform(word: string): boolean {
  for (const prefix of PLATFORM_PREFIXES) {
    if (!word.startsWith(prefix)) continue;
    for (const suffix of PLATFORM_SUFFIXES) {
      if (!word.endsWith(suffix)) continue;
      const core = word.slice(prefix.length, word.length - suffix.length);
      if (core.length >= 2 && PLATFORMS.has(core)) return true;
    }
  }
  return false;
}

/** Words that may sit between the platform name and the username ("snap is", "انستا مالتي"). */
const BETWEEN_WORDS = new Set(
  [
    "is", "id", "my", "me", "user", "username", "name", "account", "acc", "add", "at", "on", "app", "chat",
    "tok", "book", "com",
    "مالتي", "مالي", "حسابي", "حساب", "اسمي", "اسمه", "يوزري", "يوزر", "اليوزر", "هو", "هذا", "تبعي",
    "بتاعي", "شات", "توك", "بوك", "ضيفني", "ضيفيني", "تابعني", "راسلني", "على",
  ].map((word) => normalizeText(word)),
);
const MAX_BETWEEN_WORDS = 3;

/**
 * Common English words that can follow a platform name in an ordinary sentence
 * ("instagram is boring"). A Latin word after a platform name that is not one of these is
 * taken to be a username.
 */
const ORDINARY_ENGLISH = new Set([
  "a", "about", "account", "accounts", "addicted", "addiction", "addictive", "again", "all", "also", "always", "am", "an", "and",
  "any", "app", "apps", "are", "as", "at", "back", "bad", "banned", "be", "because", "been", "before",
  "after", "boring", "but", "by", "call", "calls", "can", "could", "day",
  "deleted", "did", "do", "does", "doesnt", "dont", "down", "every", "for", "friends", "from", "fun",
  "funny", "get", "go", "going", "good", "got", "great", "group", "groups", "had", "here", "hacked", "has", "hate", "have", "he", "her", "him",
  "his", "how", "i", "if", "in", "into", "is", "it", "its", "just", "less", "like", "love", "many", "me",
  "message", "messages", "more", "most", "much", "my", "new", "off", "old", "on", "one", "out", "over",
  "never", "nice", "no", "not", "now", "of", "only", "or", "our", "people", "photo", "photos", "pic", "pics",
  "post", "posts", "really",
  "reels", "she", "should", "since", "so", "some", "sometimes", "stories", "story", "streak", "streaks",
  "than", "that", "the", "their", "there",
  "them", "then", "they", "this", "time", "to", "today", "tomorrow", "too", "toxic", "up", "us", "use", "used",
  "using", "very", "video", "videos", "was", "we", "were", "what", "when", "where", "which", "who", "why", "will",
  "with", "without", "would", "yes", "yesterday", "you", "your",
]);

const USERNAME_SHAPE = /^[a-z0-9._]{3,30}$/;

/** A Latin-script token that looks like an account name. */
function looksLikeUsername(token: string): boolean {
  if (!USERNAME_SHAPE.test(token) || !/[a-z]/.test(token)) return false;
  // Digits, dots or underscores are a strong sign (ahmed_99). Otherwise any Latin word that
  // is not ordinary English counts, because in Arabic chat that is almost always a username.
  return /[0-9._]/.test(token) || !ORDINARY_ENGLISH.has(token);
}

/** Splits into tokens, keeping the dots and underscores that usernames contain. */
function handleTokens(normalized: string): string[] {
  return normalized.match(/[a-z0-9._]+|[\p{L}\p{N}]+/gu) ?? [];
}

/** A platform name followed by a username-like token: "insta ahmed_99", "سنابي: x.ali". */
export function containsPlatformHandle(normalized: string): boolean {
  const tokens = handleTokens(normalized);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === undefined || !isPlatform(token.replace(/^[._]+|[._]+$/g, ""))) continue;
    let skipped = 0;
    for (let next = i + 1; next < tokens.length; next++) {
      const candidate = (tokens[next] ?? "").replace(/^[._]+|[._]+$/g, "");
      if (candidate === "") continue;
      if (BETWEEN_WORDS.has(candidate) && skipped < MAX_BETWEEN_WORDS) {
        skipped += 1;
        continue;
      }
      if (looksLikeUsername(candidate)) return true;
      break;
    }
  }
  return false;
}

/**
 * Returns the kind of personal information found in the text, or null.
 * Short numbers (3.5, 2026, 25000, 1,500,000) and dates are not personal information.
 */
export function findPersonalInfo(text: string): PersonalInfoKind | null {
  const normalized = normalizeText(text);
  if (containsPhoneNumber(normalized)) return "phone";
  if (AT_NAME.test(normalized) || containsPlatformHandle(normalized)) return "handle";
  return null;
}
