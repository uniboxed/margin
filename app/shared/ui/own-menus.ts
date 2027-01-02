// A right-click where Margin has no menu opens none in its own windows. The engine's own is a web page's: over the
// sidebar's empty part it said "Reload" and made Margin's page anew, and beside a field in use macOS put its AutoFill in
// it (2026-12-28). A field keeps it (Cut, Copy, Paste), and so do selected words.
// (Margin.app's web view leaves out what it still gets: app/platforms/macos/shell/OverlayWebView.swift `keepsMenu`.)

const FIELDS = 'textarea,[contenteditable]:not([contenteditable="false"]),input:not([type="button"],[type="checkbox"],[type="radio"],[type="range"],[type="color"])';
const seen = new WeakSet<Event>();

/** That rule in a page, or in a closed root of its own (nothing outside one sees what in it was pressed). */
export function ownMenusOnly(root: Document | ShadowRoot) {
  root.addEventListener('contextmenu', (e) => {
    if (seen.has(e)) return;
    seen.add(e);
    const at = e.composedPath()[0] as Element | undefined;
    if (e.defaultPrevented || at?.closest?.(FIELDS)) return;
    // (WebKit tells nobody what's selected in a closed root: there, words that can be. It selects the one pressed; with none, the
    // app's web view leaves its menu out.)
    if (at && !('getSelection' in root)) { if (getComputedStyle(at).webkitUserSelect === 'text') return; }
    const words = (root as Document).getSelection?.();
    if (at && words && !words.isCollapsed && words.containsNode(at, true)) return;
    e.preventDefault();
  });
}
