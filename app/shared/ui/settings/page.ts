import { browserList, browserState, browserWords } from '../browsers/needs.ts';
import { field, currentShortcuts, keyDefaultsOf, type SettingsField } from '../settings-form.ts';
import { format } from '../../../../extension/shared/shortcuts.ts';
import { OFTEN, PAGES, rowById } from './table.ts';
import { findSettings } from './find.ts';
import { changesPage, type Change } from './changes.ts';
import { updatesOf } from '../updates.ts';

const group = (id: string, label: string) => field({ id: 'head:' + id, label, kind: 'group' });
const action = (id: string, title: string, label: string, find = '', help = '') => field({ id, title, label, kind: 'button', help, find });
const info = (label: string) => field({ id: 'answer', kind: 'info', label });
const browserName = (b: any) => b.short || b.name;

export function frontPage(all: SettingsField[], s: any, spaces: any[], changes: Change[], ai?: any) {
  const fields: SettingsField[] = [], needs: SettingsField[] = [];
  const access = all.find(f => f.id === 'browserFix:margin:access');
  if (access) needs.push(access);
  for (const b of browserList(s.browserSetup)) {
    if (browserState(b) === 'ready' || b.id !== s.browserSetup.chosen && !spaces.some(sp => sp.browser === b.id)) continue;
    const words = browserWords(b, []);
    needs.push(action('browserSteps:' + b.id, b.name + ' · ' + words.state, 'Continue…', '', words.note));
  }
  const updates = all.find(f => f.id === 'updates' && f.isButton), state = updatesOf(s)?.state;
  if (updates && ['ready', 'there', 'place'].includes(state ?? '')) needs.push(updates);
  if (ai?.error) needs.push(action('showAI', 'Your AI isn’t answering', 'Show'));
  if (needs.length) fields.push(group('needs', 'Needs you'), ...needs.slice(0, 3));
  fields.push(group('often', 'Often changed'));
  const own = spaces.filter(sp => sp.ownBrowser);
  for (const row of OFTEN) {
    const f = all.find(x => x.id === row.id);
    if (f) fields.push(row.id === 'webBrowser' && own.length && !f.help ? field({ ...f, help: own.length === 1 ? own[0].name + ' has its own.' : own.length + ' spaces have their own.' }) : f);
  }
  return [...fields, ...all.filter(f => f.id.startsWith('moveSaved:') || f.id === 'movedPins'), ...changesPage(changes, true)];
}

const no: [RegExp, string][] = [
  [/\bsync\b/, 'Margin doesn’t sync between computers.'], [/\b(phone|iphone|android)\b/, 'Margin has no phone app.'],
  [/\b(vpn|rss|reading aloud|read aloud|password store)\b/, 'Margin doesn’t offer that.'],
  [/\b(wi-?fi|bluetooth|print(er|ers)|battery|screen recording)\b/, 'You can change that in System Settings.'],
  [/^print$/, 'Press ⌘P in the page.'], [/export settings/, 'Margin doesn’t export settings.'],
];

export function searchable(all: SettingsField[], settings: any, features: any, current?: string, rules: any[] = [], spaces: any[] = []) {
  const rows = all.filter(f => !f.isGroup && !f.joined && !f.id.startsWith('browser') && !f.isInfo);
  const add = (f: SettingsField, page?: SettingsField['page']) => rows.push({ ...f, page });
  const browsers = browserList(settings.browserSetup);
  const active = browsers.find(b => b.id === (current || settings.browserSetup?.chosen)) || browsers[0];
  for (const b of browsers) {
    const words = browserWords(b, []);
    add(action('browserSteps:' + b.id, b.name, words.button || 'Show', 'extension add-on addon install connect set up setup working broken fix developer missing doesnt open', words.state), 'browsing');
  }
  if (active) {
    const ready = browserState(active) === 'ready';
    add(action('browserSettings:' + active.id, browserName(active) + ' settings', ready ? 'Open…' : 'Show Steps',
    'password saved logins cookies cache site data autofill cards page zoom ad ads blocker shields language translate sign signed in log out account notifications websites block camera permissions microphone',
      ready ? '' : browserWords(active, []).state), 'browsing');
  }
  const access = all.find(f => f.id === 'browserFix:margin:access');
  add({ ...(access ?? action('accessHelp', 'Let Margin place windows', 'System Settings…')), find: 'accessibility permission allow margin cant show pages page doesnt show' }, 'browsing');
  for (const [i,r] of rules.entries()) {
    const space = spaces.find(s => s.id === r.spaceId);
    if (space && typeof r.pattern === 'string') add(action('rule:' + i, r.pattern + ' opens in ' + space.name, 'Link Rules…'), 'browsing');
  }
  const kd = keyDefaultsOf(features?.shortcuts);
  const fixed = (id: string, label: string, value: string) => add({ ...field({ id, kind: 'info', label: label + ' ' + value + '. This one can’t be changed.',
    value, find: id === 'newTab' ? 'new tab page homepage command bar' : '' }), isShortcut: true }, 'keyboard');
  const newTab = currentShortcuts(settings, kd).newTab;
  if (newTab) fixed('newTab', 'New Tab', format(newTab));
  kd?.reserved.forEach((r,i) => fixed('fixed:' + i, r.name, format(r.combo)));
  add(action('textSize', 'Text size and font', 'Themes…', 'bigger larger smaller letters big text size rounded corners'), 'appearance');
  add(action('editSpace', 'Edit Space', 'Edit…', 'rename icon emoji name workspace own browser'), 'appearance');
  add(action('downloads', 'Downloads', 'Show', 'download folder'));
  add(action('boosts', 'Boosts', 'Show', 'site settings'));
  add(action('easels', 'Easels', 'Show'));
  add(action('about', 'About Margin', 'Show', features?.updates ? 'version made by copyright' : 'version check updates newest'));
  add(action('archive', 'Archive', 'Open', 'restore closed pinned tabs'));
  add(action('changes', 'Changes', 'Show', 'reset everything factory undo redo restore default settings what changed'));
  add(field({ id: 'width', kind: 'info', label: 'Drag the sidebar’s inside edge to change its width.', find: 'sidebar width wider narrower' }), 'appearance');
  return rows;
}

export function results(rows: SettingsField[], query: string, more: boolean, ask: boolean) {
  const answer = no.find(([pattern]) => pattern.test(query.trim().toLowerCase()))?.[1];
  const { hits, near } = answer ? { hits: [], near: false } : findSettings(rows, query);
  const count = hits.length, visible = more ? hits : hits.slice(0, 3);
  const fields: SettingsField[] = [];
  if (answer) fields.push(info(answer));
  for (const page of new Set(visible.map(f => f.page))) {
    fields.push(group(page ?? 'more', PAGES.find(p => p.id === page)?.label || 'In Margin'), ...visible.filter(f => f.page === page));
  }
  if (count > visible.length) fields.push(action('showMore', '', 'Show More'));
  if (!count && ask) fields.push(action('askSettings', 'Ask Margin about “' + query.trim() + '”', 'Ask'));
  const help = near ? 'Close to that' : count ? count + (count === 1 ? ' setting found.' : ' settings found.') : answer ? '' : 'Nothing fits. Try fewer words, or a page at the side.';
  return { fields, help };
}
