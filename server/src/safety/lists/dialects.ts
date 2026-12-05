// Sample list. The production lists are private.
import type { SafetyWordList } from "./types.js";

// Nearby dialects: Gulf, Levantine and Egyptian.
// See ./types.ts for what the two tiers mean.
//
// The sample entries are Levantine and Egyptian names of vegetables and dishes.

export const dialects: SafetyWordList = {
  hardBlock: ["بندورة", "قوطة"],
  suspect: ["كوسا", "ورق عنب"],
};
