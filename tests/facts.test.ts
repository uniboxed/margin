// What Margin knows about itself (scripts/facts.ts → core/chat/facts.rs): what the build writes and the file the core's own
// tests read have one shape, and it's what the core reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { SETTINGS_CATEGORIES, groupsOf, fieldsIn, settingWords, saveField, type KeyDefaults } from '../app/shared/ui/settings-form.ts';
import { BUILTIN_FACTS } from '../app/shared/ui/theme-store/catalogue.ts';
import { themeOptions } from '../app/shared/ui/theme-options.ts';
import { ACTIONS } from '../app/shared/ui/actions.ts';
import { format } from '../extension/shared/shortcuts.ts';
import { chapters } from '../scripts/facts-help.ts';
import { wishes, trial } from '../scripts/ask-try.ts';
import { FACTS_FILE, facts, form } from '../scripts/facts.ts';
import { APP_FILES } from '../scripts/build.ts';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the build’s facts and the core’s test file have the core’s shape, each id once', () => {
  const core = read('app/shared/core/src/chat/facts.rs');
  const kinds = [...core.matchAll(/"(\w+)" => Kind::/g)].map((m) => m[1]);
  assert.ok(kinds.length > 4 && kinds.includes('setting'), 'the core\'s kinds are found');
  for (const [of, file] of [['the build', facts()], ['the fixture', JSON.parse(read('tests/fixtures/facts.json'))]] as const) {
    assert.ok(file.v === 1 && file.lines.length, of);
    for (const line of file.lines) {
      assert.ok(kinds.includes(line.kind), `${of}: ${line.id} is a ${line.kind}, which the core passes over`);
      assert.ok(line.id && line.name && line.text && Array.isArray(line.words), `${of}: ${line.id}`);
    }
    assert.equal(new Set(file.lines.map((l: { id: string }) => l.id)).size, file.lines.length, of);
  }
  assert.ok(core.includes(`pub const FILE: &str = "${FACTS_FILE}";`) && APP_FILES.includes(FACTS_FILE));
});

for (const os of ['mac', 'windows'] as const) {
  const { fields, settings } = form(os);
  const { lines } = facts(os);
  const byId = new Map(lines.map((l) => [l.id, l]));
  test(`${os} has every row in its place, with the values Settings actually saves`, () => {
    const where = new Map<string, string>();
    for (const c of SETTINGS_CATEGORIES) for (const g of groupsOf(fieldsIn(fields, c.id))) {
      for (const f of g.fields) where.set(f.id, ['Settings', c.label, g.label].filter(Boolean).join(' › '));
    }
    const rows = fields.filter((f) => !f.isGroup && !f.isInfo);
    assert.ok(rows.length > 10);
    for (const f of rows) {
      const a = byId.get(f.isShortcut ? `key:${f.id}` : f.id);
      assert.ok(a && a.place, f.id);
      assert.equal(a.place, where.get(f.id), f.id);
      assert.equal(a.name, f.label);
      for (const word of settingWords(f.id)) assert.ok(a.words.includes(word), `${f.id}: ${word}`);
      if (f.isShortcut || f.isButton) continue;
      assert.equal(a.kind, 'setting');
      assert.equal(a.form, f.kind);
      assert.equal(a.text, f.help || f.title || f.label);
      if (f.id === 'pageToolbar') { assert.equal(a.default, false); continue; } // (Each theme's own: ui/toolbar-shown.ts.)
      const stored = (value: string | boolean) => {
        const change = saveField({ ...f, disabled: false, value: 'another' }, value, settings);
        assert.ok(change?.type === 'updateSettings', f.id);
        return change.payload.patch[f.id];
      };
      assert.deepEqual(a.default, stored(f.isToggle ? f.checked : f.value), f.id);
      assert.deepEqual(a.values ?? [], f.options.map(({ id, label }) => ({ name: label, id, value: stored(id) })));
      assert.deepEqual([a.min, a.max], [f.min ?? undefined, f.max ?? undefined]);
    }
  });

  test(`${os} has all the core’s keys, including fixed keys, the menu and each digit and arrow`, () => {
    const { defaults, reserved }: KeyDefaults = JSON.parse(read('tests/fixtures/shortcut-defaults.json'))[os];
    const keys = lines.filter((l) => l.kind === 'key');
    for (const { combo, name } of reserved) {
      const menu = byId.get(`menu:${combo}`);
      assert.deepEqual([menu?.name, menu?.keys], [name, format(combo)]);
    }
    for (const [command, combo] of Object.entries(defaults)) {
      const row = keys.find((f) => f.commands?.includes(command)) ?? byId.get(`menu:${combo}`);
      assert.ok(row?.keys?.split(' ').includes(format(combo)), command);
    }
    for (const k of keys) if (k.commands) assert.equal(k.keys, k.commands.map((c) => format(defaults[c])).join(' '), k.id);
  });
}

