// Names come from the connected AI. A missing choice is still a choice. The machine can use Automatic for a
// question and leave it saved, so an answer always gets its own name from its turn, never from today's selection.
import { isPlain } from './messages.ts';
import { words, type Data, type Turn } from './talk.ts';
import { button, el } from './elements.ts';
import type { Controls } from './cards.ts';

interface Option { id: string, name: string, data: Data }

function options(values: unknown): Option[] {
  const seen = new Set<string>();
  const out: Option[] = [];
  if (!Array.isArray(values)) return out;
  for (const value of values) {
    const data: Data = isPlain(value) ? value : { id: value };
    const id = words(data.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: words(data.name) || id, data });
  }
  return out;
}

export function modelOf(row: Data) {
  const models = options(row.models);
  const id = words(row.model);
  const current = models.find((m) => m.id === id);
  const name = current?.name || words(row.modelName) || id || 'Automatic';
  const steps = options(current?.data.thinking).map((s) => ({
    ...s, name: s.name[0].toUpperCase() + s.name.slice(1),
  }));
  const thinking = words(row.thinking);
  const level = steps.find((s) => s.id === thinking)?.name;
  return { models, id, name, steps, thinking, label: [name, level].filter(Boolean).join(' · '), missing: !!id && !current };
}

export function pickerName(row?: Data) {
  return row ? [words(row.name), modelOf(row).label].join(' · ') : 'Choose an AI';
}

export function answeredBy(t: Turn, rows: Data[]) {
  if (!t.model && !t.modelName) return '';
  const row = rows.find((r) => r.id === t.who);
  const name = t.modelName || options(row?.models).find((m) => m.id === t.model)?.name || t.model;
  return [t.name, name !== t.name && name].filter(Boolean).join(' · ');
}

/** The model and its thinking steps, in the panel or under the AI's name in Settings. */
export function modelOptions(ui: Controls, row: Data) {
  const m = modelOf(row), ai = words(row.id);
  const group = el('div', 'models');
  const choose = (model: string, thinking?: string) => void ui.ask('ai.model', { ai, model, ...(thinking !== undefined && { thinking }) });
  const choice = (key: string, name: string, on: boolean, run: () => void) => {
    const b = button(name, run, 'choice');
    b.dataset.keep = ai + ':' + key;
    b.setAttribute('aria-pressed', String(on));
    const mark = el('span', 'check', on ? '✓' : '');
    mark.setAttribute('aria-hidden', 'true');
    b.replaceChildren(el('span', '', name), mark);
    return b;
  };
  group.append(choice('auto', 'Automatic', !m.id, () => choose('')));
  for (const model of m.models) group.append(choice('m-' + model.id, model.name, model.id === m.id, () => choose(model.id)));
  if (m.missing) {
    group.append(el('p', 'note', m.name + ' isn’t listed right now. Your choice is kept. Margin will use Automatic if it’s unavailable.'));
  }
  if (m.steps.length) {
    group.append(el('h3', '', 'Thinking'), choice('default', 'Default', !m.thinking, () => choose(m.id, '')));
    for (const step of m.steps) group.append(choice('t-' + step.id, step.name, step.id === m.thinking, () => choose(m.id, step.id)));
  }
  return group;
}
