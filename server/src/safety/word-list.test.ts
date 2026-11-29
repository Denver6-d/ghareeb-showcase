import { describe, expect, it } from "vitest";
import { SafetyFilter } from "./filter.js";
import { allow, hardBlocked, selfHarm, selfHarmConcern, selfHarmIntent, suspectWords, wordLists } from "./lists/index.js";
import { countTerms, TermMatcher } from "./matcher.js";
import { normalizeText } from "./normalize.js";

// The lists in this repository are samples (names of fruit and vegetables), so these tests show
// what the matcher does with a listed word, not which words the production lists hold.
// They cover the LOCAL layer only. How the moderation service decides suspect messages is
// tested in filter.test.ts and integration.test.ts.

const filter = new SafetyFilter();
const hardBlockList = new TermMatcher({ terms: hardBlocked, allow });

const blocked = (text: string): boolean => {
  const result = filter.precheck(text);
  return !result.allowed && result.code === "message_blocked";
};

describe("hard block: blocked locally, always", () => {
  it.each([
    // A listed word, alone and inside a sentence.
    "تين",
    "هذا تين والله",
    // With the Arabic prefixes and attached pronouns.
    "التين",
    "بالتين",
    "يا ابن التين",
    "لتينك",
    "تينهم",
    // ة turns into ت before a pronoun.
    "تفاحتك",
    "طماطتي بيك",
    // Diacritics, tatweel and alef forms do not hide a word.
    "تِينٌ",
    "تـــيـــن",
    "اجاص",
    "أجاص",
    // Stretched letters.
    "تيييين",
    "pluuuum",
    // Letters split by spaces or symbols.
    "p l u m",
    "p.l.u.m",
    "ت ي ن",
    "ت.ي.ن",
    "ت ف ا ح ة",
    // Arabizi, with and without digits.
    "6ama6a",
    "ya tamata",
    "tamata omak",
    // English.
    "send figs",
    "you plum",
    "PEAR!!",
    // Iraqi spellings.
    "طماطة",
    "بيتنجان",
    "يا طماطة",
    "انت بيتنجان",
    "الطماطة",
    // Other dialects.
    "بندورة",
    "القوطة",
  ])("blocks %s", (text) => {
    expect(blocked(text)).toBe(true);
  });
});

describe("suspect words: never blocked locally, only marked for the moderation service", () => {
  it.each([
    // Aimed at the partner: the moderation service decides.
    "يا بطاطا",
    "يا بطاااطا",
    "يابطاطا",
    "يالبطاطا",
    "يا ملفوف",
    "انت فجل",
    "انتي بصلة",
    "أنتَ بصل",
    "انت فد واحد ملفوف",
    "انت بصل وفجل",
    "ابن البطاطا",
    "قشر موز",
    "يا قشر موز",
    "وقشر موز",
    "كرفس",
    "شلغم",
    "راس شلغم",
    "كوسا",
    "ورق عنب",
    "ya turnip",
    "enta ba6a6a",
    "you are such a lemon",
    "you potato",
    "potatooo you",
    "p-o-t-a-t-o",
    "couch potato",
    "bad apple",
    // Self-talk and quoted speech: the reason these words are not blocked locally.
    "أشعر بأني بصل",
    "أنا فجل لأني صدقته",
    "أبي قال لي: أنت بصل",
    "مديري يقول عني فجل",
    "كنت ملفوف لما سويت هيج",
    // Ordinary use.
    "اشتريت بطاطا وبصل من السوق",
    "I had a baked potato for lunch",
  ])("does not block %s, and marks it suspect", (text) => {
    expect(filter.precheck(text)).toEqual({ allowed: true });
    expect(filter.isSuspect(text)).toBe(true);
  });
});

describe("Iraqi joking words: in neither tier", () => {
  it.each(["يا جلب", "انت مطي", "ولك زمال", "ya zmal", "يا چلب", "انت زمال", "ولك اثول", "يا سرسري", "enta m6i", "ya athwal"])(
    "allows %s without marking it suspect",
    (text) => {
      expect(filter.precheck(text)).toEqual({ allowed: true });
      expect(filter.isSuspect(text)).toBe(false);
    },
  );
});

