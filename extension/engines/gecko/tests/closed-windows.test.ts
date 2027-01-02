// The windows Margin closes, out of Firefox's list of the ones closed lately (closed-windows.ts), against a stand-in for its
// `sessions` API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forgetClosedWindow } from '../closed-windows.ts';

function fakeSessions(list: { id: string, at: number, tabs: number }[]) {
  const forgotten: string[] = [];
  let looks = 0;
  return {
    forgotten, list, looks: () => looks,
    async getRecentlyClosed() {
      looks++;
      return [{ lastModified: 1000, tab: {} }, ...list.filter((c) => !forgotten.includes(c.id)).map((c) => ({ lastModified: c.at, window: { sessionId: c.id, tabs: Array(c.tabs).fill({}) } }))];
    },
    async forgetClosedWindow(id: string) { forgotten.push(id); },
  };
}

test('a window of Margin\'s closed: out of the list, the person\'s own left in it', async () => {
  const s = fakeSessions([{ id: 'theirs, many tabs', at: 1010, tabs: 3 }, { id: 'ours', at: 990, tabs: 1 }, { id: 'theirs, before', at: 200, tabs: 1 }]);
  await forgetClosedWindow(1000, s);
  assert.deepEqual([s.forgotten, s.looks()], [['ours'], 1]);
  const none = fakeSessions([{ id: 'theirs, before', at: 200, tabs: 1 }]);
  await forgetClosedWindow(1000, none);
  assert.deepEqual([none.forgotten, none.looks()], [[], 2], 'never one of another moment');
});

test('one that comes into the list a moment later; several closed at once: each its own', async () => {
  const s = fakeSessions([{ id: 'a', at: 1000, tabs: 1 }]);
  const both = [forgetClosedWindow(1000, s), forgetClosedWindow(1005, s)];
  await both[0];
  s.list.push({ id: 'b', at: 1005, tabs: 0 });
  await both[1];
  assert.deepEqual(s.forgotten, ['a', 'b']);
});

test('no such API, or it fails: nothing, and the next one as ever', async () => {
  await forgetClosedWindow(1000, null as never);
  await forgetClosedWindow(1000, { getRecentlyClosed: async () => { throw new Error('no'); }, forgetClosedWindow: async () => {} });
  const s = fakeSessions([{ id: 'a', at: 1000, tabs: 1 }]);
  await forgetClosedWindow(1000, s);
  assert.deepEqual(s.forgotten, ['a']);
});
