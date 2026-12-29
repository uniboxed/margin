// What can be changed of a theme, as the core reads it (core/library/fields.rs): the build puts the page's table into what
// Margin knows about itself, and the core's tests work on six themes of it with what the page's own functions answer
// (tests/fixtures/theme-fields.json). A field added or changed: `UPDATE_FIXTURES=1 node --test tests/theme-fields-core.test.ts`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { facts } from '../scripts/facts.ts';

// The table is present in builds with Edit Theme. An older build has only its own options.
const page = existsSync(new URL('../app/shared/ui/theme-fields.ts', import.meta.url))
  ? createRequire(import.meta.url)('../app/shared/ui/theme-fields.ts') : null;
const FIXTURE = new URL('./fixtures/theme-fields.json', import.meta.url);
const THEMES = ['arcadia', 'luna', 'macintosh', 'linear', 'dos', 'blank'];

/** Each function's answers, once for each shape a field has. */
function cases(colors: readonly string[]) {
  const { fieldsFor, fieldValue, stepField, sayChange } = page;
  const value: unknown[][] = [], step: unknown[][] = [], say: unknown[][] = [], seen = new Set<string>();
  const once = (list: unknown[][], shape: string, row: unknown[]) => {
    const key = shape + JSON.stringify(row.slice(1));
    if (!seen.has(key)) list.push(row);
    seen.add(key);
  };
  for (const id of THEMES) for (const f of fieldsFor(id)) {
    const shape = JSON.stringify([f.own, f.min, f.max, f.values?.map((x: { value: string, name: string }) => [x.value, x.name])]);
    const sized = f.kind === 'px' || f.kind === 'steps', last = sized ? f.max! : f.values!.at(-1)!.value;
    const tries: unknown[] = sized ? [f.min! - 5, f.min, f.max! + 5, 12.5, -0.5, '2', null] : [f.values![0].value, last, 'nope', 3, null, ...(f.kind === 'color' ? ['#AbCdEf', '#abc', colors[3]] : [])];
    for (const v of tries) once(value, shape, [id, f.id, v, fieldValue(f, v)]);
    for (const from of [null, last]) for (const by of [-2, 1]) once(step, shape, [id, f.id, from, by, stepField(f, from, by)]);
    const to = sized ? (f.kind === 'px' ? [f.min!] : [f.min!, 0, f.max!]) : [...f.values!.map((x: { value: string }) => x.value), ...(f.kind === 'color' ? ['#abcdef', colors[3]] : [])];
    for (const part of [{ by: 1 }, { by: -1 }, ...to.map((v) => ({ to: v }))]) once(say, shape, [id, f.id, part, sayChange(f, part)]);
  }
  return { value, step, say };
}

test('the core\'s copy of the fields\' rules is held to the page\'s own answers', { skip: !page }, () => {
  const table = page.fieldTable(), had = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const now = JSON.parse(JSON.stringify({
    themeFields: { ...table, themes: Object.fromEntries(THEMES.map((id) => [id, table.themes[id]])) }, cases: cases(table.colors),
  }));
  if (process.env.UPDATE_FIXTURES) {
    const rows = (list: unknown[]) => `[\n${list.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n]`;
    const themes = Object.entries(now.themeFields.themes).map(([id, t]) => `  "${id}": ${JSON.stringify(t)}`).join(',\n');
    writeFileSync(FIXTURE, `{"v": 1,\n"lines": ${rows(had.lines)},\n"themeFields": {"colors": ${JSON.stringify(table.colors)},\n"fields": ${rows(now.themeFields.fields)},\n"themes": {\n${themes}\n}},\n`
      + `"cases": {"value": ${rows(now.cases.value)},\n"step": ${rows(now.cases.step)},\n"say": ${rows(now.cases.say)}}}\n`);
  } else {
    assert.deepEqual(had.themeFields, now.themeFields);
    assert.deepEqual(had.cases, now.cases);
  }
});

test('the build hands the whole table over, every theme in it', { skip: !page }, () => {
  const file = JSON.parse(JSON.stringify(facts()));
  const { colors, fields, themes } = file.themeFields ?? file;
  assert.deepEqual({ colors, fields, themes }, JSON.parse(JSON.stringify(page.fieldTable())));
});
