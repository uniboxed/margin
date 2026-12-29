// The ends of the spaces, as Arc's (docs/ARC-SIDEBAR.md "The ends of the spaces"): its Library before the first space
// and its Create a Space after the last. A swipe reaches them (ui/behaviors/swipe.ts, for a theme that asks:
// `--m-swipe-ends: arc`); this keeps what they show.
//
// The Library (`library.open`, `library.close`, `library.section`; its search field `m-input="library-search"`): open
// or not, the rail's section shown (Archived Tabs first), what's typed in the archive search.
// library-panels.ts owns the other sections' private content and their search fields.
// Opened by a press, a key or a command, or a section chosen: that section's search has the keys (Spaces, which has none:
// its cards). A swipe takes none: the page beside it stays in use. Escape clears a search, then closes the Library, from
// anywhere in it. What's opened from its Spaces, which cover the page, closes it (`leaveSpaces`).
//
// Create a Space (`newSpace.open`, `newSpace.cancel`, `newSpace.create`, `newSpace.color`, `newSpace.theme`; its fields
// `m-input="new-space-name"` and `m-input="new-space-emoji"`; its profile from the `profile` menu): nothing is made
// until Create Space, as Arc. It opens in one of the eight colours (the page is drawn in it, and the space gets it);
// `newSpace.color` picks another. Create Space asks for the space with its name, icon, colour and profile (the host's
// createSpace: shown in the window as it's made; no icon given, none: the dot the page showed); `newSpace.theme`, for a
// theme with a button for it, does the same, then opens Edit Theme Color for it once it's there. Enter creates, Escape
// cancels (ui/behaviors/form-keys.ts). Left another way (a space clicked, a swipe), what was filled in is there again when
// it's opened next, in whatever theme: only Cancel, or the space made, empties it.
import { newSpaceTheme } from '../space-theme.ts';
import type { Rt } from '../runtime.ts';
import { SPACE_COLORS } from './menu-items.ts';
import { LIBRARY_SECTIONS } from '../view-model.ts';
import { oneIcon } from '../icon-text.ts';
import { formKeys } from './form-keys.ts';
import { keptByWindow } from './kept.ts';

type Filled = NonNullable<Rt['ui']['newSpace']>;
const drafts = keptByWindow<Filled>();

