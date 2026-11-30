import { describe, expect, it } from "vitest";
import {
  collapseRepeats,
  joinSpacedLetters,
  mapArabiziDigits,
  normalizeText,
  prepareText,
  repeatVariants,
  splitWords,
  wordsWithInnerSymbolsRemoved,
} from "./normalize.js";

describe("normalizeText", () => {
  it("removes diacritics", () => {
    expect(normalizeText("بَطَاطَا")).toBe("بطاطا");
    expect(normalizeText("مُحَمَّدٌ رَسُولٌ")).toBe("محمد رسول");
    expect(normalizeText("شُكْرًا")).toBe("شكرا");
  });

  it("removes tatweel", () => {
    expect(normalizeText("بـــطـــاطا")).toBe("بطاطا");
    expect(normalizeText("مرحبــــا")).toBe("مرحبا");
  });

  it("unifies the alef forms أ إ آ to ا", () => {
    expect(normalizeText("أحمد")).toBe("احمد");
    expect(normalizeText("إبراهيم")).toBe("ابراهيم");
    expect(normalizeText("آمن")).toBe("امن");
    expect(normalizeText("ٱلله")).toBe("الله");
    // A hamza typed as a separate combining mark gives the same result.
    expect(normalizeText("أحمد")).toBe("احمد");
  });

  it("unifies ى to ي, ة to ه, ؤ to و and ئ to ي", () => {
    expect(normalizeText("على")).toBe("علي");
    expect(normalizeText("مدرسة")).toBe("مدرسه");
    expect(normalizeText("سؤال")).toBe("سوال");
    expect(normalizeText("رئيس")).toBe("رييس");
  });

  it("converts Arabic-Indic and Persian digits to Western digits", () => {
    expect(normalizeText("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
    expect(normalizeText("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
    expect(normalizeText("رقمي ٠٧٧٠ ١٢٣ ٤٥٦٧")).toBe("رقمي 0770 123 4567");
    expect(normalizeText("٣.٥")).toBe("3.5");
  });

  it("lowercases Latin text", () => {
    expect(normalizeText("HeLLo WORLD")).toBe("hello world");
  });

  it("removes invisible characters hidden inside a word", () => {
    expect(normalizeText("ب​ط‍اطا")).toBe("بطاطا");
    expect(normalizeText("pl​um")).toBe("plum");
  });

  it("folds compatibility forms such as full-width letters and ligatures", () => {
    expect(normalizeText("ｐｌｕｍ")).toBe("plum");
    expect(normalizeText("ﻻ")).toBe("لا");
  });

  it("leaves ordinary text alone", () => {
    expect(normalizeText("شلونك اليوم")).toBe("شلونك اليوم");
  });
});

describe("repeated letters", () => {
  it("collapses a letter repeated 3 or more times", () => {
    expect(collapseRepeats("بطاااااطا")).toBe("بطاطا");
    expect(collapseRepeats("حلوووووو")).toBe("حلو");
    expect(collapseRepeats("lemoooooon")).toBe("lemon");
    expect(collapseRepeats("هههههههه")).toBe("ه");
  });

  it("leaves a letter that is only doubled", () => {
    expect(collapseRepeats("الله")).toBe("الله");
    expect(collapseRepeats("class")).toBe("class");
    expect(collapseRepeats("ممتاز")).toBe("ممتاز");
  });

  it("can keep two copies, for words that really have a doubled letter", () => {
    expect(collapseRepeats("appppple", 2)).toBe("apple");
    expect(collapseRepeats("بطاااطا", 2)).toBe("بطااطا");
  });

  it("offers every spelling worth checking for a stretched word", () => {
    expect(repeatVariants("بطاطا")).toEqual(["بطاطا"]);
    expect(repeatVariants("بطاااطا")).toEqual(["بطاااطا", "بطاطا", "بطااطا"]);
    expect(repeatVariants("brrr")).toContain("brrr");
  });
});

describe("letters split by spaces or symbols", () => {
  const joined = (text: string): string[] => joinSpacedLetters(splitWords(normalizeText(text)));

  it("joins letters written one by one", () => {
    expect(joined("p l u m")).toEqual(["plum"]);
    expect(joined("ت ي ن")).toEqual(["تين"]);
    expect(joined("P . L . U . M")).toEqual(["plum"]);
    expect(joined("p-l-u-m")).toEqual(["plum"]);
    expect(joined("ت.ي.ن")).toEqual(["تين"]);
    expect(joined("ت_ي_ن")).toEqual(["تين"]);
  });

  it("finds each run of single letters in a longer message", () => {
    expect(joined("hello a b c world d e")).toEqual(["abc", "de"]);
  });

  it("returns nothing for ordinary text", () => {
    expect(joined("hello world")).toEqual([]);
    expect(joined("شلونك اليوم")).toEqual([]);
    expect(joined("اني و اخوي")).toEqual([]);
  });

  it("removes symbols placed inside a word", () => {
    expect(wordsWithInnerSymbolsRemoved(normalizeText("ت.ين"))).toEqual(["تين"]);
    expect(wordsWithInnerSymbolsRemoved(normalizeText("p-l-u-m"))).toEqual(["plum"]);
    expect(wordsWithInnerSymbolsRemoved(normalizeText("pl.um!!"))).toEqual(["plum"]);
    expect(wordsWithInnerSymbolsRemoved(normalizeText("مرحبا، شلونك؟"))).toEqual([]);
  });
});

describe("Arabizi digits", () => {
  it("maps 2 3 5 6 7 8 9 to ء ع خ ط ح ق ص inside Latin-script words", () => {
    expect(mapArabiziDigits("6ama6a")).toBe("طamaطa");
    expect(mapArabiziDigits("ba6a6a")).toBe("baطaطa");
    expect(mapArabiziDigits("so2al")).toBe("soءal");
    expect(mapArabiziDigits("3arab")).toBe("عarab");
    expect(mapArabiziDigits("5alas")).toBe("خalas");
    expect(mapArabiziDigits("8alb")).toBe("قalb");
    expect(mapArabiziDigits("9a7")).toBe("صaح");
  });

  it("leaves 0, 1 and 4 alone", () => {
    expect(mapArabiziDigits("a0b1c4")).toBe("a0b1c4");
  });

  it("leaves plain numbers and Arabic-script words alone", () => {
    expect(mapArabiziDigits("2026")).toBe("2026");
    expect(mapArabiziDigits("07701234567")).toBe("07701234567");
    expect(mapArabiziDigits("تين7")).toBe("تين7");
  });
});

describe("prepareText", () => {
  it("returns the words in order, with Latin words marked", () => {
    const prepared = prepareText("مرحبا Hello 6ama6a");
    expect(prepared.words.map((w) => w.variants[0])).toEqual(["مرحبا", "hello", "طamaطa"]);
    expect(prepared.words.map((w) => w.latin)).toEqual([false, true, true]);
    expect(prepared.extras).toEqual([]);
  });

  it("adds the words recovered from spaced letters and inner symbols", () => {
    const prepared = prepareText("قال ت ي ن ثم ب.صل");
    expect(prepared.extras.map((w) => w.variants[0])).toEqual(["تين", "بصل"]);
  });
});
