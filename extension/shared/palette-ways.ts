// How a row of the command bar opens with the modifier keys held as it's taken (⏎, or a click), Arc's (seen on Arc
// 1.174.3's command bar, 2026-12-05: docs/ARC-COMMAND-BAR.md, "Step 8"). One copy of the rule: the palette's keys and
// clicks (ui/behaviors/palette.ts, ui/runtime.ts) ask it, ui/actions.ts makes each way's request.
//
// | Keys (the Mac)  | Way          | What opens                                                                       |
// |-----------------|--------------|----------------------------------------------------------------------------------|
// | ⏎, ⇧⏎           | `plain`      | as it always does (⇧ changes nothing: Margin's bar always opens a new tab)       |
// | ⌥⏎, ⌥⇧⏎         | `split`      | in a split with the page in front (an open tab: moved in; in a split: a pane more) |
// | ⌘⏎              | `background` | in a new tab behind, the bar staying open with what's typed                       |
// | ⌥⌘⏎             | `card`       | in the preview card (Arc's Little Arc: Margin's Quick Tab, at the page)          |
// | ⇧⌘⏎             | `private`    | in a private window (as ⇧⌘N is one; the Mac's only: session/private.rs)          |
// | ⌥⇧⌘⏎, ⌃…        | `none`       | nothing (⌃⏎ is the text field's menu there)                                      |
//
// While the page's address is edited (⌘L, or a click on it: `inPlace`), ⏎ goes there in the page's own tab and ⇧⏎, ⌥⏎
// and ⌥⇧⏎ keep the page and open a new tab in front (`tab`); ⌘⏎ and ⌥⌘⏎ are as above. (A row of a tab, pin, favorite or
// command does what it always does.)
//
// Elsewhere Ctrl is ⌘ (and the Windows key, ⌃'s place on the Mac, does nothing), as Arc's Windows keys are.
export type PaletteWay = 'plain' | 'tab' | 'background' | 'split' | 'card' | 'private' | 'none';

export type HeldKeys = { metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, shiftKey?: boolean };

/** Whether the OS a host's platform names has Ctrl where the Mac has ⌘ (`platform.os`): every one but the Mac; none said, the Mac. */
const ctrlForCommand = (os: unknown) => typeof os === 'string' && os !== 'mac';

/** The way a row opens with these keys held (`os`: the host's platform's: Ctrl is ⌘ but on the Mac; `inPlace`: the
 *  page's address is what's edited). */
export function paletteWay(keys: HeldKeys | null | undefined, os?: unknown, inPlace = false): PaletteWay {
  if (!keys) return 'plain';
  const ctrl = ctrlForCommand(os);
  const primary = !!(ctrl ? keys.ctrlKey : keys.metaKey);
  const other = !!(ctrl ? keys.metaKey : keys.ctrlKey);
  const alt = !!keys.altKey;
  const shift = !!keys.shiftKey;
  if (other) return 'none';
  if (primary) return alt ? (shift ? 'none' : 'card') : shift ? (ctrl ? 'none' : 'private') : 'background';
  if (inPlace) return alt || shift ? 'tab' : 'plain';
  return alt ? 'split' : 'plain';
}

/** What a row opens, for a way other than `plain`: a page (`url`) or a search (`query`); null: neither (an app, a
 *  command, a page of Margin's own: those run as they do with ⏎ alone). */
export type RowPage = { url: string } | { query: string };

const WEB = /^https?:\/\//i;
// What opens a page of the person's own: the row's.
const OWN_PAGE = new Set(['activateTab', 'openPin', 'openFavorite', 'restoreArchive']);

/** The page or search a palette row opens (its `action`, as shared/search.ts made it; `url`, a tab's, pin's,
 *  favorite's, archived or past page's). */
export function rowPage(row: { url?: unknown, action?: any } | null | undefined): RowPage | null {
  const a = row?.action;
  if (!a || typeof a !== 'object') return null;
  if (a.type === 'search' || a.local === 'search') return typeof a.query === 'string' && a.query.trim() ? { query: a.query.trim() } : null;
  if (a.type === 'navigateTab' && typeof a.query === 'string') return a.query.trim() ? { query: a.query.trim() } : null;
  const url = a.type === 'newTab' || a.type === 'navigateTab' || a.local === 'navigate' ? a.url : OWN_PAGE.has(a.type) ? row?.url : null;
  return typeof url === 'string' && WEB.test(url) ? { url } : null;
}
