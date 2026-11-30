// Text normalization used before every safety check.
// Nothing here stores or logs text: every function is a pure string transformation.

/** Arabic short vowels and other combining marks (tashkeel, Quranic marks). */
const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۤۧۨ-ۭ]/g;

/** Tatweel (kashida), the stretching character: كـــلام. */
const TATWEEL = /ـ/g;

/** Zero-width and direction characters that can be used to hide a word from a filter. */
const INVISIBLE = /[­​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;

const LETTER_MAP: Readonly<Record<string, string>> = {
  "أ": "ا",
  "إ": "ا",
  "آ": "ا",
  "ٱ": "ا",
  "ى": "ي",
  "ة": "ه",
  "ؤ": "و",
  "ئ": "ي",
  // The Persian keyboard forms of the same two letters.
  "ک": "ك",
  "ی": "ي",
};
const LETTERS_TO_MAP = /[أإآٱىةؤئکی]/g;

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits. */
const EASTERN_DIGITS = /[٠-٩۰-۹]/g;

/**
 * The base normalization:
 * - Unicode compatibility forms are folded (ligatures, full-width letters).
 * - Invisible characters, diacritics and tatweel are removed.
 * - أ إ آ become ا, ى becomes ي, ة becomes ه, ؤ becomes و, ئ becomes ي.
 * - Arabic-Indic and Persian digits become Western digits.
 * - Latin text is lowercased.
 */
export function normalizeText(input: string): string {
  return input
    .normalize("NFKC")
    .replace(INVISIBLE, "")
    .replace(LETTERS_TO_MAP, (letter) => LETTER_MAP[letter] ?? letter)
    .replace(DIACRITICS, "")
    .replace(TATWEEL, "")
    .replace(EASTERN_DIGITS, (digit) => {
      const code = digit.charCodeAt(0);
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    })
    .toLowerCase();
}

const REPEATED_LETTER = /(\p{L})\1{2,}/gu;

/** True if a letter is repeated 3 or more times in a row (بطاااطا, lemooon). */
export function hasStretchedLetters(text: string): boolean {
  REPEATED_LETTER.lastIndex = 0;
  return REPEATED_LETTER.test(text);
}

/**
 * Collapses a letter repeated 3 or more times in a row. Two in a row are left alone,
 * because many real words have a doubled letter (الله, class).
 * `keep` is how many copies stay: 1 (بطاااطا becomes بطاطا) or 2 (appple becomes apple).
 */
export function collapseRepeats(text: string, keep: 1 | 2 = 1): string {
  return text.replace(REPEATED_LETTER, keep === 1 ? "$1" : "$1$1");
}

/** Every spelling worth checking for a word that may have stretched letters. */
export function repeatVariants(word: string): string[] {
  if (!hasStretchedLetters(word)) return [word];
  // The word as written stays in the set too: a term can really have three letters in a row.
  return [...new Set([word, collapseRepeats(word, 1), collapseRepeats(word, 2)])];
}

const HAS_LATIN = /[a-z]/;

export function isLatinWord(word: string): boolean {
  return HAS_LATIN.test(word);
}

/**
 * Arabizi (Arabic written in Latin letters) uses digits for letters the Latin alphabet lacks:
 * 2 ء, 3 ع, 5 خ, 6 ط, 7 ح, 8 ق, 9 ص.
 */
const ARABIZI_DIGITS: Readonly<Record<string, string>> = {
  "2": "ء",
  "3": "ع",
  "5": "خ",
  "6": "ط",
  "7": "ح",
  "8": "ق",
  "9": "ص",
};

/**
 * Replaces Arabizi digits by the Arabic letter they stand for, in a word that has Latin
 * letters (6ama6a becomes طamaطa). Plain numbers are left alone. The Latin-script word list goes
 * through the same function, so "6ama6a" in the list and "6ama6a" in a message meet in one form.
 */
export function mapArabiziDigits(word: string): string {
  if (!isLatinWord(word)) return word;
  return word.replace(/[235-9]/g, (digit) => ARABIZI_DIGITS[digit] ?? digit);
}

const NOT_WORD_CHAR = /[^\p{L}\p{N}]+/u;

/** Splits normalized text into words: runs of letters and digits. */
export function splitWords(normalized: string): string[] {
  return normalized.split(NOT_WORD_CHAR).filter((word) => word !== "");
}

const SINGLE_LETTER = /^\p{L}$/u;

/**
 * Finds letters written one by one ("p l u m", "ت.ي.ن") and joins each run into the word it
 * spells. Takes the output of splitWords and returns the joined words (runs of 2+ letters).
 */
export function joinSpacedLetters(words: readonly string[]): string[] {
  const joined: string[] = [];
  let run = "";
  let count = 0;
  const flush = (): void => {
    if (count >= 2) joined.push(run);
    run = "";
    count = 0;
  };
  for (const word of words) {
    if (SINGLE_LETTER.test(word)) {
      run += word;
      count += 1;
    } else {
      flush();
    }
  }
  flush();
  return joined;
}

/**
 * Words that had symbols inside them, with the symbols removed ("ت.ين" gives "تين",
 * "p-l-u-m" gives "plum"). Takes normalized text.
 */
export function wordsWithInnerSymbolsRemoved(normalized: string): string[] {
  const result: string[] = [];
  for (const chunk of normalized.split(/\s+/)) {
    const trimmed = chunk.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const stripped = trimmed.replace(/[^\p{L}\p{N}]/gu, "");
    if (stripped !== trimmed && stripped.length >= 2) result.push(stripped);
  }
  return result;
}

/** One word of a message, with every spelling the matcher should try. */
export interface PreparedWord {
  /** Spellings after Arabizi digit mapping and repeated-letter collapsing. */
  readonly variants: readonly string[];
  /** True if the word is written in Latin letters (English or Arabizi). */
  readonly latin: boolean;
}

export function prepareWord(word: string): PreparedWord {
  const latin = isLatinWord(word);
  const mapped = latin ? mapArabiziDigits(word) : word;
  return { variants: repeatVariants(mapped), latin };
}

export interface PreparedText {
  /** The words of the message, in order. Used for single words and for phrases. */
  readonly words: readonly PreparedWord[];
  /** Extra single words recovered from spaced letters and inner symbols. */
  readonly extras: readonly PreparedWord[];
}

/** Runs the whole normalization and returns everything the matchers need. */
export function prepareText(input: string): PreparedText {
  const normalized = normalizeText(input);
  const words = splitWords(normalized);
  const extras = [...joinSpacedLetters(words), ...wordsWithInnerSymbolsRemoved(normalized)];
  return { words: words.map(prepareWord), extras: extras.map(prepareWord) };
}
