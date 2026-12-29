// The table of what can be changed about a theme (ui/theme-fields.ts): the core, Edit Theme, the steps and what an AI may
// answer with are all made from it, so it holds together here, once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, fieldOf, fieldsFor, fieldTable, fieldValue, sayChange, stepField, themeMark } from '../app/shared/ui/theme-fields.ts';
import { BLANK, PACKAGE_THEMES, SETTING_NAME } from '../app/shared/ui/themes/packages.ts';
import { chosenFor, themeOptions } from '../app/shared/ui/theme-options.ts';

test('every field has a key the settings take, a name, and values that can be kept', () => {
  assert.equal(new Set(FIELDS.map((f) => f.id)).size, FIELDS.length);
  assert.equal(new Set(FIELDS.map((f) => f.key)).size, FIELDS.length);
  for (const f of FIELDS) {
    assert.match(f.key, SETTING_NAME, f.id);
    assert.ok(f.name && !/[!.]$/.test(f.name), f.id);
    if (f.kind === 'choice') assert.ok(f.values!.some((x) => x.value === f.own), `${f.id}: its own value is one of them`);
    for (const x of f.values ?? []) assert.ok(x.value.length < 30 && (x.say || x.value === f.own), `${f.id}: ${x.value} has a name for the list`);
  }
});

test('a theme\'s own options are all in it, under the keys they have had', () => {
  for (const id of PACKAGE_THEMES) {
    const fields = fieldsFor(id), keys = fields.map((f) => f.key);
    assert.equal(new Set(keys).size, keys.length, `${id}: each key once`);
    for (const o of themeOptions(id, { scheme: true })) {
      const f = fields.find((x) => x.key === o.key);
      assert.ok(f, `${id}: ${o.id}`);
      // What a field offers is taken as it's kept, and its own value is what nothing kept is.
      for (const x of f.values ?? []) if (x.value !== f.own) assert.equal((chosenFor(id, { [f.key]: x.value }) as Record<string, unknown>)[o.id], x.value, `${id}: ${f.id} ${x.value}`);
      assert.deepEqual(chosenFor(id, { [f.key]: f.own }), {}, `${id}: ${f.id} as it came`);
    }
  }
});

test('steps go along the values and stop at the ends', () => {
  const rows = fieldOf('rows')!, gap = fieldOf('gap')!, warmth = fieldOf('warmth')!;
  assert.equal(stepField(rows, null, 1), 'roomy');
  assert.equal(stepField(rows, 'roomy', 5), 'tall');
  assert.equal(stepField(rows, 'compact', -1), 'compact');
  assert.equal(stepField(gap, 26, 1), 28);
  assert.equal(stepField(warmth, undefined, -1), -1);
  assert.equal(stepField(warmth, 3, 1), 3);
  // A theme with fewer of them steps along the ones it has.
  assert.equal(stepField(fieldsFor('arcadia').find((f) => f.id === 'rows')!, 'roomy', 1), 'roomy');
});

test('only what a field knows is kept', () => {
  assert.equal(fieldValue(fieldOf('ground')!, 'cream'), 'cream');
  assert.equal(fieldValue(fieldOf('ground')!, '#F6F1E7'), '#f6f1e7');
  assert.equal(fieldValue(fieldOf('ground')!, 'url(x)'), null);
  assert.equal(fieldValue(fieldOf('pattern')!, 'sharks'), null);
  assert.equal(fieldValue(fieldOf('gap')!, 400), 28);
  assert.equal(fieldValue(fieldOf('gap')!, 'much'), null);
});

test('a change is called what a person would call it', () => {
  assert.equal(sayChange(fieldOf('rows')!, { by: 1 }), 'Bigger rows');
  assert.equal(sayChange(fieldOf('less.blue')!, { by: 1 }), 'Less blue');
  assert.equal(sayChange(fieldOf('ground')!, { to: 'cream' }), 'Cream background');
  assert.equal(sayChange(fieldOf('accent')!, { to: '#0f8584' }), '#0F8584 buttons');
  assert.equal(sayChange(fieldOf('font')!, { to: 'serif' }), 'Serif letters');
});

test('as data for the core it says for every theme what it can take', () => {
  const table = JSON.parse(JSON.stringify(fieldTable()));
  assert.deepEqual(Object.keys(table.themes), [...PACKAGE_THEMES, ...BLANK]);
  assert.deepEqual(table.themes.luna.fields.accent.own, 'own');
  assert.ok(!table.themes.luna.fields.corners, 'Windows XP has no corners to round');
  for (const id of BLANK) assert.equal(themeMark(id), 'whole');
});
