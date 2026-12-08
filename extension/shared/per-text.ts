// A function of a text alone, each answer kept: worked out once per text, not once per row each time the sidebar is
// built (2026-12-08: a tab switch rebuilt every row's view, each parsing its address and checking its icon's whole
// base64 again, two thirds of the switch's own work). The answers are dropped all at once past `kept` of them, or past
// `chars` of the texts kept: the texts are its own copies (each update's state is parsed anew), so what it holds stays
// small (a text longer than `chars` isn't kept at all: a `data:` page's address, megabytes). Only for a function whose
// answer depends on nothing but its text, and that's never changed by whoever gets it (an object answer is frozen).
// (`normalizeUrl`, shared/view.ts, keeps its answers the same way.)

export function perText<A, T>(fn: (text: A) => T, { kept = 4000, chars = 1_000_000 }: { kept?: number, chars?: number } = {}): (text: A) => T {
  const answers = new Map<string, T>();
  let held = 0;
  return (text: A) => {
    if (typeof text !== 'string') return fn(text);
    if (answers.has(text)) return answers.get(text) as T;
    const made = fn(text);
    const answer = made !== null && typeof made === 'object' ? Object.freeze(made) : made;
    if (text.length > chars) return answer;
    if (answers.size >= kept || held + text.length > chars) { answers.clear(); held = 0; }
    answers.set(text, answer);
    held += text.length;
    return answer;
  };
}
