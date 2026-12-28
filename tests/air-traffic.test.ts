import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchAirTrafficRule, normalizePattern, patternMatchesUrl } from '../extension/shared/air-traffic.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { plainState } from './ui/plain-state.ts';

test('M2.6 Link Rules: exact host, wildcard subdomain, and path-prefix matching', () => {
  assert.equal(normalizePattern('https://Linear.App/'), 'linear.app');
  assert.equal(normalizePattern('*.Figma.com'), '*.figma.com');
  assert.equal(normalizePattern('github.com/my-org/*'), 'github.com/my-org/*');
  assert.equal(normalizePattern('not a domain'), null);
  assert.equal(normalizePattern('localhost'), null);

  assert.equal(patternMatchesUrl('linear.app', 'https://linear.app/inbox'), true);
  assert.equal(patternMatchesUrl('linear.app', 'https://sub.linear.app/inbox'), false);
  assert.equal(patternMatchesUrl('*.figma.com', 'https://www.figma.com/file/123'), true);
  assert.equal(patternMatchesUrl('*.figma.com', 'https://figma.com/'), true);
  assert.equal(patternMatchesUrl('github.com/my-org/*', 'https://github.com/my-org/repo/pull/1'), true);
  assert.equal(patternMatchesUrl('github.com/my-org/*', 'https://github.com/other-org/repo'), false);

  const rules = [
    { id: 'r1', pattern: 'github.com/my-org/*', spaceId: 'work', enabled: true, order: 0 },
    { id: 'r2', pattern: 'github.com', spaceId: 'personal', enabled: true, order: 1 },
    { id: 'r3', pattern: '*.figma.com', spaceId: 'design', enabled: false, order: 2 },
  ];
  const valid = new Set(['personal', 'work', 'design']);
  assert.equal(matchAirTrafficRule('https://github.com/my-org/app', rules, valid)?.spaceId, 'work', 'the more exact rule wins');
  assert.equal(matchAirTrafficRule('https://github.com/torvalds/linux', rules, valid)?.spaceId, 'personal');
  assert.equal(matchAirTrafficRule('https://www.figma.com/file/1', rules, valid), null, 'disabled rule skipped');
  assert.equal(matchAirTrafficRule('https://github.com/my-org/app', rules, new Set(['personal']))?.spaceId, 'personal', 'deleted target space skipped');
});

test('Link Rules: the most exact rule wins, whatever their order', () => {
  const rules = [
    { id: 'wide', pattern: '*.google.com', spaceId: 'work', order: 0 },
    { id: 'docs', pattern: 'docs.google.com', spaceId: 'personal', order: 1 },
    { id: 'deep', pattern: '*.corp.google.com', spaceId: 'design', order: 2 },
    { id: 'gh', pattern: 'github.com', spaceId: 'personal', order: 3 },
    { id: 'org', pattern: 'github.com/my-org', spaceId: 'work', order: 4 },
    { id: 'repo', pattern: 'github.com/my-org/app/*', spaceId: 'design', order: 5 },
  ];
  const wins = (url: string, from = rules) => matchAirTrafficRule(url, from)?.id;
  assert.equal(wins('https://docs.google.com/d/1'), 'docs', 'a host whole before a wildcard made first');
  assert.equal(wins('https://mail.google.com/'), 'wide');
  assert.equal(wins('https://x.corp.google.com/'), 'deep', 'the longer base');
  assert.equal(wins('https://github.com/my-org/app/pull/1'), 'repo', 'the longer path');
  assert.equal(wins('https://github.com/my-org/other'), 'org');
  assert.equal(wins('https://github.com/torvalds'), 'gh');
  const off = rules.map((r) => (r.id === 'docs' ? { ...r, enabled: false } : r));
  assert.equal(wins('https://docs.google.com/d/1', off), 'wide', 'one turned off never wins');
  // As exact as each other: the first in their order.
  assert.equal(wins('https://a.example/x/y', [{ id: 'b', pattern: 'a.example/x/*', spaceId: 'work', order: 1 }, { id: 'a', pattern: 'a.example/x', spaceId: 'work', order: 0 }]), 'a');
});

// What the library does with a rule (kept, routing newTab, dropped with its space) is margin-core's, spec'd by
// tests/fixtures/library/cases/recorded-air-traffic.json.
test('M2.6 Link Rules: the 1-click context menu entry builds the addAirTrafficRule request', () => {
  const s = plainState({ windows: { 1: 'personal' }, tabs: [{ id: 9, url: 'https://stripe.com/docs', title: 'Stripe', active: true }] });
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 9 } });
  const menu = menuItems({ kind: 'tab', id: 9 }, { state: s, space: vm.space });
  const entry = menu.find((i) => i.action === 'linkRules.addHost');
  assert.equal(entry?.label, 'Always Open stripe.com in This Space');
  assert.equal(checkAction('linkRules.addHost', 9, contextFromState(s)).ok, true);
  assert.deepEqual(requestFor('linkRules.addHost', 9, { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'addAirTrafficRule', payload: { pattern: 'stripe.com', spaceId: 'personal' } });
});
