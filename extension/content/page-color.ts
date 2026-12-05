// A page's background colour, for Margin.app's quiet loader (issue #43; docs/PROTOCOL.md `hostShow`'s `color`): when
// Safari is a moment late bringing this page's tab to the front, Margin.app covers its place with this colour instead
// of its loader, so a short wait looks like the page coming in, not a loader's flash.
//
// What's read: the colour the page's canvas is painted with, as CSS paints it: the root element's background, else the
// body's (the canvas takes the body's when the root has none), else the browser's own canvas, white in a light page.
// Only an opaque colour is said: a background image or gradient, a see-through colour, or a page in dark colours with
// no colour of its own (its canvas the browser's dark one, which isn't readable from here) say nothing: Margin draws the
// theme's own colour then. Read only, from the computed style: nothing is added to the page.

type Style = { backgroundColor: string, backgroundImage: string, colorScheme?: string };

/** The colour as `#rrggbb` (lowercase), or null: none to say (see above). `dark`: the system's dark appearance. */
export function pageColor(root: Style | null, body: Style | null, dark: boolean): string | null {
  for (const s of [root, body]) {
    if (!s) continue;
    if (s.backgroundImage && s.backgroundImage !== 'none') return null;
    const c = rgb(s.backgroundColor);
    if (c === undefined) return null; // (a colour not read: never guessed)
    if (c === null) continue; // (transparent: the next one's)
    return c;
  }
  // (Neither has one: the browser's canvas, white unless the page asks for dark colours and gets them.)
  const scheme = String(root?.colorScheme ?? '').toLowerCase();
  const wantsDark = /\bdark\b/.test(scheme) && (!/\blight\b/.test(scheme) || dark);
  return wantsDark ? null : '#ffffff';
}

/** A computed colour: `#rrggbb` when opaque, null when transparent, undefined when it's neither (see-through, or a
 * form not read). */
export function rgb(value: string): string | null | undefined {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === 'transparent') return null;
  const m = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/.exec(v);
  if (!m) return undefined;
  const alpha = m[4] == null ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
  if (!Number.isFinite(alpha)) return undefined;
  if (alpha <= 0) return null;
  if (alpha < 1) return undefined;
  const parts = [m[1], m[2], m[3]].map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return undefined;
  return '#' + parts.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
}

/** This document's colour now (null: none to say), from its computed styles. */
export function readPageColor(doc: Document = document, win: Window = window): string | null {
  const style = (el: Element | null): Style | null => {
    if (!el) return null;
    const c = win.getComputedStyle(el);
    return { backgroundColor: c.backgroundColor, backgroundImage: c.backgroundImage, colorScheme: c.getPropertyValue('color-scheme') };
  };
  const dark = !!win.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
  return pageColor(style(doc.documentElement), style(doc.body), dark);
}
