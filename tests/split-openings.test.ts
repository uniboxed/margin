// What a split shows of its apps' windows while its panes change size (app/shared/ui/live-panes.ts `openingsIn`): Margin's
// page lies over the windows, open where each pane is. The panes change in the very frame, the windows come after: on the
// Mac they stand still till a divider is let go. (The openings, rings and grips as drawn: tests/theme/split-view.test.ts,
// split-tree.test.ts and pane-toolbars.test.ts, in the browsers.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openingsIn } from '../app/shared/ui/live-panes.ts';

type Rect = [left: number, top: number, width: number, height: number];

test('a split\'s panes changing size: each shows its own app and never another\'s, covered at once where it\'s smaller, open where it\'s larger only as its window gets there', () => {
  // Two panes of 500 side by side with a gap of 8, and as a divider leaves them.
  const a: Rect = [260, 8, 500, 784], b: Rect = [768, 8, 500, 784];
  const left = (by: number): Rect[] => [[260, 8, 500 - by, 784], [768 - by, 8, 500 + by, 784]];
  // One pane beside two stacked ones, the divider between those moved down by 100.
  const c: Rect = [768, 8, 500, 388], d: Rect = [768, 404, 500, 388], lower: Rect[] = [a, [768, 8, 500, 488], [768, 504, 500, 288]];
  const cases: [name: string, panes: Rect[], windows: Rect[], shown: Rect[]][] = [
    ['at rest: all of each', [a, b], [b, a], [b, a]],
    ['a divider moved, both windows still', left(180), [b, a], [b, [260, 8, 320, 784]]],
    // (Found 2026-12-23: the narrow pane was empty then, and its app in the wide one.)
    ['moved so far that most of a window lies in the other pane: it stays in its own', left(280), [b, a], [b, [260, 8, 220, 784]]],
    ['and the other way', left(-280), [b, a], [[1048, 8, 220, 784], a]],
    ['the larger one\'s window there first, over the smaller one\'s: no part of either in the other', left(180), [[588, 8, 680, 784], a], [[588, 8, 680, 784], [260, 8, 320, 784]]],
    ['the smaller one\'s there first: bare ground between them, never a window', left(180), [b, [260, 8, 320, 784]], [b, [260, 8, 320, 784]]],
    ['both there', left(180), left(180), left(180)],
    ['a divider between two stacked panes: the one beside them as it was', lower, [d, c, a], [[768, 504, 500, 288], c, a]],
    ['a small app in the middle of its pane keeps its size', left(100), [[400, 200, 200, 300], b], [[400, 200, 200, 300], b]],
    ['a small app its pane no longer has room for: cut at the pane', left(280), [[400, 200, 200, 300], b], [[400, 200, 80, 300], b]],
    ['a window over no pane: as it is', [a], [[900, 100, 200, 200]], [[900, 100, 200, 200]]],
  ];
  for (const [name, panes, windows, shown] of cases) {
    const said = windows.map(([x, y, w, h]) => ({ left: x, top: y, width: w, height: h, radii: [10, 0, 0, 10] }));
    const open = openingsIn(panes.map((rect, i) => ({ id: String(i), rect })) as Parameters<typeof openingsIn>[0], said);
    assert.deepEqual(open.map((o) => [o.left, o.top, o.width, o.height]), shown, name);
    assert.ok(open.every((o) => o.radii.join() === '10,0,0,10'), `${name}: its corners kept`);
    // (Two openings over each other would be drawn shut there: the cut is even-odd.)
    for (const [i, p] of open.entries()) for (const q of open.slice(i + 1)) {
      assert.ok(p.left + p.width <= q.left || q.left + q.width <= p.left || p.top + p.height <= q.top || q.top + q.height <= p.top, `${name}: no two over each other`);
    }
  }
});
