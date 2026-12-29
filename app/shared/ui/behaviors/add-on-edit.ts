// A short list of actions to do in order. Leave more elaborate saved steps intact unless replaced or removed.
import type { AddOn } from '../add-ons.ts';
import { marks } from '../add-ons.ts';
import type { Rt } from '../runtime.ts';

type Step = { do: string, what?: any, where?: string, [key: string]: unknown };
type Choice = { label: string, step: Step, url?: boolean };
const words = (key: string) => key[0].toUpperCase() + key.slice(1).replaceAll('_', ' ');

export function editAddOn(rt: Rt, box: HTMLFormElement, row: AddOn | null, rename: boolean, details: any, page: string[],
  close: () => void, save: (patch: Record<string, unknown>, words: string) => Promise<boolean>) {
  const { doc, win } = rt;
  function button(label: string, run: () => void, title = label) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('aria-label', title);
    b.onclick = run;
    return b;
  }
  function select(title: string, entries: string[][], value: string) {
    const menu = doc.createElement('select');
    menu.setAttribute('aria-label', title);
    for (const [id, label] of entries) menu.add(new win.Option(label, id));
    menu.value = value;
    return menu;
  }

  const heading = doc.createElement('strong'), name = doc.createElement('input');
  heading.textContent = rename ? 'Rename Add-on' : row ? 'Change Add-on' : 'New Add-on';
  name.value = row?.name ?? '';
  name.maxLength = 40;
  name.placeholder = 'Name';
  name.required = true;
  name.setAttribute('aria-label', 'Add-on name');
  box.append(heading, name);
  const icon = select('Icon', Object.keys(marks).map(key => [key, 'Icon · ' + words(key)]), row?.icon ?? 'bolt');
  const place = select('Show in', [['sidebar', 'Show in sidebar'], ['command', 'Commands only']], row?.place ?? 'sidebar');
  const chord = rt.host.platform.os === 'win' ? 'Ctrl+Alt+Shift+' : '⌃⌥⇧';
  const key = select('Shortcut', [['', 'No shortcut'], ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', k => [k, chord + k])], row?.key ?? '');
  const actions = doc.createElement('section'), request = doc.createElement('textarea');
  const steps: Step[] = details?.steps ?? [{ do: 'open', what: [''] }];
  const choices: Choice[] = [
    { label: 'Open page', step: { do: 'open', what: [''] }, url: true },
    { label: 'Open beside', step: { do: 'open', what: [''], where: 'beside' }, url: true },
  ];
  for (const s of rt.state?.spaces ?? []) choices.push({ label: 'Go to ' + s.name, step: { do: 'open', what: [{ target: 'Space', id: s.id }] } });
  for (const what of page) choices.push({ label: words(what), step: { do: 'page', what } });

  function draw(focus?: number) {
    actions.replaceChildren();
    steps.forEach((step, i) => {
      const group = doc.createElement('div'), tools = doc.createElement('header');
      const same = choices.findIndex(c => {
        const item = c.step;
        if (step.do !== item.do || step.where !== item.where || Object.keys(step).some(k => !Object.hasOwn(item, k))) return false;
        if (item.do === 'page') return item.what === step.what;
        if (step.what?.length !== 1) return false;
        const v = step.what[0];
        return c.url ? typeof v === 'string' : v?.target === 'Space' && v.id === item.what[0].id;
      });
      const options = choices.map((c, j) => [String(j), c.label]);
      if (same === -1) options.unshift(['-1', words(step.do) + ' · saved action']);
      const menu = select('Action ' + (i + 1), options, String(same));
      menu.onchange = () => { steps[i] = structuredClone(choices[Number(menu.value)].step); draw(i); };
      tools.append(menu);
      if (i) tools.append(button('↑', () => { steps.splice(i - 1, 0, ...steps.splice(i, 1)); draw(i - 1); }, 'Move action ' + (i + 1) + ' up'));
      if (steps.length > 1) tools.append(button('×', () => { steps.splice(i, 1); draw(Math.min(steps.length - 1, i)); }, 'Remove action ' + (i + 1)));
      group.append(tools);
      if (choices[same]?.url) {
        const address = doc.createElement('input');
        address.setAttribute('aria-label', 'Page or search ' + (i + 1));
        address.placeholder = 'Address or search';
        address.required = true;
        address.maxLength = 2048;
        address.value = step.what[0];
        address.oninput = () => { step.what = [address.value.trim()]; };
        group.append(address);
      }
      actions.append(group);
      if (focus === i) menu.focus();
    });
    if (steps.length < 8) actions.append(button('+ Add Action', () => {
      steps.push({ do: 'open', what: [''] });
      draw(steps.length - 1);
    }));
  }

  if (!rename) {
    if (!row || row.kind === 'steps') { box.append(actions); draw(); }
    if (row?.kind === 'ask') {
      request.value = details.request;
      request.maxLength = 2000;
      request.required = true;
      request.rows = 4;
      request.setAttribute('aria-label', 'Saved request');
      box.append(request);
    }
    box.append(icon, key, place);
  }
  const footer = doc.createElement('footer'), submit = button('Save', () => {});
  submit.type = 'submit';
  footer.append(button('Cancel', close), submit);
  box.append(footer);
  box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } };
  box.onsubmit = e => {
    e.preventDefault();
    if (!name.value.trim() || submit.disabled) return;
    submit.disabled = true;
    const patch: Record<string, unknown> = { name: name.value.trim() };
    if (!rename) {
      Object.assign(patch, { icon: icon.value, key: key.value || null, place: place.value });
      if (row?.kind === 'ask') patch.request = request.value.trim();
      else if (!row || row.kind === 'steps') Object.assign(patch, { kind: 'steps', steps });
    }
    const label = row ? (rename ? 'Renamed ' : 'Changed ') + row.name : 'Added ' + patch.name;
    void save(patch, label).then(ok => { if (ok) close(); else submit.disabled = false; });
  };
  name.select();
  name.focus();
}
