// DOM helpers for Margin's content script and the UI's view model. Pages
// hold no element of Margin's own (Margin 2: Margin.app draws its UI); what's
// left here is test marks and addresses.

import { perText } from './per-text.ts';

// State kept for tests and nothing else: only under a test harness, which
// sets this in Margin's world. `target`: anything with a `dataset`
// (content/core.ts keeps one of its own, `Margin.content.marks()`).
/** @param value (none: taken off) */
function mark(target: { dataset: Record<string, string | undefined> }, key: string, value?: string) {
  if (!((globalThis as any).__marginMarks)) return;
  if (value === undefined) delete target.dataset[key];
  else target.dataset[key] = value;
}

// (Each address's host worked out once: shared/per-text.ts.)
const hostOf = perText((url: string | null | undefined) => {
  try {
    return new URL(url as string).hostname.replace(/^www\./, ''); // (none: it throws, and that's caught)
  } catch {
    return '';
  }
});

export { mark, hostOf };
