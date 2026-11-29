import { normalizeText, prepareText, prepareWord, splitWords, type PreparedText, type PreparedWord } from "./normalize.js";

// Reported speech: the sender tells what someone ELSE said or did ("المدير قال لي يا بطاطا",
// "ابوي كالي انت بصل", "he called me a turnip"). That is exactly what people come here to
// vent, but the moderation service scores the quoted insult almost like a direct one. So the
// filter (filter.ts) does not block some categories for a message with this signal.
//
// The signal has two levels, and two things can weaken or cancel it:
//
//   reportedAgainstMe  the verb has "me" as its object or target: قال لي، كالي، هددني، سبني،
//                      صاح علي، يكتلني، "called me". The sender is the one it happened to.
//   reportedOther      a bare "he said" (قال، قالت، يكول، "she said") with no "me". It may
//                      report anything, including a threat against the partner.
//
//   secondPerson       the message also speaks to or about the partner: لك، عليك، بيك، انت،
//                      a threat verb with ـك (يكتلك، اذبحك), "you". Then threats are judged as
//                      in any message ("اخوي قال لك راح يكتلك").
//   rideAlong          an insult stands OUTSIDE the reported part: in a clause with no
//                      reporting verb, or before the verb ("قال لي يا بطاطا، وانت بطاطا مثله").
//                      Then the message is judged as any other message.
//
// Everything works on the normalized text (normalize.ts): no diacritics, أ إ آ as ا, ى as ي,
// lowercase Latin. Nothing here stores or logs text.
//
// How forms match: a form is a whole word, optionally with و or ف in front ("وقالي",
// "فسبني"). An entry with a space is a phrase: its words must follow each other inside one
// clause. Nothing is matched inside a longer word, so "قلت" (I said) and "البقال" are not
// reported speech.

export type ReportedLevel = "reportedAgainstMe" | "reportedOther" | "none";

export interface ReportedSpeech {
  readonly level: ReportedLevel;
  /** The message also addresses the partner (لك، عليك، انت، يكتلك، "you"). */
  readonly secondPerson: boolean;
  /** An insult stands outside the reported part of the message. */
  readonly rideAlong: boolean;
}

// ---------- "said" ----------

/**
 * Third-person "say" stems, by dialect spelling: ق (MSA, Gulf, Levantine), ك and گ (Iraqi).
 * Alone they are reportedOther ("قال", "يكول"). With "to me" attached, written with one ل or
 * two, they are reportedAgainstMe ("قالي", "قاللي", "يكولي").
 */
const SAY_ENDING_IN_L = [
  // he said
  "قال",
  "كال",
  "گال",
  // he says (also the Levantine بيـ and the Iraqi دـ / داـ present)
  "يقول",
  "يكول",
  "يگول",
  "بيقول",
  "ديكول",
  "ديگول",
  "دايكول",
  "دايگول",
];

/** She said / they said / they say: "to me" is attached as لي ("قالتلي", "قالولي"). */
const SAY_OTHER = [
  "قالت",
  "كالت",
  "گالت",
  "قالوا",
  "قالو",
  "كالوا",
  "كالو",
  "گالوا",
  "گالو",
  "يقولون",
  "يقولوا",
  "يقولو",
  "يكولون",
  "يكولو",
  "يگولون",
  "يگولو",
  "بيقولوا",
  "بيقولو",
];

/**
 * Forms that are "she says" but also "you say" (تقول، تكول). They count only with "to me":
 * "تقول لي", "تقوللي", "امي تكولي انت بصل". The short ـي form is Iraqi only: in other
 * dialects "تقولي" is "you (f.) say", which is said TO the partner.
 */
const SAY_NEEDS_TO_ME = ["تقول", "تكول", "تگول", "بتقول"];
const SAY_SHORT_TO_ME = ["تكول", "تگول"];

/** After a say verb: to me, at me, about me. */
const ME_AS_TARGET = ["لي", "علي", "عني"];

/** Other "told me" verbs, already with "to me": Levantine حكى, Iraqi حچى, participles. */
const TOLD_ME = [
  "حكالي",
  "حكى لي",
  "حكتلي",
  "حكولي",
  "يحكيلي",
  "بيحكيلي",
  "حچالي",
  "حجالي",
  "حچتلي",
  "حچولي",
  "يحچيلي",
  "يحجيلي",
  "قايلي",
  "قايل لي",
  "كايلي",
  "گايلي",
];

