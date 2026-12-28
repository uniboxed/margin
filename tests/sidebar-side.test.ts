// Which side Margin's sidebar is on (app/shared/ui/sidebar-side.ts): the person's choice (Settings › Appearance), where
// the theme draws it there; a theme's edges turned round with it; the field that chooses it; theme.json's `sides`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edgeOn, ownSide, sidebarSide, themeSides } from '../app/shared/ui/sidebar-side.ts';
import { saveField, settingsFields } from '../app/shared/ui/settings-form.ts';
import { checkManifest } from '../app/shared/ui/theme-schema.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';

const BOTH = { reveal: 'left', sides: ['left', 'right'] };
const LEFT_ONLY = { reveal: 'left' };

test('a theme\'s sides: its own (its reveal edge), and those it names', () => {
  assert.equal(ownSide(null), 'left');
  assert.equal(ownSide({ reveal: 'top' }), 'left', 'a top reveal: drawn for the left');
  assert.equal(ownSide({ reveal: 'right' }), 'right');
  assert.deepEqual(themeSides(LEFT_ONLY), ['left']);
  assert.deepEqual(themeSides(BOTH), ['left', 'right']);
  assert.deepEqual(themeSides({ reveal: 'right', sides: ['left'] }), ['left', 'right'], 'its own always');
  assert.deepEqual(themeSides({ sides: ['up', 7, 'right'] }), ['left', 'right'], 'what isn\'t a side left out');
});

test('the side drawn: the one chosen where the theme draws it, else the theme\'s own', () => {
  assert.equal(sidebarSide(BOTH, 'right'), 'right');
  assert.equal(sidebarSide(BOTH, 'left'), 'left');
  assert.equal(sidebarSide(BOTH, undefined), 'left', 'none chosen: the default');
  assert.equal(sidebarSide(BOTH, 'middle'), 'left');
  assert.equal(sidebarSide(LEFT_ONLY, 'right'), 'left', 'a theme that draws the left only keeps it there');
});

test('a theme\'s edges (m-peek, written for its own side) turned round on the other', () => {
  assert.equal(edgeOn('left', BOTH, 'left'), 'left');
  assert.equal(edgeOn('left', BOTH, 'right'), 'right');
  assert.equal(edgeOn('right', BOTH, 'right'), 'left');
  assert.equal(edgeOn('top', BOTH, 'right'), 'top');
  assert.equal(edgeOn('bottom', BOTH, 'right'), 'bottom');
  assert.equal(edgeOn('right', { reveal: 'right', sides: ['left'] }, 'left'), 'left', 'a theme drawn for the right, on the left');
});

test('the view model\'s side: the runtime\'s, left by default', () => {
  assert.equal(buildViewModel({ state: null, ui: { sidebarSide: 'right' } }).window.side, 'right');
  assert.equal(buildViewModel({ state: null, ui: {} }).window.side, 'left');
});

test('Settings › Appearance: Sidebar position, saved as it\'s picked; off (and why) for a theme that draws one side', () => {
  const theme = { id: 'arcadia', name: 'Arcadia', settings: {}, layout: BOTH };
  const field = (s: Record<string, unknown>, t: any = theme) => settingsFields(s, {}, { theme: t }).find((f) => f.id === 'sidebarSide')!;
  const left = field({});
  assert.equal(left.kind, 'choice');
  assert.equal(left.value, 'left');
  assert.deepEqual(left.options.map((o) => [o.id, o.selected]), [['left', true], ['right', false]]);
  assert.equal(left.disabled, false);
  assert.deepEqual(saveField(left, 'right', {}), { type: 'updateSettings', payload: { patch: { sidebarSide: 'right' } } });
  assert.equal(saveField(left, 'left', {}), null, 'the same: nothing');
  assert.equal(saveField(left, 'middle', {}), null, 'not a side: nothing');
  assert.equal(field({ sidebarSide: 'right' }).value, 'right');
  // A theme that draws the left only: shown on the left, off, the reason given; the choice kept for the others.
  const one = field({ sidebarSide: 'right' }, { id: 'mine', name: 'Mine', settings: {}, layout: LEFT_ONLY });
  assert.equal(one.value, 'left');
  assert.equal(one.disabled, true);
  assert.match(one.help, /“Mine” draws its sidebar on the left only/);
  assert.equal(saveField(one, 'right', {}), null);
});

