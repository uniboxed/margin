// Boards live in Margin's library, outside a theme's view model. A single panel owns editing and input.
import type { Rt } from '../runtime.ts';
import { EASEL_STYLE, BOARD_ICONS } from '../easel-style.ts';

type Point = { x: number, y: number };
type Card = Point & { color: number } & ({ kind: 'note' | 'link', text: string } | { kind: 'ink', points: number[] });
type Drawing = { title: string, cards: Card[] };
type Board = Drawing & { id: string, revision: number };
type Summary = Omit<Board, 'cards'> & { count: number, updated: number };
const PAPER = ['#ffe59a', '#fab9bf', '#bce8ce', '#badaff', '#dbccff'];
const PEN = ['#d0820e', '#e04763', '#20966c', '#3381db', '#8964de'];
const SVG = 'http://www.w3.org/2000/svg';

export function easelLink(text: string) {
  try {
    const url = new URL(text.trim());
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password && url.href.length <= 2048) return url.href;
  } catch { /* Keep an unfinished address editable. */ }
  return null;
}

export function installEasels(rt: Rt) {
  let panel: ReturnType<typeof createPanel> | null = null;
  return {
    open(fresh: boolean) {
      if (panel) return false;
      rt.behaviors.menus.close();
      rt.behaviors.ends.closeLibrary();
      panel = createPanel(rt, () => { panel = null; rt.panelChanged(); });
      rt.panelChanged();
      if (fresh) panel.create(); else void panel.browse();
      return true;
    },
    rect: () => panel ? [0, 0, rt.win.innerWidth, rt.win.innerHeight] : null,
    busy: () => !!panel,
    destroy: () => panel?.destroy(),
  };
}