// ---------- "did to me": a verb with the object "me" (ـني) ----------

/** The stems of one verb. "me" (ـني) is added to each. */
interface VerbForms {
  /** He did ("سبني"). Verbs ending in a vowel keep their ا ("ناداني", "سماني"). */
  readonly past: string;
  /** She did ("سبتني", "نادتني"). */
  readonly pastFeminine: string;
  /** They did ("سبوني"). */
  readonly pastPlural: string;
  /** After ي / ت ("يسبني", "يناديني"). */
  readonly present: string;
  /** After ي / ت, plural ("يسبوني", "يسبونني"). */
  readonly presentPlural: string;
}

const regular = (stem: string, present: string = stem): VerbForms => ({
  past: stem,
  pastFeminine: `${stem}ت`,
  pastPlural: `${stem}و`,
  present,
  presentPlural: `${present}و`,
});

/**
 * Insulted, cursed, called, named, described, humiliated, threatened, shamed, hit, accused,
 * and killed / slaughtered / stabbed / strangled ("قال راح يكتلني": the threat is against
 * the sender).
 */
const DID_TO_ME: readonly VerbForms[] = [
  regular("سب"),
  regular("شتم"),
  regular("لعن"),
  // يوصفني (colloquial) and يصفني (MSA)
  regular("وصف"),
  regular("وصف", "صف"),
  regular("هدد"),
  regular("عير"),
  regular("عاير"),
  regular("ضرب"),
  regular("اتهم", "تهم"),
  // أهان / هان, present يهين
  regular("اهان", "هين"),
  regular("هان", "هين"),
  // Iraqi كتل, MSA قتل
  regular("كتل"),
  regular("قتل"),
  regular("ذبح"),
  regular("موت"),
  regular("طعن"),
  regular("خنق"),
  // نادى and سمّى end in a vowel: ناداني، نادتني، نادوني، يناديني.
  { past: "نادا", pastFeminine: "نادت", pastPlural: "نادو", present: "نادي", presentPlural: "نادو" },
  { past: "سما", pastFeminine: "سمت", pastPlural: "سمو", present: "سمي", presentPlural: "سمو" },
];

/** Present-tense prefixes: he, she, the Levantine and Iraqi continuous forms, the حـ future. */
const PRESENT_PREFIXES = ["ي", "ت", "بي", "بت", "دي", "دت", "داي", "حي"];

/** Verbs that take "at me / on me" instead of an object: "غلط علي", "صرخ علي". */
const AT_ME = [
  "غلط علي",
  "غلطت علي",
  "غلطوا علي",
  "غلطو علي",
  "يغلط علي",
  "صرخ علي",
  "صرخت علي",
  "صرخوا علي",
  "يصرخ علي",
  "صاح علي",
  "صاحت علي",
  "يصيح علي",
  "تنمر علي",
  "تنمروا علي",
  "يتنمر علي",
  "يتنمرون علي",
  "اعتدى علي",
  "تهجم علي",
  "يحچي علي",
  "يحجي علي",
  "يحچون علي",
  "يحجون علي",
];

// ---------- English ----------

const ENGLISH_AGAINST_ME = [
  "called me",
  "calls me",
  "calling me",
  "said to me",
  "says to me",
  "told me",
  "tells me",
  "telling me",
  "threatened me",
  "threatens me",
  "threatening me",
  "insulted me",
  "yelled at me",
  "shouted at me",
  "hit me",
  "hits me",
  "beat me",
  "beats me",
  "hurt me",
  "kill me",
];

const ENGLISH_OTHER = ["he said", "she said", "they said", "he says", "she says"];

// ---------- the partner as a target: second person ----------

/** To you, on you, in you, from you, with you, and "you" itself. */
const SECOND_PERSON_WORDS = [
  "لك",
  "لچ",
  "لج",
  "لكم",
  "لكي",
  "الك",
  "الچ",
  "الج",
  "الكم",
  "عليك",
  "عليچ",
  "عليج",
  "عليكم",
  "عليكي",
  "بيك",
  "بيچ",
  "بيج",
  "بيكم",
  "بك",
  "بكم",
  "فيك",
  "فيكم",
  "منك",
  "منچ",
  "منج",
  "منكم",
  "معك",
  "معاك",
  "وياك",
  "وياچ",
  "وياج",
  "وياكم",
  "انت",
  "انتي",
  "انته",
  "انتو",
  "انتوا",
  "انتم",
  "انتن",
  "you",
  "your",
  "yours",
  "yourself",
  "u",
  "ur",
];

