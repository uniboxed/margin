// A card is the machine's report of a step, or its question. The answer's words can't name an action.
import { button, disclosure, el, mark, type Ask } from './elements.ts';
import { isId, isPlain } from './messages.ts';
import { list, timed, words, type Data, type Talk } from './talk.ts';

export interface Controls {
  ask: Ask,
  sent(): void,
  copy(text: string): void,
  refresh(): void,
  talk: Talk,
  codeFor?: string,
  theme?(card: Data, box: HTMLElement): void,
}
export function privacy(ui: Controls, row?: Data) {
  const text = row ? `${words(row.name)} gets your question, the names of your spaces, and the titles and sites of the tabs in this one.`
    : 'A web AI gets your question, the names of your spaces, and the titles and sites of the tabs in this one.';
  return el('div', 'note privacy', text + ' Never private windows. Your questions are listed only in Margin. ', button('See What’s Sent', ui.sent, 'link'));
}

function setupAction(ui: Controls, action: Data) {
  const does = action.does;
  if (!isPlain(does) || does.type !== 'ai.setup' || !isId(does.ai) || !isId(does.step)) return null;
  const { ai, step } = does;
  return () => {
    if (step === 'code') { ui.codeFor = ai; ui.refresh(); }
    else ui.codeFor = undefined;
    void ui.ask('ai.setup', { ai, step });
  };
}

/** One setup card in both Settings and the talk. Only a sign-in code can be typed here. The app asks for keys itself. */
export function setup(ui: Controls, row: Data) {
  const c = isPlain(row.card) ? row.card : row;
  const ai = words(row.id);
  const box = el('section', 'card setup', el('h3', '', words(c.title) || words(row.name)));
  const actions = el('div', 'actions');
  const signing = ['signed_out', 'signing_in', 'not_finished'].includes(words(row.state));
  if (signing && isPlain(row.tool)) box.append(el('div', 'note here', mark('done'), `${words(row.tool.name)} is here`));
  const line = timed(c.text || row.line, row.until);
  if (line) box.append(el('p', '', line));
  for (const text of new Set([words(c.note), words(c.before || row.before)])) if (text) box.append(el('p', 'note', text));
  if (row.web && row.state !== 'ready') box.append(privacy(ui, row));
  if (ui.talk.code && row.state === 'signing_in') box.append(el('code', '', ui.talk.code), button('Copy Code', () => ui.copy(ui.talk.code), 'link'));
  if (ui.codeFor === ai && row.state === 'signing_in') {
    const input = el('input', 'field');
    input.autocomplete = 'off';
    input.maxLength = 400;
    input.placeholder = 'Sign-in code';
    input.setAttribute('aria-label', input.placeholder);
    const send = () => {
      const code = input.value.trim();
      if (!code) return;
      ui.codeFor = undefined;
      input.value = '';
      void ui.ask('ai.setup', { ai, step: 'code', code });
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) send(); });
    box.append(input);
    actions.append(button('Continue', send, 'btn main'));
    queueMicrotask(() => input.focus());
  } else {
    for (const [i, action] of [c.main || row.button, c.other].entries()) {
      if (!isPlain(action)) continue;
      const run = setupAction(ui, action);
      if (run && words(action.words)) actions.append(button(words(action.words), run, i ? 'btn' : 'btn main'));
    }
  }
  if (isPlain(c.link)) {
    const run = setupAction(ui, c.link);
    if (run) actions.append(button(words(c.link.words), run, 'link'));
  }
  box.append(actions);
  return box;
}

