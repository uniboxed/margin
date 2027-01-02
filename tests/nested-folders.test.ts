// Nested folders as the page draws them: pre-order rows with their depth, the menu at the depth cap, a closed
// folder's descendants hidden but the active pin's, and the drop rules for nesting. What creating, nesting, moving and
// deleting a folder does to the state (the depth cap, cycles refused, children promoted) is margin-core's library's,
// spec'd by tests/fixtures/library/cases/recorded-nested-folders.json and the core's own tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../extension/shared/view.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { dropAction, dropTarget } from '../app/shared/ui/behaviors/drop-rules.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { plainState } from './ui/plain-state.ts';

const folder = (id: string, name: string, parentId?: string, open = true) => ({ id, spaceId: 'personal', name, open, pos: 0, ...(parentId ? { parentId } : {}) });

test('M2.2 nested folders: the tree flattens in order and the menu enforces the same depth as the library', () => {
  const s = plainState({
    windows: { 1: 'personal' },
    folders: [folder('f0', 'Depth 0'), folder('f1', 'Depth 1', 'f0'), folder('f2', 'Depth 2', 'f1'), folder('f3', 'Depth 3', 'f2')],
    pins: [{ id: 'p-deep', spaceId: 'personal', url: 'https://deep.example/', title: 'Deep Pin', folderId: 'f3', pos: 0 }],
  });
  const vm = buildViewModel({ state: s, ui: { windowId: 1 } });
  assert.deepEqual(
    vm.space.pinnedFlat.map((row) => [row.id, row.isFolder ? 'F' : 'P', row.depth]),
    [['f0', 'F', 0], ['f1', 'F', 1], ['f2', 'F', 2], ['f3', 'F', 3], ['p-deep', 'P', 4]],
  );

  // Deeper branches are still editable.
  const deepMenu = menuItems({ kind: 'folder', id: 'f3' }, { state: s, space: vm.space });
  assert.equal(deepMenu.some((i) => i.action === 'folder.newIn'), true);
  assert.equal(deepMenu.some((i) => i.label === 'Move Out of Folder'), true);
  for (let i = 4; i < 16; i++) s.folders.push(folder('f' + i, 'Depth ' + i, 'f' + (i - 1)));
  const menu = menuItems({ kind: 'folder', id: 'f15' }, { state: s, space: vm.space });
  assert.equal(menu.some(i => i.action === 'folder.newIn'), false);
  s.folders[0].open = false;
  const closed = buildViewModel({ state: s, ui: { windowId: 1 } });
  assert.ok(menuItems({ kind: 'pin', id: 'p-deep' }, { state: s, space: closed.space })
    .some(i => i.label === 'Move to Depth 0 › Depth 1 › Depth 2'));
});

test('M2.2 nested folders: collapsing an ancestor hides its descendants except the active pin, peeking under it', () => {
  const s = plainState({
    windows: { 1: 'personal' },
    folders: [folder('f0', 'Root', undefined, false), folder('f1', 'Child', 'f0')],
    pins: [
      { id: 'p1', spaceId: 'personal', url: 'https://one.example/', title: 'One', folderId: 'f1', pos: 0 },
      { id: 'p2', spaceId: 'personal', url: 'https://two.example/', title: 'Two', folderId: 'f1', pos: 1 },
    ],
    tabs: [{ id: 10, url: 'https://one.example/', title: 'One', active: true, pinnedBy: 'p1' }],
  });
  // Root closed: Child and p2 hide, but active p1 peeks directly under Root.
  const flat = V.sidebar(s, 1).pinnedFlat;
  assert.deepEqual(flat.map((x) => [x.id, x.depth]), [['f0', 0], ['p1', 1]], 'one step in, however deep it is');
  const vm = buildViewModel({ state: s, ui: { windowId: 1 } });
  assert.deepEqual(vm.space.pinnedFlat.map((x) => [x.id, x.depth]), [['f0', 0], ['p1', 1]]);
});

test('M2.2 nested folders: drag-and-drop nesting respects cycles', () => {
  const s = plainState({
    spaces: [{ id: 'a', name: 'A', emoji: '', color: '' }],
    windows: { 1: 'a' },
    folders: [
      { id: 'f-a', spaceId: 'a', name: 'A', open: true, pos: 0 },
      { id: 'f-b', spaceId: 'a', name: 'B', open: true, pos: 0, parentId: 'f-a' },
    ],
  });
  const vm = buildViewModel({ state: s, ui: { windowId: 1 } });
  // Cannot nest f-a into its own child f-b.
  assert.equal(dropTarget({ kind: 'folder', id: 'f-a' }, { zone: 'folder', folder: 'f-b' }, vm.space), null);
  // Nesting action shape.
  assert.deepEqual(dropAction({ kind: 'folder', id: 'f-b' }, { into: 'f-a' }), { name: 'folder.nest', arg: { folder: 'f-b', parent: 'f-a', before: null } });
});
