// A split's tree (docs/FLEX-SPLIT.md steps 3, 4; extension/shared/split-tree.ts): its canonical form, stored and read,
// a pane beside a pane, turned, a path, the limit, the layouts; flat splits stored exactly as before. Splits made,
// changed and settled are margin-core's library's (tests/fixtures/library, its Rust tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { besideLeaf, canonical, leavesOf, MAX_SPLIT_PANES, pathOf, storedTree, treeOf, turned, type SplitNode } from '../extension/shared/split-tree.ts';

test('split tree: canonical form: a node of one kid is that kid, a node running its parent\'s way merges into it', () => {
  assert.deepEqual(canonical({ axis: 'horizontal', kids: ['a'], ratios: [1] }), 'a');
  assert.deepEqual(canonical({ axis: 'horizontal', kids: ['a', { axis: 'horizontal', kids: ['b', 'c'], ratios: [1, 3] }], ratios: [1, 1] }),
    { axis: 'horizontal', kids: ['a', 'b', 'c'], ratios: [0.5, 0.125, 0.375] });
  assert.deepEqual(canonical({ axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b'], ratios: [1] }], ratios: [3, 1] }),
    { axis: 'horizontal', kids: ['a', 'b'], ratios: [0.75, 0.25] });
  assert.equal(canonical({ axis: 'vertical', kids: [], ratios: [] }), null);
});

test('split tree: a stored tree read only when it\'s one for the split\'s panes', () => {
  const nested: SplitNode = { axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b', 'c'], ratios: [0.5, 0.5] }], ratios: [0.5, 0.5] };
  assert.equal(storedTree(nested, ['a', 'b', 'c']), nested);
  assert.equal(storedTree(nested, ['a', 'c', 'b']), null, 'another order');
  assert.equal(storedTree(nested, ['a', 'b']), null, 'other panes');
  assert.equal(storedTree({ axis: 'horizontal', kids: ['a', 'b'], ratios: [1, 1] }, ['a', 'b']), null, 'flat: never a tree');
  assert.equal(storedTree({ axis: 'horizontal', kids: ['a', { axis: 'horizontal', kids: ['b', 'c'], ratios: [1, 1] }], ratios: [1, 1] }, ['a', 'b', 'c']), null, 'a kid running its parent\'s way');
  assert.equal(storedTree({ axis: 'diagonal', kids: ['a', { axis: 'vertical', kids: ['b', 'c'], ratios: [1, 1] }], ratios: [1, 1] }, ['a', 'b', 'c']), null);
  assert.equal(storedTree({ axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b', 'c'], ratios: [1, -1] }], ratios: [1, 1] }, ['a', 'b', 'c']), null);
  assert.equal(storedTree('a', ['a']), null);
  assert.deepEqual(treeOf({ axis: 'vertical', panes: ['a', 'b'], ratios: [0.7, 0.3] }), { axis: 'vertical', kids: ['a', 'b'], ratios: [0.7, 0.3] });
});

test('split tree: beside a pane: in its node when that runs the side\'s way (its room halved), else across it', () => {
  const flat: SplitNode = { axis: 'horizontal', kids: ['a', 'b'], ratios: [0.5, 0.5] };
  assert.deepEqual(besideLeaf(flat, 'b', 'right', 'c'), { axis: 'horizontal', kids: ['a', 'b', 'c'], ratios: [0.5, 0.25, 0.25] });
  assert.deepEqual(besideLeaf(flat, 'a', 'left', 'c'), { axis: 'horizontal', kids: ['c', 'a', 'b'], ratios: [0.25, 0.25, 0.5] });
  assert.deepEqual(besideLeaf(flat, 'b', 'bottom', 'c'), { axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b', 'c'], ratios: [0.5, 0.5] }], ratios: [0.5, 0.5] });
  assert.deepEqual(besideLeaf(flat, 'a', 'top', 'c'), { axis: 'horizontal', kids: [{ axis: 'vertical', kids: ['c', 'a'], ratios: [0.5, 0.5] }, 'b'], ratios: [0.5, 0.5] });
  assert.equal(besideLeaf(flat, 'x', 'top', 'c'), null);
  // (In a nested node: its own way there.)
  const nested = besideLeaf(flat, 'b', 'bottom', 'c')!;
  assert.deepEqual(besideLeaf(nested, 'c', 'bottom', 'd'), { axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b', 'c', 'd'], ratios: [0.5, 0.25, 0.25] }], ratios: [0.5, 0.5] });
  assert.deepEqual(besideLeaf(nested, 'c', 'right', 'd'), { axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b', { axis: 'horizontal', kids: ['c', 'd'], ratios: [0.5, 0.5] }], ratios: [0.5, 0.5] }], ratios: [0.5, 0.5] });
});

test('split tree: turned: every node the other way; a path: whole numbers 0 or more', () => {
  assert.deepEqual(turned({ axis: 'horizontal', kids: ['a', { axis: 'vertical', kids: ['b', 'c'], ratios: [1, 1] }], ratios: [1, 1] }),
    { axis: 'vertical', kids: ['a', { axis: 'horizontal', kids: ['b', 'c'], ratios: [1, 1] }], ratios: [1, 1] });
  assert.deepEqual(pathOf([0, 1]), [0, 1]);
  assert.deepEqual(pathOf([]), []);
  for (const bad of [[-1], [0.5], ['1'], 3, null, {}]) assert.equal(pathOf(bad), null, JSON.stringify(bad));
  assert.equal(MAX_SPLIT_PANES, 16);
});