export function installEnds(rt: Rt) {
  const { view, container } = rt;
  // A space just made, its Edit Theme Color opened once the state has it.
  let themeFor: { spaceId: string, until: number } | null = null;
  let focusName = false;
  let focusLibrary = false; // opened by a press: its search focused once it's drawn

  const lib = () => rt.ui.library ?? {};

  // (`keys`: not a swipe's, which takes none.)
  function openLibrary({ keys = true } = {}) {
    rt.behaviors.menus?.close();
    if (rt.ui.editor) rt.behaviors.editor?.cancel();
    focusLibrary = keys;
    rt.setUi({ library: { ...lib(), open: true, peek: false, query: '' }, newSpace: null });
    return true;
  }
  function closeLibrary() {
    if (!lib().open) return true;
    if (rt.ui.editor) rt.behaviors.editor?.cancel();
    rt.setUi({ library: { ...lib(), open: false, peek: false, query: '', filtering: false, range: 'all' } });
    return true;
  }
  function section(id: string) {
    if (!(LIBRARY_SECTIONS as readonly string[]).includes(id)) return false;
    if (rt.ui.editor && lib().open) rt.behaviors.editor?.cancel();
    focusLibrary = !!lib().open;
    rt.setUi({ library: { ...lib(), section: id, query: '', filtering: false, range: 'all' } });
    return true;
  }
  // Out of the Library's Spaces for what was just asked for there: slid away, unless it's in another space, which comes
  // in as the Library goes (a slide would start from the space in front, gone in the middle of it).
  function leaveSpaces(name: string, arg: unknown) {
    if (!lib().open || lib().section !== 'spaces') return;
    const state = rt.state;
    const at = name === 'tab.activate' ? (typeof arg === 'string' ? state?.keptTabs?.[arg]?.spaceId : state?.tabSpace?.[arg as number])
      : name === 'pin.open' ? state?.pins?.find((p) => p.id === arg)?.spaceId : rt.vm?.space.id;
    if (at === rt.vm?.space.id && rt.behaviors.swipe?.slideLibrary?.(false)) return;
    closeLibrary();
  }
  // The section's own search field, else its part of the Library (`tabindex="-1"` in the theme). (Called once the section
  // is drawn: library-panels.ts.)
  function takeKeys() {
    if (!focusLibrary) return;
    if (!lib().open) { focusLibrary = false; return; }
    const field = rt.behaviors.libraryPanels?.field() ?? view.input('library-search');
    const el = field ?? view.rootElement()?.querySelector<HTMLElement>('.library .lib-main');
    if (!el?.getClientRects().length) return;
    focusLibrary = false;
    el.focus({ preventScroll: true });
  }

  function openNewSpace() {
    rt.behaviors.menus?.close();
    const color = SPACE_COLORS[Math.floor(Math.random() * SPACE_COLORS.length)];
    const draft = drafts.get(rt.host);
    rt.behaviors.peek?.bringOut('page');
    focusName = true;
    rt.setUi({ newSpace: draft ?? { name: '', emoji: '', color, profile: null }, library: { ...lib(), open: false, query: '' } });
    return true;
  }
  /** `left`: gone by another way than its Cancel, what's filled in kept. */
  function cancelNewSpace({ left = false } = {}) {
    if (!left) drafts.set(rt.host, null);
    if (!rt.ui.newSpace) return true;
    rt.setUi({ newSpace: null });
    return true;
  }
  // `theme`: Edit Theme Color for it next. The fields as typed, the name required.
  function createNewSpace({ theme = false } = {}) {
    const ns = rt.ui.newSpace;
    const v = rt.vm?.newSpace;
    if (!ns || !v) return false;
    const name = String(view.input('new-space-name')?.value ?? ns.name ?? '').trim().slice(0, 40);
    if (!name) { view.input('new-space-name')?.focus(); return false; }
    const payload: Record<string, unknown> = { windowId: rt.windowId() ?? undefined, name, emoji: oneIcon(view.input('new-space-emoji')?.value ?? ns.emoji) || null, color: ns.color };
    const wears = newSpaceTheme(rt.state?.settings, rt.host.platform?.features);
    if (wears) payload.theme = wears;
    if (v.hasProfiles && v.profileId) payload.profile = v.profileId;
    cancelNewSpace({ left: true });
    void Promise.resolve(rt.send('createSpace', payload)).then((res: any) => {
      if (res != null) drafts.set(rt.host, null); // (not made: there to try again)
      if (theme && typeof res?.spaceId === 'string') { themeFor = { spaceId: res.spaceId, until: Date.now() + 3000 }; openThemeWhenThere(); }
    }).catch(() => {});
    return true;
  }
  function openThemeWhenThere() {
    const t = themeFor;
    if (!t) return;
    if (Date.now() > t.until) { themeFor = null; return; }
    if (rt.state?.spaces?.some((s: { id: string }) => s.id === t.spaceId)) {
      themeFor = null;
      rt.behaviors.backgroundPicker?.open(t.spaceId, null);
    }
  }
  function setProfile(id: string) {
    const ns = rt.ui.newSpace;
    if (!ns || typeof id !== 'string') return false;
    rt.setUi({ newSpace: { ...ns, profile: id } });
    return true;
  }

  function setColor(id: string) {
    const ns = rt.ui.newSpace, color = SPACE_COLORS[Number(String(id).slice(1))];
    if (!ns || !color) return false;
    rt.setUi({ newSpace: { ...ns, color } });
    return true;
  }
  /** Its icon, typed or picked. */
  function setIcon(icon: string) {
    const ns = rt.ui.newSpace, field = view.input('new-space-emoji');
    if (!ns) return;
    if (field) field.value = icon;
    rt.setUi({ newSpace: { ...ns, emoji: icon } });
  }

  const keys = formKeys(rt, { open: () => !!rt.ui.newSpace, fields: ['new-space-name', 'new-space-emoji'], color: 'newSpace.color', done: () => createNewSpace(), cancel: () => cancelNewSpace() });
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (lib().open && e.key === 'Escape' && !e.defaultPrevented && !rt.ui.menu && !rt.ui.prompt && !rt.ui.palette?.open && !rt.ui.editor && !rt.behaviors.rename?.active()) {
      // (Nothing focused too: the keys are Margin's, or they wouldn't be here.)
      const at = e.target as Element, inside = at === rt.doc.body || at === rt.doc.documentElement || !!view.rootElement()?.querySelector('.library')?.contains(at);
      if (!inside) return;
      e.preventDefault();
      if (lib().query) rt.setUi({ library: { ...lib(), query: '' } });
      else rt.dispatch('library.close', undefined, 'behavior');
    }
  });

  return {
    openLibrary, closeLibrary, section, leaveSpaces, takeKeys, openNewSpace, cancelNewSpace, createNewSpace, setProfile, setColor, setIcon,
    /** The Library's rows drawn while a swipe shows it (not open yet): ui/behaviors/swipe.ts. */
    peek(on: boolean) {
      if (!!lib().peek === on) return;
      rt.setUi({ library: { ...lib(), peek: on } });
    },
    onInput(name: string, value: string) {
      if (name === 'library-search' && lib().open) rt.setUi({ library: { ...lib(), query: String(value ?? '').slice(0, 200) } });
      else if (name === 'new-space-emoji') setIcon(oneIcon(value, rt.ui.newSpace?.emoji));
      else if (name === 'new-space-name' && rt.ui.newSpace) rt.setUi({ newSpace: { ...rt.ui.newSpace, name: String(value ?? '').slice(0, 40) } });
    },
    afterRender() {
      openThemeWhenThere();
      const filled = rt.ui.newSpace;
      if (filled) {
        keys.mark();
        drafts.set(rt.host, filled.name.trim() || filled.emoji ? filled : null);
      }
      if (focusName && rt.ui.newSpace) {
        const el = view.input('new-space-name') as HTMLInputElement | null;
        if (el) {
          focusName = false;
          // (The page drawn again is the one from last time, what was typed in it then still there.)
          el.value = rt.ui.newSpace.name;
          const icon = view.input('new-space-emoji');
          if (icon) icon.value = rt.ui.newSpace.emoji;
          el.focus({ preventScroll: true });
        }
      } else if (!rt.ui.newSpace) focusName = false;
    },
    busy: () => false,
    destroy() { themeFor = null; },
  };
}
