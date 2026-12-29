// The space editor (themes/arcadia/sidebar.js, "space editor"): its name,
// emoji, color and theme (a button to the theme store, `themes.open` with the space's id, what's typed here saved first;
// a theme from before the store lists `editor.themes`, each `editor.theme` with its id), and deleting it. The theme draws it: its
// `<template m-part="space-editor">` goes in `<m-editor>` while `editor` is
// set, with the fields `m-input="space-name"` and `m-input="space-emoji"`,
// the swatches (`editor.colors`, each `editor.color` with its id), and
// buttons for `editor.save`, `editor.cancel` and `editor.delete`. It opens
// from `space.edit` (a double-click on a chip, the space's menu), and for a
// space just made (`space.new`, in a theme without Create a Space), which is
// shown once it's saved; cancelled, it's gone again. A space that isn't shown is gone to first, and leaving a space closes
// its editor (in the Library's Spaces a card is edited in place, whichever space is shown). The name field is focused
// with its text selected; Enter saves, Escape cancels, wherever the keys are in Margin while nothing is over it
// (ui/behaviors/form-keys.ts). Its icon is one whole
// character, typed or picked (ui/behaviors/icon-picker.ts). A swatch pressed is
// shown at once, and saved over the colours Edit Theme Color gave the space too.
// Its browser profile is picked from the `profile` menu, where there are several.
// Delete deletes at once, as the space's menu does: the toast has Undo (ui/behaviors/undo.ts), and it comes back as it was.
// The last space can't be deleted. What a save changes, its colours and its profile with it, is one undo.
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { spacePlaces } from '../browsers/places.ts';
import { profilesOf } from './menu-items.ts';
import { spaceThemeId, themeChoices } from '../space-theme.ts';
import { formKeys } from './form-keys.ts';
import { keptByWindow } from './kept.ts';
import { oneIcon } from '../icon-text.ts';
import { backgroundOf } from '../../../../extension/shared/space-background.ts';
import { backgroundFrom, pickPreset, stateOf } from '../picker/model.ts';

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
/** An editor to open once its space is there, or shown: over the change to that space's own theme too. */
type Wanted = { spaceId: string, fresh: boolean, before?: string, until: number };
const waiting = keptByWindow<Wanted>();

