// The command palette's field (`m-input="palette"`) and keys, as Arcadia's
// palette (themes/arcadia/palette.js): the field shows `palette.query`, is
// focused as the palette opens and emptied as it closes (a theme's `m-if`
// keeps its block, field and all, for the next time); typing re-ranks the
// rows (the view model ranks them: shared/search.ts); ↓/↑ (and ⌃N/⌃P) move
// the selection, wrapping; Enter runs the selected row (palette.run), ⌥⏎ in a split, ⌘⏎ in a tab behind (the palette
// staying open), ⌥⌘⏎ in the preview card (Arc's: extension/shared/palette-ways.ts); Escape
// closes. Tab: a site's search (on a site's name), or the Actions scope (with
// nothing typed: Margin's commands only; Tab again leaves it), as does a press on the hint that says so (palette.scope).
// The pointer resting on a row selects it. The field keeps the keys whatever of the bar is pressed. A history row's ✕
// (and ⇧⌫ on one reached with ↑/↓, ⇧⌦ on the selected one) deletes it.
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
import { ACTIONS_SCOPE, isLocalAddress, type SearchSuggestions } from '../../../../extension/shared/search.ts';
import { arcadiaBuilt } from '../themes/packages.ts';
import { focusToReturn } from '../focus-back.ts';
import { isPrivateWindow } from '../private-window.ts';

