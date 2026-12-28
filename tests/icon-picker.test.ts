// The icons a space or a folder can have (ui/icon-picker/icons.ts, ui/icon-text.ts): every one offered is one whole
// character the library keeps, with a name; what's typed finds them; a field holds one. The panel in the browsers:
// tests/theme/space-editor.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findIcons, iconGroups } from '../app/shared/ui/icon-picker/icons.ts';
import { ICON_MAX, iconsIn, isEmoji, oneIcon } from '../app/shared/ui/icon-text.ts';
import { checkAction, contextFromState } from '../app/shared/ui/actions.ts';

test('every icon offered: one whole character, named, once in its group; an emoji every Mac draws as one, a symbol as text', () => {
  const groups = iconGroups();
  assert.ok(groups.flatMap((g) => g.icons).length > 1200);
  assert.equal(new Set(groups.map((g) => g.id)).size, groups.length);
  const ctx = contextFromState({ folders: [{ id: 'f' }] });
  for (const g of groups) {
    assert.equal(new Set(g.icons.map((i) => i.icon)).size, g.icons.length, `${g.name}: each once`);
    for (const i of g.icons) {
      assert.deepEqual(iconsIn(i.icon), [i.icon], `${i.icon} ${i.name}: one character`);
      assert.ok(i.name && i.icon.length <= ICON_MAX, i.name);
      assert.equal(isEmoji(i.icon), g.id !== 'symbols', `${i.icon} ${i.name}`);
      if (g.id !== 'symbols') assert.match(i.icon, /^\p{RGI_Emoji}$/v, `${i.icon} ${i.name}`);
      assert.equal(checkAction('folder.setIcon', { folder: 'f', emoji: i.icon }, ctx).ok, true, `${i.icon} ${i.name}: Margin's action takes it`);
    }
  }
});

test('typing finds icons by the start of their words, names first, each once', () => {
  const found = (text: string) => findIcons(text).map((i) => i.icon);
  assert.equal(found('work')[0], '💼');
  assert.equal(found('WORK bri')[0], '💼', 'every word typed');
  assert.ok(found('money').includes('💰') && found('house').includes('🏠'));
  assert.deepEqual(found('cote d'), ['🇨🇮'], 'accents aside');
  assert.equal(new Set(found('plane')).size, found('plane').length, 'one in two groups: once');
  assert.deepEqual([found(''), found('  '), found('qqqq')], [[], [], []]);
});

test('a field holds one icon: what\'s typed takes the place of the one there, whole', () => {
  assert.deepEqual([oneIcon('🌴🙂', '🙂'), oneIcon('🙂🌴', '🙂'), oneIcon('🙂🙂', '🙂')], ['🌴', '🌴', '🙂']);
  assert.deepEqual([oneIcon('👨‍👩‍👧‍👦'), oneIcon('🏴󠁧󠁢󠁥󠁮󠁧󠁿'), oneIcon('👩🏽‍❤️‍💋‍👨🏿')], ['👨‍👩‍👧‍👦', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '👩🏽‍❤️‍💋‍👨🏿'], 'of many parts');
  assert.deepEqual([oneIcon('Work 12'), oneIcon('A'), oneIcon(' '), oneIcon(''), oneIcon(null), oneIcon('\u0007')], ['2', 'A', '', '', '', '']);
});
