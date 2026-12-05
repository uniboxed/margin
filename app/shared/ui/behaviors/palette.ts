// The command palette's field (`m-input="palette"`) and keys, as Arcadia's
// palette (themes/arcadia/palette.js): the field shows `palette.query`, is
// focused as the palette opens and emptied as it closes (a theme's `m-if`
// keeps its block, field and all, for the next time); typing re-ranks the
// rows (the view model ranks them: shared/search.ts); ↓/↑ (and ⌃N/⌃P) move
// the selection, wrapping; Enter runs the selected row (palette.run), ⌥⏎ in a split, ⌘⏎ in a tab behind (the palette
// staying open), ⌥⌘⏎ in the preview card (Arc's: extension/shared/palette-ways.ts); Escape
// closes. Tab: a site's search (on a site's name), or the Actions scope (with
// nothing typed: Margin's commands only; Tab again leaves it). The pointer resting on a row selects it, and pressing one keeps
// the focus in the field. A history row's ✕ (and ⇧⌫ on one reached with ↑/↓, ⇧⌦ on the selected one) deletes it.
// The new-tab palette (`palette.newTab`) is the same.
// Closed, the focus goes back where it was, unless what was chosen opens a
// new tab (what's typed meanwhile would go into the page left).
// Also the new-tab launcher's field (`m-input="launcher"`): Enter runs it.
// It has the focus as the launcher shows, except at the runtime's first
// drawing in a host that says not to (`focusLauncherAtMount` false: Margin.app's
// overlay, not on screen yet then); that host says when (`focusLauncher`).
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { siteFor } from '../../../../extension/shared/site-search.ts';
import { ACTIONS_SCOPE } from '../../../../extension/shared/search.ts';

