// A theme's options on its page in the theme store (docs/THEME-STORE.md §4): Margin's own (ui/theme-options.ts), its
// sidebar's side and width, and what an imported theme offers itself. Each is saved as it's changed and drawn at once
// wherever the theme is in use; a theme's own value is always one of the choices, or a Reset away.
//
// Made once for a theme's page and only marked again after that (`draw`): a slider being moved is never put in anew.
import type { Rt } from '../runtime.ts';
import { SPACE_COLORS } from '../behaviors/menu-items.ts';
import { themeText } from '../settings-form.ts';
import { ownChoice, SIDES } from '../sidebar-side.ts';
import { settingValueOk, SHARED_SIDEBAR_WIDTH, SIDEBAR_WIDTH } from '../theme-schema.ts';
import { chosenFor, resetPatch, themeOptions, FONTS, type ThemeOption } from '../theme-options.ts';
import { wearing } from '../theme-names.ts';
import type { StoreTheme } from './entries.ts';

export type Child = Node | string | null | undefined | false | readonly Child[];
export type Props = Record<string, string | number | boolean | null | undefined | ((e: any) => void)>;
type Make = <K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props, ...kids: Child[]) => HTMLElementTagNameMap[K];
type Spec = { type: string, default?: any, label?: string, min?: number, max?: number, step?: number, choices?: any[] };
type Row = { el: HTMLElement, mark(): void };
/** What a theme's options were before Reset Options, for its Undo: its own settings, and its sidebar's side. */
export type ResetOptions = { theme: string, patch: Record<string, unknown>, side: 'left' | 'right' | null };

/** The options theme `t` has in this app: Margin's, and its sidebar's. */
export function optionCount(t: StoreTheme, features: Record<string, any> | null | undefined): number {
  return themeOptions(wearing(t.id, features).id, { scheme: features?.themeScheme === true }).length + (t.facts ? 1 + Number(t.facts.sides.length > 1) : 0);
}