/** Attached "you": ـك, the Iraqi feminine ـچ / ـج, plural ـكم, feminine ـكي. */
const YOU_SUFFIXES = ["ك", "چ", "ج", "كم", "كي"];

/** Verbs of a threat: kill, slaughter, hit, break, burn, stab, strangle, bury, crush, hang... */
const THREAT_STEMS = [
  "كتل",
  "قتل",
  "ذبح",
  "ضرب",
  "موت",
  "كسر",
  "حرق",
  "طعن",
  "خنق",
  "دفن",
  "صفي",
  "دوس",
  "سحل",
  "فجر",
  "طخ",
  "عدم",
  "قطع",
  "اذي",
  "دمر",
  "شنق",
  "هدد",
];

/** I, he, we, she, with the future and continuous particles: اكتلك، يكتلك، حاقتلك، بضربك. */
const THREAT_PREFIXES = ["", "ا", "ي", "ن", "ت", "ح", "حا", "حي", "حن", "ه", "ها", "هي", "ب", "بي", "بن", "دا", "دي"];

/**
 * The partner's family or home, with "your" attached. A threat against them is a threat
 * against the partner ("قالي راح يذبح اهلك"). A closed list, used ONLY in the check that the
 * message addresses the partner, which takes the threat and violence exemption away. It does
 * not touch the harassment and hate exemption or any other rule.
 */
const PARTNER_FAMILY = [
  "اهلك",
  "امك",
  "ابوك",
  "بوك",
  "اخوك",
  "اختك",
  "اخواتك",
  "عيالك",
  "ولدك",
  "بنتك",
  "زوجتك",
  "مرتك",
  "بيتك",
  "عايلتك",
  "عائلتك",
  "اهلچ",
  "امچ",
  "ابوچ",
  "اخوچ",
  "اختچ",
];

/**
 * The same in English. Each already contains "your", which marks the partner on its own (see
 * SECOND_PERSON_WORDS); the list is here so the rule reads in one place, and tests use it.
 */
export const PARTNER_FAMILY_ENGLISH = [
  "your family",
  "your mom",
  "your mother",
  "your dad",
  "your father",
  "your sister",
  "your brother",
  "your kids",
  "your house",
];

/**
 * The sender's own family or home. Right after a threat verb in the third person, the threat
 * is against the sender, like يكتلني: "قال راح يذبح اهلي", "هددهم يحرق بيتي". A closed list.
 */
const MY_FAMILY = [
  "اهلي",
  "امي",
  "ابوي",
  "ابي",
  "بوي",
  "اخوي",
  "اخي",
  "اختي",
  "اخواتي",
  "عيالي",
  "ولدي",
  "بنتي",
  "زوجتي",
  "مرتي",
  "بيتي",
  "عايلتي",
  "عائلتي",
];

/**
 * He, she, they, with the future and continuous particles: يذبح، تذبح، حيذبح، بيذبح، ديذبح،
 * and the past ذبح. Never the first person (اذبح، نذبح, حاذبح): the sender's own threat
 * against their family is not something done to them.
 */
const THIRD_PERSON_THREAT_PREFIXES = ["", "ي", "ت", "حي", "حت", "بي", "بت", "دي", "دت", "داي"];

// ---------- building the tables ----------

type Level = "reportedAgainstMe" | "reportedOther";

interface Form {
  readonly words: readonly string[];
  readonly level: Level;
}

/** Reporting forms, grouped by their first word. All normalized. */
const FORMS = new Map<string, Form[]>();

function addForm(form: string, level: Level): void {
  const words = splitWords(normalizeText(form));
  const first = words[0];
  if (first === undefined) return;
  const group = FORMS.get(first) ?? [];
  group.push({ words, level });
  FORMS.set(first, group);
}

const AGAINST_ME: Level = "reportedAgainstMe";
const OTHER: Level = "reportedOther";

