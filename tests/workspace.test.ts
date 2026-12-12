import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { MemoryRoom, server } from '../cloud/workspace/scripts/dev.ts';
import { transact, Room } from '../cloud/workspace/src/worker.ts';
import { curated, shareLook, readLook } from '../extension/shared/gallery.ts';
import { documentDrawing, mergeDrawing } from '../app/shared/ui/shared-easel.ts';

const note = { kind: 'note', key: 'a'.repeat(32), x: 5, y: 8, text: 'first', color: 0 };
const doc = (...cards: unknown[]) => documentDrawing({ title: 'Board', cards });

test('shared Easels merge independent edits and surface collisions and deletion conflicts', () => {
  const base = doc(note)!, edit = doc({ ...note, text: 'second' })!, move = doc({ ...note, x: 18 })!;
  assert.deepEqual(mergeDrawing(base, edit, move), doc({ ...note, x: 18, text: 'second' }));
  assert.equal(mergeDrawing(base, edit, doc({ ...note, text: 'third' })!), null);
  assert.equal(mergeDrawing(base, edit, doc()!), null);
  assert.deepEqual(mergeDrawing(base, doc()!, base), doc());
  assert.deepEqual(mergeDrawing(base, edit, doc(note, { ...note, key: 'b'.repeat(32) })!)?.cards.length, 2);
  assert.equal(doc(note, note), null);
  assert.equal(doc({ ...note, x: NaN }), null);
  assert.equal(doc({ ...note, kind: 'image', w: 20, h: 20, src: 'https://outside.example/file.jpg' }), null);
  assert.deepEqual(doc({ ...note, path: '/private' }), base);
});

test('workspace API serializes competing writes, rejects stale deletion and publishes appearance only', async t => {
  const app = server().listen(0, '127.0.0.1');
  t.after(() => { app.close(); });
  await once(app, 'listening');
  const addr = app.address();
  assert.ok(addr && typeof addr !== 'string');
  const post = async (op: string, extra: object = {}) => {
    const res = await fetch('http://127.0.0.1:' + addr.port + '/v1/workspace', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ room: 'b'.repeat(64), op, ...extra }),
    });
    return res.json();
  };
  const box = 'A'.repeat(210000);
  assert.deepEqual(await post('create', { box }), { revision: 1 });
  assert.deepEqual(await post('read'), { revision: 1, box });
  assert.deepEqual(await post('read', { revision: 1 }), { revision: 1 });
  const results = await Promise.all(['B','C'].map(s => post('write', { box: s.repeat(64), revision: 1 })));
  assert.deepEqual(new Set(results), new Set([{ revision: 2 }, { error: 'conflict' }]));
  assert.deepEqual(await post('stop', { revision: 1 }), { error: 'conflict' });
  assert.deepEqual(await post('stop', { revision: 2 }), { revision: 3 });
  assert.deepEqual(await post('read'), { error: 'gone' });
  assert.deepEqual(await post('write', { box, revision: 3 }), { error: 'gone' });
  const style = { ...curated[0][1], site: 'secret.example', css: 'url(x)' };
  for (const [, preset] of curated) assert.deepEqual(readLook(shareLook(preset)), preset);
  assert.deepEqual(readLook(shareLook(style)), curated[0][1]);
  assert.deepEqual(await post('publish', { style: { ...style, font: '__proto__' } }), { error: 'invalid' });
  for (let i = 0; i < 2; i++) assert.deepEqual(await post('publish', { style }), { published: true });
  assert.deepEqual(await post('gallery'), { rows: [curated[0][1]] });
});

test('only a successful edit extends a shared Easel, and the alarm clears its parts', async () => {
  const storage = new MemoryRoom();
  const room = new Room({ storage });
  const box = 'D'.repeat(130000);
  await storage.transaction(tx => transact(tx, { op: 'create', box }, 10));
  const deadline = storage.alarm;
  await storage.transaction(tx => transact(tx, { op: 'write', box, revision: 0 }, 20));
  assert.equal(storage.alarm, deadline);
  const res = await storage.transaction(tx => transact(tx, { op: 'read' }, deadline));
  assert.equal(res.status, 404);
  await room.alarm();
  assert.equal(storage.data.size, 0);
});
