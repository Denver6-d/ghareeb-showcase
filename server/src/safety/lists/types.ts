/**
 * One reviewable word list, in two tiers. Write entries in ordinary spelling: the filter
 * normalizes them (diacritics, أ/إ/آ, ة, digits, letter case) exactly as it normalizes messages.
 *
 * How entries match (both tiers):
 * - A single word matches as a whole word only. Arabic words also match with the common
 *   prefixes (ال، و، ف، ب، ك، ل، يا) and an attached pronoun (ـي، ـك، ـه، ـها، ـهم، ـكم، ـنا، ـج).
 *   Latin words also match with a plural "s".
 * - An entry with spaces is a phrase: its words must appear next to each other, in order.
 * - Plurals and other forms of a word are separate entries.
 */
export interface SafetyWordList {
  /**
   * Terms that are never used innocently: explicit sexual terms and severe slurs.
   * Blocked locally, always, with error message_blocked, even when the moderation service is off.
   */
  readonly hardBlock: readonly string[];
  /**
   * Words that can appear in an innocent sentence, in self-talk ("أشعر بأني بصل") or in
   * quoted speech ("أبي قال لي: أنت بصل"). They are NEVER blocked locally. A message that
   * contains one is checked by the moderation service with the stricter "suspect" thresholds
   * (harassment and hate). If the service is off, slow or failing, the message is delivered.
   */
  readonly suspect: readonly string[];
}
