import test from 'node:test';
import assert from 'node:assert/strict';
import { perText } from '../extension/shared/per-text.ts';

test('perText: each text worked out once, its answer the same each time', () => {
  let calls = 0;
  const host = perText((url: string) => { calls++; return new URL(url).hostname; });
  assert.equal(host('https://a.example/x'), 'a.example');
  assert.equal(host('https://a.example/x'), 'a.example');
  assert.equal(host('https://b.example/'), 'b.example');
  assert.equal(calls, 2);
});

test('perText: an object answer is frozen and the same object for the same text', () => {
  const avatar = perText((label: string) => ({ letter: label.charAt(0) }));
  const a = avatar('margin');
  assert.equal(avatar('margin'), a);
  assert.ok(Object.isFrozen(a));
  assert.throws(() => { (a as { letter: string }).letter = 'x'; }, TypeError);
});

test('perText: what isn\'t a text is worked out each time, never kept', () => {
  let calls = 0;
  const f = perText((v: string | null | undefined) => { calls++; return v ?? 'none'; });
  assert.equal(f(null), 'none');
  assert.equal(f(null), 'none');
  assert.equal(f(undefined), 'none');
  assert.equal(calls, 3);
});

test('perText: a falsy answer is kept too (null, \'\', false)', () => {
  let calls = 0;
  const f = perText((v: string) => { calls++; return v === 'n' ? null : v === 'e' ? '' : false; });
  for (const v of ['n', 'e', 'f', 'n', 'e', 'f']) f(v);
  assert.equal(calls, 3);
});

test('perText: past `kept` answers, all dropped and worked out again', () => {
  let calls = 0;
  const f = perText((v: string) => { calls++; return v.length; }, { kept: 2 });
  f('a'); f('b'); // two kept
  f('c'); // a third: the two dropped, this one kept
  assert.equal(calls, 3);
  f('c');
  assert.equal(calls, 3, 'the last one still kept');
  f('a');
  assert.equal(calls, 4, 'a dropped one worked out again');
});

test('perText: past `chars` of texts, all dropped; a text longer than `chars` never kept', () => {
  let calls = 0;
  const f = perText((v: string) => { calls++; return v.length; }, { chars: 10 });
  f('aaaa'); f('bbbb'); // 8 characters kept
  f('cccc'); // 12: the two dropped, this one kept
  f('cccc');
  assert.equal(calls, 3);
  f('aaaa');
  assert.equal(calls, 4);
  const long = 'x'.repeat(11);
  assert.equal(f(long), 11);
  assert.equal(f(long), 11);
  assert.equal(calls, 6, 'too long to keep: worked out each time');
  f('aaaa');
  assert.equal(calls, 6, 'and what was kept stays');
});

test('perText: a function that throws keeps nothing, the next call tries again', () => {
  let calls = 0;
  const f = perText((v: string) => { calls++; if (calls === 1) throw new Error('once'); return v; });
  assert.throws(() => f('a'), /once/);
  assert.equal(f('a'), 'a');
  assert.equal(calls, 2);
});
