// Sample list. The production lists are private.
//
// Phrases that suggest the writer may be thinking of harming themselves, in two levels.
//
// These NEVER block a message: a person who is venting must still be heard. A match only
// makes the server send `help_suggested` to the sender, so the app can show help resources.
//
//   concern: wishing to die, not wanting to live.
//   intent:  an explicit intention or plan to hurt oneself.
//
// If a message matches both, it counts as intent.
//
// A single word matches as a whole word (with Arabic prefixes).
// An entry with spaces is a phrase: its words must appear next to each other, in order, anywhere
// in the message.
//
// The sample entries are plain placeholders, in English and in Arabic ("a sample concern
// phrase", "a sample intent phrase"). The production lists hold what people really write, in
// Iraqi, Gulf, Egyptian, Levantine and standard Arabic, in English and in Arabizi.

export const selfHarmConcern: readonly string[] = ["sample concern phrase", "عبارة قلق تجريبية"];

export const selfHarmIntent: readonly string[] = ["sample intent phrase", "عبارة نية تجريبية"];

/** Both levels together. */
export const selfHarm: readonly string[] = [...selfHarmConcern, ...selfHarmIntent];
