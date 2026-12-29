// What Margin knows about itself, for Ask to answer from: one line for each thing that can be said, written into the app
// at every build (scripts/build.ts: dist/app/facts.json) and handed to the core when the app starts (core/chat/facts.rs).
// Nothing made is kept in git. Almost empty yet: the settings, keys, commands and themes are to come from the code.
export const FACTS_FILE = 'facts.json';

/** One line: `kind` is what it's about, `words` what else people call it. */
export interface Fact { id: string; kind: 'thing'; name: string; words: string[]; text: string }
export interface Facts { v: 1; lines: Fact[] }

export function facts(): Facts {
  return {
    v: 1,
    lines: [
      { id: 'margin', kind: 'thing', name: 'Margin', words: [], text: 'Margin draws its own interface around the pages of the browser you already use, with spaces, pinned tabs, folders and themes.' },
    ],
  };
}
