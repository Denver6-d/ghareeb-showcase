// Sample list. The production lists are private.
import type { SafetyWordList } from "./types.js";

// Iraqi dialect. In the production list, words are listed in each spelling people type: with
// گ and چ, and with the ك, ق and ج that people use when their keyboard lacks those letters.
// See ./types.ts for what the two tiers mean.
//
// Most Iraqi name-calling (چلب، زمال، مطي، اثول، سرسري…) is used jokingly between friends,
// so it is deliberately in NEITHER tier, here and in the production list.
//
// The sample entries are Iraqi names of vegetables.

export const iraqi: SafetyWordList = {
  hardBlock: ["طماطة", "بيتنجان"],
  suspect: ["شلغم", "راس شلغم"],
};