function createPanel(rt: Rt, closed: () => void) {
  const { doc, win, container } = rt;
  const el = <T extends keyof HTMLElementTagNameMap>(tag: T, cls = '', text = '') => {
    const n = doc.createElement(tag);
    n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const icon = (name: string) => {
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(SVG, 'path');
    path.setAttribute('d', BOARD_ICONS[name]);
    path.setAttribute('style', 'stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round');
    svg.append(path);
    return svg;
  };
  const button = (label: string, run: () => void, glyph = '', caption = !glyph) => {
    const b = el('button');
    b.title = label;
    b.setAttribute('aria-label', label);
    if (glyph) b.append(icon(glyph));
    if (caption) b.append(el('span', '', label));
    b.onclick = run;
    return b;
  };
  const host = el('div');
  host.setAttribute('data-easels', '');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = el('style', '', EASEL_STYLE);
  const dialog = el('dialog');
  dialog.setAttribute('aria-label', 'Easels');
  dialog.dataset.theme = rt.themeInfo.id;
  dialog.style.setProperty('--tint', rt.vm?.space.color || '#b9bdfe');
  const appearance = rt.view.rootElement()?.getAttribute('m-appearance');
  if (appearance === 'light' || appearance === 'dark') dialog.style.colorScheme = appearance;
  const main = el('main');
  const header = el('header');
  const status = el('output');
  status.setAttribute('aria-live', 'polite');
  const close = button('Done', () => void leave());
  close.className = 'primary';
  dialog.append(main);
  shadow.append(style, dialog);
  (container.nodeType === 9 ? doc.body : container).appendChild(host);
  dialog.showModal();

  let board: Board | null = null;
  let dirty = false;
  let saving: Promise<boolean> | null = null;
  let timer = 0;
  let turn = 0;
  const uid = () => Array.from(win.crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
  const report = (text: string) => { status.textContent = text; };
  const recover = button('Save a Copy', () => {
    if (!board || saving) return;
    board.id = uid();
    board.revision = 0;
    recover.hidden = true;
    void flush();
  });
  recover.hidden = true;
  function confirmButton(label: string, question: string, run: () => void) {
    const control = button(label, () => {
      if (control.textContent === question) run();
      else { control.focus(); rename(question); }
    });
    const rename = (value: string) => {
      control.textContent = control.title = value;
      control.setAttribute('aria-label', value);
    };
    control.className = 'danger';
    // WebKit blurs a focused button on mouse-down even when it is the one being pressed.
    control.onmousedown = e => e.preventDefault();
    control.onblur = () => rename(label);
    return control;
  }
  const discard = confirmButton('Discard', 'Discard unsaved edits?', () => {
    if (saving) return;
    dirty = false;
    win.clearTimeout(timer);
    destroy();
  });
  discard.hidden = true;
  // Serialise edits. A second edit while a write is in flight uses the revision from that write.
  async function write(): Promise<boolean> {
    while (board && dirty) {
      dirty = false;
      report('Saving…');
      const result = await Promise.resolve(rt.host.send('easel.save', structuredClone(board))).catch(() => null);
      if (!result?.revision) {
        dirty = true;
        discard.hidden = false;
        recover.hidden = result?.error !== 'conflict';
        report(result?.error === 'conflict' ? 'Changed in another window' : result?.error === 'invalid' ? 'Too large to save. Undo an edit.' :
          result?.error === 'full' ? 'Easel library full' : 'Couldn’t save. Try Done again.');
        return false;
      }
      recover.hidden = discard.hidden = true;
      board.revision = result.revision;
    }
    report('Saved');
    return true;
  }
  function flush() {
    win.clearTimeout(timer);
    return saving ??= write().finally(() => { saving = null; });
  }
  function changed() {
    dirty = true;
    report('Saving…');
    win.clearTimeout(timer);
    timer = win.setTimeout(() => void flush(), 280);
  }
  function destroy() {
    turn++;
    if (dirty) void flush();
    dialog.close();
    host.remove();
    closed();
  }
  async function leave(url?: string) {
    if (!await flush() || !host.isConnected) return;
    destroy();
    if (url) rt.behaviors.card.openAt({ url });
  }
  dialog.oncancel = e => { e.preventDefault(); void leave(); };
  dialog.onclick = e => { if (e.target === dialog) void leave(); };
  const title = el('input');
  title.maxLength = 100;
  title.placeholder = 'Untitled Easel';
  title.setAttribute('aria-label', 'Easel name');
  const grid = el('div', 'grid');
  async function browse() {
    const token = ++turn;
    if (!await flush() || token !== turn) return;
    board = null;
    const search = el('input');
    search.type = 'search';
    search.placeholder = 'Search Easels…';
    search.setAttribute('aria-label', 'Search Easels');
    header.replaceChildren(icon('easel'), el('strong', '', 'Easels'), search, status, button('New Easel', create, 'plus', true), close);
    grid.replaceChildren();
    main.replaceChildren(header, grid);
    search.focus();
    report('Loading…');
    const rows: Summary[] = await rt.host.send('easel.list', {});
    if (token !== turn) return;
    if (!Array.isArray(rows)) { report('Couldn’t load Easels'); return; }
    report('');
    const filter = () => {
      grid.replaceChildren();
      for (const row of rows) {
        const name = row.title.trim() || 'Untitled Easel';
        if (!name.toLowerCase().includes(search.value.trim().toLowerCase())) continue;
        const b = button(name, async () => {
          const next = ++turn;
          const data = await rt.host.send('easel.read', { id: row.id });
          if (turn !== next) return;
          if (Array.isArray(data?.cards)) edit(data);
          else report('Easel no longer available');
        }, 'easel');
        b.append(el('strong', '', name), el('small', '', `${row.count} ${row.count === 1 ? 'item' : 'items'} · ${new Date(row.updated).toLocaleDateString()}`));
        grid.append(b);
      }
      if (!grid.childElementCount) grid.append(el('p', '', rows.length ? 'No matching Easels' : 'Create an Easel to collect notes, links and sketches.'));
    };
    search.oninput = filter;
    filter();
  }
  function create() {
    edit({ id: uid(), revision: 0, title: '', cards: [] });
    title.focus();
  }

  const stage = el('section');
  const world = el('div', 'world');
  const empty = el('div', 'empty');
  empty.append(icon('easel'), el('strong', '', 'A new Easel'), el('span', '', 'Double-click to add a note, paste a link or pick a pen.'));
  const tools = el('nav'), zooms = el('nav');
  const foot = el('footer');
  foot.append(tools, zooms);
  stage.append(world, empty, foot);
  let color = 0, zoom = 1, dx = 0, dy = 0, drawing = false;
  const past: Drawing[] = [], future: Drawing[] = [];
  const snapshot = (): Drawing => structuredClone({ title: board!.title, cards: board!.cards });
  let typing: EventTarget | null = null;
  const checkpoint = () => {
    typing = null;
    past.push(snapshot());
    if (past.length > 40) past.shift();
    future.length = 0;
    actions();
  };
  const restore = (from: Drawing[], to: Drawing[]) => {
    if (!board || !from.length) return;
    typing = null;
    to.push(snapshot());
    Object.assign(board, from.pop());
    title.value = board.title;
    draw();
    changed();
  };
  const undo = button('Undo', () => restore(past, future), 'undo');
  const redo = button('Redo', () => restore(future, past), 'redo');
  const remove = confirmButton('Delete', 'Delete Easel?', async () => {
    if (!await flush() || !board) return;
    if (!board.revision) { void browse(); return; }
    const { id, revision } = board;
    main.inert = true;
    const res = await Promise.resolve(rt.host.send('easel.delete', { id, revision })).catch(() => null);
    main.inert = false;
    if (res?.revision) void browse(); else report('Couldn’t delete this version');
  });
  function edit(data: Board) {
    turn++;
    board = data;
    title.value = board.title;
    past.length = future.length = 0;
    typing = null;
    report(data.revision ? 'Saved' : '');
    header.replaceChildren(button('Easels', () => void browse(), 'easel', true), title, status, recover, discard, undo, redo, remove, close);
    main.replaceChildren(header, stage);
    reset();
    mode(false);
    draw();
  }
  function actions() {
    undo.disabled = !past.length;
    redo.disabled = !future.length;
  }
  function textChange(field: HTMLInputElement | HTMLTextAreaElement) {
    if (typing !== field) { checkpoint(); typing = field; }
    changed();
  }
  title.oninput = () => { textChange(title); board!.title = title.value; };
  dialog.addEventListener('focusout', () => { typing = null; });
  dialog.onkeydown = e => {
    e.stopPropagation();
    if (!board || e.isComposing) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !['TEXTAREA','INPUT'].includes((e.target as Element).tagName)) {
      e.preventDefault();
      (e.shiftKey ? redo : undo).click();
    }
  };
  const pen = button('Draw', () => mode(!drawing), 'draw', true);
  function mode(value: boolean) {
    drawing = value;
    pen.setAttribute('aria-pressed', String(drawing));
    stage.classList.toggle('drawing', drawing);
  }
  const current = button('Current Tab', () => add('link', rt.vm?.tab?.url ?? ''), 'tab', true);
  current.disabled = !easelLink(rt.vm?.tab?.url ?? '');
  tools.append(button('Note', () => add('note'), 'note', true), button('Link', () => add('link'), 'link', true), current, pen);
  for (const [idx, name] of ['Gold','Rose','Mint','Blue','Violet'].entries()) {
    const b = button(name, () => {
      color = idx;
      for (const other of tools.querySelectorAll('.swatch')) other.setAttribute('aria-pressed', String(other === b));
    });
    b.className = 'swatch';
    b.textContent = '';
    b.style.backgroundColor = PEN[idx];
    b.setAttribute('aria-pressed', String(idx === color));
    tools.append(b);
  }
  const home = button('Reset view', reset);
  zooms.append(button('Zoom out', () => scale(zoom / 1.2), 'minus'), home, button('Zoom in', () => scale(zoom * 1.2), 'plus'));
  function reset() {
    zoom = 1;
    dx = dy = 0;
    const cards = board?.cards ?? [];
    if (cards.length) {
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      const include = (x: number, y: number) => {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      };
      for (const c of cards) {
        include(c.x, c.y);
        if (c.kind !== 'ink') include(c.x + 228, c.y + 162);
        else for (let i = 0; i < c.points.length; i += 2) include(c.x + c.points[i], c.y + c.points[i + 1]);
      }
      zoom = Math.max(.001, Math.min(1, (stage.clientWidth - 48) / Math.max(1, right - left),
        (stage.clientHeight - foot.offsetHeight - 64) / Math.max(1, bottom - top)));
      dx = -(left + right) * zoom / 2;
      dy = -(top + bottom) * zoom / 2 - foot.offsetHeight / 2;
    }
    transform();
  }
  function transform() {
    world.style.transform = `translate(${dx}px,${dy}px) scale(${zoom})`;
    stage.style.backgroundSize = `${Math.max(5, 22 * zoom)}px ${Math.max(5, 22 * zoom)}px`;
    stage.style.backgroundPosition = `calc(50% + ${dx}px) calc(50% + ${dy}px)`;
    home.textContent = Math.max(1, Math.round(zoom * 100)) + '%';
  }
  function scale(z: number, x = 0, y = 0) {
    const next = Math.min(3, Math.max(Math.min(.3, zoom), z));
    dx = x + (dx - x) * next / zoom;
    dy = y + (dy - y) * next / zoom;
    zoom = next;
    transform();
  }
  function local(e: MouseEvent) {
    const b = stage.getBoundingClientRect();
    return { x: e.clientX - b.left - b.width / 2, y: e.clientY - b.top - b.height / 2 };
  }
  const clamp = (n: number) => Math.round(Math.max(-90000, Math.min(90000,n)));
  function at(p: Point) { return { x: clamp((p.x - dx) / zoom), y: clamp((p.y - dy) / zoom) }; }
  stage.onwheel = e => {
    if ((e.target as Element).closest('textarea,nav')) return;
    e.preventDefault();
    const p = local(e);
    if (e.ctrlKey || e.metaKey) scale(zoom * Math.exp(-e.deltaY * .01), p.x, p.y);
    else { dx -= e.deltaX; dy -= e.deltaY; transform(); }
  };
  function room() {
    if (board!.cards.length < 200) return true;
    report('Limit of 200 items reached');
    return false;
  }
  // Keep new cards readable. Search out from the viewport centre for a free place, with a
  // staggered stack only when the visible area is full.
  function freeSpot() {
    const centre = at({ x: 0, y: -32 });
    const maxX = stage.clientWidth / (2 * zoom) - 120;
    const maxY = (stage.clientHeight - 102) / (2 * zoom) - 95;
    for (const y of [0, -196, 196, -392, 392]) {
      for (const x of [0, 246, -246, 492, -492, 738, -738]) {
        if (Math.abs(x) > maxX || Math.abs(y) > maxY) continue;
        const spot = { x: centre.x + x, y: centre.y + y };
        if (!board!.cards.some(c => c.kind !== 'ink' && Math.abs(c.x + 110 - spot.x) < 238 && Math.abs(c.y + 70 - spot.y) < 186)) return spot;
      }
    }
    const offset = (board!.cards.length % 5 - 2) * 22;
    return { x: centre.x + offset, y: centre.y + offset };
  }
  function add(kind: 'note' | 'link', text = '', p?: Point) {
    if (!room()) return;
    checkpoint();
    mode(false);
    const pos = p ?? freeSpot();
    board!.cards.push({ kind, color, text: text.slice(0,4096), x: pos.x - 110, y: pos.y - 70 });
    draw();
    changed();
    world.querySelector<HTMLTextAreaElement>('article:last-child textarea')?.focus();
  }
  const ground = (e: MouseEvent) => e.target === stage || e.target === world;
  stage.ondblclick = e => { if (ground(e) && !drawing) add('note', '', at(local(e))); };
  dialog.onpaste = e => {
    if (!board || (e.target as Element).closest('textarea,input')) return;
    const text = e.clipboardData?.getData('text/plain');
    if (text) { e.preventDefault(); add(easelLink(text) ? 'link' : 'note', text); }
  };

  // One gesture, one undo entry. Only the active element changes on pointer moves.
  let gesture: { id: number, move: (p: Point) => void, end: () => void } | null = null;
  function track(e: PointerEvent, move: (p: Point) => void, end = () => {}) {
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    gesture = { id: e.pointerId, move, end };
  }
  stage.onpointermove = e => { if (gesture?.id === e.pointerId) gesture.move(local(e)); };
  stage.onlostpointercapture = e => {
    if (gesture?.id === e.pointerId) { gesture.end(); gesture = null; }
  };
  stage.onpointerdown = e => {
    if (e.button !== 0 || gesture || !ground(e)) return;
    (shadow.activeElement as HTMLElement | null)?.blur();
    const p = local(e);
    if (drawing && room()) {
      checkpoint();
      const card: Card = { kind: 'ink', color, ...at(p), points: [0,0,1,1] };
      board!.cards.push(card);
      draw();
      const path = world.querySelector('svg:last-child path')!;
      track(e, next => {
        const {x,y} = at(next);
        if (card.points.length >= 4096) return;
        card.points.push(clamp(x - card.x), clamp(y - card.y));
        path.setAttribute('d', 'M' + card.points.join(' '));
      }, changed);
    } else if (!drawing) {
      const left = dx, top = dy;
      track(e, next => { dx = left + next.x - p.x; dy = top + next.y - p.y; transform(); });
    }
  };
  function draw() {
    actions();
    world.replaceChildren();
    empty.hidden = !!board!.cards.length;
    for (const c of board!.cards) {
      const erase = () => {
        checkpoint();
        board!.cards.splice(board!.cards.indexOf(c), 1);
        draw();
        changed();
      };
      let item: HTMLElement | SVGSVGElement;
      if (c.kind === 'ink') {
        const svg = doc.createElementNS(SVG, 'svg');
        const path = doc.createElementNS(SVG, 'path');
        path.setAttribute('class', 'stroke');
        path.setAttribute('stroke', PEN[c.color]);
        path.setAttribute('d', 'M' + c.points.join(' '));
        svg.append(path);
        svg.oncontextmenu = e => { e.preventDefault(); erase(); };
        item = svg;
      } else {
        const card = el('article', c.kind);
        if (c.kind === 'note') card.style.backgroundColor = PAPER[c.color];
        else card.style.setProperty('--stripe', PEN[c.color]);
        const top = el('div', 'row');
        top.append(icon(c.kind), button('Remove card', erase, 'close'));
        const field = el('textarea');
        field.maxLength = 4096;
        field.placeholder = c.kind === 'note' ? 'Write a note…' : 'Paste a web address…';
        field.setAttribute('aria-label', c.kind === 'note' ? 'Note text' : 'Link address');
        field.value = c.text;
        card.append(top, field);
        const preview = button('Preview link', () => { const url = easelLink(c.text); if (url) void leave(url); });
        const update = () => {
          const url = easelLink(c.text);
          preview.disabled = !url;
          preview.textContent = url ? 'Preview ' + new URL(url).hostname + ' ↗' : 'Enter an HTTP or HTTPS link';
        };
        if (c.kind === 'link') { card.append(preview); update(); }
        field.oninput = () => { textChange(field); c.text = field.value; if (c.kind === 'link') update(); };
        item = card;
      }
      const place = () => { item.style.transform = `translate(${c.x}px,${c.y}px)`; };
      place();
      item.onpointerdown = e => {
        if (e.button !== 0 || gesture || (e.target as Element).closest('button,textarea')) return;
        const p = at(local(e)), left = c.x, top = c.y;
        let moved = false;
        track(e, next => {
          if (!moved) { moved = true; checkpoint(); }
          const q = at(next);
          c.x = clamp(left + q.x - p.x);
          c.y = clamp(top + q.y - p.y);
          place();
        }, () => { if (moved) changed(); });
      };
      world.append(item);
    }
  }
  return { browse, create, destroy };
}