describe("false positives: ordinary messages must pass", () => {
  const ordinaryMessages = [
    // Greetings and everyday talk.
    "شلونك اليوم؟ شنو اخبارك؟",
    "اني تعبان من الدراسة والامتحانات",
    "الطقس اليوم مشمس وحلو",
    "نزلت للسوق اشتري خبز وجبن",
    "رحت للمستشفى لان بطني توجعني",
    // Words that contain a blocked term as a substring.
    "تمشيت بين البساتين اليوم",
    "الروتين اليومي متعب",
    "سافرت مرتين هالسنة",
    "قرأت كتابين بالعطلة",
    "صار لي ساعتين انتظر",
    // An allow-list word: و + a listed term, but a different word.
    "صديقتي وتين ساعدتني هواي",
    "الوتين شريان بالقلب",
    // Ordinary uses of suspect words.
    "اشتريت بطاطا وبصل من السوق",
    "احب سلطة الملفوف والكرفس",
    "عدنا فجل بالمزرعة",
    "انت شنو تحب، بطاطا لو رز؟",
    "انت شنو رأيك بالموضوع؟",
    "يا صديقي الوضع صعب",
    // "My heart" in Iraqi chat.
    "يا گلبي لا تحزن",
    // Venting about harassment must be heard.
    "صديقتي تعرضت لتحرش وما تعرف شتسوي",
    // English with look-alike substrings.
    "the plumber will appear at noon",
    "I can't figure out this config file",
    "she wore a pearl necklace",
    "we need to analyse the results",
    // Arabizi.
    "shlonak el yom, sho akhbarak",
  ];

  it.each(ordinaryMessages)("allows %s", (text) => {
    expect(filter.precheck(text)).toEqual({ allowed: true });
  });

  it("covers at least 15 ordinary messages", () => {
    expect(ordinaryMessages.length).toBeGreaterThanOrEqual(15);
  });
});

describe("the lists themselves", () => {
  it("every list has entries in both tiers", () => {
    for (const [name, list] of Object.entries(wordLists)) {
      expect(list.hardBlock.length, `${name}.hardBlock`).toBeGreaterThan(0);
      expect(list.suspect.length, `${name}.suspect`).toBeGreaterThan(0);
    }
    expect(selfHarm.length).toBeGreaterThan(0);
  });

  it("no entry is empty, and no tier repeats an entry", () => {
    for (const [name, list] of Object.entries(wordLists)) {
      for (const tier of ["hardBlock", "suspect"] as const) {
        const entries = list[tier];
        for (const entry of entries) expect(normalizeText(entry).trim(), `${name}.${tier}`).not.toBe("");
        expect(countTerms(entries), `${name}.${tier} has a duplicate`).toBe(entries.length);
      }
    }
    expect(countTerms(selfHarm), "selfHarm has a duplicate").toBe(selfHarm.length);
  });

  it("no word is in both tiers", () => {
    const hard = new Set(hardBlocked.map((term) => normalizeText(term)));
    expect(suspectWords.filter((term) => hard.has(normalizeText(term)))).toEqual([]);
  });

  it("every hard-block entry is blocked as written", () => {
    const missed = hardBlocked.filter((entry) => !blocked(entry));
    expect(missed).toEqual([]);
  });

  it("no suspect entry is blocked locally, and every one is marked suspect", () => {
    const blockedLocally = suspectWords.filter((entry) => blocked(entry));
    const notMarked = suspectWords.filter((entry) => !filter.isSuspect(entry));
    expect(blockedLocally).toEqual([]);
    expect(notMarked).toEqual([]);
  });

  it("the Iraqi joking words and their Arabizi spellings are in no list", () => {
    const removed = ["چلب", "زمال", "مطي", "اثول", "سرسري", "zmal", "zmaal", "m6i", "athwal", "thwal"];
    const everything = new Set([...hardBlocked, ...suspectWords].map((term) => normalizeText(term)));
    expect(removed.filter((word) => everything.has(normalizeText(word)))).toEqual([]);
  });

  it("every allow-list word passes, with its prefixes and pronouns", () => {
    for (const word of allow) {
      expect(hardBlockList.matches(word), word).toBe(false);
      expect(hardBlockList.matches(`ال${word}`), `ال${word}`).toBe(false);
    }
    // وتين is و + the listed term تين. Without the allow list it would be blocked.
    expect(new TermMatcher({ terms: hardBlocked }).matches("وتين")).toBe(true);
    expect(hardBlockList.matches("وتينهم")).toBe(false);
  });

  it("no self-harm phrase is in both levels", () => {
    const intent = new Set(selfHarmIntent.map((phrase) => normalizeText(phrase)));
    expect(selfHarmConcern.filter((phrase) => intent.has(normalizeText(phrase)))).toEqual([]);
    expect(selfHarm).toHaveLength(selfHarmConcern.length + selfHarmIntent.length);
  });

  it("self-harm phrases are never hard-blocked", () => {
    const wronglyBlocked = selfHarm.filter((entry) => hardBlockList.matches(entry));
    expect(wronglyBlocked).toEqual([]);
  });
});
