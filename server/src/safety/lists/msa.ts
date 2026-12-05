// Sample list. The production lists are private.
import type { SafetyWordList } from "./types.js";

// Modern Standard Arabic, and words understood across the Arab world.
// See ./types.ts for what the two tiers mean.
//
// Every sample entry is the name of a fruit or a vegetable: obviously harmless, and impossible
// to mistake for a real list. They were picked for their spelling, so that the tests can still
// show what the matcher does with prefixes, pronouns, ة and the forms of alef.

export const msa: SafetyWordList = {
  hardBlock: [
    // Short, so that longer innocent words contain it (بساتين، روتين، وتين).
    "تين",
    // Ends in ة, which turns into ت before a pronoun (تفاحتك).
    "تفاحة",
    // Starts with إ, also typed ا and أ.
    "إجاص",
  ],
  suspect: [
    "بطاطا",
    "بصل",
    "فجل",
    "ملفوف",
    "كرفس",
    // A phrase: the two words must be next to each other, in this order.
    "قشر موز",
  ],
};
