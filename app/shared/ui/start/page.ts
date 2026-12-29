// Set Up belongs to the window. A change of look replaces the drawing, leaving its choices and keyboard in place.
import type { Rt } from '../runtime.ts';
import { panelTheme } from '../easel-style.ts';
import { marginStyle } from '../own-surfaces.ts';
import { browserList, stepsFor, type Step } from '../browsers/steps.ts';
import { DEFAULT_BROWSER } from '../platform.ts';
import { pictureName } from '../theme-store/shots.ts';
import { face } from './faces.ts';
import { ALL, LOOKS } from './looks.ts';
import type { Found, Group, Here, Just, Last, Mark, Push, Source, View, Why } from './messages.ts';
import { count, counts, explain, failure, reason, things } from './words.ts';
import { STYLE } from './style.ts';

type Kept = {
  view: View, mark: Mark, rows: Source[], loaded: boolean, just?: Just, older?: boolean, login?: boolean,
  from?: string, found?: Found, why?: Why, groups?: Group[], choice?: Set<string>, confirm?: Last, again?: boolean,
  busy?: string, since?: number, more?: boolean, step?: string, waiting?: string, opens?: string, look?: string,
  focus?: string, scroll?: number, note?: string, done?: boolean, last?: string, retry?: () => void,
};
const windows = new WeakMap<object, Kept>();
const file: Source = { id: 'file', name: 'Bookmarks File', brings: 'bookmarks', way: 'none' };
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
const date = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

