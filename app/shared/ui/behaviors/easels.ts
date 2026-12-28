// Boards live in Margin's library, outside a theme's view model. A single panel owns editing and input.
import { identify, documentDrawing, mergeDrawing, type DocumentDrawing } from '../shared-easel.ts';
import { panelRoot } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { EASEL_STYLE, BOARD_ICONS, panelTheme } from '../easel-style.ts';

import { easelLink, extent, picture, renderBoard, shape, PAPER, PEN, type Card, type Drawing, type Point, type Tool } from '../easel-art.ts';
import { drawMark } from '../look-marks.ts';
import { arcadiaBuilt } from '../themes/packages.ts';

type Board = Drawing & { id: string, revision: number };
type Summary = Omit<Board, 'cards'> & { count: number, updated: number };
const SVG = 'http://www.w3.org/2000/svg';

type Seed = { title: string, links: string[] };

export function installEasels(rt: Rt) {
  let panel: ReturnType<typeof createPanel> | null = null;
  return {
    open(fresh: boolean, seed?: Seed, choice?: { id: string } | 'join') {
      if (panel || rt.behaviors.boosts.busy() || rt.behaviors.activity.busy()) return false;
      rt.behaviors.menus.close();
      const inLibrary = !!rt.ui.library?.open && rt.ui.library.section === 'easels';
      if (!inLibrary) rt.behaviors.ends.closeLibrary();
      panel = createPanel(rt, () => {
        panel = null;
        if (inLibrary && !rt.destroyed) rt.behaviors.libraryPanels.refresh();
        rt.panelChanged();
      }, inLibrary);
      rt.panelChanged();
      if (fresh) panel.create(seed);
      else if (choice && choice !== 'join') void panel.readBoard(choice.id);
      else void panel.browse(choice === 'join');
      return true;
    },
    rect: () => panel ? [0, 0, rt.win.innerWidth, rt.win.innerHeight] : null,
    busy: () => !!panel,
    destroy: () => panel?.destroy(),
  };
}

