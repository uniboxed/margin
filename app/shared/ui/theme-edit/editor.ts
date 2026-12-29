// The panel and the store use this same editor. The app names every change, including the parts hidden by a later
// change or a space's background. Changing a switch always asks for the list again, never guesses what that uncovered.
import { button, disclosure, el, redraw, toggle } from '../ask/elements.ts';
import { isPlain } from '../ask/messages.ts';
import { when } from '../ask/talk.ts';
import type { Rt } from '../runtime.ts';
import type { ThemeChange, ThemeChangePart, ThemeChanges } from './messages.ts';
import { controls } from './controls.ts';
import { EDIT } from './style.ts';

type Mode = 'edit' | 'changes';
type At = { theme: string, mode: Mode, change?(mode: Mode): void, row?: string, tryIt?(): void };

export function themeEditor(rt: Rt, at: At) {
  const { theme } = at;
  const box = el('div', 'editor'), message = el('div', 'note message');
  message.setAttribute('role', 'status');
  const tabs = el('div', 'tabs'), body = el('div');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Edit Theme');
  box.append(el('style', '', EDIT), tabs, message, body);
  let mode = at.mode, latest = 0, data: ThemeChanges | null = null;
  let held = false, preview = false, gone = false, busy = false, more = false;
  let saved = rt.state?.settings?.themes?.[theme], front = theme === rt.themeInfo.worn;
  const open = new Set(at.row ? [at.row] : []);
  async function read() {
    const seq = ++latest;
    const a = await rt.host.ask?.('theme.changes', { theme });
    if (seq !== latest || gone) return;
    if (!a?.ok || !isPlain(a.result) || !isPlain(a.result.fields) || !Array.isArray(a.result.changes)) {
      message.replaceChildren('Couldn’t read the changes. ', button('Try Again', read, 'link'));
      return;
    }
    data = a.result as unknown as ThemeChanges;
    draw();
  }
  async function apply(name: string, arg: Record<string, unknown>) {
    if (busy || gone) return;
    release();
    busy = true;
    box.setAttribute('aria-busy', 'true');
    const a = await rt.host.ask?.(name, arg);
    if (gone) return;
    message.textContent = !a?.ok ? 'Couldn’t make that change. Try again.' : '';
    if (a?.ok) await read();
    box.removeAttribute('aria-busy');
    busy = false;
  }

  // A preview is local and temporary. Release must also win if the answer arrives after the pointer went up.
  let comparing = 0;
  function release() {
    if (!held) return;
    held = false;
    comparing++;
    rt.win.removeEventListener('blur', release);
    box.querySelector('.hold')?.setAttribute('aria-pressed', 'false');
    if (preview) rt.theme.setSettings(rt.state?.settings?.themes?.[theme]);
    preview = false;
  }
  function compare() {
    const b = button('Hold to See the Original', () => {}, 'btn hold');
    b.setAttribute('aria-pressed', 'false');
    const hold = async () => {
      if (busy || held || !front) return;
      held = true;
      const seq = ++comparing;
      rt.win.addEventListener('blur', release);
      const a = await rt.host.ask?.('theme.look', { theme, to: 'original' });
      if (!held || gone || comparing !== seq || !b.isConnected) return;
      if (a?.ok && isPlain(a.result) && isPlain(a.result.values)) {
        b.setAttribute('aria-pressed', 'true');
        rt.theme.setSettings(a.result.values);
        preview = true;
      } else { release(); message.textContent = 'Couldn’t show the original.'; }
    };
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      void hold();
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) b.addEventListener(event, release);
    b.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) void hold(); } });
    b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') release(); });
    return b;
  }
  function rename(name: string, row?: string) {
    const input = el('input', 'field');
    input.setAttribute('aria-label', row ? 'Change name' : 'Theme name');
    input.value = name;
    input.maxLength = 60;
    function save() {
      const name = input.value.trim();
      if (name) void apply('theme.name', { ...(row ? { row } : { theme }), name });
    }
    const cancel = () => { message.replaceChildren(); draw(); };
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') save();
      if (e.key === 'Escape') { e.stopPropagation(); cancel(); }
    });
    message.replaceChildren(input, el('div', 'actions', button('Rename', save), button('Cancel', cancel, 'link')));
    input.select();
  }
  function confirm(title: string, label: string, yes: () => void) {
    const cancel = button('Cancel', () => message.replaceChildren());
    message.replaceChildren(el('div', 'confirm', el('h3', '', title), el('div', 'actions', button(label, yes, 'btn main'), cancel)));
    cancel.focus();
  }
  function details(d: ThemeChanges, extra: HTMLElement[]) {
    const actions = el('div', 'actions');
    if (!d.original) actions.append(button('Back to the Original', () => apply('theme.back', { theme, to: 'original' })));
    if (d.name) actions.append(button('Rename Theme…', () => rename(d.name!)));
    if (d.changes.some((r) => !r.fixed)) actions.append(button('Delete Changes…', () =>
      confirm('Delete this theme’s changes for good? This can’t be undone.', 'Delete Changes', () => void apply('theme.delete', { theme, changes: true })), 'link'));
    if (!actions.childElementCount && !extra.length) return null;
    const out = disclosure('More', actions, ...extra);
    out.open = more;
    out.addEventListener('toggle', () => { if (out.isConnected) more = out.open; });
    return out;
  }
  function why(r: ThemeChange | ThemeChangePart) {
    if (r.gone) return 'No longer in this theme';
    if (r.covered) return 'Covered by ' + r.covered.name;
    if ('behind' in r && r.behind) return 'Behind the space’s background';
    return '';
  }
  function entry(r: ThemeChange, newest: boolean) {
    const expanded = open.has(r.id), name = r.name || 'Change';
    const time = new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const short = why(r) || [r.by === 'asked' ? 'Asked' : 'By hand', time].join(' · ');
    const line = button(name, () => {
      if (expanded) open.delete(r.id); else open.add(r.id);
      draw();
    }, 'disclose');
    line.replaceChildren(expanded ? '⌄' : '›', el('span', '', name, el('span', 'note', short)));
    line.dataset.keep = r.id;
    line.setAttribute('aria-expanded', String(expanded));
    const turn = (part?: ThemeChangePart) => {
      const target = part ?? r;
      const b = toggle(target.name || name, target.on, () => void apply('theme.turn', {
        rows: [r.id], ...(part && { parts: [part.what] }), on: !target.on,
      }));
      b.dataset.keep = 'turn-' + r.id + '/' + (part?.what ?? '');
      b.disabled = !!target.gone;
      return b;
    };
    const row = el('div', 'entry', el('div', 'pair', line, !r.fixed && turn()));
    if (r.wish) row.append(el('p', 'note wish', '“' + r.wish + '”'));
    if (!expanded) return row;
    for (const part of r.parts) {
      row.append(el('div', 'pair part', el('span', '', part.name || 'Earlier option', el('span', 'note', why(part))), !r.fixed && turn(part)));
    }
    const actions = el('div', 'actions');
    if (!newest) actions.append(button('Go Back to Here', () => apply('theme.back', { theme, to: r.id })));
    if (!r.fixed) actions.append(button('Rename…', () => rename(name, r.id), 'link'));
    row.append(actions);
    return row;
  }
  function draw() {
    release();
    const buttons = (['edit', 'changes'] as const).map((m) => {
      const b = button(m === 'edit' ? 'Edit' : 'Changes', () => {
        if (mode === m) return;
        if (at.change) at.change(m); else show(m);
      }, 'option');
      if (m === 'changes' && data?.changes.length) {
        b.replaceChildren(el('span', '', 'Changes'), el('span', 'count', String(data.changes.length)));
      }
      b.setAttribute('aria-pressed', String(mode === m));
      return b;
    });
    redraw(tabs, ...buttons);
    if (!data) return;
    const d = data, rows: HTMLElement[] = [];
    if (d.spaces.length > 1) {
      const space = rt.vm?.space.id, others = d.spaces.filter((s) => s.id !== space);
      const note = el('p', 'note', 'Changes show in ' + d.spaces.map((s) => s.name).join(', ') + '. ');
      if (space && front && others.length < d.spaces.length) {
        note.append(button('Change Only Here', () => apply('theme.make', { copy: theme, space }), 'link'));
      }
      rows.push(note);
    }
    const putBack = d.turns?.[0];
    if (putBack) rows.push(el('div', 'actions', el('span', 'note', putBack.name + ' ' + when(putBack.at)),
      button(putBack.why === 'original' ? 'Put My Changes Back' : 'Put Back', () =>
        apply('theme.turn', { rows: [putBack.id], on: false }))));
    if (!d.original) rows.push(el('div', 'actions', front ? compare() : at.tryIt && button('Try It Here', at.tryIt)));
    if (mode === 'edit') {
      const parts = controls(d, (part) => void apply('theme.change', { theme, parts: [part] }));
      rows.push(...parts.first);
      const more = details(d, parts.more);
      if (more) rows.push(more);
    } else {
      const more = details(d, []);
      if (more) rows.push(more);
      if (!d.changes.length) rows.push(el('p', 'note', 'No changes yet. Changes you make or ask for will appear here.'));
      else {
        const today = new Date(), yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);
        let day = '';
        for (const r of d.changes) {
          const date = new Date(r.at), key = date.toDateString();
          if (key !== day) {
            const name = key === today.toDateString() ? 'Today' : key === yesterday.toDateString() ? 'Yesterday'
              : date.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
            rows.push(el('h3', 'day', name));
            day = key;
          }
          rows.push(entry(r, r === d.changes[0]));
        }
      }
    }
    redraw(body, ...rows);
  }
  function show(next: Mode) {
    mode = next;
    message.replaceChildren();
    more = false;
    draw();
  }
  draw();
  void read();
  return {
    box, show,
    update() {
      const now = rt.state?.settings?.themes?.[theme], here = theme === rt.themeInfo.worn;
      if (here === front && saved === now) return;
      saved = now;
      front = here;
      if (!busy) void read();
    },
    destroy() { gone = true; release(); },
  };
}
