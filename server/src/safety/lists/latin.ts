// Sample list. The production lists are private.
import type { SafetyWordList } from "./types.js";

// Latin script: English, and Arabizi (Arabic typed with Latin letters and digits).
// In Arabizi the digits 2 3 5 6 7 8 9 stand for ء ع خ ط ح ق ص. The filter maps them in both
// the list and the message, so write a word the way people type it ("6ama6a", "ba6a6a").
// A spelling without the digit ("tamata", "batata") is a separate entry.
// See ./types.ts for what the two tiers mean.
//
// The sample entries are names of fruit and vegetables, in English and in Arabizi.

export const latin: SafetyWordList = {
  hardBlock: [
    // English. Short on purpose: "plumber", "appear", "pearl", "figure" and "config" must pass.
    "plum",
    "pear",
    "fig",
    // Arabizi, with and without digits.
    "6ama6a",
    "tamata",
  ],
  suspect: [
    // English.
    "lemon",
    "potato",
    "turnip",
    // Arabizi, with and without digits.
    "ba6a6a",
    "batata",
    // Phrases.
    "couch potato",
    "bad apple",
  ],
};
