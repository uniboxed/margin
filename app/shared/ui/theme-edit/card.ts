// Only a card from the machine can refer to a row. The name of a theme, or the words of an answer, aren't an id.
import { button, el } from '../ask/elements.ts';
import { isId, isPlain } from '../ask/messages.ts';
import { list, words, type Data } from '../ask/talk.ts';
import { anotherOne } from '../ready-looks.ts';
import { fieldsFor } from '../theme-fields.ts';
import { quieter, warmer } from '../theme-words.ts';
import type { Rt } from '../runtime.ts';
import type { Controls } from '../ask/cards.ts';

export function themeCard(rt: Rt, ui: Controls, card: Data, box: HTMLElement, changes: () => ReturnType<Controls['ask']>, open: (mode: 'edit' | 'changes', row?: string) => void) {
  const theme = card.theme, space = rt.vm?.space.id;
  if (!isId(theme) || !rt.host.platform.features?.themeChanges || theme !== rt.themeInfo.worn) return;
  const row = isId(card.row) ? card.row : undefined;
  box.append(el('div', 'actions', button('Edit', () => open('edit')), button('Changes', () => open('changes', row), 'link')));
  if (!row && !card.made) return;
  // The other spaces wearing a theme and a made theme's current fields are read only for this drawing.
  void changes().then((a) => {
    if (!box.isConnected || !a.ok || !isPlain(a.result)) return;
    const d = a.result, spaces = list(d.spaces);
    const others = spaces.filter((s) => s.id !== space);
    if (others.length && space && row && spaces.length > others.length && list(d.changes).some((r) => r.id === row && r.on)) {
      const text = 'Also in ' + others.map((s) => words(s.name)).join(', ') + '. ';
      box.append(el('p', 'note', text, button('Only Here', () => ui.ask('theme.make', { copy: theme, row, space }), 'link')));
    }
    if (!card.made || !isPlain(d.fields)) return;
    const values: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(d.fields)) if (typeof value === 'string' || typeof value === 'number') values[key] = value;
    const fields = new Map(fieldsFor(words(d.base)).map((f) => [f.id, f]));
    const change = (delta: Record<string, string | number | null>) => {
      const parts = Object.entries(delta).flatMap(([what, value]) => {
        const f = fields.get(what);
        return f ? [{ what, to: value ?? f.own }] : [];
      });
      if (parts.length) void ui.ask('theme.change', { theme, parts }).then((a) => { if (a.ok) ui.refresh(); });
    };
    const wish = words(list(d.changes).find((r) => r.fixed)?.wish) || words(d.name);
    const actions = el('div', 'actions');
    if (fields.has('warmth')) actions.append(button('Warmer', () => change(warmer(values))));
    if (fields.has('strength')) actions.append(button('Quieter', () => change(quieter(values))));
    actions.append(button('Another One', () => change(anotherOne(values, wish, []).change)));
    box.append(actions);
  });
}