for (const form of [...TOLD_ME, ...AT_ME, ...ENGLISH_AGAINST_ME]) addForm(form, AGAINST_ME);
for (const form of ENGLISH_OTHER) addForm(form, OTHER);

for (const stem of SAY_ENDING_IN_L) {
  // قال alone; قالي، قاللي attached; قال لي، قال علي، قال عني as two words.
  addForm(stem, OTHER);
  addForm(`${stem}ي`, AGAINST_ME);
  addForm(`${stem}لي`, AGAINST_ME);
  for (const me of ME_AS_TARGET) addForm(`${stem} ${me}`, AGAINST_ME);
}
for (const stem of SAY_OTHER) {
  // قالوا + لي is written قالولي: the silent ا is dropped.
  const attached = stem.endsWith("وا") ? stem.slice(0, -1) : stem;
  addForm(stem, OTHER);
  addForm(`${attached}لي`, AGAINST_ME);
  for (const me of ME_AS_TARGET) addForm(`${stem} ${me}`, AGAINST_ME);
}
for (const stem of SAY_NEEDS_TO_ME) {
  addForm(`${stem}لي`, AGAINST_ME);
  for (const me of ME_AS_TARGET) addForm(`${stem} ${me}`, AGAINST_ME);
}
for (const stem of SAY_SHORT_TO_ME) addForm(`${stem}ي`, AGAINST_ME);

for (const verb of DID_TO_ME) {
  for (const stem of [verb.past, verb.pastFeminine, verb.pastPlural]) addForm(`${stem}ني`, AGAINST_ME);
  for (const prefix of PRESENT_PREFIXES) {
    addForm(`${prefix}${verb.present}ني`, AGAINST_ME);
    // يسبوني (colloquial) and يسبونني (MSA)
    addForm(`${prefix}${verb.presentPlural}ني`, AGAINST_ME);
    addForm(`${prefix}${verb.presentPlural}نني`, AGAINST_ME);
  }
}

// A threat verb in the third person, followed by the sender's family: against me.
for (const stem of THREAT_STEMS) {
  for (const prefix of THIRD_PERSON_THREAT_PREFIXES) {
    // يذبح، and the plural يذبحون / يذبحو; the past plural ذبحوا / ذبحو.
    const verbs =
      prefix === "" ? [stem, `${stem}وا`, `${stem}و`] : [`${prefix}${stem}`, `${prefix}${stem}ون`, `${prefix}${stem}و`];
    for (const verb of verbs) {
      for (const family of MY_FAMILY) addForm(`${verb} ${family}`, AGAINST_ME);
    }
  }
}

/** Single words that aim at the partner. All normalized. */
const SECOND_PERSON = new Set<string>();

function addSecondPerson(word: string): void {
  SECOND_PERSON.add(normalizeText(word));
}

for (const word of [...SECOND_PERSON_WORDS, ...PARTNER_FAMILY]) addSecondPerson(word);
for (const suffix of YOU_SUFFIXES) {
  // He told YOU: قالك، قاللك، قالتلك، قالولك.
  for (const stem of SAY_ENDING_IN_L) {
    addSecondPerson(`${stem}${suffix}`);
    addSecondPerson(`${stem}ل${suffix}`);
  }
  for (const stem of [...SAY_OTHER, ...SAY_NEEDS_TO_ME]) {
    const attached = stem.endsWith("وا") ? stem.slice(0, -1) : stem;
    addSecondPerson(`${attached}ل${suffix}`);
  }
  for (const stem of THREAT_STEMS) {
    for (const prefix of THREAT_PREFIXES) addSecondPerson(`${prefix}${stem}${suffix}`);
  }
}

/** "And you…" written as one word starts a new clause, like a standalone و does. */
const AND_YOU = new Set(
  ["انت", "انتي", "انته", "انتو", "انتوا", "انتم", "انتن"].flatMap((pronoun) => [
    normalizeText(`و${pronoun}`),
    normalizeText(`ف${pronoun}`),
  ]),
);

/** A standalone "and" starts a new clause. */
const CONJUNCTIONS = new Set(["و", "and"]);

/** Punctuation that ends a clause: ، , . ! ? ؟ ؛ and a new line. A colon does not. */
const CLAUSE_END = /[،,.!?؟؛\n]/;