/** The options of theme `t`: their section, and its marks drawn again from what's saved. */
export function themeOptionsPart(rt: Rt, h: Make, t: StoreTheme, { say, tryIt, kept }: { say(text: string): void, tryIt(): void, kept: { reset: ResetOptions | null } }) {
  const features = () => (rt.host.platform as { features?: Record<string, any> }).features ?? null;
  const settings = (): Record<string, any> => rt.state?.settings ?? {};
  const saved = (): Record<string, any> => { const own = settings().themes?.[t.id]; return own && typeof own === 'object' ? own : {}; };
  /** The theme it's drawn with, whose options it has: itself, but for one made here. */
  const drawnWith = () => wearing(t.id, features()).id;
  const chosen = () => chosenFor(drawnWith(), saved()) as Record<string, string | number | undefined>;

  // One request at a time, the last value after it: a slider or the color panel gives far more than can be drawn.
  let busy = false;
  const next = new Map<string, () => unknown>();
  function send(key: string, ask: () => unknown) {
    next.delete(key); // (at the end: a Reset asked for since goes first)
    next.set(key, ask);
    if (busy) return;
    busy = true;
    void (async () => {
      while (next.size) {
        const [k, f] = next.entries().next().value!;
        next.delete(k);
        try { await f(); } catch { /* (said by the app: ui/runtime.ts) */ }
      }
      busy = false;
    })();
  }
  const save = (patch: Record<string, unknown>) => { spent(); send(Object.keys(patch).join(), () => rt.host.send('updateThemeSettings', { themeId: t.id, patch })); };
  const saveAll = (patch: Record<string, unknown>) => { spent(); send(Object.keys(patch).join(), () => rt.host.send('updateSettings', { patch })); };
  /** Something changed since the reset: there's no going back to before it. */
  function spent() { if (kept.reset) { kept.reset = null; back.hidden = true; } }

  // ---- the kinds of row ------------------------------------------------------------------------------------------
  const row = (id: string, name: string, help: string | null | undefined, control: Child, mark: () => void): Row => ({
    el: h('div', { class: 'opt', role: 'group', 'data-option': id, 'aria-labelledby': `opt-${id}`, 'aria-describedby': help ? `help-${id}` : null },
      h('div', { class: 'what' }, h('span', { id: `opt-${id}` }, name), help && h('small', { id: `help-${id}` }, help)), h('div', { class: 'how' }, control)),
    mark,
  });
  /** One of a few, all of them seen. */
  function choices(id: string, name: string, help: string | null | undefined, list: readonly { value: unknown, name: string, colors?: string[] }[], now: () => unknown, set: (value: any) => void, dress?: (el: HTMLElement, value: any) => void): Row {
    const all = list.map((c) => {
      const el = h('button', { 'data-key': `opt:${id}:${c.value ?? ''}`, click: () => { if (now() !== c.value) set(c.value); } }, c.name);
      if (c.colors) el.prepend(h('span', { class: 'chips', 'aria-hidden': 'true' }, c.colors.map(color)));
      dress?.(el, c.value);
      return { el, value: c.value };
    });
    return row(id, name, help, h('div', { class: 'seg' }, all.map((c) => c.el)), () => {
      const v = now();
      for (const c of all) c.el.setAttribute('aria-pressed', String(c.value === v));
    });
  }
  /** A number of px, or of anything. `live`: saved as it moves; else once let go (what it changes moves the slider). */
  function slider(id: string, name: string, help: string | null | undefined, { min, max, step = 1, unit = ' px', live = true }: { min: number, max: number, step?: number, unit?: string, live?: boolean },
    now: () => number, own: () => boolean, set: (value: number | null) => void): Row {
    let held = false;
    const value = h('output', {});
    const says = (v: number) => { value.textContent = `${v}${unit}`; field.setAttribute('aria-valuetext', `${v}${unit}`); };
    const field: HTMLInputElement = h('input', { type: 'range', min, max, step, tabindex: 0, 'data-key': `opt:${id}`, 'aria-labelledby': `opt-${id}`,
      input: () => { held = true; says(Number(field.value)); if (live) set(Number(field.value)); },
      change: () => { held = false; set(Number(field.value)); } });
    const back = h('button', { class: 'undo', 'data-key': `opt:${id}:reset`, 'aria-label': `Reset ${name}`, click: () => { set(null); field.focus({ preventScroll: true }); } }, 'Reset');
    return row(id, name, help, [field, value, back], () => {
      back.hidden = own();
      if (held) return;
      field.value = String(now());
      says(now());
    });
  }
  const color = (value: string) => { const dot = h('i', { class: 'ink' }); dot.style.setProperty('--m-c', value); return dot; };
  /** A color, such as the accent: the theme's own or the space's, Margin's eight colors, or any other. */
  function accent(o: ThemeOption): Row {
    const now = () => chosen()[o.id] ?? null;
    const words = o.choices!.map((c) => ({ value: c.value, el: h('button', { 'data-key': `opt:${o.id}:${c.value ?? ''}`, click: () => save({ [o.key]: c.value }) }, c.name) }));
    const dots = SPACE_COLORS.map((c, i) => ({ value: c, el: h('button', { class: 'sw', 'data-key': `opt:${o.id}:${c}`, 'aria-label': COLOR_NAMES[i] ?? c, title: COLOR_NAMES[i], click: () => save({ [o.key]: c }) }, color(c)) }));
    const any = h('input', { type: 'color', tabindex: 0, 'data-key': `opt:${o.id}:any`, 'aria-label': 'Another color', title: 'Another color', input: () => save({ [o.key]: any.value }) });
    const mark = h('i', { class: 'ink' });
    const other = h('span', { class: 'any' }, mark, h('span', { 'aria-hidden': 'true' }, 'Other…'), any);
    return row(o.id, o.name, o.help, [h('div', { class: 'seg' }, words.map((x) => x.el)), h('div', { class: 'dots' }, dots.map((x) => x.el), other)], () => {
      const v = now();
      for (const x of [...words, ...dots]) x.el.setAttribute('aria-pressed', String(x.value === v));
      const own = typeof v === 'string' && v !== 'space' && !dots.some((d) => d.value === v);
      other.toggleAttribute('data-on', own);
      mark.hidden = !own;
      if (!own) return;
      mark.style.setProperty('--m-c', String(v));
      if (any.value !== v) any.value = String(v);
    });
  }

  function margins(o: ThemeOption): Row {
    const now = () => chosen()[o.id] ?? null;
    if (o.kind === 'accent') return accent(o);
    if (o.kind === 'px') return slider(o.id, o.name, o.help, { min: o.min!, max: o.max! }, () => Number(now() ?? o.own), () => now() == null, (v) => save({ [o.key]: v === o.own ? null : v }));
    return choices(o.id, o.name, o.help, o.choices!, now, (v) => save({ [o.key]: v }), o.id === 'font' ? (el, v) => { if (v) el.style.fontFamily = FONTS[v as keyof typeof FONTS]; } : undefined);
  }
  /** Its sidebar: on which side, for this theme; how wide, which every theme shares (theme-schema.ts themeOwnSettings). */
  function sidebar(): Row[] {
    const f = t.facts;
    if (!f) return [];
    const [min, max] = f.widths;
    const width = () => { const w = settings()[SHARED_SIDEBAR_WIDTH]; return Math.min(max, Math.max(min, typeof w === 'number' && Number.isFinite(w) ? Math.round(w) : f.width)); };
    return [
      ...(f.sides.length > 1 ? [choices('side', 'Sidebar position', null, [{ value: null, name: 'As in every theme' }, { value: 'left', name: 'Left' }, { value: 'right', name: 'Right' }], () => ownChoice(settings(), t.id), (v) => saveAll({ sidebarSides: sidesWith(v) }))] : []),
      slider('width', 'Sidebar width', 'The same in every theme.', { min, max, live: false }, width, () => typeof settings()[SHARED_SIDEBAR_WIDTH] !== 'number', (v) => saveAll({ [SHARED_SIDEBAR_WIDTH]: v })),
    ];
  }
  function sidesWith(side: 'left' | 'right' | null) {
    const map = settings().sidebarSides;
    const out: Record<string, string> = {};
    for (const id of map && typeof map === 'object' ? Object.keys(map) : []) if (id !== t.id && SIDES.includes(map[id])) out[id] = map[id];
    if (side) out[t.id] = side;
    return out;
  }
  // What a theme offers itself (theme.json `settings`), known while it's the one drawn; its width is Margin's (above).
  const offered = () => (rt.themeInfo.worn === t.id ? Object.entries((rt.themeInfo as { settings?: Record<string, Spec> }).settings ?? {}).filter(([key]) => key !== SIDEBAR_WIDTH).slice(0, 32) : []);
  function own([key, spec]: [string, Spec]): Row | null {
    const id = `own-${key}`, name = themeText(spec.label, 40) || key;
    const now = () => (Object.hasOwn(saved(), key) && settingValueOk(spec as any, saved()[key]) ? saved()[key] : spec.default);
    const set = (v: unknown) => { if (v === null || settingValueOk(spec as any, v)) save({ [key]: v === spec.default ? null : v }); };
    if (spec.type === 'toggle') return choices(id, name, null, [{ value: true, name: 'On' }, { value: false, name: 'Off' }], now, set);
    if (spec.type === 'choice') return choices(id, name, null, (spec.choices ?? []).slice(0, 12).map((c) => ({ value: c, name: themeText(c, 40) })), now, set);
    if (spec.type === 'number' || spec.type === 'length') {
      const unit = spec.type === 'length' ? /[a-z%]+$/.exec(String(spec.default))?.[0] ?? 'px' : '';
      if (spec.min == null || spec.max == null) return null;
      return slider(id, name, null, { min: spec.min, max: spec.max, step: spec.step || 1, unit: unit && ` ${unit}` }, () => parseFloat(String(now())), () => !Object.hasOwn(saved(), key), (v) => set(v === null ? null : unit ? `${v}${unit}` : v));
    }
    if (spec.type === 'color') {
      const field = h('input', { type: 'color', tabindex: 0, 'data-key': `opt:${id}`, 'aria-labelledby': `opt-${id}`, input: () => set(field.value) });
      const back = h('button', { class: 'undo', 'data-key': `opt:${id}:reset`, 'aria-label': `Reset ${name}`, click: () => { set(null); field.focus({ preventScroll: true }); } }, 'Reset');
      return row(id, name, null, [h('span', { class: 'well' }, field), back], () => { back.hidden = !Object.hasOwn(saved(), key); if (/^#[0-9a-f]{6}$/i.test(String(now()))) field.value = String(now()); });
    }
    return null;
  }

  const list = h('div', { class: 'opts' });
  const reset = h('button', { class: 'b', 'data-key': 'opt:reset', click: () => {
    const patch = { ...resetPatch(drawnWith()), ...Object.fromEntries(offered().map(([key]) => [key, null])) }, had = saved(), side = ownChoice(settings(), t.id);
    save(patch);
    if (side) saveAll({ sidebarSides: sidesWith(null) });
    // (Done at once, with a way back while this page is open: as Settings' Reset Shortcuts.)
    kept.reset = { theme: t.id, patch: Object.fromEntries(Object.keys(patch).filter((key) => Object.hasOwn(had, key)).map((key) => [key, had[key]])), side };
    say(`${t.name}’s options are its own again.`);
    showBack();
    undo.focus({ preventScroll: true });
  } }, 'Reset Options');
  const undo = h('button', { class: 'b', 'data-key': 'opt:undo', click: () => {
    const was = kept.reset;
    if (!was) return;
    if (Object.keys(was.patch).length) save(was.patch);
    if (was.side) saveAll({ sidebarSides: sidesWith(was.side) });
    spent();
    say(`${t.name}’s options are as they were.`);
    list.querySelector<HTMLElement>('button,input')?.focus({ preventScroll: true });
  } }, 'Undo Reset');
  const back = h('span', { class: 'again', hidden: true }, h('span', { class: 'soft' }, 'They’re its own again.'), undo);
  function showBack() { back.hidden = kept.reset?.theme !== t.id; if (!back.hidden) reset.hidden = true; }
  const about = h('p', { class: 'soft' });
  const el = h('section', { class: 'options', 'aria-label': 'Options' }, h('div', { class: 'oh' }, h('h2', {}, 'Options'), reset, back), about, list);
  let rows: Row[] = [];
  let editor: ReturnType<typeof import('../theme-edit/store.ts').storeEditor> | null = null;
  // Keep the sidebar and an imported theme's own controls. The shared editor owns all the fields on the list.
  if (features()?.themeChanges && rt.host.askScript) void rt.host.askScript().then((script) => {
    if (!el.isConnected || !script?.storeEditor) return;
    const mount = rt.doc.createElement('margin-edit');
    const rest = h('details', {}, h('summary', {}, 'Sidebar and Other Options'), list);
    el.append(mount, rest);
    editor = script.storeEditor(rt, mount, t.id, tryIt);
    rows = [...sidebar(), ...offered().map(own).filter((x) => x !== null)];
    list.replaceChildren(...rows.map((r) => r.el));
    for (const r of rows) r.mark();
    rest.hidden = !rows.length;
    reset.hidden = true;
  });
  let made = '', told = '', marked = '';

  return {
    el,
    /** `where`: the space in front, if this theme isn't what it's drawn in; null: it is, and a change is seen at once. */
    draw(where: string | null) {
      editor?.update();
      const for_ = JSON.stringify([features()?.themeScheme === true, offered().map(([key]) => key)]);
      if (for_ !== made) {
        made = for_;
        rows = [...(editor ? [] : themeOptions(drawnWith(), { scheme: features()?.themeScheme === true }).map(margins)), ...sidebar(), ...offered().map(own).filter((x) => x !== null)];
        list.replaceChildren(...rows.map((r) => r.el));
      }
      const says = JSON.stringify([where, made]);
      if (says !== told) {
        told = says;
        about.replaceChildren(`For every space that uses ${t.name}. `, ...(where === null ? ['Each change shows at once.'] : [
          h('button', { class: 'link', 'data-key': 'opt:try', click: tryIt }, `Try it in ${where}`), ' to see each change as you make it.']),
          ...(t.from !== 'margin' && where !== null ? [' The options it has of its own show here then.'] : []));
      }
      const s = settings(), now = JSON.stringify([made, s.themes?.[t.id], s.sidebarSides, s[SHARED_SIDEBAR_WIDTH]]);
      if (now === marked) return;
      marked = now;
      for (const r of rows) r.mark();
      showBack();
      reset.hidden = !!editor || !back.hidden || !Object.keys(chosen()).length && !ownChoice(settings(), t.id) && !offered().some(([key]) => Object.hasOwn(saved(), key));
    },
  };
}
/** Margin's eight colors, in words (behaviors/menu-items.ts SPACE_COLORS). */
const COLOR_NAMES = ['Violet', 'Blue', 'Green', 'Yellow', 'Orange', 'Red', 'Pink', 'Gray'];
