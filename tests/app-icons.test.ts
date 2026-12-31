// Margin's icon (app/shared/ui/app-icons.ts): the list the pictures are made from and Settings offers. Every one has its
// pictures in the repository and in the app, and the ones in use everywhere are of the one that's Margin's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { APP_ICON, APP_ICONS, appIconOf, appIconPicture } from '../app/shared/ui/app-icons.ts';
import { settingsFields } from '../app/shared/ui/settings-form.ts';
import { rowById } from '../app/shared/ui/settings/table.ts';
import { MAC_FEATURES, PAGE_BROWSERS } from './support/app-platform.ts';

const at = (path: string) => new URL(`../${path}`, import.meta.url);

test('each icon: a name and an id of its own, a sky and a tile that are colours; Margin’s own is the first', () => {
  assert.equal(APP_ICONS[0].id, APP_ICON);
  assert.equal(new Set(APP_ICONS.flatMap((i) => [i.id, i.name])).size, APP_ICONS.length * 2);
  for (const i of APP_ICONS) {
    assert.match(i.id, /^[a-z][a-z-]{0,39}$/, 'an id the app takes (AppIcon.swift)');
    assert.match(i.sky, /^#[0-9a-f]{6}( \d+%)?(,#[0-9a-f]{6}( \d+%)?)+$/, i.id);
    assert.match(i.tile, /^#[0-9a-f]{6}$/, i.id);
  }
  assert.equal(appIconOf(undefined).id, APP_ICON);
  assert.equal(appIconOf('one-that-went').id, APP_ICON, 'one this version hasn’t got: Margin’s own');
  assert.equal(appIconOf('north').id, 'north');
});

test('the pictures are there: one for every icon and none besides, and the logo in every size that’s asked for', () => {
  assert.deepEqual(readdirSync(at('brand/margin-logo/choices/')).filter((f) => !f.startsWith('.')).sort(), APP_ICONS.map((i) => `${i.id}.webp`).sort());
  const size = (path: string) => { const png = readFileSync(at(path)); assert.equal(png.toString('latin1', 1, 4), 'PNG', path); return png.readUInt32BE(16); };
  const manifest = JSON.parse(readFileSync(at('extension/manifest.json'), 'utf8'));
  for (const [want, file] of Object.entries(manifest.icons as Record<string, string>)) assert.equal(size(`extension/${file}`), Number(want), file);
  const set = 'brand/margin-logo/macos/AppIcon.appiconset';
  for (const i of JSON.parse(readFileSync(at(`${set}/Contents.json`), 'utf8')).images) assert.equal(size(`${set}/${i.filename}`), parseInt(i.size, 10) * parseInt(i.scale, 10), i.filename);
  assert.ok(existsSync(at('brand/margin-logo/wordmark.svg')), 'the name, which the logo beside it is made with');
  assert.equal(appIconPicture('noon'), 'pictures/app-icon-noon.webp', 'where the app looks for it (AppIcon.swift)');
});

test('Settings › Appearance offers it in Margin’s own window on a Mac, saying which it is; nowhere else', () => {
  const features = { ...Object.fromEntries(MAC_FEATURES.map((k) => [k, true])), appSearch: true };
  const row = (settings: object, more: object = {}, os = 'mac') => settingsFields(settings, { ...features, ...more }, { os, browsers: PAGE_BROWSERS, includeInactive: true }).find((f) => f.id === 'appIcon');
  const it = row({})!;
  assert.deepEqual([it.page, it.kind, it.title, it.label], ['appearance', 'button', 'App icon', 'Change Icon…']);
  assert.match(it.note, /^Dawn, in the Dock while Margin is open\.$/);
  assert.match(row({ appIcon: 'fog' })!.note, /^Fog, /);
  assert.equal(row({}, { appDock: false }), undefined, 'a browser’s own page has no Dock icon to change');
  assert.equal(row({}, {}, 'win'), undefined);
  assert.deepEqual(rowById.get('appIcon')!.values!.map(([id]) => id), APP_ICONS.map((i) => i.id), 'and Ask knows each by its name');
});