export function installPalette(rt: Rt) {
  const { view, container } = rt;
  let wasOpen = false;
  let field: HTMLInputElement | null = null; // the field last shown (it stays in its block while closed)
  let restoreFocus: any = null;
  let reveal = false; // the selection moved by a key: keep it in view
  let editing = false;
  let composing = false;
  let list: HTMLElement | null = null;
  let held = 0; // px, of the list
  let release: ReturnType<typeof setTimeout> | null = null;
  let typedAt = 0;

  // The list keeps the height it had while typing goes on, each letter's rows and the answers to it as they come: it
  // settles once, a moment after the last letter and with what was asked in (or late). Never stale rows, nor new ones
  // held back: only the room of the most there were, as the theme draws them.
  const PAUSE_MS = 400, LATE_MS = 1000;
  function settle() {
    if (release != null) rt.cancel(release);
    release = null;
    if (held) list?.style.removeProperty('min-height');
    held = 0;
  }
  function hold() {
    const height = list ? parseFloat(rt.win.getComputedStyle(list).height) || 0 : 0; // (none: not drawn, with no rows)
    if (height > held) list!.style.minHeight = `${held = height}px`;
  }

  function fitResults(vm: ViewModel) {
    if (!list || !arcadiaBuilt(rt.themeInfo.id)) return;
    const { rows, query, site } = vm.palette;
    if (site || !query.trim() || isLocalAddress(query)) return settle();
    if (editing) typedAt = performance.now();
    else if (release == null) return; // (nothing typed just now: as it comes)
    if (release != null) rt.cancel(release);
    release = null;
    const asked = rows.some((r) => r.isSearch) && rt.state?.settings?.searchSuggestions !== false && !!rt.host.suggest && !isPrivateWindow(rt.state)
      && (rt.state as { search?: SearchSuggestions | null } | null)?.search?.query !== query.trim();
    const left = typedAt + (asked ? LATE_MS : PAUSE_MS) - performance.now();
    if (left <= 0) return settle();
    hold();
    release = rt.later(() => {
      release = null;
      settle();
      view.scheduleLayout();
    }, left);
  }
  // The selection moved to a row by ↑/↓ since the last thing typed: ⇧⌫ deletes a history row then (typing a capital
  // and correcting it with ⇧ still held never deletes one).
  let navigated = false;
  let rowIds = 0; // (names for the rows, for the field to say which is chosen)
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
    const next = at < 0 ? (delta > 0 ? 0 : rows.length - 1) : (at + delta + rows.length) % rows.length;
    reveal = true;
    navigated = true;
    rt.selectPalette(next);
  }

  function suggest(text: string) {
    // (A private window's: nothing typed there is looked up anywhere.)
    if (isLocalAddress(text) || isPrivateWindow(rt.state)) return;
    rt.host.suggest?.(text);
    rt.host.searchHistory?.(text);
  }

  // A site's search or the Actions scope left. (`restore`: what was typed before it back in the field; else the field
  // emptied.)
  function leaveSite(restore = true) {
    const p = rt.ui.palette;
    const text = restore ? p.before ?? '' : '';
    rt.setUi({ palette: { ...p, site: null, query: text, before: undefined, selected: 0, noComplete: true } });
    suggest(text);
  }

  // Tab, or a press on the hint: the site named searched, else Margin's commands with nothing typed, or out of them.
  function scope() {
    const p = rt.ui.palette;
    if (!p.open) return false;
    const typed = p.query ?? '';
    if (p.site === ACTIONS_SCOPE) { if (!typed) leaveSite(); return true; }
    const site = p.site || isPrivateWindow(rt.state) ? null : siteFor(typed);
    if (site) rt.setUi({ palette: { ...p, site: site.id, before: typed, query: '', selected: 0, noComplete: true } });
    else if (!p.site && !typed.trim()) rt.setUi({ palette: { ...p, site: ACTIONS_SCOPE, before: typed, query: '', selected: 0, noComplete: true } });
    return true;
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
    if (!isField(e.target) || composing || e.isComposing || !rt.ui.palette.open) return;
    // → or End with the completion shown: taken, what's typed is the whole text now (the caret to its end, as usual).
    if ((e.key === 'ArrowRight' || e.key === 'End') && !e.shiftKey && rt.vm?.palette.completion) {
      const field = e.target as HTMLInputElement;
      if (field.selectionEnd === field.value.length && field.selectionStart === (rt.ui.palette.query ?? '').length) {
        rt.setUi({ palette: { ...rt.ui.palette, query: field.value, noComplete: true } });
        suggest(field.value);
      }
      return;
    }
    // Site search (Arc's): Tab on a site's name or domain searches that site (its pill in the field, what was typed
    // kept to come back to); a Backspace in the empty field leaves it, what was typed back; Escape leaves it with the
    // field emptied, the palette open (seen on Arc 1.174.3, 2026-12-05). Tab otherwise keeps the focus in the field.
    // The Actions scope (Arc's, its "Actions" pill: Margin's commands only, shared/search.ts ACTIONS_SCOPE): Tab with
    // nothing typed, and Tab again with nothing typed back out (Arc's toggle between the two), or as a site's.
    // (⇧Tab does nothing: nothing else of the bar's takes the keys.)
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (!e.shiftKey) scope();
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
  // (The keys out of the field all the same: Escape still closes the bar.)
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || !rt.ui.palette.open || isField(e.target)) return;
    e.preventDefault();
    rt.dispatch('palette.close', undefined, 'behavior');
  });
  // The pointer over a row selects it.
  function pointAt(target: EventTarget | null) {
    if (!target || !rt.ui.palette.open || composing) return;
    const hit = view.actionAt(target);
    if (hit?.name !== 'palette.run' && hit?.name !== 'palette.forget') return;
    const index = (rt.vm?.palette.rows ?? []).findIndex((r) => r.id === hit.arg);
    if (index >= 0 && index !== rt.ui.palette.selected) rt.selectPalette(index);
  }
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
  // press still under way as ⌘T opens it) never closes it: Margin.app's ⌘T bar closed again at once, 2026-11-27. Nor
  // one begun inside it: what's typed marked with the pointer and let go over the sidebar. Nor one on what stands over
  // it, a notice, a toast or a question: answered, the bar is as it was, what's typed still there, the keys in its field.)
  let pressedOpen = false;
  const over = (e: MouseEvent) => (e.target as Element).closest?.('m-notice, m-toast, m-prompt');
  rt.listen(container, 'mousedown', (e: MouseEvent) => { pressedOpen = !!rt.ui.palette.open && !over(e) && !layerOf()?.contains(e.target as Node); }, true);
  // The palette's own layer (null: not drawn).
  function layerOf(): Element | null {
    const root = view.rootElement();
    let layer: Element | null = root ? view.input('palette') : null;
    while (layer && layer.parentElement !== root) layer = layer.parentElement;
    return layer;
  }
  // What a press there opens it as (`palette.by`): the address, in the sidebar or a page's toolbar, or a button's action.
  const openerAt = (target: EventTarget | null) => ((target as Element).closest?.('.address, .m-toolbar-address, .m-tool-url') ? 'address' : view.actionAt(target)?.name);
  const outside = (e: MouseEvent) => {
    if (!rt.ui.palette.open || !pressedOpen) return;
    const layer = layerOf();
    if (!layer || layer.contains(e.target as Node)) return;
    // (The button it's open from, pressed again: closed, not opened anew.)
    if (e.type === 'click' && openerAt(e.target) === rt.ui.palette.by) { e.stopPropagation(); e.preventDefault(); }
    rt.dispatch('palette.close', undefined, 'behavior');
  };
  // A press on the bar beside its field (the magnifier, a heading, its padding) leaves the keys in the field: they'd go
  // to the page underneath. One on a list's own scrollbar is let through, to drag it, and the field has them back after.
  let scrolling = false;
  rt.listen(container, 'mousedown', (e: MouseEvent) => {
    const on = e.target as HTMLElement;
    if (!rt.ui.palette.open || rt.vm?.prompt || isField(on) || !(over(e) || layerOf()?.contains(on))) return;
    scrolling = on.scrollHeight > on.clientHeight && e.offsetX >= on.clientWidth;
    if (!scrolling) e.preventDefault();
  });
  rt.listen(rt.win, 'mouseup', () => {
    if (scrolling && rt.ui.palette.open) field?.focus({ preventScroll: true });
    scrolling = false;
  });
  rt.listen(container, 'click', outside, true);
  rt.listen(container, 'contextmenu', outside, true);

  function edit(value: string, committed = false) {
    if (!rt.ui.palette.open || composing) return;
    if (value === rt.ui.palette.query && !rt.vm?.palette.completion) return;
    const shrank = value.length <= (rt.ui.palette.query ?? '').length;
    const atEnd = !field || field.selectionStart === value.length;
    if (arcadiaBuilt(rt.themeInfo.id)) hold(); // (as it is before the letter)
    editing = true;
    try {
      rt.setUi({ palette: { ...rt.ui.palette, query: value, selected: undefined, noComplete: committed || shrank || !atEnd } });
    } finally { editing = false; }
    navigated = false;
    if (!rt.ui.palette.site) suggest(value);
  }
  // The input method owns marked text. It may send the last input before
  // or after compositionend, depending on the engine.
  rt.listen(container, 'compositionstart', (e: CompositionEvent) => {
    if (isField(e.target)) composing = true;
  }, true);
  rt.listen(container, 'compositionend', (e: CompositionEvent) => {
    if (!composing || !isField(e.target)) return;
    composing = false;
    edit((e.target as HTMLInputElement).value, true);
  }, true);

  return {
    pointAt,
    scope,
    onInput(name: string, value: string) {
      if (name === 'palette') edit(value);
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
          if (!wasOpen || field !== input) {
            settle();
            list = input.closest('[role="dialog"]')?.querySelector<HTMLElement>('[role="listbox"]') ?? null;
          }
          field = input;
          if ((!wasOpen || editing) && list) list.scrollTop = 0;
          fitResults(vm);
          // (Searching a site: "Search…" ("Ask…" for ChatGPT), Arc's; else the theme's own words, kept from the first
          // time it's drawn.)
          if (!input.dataset.mPlaceholder) input.dataset.mPlaceholder = input.placeholder;
          const placeholder = vm.palette.site ? `${vm.palette.site.verb}…` : rt.ui.palette.split ? 'Open in Split View…' : input.dataset.mPlaceholder;
          if (input.placeholder !== placeholder) input.placeholder = placeholder;
          // (What's typed, and the selected row's completion after it, selected: Arc's inline completion.)
          const want = vm.palette.query + vm.palette.completion;
          if (!composing && input.value !== want) {
            input.value = want;
            if (vm.palette.completion) input.setSelectionRange(vm.palette.query.length, want.length);
          }
          if (!wasOpen) {
            navigated = false;
            const was = active();
            restoreFocus = isField(was) ? null : focusToReturn(was);
            input.focus({ preventScroll: true });
            if (rt.ui.palette.selectAll && input.value) input.select?.();
          }
        }
        // The chosen row, said to a screen reader as it changes (the keys stay in the field).
        const chosen = input && view.actionElements('palette.run').find((el) => view.actionOf(el)?.arg === vm.palette.selected);
        const said = chosen ? (chosen.id ||= `margin-result-${++rowIds}`) : null;
        if (input && input.getAttribute('aria-activedescendant') !== said) {
          if (said) input.setAttribute('aria-activedescendant', said); else input.removeAttribute('aria-activedescendant');
        }
        if (reveal) {
          reveal = false;
          const row = view.actionElements('palette.run').find((el) => view.actionOf(el)?.arg === vm.palette.selected);
          row?.scrollIntoView?.({ block: 'nearest' });
        }
      } else if (wasOpen) {
        settle();
        composing = false;
        list = null;
        if (field) field.value = '';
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
    destroy: settle,
    busy: () => false,
  };
}