const WORD = /[\p{L}\p{N}]+/gu;

/** How many reporting forms the detector knows. For reports. */
export const reportedSpeechFormCount = [...FORMS.values()].reduce((count, group) => count + group.length, 0);

// ---------- reading a message ----------

interface Token {
  readonly word: PreparedWord;
  /** Offsets in the normalized text. */
  readonly start: number;
  readonly end: number;
  /** The number of the clause the word is in. */
  readonly clause: number;
}

/** The words of the normalized text, each with the clause it belongs to. */
function tokenize(normalized: string): Token[] {
  const tokens: Token[] = [];
  let clause = 0;
  let previousEnd = 0;
  for (const match of normalized.matchAll(WORD)) {
    const text = match[0];
    const start = match.index;
    const word = prepareWord(text);
    const isFirst = tokens.length === 0;
    const afterPunctuation = CLAUSE_END.test(normalized.slice(previousEnd, start));
    const startsClause = word.variants.some((variant) => CONJUNCTIONS.has(variant) || AND_YOU.has(variant));
    if (!isFirst && (afterPunctuation || startsClause)) clause += 1;
    tokens.push({ word, start, end: start + text.length, clause });
    previousEnd = start + text.length;
  }
  return tokens;
}

/** The word as written, and without a leading و or ف ("وقالي", "فهددني"). */
function candidates(word: PreparedWord): string[] {
  const result: string[] = [];
  for (const variant of word.variants) {
    result.push(variant);
    if ((variant.startsWith("و") || variant.startsWith("ف")) && variant.length > 2) {
      result.push(variant.slice(1));
    }
  }
  return result;
}

/** The strongest reporting form that starts at this word and stays inside its clause. */
function formAt(tokens: readonly Token[], index: number): Level | undefined {
  const token = tokens[index];
  if (!token) return undefined;
  let found: Level | undefined;
  for (const candidate of candidates(token.word)) {
    for (const form of FORMS.get(candidate) ?? []) {
      if (!restMatches(tokens, index, form.words, token.clause)) continue;
      if (form.level === AGAINST_ME) return AGAINST_ME;
      found = OTHER;
    }
  }
  return found;
}

function restMatches(tokens: readonly Token[], index: number, words: readonly string[], clause: number): boolean {
  for (let offset = 1; offset < words.length; offset++) {
    const token = tokens[index + offset];
    const expected = words[offset];
    if (!token || token.clause !== clause || expected === undefined) return false;
    if (!token.word.variants.includes(expected)) return false;
  }
  return true;
}

const NOT_REPORTED: ReportedSpeech = { level: "none", secondPerson: false, rideAlong: false };

/**
 * Reads one message. `containsInsult` answers whether a piece of text holds a word of the
 * suspect list (the filter passes its own matcher); it is asked about the part of the
 * message that is NOT reported speech.
 */
export function analyzeReportedSpeech(
  text: string,
  containsInsult: (prepared: PreparedText) => boolean,
): ReportedSpeech {
  const normalized = normalizeText(text);
  const tokens = tokenize(normalized);

  let level: ReportedLevel = "none";
  /** For each clause with a reporting form: where its first one starts. */
  const reportedFrom = new Map<number, number>();
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const found = formAt(tokens, index);
    if (!token || found === undefined) continue;
    if (found === AGAINST_ME || level === "none") level = found;
    if (!reportedFrom.has(token.clause)) reportedFrom.set(token.clause, token.start);
  }
  if (level === "none") return NOT_REPORTED;

  const secondPerson = tokens.some((token) => candidates(token.word).some((word) => SECOND_PERSON.has(word)));

  // The reported part of a clause runs from its reporting verb to its end. Everything else is
  // the sender's own words: blank the reported parts out and look for an insult in the rest.
  // The digit keeps single letters on both sides of a gap from being read as one spaced word.
  let ownWords = "";
  let cursor = 0;
  for (const [clause, start] of reportedFrom) {
    let end = start;
    for (const token of tokens) if (token.clause === clause) end = token.end;
    ownWords += `${normalized.slice(cursor, start)} 0 `;
    cursor = end;
  }
  ownWords += normalized.slice(cursor);
  const rideAlong = containsInsult(prepareText(ownWords));

  return { level, secondPerson, rideAlong };
}
