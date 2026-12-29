// The space editor (themes/arcadia/sidebar.js, "space editor"): its name,
// emoji, color and theme (a button to the theme store, `themes.open` with the space's id, what's typed here saved first;
// a theme from before the store lists `editor.themes`, each `editor.theme` with its id), and deleting it. The theme draws it: its
// `<template m-part="space-editor">` goes in `<m-editor>` while `editor` is
// set, with the fields `m-input="space-name"` and `m-input="space-emoji"`,
// the swatches (`editor.colors`, each `editor.color` with its id), and
// buttons for `editor.save`, `editor.cancel` and `editor.delete`. It opens
// from `space.edit` (a double-click on a chip, the space's menu), and for a
// space just made (`space.new`, in a theme without Create a Space), which is
// shown once it's saved; cancelled, it's gone again. The name field is focused
// with its text selected; Enter saves, Escape cancels. Its icon is one whole
// character, typed or picked (ui/behaviors/icon-picker.ts). A swatch pressed is
// shown at once, and saved over the colours Edit Theme Color gave the space too.
// Its browser profile is picked from the `profile` menu, where there are several.
// Delete asks first, in Margin's question (`askDelete`, the space's menu's too):
// what becomes of its tabs; the last space can't be deleted.
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { SPACE_COLORS, profilesOf } from './menu-items.ts';
import { spaceThemeId, themeChoices } from '../space-theme.ts';
import { oneIcon } from '../icon-text.ts';
import { backgroundOf } from '../../../../extension/shared/space-background.ts';
import { backgroundFrom, pickPreset, stateOf } from '../picker/model.ts';

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
/** Margin's question before a space is deleted: its id, the space's after it. */
const DELETE = 'delete-space:';
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