function createPanel(rt: Rt, closed: () => void, inLibrary: boolean) {
  const { doc, win, container } = rt;
  const el = <T extends keyof HTMLElementTagNameMap>(tag: T, cls = '', text = '') => {
    const n = doc.createElement(tag);
    n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const icon = (name: string) => {
    const own = drawMark(doc, rt.themeInfo.marks, 'panel', name);
    if (own) return own;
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
    rt.view.help(b, label);
    b.setAttribute('aria-label', label);
    if (glyph) b.append(icon(glyph));
    if (caption) b.append(el('span', '', label));
    b.onclick = run;
    return b;
  };
  const host = el('div');
  host.setAttribute('data-easels', '');
  const shadow = panelRoot(host, rt);
  const style = el('style', '', EASEL_STYLE);
  const dialog = el('dialog');
  dialog.setAttribute('aria-label', 'Easels');
  panelTheme(dialog, rt.themeInfo.id, rt.state?.settings);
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
  let shared: { invite: string, revision: number, base: DocumentDrawing } | null = null;
  let checking = false, blocked = false;
  // Poll promptly during collaboration, then ease off for a board left open all day.
  let poll = 0, quiet = 0, nextRead = 0;
  function resumeReads() { quiet = nextRead = 0; }
  function disconnect() {
    win.clearInterval(poll);
    shared = null;
    blocked = false;
    sharing.hidden = true;
  }
  const request = async (payload: Record<string, unknown>) => {
    try { return await rt.host.send('workspace', payload) ?? { error: 'offline' }; }
    catch { return { error: 'offline' }; }
  };
  const problem = (error: string) => ({
    disabled: 'Sharing is off on this installation.', invite: 'Paste an invitation from this server.',
    offline: 'Can’t reach the server. Try again.', invalid: 'Invalid Easel or over 4 MB.',
    conflict: 'Conflicting changes. Save a local copy.', gone: 'Sharing has ended or the link expired.',
    busy: 'Server busy. Try again shortly.',
  } as Record<string,string>)[error] ?? 'Couldn’t share this Easel.';
  let dirty = false;
  let saving: Promise<boolean> | null = null;
  let timer = 0;
  let turn = 0;
  let transferring = false;
  async function transfer(payload: Record<string, unknown>) {
    // Prevent a second share, a lost invitation or an edit landing between Stop and its local copy.
    transferring = main.inert = true;
    try { return await request(payload); }
    finally { transferring = main.inert = false; }
  }
  const uid = () => Array.from(win.crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
  const report = (text: string) => { status.textContent = text; };
  const recover = button('Save a Copy', () => {
    if (!board || saving) return;
    const local = { ...board, id: uid(), revision: 0 };
    disconnect();
    recover.hidden = discard.hidden = true;
    edit(local);
    dirty = true;
    void flush();
  });
  recover.hidden = true;
  function confirmButton(label: string, question: string, run: () => void) {
    const control = button(label, () => {
      if (control.textContent === question) run();
      else { control.focus(); rename(question); }
    });
    const rename = (value: string) => {
      control.textContent = value;
      rt.view.help(control, value);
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
      const room = shared;
      let result;
      if (room) {
        const document = identify(board, uid);
        result = document && !blocked ? await request({ op: 'write', invite: room.invite, revision: room.revision, document }) : { error: blocked ? 'conflict' : 'invalid' };
        if (room !== shared) return false;
        if (result.error === 'conflict' && !blocked) {
          const latest = await request({ op: 'read', invite: room.invite, revision: room.revision });
          if (room !== shared) return false;
          const remote = documentDrawing(latest.document), current = identify(board, uid);
          const merged = remote && current && mergeDrawing(room.base, current, remote);
          if (merged && latest.revision > room.revision) {
            room.base = remote!;
            room.revision = latest.revision;
            applyRemote(merged);
            dirty = true;
            continue;
          }
          if (latest.error) result = latest;
          else blocked = true;
        }
        if (result.revision && document) {
          room.base = document;
          room.revision = result.revision;
        }
      } else result = await Promise.resolve(rt.host.send('easel.save', structuredClone(board))).catch(() => null);
      if (!result?.revision) {
        dirty = true;
        discard.hidden = false;
        recover.hidden = !room && result?.error !== 'conflict';
        if (room) { report(problem(result?.error)); return false; }
        report(result?.error === 'conflict' ? 'Changed in another window' : result?.error === 'invalid' ? 'Too large to save. Undo an edit.' :
          result?.error === 'full' ? 'Easel library full' : 'Couldn’t save. Try Done again.');
        return false;
      }
      recover.hidden = discard.hidden = true;
      board.revision = result.revision;
    }
    report(shared ? 'Shared · Saved' : 'Saved');
    return true;
  }
  function flush() {
    win.clearTimeout(timer);
    return saving ??= write().finally(() => { saving = null; });
  }
  function changed() {
    dirty = true;
    resumeReads();
    report('Saving…');
    win.clearTimeout(timer);
    timer = win.setTimeout(() => void flush(), 280);
  }
  function destroy() {
    turn++;
    if (dirty) void flush();
    win.clearInterval(poll);
    dialog.close();
    host.remove();
    closed();
  }
  async function leave(url?: string) {
    if (transferring || !await flush() || !host.isConnected) return;
    destroy();
    if (url) { rt.behaviors.ends.closeLibrary(); rt.behaviors.card.openAt({ url }); }
  }
  const more = el('details', 'more');
  const summary = el('summary', '', '•••');
  summary.setAttribute('aria-label', 'Easel actions');
  rt.view.help(summary, 'Easel actions');
  const actionsMenu = el('div');
  more.append(summary, actionsMenu);
  dialog.addEventListener('pointerdown', e => {
    if (more.open && !more.contains(e.target as Node)) more.open = false;
  });
  dialog.oncancel = e => {
    e.preventDefault();
    if (more.open) { more.open = false; summary.focus(); }
    else if (drawing) mode(null);
    else void leave();
  };
  dialog.onclick = e => { if (e.target === dialog) void leave(); };
  const title = el('input');
  title.maxLength = 100;
  title.placeholder = 'Untitled Easel';
  title.setAttribute('aria-label', 'Easel name');
  const grid = el('div', 'grid');
  async function readBoard(id: string) {
    const next = ++turn;
    if (!board && !grid.isConnected) {
      header.replaceChildren(status, close);
      main.replaceChildren(header);
      report('Loading…');
    }
    try {
      const data = await rt.host.send('easel.read', { id });
      if (turn !== next) return;
      if (Array.isArray(data?.cards)) edit(data);
      else report('Easel no longer available');
    } catch { if (turn === next) report('Couldn’t open this Easel'); }
  }
  async function browse(join = false) {
    if (inLibrary && !join) { await leave(); return; }
    const token = ++turn;
    if (!await flush() || token !== turn) return;
    disconnect();
    board = null;
    const search = el('input');
    search.type = 'search';
    search.placeholder = 'Search Easels…';
    search.setAttribute('aria-label', 'Search Easels');
    header.replaceChildren(icon('easel'), el('strong', '', 'Easels'), search, status, button('Join', () => void offer(true)), button('New Easel', () => create(), 'plus', true), close);
    grid.replaceChildren();
    main.replaceChildren(header, sharing, grid);
    search.focus();
    report('Loading…');
    if (join) {
      header.replaceChildren(el('strong', '', 'Join an Easel'), status, close);
      main.replaceChildren(header, sharing);
      dialog.classList.add('joining');
      report('');
      await offer(true);
      return;
    }
    grid.hidden = false;
    const rows: Summary[] = await rt.host.send('easel.list', {});
    if (token !== turn) return;
    if (!Array.isArray(rows)) { report('Couldn’t load Easels'); return; }
    report('');
    const filter = () => {
      grid.replaceChildren();
      for (const row of rows) {
        const name = row.title.trim() || 'Untitled Easel';
        if (!name.toLowerCase().includes(search.value.trim().toLowerCase())) continue;
        const b = button(name, () => void readBoard(row.id), 'easel');
        b.append(el('strong', '', name), el('small', '', `${row.count} ${row.count === 1 ? 'item' : 'items'} · ${new Date(row.updated).toLocaleDateString()}`));
        grid.append(b);
      }
      if (!grid.childElementCount) grid.append(el('p', '', rows.length ? 'No matching Easels' : 'Create an Easel to collect notes, links and sketches.'));
    };
    search.oninput = filter;
    filter();
  }
  function create(seed?: Seed) {
    const columns = Math.ceil(Math.sqrt(seed?.links.length ?? 1));
    const cards = seed?.links.map((text, i): Card => ({
      kind: 'link', text, x: (i % columns) * 252, y: Math.floor(i / columns) * 184, color: i % PAPER.length,
    })) ?? [];
    edit({ id: uid(), revision: 0, title: seed?.title.slice(0, 100) ?? '', cards });
    if (seed) changed();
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
  let color = 0, zoom = 1, dx = 0, dy = 0, drawing: Tool | null = null;
  const past: Drawing[] = [], future: Drawing[] = [];
  // Share immutable image strings across the undo history. Only strokes have nested mutable state.
  const snapshot = (): Drawing => ({
    title: board!.title,
    cards: board!.cards.map(c => c.kind === 'ink' ? { ...c, points: [...c.points] } : { ...c }),
  });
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
  const sharing = el('div', 'sharing');
  sharing.hidden = true;
  const share = button('Share', () => void offer(false));
  const copy = (invite: string) => {
    if (rt.host.perform?.('copyUrl', { url: invite })) report('Invitation copied');
    else report('Select and copy the invitation');
  };
  async function offer(join: boolean) {
    if (!sharing.hidden) { sharing.hidden = true; return; }
    const token = turn;
    const info = await request({ op: 'info' });
    if (token !== turn) return;
    sharing.hidden = false;
    const cancel = button('Close', () => { if (join && inLibrary) void leave(); else sharing.hidden = true; });
    if (!info.origin) {
      sharing.replaceChildren(el('span', '', info.error === 'disabled' ? 'Sharing is off. Configure a workspace server to collaborate.' : problem(info.error)), cancel);
      return;
    }
    const field = el('input');
    field.placeholder = 'Paste invitation link';
    field.setAttribute('aria-label', 'Invitation link');
    field.spellcheck = false;
    field.autocomplete = 'off';
    const note = el('span', '', 'Anyone with the link can edit or end sharing. Expires 30 days after the last edit.');
    if (shared) {
      const room = shared;
      field.value = room.invite;
      field.readOnly = true;
      sharing.replaceChildren(note, field, button('Copy invite', () => copy(room.invite)),
        button('Keep a local copy', () => { recover.click(); }),
        confirmButton('Stop sharing', 'End for everyone?', async () => {
          if (!await flush() || room !== shared) return;
          const res = await transfer({ op: 'stop', invite: room.invite, revision: room.revision });
          if (room !== shared) return;
          if (res.error) { report(problem(res.error)); return; }
          recover.click();
        }), cancel);
      return;
    }
    const submit = button(join ? 'Join Easel' : 'Share a copy', async () => {
      if (submit.disabled) return;
      submit.disabled = true;
      if (!await flush() || turn !== token) { submit.disabled = false; return; }
      const document = board && identify(board, uid);
      const invite = field.value.trim();
      const res = await transfer(join ? { op: 'read', invite, revision: 0 } : { op: 'create', document });
      submit.disabled = false;
      if (token !== turn || !host.isConnected) return;
      const base = join ? documentDrawing(res.document) : document;
      if (!base || !res.revision || !(res.invite || invite)) { report(problem(res.error ?? 'invalid')); return; }
      const current = board && identify(board, uid);
      shared = { invite: res.invite || invite, revision: res.revision, base };
      sharing.hidden = true;
      edit({ ...(current ?? structuredClone(base)), revision: res.revision, id: uid() });
      if (current && JSON.stringify(current) !== JSON.stringify(base)) changed();
      resumeReads();
      poll = win.setInterval(() => void refreshShared(), 2400);
      if (!join) { copy(shared.invite); void offer(false); }
    });
    submit.className = 'primary';
    sharing.replaceChildren(el('strong', '', info.origin), ...(join ? [field] : [note]), submit, cancel);
    if (join) field.focus();
  }

  function applyRemote(drawing: DocumentDrawing) {
    if (!board || !shared) return;
    const focused = shadow.activeElement;
    const key = focused?.getAttribute('data-card');
    const caret = focused?.tagName === 'TEXTAREA' ? (focused as HTMLTextAreaElement).selectionStart : null;
    Object.assign(board, structuredClone(drawing), { revision: shared.revision });
    if (title.value !== board.title) title.value = board.title;
    past.length = future.length = 0;
    typing = null;
    draw();
    if (key && caret != null) {
      const field = world.querySelector<HTMLTextAreaElement>('[data-card="' + key + '"]');
      field?.focus({ preventScroll: true });
      field?.setSelectionRange(caret, caret);
    }
  }
  async function refreshShared() {
    const room = shared;
    if (!room || transferring || checking || dirty || saving || gesture || doc.hidden || blocked || Date.now() < nextRead) return;
    checking = true;
    const revision = room.revision;
    const data = await request({ op: 'read', invite: room.invite, revision });
    checking = false;
    if (transferring || room !== shared || !host.isConnected || revision !== room.revision || saving || dirty || gesture) return;
    if (data.error) {
      nextRead = Date.now() + 30_000;
      if (data.error === 'gone') { win.clearInterval(poll); recover.hidden = false; }
      report(problem(data.error));
      return;
    }
    if (data.revision === revision) {
      quiet++;
      if (quiet >= 12) nextRead = Date.now() + (quiet >= 24 ? 30_000 : 9_000);
      report('Shared · Saved');
      return;
    }
    resumeReads();
    const remote = documentDrawing(data.document);
    if (!remote || !(data.revision > revision)) { report(problem('invalid')); return; }
    room.base = remote;
    room.revision = data.revision;
    applyRemote(remote);
    report('Shared · Updated');
  }
  function edit(data: Board) {
    turn++;
    board = data;
    sharing.hidden = true;
    title.value = board.title;
    past.length = future.length = 0;
    typing = null;
    identify(board, uid);
    remove.hidden = !!shared;
    share.textContent = shared ? 'Sharing' : 'Share';
    rt.view.help(share, share.textContent);
    share.setAttribute('aria-label', share.textContent);
    report(shared ? 'Shared · Saved' : data.revision ? 'Saved' : '');
    dialog.classList.remove('joining');
    more.open = false;
    const back = button('Easels', () => void browse(), 'easel', true);
    header.replaceChildren(back, title, status, recover, discard, undo, redo);
    if (arcadiaBuilt(rt.themeInfo.id)) {
      actionsMenu.replaceChildren(output, remove);
      header.append(share, more, close);
    } else header.append(output, share, remove, close);
    main.replaceChildren(header, sharing, stage);
    reset();
    mode(null);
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
    // The drawing clicked last: gone with ⌫, let go with Escape (which closes the Easel after that).
    const remove = e.key === 'Backspace' || e.key === 'Delete';
    if (!picked || (!remove && e.key !== 'Escape') || ['TEXTAREA','INPUT','SELECT'].includes((e.target as Element).tagName)) return;
    e.preventDefault();
    if (remove) picked.erase(); else pick(null);
  };
  const instruments = (['draw', 'arrow', 'box', 'oval'] as const).map(tool => {
    const b = button({ draw: 'Draw', arrow: 'Arrow', box: 'Rectangle', oval: 'Oval' }[tool],
      () => mode(drawing === tool ? null : tool), tool);
    return { tool, b };
  });
  function mode(value: Tool | null) {
    drawing = value;
    for (const { tool, b } of instruments) b.setAttribute('aria-pressed', String(tool === value));
    stage.classList.toggle('drawing', !!drawing);
  }
  async function addImage(file?: File, pos?: Point) {
    const owner = board;
    if (!owner || !room()) return;
    if (file && (file.size > 12 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
      report('Choose a JPEG, PNG or WebP up to 12 MB');
      return;
    }
    try {
      const source = file ?? await rt.host.send('easel.picture');
      if (source == null) report('Choose a JPEG, PNG or WebP up to 12 MB');
      if (!source || board !== owner || !host.isConnected) return;
      const image = await picture(doc, source);
      if (board !== owner || !host.isConnected || !room()) return;
      const bytes = new TextEncoder().encode(JSON.stringify(owner)).length;
      if (image.src.length > 2_000_000 || bytes + image.src.length + 256 > 4 * 1024 * 1024) {
        report('This image won’t fit. Try a smaller picture or another Easel.');
        return;
      }
      checkpoint();
      mode(null);
      const p = pos ?? freeSpot();
      owner.cards.push({ kind: 'image', color, x: Math.round(p.x - image.w / 2), y: Math.round(p.y - image.h / 2), ...image });
      draw();
      changed();
    } catch { if (board === owner) report('Couldn’t read that image'); }
  }
  const native = !!rt.host.platform.features?.easelFiles;
  const picker = el('input');
  picker.type = 'file';
  picker.accept = 'image/jpeg,image/png,image/webp';
  picker.onchange = () => { if (picker.files?.[0]) void addImage(picker.files[0]); picker.value = ''; };
  const photo = button('Image', () => { if (native) void addImage(); else picker.click(); }, 'photo');
  async function exportArt(format: 'png' | 'html') {
    const owner = board;
    if (!owner?.cards.length) { report('Add something to export'); return; }
    const name = owner.title.trim() || 'Untitled Easel';
    try {
      const content = await renderBoard(doc, snapshot(), format);
      if (owner !== board || !host.isConnected) return;
      if (native) {
        const result = await rt.host.send('easel.export', { format, name, content });
        if (result == null) report('Couldn’t save the export');
      } else {
        const a = el('a');
        a.download = name.replace(/[^a-z0-9 ._-]/gi, '_') + '.' + format;
        const file = format === 'html' ? new Blob([content], { type: 'text/html' })
          : new Blob([Uint8Array.from(atob(content), c => c.charCodeAt(0))], { type: 'image/png' });
        a.href = URL.createObjectURL(file);
        a.click();
        win.setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
    } catch { report('Couldn’t create the export'); }
  }
  const output = el('select');
  output.setAttribute('aria-label', 'Export Easel');
  for (const [value, label] of [['', 'Export…'], ['png', 'PNG image'], ['html', 'Web page with links']]) {
    const option = el('option', '', label);
    option.value = value;
    output.append(option);
  }
  output.onchange = () => {
    if (output.value === 'png' || output.value === 'html') void exportArt(output.value);
    output.value = '';
    more.open = false;
  };
  const current = button('Current Tab', () => add('link', rt.vm?.tab?.url ?? ''), 'tab', true);
  current.disabled = !easelLink(rt.vm?.tab?.url ?? '');
  tools.append(button('Note', () => add('note'), 'note', true), button('Link', () => add('link'), 'link', true), current, photo, ...instruments.map(t => t.b));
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
      const { left, right, top, bottom } = extent(cards);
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
    mode(null);
    const pos = p ?? freeSpot();
    board!.cards.push({ kind, color, text: text.slice(0,4096), x: pos.x - 110, y: pos.y - 70 });
    draw();
    changed();
    world.querySelector<HTMLTextAreaElement>('article:last-child textarea')?.focus();
  }
  const ground = (e: MouseEvent) => e.target === stage || e.target === world;
  stage.ondblclick = e => { if (ground(e) && !drawing) add('note', '', at(local(e))); };
  stage.ondragover = e => {
    if (e.dataTransfer?.types.some(type => ['Files', 'text/plain', 'text/uri-list'].includes(type))) e.preventDefault();
  };
  stage.ondrop = e => {
    e.preventDefault();
    const file = e.dataTransfer?.files[0];
    if (file) void addImage(file, at(local(e)));
    else {
      const text = e.dataTransfer?.getData('text/plain') || e.dataTransfer?.getData('text/uri-list');
      if (text) add(easelLink(text) ? 'link' : 'note', text, at(local(e)));
    }
  };
  dialog.onpaste = e => {
    const file = e.clipboardData?.files[0];
    if (board && file) { e.preventDefault(); void addImage(file); return; }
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
    pick(null);
    const p = local(e);
    if (drawing && room()) {
      checkpoint();
      const tool = drawing;
      const card: Card = { kind: 'ink', color, ...at(p), points: [0,0,1,1] };
      board!.cards.push(card);
      draw();
      const ink = world.lastElementChild!, path = ink.querySelector('.stroke')!;
      track(e, next => {
        const {x,y} = at(next);
        if (card.points.length >= 4096) return;
        if (tool === 'draw') card.points.push(clamp(x - card.x), clamp(y - card.y));
        else card.points = shape(tool, clamp(x - card.x), clamp(y - card.y));
        path.setAttribute('d', 'M' + card.points.join(' '));
      }, () => { corner(ink, card); changed(); });
    } else if (!drawing) {
      const left = dx, top = dy;
      track(e, next => { dx = left + next.x - p.x; dy = top + next.y - p.y; transform(); });
    }
  };
  function corner(ink: Element, card: Card) {
    const { right, top } = extent([{ ...card, x: 0, y: 0 }]), x = ink.querySelector('button')!;
    x.style.left = right + 'px';
    x.style.top = top + 'px';
  }
  let picked: { card: Card, item: Element, erase: () => void } | null = null;
  function pick(next: typeof picked) {
    picked?.item.classList.remove('picked');
    picked = next;
    next?.item.classList.add('picked');
  }
  function draw() {
    actions();
    pick(null);
    world.replaceChildren();
    empty.hidden = !!board!.cards.length;
    for (const c of board!.cards) {
      const erase = () => {
        checkpoint();
        board!.cards.splice(board!.cards.indexOf(c), 1);
        draw();
        changed();
      };
      let item: HTMLElement;
      if (c.kind === 'ink') {
        const svg = doc.createElementNS(SVG, 'svg');
        const path = doc.createElementNS(SVG, 'path');
        path.setAttribute('class', 'stroke');
        path.setAttribute('stroke', PEN[c.color]);
        path.setAttribute('d', 'M' + c.points.join(' '));
        svg.append(path);
        // Its X at its top right corner: under the pointer, or once it's clicked.
        item = el('div', 'ink');
        item.append(svg, button('Remove drawing', erase, 'close'));
        corner(item, c);
        item.oncontextmenu = e => e.preventDefault();
      } else if (c.kind === 'image') {
        const frame = el('figure');
        const img = el('img');
        img.draggable = false;
        img.alt = 'Easel image';
        img.src = c.src;
        img.width = c.w;
        img.height = c.h;
        frame.append(img, button('Remove image', erase, 'close'));
        item = frame;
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
        field.setAttribute('data-card', c.key ??= uid());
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
        pick(c.kind === 'ink' ? { card: c, item, erase } : null);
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
  return { browse, readBoard, create, destroy };
}
