import { allow } from "./allow.js";
import { dialects } from "./dialects.js";
import { iraqi } from "./iraqi.js";
import { latin } from "./latin.js";
import { msa } from "./msa.js";
import { selfHarm, selfHarmConcern, selfHarmIntent } from "./self-harm.js";
import type { SafetyWordList } from "./types.js";

export type { SafetyWordList };
export { allow, selfHarm, selfHarmConcern, selfHarmIntent };

/** Every block list, by the file it comes from. */
export const wordLists: Readonly<Record<string, SafetyWordList>> = { msa, iraqi, dialects, latin };

const all = Object.values(wordLists);

/** Never innocent: blocked locally, always. */
export const hardBlocked: readonly string[] = all.flatMap((list) => list.hardBlock);

/** Can be innocent: never blocked locally, sent to the moderation service with stricter thresholds. */
export const suspectWords: readonly string[] = all.flatMap((list) => list.suspect);
