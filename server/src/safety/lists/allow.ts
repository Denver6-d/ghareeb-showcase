// Sample list. The production lists are private.
//
// Innocent words that would otherwise be blocked, because they are a listed term plus one of
// the prefixes or suffixes the filter accepts.
//
// Most innocent look-alikes need no entry here: the filter matches whole words, so "بساتين",
// "روتين" and "figure" never match. Add a word only when a real message was wrongly blocked.
// Write the bare word: prefixes and attached pronouns are handled (الوتين، بوتينهم).

export const allow: readonly string[] = [
  // و + تين would match the sample term "تين". وتين is a first name, and the word for the aorta.
  "وتين",
];
