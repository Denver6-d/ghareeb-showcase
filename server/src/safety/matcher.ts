import {
  mapArabiziDigits,
  normalizeText,
  prepareText,
  splitWords,
  type PreparedText,
  type PreparedWord,
} from "./normalize.js";

// Whole-word matching against the lists in ./lists. A term never matches inside a longer,
// unrelated word: "بساتين", "روتين", "plumber" and "figure" are not touched.

/** The lists a matcher is built from. Entries are written in ordinary spelling. */
export interface TermLists {
  /**
   * The terms to find: a single word, or a phrase of several words that must appear next to
   * each other in this order.
   */
  readonly terms: readonly string[];
  /** Innocent words that would otherwise match a term plus a prefix or suffix (وتين). */
  readonly allow?: readonly string[];
}

// ---------- Arabic prefixes and suffixes ----------

/** و ف, then ب ك ل, then ال. Also the vocative يا written attached (يابطاطا, يالبطاطا). */
function buildPrefixes(): string[] {
  const prefixes = new Set<string>();
  for (const conjunction of ["", "و", "ف"]) {
    for (const preposition of ["", "ب", "ك", "ل"]) {
      for (const article of ["", "ال"]) {
        // ل + ال is written لل.
        prefixes.add(
          preposition === "ل" && article === "ال"
            ? `${conjunction}لل`
            : `${conjunction}${preposition}${article}`,
        );
      }
    }
  }
  for (const vocative of ["يا", "يال", "ياال", "ويا"]) prefixes.add(vocative);
  return [...prefixes];
}

const PREFIXES = buildPrefixes();

/**
 * For two-letter terms only these prefixes are tried. A single-letter preposition in front
 * of a two-letter term makes too many ordinary three-letter words.
 */
const SHORT_TERM_PREFIXES = new Set(["", "ال", "و", "وال", "بال", "لل", "يا", "يال"]);

/** Attached pronouns: my, your, his, her, their, our. ج and چ are the Iraqi feminine "your". */
const SUFFIXES = ["", "ي", "ك", "ه", "ها", "هم", "هن", "كم", "كن", "نا", "ج", "چ", "كي"];

// ---------- Latin prefixes and suffixes ----------

const LATIN_PREFIXES = ["", "al", "el", "il", "ya"];
const LATIN_SUFFIXES = ["", "s", "es"];
const MIN_LATIN_CORE = 3;

function canonicalTerm(term: string): string[] {
  return splitWords(normalizeText(term)).map(mapArabiziDigits);
}

/** Finds the terms of one list in a prepared message. Holds no message text. */
export class TermMatcher {
  private readonly words = new Set<string>();
  private readonly allow = new Set<string>();
  /** Phrases, grouped by their first word. */
  private readonly phrases = new Map<string, string[][]>();

  constructor(lists: TermLists) {
    for (const term of lists.terms) {
      const words = canonicalTerm(term);
      const first = words[0];
      if (first === undefined) continue;
      if (words.length === 1) {
        this.words.add(first);
      } else {
        const group = this.phrases.get(first) ?? [];
        group.push(words);
        this.phrases.set(first, group);
      }
    }
    for (const term of lists.allow ?? []) {
      for (const word of canonicalTerm(term)) this.allow.add(word);
    }
  }

  /** True if the text contains a term from the list. */
  matches(text: string): boolean {
    return this.matchesPrepared(prepareText(text));
  }

  matchesPrepared(prepared: PreparedText): boolean {
    const { words, extras } = prepared;
    for (const word of words) if (this.isTermWord(word)) return true;
    for (const word of extras) if (this.isTermWord(word)) return true;
    for (let i = 0; i < words.length; i++) {
      if (this.phraseStartsAt(words, i)) return true;
    }
    return false;
  }

  // ---------- single words ----------

  private isTermWord(word: PreparedWord): boolean {
    return word.variants.some((variant) =>
      word.latin ? this.isLatinTerm(variant) : this.isArabicTerm(variant),
    );
  }

  /** A term, with optional Arabic prefixes and an attached pronoun, and not an allowed word. */
  private isArabicTerm(word: string): boolean {
    return (
      stripsTo(word, this.words, { shortTermRule: true, feminineT: true }) &&
      !stripsTo(word, this.allow, { shortTermRule: false, feminineT: false })
    );
  }

  private isLatinTerm(word: string): boolean {
    for (const prefix of LATIN_PREFIXES) {
      if (!word.startsWith(prefix)) continue;
      for (const suffix of LATIN_SUFFIXES) {
        if (!word.endsWith(suffix)) continue;
        const core = word.slice(prefix.length, word.length - suffix.length);
        const changed = prefix !== "" || suffix !== "";
        if (changed && core.length < MIN_LATIN_CORE) continue;
        if (this.words.has(core)) return true;
      }
    }
    return false;
  }

  // ---------- phrases ----------

  private phraseStartsAt(words: readonly PreparedWord[], index: number): boolean {
    const first = words[index];
    if (!first) return false;
    for (const variant of first.variants) {
      for (const candidate of [variant, ...withoutConjunction(variant)]) {
        for (const phrase of this.phrases.get(candidate) ?? []) {
          if (restOfPhraseMatches(words, index, phrase)) return true;
        }
      }
    }
    return false;
  }
}

function restOfPhraseMatches(
  words: readonly PreparedWord[],
  index: number,
  phrase: readonly string[],
): boolean {
  for (let offset = 1; offset < phrase.length; offset++) {
    const word = words[index + offset];
    const expected = phrase[offset];
    if (!word || expected === undefined || !word.variants.includes(expected)) return false;
  }
  return true;
}

/** The word without a leading و or ف, so a phrase can start with "and". */
function withoutConjunction(word: string): string[] {
  return (word.startsWith("و") || word.startsWith("ف")) && word.length > 2 ? [word.slice(1)] : [];
}

/**
 * True if removing an allowed prefix and suffix from the word leaves a term from the set.
 * With `feminineT`, a term ending in ه (ة) also matches when its ة turned into ت before a
 * pronoun (تفاحة, تفاحتك).
 */
function stripsTo(
  word: string,
  terms: ReadonlySet<string>,
  options: { shortTermRule: boolean; feminineT: boolean },
): boolean {
  if (terms.size === 0) return false;
  for (const prefix of PREFIXES) {
    if (!word.startsWith(prefix)) continue;
    const rest = word.slice(prefix.length);
    for (const suffix of SUFFIXES) {
      if (!rest.endsWith(suffix)) continue;
      const core = rest.slice(0, rest.length - suffix.length);
      if (core.length < 2) continue;
      if (options.shortTermRule && core.length === 2 && !SHORT_TERM_PREFIXES.has(prefix)) continue;
      if (terms.has(core)) return true;
      if (options.feminineT && suffix !== "" && core.endsWith("ت") && terms.has(`${core.slice(0, -1)}ه`)) {
        return true;
      }
    }
  }
  return false;
}

/** How many entries a list has, after normalization and removing duplicates. For reports. */
export function countTerms(terms: readonly string[]): number {
  return new Set(terms.map((term) => canonicalTerm(term).join(" "))).size;
}
