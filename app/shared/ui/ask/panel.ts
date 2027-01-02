// One talk per window. Its script stays loaded across space and theme switches, while the box belongs to the space
// in front. A closed box holds no elements, subscription or clock. The app keeps the actual history.
import { themeCard } from '../theme-edit/card.ts';
import { themeEditor } from '../theme-edit/editor.ts';
import type { Selection } from '../behaviors/tab-selection.ts';
import { isId } from './messages.ts';
import { nameShown } from '../made-themes.ts';
import type { Rt } from '../runtime.ts';
import { answeredBy, pickerName } from './models.ts';
import { aiList, modelMenu } from './ais.ts';
import { drawCard, type Controls } from './cards.ts';
import { button, el, mark, redraw } from './elements.ts';
import { renderText, appendWords } from './markdown.ts';
import { Talk, rowsOf, words } from './talk.ts';
import { reference } from './reference.ts';
import { STYLE } from './style.ts';

export type Face = 'talk' | 'edit' | 'changes';
export interface AskAt {
  box: HTMLElement, rt: Rt, face: Face, enabled: boolean,
  close(): void, change(face: Face): void,
  size(small: boolean, dot: boolean): void,
}
export interface AskPanel {
  show(face: Face, text?: string): void,
  close(): void,
  field(): HTMLElement | null,
  update(on: boolean): void,
  destroy(keepDrawing?: boolean): void,
  readonly small: boolean,
}

const keep = new WeakMap<Rt['host'], { talk: Talk, small: boolean, unread: boolean }>();
const names = { talk: 'Ask', edit: 'Edit Theme', changes: 'Changes' };
const pulse = () => el('span', 'pulse', el('i'), el('i'), el('i'));
const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