function choices(ui: Controls, c: Data, press: (i: number) => void) {
  const items = list(c.items), more = list(c.more);
  const group = el('div', 'choices');
  const row = (x: Data, index: number) => {
    const b = button(words(x.text), () => press(index), 'choice');
    const ai = ui.talk.rows.find((r) => r.id === x.id);
    const signed = ai?.state === 'ready' && ai.web && !ai.key;
    b.replaceChildren(el('span', '', words(x.text)), el('span', 'note', signed ? 'Signed in' : words(x.line)), mark('next'));
    return b;
  };
  items.forEach((x, i) => group.append(row(x, i)));
  if (more.length) group.append(disclosure('More…', ...more.map((x, i) => row(x, i + items.length))));
  if (c.kind === 'connect' || items.some((x) => x.id)) {
    for (const r of ui.talk.rows) {
      if (r.before && [...items, ...more].some((x) => x.id === r.id)) group.append(el('p', 'note', words(r.before)));
    }
    group.append(privacy(ui));
  }
  return group;
}

export function drawCard(ui: Controls, c: Data) {
  const id = words(c.id), done = c.kind === 'done';
  const title = timed(c.title, c.until);
  if (c.state !== 'open') {
    const said = words(c.said);
    return el('div', 'folded note', said && [title, said].filter(Boolean).join(' · '));
  }
  if (c.kind === 'connect' && isId(c.ai)) {
    const row = ui.talk.rows.find((r) => r.id === c.ai);
    return row ? setup(ui, row) : el('section', 'card', 'Checking which AIs are ready…');
  }
  const box = el('section', 'card' + (done ? ' did' : ''), el('h3', '', done && mark('done'), title));
  const form = list(c.fields);
  const fields: Record<string, string> = ui.talk.edits.get(id) ?? {};
  const press = (button: number | string) => void ui.ask('ask.press', { card: id, button, ...(form.length && { fields }) });
  if (c.text && !form.length) box.append(el('p', '', timed(c.text, c.until)));
  if (c.place || c.note) box.append(el('p', 'note', words(c.place || c.note)));
  if (typeof c.more === 'string') box.append(disclosure('Details', el('p', 'note', c.more)));
  if (c.kind === 'choice' || c.kind === 'connect') box.append(choices(ui, c, press));
  if (done) for (const item of list(c.items)) {
    const things = Array.isArray(item.things) ? item.things.filter((v) => typeof v === 'string') : [];
    const line = item.text === title ? '' : words(item.text);
    if (things.length) box.append(disclosure(line || `${things.length} ${things.length === 1 ? 'item' : 'items'}`, ...things.map((s) => el('div', 'note', s))));
    else if (line) box.append(el('div', 'note', line));
  }
  for (const f of form) {
    if (!isId(f.id)) continue;
    const key = f.id, input = el('textarea', 'field');
    input.rows = key === 'title' ? 2 : 3;
    input.maxLength = 20000;
    input.dataset.keep = id + key;
    input.value = fields[key] ?? words(f.value);
    fields[key] = input.value;
    input.addEventListener('input', () => { fields[key] = input.value; ui.talk.edits.set(id, fields); });
    box.append(el('label', 'note', words(f.words), input));
  }
  const actions = el('div', 'actions');
  for (const key of ['main', 'other', 'link']) {
    const action = c[key];
    if (!isPlain(action) || !words(action.words)) continue;
    const run = isPlain(action.does) ? action.does.type === 'ask.sent' ? ui.sent : setupAction(ui, action) : () => press(key);
    if (!run) continue;
    const github = !!form.length && key === 'main';
    const b = button(github ? 'Continue on GitHub' : words(action.words), run, key === 'link' ? 'link' : key === 'main' && !done ? 'btn main' : 'btn');
    if (github) b.append(mark('out'));
    actions.append(b);
  }
  if (c.kind === 'report') actions.append(button('Copy Text', () => ui.copy(Object.values(fields).join('\n\n')), 'link'));
  if (done && actions.childElementCount === 1) box.prepend(el('div', 'result', box.querySelector('h3'), actions));
  else box.append(actions);
  if (form.length) box.append(el('p', 'note', 'Opens GitHub with this filled in. It’s public. You choose whether to press Submit there.'));
  if (done && isId(c.theme)) ui.theme?.(c, box);
  return box;
}
