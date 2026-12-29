// All choices and limits come from the same table as the steps made by asking. A color is applied on change,
// never on input. Even with the system's continuous color picker a drag mustn't rewrite the window each frame.
import { button, el } from '../ask/elements.ts';
import { fieldsFor, type ThemeField } from '../theme-fields.ts';
import type { ThemeChanges, ThemePart } from './messages.ts';

const COLORS = [
  ['Red', '#ce3c39'], ['Orange', '#e87526'], ['Gold', '#eab73a'], ['Green', '#3d955c'],
  ['Blue', '#247bc7'], ['Violet', '#8b60ce'], ['Pink', '#dc6998'], ['Gray', '#797e85'],
];
const STEPS: Record<string, string[]> = { warmth: ['Cooler', 'Warmer'], strength: ['Softer', 'Stronger'], depth: ['Lighter', 'Darker'] };
const GROUPS = { colors: 'Colors', letters: 'Letters', tabs: 'Tabs', window: 'Window', only: 'This theme' };

function row(f: ThemeField, data: ThemeChanges, change: (part: ThemePart) => void) {
  const what = f.id, title = what === 'light' ? 'Appearance' : what === 'font' ? 'Font' : f.name;
  const value = data.fields[what] ?? f.own;
  const options = [...(f.values ?? [])];
  const put = (to: string | number) => { if (to !== value) change({ what, to }); };
  const group = el('div', 'property', el('span', 'property-name', title));
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', title);
  function option(label: string, to: string | number, cls: string) {
    const b = button(label, () => put(to), cls);
    b.dataset.keep = what + ':' + to;
    b.setAttribute('aria-pressed', String(to === value));
    return b;
  }
  if (f.kind === 'color') {
    group.classList.add('wide');
    const colors = el('div', 'swatches');
    for (const [label, hex] of COLORS) {
      const b = option(label, hex, 'swatch');
      b.title = label;
      b.setAttribute('aria-label', label);
      b.replaceChildren();
      b.style.backgroundColor = hex;
      colors.append(b);
    }
    const field = el('input');
    field.type = 'color';
    field.setAttribute('aria-label', 'Another color for ' + title);
    field.dataset.keep = what + ':well';
    const custom = /^#[0-9a-f]{6}$/i.test(String(value));
    if (custom) field.value = String(value);
    field.addEventListener('change', () => put(field.value));
    colors.append(el('label', 'well', '+', field));
    const other = el('div', 'alternatives');
    for (const o of options) other.append(option(o.name, o.value, 'option'));
    if (custom) other.append(el('span', 'note', String(value)));
    group.append(colors, other);
  } else if (f.kind === 'steps' || f.kind === 'px') {
    const [down, up] = STEPS[what] ?? ['−', '+'];
    const step = (by: number, text: string) => {
      const b = button((by === 1 ? f.up : f.down) || (by === 1 ? 'Increase ' : 'Decrease ') + title, () => change({ what, by }), 'option', text);
      b.disabled = by > 0 ? Number(value) >= f.max! : Number(value) <= f.min!;
      b.dataset.keep = what + ':' + by;
      return b;
    };
    const reset = button('Reset ' + title, () => put(f.own), 'reset', String(value) + (f.kind === 'px' ? ' px' : ''));
    reset.disabled = value === f.own;
    group.append(el('div', 'step', step(-1, down), reset, step(1, up)));
  } else if (options.length && options.length <= 4 && options.map((o) => o.name).join('').length <= 30) {
    if (what === 'light') options.sort((a, b) => Number(b.value === 'auto') - Number(a.value === 'auto'));
    group.classList.add('wide');
    group.append(el('div', 'step', ...options.map((o) => option(o.name, o.value, 'option'))));
  } else {
    const select = el('select', 'selector');
    select.setAttribute('aria-label', title);
    select.dataset.keep = what + ':select';
    for (const o of options) {
      const item = el('option', '', o.name);
      item.value = o.value;
      item.selected = value === o.value;
      select.append(item);
    }
    select.addEventListener('change', () => put(select.value));
    group.append(select);
  }
  return group;
}

export function controls(data: ThemeChanges, change: (part: ThemePart) => void) {
  const fields = fieldsFor(data.base).filter((f) => Object.hasOwn(data.fields, f.id));
  function groups(first: boolean) {
    const out: HTMLElement[] = [];
    for (const [key, name] of Object.entries(GROUPS)) {
      const members = fields.filter((f) => f.group === key && !!f.first === first);
      if (members.length) out.push(el('section', 'group', el('h3', '', name), ...members.map((f) => row(f, data, change))));
    }
    return out;
  }
  return { first: groups(true), more: groups(false) };
}
