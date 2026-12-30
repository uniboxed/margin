// The same list, whether somebody got here by asking or from Settings. The machine knows which windows of a plan
// its maker supplied. An empty list is never a measurement of zero.
import { button, disclosure, el, mark, redraw } from './elements.ts';
import { privacy, setup, type Controls } from './cards.ts';
import { modelOf, modelOptions } from './models.ts';
import { isPlain } from './messages.ts';
import { list, timed, when, words, type Data } from './talk.ts';

export const ready = (r: Data) => r.state === 'ready' || r.state === 'unsure';

function plan(ui: Controls, r: Data) {
  const usage = isPlain(r.usage) ? r.usage : {};
  const bars = list(usage.windows);
  const body = el('div', 'plan');
  for (const bar of bars) {
    if (!Number.isFinite(bar.used)) continue;
    const meter = el('progress');
    meter.max = 100;
    meter.value = Number(bar.used);
    meter.setAttribute('aria-label', words(bar.words));
    const resets = bar.resets ? ` · starts again ${when(bar.resets)}` : '';
    body.append(el('div', 'pair', words(bar.words), el('span', 'note', `${meter.value}% used${resets}`)), meter);
  }
  const name = words(r.name);
  if (bars.length) {
    body.append(el('p', 'note', 'Everything you do with this plan counts, including use outside Margin.'));
    if (!r.chosen && usage.read_at) body.append(el('p', 'note', `Last checked ${when(usage.read_at)}`));
  } else if (r.web && !r.key) {
    body.append(el('p', 'note', `${name} isn’t saying how much is used.`));
    if (r.page) body.append(button('See Plans', () => ui.ask('ai.setup', { ai: r.id, step: 'plans' }), 'link'));
  }
  if (r.chosen || r.agreed || r.key) {
    const stop = button('Stop Using', () => {
      const note = isPlain(r.tool) ? `You stay signed in to ${words(r.tool.name)} itself.` : `Margin will forget your choice of ${name}.`;
      stop.replaceWith(el('p', 'note', note), el('div', 'actions', button(`Stop Using ${name}`, () => ui.ask('ai.stop', { ai: r.id })), button('Cancel', ui.refresh, 'link')));
    });
    body.append(stop);
  }
  return body;
}

export function aiList(ui: Controls, pick?: () => void) {
  let expanded = '', choosing = '', more = false, keys = false;
  const box = el('div', 'ais');
  if (!pick) { box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'Who answers'); }
  box.addEventListener('keydown', (e) => {
    if (!(e.target instanceof HTMLButtonElement) || e.target.getAttribute('role') !== 'radio') return;
    const by = ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : 0;
    if (!by) return;
    e.preventDefault();
    const rows = Array.from(box.querySelectorAll<HTMLButtonElement>('[role=radio]'));
    const to = rows[(rows.indexOf(e.target) + by + rows.length) % rows.length];
    to.focus();
    to.click();
  });
  const read = new Set<string>();
  const use = (r: Data) => {
    void ui.ask('ai.use', { ai: r.id }).then((a) => { if (a.ok) pick?.(); });
  };
  function item(r: Data, count: number) {
    const id = words(r.id), name = words(r.name), on = id === expanded;
    const wrap = el('div', 'ai');
    const action = isPlain(r.button) ? r.button : {};
    const line = timed(r.line, r.until);
    const b = button(name, () => {
      if (pick && ready(r)) return use(r);
      expanded = on ? '' : id;
      draw();
    }, 'choice');
    b.dataset.keep = 'row-' + id;
    b.setAttribute('aria-expanded', String(on));
    const labelText = el('span', '', name);
    if (ready(r)) labelText.append(el('span', 'note picked', modelOf(r).label));
    b.replaceChildren(labelText);
    if (line && !(on && ready(r))) b.append(el('span', 'note', line));
    const label = !ready(r) && action.words ? words(action.words) : '';
    b.append(label ? el('span', 'btn', label) : mark(on ? 'down' : 'next'));
    const row = el('div', 'pair');
    if (ready(r) && (count > 1 || !r.chosen) && !pick) {
      const radio = button(`Use ${name}`, () => use(r), 'radio', '');
      radio.setAttribute('role', 'radio');
      radio.setAttribute('aria-checked', String(!!r.chosen));
      radio.tabIndex = !r.chosen && ui.talk.chosen ? -1 : 0;
      row.append(radio);
    }
    row.append(b);
    wrap.append(row);
    if (on) {
      if (!ready(r) || r.state === 'unsure') wrap.append(setup(ui, r));
      if (ready(r)) {
        const models = disclosure('Choose a Model…', modelOptions(ui, r));
        models.open = choosing === id;
        models.addEventListener('toggle', () => { if (models.isConnected) choosing = models.open ? id : ''; });
        wrap.append(models, plan(ui, r));
      }
    }
    return wrap;
  }
  function draw() {
    const rows = ui.talk.rows.filter((r) => r.state !== 'no_server' && (r.id !== 'local' || ready(r)));
    const first = rows.filter((r) => ready(r) || !r.more && !r.key).sort((a, b) => Number(ready(b)) - Number(ready(a)));
    const others = rows.filter((r) => !first.includes(r));
    const count = rows.filter(ready).length;
    const children = first.map((r) => item(r, count));
    if (!rows.length) children.push(el('div', 'note', 'Checking which AIs are ready…'));
    if (others.length) {
      const b = button(more ? 'Less' : 'More…', () => { more = !more; draw(); }, 'link');
      b.dataset.keep = 'more-ais';
      b.setAttribute('aria-expanded', String(more));
      children.push(el('div', 'other', b));
      if (more) {
        for (const r of others.filter((r) => !r.key)) children.push(item(r, count));
        if (others.some((r) => r.key)) {
          const b = button('Use a key instead…', () => { keys = !keys; draw(); }, 'link');
          b.setAttribute('aria-expanded', String(keys));
          children.push(el('div', 'other', b));
          if (keys) for (const r of others.filter((r) => r.key)) children.push(item(r, count));
        }
      }
    }
    redraw(box, el('div', 'card', ...children), privacy(ui));
    const chosen = ui.talk.chosen, id = words(chosen?.id);
    if (!pick && chosen && ready(chosen) && !read.has(id)) {
      read.add(id);
      void ui.ask('ai.usage', { ai: id });
    }
  }
  draw();
  return { box, draw };
}

export function modelMenu(ui: Controls, done: () => void, add: () => void) {
  const menu = el('div', 'choices'), chosen = ui.talk.chosen;
  if (chosen) menu.append(el('h3', '', words(chosen.name)), modelOptions(ui, chosen));
  const others = ui.talk.rows.filter((r) => !r.chosen && ready(r));
  if (others.length) menu.append(el('h3', '', chosen ? 'Other AIs' : 'Who answers'));
  for (const row of others) {
    const b = button(words(row.name), () => void ui.ask('ai.use', { ai: row.id }), 'choice');
    b.append(el('span', 'note', modelOf(row).label));
    menu.append(b);
  }
  menu.append(button('Add Another AI…', add, 'choice'), el('div', 'actions', button('Done', done)));
  return menu;
}