export function installPalette(rt: Rt) {
  const { view, container } = rt;
  let wasOpen = false;
  let field: HTMLInputElement | null = null; // the field last shown (it stays in its block while closed)
  let restoreFocus: any = null;
  let reveal = false; // the selection moved by a key: keep it in view
  // The selection moved to a row by ↑/↓ since the last thing typed: ⇧⌫ deletes a history row then (typing a capital
  // and correcting it with ⇧ still held never deletes one).
  let navigated = false;
  let launcherShown = false;
  let drawn = false; // the runtime's first drawing is past
  const editable = (el: Element | null) => !!el && (el.localName === 'input' || el.localName === 'textarea' || el.localName === 'select' || (el as HTMLElement).isContentEditable);

  const isField = (el: EventTarget | null) => !!el && view.inputs.get(el as Element) === 'palette';
  const active = () => {
    const root = ((container.nodeType === 9 ? container : container) as any);
    return root.activeElement ?? rt.doc.activeElement;
  };

  function move(delta: number) {
    const rows = rt.vm?.palette.rows ?? [];
    if (!rows.length) return;
    const at = rows.findIndex((r) => r.selected);
    const next = ((at < 0 ? 0 : at) + delta + rows.length) % rows.length;
    reveal = true;
    navigated = true;
    rt.setUi({ palette: { ...rt.ui.palette, selected: next } });
  }

  // The new-tab launcher's field (`m-input="launcher"`, Arcadia's #query):
  // Enter goes to what's typed (an address) or searches for it, as the
  // palette's first row would, in this tab.
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.isComposing || view.inputs.get(e.target as Element) !== 'launcher') return;
    e.preventDefault();
    rt.runQuery((e.target as HTMLInputElement).value);
  });

  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (!isField(e.target) || e.isComposing || !rt.ui.palette.open) return;
    // → or End with the completion shown: taken, what's typed is the whole text now (the caret to its end, as usual).
    if ((e.key === 'ArrowRight' || e.key === 'End') && !e.shiftKey && rt.vm?.palette.completion) {
      const field = e.target as HTMLInputElement;
      if (field.selectionEnd === field.value.length && field.selectionStart === (rt.ui.palette.query ?? '').length) {
        rt.setUi({ palette: { ...rt.ui.palette, query: field.value, noComplete: true } });
        rt.host.suggest?.(field.value);
        rt.host.searchHistory?.(field.value);
      }
      return;
    }
    // (`restore`: what was typed before it back in the field; else the field emptied.)
    const leaveSite = (restore = true) => {
      const p = rt.ui.palette;
      const text = restore ? p.before ?? '' : '';
      rt.setUi({ palette: { ...p, site: null, query: text, before: undefined, selected: 0, noComplete: true } });
      rt.host.suggest?.(text);
      rt.host.searchHistory?.(text);
    };
    // Site search (Arc's): Tab on a site's name or domain searches that site (its pill in the field, what was typed
    // kept to come back to); a Backspace in the empty field leaves it, what was typed back; Escape leaves it with the
    // field emptied, the palette open (seen on Arc 1.174.3, 2026-12-05). Tab otherwise keeps the focus in the field.
    // The Actions scope (Arc's, its "Actions" pill: Margin's commands only, shared/search.ts ACTIONS_SCOPE): Tab with
    // nothing typed, and Tab again with nothing typed back out (Arc's toggle between the two), or as a site's.
    if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const p = rt.ui.palette;
      const typed = p.query ?? '';
      if (p.site === ACTIONS_SCOPE) { if (!typed) leaveSite(); return; }
      const site = p.site ? null : siteFor(typed);
      if (site) rt.setUi({ palette: { ...p, site: site.id, before: typed, query: '', selected: 0, noComplete: true } });
      else if (!p.site && !typed.trim()) rt.setUi({ palette: { ...p, site: ACTIONS_SCOPE, before: typed, query: '', selected: 0, noComplete: true } });
      return;
    }
    if (rt.ui.palette.site && e.key === 'Backspace' && (e.target as HTMLInputElement).value === '') { e.preventDefault(); leaveSite(); return; }
    // A history row deleted from the keys (Arc's "Delete Suggestion"): ⇧⌫ on one reached with ↑/↓, or ⇧⌦ (Chrome's
    // ⇧Delete) on the selected one. The palette stays open, the next row in its place.
    if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && ((e.key === 'Backspace' && navigated) || e.key === 'Delete')) {
      const row = rt.vm?.palette.rows.find((r) => r.selected);
      if (row?.deletable) {
        e.preventDefault();
        rt.dispatch('palette.forget', row.id, 'behavior');
        return;
      }
    }
    if (rt.ui.palette.site && e.key === 'Escape') { e.preventDefault(); leaveSite(false); return; }
    if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) move(1);
    else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) move(-1);
    else if (e.key === 'Enter') {
      // (With ⌥, ⌘ or both held: in a split, behind, in the preview card, Arc's: the runtime asks
      // extension/shared/palette-ways.ts from the keys this event carries. Keys that open nothing: nothing.)
      const id = rt.vm?.palette.selected;
      if (id != null) rt.dispatch('palette.run', id, 'behavior', { event: e });
    } else if (e.key === 'Escape') rt.dispatch('palette.close', undefined, 'behavior');
    else return;
    e.preventDefault();
  });
  // The pointer over a row selects it; a press on one keeps the field focused.
  rt.listen(container, 'pointermove', (e: PointerEvent) => {
    if (!rt.ui.palette.open) return;
    const hit = view.actionAt(e.target);
    if (hit?.name !== 'palette.run' && hit?.name !== 'palette.forget') return;
    const index = (rt.vm?.palette.rows ?? []).findIndex((r) => r.id === hit.arg);
    if (index >= 0 && index !== rt.ui.palette.selected) rt.setUi({ palette: { ...rt.ui.palette, selected: index } });
  });
  rt.listen(container, 'pointerdown', (e: PointerEvent) => {
    const name = view.actionAt(e.target)?.name;
    if (rt.ui.palette.open && (name === 'palette.run' || name === 'palette.forget')) e.preventDefault();
  });
  // A click outside the palette's own layer (the field's ancestor at the top of the theme's tree: its backdrop and
  // its panel), its press begun with it open, closes it, and goes on to what it's on: a theme that leaves the sidebar the person's while it's open
  // (Arcadia's, as Arc's command bar: its rows hovered, scrolled, pressed). A theme whose layer covers the window has
  // no outside to press (its scrim's own press closes it). At the click, not the press: the press saw it open (a
  // double-click on the sidebar's empty part then closes it, never opening it again: ui/behaviors/empty.ts).
  // (Only a press begun with it open: the click that ends a press begun before it opened (the press that opened it, a
  // press still under way as ⌘T opens it) never closes it: Margin.app's ⌘T bar closed again at once, 2026-11-27.)
  let pressedOpen = false;
  rt.listen(container, 'mousedown', () => { pressedOpen = !!rt.ui.palette.open; }, true);
  const outside = (e: MouseEvent) => {
    if (!rt.ui.palette.open || !pressedOpen) return;
    const input = view.input('palette');
    const root = view.rootElement();
    if (!input || !root) return;
    let layer: Element = input;
    while (layer.parentElement && layer.parentElement !== root) layer = layer.parentElement;
    if (layer.parentElement !== root || layer.contains(e.target as Node)) return;
    rt.dispatch('palette.close', undefined, 'behavior');
  };
  rt.listen(container, 'click', outside, true);
  rt.listen(container, 'contextmenu', outside, true);

  return {
    onInput(name: string, value: string) {
      if (name !== 'palette' || !rt.ui.palette.open) return;
      // (What's typed now: a character typed over the completion replaced it; a Backspace took it, or a character, and
      // no completion comes back until the next one typed, as Arc's.)
      const shrank = value.length <= (rt.ui.palette.query ?? '').length;
      rt.setUi({ palette: { ...rt.ui.palette, query: value, selected: 0, noComplete: shrank } });
      // (The engine's suggestions, where the host has them: Margin.app's window; none while a site is searched, as Arc's.)
      navigated = false;
      if (!rt.ui.palette.site) {
        rt.host.suggest?.(value);
        // (Margin's own history's pages for it, the core's: Margin.app's window. None while a site is searched.)
        rt.host.searchHistory?.(value);
      }
    },
    afterRender(vm: ViewModel) {
      // The launcher's field has the focus as the new-tab page shows it
      // (Arcadia's newtab.ts; Safari focuses its address bar instead). Not as
      // the app's overlay first draws (Margin.app starting, a link back, a page
      // reloaded: the overlay isn't on screen, and the window may not be the
      // one the person is in); a launcher that comes later (a new tab) does.
      const atMount = !drawn && rt.host.focusLauncherAtMount === false;
      if (vm.launcher && !launcherShown && !vm.palette.open && !atMount) view.input('launcher')?.focus({ preventScroll: true });
      launcherShown = !!vm.launcher;
      drawn = true;
      const open = !!vm.palette.open;
      if (open) {
        const input = view.input('palette');
        if (input) {
          field = input;
          // (Searching a site: "Search…" ("Ask…" for ChatGPT), Arc's; else the theme's own words, kept from the first
          // time it's drawn.)
          if (!input.dataset.mPlaceholder) input.dataset.mPlaceholder = input.placeholder;
          const placeholder = vm.palette.site ? `${vm.palette.site.verb}…` : input.dataset.mPlaceholder;
          if (input.placeholder !== placeholder) input.placeholder = placeholder;
          // (What's typed, and the selected row's completion after it, selected: Arc's inline completion.)
          const want = vm.palette.query + vm.palette.completion;
          if (input.value !== want) {
            input.value = want;
            if (vm.palette.completion) input.setSelectionRange(vm.palette.query.length, want.length);
          }
          if (!wasOpen) {
            navigated = false;
            const was = active();
            restoreFocus = was && !isField(was) ? was : null;
            input.focus({ preventScroll: true });
            if (rt.ui.palette.selectAll && input.value) input.select?.();
          }
        }
        if (reveal) {
          reveal = false;
          const row = view.actionElements('palette.run').find((el) => view.actionOf(el)?.arg === vm.palette.selected);
          row?.scrollIntoView?.({ block: 'nearest' });
        }
      } else if (wasOpen && field) {
        field.value = '';
      }
      wasOpen = open;
    },
    /** The palette closed: `opensNewTab`, what was chosen opens a new tab (the focus stays out of the page). */
    closed(opensNewTab: boolean) {
      if (field) field.value = '';
      const back = restoreFocus;
      restoreFocus = null;
      if (!opensNewTab && back?.isConnected) back.focus?.({ preventScroll: true });
      else if (field && active() === field) field.blur();
    },
    /** The host's word (the app showed a new window's overlay): the launcher's field takes the focus, if it shows and nothing else of Margin's has it. */
    focusLauncher() {
      if (!rt.vm?.launcher || rt.ui.palette.open || editable(active())) return false;
      const input = view.input('launcher');
      input?.focus({ preventScroll: true });
      return !!input;
    },
    busy: () => false,
  };
}