type Child = Node | string | undefined | null | false;
export function startPage(rt: Rt, root: ShadowRoot, view?: View, blocked?: { browser: string, title: string, icon?: string }) {
  const { doc, host, win } = rt;
  const settings = () => rt.state?.settings as any;
  const setup = () => settings()?.browserSetup;
  const rows = () => browserList(setup());
  const seed: Mark = settings()?.firstStart ?? { is: 'before' };
  const k: Kept = (!blocked && windows.get(host)) || {
    mark: seed, view: view ?? (seed.is === 'open' ? 'first' : 'import'), rows: [], loaded: false,
  };
  if (!blocked) windows.set(host, k);
  const h = <T extends keyof HTMLElementTagNameMap>(tag: T, cls: string, ...children: Child[]) => {
    const node = doc.createElement(tag);
    node.className = cls;
    for (const child of children) if (child) node.append(child);
    return node;
  };
  const div = (cls: string, ...children: Child[]) => h('div', cls, ...children);
  const p = (...children: Child[]) => h('p', '', ...children);
  const title = (text: string) => {
    const t = h('h1', '', text);
    t.tabIndex = -1;
    t.dataset.key = 'title';
    return t;
  };
  const btn = (key: string, text: string, fn: () => unknown, cls = 'button') => {
    const el = h('button', cls, text);
    el.dataset.key = key;
    el.tabIndex = 0;
    el.type = 'button';
    el.onclick = () => { if (!k.busy || key === 'stop') fn(); };
    return el;
  };
  const link = (key: string, text: string, fn: () => unknown) => btn(key, text, fn, 'link');
  const main = (key: string, text: string, fn: () => unknown) => btn(key, text, fn, 'button main');
  const img = (cls: string, src: string) => { const el = h('img', cls); el.alt = ''; el.src = src; return el; };
  const box = h('main', 'start'), live = h('div', 'sr');
  box.setAttribute('aria-label', blocked ? 'Open this page' : 'Set Up');
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');
  const css = h('style', '', marginStyle(STYLE));
  root.append(css, box, live);
  let away = false, drawn = '', lastFace = '', before: Step[] = [], focus = '', timer = 0, check = 0, quitting = 0;
  const silent = !!rt.still;
  const ask = (name: string, arg?: object) => !silent && host.perform?.(name, arg);
  const act = (name: string, arg?: unknown) => rt.dispatch(name, arg, 'behavior');
  const say = (s: string) => { if (k.last !== s && !silent) { k.last = s; live.textContent = s; } };
  const close = () => { ask('start.close'); windows.delete(host); void rt.send('closeTab', { windowId: rt.windowId() }); };
  const source = (id?: string) => k.rows.find(s => s.id === id) ?? file;
  const current = () => k.just?.here;
  const chosen = () => blocked?.browser || current()?.opensIn || setup()?.chosen;
  const steps = () => k.older ? [] : stepsFor(setup(), chosen());
  const first = () => k.view === 'first' && k.mark.is === 'open' && !k.mark.picked;
  const tab = (id?: string) => rt.state?.spaces?.find(s => s.id === id)?.name;
  const which = () => blocked ? 'steps' : face({ mark: k.mark, view: k.view, just: k.just, missing: steps().filter(s => !s.done).length });
  function clear() {
    k.why = k.choice = k.groups = k.found = k.confirm = k.from = k.again = k.note = k.retry = undefined;
  }
  function send(name: string, arg: object, from: string) {
    k.why = undefined;
    k.busy = from;
    k.since = win.performance.now();
    k.retry = () => send(name, arg, from);
    if (!ask(name, arg)) receive({ step: 'failed', from, why: 'broken' });
    delayed();
  }
  function delayed() {
    win.clearTimeout(timer);
    if (!k.busy) return;
    const ms = win.performance.now() - (k.since ?? 0);
    if (ms >= 400) {
      drawNow();
      if (ms >= 1000) say(looking(k.busy));
    }
    const next = [400, 1000, 2000].find(t => t > ms);
    if (next) timer = win.setTimeout(delayed, next - ms);
  }
  function looking(id: string) { return id === 'file' ? 'Looking in the file…' : `Looking in ${source(id).name}…`; }
  function pick(s: Source, saved = false) {
    k.from = s.id;
    send('import.pick', { from: s.id, first: first(), file: saved }, s.id);
  }
  function open(s: Source) {
    const was = k.from;
    clear();
    if (was === s.id) return drawNow('row-' + s.id);
    k.from = s.id;
    if (s.way === 'file') send(first() ? 'import.first' : 'import.look', { from: s.id }, s.id);
    else drawNow('row-' + s.id);
  }
  function empty(browser?: string) {
    ask('start.empty', { browser: browser || k.opens });
  }
  function receive(msg: Push) {
    if (away || blocked) return;
    if (msg.step !== 'sources' && msg.step !== 'looking') {
      k.busy = k.since = undefined;
      win.clearTimeout(timer);
    }
    switch (msg.step) {
      case 'sources':
        k.rows = msg.rows;
        k.loaded = true;
        k.mark = msg.mark ?? k.mark;
        k.login = msg.login;
        k.older = msg.older;
        k.opens ??= msg.opensIn;
        if (k.view !== 'import' && msg.just !== undefined) k.just = msg.just;
        if (!msg.busy) k.busy = k.since = undefined;
        else if (msg.reading) {
          k.from = k.busy = msg.reading;
          k.since ??= win.performance.now();
          delayed();
        }
        break;
      case 'looking':
        k.from = k.busy = msg.from;
        k.since ??= win.performance.now();
        delayed();
        return;
      case 'found':
        k.from = msg.from;
        k.found = msg;
        k.opens = msg.opensIn;
        k.why = undefined;
        focus = 'bring';
        break;
      case 'here': {
        const was = current();
        clear();
        k.just = { here: msg };
        k.found = msg.found;
        if (k.mark.is === 'open') k.mark = { ...k.mark, picked: msg.from };
        if (!was) say(`${heading(msg)} ${counts(msg.counts)}`);
        ask('import.sources');
        break;
      }
      case 'left': k.groups = msg.groups; focus = 'details'; break;
      case 'undone': {
        clear();
        k.just = undefined;
        if (k.view === 'first') k.mark = { ...k.mark, picked: undefined };
        const { n, spaces } = msg.stayed;
        k.note = n ? `Taken out. ${count(n, 'item')} of yours stayed${tab(spaces[0]) ? ' in ' + tab(spaces[0]) : ''}.` : 'Taken out.';
        say(k.note);
        ask('import.sources');
        break;
      }
      case 'stopped': {
        const row = source(k.from);
        clear();
        if (row.way === 'folder') k.from = row.id;
        focus = 'row-' + row.id;
        break;
      }
      case 'failed':
        if (msg.why === 'notNew') {
          k.view = 'import';
          send('import.look', { from: msg.from }, msg.from);
          return;
        }
        k.why = msg.why;
        k.from = msg.from || k.from || current()?.from || file.id;
        focus = 'retry';
        say(failure(msg.why, source(k.from).name));
        break;
    }
    drawNow();
  }
  function picker(value: string, change: (id: string) => void) {
    const select = h('select', '');
    select.dataset.key = 'browser';
    select.tabIndex = 0;
    select.setAttribute('aria-label', 'Pages open in');
    for (const b of rows().filter(b => b.installed)) {
      const o = h('option', '', b.short || b.name);
      o.value = b.id;
      o.selected = value === b.id;
      select.append(o);
    }
    select.onchange = () => change(select.value);
    return h('span', 'picker', select);
  }
  function error(s: Source, why: Why) {
    const canPick = why === 'blocked' || why === 'wrongFolder';
    const retry = why === 'blocked' ? `Choose ${s.name}’s Folder…` : why === 'wrongFolder' ? 'Bring My Bookmarks…' : 'Try Again';
    return div('detail', p(failure(why, s.name)), div('acts',
      !['unknown', 'noBookmarks', 'empty', 'busy'].includes(why) && btn('retry', retry, () => canPick ? pick(s) : k.retry?.()),
      why === 'empty' && first() && main('empty', 'Start Empty', () => empty()),
      why !== 'save' && link('file-again', why === 'noBookmarks' ? 'Choose Another File…' : 'Use a Bookmarks File…', () => pick(s, true)),
      s.last && btn('take-out', 'Take Out…', () => { k.confirm = s.last; drawNow('keep'); })));
  }
  function confirm(s: Source, last: Last) {
    return div('detail', p(`This removes ${counts(last.counts, true, true) || 'what'} that came from ${s.name} on ${date(last.at)}. Your own tabs stay.`),
      div('acts', main('take', 'Take Them Out', () => send('import.undo', { run: last.run }, s.id)), btn('keep', 'Keep Them', () => { k.confirm = undefined; drawNow('take-out'); })));
  }
  function bring(found: Found, take?: object) {
    const before = current();
    send('import.run', { look: found.look, take: { again: k.again, ...take }, opensIn: before?.opensIn ?? k.opens ?? found.opensIn, instead: before?.run }, found.from);
  }
  function preview(s: Source, a: Found) {
    const n = a.counts.spaces ?? 0, what = counts(a.counts, true, true);
    const last = a.since ?? s.last;
    const line = last ? what ? `New since then: ${what}.` : `Everything from ${s.name} is here already.` : what ? what + '.' : 'There’s nothing new to bring.';
    return div('detail', p(line), what && !last && p('Pages open in ', picker(k.opens ?? a.opensIn, id => { k.opens = id; })),
      !!a.left.favorites && p(reason('favorites', s.name, a.left.favorites)),
      !!a.removed && p(`${a.removed} you removed stay removed. `, link('again', 'Bring Them Back Too', () => { k.again = true; bring(a); })),
      div('acts', !!what && main('bring', last || !n ? 'Bring Them' : `Bring ${count(n, 'Space')}`, () => bring(a)),
        !!what && !last && btn('choose', 'Choose…', () => choose(a)),
        last && btn('take-out', 'Take Out…', () => { k.confirm = last; drawNow('keep'); })));
  }
  function details(s: Source) {
    if (k.confirm) return confirm(s, k.confirm);
    if (k.why) return error(s, k.why);
    if (k.found) return preview(s, k.found);
    if (s.way === 'file') return null;
    const save = s.way === 'none';
    const add = s.way === 'browser' && !s.linked;
    return div('detail', p(explain(s)), div('acts',
      main('pick', save ? 'Use a Bookmarks File…' : add ? `Add Margin to ${s.name}` : 'Bring My Bookmarks…', () => pick(s, save)),
      first() && link('without', 'Continue Without Bookmarks', () => empty(s.id)),
      !first() && s.last && btn('take-out', 'Take Out…', () => { k.confirm = s.last; drawNow('keep'); })));
  }
  function where() {
    if (k.choice && k.found) return div('col', title('Choose what to bring'), choices(k.found));
    const welcome = first(), many = k.rows.length > 5 && !k.more;
    const list = h('ul', 'list');
    const shown = many ? k.rows.slice(0, 4) : k.rows;
    for (const s of shown) {
      const inside = k.from === s.id && !k.busy && details(s);
      const button = btn('row-' + s.id, '', () => open(s), 'row');
      const name = h('bdi', '', clean(s.name));
      button.setAttribute('aria-expanded', String(!!inside));
      const icon = s.icon && /^data:image\/(png|webp);base64,/.test(s.icon) ? img('icon', s.icon) : h('span', 'icon', s.name.slice(0, 1));
      icon.setAttribute('aria-hidden', 'true');
      const at = h('span', 'at', !welcome && s.last && `Brought over on ${date(s.last.at)}`, h('i', 'chevron'));
      button.append(icon, name, at);
      const row = h('li', 'item', button, inside && div('inside', inside));
      if (k.busy === s.id && win.performance.now() - k.since! >= 400) {
        name.textContent = looking(s.id);
        at.replaceChildren();
        if (win.performance.now() - k.since! >= 2000) row.append(btn('stop', 'Stop', () => ask('import.stop'), 'stop link'));
      }
      list.append(row);
    }
    if (many) list.append(h('li', 'item', btn('another', 'Another Browser…', () => { k.more = true; drawNow('row-' + k.rows[4].id); }, 'row')));
    const fileRow = k.from === file.id;
    return div('col', welcome && img('mark', 'margin-icon.png'),
      title(welcome ? 'Welcome to Margin' : 'Bring things from another browser'),
      h('p', 'lead', welcome ? 'Your web pages and your apps, in one window.' : 'They come in as new spaces, beside yours.'),
      k.note && p(k.note), welcome ? h('h2', 'section', 'Where are your tabs now?') : div('gap'), shown.length > 0 && list,
      div('under', link('file', 'Use a Bookmarks File…', () => { clear(); pick(file, true); }),
        welcome && link('empty', 'Start Empty  ›', () => empty())),
      fileRow && !k.busy && details(file), k.busy === file.id && p(looking(file.id), link('stop', 'Stop', () => ask('import.stop'))),
      welcome && h('p', 'end note', 'Passwords and sign-ins stay in your browser.'));
  }

  function choose(a: Found) {
    k.choice = new Set(a.spaces.map(s => s.key));
    for (const key of ['favorites', 'archive', 'rules'] as const) if (a.counts[key]) k.choice.add(':' + key);
    drawNow('part-0');
  }
  function choices(a: Found) {
    const take = k.choice!, list = h('ul', 'list choices');
    const go = main('these', 'Bring These', () => bring(a, {
      spaces: a.spaces.filter(s => take.has(s.key)).map(s => s.key),
      favorites: take.has(':favorites'), rules: take.has(':rules'), archive: take.has(':archive'), other: take.has(':other'),
    }));
    const refresh = () => { go.disabled = !a.spaces.some(s => take.has(s.key)); };
    function row(key: string, name: string, at = '', color = '') {
      const check = h('input', '');
      check.type = 'checkbox';
      check.tabIndex = 0;
      check.checked = take.has(key);
      check.dataset.key = 'part-' + list.childElementCount;
      check.onchange = () => { if (check.checked) take.add(key); else take.delete(key); refresh(); };
      const label = h('bdi', '', clean(name));
      if (/^#[0-9a-f]{6}$/i.test(color)) {
        const dot = h('i', 'swatch');
        dot.style.backgroundColor = color;
        label.prepend(dot);
      }
      list.append(h('li', 'item', h('label', 'row', check, label, h('span', 'at', at))));
    }
    for (const s of a.spaces) row(s.key, s.name, count(s.links, 'tab'), s.color);
    const c = a.counts;
    if (c.favorites || a.left.favorites) row(':favorites', count(c.favorites ?? 0, 'favorite') + (a.left.favorites ? `, ${a.left.favorites} more pinned` : ''));
    if (c.archive) row(':archive', count(c.archive, 'open tab') + ', in the Archive');
    if (c.rules) row(':rules', count(c.rules, 'link rule'));
    if (a.other) row(':other', count(a.other, 'other bookmark'));
    const tick = (on: boolean) => list.querySelectorAll('input').forEach(i => { if (i.checked !== on) i.click(); });
    refresh();
    return div('detail gap', a.spaces.length >= 8 && div('acts', link('all', 'All', () => tick(true)), link('none', 'None', () => tick(false))), list,
      div('next', btn('cancel', 'Cancel', collapse), go));
  }
  function heading(a: Here) {
    return a.from === file.id ? 'Your bookmarks are here.' : `${Object.keys(a.left).length || a.other ? 'Your things' : 'Everything'} from ${source(a.from).name} ${Object.keys(a.left).length || a.other ? 'are' : 'is'} here.`;
  }
  function behind(s: Source) {
    const detail = div('detail gap', h('h2', '', 'What stayed behind'));
    for (const g of k.groups!) {
      if (g.why === 'favorites') continue;
      const line = reason(g.why, s.name, g.n);
      detail.append(g.titles.length ? h('details', '', h('summary', '', line),
        h('ul', '', ...g.titles.slice(0, 200).map(t => h('li', '', h('bdi', '', clean(t)))))) : p(line));
    }
    const moved = k.groups!.find(g => g.why === 'favorites');
    if (moved) detail.append(h('h2', '', 'Moved, not lost'), p(reason('favorites', s.name, moved.n)));
    detail.append(h('h2', '', 'Never read'), p('Passwords, sign-ins, cards, extensions, history.'));
    if (s.brings === 'sidebar') detail.append(p(`Keep ${s.name} until you’ve looked around here.`));
    return div('', detail, div('next', main('details', 'Done', collapse)));
  }
  function facts(a: Here, s: Source) {
    const box = div('facts note');
    const opens = rows().find(b => b.id === a.opensIn);
    if (!rows().some(b => b.id === a.from && b.installed)) {
      box.append(p('Pages open in ', picker(a.opensIn, browser => send('import.opens', { run: a.run, browser }, s.id))),
        p('You’ll sign in to your sites once more there.'));
    } else if (opens) box.append(p(`Pages open in ${opens.short || opens.name}. You stay signed in.`));
    const profiles = a.found?.profiles ?? [];
    if (profiles.length > 1 && Object.keys(a.waits).length) box.append(p('Each profile gets its own sign-ins once Margin is in all of them.'));
    if (s.lockedPins) box.append(p(`${s.name} locks its pinned tabs, so only your bookmarks could come.`));
    const n = a.counts.archive;
    if (n) box.append(p(`${a.left.archive ? 'The newest ' : ''}${count(n, 'open tab')} ${n === 1 ? 'is' : 'are'} in the Archive.`));
    if (a.other) box.append(p(`${count(a.other, 'other bookmark')} stayed in ${s.name}. `, link('other', 'Bring Them Too', () => send('import.more', { run: a.run }, s.id))));
    const left = Object.entries(a.left).reduce((n, [why, num]) => n + (why === 'favorites' ? 0 : num), 0);
    if (left || a.left.favorites || s.brings === 'sidebar') box.append(p(left ? count(left, 'thing') + ' stayed behind. ' : a.left.favorites ? 'Extra favorites were pinned. ' : '',
      link('see', left || a.left.favorites ? 'See' : 'What came over', () => send('import.left', { run: a.run }, s.id))));
    return box;
  }
  function gallery() {
    const grid = div('looks');
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', 'Pick a look');
    const scheme = rt.view.rootElement()?.getAttribute('m-appearance');
    const dark = scheme ? scheme === 'dark' : win.matchMedia('(prefers-color-scheme: dark)').matches;
    for (const t of LOOKS) {
      const radio = btn('look-' + t.id, '', () => {
        k.look = t.id;
        drawNow('look-' + t.id);
        void rt.send('updateSettings', { patch: { theme: t.id } });
      }, 'look');
      radio.setAttribute('role', 'radio');
      const selected = t.id === (k.look ?? settings()?.theme ?? 'arcadia');
      radio.setAttribute('aria-checked', String(selected));
      radio.tabIndex = selected ? 0 : -1;
      radio.setAttribute('aria-description', t.tagline);
      radio.append(img('', 'pictures/' + pictureName(t.id, 'card', dark ? 'dark' : 'light')), h('span', '', t.name));
      grid.append(radio);
    }
    return grid;
  }
  function undo(a: Here) { send('import.undo', { run: a.run }, a.from); }
  function here() {
    const a = current(), s = source(a?.from);
    const col = div(k.view === 'import' ? 'col' : 'col wide');
    if (a) {
      col.append(div('line', title(heading(a)), div('spacer'), div('acts', btn('undo', 'Undo', () => undo(a)),
        a.found && btn('choose', 'Choose…', () => choose(a.found!)))), h('p', 'lead', counts(a.counts)));
      if (k.why) col.append(error(s, k.why));
      if (k.choice && a.found) { col.append(choices(a.found)); return col; }
      if (k.groups) { col.append(behind(s)); return col; }
      if (k.view === 'import') {
        const id = a.spaces[0];
        col.append(h('footer', '', facts(a, s)), div('under', link('close', 'Close This Page', close),
          id && main('go', `Go to ${tab(id) ?? 'Space'}`, () => act('space.switch', id))));
        return col;
      }
    }
    col.append(div(a ? 'section line' : 'line', a ? h('h2', '', 'Pick a look') : title('Pick a look'), div('spacer'),
      link('looks', ALL + '  ›', () => act('themes.open'))), gallery());
    if (k.look) col.append(h('p', 'note hint', 'Each space can have its own look later.'));
    col.append(h('footer', '', a ? facts(a, s) : div('spacer'), div('next', main('continue', 'Continue', () => { ask('start.on'); }))));
    return col;
  }

  function fix(s: Step) {
    k.waiting = s.id;
    if (s.action === 'again') ask('start.again');
    else ask('browser.fix', { browser: s.browser, action: s.action });
    if (s.action === 'quit') {
      win.clearTimeout(quitting);
      quitting = win.setTimeout(() => { if (k.waiting === 'outside') { k.waiting = 'asking'; drawNow('fix'); } }, 5000);
    }
    drawNow('fix');
  }
  function instructions(list: Step[]) {
    const missing = list.filter(s => !s.done), n = missing.length;
    const open = missing.find(s => s.id === k.step) ?? missing[0];
    const items = h('ol', 'list steps gap');
    for (const s of list) {
      const expanded = s === open;
      const row = btn('step-' + s.id, '', () => { if (!s.done) { k.step = s.id; drawNow('step-' + s.id); } }, 'row');
      const dot = h('span', s.done ? 'dot done' : 'dot', s.done && '✓');
      dot.setAttribute('aria-hidden', 'true');
      row.append(dot, h('span', '', s.title));
      row.setAttribute('aria-expanded', String(expanded));
      row.setAttribute('aria-label', s.title + (s.done ? ', done' : ''));
      const item = h('li', 'item', row);
      if (expanded) {
        const waiting = k.waiting === 'access' && s.id === 'access', show = k.waiting === 'asking' && s.id === 'outside';
        const browser = rows().find(b => b.id === s.browser)?.short || rows().find(b => b.id === s.browser)?.name || 'your browser';
        const how = waiting ? 'Waiting for you in System Settings…' : show ? `${browser} is still open. It may be asking you something.` : s.how;
        const sketch = s.id === 'sites' && div('sketch', h('span', '', '✓ Margin'), h('b', '', 'Edit Websites…'));
        if (sketch) sketch.setAttribute('aria-hidden', 'true');
        const alternate = s.browser !== DEFAULT_BROWSER && ['installed', 'extension'].includes(s.id);
        item.append(div('inside', p(how), sketch, div('acts',
          main('fix', show ? 'Show ' + browser : s.button, () => fix(show ? { ...s, action: 'show' } : s)),
          alternate && link('instead', `Use ${rows().find(b => b.id === DEFAULT_BROWSER)?.name ?? 'Another Browser'} Instead`, () => {
            const a = current();
            if (a) send('import.opens', { run: a.run, browser: DEFAULT_BROWSER }, a.from);
            else ask('start.empty', { browser: DEFAULT_BROWSER });
          }))));
      }
      items.append(item);
    }
    if (blocked) return div('col', div('line', blocked.icon?.startsWith('data:image/') && img('icon', blocked.icon), h('bdi', '', blocked.title)),
      title(n ? `${things(n, 'step')} until this page opens` : 'Opening this page…'), items,
      div('under', link('outside', `Open It in ${rows().find(b => b.id === DEFAULT_BROWSER)?.name ?? 'Browser'} Instead`, () => ask('start.outside'))));
    return div('col', title('Let pages open here'), h('p', 'lead', `${things(n, 'thing')} to allow, once.`), items,
      div('under', link('later', 'Do This Later', () => { k.view = 'first'; ask('start.later'); })));
  }
  function ready() {
    const missing = steps().filter(s => !s.done).length;
    const hasTabs = rt.state?.pins?.length || rt.state?.favorites?.length;
    const line = k.older ? `Pages open inside Margin from macOS 27 on. Until then they open in ${rows()[0]?.name ?? 'your browser'}.`
      : missing ? `${things(missing, 'step')} until pages open here.` : hasTabs ? 'Press a tab in the sidebar, or ⌘T and type a site.' : 'Press ⌘T and type a site.';
    const more = div('list gap');
    function option(name: string, detail: string, button: HTMLButtonElement) {
      if (more.childElementCount < 3) more.append(div('option', div('', h('h2', '', name), detail && h('p', 'note', detail)), button));
    }
    if (missing) option('Let pages open here', '', btn('continue', 'Continue', () => { k.view = 'setup'; drawNow(); }));
    if (!k.look) option('Pick a look', '', btn('looks', ALL, () => act('themes.open')));
    if (host.platform.features?.ask) option('Ask', 'Change themes, tabs and settings by saying what you want.', btn('ask', 'Choose an AI…', () => act('ask.toggle')));
    const a = current();
    if (a && Object.keys(a.waits).length) option('Keep your profiles signed in apart', '', btn('profiles', 'Choose Profiles…', () => {
      act('settings.category', 'browser'); act('settings.open');
    }));
    return div('col', !missing && !k.older && h('span', 'yes', '✓'), title(k.older ? 'Your spaces are here' : missing ? 'Have a look round' : 'Pages open here now'),
      h('p', 'lead', line), !!more.childElementCount && more,
      h('footer', '', k.login != null && !missing && p(k.login ? 'Margin starts with your Mac. ' : 'Margin no longer starts with your Mac. ',
        link('login', k.login ? 'Turn Off' : 'Turn On', () => ask('start.login', { on: !k.login }))), main('close', 'Close This Page', close)));
  }

  function collapse() {
    const key = k.choice ? 'choose' : k.groups ? 'see' : k.confirm ? 'take-out' : 'row-' + k.from;
    if (k.choice || k.groups || k.confirm) k.choice = k.groups = k.confirm = undefined;
    else clear();
    drawNow(key);
  }
  function controls() {
    const group = div('windows');
    for (const [action, text, dot, sign] of [['close', 'Close Window', '#ff6159', '×'], ['minimize', 'Minimize', '#ffbd44', '−'], ['fullscreen', 'Full Screen', '#28c840', '+']]) {
      const control = btn('window-' + action, '', () => act('window.' + action), '');
      control.setAttribute('aria-label', text);
      control.style.setProperty('--dot', dot);
      control.append(h('i', '', sign));
      group.append(control);
    }
    return group;
  }
  function target(key: string) {
    return [...root.querySelectorAll<HTMLElement>('[data-key]')].find(el => el.dataset.key === key);
  }
  function keys(e: KeyboardEvent) {
    if (e.isComposing || e.altKey || e.ctrlKey) return;
    if (e.metaKey) {
      if (e.key !== 'z' || e.shiftKey || !current() || lastFace !== 'here') return;
      undo(current()!);
    } else if (e.key === 'Escape') {
      if (!k.busy && (k.choice || k.groups || k.from)) collapse();
    } else if (e.key === 'Enter' && (!root.activeElement || root.activeElement.tagName === 'H1')) {
      (box.querySelector<HTMLButtonElement>('.main') ?? box.querySelector<HTMLButtonElement>('.row,.link'))?.click();
    } else if (e.key.startsWith('Arrow')) {
      const at = root.activeElement as HTMLElement | null;
      if (at?.matches('select,input')) return;
      const looks = !!at?.matches('.look');
      if (!looks && ['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const list = [...box.querySelectorAll<HTMLButtonElement>(looks ? '.look' : 'button.row')];
      if (!list.length) return;
      const cols = looks ? win.getComputedStyle(list[0].parentElement!).gridTemplateColumns.split(' ').length : 1;
      const change = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -cols : cols;
      const next = list[(list.indexOf(at as HTMLButtonElement) + change + list.length) % list.length];
      next.focus();
      if (looks) next.click();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  box.addEventListener('keydown', keys);
  box.addEventListener('focusin', e => { k.focus = (e.target as HTMLElement).dataset.key; });
  box.addEventListener('scroll', () => { k.scroll = box.scrollTop; });
  const checkNow = () => { if (!doc.hidden && !silent) ask('start.check'); };
  function drawNow(to?: string) {
    if (away) return;
    const list = steps(), next = which(), newFace = next !== lastFace;
    const key = (root.activeElement as HTMLElement | null)?.dataset.key;
    const other = doc.activeElement && doc.activeElement !== doc.body && !root.activeElement;
    const welcome = first() && next === 'where';
    const saved = newFace && lastFace ? 0 : k.scroll ?? 0;
    if (newFace) {
      if (lastFace || !k.focus) focus = welcome ? 'row-' + k.rows[0]?.id : 'title';
      lastFace = next;
      win.clearInterval(check);
      if (next === 'steps' && !silent) check = win.setInterval(checkNow, 1000);
      if (next === 'ready' && (k.older || list.length) && !list.some(s => !s.done)) {
        if (!k.older) say('Pages open here now.');
        if (!k.done && k.view !== 'import') { k.done = true; ask('start.ready'); }
      }
    }
    const done = before.find(b => !b.done && list.some(s => s.id === b.id && s.done));
    if (done) {
      k.step = k.waiting = undefined;
      const todo = list.find(s => !s.done);
      if (todo && next === 'steps') { say(`Done: ${done.title}. Next: ${todo.title}.`); focus = 'fix'; }
    }
    before = list;
    box.classList.toggle('welcome', welcome);
    box.classList.toggle('many', k.rows.length > 4);
    panelTheme(box, rt.themeInfo, settings());
    const scheme = rt.view.rootElement()?.getAttribute('m-appearance');
    box.style.colorScheme = scheme === 'light' || scheme === 'dark' ? scheme : 'light dark';
    const col = next === 'where' ? where() : next === 'here' ? here() : next === 'steps' ? instructions(list) : ready();
    box.replaceChildren(col);
    if (welcome && !settings()?.sidebarPinnedOpen) box.append(controls());
    box.scrollTop = saved;
    if (!silent && !other && (key || focus || !newFace || k.focus)) {
      (target(to || focus || key || k.focus || '') ?? (welcome ? box.querySelector<HTMLElement>('.row,.link') : null) ?? target('title'))?.focus({ preventScroll: !to && !focus });
    }
    focus = '';
    if (blocked && list.length && !list.some(s => !s.done) && !k.done) {
      k.done = true;
      ask('start.ready');
      if (host.pageState === 'failed') ask('failed.retry');
    }
  }

  function draw(next?: View) {
    if (next) {
      clear();
      k.just = undefined;
      k.view = next;
    }
    const signature = JSON.stringify([setup(), settings()?.theme, settings()?.sidebarPinnedOpen, rt.view.rootElement()?.getAttribute('m-appearance'), k.view]);
    if (!next && signature === drawn) return;
    drawn = signature;
    if (k.loaded || blocked) drawNow();
  }
  const off = blocked ? undefined : host.onImport?.(receive);
  draw(view);
  if (!blocked) ask('import.sources');
  if (k.busy) delayed();
  return {
    draw,
    destroy() {
      away = true;
      win.clearTimeout(timer);
      win.clearTimeout(quitting);
      win.clearInterval(check);
      off?.();
      k.retry = undefined;
    },
  };
}