test('theme.json: layout.sides kept, left or right only', () => {
  const base = { id: 'mine', name: 'Mine', version: '1.0.0', author: 'Someone', licence: 'MIT' };
  const ok = checkManifest(JSON.stringify({ ...base, layout: { reveal: 'left', sides: ['left', 'right'] } }), { files: [] });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.manifest.layout.sides, ['left', 'right']);
  const bad = checkManifest(JSON.stringify({ ...base, layout: { sides: ['up'] } }), { files: [] });
  assert.notDeepEqual(bad.errors, [], 'a side that isn\'t one: refused');
});

test('a theme\'s own side over the one for every theme: chosen, drawn, kept by theme id', async () => {
  const { chosenSide, ownChoice } = await import('../app/shared/ui/sidebar-side.ts');
  assert.equal(chosenSide({}, 'arcadia'), null, 'none chosen');
  assert.equal(chosenSide({ sidebarSide: 'right' }, 'arcadia'), 'right', 'every theme\'s');
  assert.equal(chosenSide({ sidebarSide: 'right', sidebarSides: { arcadia: 'left' } }, 'arcadia'), 'left', 'its own over it');
  assert.equal(chosenSide({ sidebarSide: 'right', sidebarSides: { arcadia: 'left' } }, 'pixel'), 'right', 'another\'s not');
  assert.equal(chosenSide({ sidebarSides: { arcadia: 'middle' } }, 'arcadia'), null, 'not a side: none');
  assert.equal(ownChoice({ sidebarSides: { arcadia: 'right' } }, 'arcadia'), 'right');
  assert.equal(ownChoice({ sidebarSides: null }, 'arcadia'), null);
  // (Its own still only where the theme draws it.)
  assert.equal(sidebarSide(LEFT_ONLY, chosenSide({ sidebarSides: { mine: 'right' } }, 'mine')), 'left');
});

test('Settings: the theme\'s own Sidebar position in its settings (Same as every theme, Left, Right), saved in Margin\'s map', () => {
  const theme = { id: 'arcadia', name: 'Arcadia', settings: {}, layout: BOTH };
  const fields = (s: Record<string, unknown>, t: any = theme) => settingsFields(s, {}, { theme: t });
  const own = (s: Record<string, unknown>) => fields(s).find((f) => f.id === 'sidebarSideOf:arcadia')!;
  const all = fields({});
  assert.ok(all.some((f) => f.id === 'themeSettings' && f.kind === 'group'), 'its settings shown, though it has no others');
  const f = own({ sidebarSide: 'right' });
  assert.equal(f.kind, 'choice');
  assert.equal(f.value, 'all', 'following every theme\'s by default');
  assert.deepEqual(f.options.map((o) => [o.id, o.label]), [['all', 'Same as every theme (Right)'], ['left', 'Left'], ['right', 'Right']]);
  assert.deepEqual(saveField(f, 'left', { sidebarSides: { pixel: 'right' } }), { type: 'updateSettings', payload: { patch: { sidebarSides: { pixel: 'right', arcadia: 'left' } } } });
  const set = own({ sidebarSide: 'right', sidebarSides: { arcadia: 'left', pixel: 'right' } });
  assert.equal(set.value, 'left');
  assert.deepEqual(saveField(set, 'all', { sidebarSides: { arcadia: 'left', pixel: 'right' } }), { type: 'updateSettings', payload: { patch: { sidebarSides: { pixel: 'right' } } } }, 'back to every theme\'s: taken out');
  assert.equal(saveField(set, 'left', {}), null, 'the same: nothing');
  assert.equal(saveField(set, 'up', {}), null);
  // Every theme's field says this one has its own.
  assert.match(String(fields({ sidebarSides: { arcadia: 'right' } }).find((x) => x.id === 'sidebarSide')!.help), /“Arcadia” has its own, set below: on the right/);
  // A theme that draws one side: no field of its own.
  assert.equal(fields({}, { id: 'mine', name: 'Mine', settings: {}, layout: LEFT_ONLY }).some((x) => x.id.startsWith('sidebarSideOf:')), false);
});
