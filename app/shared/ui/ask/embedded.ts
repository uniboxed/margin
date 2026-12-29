// The two places outside the panel that borrow its controls. In their own root so neither page's row or button
// rules change them, and inside the same pointer bridge as Margin's other surfaces.
import { panelTheme, panelTokens } from '../easel-style.ts';
import { followAppearance, panelRoot } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { aiList } from './ais.ts';
import type { Controls } from './cards.ts';
import { button, el, redraw } from './elements.ts';
import { Talk, rowsOf } from './talk.ts';
import { STYLE } from './style.ts';

export function within(rt: Rt, mount: HTMLElement) {
  const root = panelRoot(mount, rt, 'ask', ':host{display:block;margin:12px 0}.panel{color:var(--m-ink);font:13px/1.4 system-ui,sans-serif}' + panelTokens('.panel'));
  const box = el('div', 'panel embedded');
  panelTheme(box, rt.themeInfo, rt.state?.settings);
  followAppearance(box, rt);
  root.append(el('style', '', STYLE), box);
  return box;
}

export function settingsAI(rt: Rt, mount: HTMLElement) {
  const box = within(rt, mount), talk = new Talk(), note = el('div', 'note');
  note.setAttribute('role', 'status');
  let preview = false;
  const ui: Controls = {
    talk,
    async ask(name, arg) {
      const a = await rt.host.ask!(name, arg);
      if (!a.ok) note.textContent = 'Couldn’t do that. Try again.';
      return a;
    },
    sent() { preview = true; note.textContent = 'Getting the text…'; void ui.ask('ask.sent'); },
    copy(text) { if (rt.host.perform?.('copyUrl', { url: text })) note.textContent = 'Copied'; },
    refresh() { list.draw(); },
  };
  const title = el('h3', '', 'Who answers'), list = aiList(ui);
  const back = () => {
    preview = false;
    note.textContent = '';
    redraw(box, title, list.box, note);
    list.box.querySelector<HTMLElement>('.privacy .link')?.focus();
  };
  box.append(title, list.box, note);
  const off = rt.host.onAsk?.((m) => {
    if (m.type === 'ai') { talk.rows = rowsOf(m.rows); list.draw(); }
    if (m.type === 'ask.sent' && preview) {
      note.textContent = '';
      const done = button('Done', back, 'btn main');
      redraw(box, el('h3', '', 'What’s Sent'), el('pre', 'sent', m.text), el('div', 'actions', button('Copy', () => ui.copy(m.text)), done), note);
      done.focus({ preventScroll: true });
    }
  });
  box.addEventListener('keydown', (e) => {
    if (preview && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); }
  });
  void ui.ask('ai.list');
  return () => off?.();
}