export function installEditor(rt: Rt) {
  const { view, container } = rt;
  let focusName = false; // just opened: the name field focused once drawn
  let wanted: { spaceId: string, fresh: boolean, before?: string, until: number } | null = null;

  const spaceOf = (id: string) => rt.state?.spaces?.find((s) => s.id === id) ?? null;
  const isEditorField = (el: EventTarget | null) => { const name = el && view.inputs.get(el as Element); return name === 'space-name' || name === 'space-emoji'; };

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

  function open(spaceId: string, { fresh = false, before }: { fresh?: boolean, before?: string } = {}) {
    const space = spaceOf(spaceId);
    if (!space) return false;
    rt.behaviors.menus?.close();
    rt.behaviors.peek?.bringOut('edit');
    // (The Library over the sidebar: edited on the space's card in its Spaces, else the Library goes.)
    if (rt.ui.library?.open && rt.ui.library.section !== 'spaces') rt.behaviors.ends?.closeLibrary();
    focusName = true;
    rt.setUi({ editor: { spaceId, name: space.name ?? '', emoji: space.emoji ?? '', color: space.color ?? '', confirmDelete: false, fresh, before } });
    return true;
  }
  // `saved`: kept, else a space just made is gone again (unless something was opened in it meanwhile).
  function close({ saved = false, deleted = false } = {}) {
    const e = rt.ui.editor;
    if (!e) return true;
    rt.setUi({ editor: null });
    if (!e.spaceId) return true;
    if (e.colored && !saved) showColor(e.spaceId, null);
    if (!e.fresh || deleted) return true;
    const drop = !saved && (rt.state?.spaces?.length ?? 0) > 1 && !holds(e.spaceId).some(Boolean);
    const shown = drop ? e.before : e.spaceId;
    if (shown && spaceOf(shown)) void rt.host.send('setSpace', { windowId: rt.windowId() ?? undefined, spaceId: shown });
    if (drop) rt.dispatch('space.delete', e.spaceId, 'behavior');
    return true;
  }
  /** What a space has: its tabs (its favorites' and pins' not among them), its pins. */
  const holds = (id: string) => [rt.spaceView(id)?.space.today.length ?? 0, (rt.state?.pins ?? []).filter((p) => p.spaceId === id).length];

  /** Whether the theme draws Margin's questions. */
  const asks = () => view.parts.has('prompt') && !!view.rootElement()?.querySelector('m-prompt');
  /** Margin's question before a space is deleted, or (a theme that draws none) the editor's own second press. */
  function askDelete(id: string) {
    const spaces = rt.state?.spaces ?? [], space = spaceOf(id), into = spaces.find((s) => s.id !== id);
    if (!space || !into) return false;
    if (!asks()) {
      if (rt.ui.editor?.spaceId !== id && !open(id)) return false;
      rt.setUi({ editor: { ...rt.ui.editor!, confirmDelete: true } });
      return true;
    }
    const name = space.name || 'Space', next = into.name || 'Space', [tabs, pins] = holds(id);
    const rules = (rt.state?.airTraffic ?? []).filter((r: { spaceId?: string }) => r.spaceId === id).length;
    const moves = [tabs && count(tabs, 'tab'), pins && count(pins, 'pin')].filter(Boolean).join(' and ');
    rt.setUi({ prompt: {
      id: `${DELETE}${id}`, title: `Delete ${name}?`,
      text: `${moves ? `Its ${moves} ${tabs + pins === 1 ? 'moves' : 'move'} to ${next}.` : 'It has no tabs or pins.'} Its colors${rules ? ` and ${count(rules, 'link rule')}` : ''} are deleted.`,
      actions: [{ id: 'delete', label: 'Delete Space', danger: true }, { id: 'cancel', label: 'Cancel' }],
    } });
    return true;
  }

  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (!rt.ui.editor || e.isComposing) return;
    const inEditor = isEditorField(e.target) || !!(e.target as Element).closest?.('m-editor');
    if (!inEditor) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && isEditorField(e.target)) { e.preventDefault(); api.save(); }
  });

  const api = {
    open,
    /** Open it once the space is there (a new space can reach us after its reply). */
    openWhenThere(spaceId: string, { fresh = false, before }: { fresh?: boolean, before?: string } = {}) {
      if (spaceOf(spaceId)) return open(spaceId, { fresh, before });
      wanted = { spaceId, fresh, before, until: Date.now() + 3000 };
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
      const spaceId = e.spaceId!, space = spaceOf(spaceId) as { profile?: string, theme?: string } | null;
      // (Another theme: the space has the background it had there, or none. The one on screen stays with the theme it leaves.)
      const drawnIn = (theme: string | null | undefined) => spaceThemeId({ theme: theme ?? undefined }, rt.state?.settings, features());
      const colored = !!e.colored && HEX.test(e.color), bg = colored && drawnIn(theme) === drawnIn(space?.theme) ? recolored(spaceId, e.color) : null;
      const profile = profilesOf(space, features(), e.profile);
      const moved = !!e.profile && e.profile === profile.id && e.profile !== (space?.profile || profilesOf(space, features()).id);
      close({ saved: true });
      // (Its icon cleared: removed, Arc's space with none, a dot in the switcher; M2.10.)
      // (A color pressed here is the space's own: its theme is drawn in it, whatever that color was picked for before.)
      const done = rt.dispatch('space.update', { space: spaceId, name: String(name).slice(0, 40), emoji: oneIcon(emoji) || null, color: HEX.test(e.color) ? e.color : null, theme, painted: colored ? false : null }, 'behavior');
      // (The colours it's drawn in, where it has its own: else the window would stay in the old ones.)
      if (bg) { rt.previewBackground(spaceId, bg, { held: false }); rt.dispatch('space.setBackground', { space: spaceId, background: bg, color: e.color, painted: false }, 'behavior'); }
      // (The tabs open already stay where they are.)
      if (moved && rt.dispatch('space.setProfile', { space: spaceId, profile: profile.id }, 'behavior') !== false) {
        rt.showToast(`New tabs in ${String(name).trim().slice(0, 40) || 'this space'} open in ${profile.list.find((p) => p.id === profile.id)?.name}`);
      }
      return done;
    },
    cancel: () => close(),
    asks, askDelete,
    remove() {
      const e = rt.ui.editor;
      if (!e?.spaceId || (rt.state?.spaces?.length ?? 0) < 2) return false;
      if (!e.confirmDelete) return askDelete(e.spaceId);
      close({ deleted: true });
      return rt.dispatch('space.delete', e.spaceId, 'behavior');
    },
    /** Margin's question answered: whether it was this one's (`id`, the prompt's). */
    answered(id: unknown, action: unknown) {
      if (typeof id !== 'string' || !id.startsWith(DELETE)) return false;
      const space = id.slice(DELETE.length);
      if (action !== 'delete' || !spaceOf(space)) return true;
      if (rt.ui.editor?.spaceId === space) close({ deleted: true });
      rt.dispatch('space.delete', space, 'behavior');
      return true;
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
      const color = SPACE_COLORS[Number(String(id).slice(1))];
      if (!e || !color) return false;
      rt.setUi({ editor: { ...e, color, colored: true } });
      if (e.spaceId) showColor(e.spaceId, color);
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
      if (rt.ui.editor && !vm.editor) { rt.setUi({ editor: null }); return; } // its space is gone
      if (wanted && !rt.ui.editor) {
        if (Date.now() > wanted.until) wanted = null;
        else if (spaceOf(wanted.spaceId)) { const w = wanted; wanted = null; open(w.spaceId, { fresh: w.fresh, before: w.before }); return; }
      }
      if (!vm.editor) return;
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