test('every command, page and library action has its own name from the code', () => {
  const { lines, actions } = facts();
  const commands = read('app/shared/core/src/library/commands.rs').split('pub const CATALOGUE:')[1].split('\n];')[0];
  const ids = [...commands.matchAll(/\bspec\(\s*"([^"]+)"/g)].map((m) => `cmd:${m[1]}`);
  assert.ok(ids.length > 30);
  assert.deepEqual(lines.filter((l) => l.kind === 'command').map((l) => l.id), ids);
  const library = read('app/shared/core/src/library/actions.rs').split('pub const ACTION_NAMES:')[1].split('\n];')[0];
  assert.deepEqual(actions, [...Object.keys(ACTIONS), ...[...library.matchAll(/"([^"]+)"/g)].map((m) => m[1])]);
});

test('each theme gets exactly its own choices, limits and fields', () => {
  const { lines, fields = [] } = facts('mac');
  if (existsSync(new URL('../app/shared/ui/theme-fields.ts', import.meta.url))) assert.ok(fields.length);
  assert.deepEqual(lines.filter((f) => f.kind === 'theme').map((f) => f.name), BUILTIN_FACTS.map((t) => t.name));
  for (const t of BUILTIN_FACTS) {
    const page = themeOptions(t.id, { scheme: true });
    const options = lines.filter((f) => f.themes?.includes(t.id));
    assert.equal(options.length, page.length, t.id);
    for (const o of page) {
      const fact = options.find((f) => f.id.endsWith(`:${o.id}`));
      assert.ok(fact, `${t.id}: ${o.id}`);
      assert.deepEqual([fact.name, fact.form, fact.min, fact.max, fact.default], [o.name, o.kind, o.min, o.max, o.own ?? null]);
      assert.deepEqual(fact.values?.map(({ value, name }) => ({ value, name })), o.choices?.map(({ value, name }) => ({ value, name })));
      assert.doesNotMatch(fact.text, /undefined/);
    }
  }
  assert.deepEqual(lines.filter((l) => l.kind === 'field').map((l) => l.id), fields.map((f) => f.id));
  for (const f of fields) {
    const row = lines.find((l) => l.id === f.id)!;
    assert.deepEqual([row.name, row.default, row.min, row.max], [f.name, f.own, f.min, f.max]);
    assert.deepEqual(row.values?.map((v) => v.value), f.values?.map((v) => v.value));
  }
});

test('the editor’s table also reaches the core, including named choices that can be stepped', () => {
  const table = {
    colors: ['blue'], themes: { test: { mark: 'whole' } },
    fields: [
      { id: 'rowSize', name: 'Height', kind: 'choice', own: 'normal', up: 'Taller', down: 'Shorter',
        values: [{ value: 'roomy', name: 'Roomy', words: ['tall'] }] },
      { id: 'frameWidth', name: 'Width', kind: 'px', own: 8, min: 4, max: 20 },
    ],
  };
  const file = facts('mac', table);
  assert.deepEqual(file.themes, table.themes);
  assert.deepEqual(file.fields, table.fields);
  const [rows, frame] = file.lines.filter((l) => l.kind === 'field');
  assert.deepEqual([rows.form, rows.values?.[0].id, rows.words], ['steps', 'roomy', ['tall']]);
  assert.deepEqual([frame.form, frame.default, frame.min, frame.max], ['steps', 8, 4, 20]);
});

test('handwritten help cannot assume a vanished control, a command, a key or a missing feature', () => {
  const { lines: all, actions } = facts('mac');
  const lines = all.filter((l) => !/^(about|no):/.test(l.id));
  const { browsers } = form('mac');
  const hand = chapters(lines, actions, browsers, 'mac');
  assert.ok(hand.length >= 60);
  const cap = read('app/shared/core/src/library/model/kept.rs').match(/ARCHIVE_CAP: usize = (\d+);/)![1];
  assert.match(hand.find((l) => l.id === 'about:archive')!.text, new RegExp(cap + ' distinct addresses'));
  for (const line of hand) {
    assert.doesNotMatch(line.text, /[⌃⌥⇧⌘]|Settings [>›]|\[\w+\]/, line.id);
  }
  for (const key of ['favoritesScope', 'key:newTab', 'cmd:archive']) {
    assert.throws(() => chapters(lines.filter((l) => l.id !== key), actions, browsers, 'mac'), new RegExp(`no ${key}`));
  }
  assert.throws(() => chapters(lines, actions.filter((k) => k !== 'createSpace'), browsers, 'mac'), /no createSpace/);
  for (const action of ['tabsAtTop', 'syncSpaces', 'cmd:tabs-at-top']) {
    assert.throws(() => chapters(lines, [...actions, action], browsers, 'mac'), /may now do it/);
  }
});

test('the fixed wishes specify real answers or steps, and the trial needs a separate, explicit start', () => {
  const { lines } = facts('mac');
  assert.deepEqual([wishes.themes.length, wishes.other.length], [60, 49]);
  assert.ok(wishes.questions.length >= 130);
  const all = Object.values(wishes).flat();
  assert.equal(new Set(all.map((r) => r.ask)).size, all.length);
  const source = read('app/shared/core/src/chat/steps.rs');
  for (const row of wishes.questions) assert.ok(lines.some((l) => l.id === row.fact), row.ask);
  for (const row of [...wishes.themes, ...wishes.other]) {
    if (!row.step) { assert.ok(row.reply, row.ask); continue; }
    assert.ok(source.includes(`name: "${row.step.do}"`), row.ask);
    if (row.step.do === 'change_setting') assert.ok(lines.some((l) => l.id === row.step?.setting && l.kind === 'setting'), row.ask);
    if ((row.step.do === 'make_theme' || row.step.do === 'change_theme') && lines.some((l) => l.kind === 'field')) {
      for (const [id, value] of Object.entries(row.step)) {
        if (id === 'do' || id === 'name') continue;
        const field = lines.find((l) => l.kind === 'field' && l.id === id);
        assert.ok(field, `${row.ask}: ${id}`);
        if (field.form === 'steps' && typeof value === 'number') assert.ok([-2, -1, 1, 2].includes(value));
        else if (field.form === 'color' && String(value).startsWith('#')) assert.match(String(value), /^#[a-f0-9]{6}$/i);
        else assert.ok(field.values?.some((v) => v.id === value), `${row.ask}: ${id} = ${value}`);
      }
    }
  }
  const trialSet = trial(['sample']);
  assert.equal(trialSet.count, all.length);
  assert.equal(trialSet.run, false);
  assert.doesNotMatch(trialSet.data, /margin|\/Users\/|@[\w.]+\./i);
  assert.match(trialSet.data, /Harbor/);
  const first = trial(['sample', '--only', 'questions', '--first', '2', '--count', '1']);
  assert.deepEqual(JSON.parse(first.data).rows, [wishes.questions[1]]);
  assert.throws(() => trial(['sample', '--count', '0']));
  assert.throws(() => trial(['sample', '--only', 'else']));
  assert.throws(() => trial(['sample', '--first', '0']));
});