export function installEditor(rt: Rt) {
  const { view } = rt;
  let focusName = false; // just opened: the name field focused once drawn
  const want = (spaceId: string, { fresh = false, before }: { fresh?: boolean, before?: string } = {}) => waiting.set(rt.host, { spaceId, fresh, before, until: Date.now() + 3000 });

  const spaceOf = (id: string) => rt.state?.spaces?.find((s) => s.id === id) ?? null;
  /** On its card in the Library's Spaces: whichever space is shown. */
  const onCard = () => !!rt.ui.library?.open && rt.ui.library.section === 'spaces';

  const features = () => (rt.host.platform as { features?: Record<string, any> } | undefined)?.features ?? null;
  /** The background Edit Theme Color gave a space with its first colour now `color`; null: it has no colours of its own. */
  function recolored(spaceId: string, color: string) {
    const bg = backgroundOf((spaceOf(spaceId) as { background?: unknown } | null)?.background);
    return bg?.colors.length ? backgroundFrom(pickPreset(stateOf(bg), color)) : null;
  }
  /** A swatch pressed shown (or, closed, no more) where the space's own colours are drawn. */
  function showColor(spaceId: string, color: string | null) {
    const bg = recolored(spaceId, color ?? '#000000');
    if (bg) rt.previewBackground(spaceId, color ? bg : backgroundOf((spaceOf(spaceId) as { background?: unknown } | null)?.background), { held: !!color });
  }

  // `coming`: the switch to it is on its way already (a double-click's first click asked for it).
  function open(spaceId: string, { fresh = false, before, coming = false }: { fresh?: boolean, before?: string, coming?: boolean } = {}) {
    const space = spaceOf(spaceId);
    if (!space) return false;
    if (!fresh && !onCard() && rt.vm?.space?.id !== spaceId) {
      rt.behaviors.menus?.close();
      want(spaceId);
      if (!coming) rt.dispatch('space.switch', spaceId, 'behavior');
      return true;
    }
    waiting.set(rt.host, null);
    rt.behaviors.menus?.close();
    rt.behaviors.peek?.bringOut('edit');
    // (The Library over the sidebar: edited on the space's card in its Spaces, else the Library goes.)
    if (rt.ui.library?.open && rt.ui.library.section !== 'spaces') rt.behaviors.ends?.closeLibrary();
    focusName = true;
    // Keep the same eight swatches while this form is open, even as an earlier preview or save catches up.
    const color = space.color ?? '';
    rt.setUi({ editor: { spaceId, name: space.name ?? '', emoji: space.emoji ?? '', color, ownColor: color, fresh, before } });
    return true;
  }
  // `saved`: kept, else a space just made is gone again (unless something was opened in it meanwhile). `left`: another space
  // is shown by now, and stays.
  function close({ saved = false, deleted = false, left = false } = {}) {
    const e = rt.ui.editor;
    if (!e) return true;
    rt.setUi({ editor: null });
    if (!e.spaceId) return true;
    if (e.colored && !saved) showColor(e.spaceId, null);
    if (!e.fresh || deleted) return true;
    const drop = !saved && (rt.state?.spaces?.length ?? 0) > 1 && !holds(e.spaceId).some(Boolean);
    const shown = drop ? e.before : e.spaceId;
    if (shown && !left && spaceOf(shown)) void rt.host.send('setSpace', { windowId: rt.windowId() ?? undefined, spaceId: shown });
    if (drop) rt.dispatch('space.delete', e.spaceId, 'behavior');
    return true;
  }
  /** What a space has: its tabs (its favorites' and pins' not among them), its pins. */
  const holds = (id: string) => [rt.spaceView(id)?.space.today.length ?? 0, (rt.state?.pins ?? []).filter((p) => p.spaceId === id).length];

  const keys = formKeys(rt, { open: () => !!rt.ui.editor, fields: ['space-name', 'space-emoji'], color: 'editor.color', done: () => api.save(), cancel: () => close() });

  const api = {
    open,
    /** Open it once the space is there (a new space can reach us after its reply). */
    openWhenThere(spaceId: string, { fresh = false, before }: { fresh?: boolean, before?: string } = {}) {
      if (spaceOf(spaceId)) return open(spaceId, { fresh, before });
      want(spaceId, { fresh, before });
      return true;
    },
    save() {
      const e = rt.ui.editor;
      if (!e) return false;
      const name = view.input('space-name')?.value ?? e.name;
      const emoji = view.input('space-emoji')?.value ?? e.emoji;
      // (Its theme: the one picked here; none picked, the space's own as it is: none stays none, the profile's. One
      // that isn't there any more (an imported theme removed) goes to none: it's drawn with the profile's already.)
      const wanted = e.theme ?? spaceOf(e.spaceId!)?.theme ?? null;
      const theme = wanted && themeChoices(features()).some((c) => c.id === wanted) ? wanted : null;
      const spaceId = e.spaceId!, space = spaceOf(spaceId);
      // (Another theme: the space has the background it had there, or none. The one on screen stays with the theme it leaves.)
      const drawnIn = (theme: string | null | undefined) => spaceThemeId({ theme: theme ?? undefined }, rt.state?.settings, features());
      const colored = !!e.colored && HEX.test(e.color), bg = colored && drawnIn(theme) === drawnIn(space?.theme) ? recolored(spaceId, e.color) : null;
      const setup = (rt.state?.settings as any)?.browserSetup;
      const places = spacePlaces(setup, space, e.profile);
      const profile = places ?? profilesOf(space, features(), e.profile);
      const moved = !!e.profile && e.profile === profile.id && e.profile !== (spacePlaces(setup, space)?.id ?? space?.profile ?? profilesOf(space, features()).id);
      const undo = { group: `edit:${Date.now()}` };
      close({ saved: true });
      // (Its icon cleared: removed, Arc's space with none, a dot in the switcher; M2.10.)
      // (A color pressed here is the space's own: its theme is drawn in it, whatever that color was picked for before.)
      const done = rt.dispatch('space.update', { space: spaceId, name: String(name).slice(0, 40), emoji: oneIcon(emoji) || null, color: HEX.test(e.color) ? e.color : null, theme, painted: colored ? false : null }, 'behavior', { undo });
      // (The colours it's drawn in, where it has its own: else the window would stay in the old ones.)
      if (bg) { rt.previewBackground(spaceId, bg, { held: false }); rt.dispatch('space.setBackground', { space: spaceId, background: bg, color: e.color, painted: false }, 'behavior', { undo }); }
      // (The tabs open already stay where they are.)
      if (moved && rt.dispatch('space.setProfile', { space: spaceId, profile: profile.id }, 'behavior', { undo }) !== false) {
        rt.showToast(`New tabs in ${String(name).trim().slice(0, 40) || 'this space'} open in ${profile.list.find((p) => p.id === profile.id)?.name}`);
      }
      return done;
    },
    cancel: () => close(),
    /** A space deleted (none named: the one being edited). */
    remove(id: string | undefined = rt.ui.editor?.spaceId) {
      if (!id || !spaceOf(id) || (rt.state?.spaces?.length ?? 0) < 2) return false;
      if (rt.ui.editor?.spaceId === id) close({ deleted: true });
      return rt.dispatch('space.delete', id, 'behavior');
    },
    /** Its icon, picked. */
    setIcon(icon: string) {
      const e = rt.ui.editor, field = view.input('space-emoji');
      if (!e) return;
      if (field) field.value = icon;
      rt.setUi({ editor: { ...e, emoji: icon } });
    },
    profile(id: string) {
      const e = rt.ui.editor;
      if (!e || typeof id !== 'string') return false;
      rt.setUi({ editor: { ...e, profile: id } });
      return true;
    },
    color(id: string) {
      const e = rt.ui.editor;
      const color = rt.vm?.editor?.colors.find((c) => c.id === id)?.color;
      if (!e?.spaceId || !color) return false;
      // (The one the space has, chosen again: as it was, its own colours too.)
      const colored = color !== (e.ownColor ?? spaceOf(e.spaceId)?.color);
      rt.setUi({ editor: { ...e, color, colored } });
      showColor(e.spaceId, colored ? color : null);
      return true;
    },
    // (Checked against Margin's themes by the dispatch: `editor.theme`'s kind.)
    theme(id: string) {
      const e = rt.ui.editor;
      if (!e || typeof id !== 'string') return false;
      rt.setUi({ editor: { ...e, theme: id } });
      return true;
    },
    onInput(name: string, value: string) {
      const e = rt.ui.editor;
      if (!e) return;
      if (name === 'space-name') rt.setUi({ editor: { ...e, name: value } });
      if (name === 'space-emoji') api.setIcon(oneIcon(value, e.emoji));
    },
    afterRender(vm: ViewModel) {
      const e = rt.ui.editor, shown = vm.space?.id;
      if (e && !vm.editor) { rt.setUi({ editor: null }); return; } // its space is gone
      // (Another space shown: its editor stood under that one's name.)
      if (e && !onCard() && shown !== e.spaceId && !(e.fresh && shown === e.before)) { close({ left: true }); return; }
      const w = waiting.get(rt.host);
      if (w && !e) {
        if (Date.now() > w.until) waiting.set(rt.host, null);
        // (Its own theme still to come: that one's runtime opens it.)
        else if (spaceOf(w.spaceId) && (w.fresh || (shown === w.spaceId && !rt.themeWaits()))) { waiting.set(rt.host, null); open(w.spaceId, { fresh: w.fresh, before: w.before }); return; }
      }
      if (!vm.editor) return;
      keys.mark();
      const name = view.input('space-name');
      const emoji = view.input('space-emoji');
      if (focusName) {
        // Opened: the fields show the space as it is, the name selected.
        if (name) name.value = vm.editor.name;
        if (emoji) emoji.value = vm.editor.emoji;
        if (name) { focusName = false; name.focus({ preventScroll: true }); name.select(); }
      }
    },
    busy: () => rt.ui.editor != null,
  };
  return api;
}