export function askPanel(at: AskAt): AskPanel {
  const { rt, box } = at, { host } = rt;
  let face = at.face, enabled = at.enabled;
  const saved = keep.get(host) ?? { talk: new Talk(), small: false, unread: false };
  keep.set(host, saved);
  const { talk } = saved;
  let gone = false, subscription: (() => void) | undefined, warmed = false, sending = false;
  let editor: ReturnType<typeof themeEditor> | undefined, selectedRow: string | undefined;
  let list: ReturnType<typeof aiList> | undefined;
  let page: 'history' | 'models' | 'add' | 'sent' | 'link' | null = null;
  let sendingText = '', link = '', searchText = '', sentText: string | null = null;
  let beforeSent: null | 'add' | 'models' = null;
  let lastWords = '', paragraph: HTMLElement | null = null, paint: number | undefined, atTime = 0;
  const head = el('div', 'head'), body = el('div', 'scroll'), mini = el('div', 'small');
  const field = el('textarea'), warning = el('div', 'warning note'), live = el('div', 'live');
  const pick = button('Choose an AI', () => { page = 'models'; draw(); focus(); void ui.ask('ai.list'); }, 'pick');
  const send = button('Send', () => talk.busy ? stop() : submit(), 'btn main send', mark('send'));
  const composer = el('div', 'composer', field, el('div', 'tools', pick, send));
  const style = el('style', '', STYLE);
  live.setAttribute('role', 'status');
  live.setAttribute('aria-atomic', 'true');
  body.tabIndex = -1;
  field.placeholder = 'Ask, or say what to change';
  field.rows = 1;
  field.maxLength = 20_000;
  field.value = talk.draft;
  field.addEventListener('input', () => {
    talk.draft = field.value;
    if (!warmed && talk.draft.trim()) { warmed = true; void ui.ask('ask.typing'); }
    fit();
  });
  field.title = 'Paste a reference image to add its colors to your draft';
  field.addEventListener('paste', async (event) => {
    if (!event.isTrusted) return;
    const file = Array.from(event.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    const chat = talk.chat, before = field.value, start = field.selectionStart, end = field.selectionEnd;
    const same = () => !gone && chat === talk.chat && field.isConnected && !composer.hidden;
    try {
      const colors = await reference(file);
      if (!same()) return;
      const text = (start ? '\n' : '') + colors + '\n';
      if (before !== field.value || before.length - (end - start) + text.length > field.maxLength) {
        return warn('The draft changed or is full. Paste the picture again in a shorter draft.');
      }
      field.setRangeText(text, start, end, 'end');
      field.dispatchEvent(new Event('input'));
      live.textContent = 'Colors added to the draft. The picture stays on this device.';
    } catch {
      if (same()) warn('Couldn’t sample colors. Paste a PNG, JPEG or WebP up to 8 MB.');
    }
  });
  field.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    submit();
  });
  composer.addEventListener('click', (e) => { if (!(e.target as Element).closest('button')) field.focus(); });
  box.append(style, head, body, warning, composer, mini, live);
  // Every change card for the theme in front uses one reading of its list per drawing.
  let changes: ReturnType<Controls['ask']> | undefined;
  const readChanges = () => changes ??= ui.ask('theme.changes', { theme: rt.themeInfo.worn });
  const ui: Controls = {
    talk,
    async ask(name, arg) {
      const a = await host.ask?.(name, arg) ?? { ok: false, code: 'gone', error: '' } as const;
      if (!a.ok && !gone && name !== 'ask.typing') {
        const line = name === 'ask.send' ? 'Couldn’t send. Your message is kept.' : 'Margin couldn’t do that. Try again.';
        warn(line);
      }
      return a;
    },
    copy(text) { if (text && host.perform?.('copyUrl', { url: text })) live.textContent = 'Copied'; },
    sent() {
      beforeSent = page === 'add' || page === 'models' ? page : null;
      sentText = null;
      page = 'sent';
      draw();
      void ui.ask('ask.sent');
    },
    theme(card, box) {
      themeCard(rt, ui, card, box, readChanges, (mode, row) => {
        selectedRow = row;
        at.change(mode);
      });
    },
    refresh: () => draw(),
  };
  function warn(line: string) {
    warning.replaceChildren(el('span', '', line), button('Dismiss', () => { talk.warning = ''; warning.replaceChildren(); }, 'tool', mark('close')));
    live.textContent = line;
  }
  function fit() {
    const stop = talk.busy;
    send.disabled = !stop && (!field.value.trim() || sending);
    send.replaceChildren(mark(stop ? 'stop' : 'send'));
    send.title = stop ? 'Stop' : 'Send';
    send.setAttribute('aria-label', send.title);
    send.classList.toggle('main', !send.disabled && !stop && !body.querySelector('.main'));
    if (composer.hidden) return;
    field.style.height = 'auto';
    field.style.height = Math.min(114, field.scrollHeight) + 'px';
  }
  function write(text: string) {
    talk.draft = field.value = text;
    fit();
    field.focus({ preventScroll: true });
    field.setSelectionRange(text.length, text.length);
  }
  function stop() {
    talk.queued = '';
    void ui.ask('ask.stop');
  }
  function submit() {
    const text = field.value.trim();
    if (!enabled || !text || sending) return;
    const selection = rt.behaviors.selection?.current() as Selection | null;
    const about = (selection?.picks ?? []).map((p) => p.tabId ?? p.pinId).filter(isId).slice(0, 20);
    if (talk.busy && !talk.waiting) {
      if (!talk.queued) { talk.queued = text; talk.about = about; write(''); draw(); }
      else warn('A question is waiting. Remove it to queue another.');
      return;
    }
    page = null;
    if (face !== 'talk') at.change('talk');
    warmed = false;
    sending = true;
    write('');
    talk.warning = '';
    warning.replaceChildren();
    sendingText = text;
    live.textContent = 'Ask is working';
    talk.busy = true;
    talk.doing = '';
    draw();
    void ui.ask('ask.send', { text, about }).then((a) => {
      sending = false;
      if (!a.ok && sendingText) {
        sendingText = '';
        talk.busy = false;
        talk.draft = [text, talk.draft].filter(Boolean).join('\n');
        if (!gone) { write(talk.draft); draw(); }
      }
      if (!gone) fit();
    });
  }

  function history() {
    const search = el('input', 'field'), rows = el('div');
    search.type = 'search';
    search.value = searchText;
    search.placeholder = 'Search earlier talks';
    search.setAttribute('aria-label', search.placeholder);
    function remove(id: string, title: string, here: HTMLElement) {
      const yes = button('Delete', () => { void ui.ask('ask.delete', { chat: id }); back(); }, 'btn main');
      here.replaceChildren(el('h3', '', title), el('div', 'actions', yes, button('Cancel', showRows)));
      here.querySelector('button:last-child')?.scrollIntoView({ block: 'nearest' });
      here.querySelector<HTMLButtonElement>('button:last-child')?.focus();
    }
    function showRows() {
      rows.replaceChildren();
      for (const t of talk.earlier) {
        const name = words(t.name), id = words(t.id);
        if (!name.toLowerCase().includes(search.value.toLowerCase())) continue;
        const row = el('div', 'pair');
        const pick = button(name, () => { void ui.ask('ask.pick', { chat: id }); back(); }, 'choice');
        pick.disabled = talk.busy;
        const del = button(`Delete ${name}`, () => remove(id, 'Delete this talk?', row), 'tool', mark('close'));
        del.disabled = talk.busy;
        row.append(pick, del);
        rows.append(row);
      }
      if (!rows.childElementCount) rows.append(el('p', 'note', search.value ? 'No matching talks.' : 'No earlier talks.'));
      if (talk.earlier.length && !talk.busy) rows.append(button('Delete All Talks…', () => remove('all', 'Delete all talks? Your theme changes stay.', rows), 'link'));
    }
    search.addEventListener('input', () => { searchText = search.value; showRows(); });
    showRows();
    return el('div', 'earlier', search, rows, el('p', 'note', 'Talks are kept on this Mac for 90 days.'));
  }

  function start() {
    const block = el('div', 'start', el('h2', '', 'What would you like?'));
    for (const [cls, name, line, space] of [['kitchen', 'Sunday Kitchen', 'Gingham and cherry red', 'Home'], ['train', 'Night Train', 'Brass, tickets for tabs', 'Trips'], ['edition', 'Morning Edition', 'Ink on newsprint', 'Daily']]) {
      const b = button(name, () => write('Make me a theme like ' + name), 'look');
      const sample = el('span', 'sample ' + cls, el('span', 'side', '● ● ●', el('i'), space, el('i'), el('i')), el('span', 'page', el('small', '', 'The Lantern'), 'The quiet return', el('i'), el('i')));
      sample.setAttribute('aria-hidden', 'true');
      b.replaceChildren(sample, el('span', 'caption', name, el('span', 'note', line)));
      block.append(b);
    }
    const space = rt.vm?.space.name;
    for (const wish of [space ? `Tidy up my tabs in ${space}` : 'Tidy up my tabs', 'Why do my tabs disappear?', `Make ${nameShown(rt.themeInfo, rt.host.platform.features)} warmer`]) {
      block.append(button(wish, () => write(wish), 'suggest'));
    }
    return block;
  }

  function openLink(url: string) {
    link = url;
    page = 'link';
    draw();
    body.querySelector<HTMLButtonElement>('button:last-child')?.focus();
  }
  function back() {
    page = page === 'sent' ? beforeSent : null;
    draw();
    focus();
  }
  function focus() {
    if (saved.small) mini.querySelector('button')?.focus();
    else if (page) body.querySelector<HTMLElement>('input,button')?.focus();
    else if (!composer.hidden) field.focus({ preventScroll: true });
    else body.focus();
  }
  function contents() {
    paragraph = null;
    lastWords = '';
    if (!talk.turns.size) return talk.busy ? [el('div', 'line note', pulse(), talk.status.text)] : [start()];
    changes = undefined;
    const blocks: HTMLElement[] = [], turns = talk.shown;
    if (turns.length < talk.turns.size) blocks.push(button('Show earlier messages', () => {
      const at = body.scrollHeight - body.scrollTop;
      talk.showEarlier();
      draw();
      body.scrollTop = body.scrollHeight - at;
      body.focus({ preventScroll: true });
    }, 'link'));
    let previous = '', credited = '';
    for (const t of turns) {
      const person = t.who === 'person';
      const block = el('div', 'turn' + (person ? ' person' : ''));
      if (person) block.append(el('h3', '', t.text));
      else {
        if (t.name && previous && previous !== t.name) block.append(el('div', 'note change', 'From here on, ' + t.name));
        if (t.name) previous = t.name;
        const text = el('div', 'answer');
        if (t.end || !talk.busy) renderText(text, t.text, openLink);
        else { paragraph = text; lastWords = t.text; appendWords(text, t.text); }
        block.append(text);
      }
      if (t.note) block.append(el('div', 'note', t.note));
      for (const card of t.cards.values()) block.append(drawCard(ui, card));
      if (!person && (t.end || !talk.busy)) {
        const credit = answeredBy(t, talk.rows);
        // (Once, until another answers: the one asked next is named under the field.)
        if (credit && credit !== credited) block.append(el('div', 'note credit', credit));
        credited = credit;
      }
      if (t.small) block.append(el('div', 'note', t.small, ' ', button('Choose an AI', addAI, 'link')));
      blocks.push(block);
    }
    if (talk.busy && !talk.waiting && (talk.doing || !lastWords)) blocks.push(el('div', 'line note', pulse(), talk.status.text));
    if (talk.queued) blocks.push(el('div', 'pair note', `Next · ${talk.queued}`, button('Remove waiting question', () => { const text = talk.queued; talk.queued = ''; if (!field.value) write(text); draw(); }, 'tool', mark('close'))));
    return blocks;
  }
  function addAI() {
    list = undefined;
    page = 'add';
    draw();
    focus();
    void ui.ask('ai.list');
  }
  function drawBar() {
    const { kind, text, undo } = face !== 'talk' && !talk.busy && !talk.waiting ? { kind: 'done', text: names[face], undo: '' } : talk.status;
    const open = () => {
      if (kind === 'question' || kind === 'error') { page = null; at.change('talk'); }
      if (saved.small) restore();
    };
    const sign = kind === 'busy' ? pulse() : el('span', 'mark', kind === 'question' ? '?' : kind === 'error' ? '!' : mark(talk.last ? 'done' : 'out'));
    sign.setAttribute('aria-hidden', 'true');
    const label = button('Open Ask', open, 'open');
    label.setAttribute('aria-label', 'Open Ask');
    label.replaceChildren(sign, el('span', 'cut', text));
    label.title = text;
    const actions = [label];
    if (kind === 'busy') actions.push(button('Stop', stop));
    else if (kind === 'question' || kind === 'error') actions.push(button(kind === 'question' ? 'Answer' : 'Open', open, 'btn main'));
    else {
      if (undo) actions.push(button('Undo', () => { void ui.ask('ask.press', { card: undo, button: 'main' }); }));
      actions.push(button('Close Ask', dismiss, 'tool', mark('close')));
    }
    mini.dataset.kind = kind;
    redraw(mini, ...actions);
    at.size(true, saved.unread || kind === 'error' || kind === 'question');
  }

  function draw() {
    if (gone) return;
    box.classList.toggle('minimized', saved.small);
    mini.hidden = !saved.small;
    head.hidden = body.hidden = saved.small;
    composer.hidden = saved.small || !!page || !enabled;
    warning.hidden = saved.small;
    if (saved.small) return drawBar();
    const title = button('Earlier talks', () => { searchText = ''; page = 'history'; draw(); focus(); void ui.ask('ask.open'); }, 'title');
    title.setAttribute('aria-label', 'Earlier talks');
    title.replaceChildren(el('span', 'cut', talk.title), el('span', 'beta', 'Beta'), mark('down'));
    const top: HTMLElement[] = [];
    if (page || face !== 'talk') {
      if (page || enabled) top.push(button('Back', () => page ? back() : at.change('talk'), 'tool', mark('back')));
      top.push(el('span', 'title cut', page ? { history: 'Earlier talks', add: 'Who answers', models: 'Who answers', sent: 'What’s Sent', link: 'Open a page' }[page] : nameShown(rt.themeInfo, rt.host.platform.features)));
    } else {
      top.push(title);
      if (talk.last && !talk.busy) top.push(button('New talk', () => { void ui.ask('ask.new'); write(''); }, 'tool write', mark('write')));
    }
    top.push(button('Minimize Ask', minimize, 'tool', mark('less')), button('Close', close, 'tool close', mark('close')));
    redraw(head, ...top);
    field.setAttribute('aria-label', names[face]);
    pick.replaceChildren(el('span', 'cut', pickerName(talk.chosen)), mark('down'));
    pick.hidden = !talk.chosen && !talk.last;
    const bottom = body.scrollHeight - body.clientHeight - body.scrollTop < 36;
    if (page === 'history') redraw(body, history());
    else if (page === 'add') {
      if (!list) list = aiList(ui, back);
      else list.draw();
      if (list.box.parentNode !== body) redraw(body, list.box);
    } else if (page === 'models') redraw(body, modelMenu(ui, back, addAI));
    else if (page === 'sent') {
      const text = sentText;
      if (text === null) redraw(body, el('p', 'note', 'Getting the text…'));
      else redraw(body, el('pre', 'sent', text), el('div', 'actions', button('Copy', () => ui.copy(text)), button('Done', back, 'btn main')));
    }
    else if (page === 'link') {
      const go = button('Open', () => { void host.send('newTab', { url: link, windowId: host.windowId }); back(); }, 'btn main');
      redraw(body, el('section', 'card', el('h3', '', 'Open this page?'), el('p', '', link), el('div', 'actions', go, button('Cancel', back))));
    }
    else if (face !== 'talk') {
      editor ??= themeEditor(rt, { theme: rt.themeInfo.worn, mode: face, change: at.change, row: selectedRow });
      if (editor.box.parentNode !== body) redraw(body, editor.box);
    }
    else redraw(body, ...contents());
    if (talk.warning && !warning.childElementCount) warn(talk.warning);
    fit();
    // (Nothing said yet: from its first line, however short the window.)
    if (bottom && !page && face === 'talk') body.scrollTop = talk.turns.size ? body.scrollHeight : 0;
  }

  // Keep a stream to twenty small paints a second. On the final push the checked answer replaces it, links included.
  function stream() {
    if (paint !== undefined || page || saved.small || face !== 'talk') return;
    paint = window.setTimeout(() => {
      paint = undefined;
      if (gone || page || saved.small || face !== 'talk') return;
      atTime = performance.now();
      const text = talk.last?.text ?? '';
      if (!paragraph || !text.startsWith(lastWords)) return draw();
      const bottom = body.scrollHeight - body.clientHeight - body.scrollTop < 36;
      appendWords(paragraph, text.slice(lastWords.length));
      lastWords = text;
      if (!talk.doing) body.querySelector('.line')?.remove();
      if (bottom) body.scrollTop = body.scrollHeight;
    }, Math.max(0, 50 - (performance.now() - atTime)));
  }
  function listen() {
    if (!enabled || subscription || face !== 'talk' && !talk.busy) return;
    subscription = host.onAsk?.((message) => {
      if (gone) return;
      if (message.type === 'ask.sent') {
        if (page === 'sent') { sentText = message.text; draw(); focus(); }
        return;
      }
      if (message.type === 'ask.refused') {
        talk.busy = false;
        if (sendingText) write([sendingText, field.value].filter(Boolean).join('\n'));
        sendingText = '';
        talk.warning = message.text;
        draw();
        return;
      }
      if (message.type === 'ai') {
        talk.rows = rowsOf(message.rows);
        if (page === 'add' || page === 'models' || talk.waiting?.kind === 'connect' || !talk.busy && body.querySelector('.credit')) draw();
        else { pick.replaceChildren(el('span', 'cut', pickerName(talk.chosen)), mark('down')); pick.hidden = !talk.chosen && !talk.last; }
        return;
      }
      const was = talk.busy, waiting = !!talk.waiting, chat = talk.chat;
      const what = talk.take(message);
      if (what === 'old') return;
      if (what === 'missed') { void ui.ask('ask.open'); return; }
      sendingText = '';
      if (what === 'words') return stream();
      if (paint !== undefined) { clearTimeout(paint); paint = undefined; }
      if (chat !== talk.chat) field.value = talk.draft;
      // A saved question starts in the working bar. A connection or permission card stays full size.
      if (face === 'talk' && talk.busy && !talk.waiting && !saved.small && message.add.some((a: any) => a?.turn?.addOn === true)) {
        minimize();
        return;
      }
      if (saved.small && (was || waiting) && !talk.busy && !talk.waiting) saved.unread = true;
      if (was && !talk.busy || talk.waiting) live.textContent = talk.status.text;
      else if (!was && talk.busy) live.textContent = 'Ask is working';
      if (saved.small || !page || page === 'history') draw();
      if (!talk.busy && !talk.waiting && talk.queued && talk.status.kind === 'done') {
        const text = talk.queued, about = talk.about;
        talk.queued = '';
        sendingText = text;
        talk.busy = true;
        live.textContent = 'Ask is working';
        draw();
        void ui.ask('ask.send', { text, about }).then((a) => {
          if (!a.ok) { talk.busy = false; sendingText = ''; write([text, field.value].filter(Boolean).join('\n')); draw(); }
        });
      }
    });
    void ui.ask('ask.open');
  }
  function animate(from = 'translateY(8px) scale(.96)') {
    if (motion()) box.animate([{ transform: from, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 195, easing: 'ease-out' });
  }
  function minimize() {
    saved.small = true;
    const active = (box.getRootNode() as ShadowRoot).activeElement;
    if (active instanceof HTMLElement) active.blur();
    draw();
    focus();
    animate('translateY(-5px) scale(1.13,1.35)');
  }
  function restore() {
    saved.small = saved.unread = false;
    at.size(false, false);
    draw();
    animate('translateY(6px) scale(.82,.74)');
    focus();
  }
  function dismiss() {
    saved.small = saved.unread = false;
    at.size(false, false);
    at.close();
  }
  function close() { if (talk.busy || talk.waiting) { if (!saved.small) minimize(); } else dismiss(); }
  function keys(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (page && !saved.small && !talk.busy) back();
      else close();
    } else if (e.metaKey && e.ctrlKey && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      if (saved.small) restore(); else close();
    } else if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement && e.target.value)) {
      e.preventDefault();
      void host.send('undo', { windowId: host.windowId });
    }
  }
  box.addEventListener('keydown', keys);
  draw();
  listen();
  animate();
  return {
    get small() { return saved.small; },
    show(next, text) {
      if (next === 'talk') { editor?.destroy(); editor = undefined; selectedRow = undefined; }
      else if (face !== next) editor?.show(next);
      face = next;
      listen();
      page = null;
      if (saved.small) restore(); else { draw(); focus(); }
      if (text) write(text);
    },
    close, field: () => saved.small ? null : composer.hidden ? body : field,
    update(on) {
      editor?.update();
      if (on === enabled) return;
      enabled = on;
      if (on) listen();
      else { subscription?.(); subscription = undefined; talk.busy = false; }
      draw();
    },
    destroy(keepDrawing = false) {
      gone = true;
      editor?.destroy();
      clearTimeout(paint);
      subscription?.();
      box.removeEventListener('keydown', keys);
      if (!keepDrawing) box.replaceChildren();
    },
  };
}
