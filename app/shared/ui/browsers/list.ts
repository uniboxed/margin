// Rows of the theme's own form. Opening another browser's instructions never chooses it.
import { accessStep, browserList, browserState, browserWords, extrasFor, stepsFor, type BrowserFacts } from './needs.ts';
import { placesFor } from './places.ts';
import { field, type SettingsField } from '../settings-form.ts';
import { LOOK_NEEDS, PRIVATE_LOOK, settingsOf } from '../private-window.ts';

const short = (b: BrowserFacts) => b.short || b.name;
const button = (id: string, title: string, label: string, help = '', joined = true) =>
  field({ id, kind: 'button', title, label, help, joined });
const info = (id: string, label: string, isReady = false) => field({ id, kind: 'info', label, isReady, joined: true });
const fix = (b: BrowserFacts, what: string) => 'browserFix:' + b.id + ':' + what;
const ready = (b: BrowserFacts) => browserState(b) === 'ready';

/** Under the browser private windows open in, while it doesn't let Margin into them: what that costs, and its own switch.
 *  Not known yet: said only where a private window has asked and been put off (`privateLookAsked`), so there's a way back. */
export function privateLook(s: any, b: BrowserFacts | undefined): SettingsField[] {
  if (!b || !ready(b) || !(b.privateAccess === false || b.privateAccess == null && s.privateLookAsked === true)) return [];
  return [button(PRIVATE_LOOK + b.id, LOOK_NEEDS, settingsOf(short(b)))];
}

export function browserRows(s: any, spaces: any[], expanded: string | null, profileHelp = false, moveFrom?: string) {
  const setup = s.browserSetup;
  const all = browserList(setup);
  const chosen = all.find(b => b.id === setup?.chosen) ?? all[0];
  const rows: SettingsField[] = [];
  if (!chosen) return rows;
  if (!setup.older && setup.access && setup.access !== 'on') {
    const a = accessStep(setup.access, setup.accessName);
    rows.push(button('browserFix:margin:access', a.title, a.button, a.how, false));
  }
  const pending = all.find(b => setup.waitsFor === b.id);
  const places = all.filter(b => ready(b) || chosen === b).flatMap(b => placesFor(b, setup.chosenProfile));
  const selected = places.find(p => p.browser === chosen.id && p.profile === setup.chosenProfile) ?? places.find(p => p.browser === chosen.id)!;
  const options = places.map(p => ({ id: p.id, label: p.name, selected: p === selected }));
  for (const b of all) if (b.installed && !ready(b) && b !== chosen) options.push({ id: b.id, label: 'Set Up ' + b.name + '…', selected: false });
  rows.push(field({ id: 'webBrowser', kind: 'choice', label: 'Open web pages in', value: selected.id, options,
    help: pending ? 'Still ' + short(chosen) + '. ' + short(pending) + ' takes over once it’s set up.' : '' }));
  if (pending) rows.push(button('cancelBrowser', '', 'Cancel Setup'));
  const move = setup.move, from = all.find(b => moveFrom === b.id && b.id === move?.from);
  if (from && move.browser === chosen.id) {
    if (move.done) rows.push(info('movedPins', move.done));
    else rows.push(button('moveSaved:' + from.id, move.count + ' favorites and pinned tabs still open in ' + short(from) + '.', 'Move Them Too', 'You may have to sign in again. Open pages stay where they are.'));
  }
  const kept = all.find(b => b.id === s.privateBrowser);
  rows.push(field({ id: 'privateBrowser', kind: 'choice', label: 'Private windows in', value: kept?.id ?? 'same',
    help: kept && !ready(kept) ? short(kept) + ' needs a step first.' : '',
    options: [{ id: 'same', label: 'Same as web pages', selected: !kept }, ...all.filter(b => ready(b) || b === kept)
      .map(b => ({ id: b.id, label: short(b), selected: b === kept }))] }));
  rows.push(...privateLook(s, kept ?? chosen));
  const users = (b: BrowserFacts) => spaces.filter(sp => (sp.browser || chosen.id) === b.id).map(sp => sp.name);
  const rank = (b: BrowserFacts) => b === chosen ? 0 : users(b).length ? 1 : 2;
  const absent = all.filter(b => !b.installed && rank(b) === 2);
  for (const b of all.filter(b => !absent.includes(b)).sort((a,b) => rank(a) - rank(b) || a.name.localeCompare(b.name))) {
    const state = browserState(b), words = browserWords(b, users(b)), open = expanded === b.id;
    const label = open ? 'Hide' : words.button || 'Show';
    const line = button('browserSteps:' + b.id, b.name, label, [words.state, words.note].filter(Boolean).join(' · '), false);
    rows.push({ ...line, disabled: state === 'closing' });
    if (!open) continue;
    if (state === 'closing') continue;
    if (state === 'asking') { rows.push(button(fix(b, 'show'), words.state, words.button)); continue; }
    if (state === 'gone') {
      const fallback = all.find(x => x.tabbed && ready(x));
      if (fallback) rows.push(button('replaceBrowser:' + b.id, 'New pages can open in ' + short(fallback) + '.', 'Use ' + short(fallback) + ' Instead'));
      rows.push(button(fix(b, 'get'), '', 'Get ' + short(b)));
      continue;
    }
    if (ready(b)) {
      const names = b.names?.map(n => n.name).join(', ');
      rows.push(button('profileHelp:' + b.id, names ? 'Profiles in Margin · ' + names : 'Profiles in Margin', 'Add a Profile…'));
      if (profileHelp) rows.push(button(fix(b, 'extensions'), 'Open ' + short(b) + ' with the other profile and add Margin there too.', 'Open Extensions'));
      for (const step of extrasFor(setup, b.id).filter(step => !step.done)) rows.push(button(fix(b, step.action), step.title, step.button, step.how));
      const opening = b.stage === 'opening' || b.stage === 'showing';
      const failed = b.stage === 'notOpened';
      const settings = button('browserSettings:' + b.id, 'Passwords, cookies, extensions and the rest are in ' + short(b) + '.',
        failed ? 'Try Again' : short(b) + '’s Settings…', failed ? short(b) + ' didn’t open.' : opening ? 'Opening ' + short(b) + '…' : '');
      rows.push({ ...settings, disabled: opening });
      const check = button(fix(b, 'check'), 'Something wrong?', 'Check ' + short(b), b.stage === 'answered' ? short(b) + ' answered. All is well.' : b.stage === 'checking' ? 'Checking…' : '');
      rows.push({ ...check, disabled: b.stage === 'checking' || opening });
      if (b !== chosen) rows.push(button('useBrowser:' + b.id, '', 'Open Web Pages in ' + short(b)));
      continue;
    }
    const steps = stepsFor(setup, b.id).filter(step => step.id !== 'access');
    const missing = steps.find(step => !step.done);
    for (const [i, step] of steps.entries()) {
      const title = (step.done ? '' : i + 1 + '. ') + step.title;
      rows.push(step === missing ? button(fix(b, step.action), title, step.button, step.how)
        : info('step:' + b.id + ':' + i, title, step.done));
    }
  }
  if (absent.length) {
    rows.push(button('moreBrowsers', 'Not on this Mac · ' + absent.map(short).join(', '), expanded === 'more' ? 'Hide' : 'Get…', '', false));
    if (expanded === 'more') for (const b of absent) rows.push(button(fix(b, 'get'), b.name, 'Get ' + short(b)));
  }
  return rows;
}
