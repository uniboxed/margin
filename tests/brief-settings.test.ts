// Settings › Smart Intelligence (app/shared/ui/brief-settings.ts, docs/BRIEF.md §5): its fields from what Margin.app says, what each
// asks of the app (ids only: a key is typed in the app's own prompt, never in a page), the app host passing only that
// on, in Margin.app's own window on the Mac only, and its category drawn only there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forgetKeyPrompt, briefActivity, briefArg, calendarReply, previewReply, briefFields, briefKey, briefRequest, briefState, modelLine, isBriefField } from '../app/shared/ui/brief-settings.ts';
import { settingsFields, fieldsIn, categoryOf } from '../app/shared/ui/settings-form.ts';
import { buildViewModel, type UiState } from '../app/shared/ui/view-model.ts';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { iconFor } from '../extension/shared/view.ts';
import { smallState, W } from './ui/fixtures.ts';
import { plainState } from './ui/plain-state.ts';
import { tick } from './support/wait.ts';
import { MAC, WINDOWS } from './support/app-platform.ts';

// As ShellBrief.swift says it (margin-ffi's brief_ai.rs `backends`, `settings`).
const BACKENDS = [
  { id: 'claude-code', label: 'Claude Code', key: null, needsModel: false, small: null, large: null },
  { id: 'codex', label: 'Codex', key: null, needsModel: false, small: null, large: null },
  { id: 'anthropic', label: 'Anthropic API', key: 'anthropic', needsModel: false, small: 'claude-haiku-5-5', large: 'claude-opus-5-5' },
  { id: 'openrouter', label: 'OpenRouter', key: 'openrouter', needsModel: true, small: null, large: null },
  { id: 'local', label: 'A server on this Mac (Ollama, LM Studio)', key: null, needsModel: true, small: null, large: null },
  { id: 'on-device', label: 'On this Mac', key: null, needsModel: false, small: null, large: null },
];
const said = (settings: Record<string, unknown>, keys: Record<string, boolean> = {}, onDevice = true) => ({ type: 'briefAi', backends: BACKENDS, settings, keys, onDevice });
// (Which AI writes what is offered once something uses it: decisions/2026-12-28-settings.md. As the app will say it then.)
const withProviders = (...given: Parameters<typeof said>) => ({ ...said(...given), providers: true });
const ids = (fields: { id: string }[]) => fields.map((f) => f.id);
// The on/off switches drawn at the top of the category, master on (brief-settings.ts SMART_TOGGLES + the Features heading).
const HEAD = ['smartIntelligence', 'smartFeaturesGroup', 'smartAsk', 'smartLocal', 'smartMorning', 'smartApps', 'smartCalendar'];
const fieldsOf = (briefAi: unknown, status = {}, settings: Record<string, unknown> = {}) => fieldsIn(settingsFields(settings, { briefAi }, { status }), 'brief');

test('Settings › Smart Intelligence: nothing heard yet, it says it asks; nothing offered, no fields', () => {
  assert.deepEqual(ids(fieldsOf({})), [...HEAD, 'briefAiLoading']);
  assert.deepEqual(ids(fieldsOf(false)), []);
  assert.deepEqual(ids(fieldsOf(undefined)), []);
});

test('Settings › Smart Intelligence: the master switch off leaves only itself; every switch lives in this category', () => {
  const st = briefState(said({ small: { backend: 'anthropic' }, large: null }));
  // Master off: just the switch and a line, whatever the app offered.
  const off = fieldsOf(st, {}, { smartIntelligence: false });
  assert.deepEqual(ids(off), ['smartIntelligence', 'smartOff']);
  assert.equal(off.find((f) => f.id === 'smartIntelligence')!.checked, false);
  // Master on by default: it's checked, the Features heading and each switch follow, every switch on.
  const on = fieldsOf(st);
  assert.deepEqual(ids(on).slice(0, HEAD.length), HEAD);
  assert.ok(on.filter((f) => HEAD.includes(f.id)).every((f) => f.kind === 'group' || f.checked));
  // A switch reads false when the setting is off, true otherwise (absent is on).
  assert.equal(fieldsOf(st, {}, { smartCalendar: false }).find((f) => f.id === 'smartCalendar')!.checked, false);
  // Each switch is a Smart Intelligence field: a theme draws it here and its change is saved under this category.
  for (const id of [...HEAD, 'smartOff']) assert.equal(categoryOf(id), 'brief', id);
  assert.ok(isBriefField('smartIntelligence') && isBriefField('smartCalendar') && !isBriefField('theme'));
});

test('Settings › Smart Intelligence: a feature switched off drops its rows, in the category and the Brief page', () => {
  const st = briefState(withProviders({ small: { backend: 'anthropic' }, large: null }));
  const has = (fields: { id: string }[], id: string) => fields.some((f) => f.id === id);
  // Ask off: no chat rows. Local Brief off: Open Brief stays (the page holds the other features), Create/Group go.
  const noAsk = fieldsOf(st, {}, { smartAsk: false });
  assert.ok(!has(noAsk, 'briefChatGroup') && !has(noAsk, 'briefChatHelp'));
  assert.ok(has(noAsk, 'briefPreviewGroup') && has(noAsk, 'briefOpen') && has(noAsk, 'briefDigest'));
  const noLocal = fieldsOf(st, {}, { smartLocal: false });
  assert.ok(has(noLocal, 'briefPreviewGroup') && has(noLocal, 'briefOpen'));
  assert.ok(!has(noLocal, 'briefDigest') && !has(noLocal, 'briefPreview'));
  assert.ok(!has(noLocal, 'smartMorning') && has(noLocal, 'smartApps'), 'morning updates write the local Brief: off with it');
  assert.ok(has(noLocal, 'briefAiGroup'), 'AI providers still configurable');
  // The Brief page: each feature drops when switched off; the master off empties it; it shows no switches of its own.
  const at = 1790000000000;
  const activity = briefActivity({ enabled: true, apps: [{ name: 'Editor', at }], summaries: [] });
  const page = { space: 'work', request: 7, activity, calendar: { request: 7, status: 'ready', events: ['Mon · Lunch'] } };
  const pageFields = (settings: Record<string, unknown>) => settingsFields(settings, { briefAi: said({}) }, { briefSession: page });
  const all = pageFields({});
  assert.ok(has(all, 'briefActivityGroup') && has(all, 'briefCalendarGroup') && has(all, 'briefScheduleGroup'));
  assert.ok(!all.some((f) => HEAD.includes(f.id)), 'the page draws no switches');
  assert.ok(!has(pageFields({ smartApps: false }), 'briefActivityGroup'));
  assert.ok(!has(pageFields({ smartCalendar: false }), 'briefCalendarGroup'));
  assert.ok(!has(pageFields({ smartMorning: false }), 'briefScheduleGroup'));
  assert.ok(!has(pageFields({ smartLocal: false }), 'briefScheduleGroup'), 'none without the local Brief they write');
  assert.deepEqual(ids(pageFields({ smartIntelligence: false })), ['smartOff'], 'the page left open says why it\'s empty');
});

test('Settings › Smart Intelligence: no AI to choose while nothing uses it; a key kept from before can be removed', () => {
  const plain = fieldsOf(briefState(said({ small: { backend: 'anthropic' }, large: null })));
  assert.deepEqual(ids(plain), [...HEAD, 'briefChatGroup', 'briefChatHelp', 'briefPreviewGroup', 'briefOpen', 'briefDigest', 'briefPreview'], 'no choice that would do nothing');
  const kept = fieldsOf(briefState(said({ small: null, large: null }, { anthropic: true })));
  assert.deepEqual(ids(kept).slice(-2), ['briefAiKeys', 'briefAiForget:anthropic']);
  assert.equal(kept.at(-1)!.label, 'Remove your Anthropic API key');
  const asks = forgetKeyPrompt('anthropic', kept.at(-1)!.label);
  assert.equal(asks.id, 'forget-key:anthropic');
  assert.deepEqual(asks.actions.map((x) => [x.id, x.label]), [['remove', 'Remove'], ['cancel', 'Cancel']]);
});

test('Settings › Smart Intelligence: each tier its choice; a chosen one its model, Test, and the key it needs', () => {
  const none = fieldsOf(briefState(withProviders({ small: null, large: null })));
  assert.deepEqual(ids(none), [...HEAD, 'briefChatGroup', 'briefChatHelp', 'briefPreviewGroup', 'briefOpen', 'briefDigest', 'briefPreview', 'briefAiGroup', 'briefAiAbout', 'briefAi:small', 'briefAi:large']);
  assert.match(none.find((f) => f.id === 'briefChatHelp')!.label, /Right-click the active tab or app/);
  assert.match(none.find((f) => f.id === 'briefChatHelp')!.label, /what will be sent/);
  assert.match(none.find((f) => f.id === 'smartAsk')!.help, /web AI receives your question/);
  assert.match(none.find((f) => f.id === 'briefAiAbout')!.label, /sample question with no browsing data/);
  const small = none.find((f) => f.id === 'briefAi:small')!;
  assert.equal(small.value, 'none');
  assert.deepEqual(small.options.map((o) => o.id), ['none', ...BACKENDS.map((b) => b.id)]);
  assert.equal(small.label, 'Quick work');

  const st = briefState(withProviders({ small: { backend: 'anthropic' }, large: { backend: 'local', model: 'qwen3:32b', port: 1234 } }));
  const fields = fieldsOf(st);
  assert.deepEqual(ids(fields), [...HEAD, 'briefChatGroup', 'briefChatHelp', 'briefPreviewGroup', 'briefOpen', 'briefDigest', 'briefPreview', 'briefAiGroup', 'briefAiAbout', 'briefAi:small', 'briefAiModel:small', 'briefAiTest:small',
    'briefAi:large', 'briefAiModel:large', 'briefAiPort:large', 'briefAiTest:large', 'briefAiKeys', 'briefAiKey:anthropic']);
  const f = (id: string) => fields.find((x) => x.id === id)!;
  assert.equal(f('briefAi:small').status, 'Model: claude-haiku-5-5, the default.');
  assert.equal(f('briefAi:large').status, 'Model: qwen3:32b. On port 1234.');
  assert.equal(none.find((x) => x.id === 'briefAi:large')!.status, 'Putting your day together and writing it: a few long asks.', 'not chosen: what the tier does');
  assert.equal(f('briefAiTest:small').status, 'Add your Anthropic API key below first.');
  assert.equal(f('briefAiKey:anthropic').label, 'Add your Anthropic API key…');
  assert.ok(fields.every((x) => categoryOf(x.id) === 'brief'));

  // A key kept: Replace and Remove; one kept for a provider no tier uses is still shown (to remove it).
  const kept = fieldsOf(briefState(withProviders({ small: { backend: 'anthropic' }, large: null }, { anthropic: true, openrouter: true })));
  assert.deepEqual(ids(kept).slice(-5), ['briefAiKeys', 'briefAiKey:anthropic', 'briefAiForget:anthropic', 'briefAiKey:openrouter', 'briefAiForget:openrouter']);
  assert.equal(kept.find((x) => x.id === 'briefAiKey:anthropic')!.label, 'Replace your Anthropic API key…');
  assert.equal(kept.find((x) => x.id === 'briefAiKey:anthropic')!.status, 'Kept in your Keychain, on this Mac only.');
  assert.match(kept.find((x) => x.id === 'briefAiTest:small')!.status, /^Checks that the answer is correct/);

  // On this Mac: no model to choose; offered only where the Mac has it (unless it's the one chosen).
  const apple = fieldsOf(briefState(withProviders({ small: { backend: 'on-device' }, large: null }, {}, false)));
  assert.deepEqual(ids(apple).slice(-3), ['briefAi:small', 'briefAiTest:small', 'briefAi:large']);
  assert.ok(apple.find((x) => x.id === 'briefAi:small')!.options.some((o) => o.id === 'on-device'));
  assert.ok(!apple.find((x) => x.id === 'briefAi:large')!.options.some((o) => o.id === 'on-device'));

  // A Test's answer, on its line.
  const tested = fieldsOf(st, { 'briefAiTest:small': { text: 'Anthropic API didn’t accept the key.', error: true } });
  assert.deepEqual([tested.find((x) => x.id === 'briefAiTest:small')!.status, tested.find((x) => x.id === 'briefAiTest:small')!.error], ['Anthropic API didn’t accept the key.', true]);
});

test('Settings › Smart Intelligence: what the app says is checked; read twice, the same', () => {
  const odd = briefState({
    backends: [...BACKENDS, { id: '../x', label: 'bad' }, { id: 'evil', label: 'Ev‮il'.repeat(30), key: 'evil', small: 'a b' }],
    settings: { small: { backend: 'nope' }, large: { backend: 'codex', model: 'bad model', port: 99999 }, extra: { backend: 'codex' } },
    keys: { anthropic: 'yes', evil: true }, onDevice: 'true',
  });
  assert.deepEqual(odd.backends.map((b) => b.id), [...BACKENDS.map((b) => b.id), 'evil']);
  const evil = odd.backends.at(-1)!;
  assert.ok(evil.label.length <= 60 && !evil.label.includes('‮') && evil.small === '');
  assert.deepEqual(odd.settings, { small: null, large: { backend: 'codex', model: '', port: null } });
  assert.deepEqual(odd.keys, { anthropic: false, openrouter: false, evil: true });
  assert.equal(odd.onDevice, false);
  assert.deepEqual(briefState(odd), odd, 'kept as checked, read again the same');
  assert.equal(modelLine(odd.backends[0], { backend: 'claude-code', model: '', port: null }, 'large'), 'Claude Code’s own model, with your sign-in on this Mac.');
  assert.equal(modelLine(odd.backends[3], { backend: 'openrouter', model: '', port: null }, 'small'), 'Choose the model to use.');
});

test('Settings › Smart Intelligence: what each field asks of the app, ids only', () => {
  assert.deepEqual(briefRequest('briefAi:small', 'codex'), { name: 'brief.ai.set', arg: { tier: 'small', backend: 'codex' } });
  assert.deepEqual(briefRequest('briefAi:large', 'none'), { name: 'brief.ai.set', arg: { tier: 'large', backend: null } });
  assert.equal(briefRequest('briefAi:medium', 'codex'), null);
  assert.equal(briefRequest('briefAi:small', 'Codex!'), null);
  assert.deepEqual(briefRequest('briefAiModel:small'), { name: 'brief.ai.ask', arg: { tier: 'small', what: 'model' } });
  assert.deepEqual(briefRequest('briefAiPort:large'), { name: 'brief.ai.ask', arg: { tier: 'large', what: 'port' } });
  assert.deepEqual(briefRequest('briefAiTest:large'), { name: 'brief.ai.test', arg: { tier: 'large' } });
  assert.deepEqual(briefRequest('briefAiKey:anthropic'), { name: 'brief.ai.ask', arg: { backend: 'anthropic', what: 'key' } });
  assert.deepEqual(briefRequest('briefAiForget:anthropic'), { name: 'brief.ai.forget', arg: { backend: 'anthropic' } });
  assert.equal(briefRequest('briefAiKey:../x'), null);
  assert.ok(isBriefField('briefAiTest:small') && !isBriefField('theme'));
  assert.ok(briefKey('briefAiTest:small') && briefKey('briefAiKey:anthropic') && briefKey('briefAi:large') && !briefKey('briefAiForget:x') && !briefKey('storeTry:dusk') && !briefKey('briefAiKey:../x'));
  // What may go to the app: never a key or a model's name typed in a page.
  assert.deepEqual(briefArg('brief.ai.ask', { backend: 'anthropic', what: 'key', key: 'sk-secret' }), { backend: 'anthropic', what: 'key' });
  assert.deepEqual(briefArg('brief.ai.set', { tier: 'small', backend: 'openrouter', model: 'x' }), { tier: 'small', backend: 'openrouter' });
  assert.equal(briefArg('brief.ai.set', { tier: 'small' }), null);
  assert.equal(briefArg('brief.ai.ask', { tier: 'small', what: 'url' }), null);
  assert.equal(briefArg('brief.ai.other', {}), null);
});

test('the Settings page: Brief is a category only in Margin.app\'s own window on the Mac', () => {
  const state = smallState();
  const vm = (ui: UiState, features: Record<string, unknown>) => buildViewModel({ state, ui: { windowId: W, launcherPage: true, settingsPage: true, settingsNav: true, ...ui }, platform: { browser: 'safari', os: 'mac', features } });
  const app = vm({ settingsCategory: 'brief' }, { briefAi: briefState(said({ small: null, large: null })) });
  assert.deepEqual(app.settingsTab!.categories.map((c) => c.id), ['appearance', 'tabs', 'browsing', 'keyboard', 'brief']);
  assert.equal(app.settingsTab!.current.id, 'brief');
  assert.ok(app.settingsTab!.current.isBrief);
  assert.deepEqual(ids(app.settingsForm!.fields), [...HEAD, 'briefChatGroup', 'briefChatHelp', 'briefPreviewGroup', 'briefOpen', 'briefDigest', 'briefPreview']);
  const safari = vm({ settingsCategory: 'brief' }, { briefAi: false });
  assert.ok(!safari.settingsTab!.categories.some((c) => c.id === 'brief'));
  assert.equal(safari.settingsTab!.current.id, 'appearance');
});

test('Ask in the active row\'s menu: with Smart Intelligence and Ask on only', () => {
  const s = plainState({ tabs: [{ id: 2, index: 0, url: 'https://example.com', title: 'Example', active: true }] });
  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 2 } });
  const asks = (settings: Record<string, unknown>, features: Record<string, unknown> | null = { briefAi: {} }) =>
    menuItems({ kind: 'tab', id: 2 }, { state: { ...s, settings: { ...s.settings, ...settings } }, space: vm.space, features }).some((i) => i.action === 'tab.ask');
  assert.ok(asks({}));
  assert.ok(!asks({ smartAsk: false }) && !asks({ smartIntelligence: false }) && asks({ smartLocal: false }));
  assert.ok(!asks({}, null), 'Margin.app on the Mac only');
});

test('the Brief page: its own address and icon, never offered from another space', () => {
  const s = smallState();
  const address = (ui: UiState) => buildViewModel({ state: s, ui: { windowId: W, launcherPage: true, appWindow: true, ...ui }, platform: { browser: 'safari', os: 'mac', features: { briefAi: {} } } }).localAddress;
  assert.equal(address({ briefPage: true }), 'margin://brief');
  assert.equal(address({ settingsPage: true }), 'margin://settings');
  assert.equal(address({}), 'margin://newtab');
  const icon = iconFor(plainState({}), { url: 'margin://brief' });
  assert.match(icon, /^data:image\/svg\+xml;base64,/);
  assert.notEqual(icon, iconFor(plainState({}), { url: 'margin://settings' }));
});

test('the app host: Brief\'s requests in Margin.app\'s window on the Mac only, checked; what the app says kept', async () => {
  const posts: Record<string, any>[] = [];
  const got: any[] = [];
  const hello = { windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', host: 'app-window', platform: MAC, state: null, windows: [], theme: null, themes: [] };
  const host = createAppHost({ hello, post: async (op: string, body: Record<string, any> = {}) => { posts.push({ op, ...body }); return null; }, onMessage: (m) => got.push(m) });
  const told = (): any => (host.platform.features as any).briefAi;
  assert.deepEqual(told(), {}, 'offered, nothing told yet');
  assert.equal(host.perform('intelligence.open', { tabId: 14, question: 'untrusted', page: true }), true);
  assert.equal(host.perform('intelligence.open', { tabId: 'wrong' }), false);
  assert.equal(host.perform('brief.ai.open'), true);
  assert.equal(host.perform('brief.ai.set', { tier: 'small', backend: 'anthropic' }), true);
  assert.equal(host.perform('brief.ai.ask', { backend: 'anthropic', what: 'key', key: 'sk-not-sent' }), true);
  assert.equal(host.perform('brief.ai.test', { tier: 'huge' }), false);
  assert.equal(host.perform('brief.ai.forget', { backend: '../x' }), false);
  // (Remove your … key: only on its prompt's Remove.)
  host.perform('prompt', { id: 'forget-key:anthropic', action: 'cancel' });
  host.perform('prompt', { id: 'forget-key:../x', action: 'remove' });
  host.perform('prompt', { id: 'forget-key:anthropic', action: 'remove' });
  // A shortcut field records: the app lets its own keys go meanwhile.
  assert.deepEqual([host.perform('keys.recording', { on: true }), host.perform('keys.recording', {}), host.perform('keys.recording', { on: false, extra: 1 })], [true, false, true]);
  await tick();
  assert.deepEqual(posts.filter((p) => p.op === 'perform').map((p) => [p.name, p.arg]), [
    ['intelligence.open', { tabId: 14 }], ['brief.ai.open', {}], ['brief.ai.set', { tier: 'small', backend: 'anthropic' }], ['brief.ai.ask', { backend: 'anthropic', what: 'key' }],
    ['brief.ai.forget', { backend: 'anthropic' }], ['keys.recording', { on: true }], ['keys.recording', { on: false }],
  ]);
  assert.ok(!JSON.stringify(posts).includes('sk-not-sent'), 'a key never goes from the page');
  host.receive(said({ small: { backend: 'anthropic' }, large: null }, { anthropic: true }));
  assert.equal(told().settings.small.backend, 'anthropic');
  assert.equal(told().keys.anthropic, true);
  host.receive({ type: 'briefAiResult', key: 'briefAiTest:small', ok: true, message: 'It answered.' });
  assert.equal(got.at(-1).type, 'briefAiResult', 'the overlay puts it on its line');
  host.destroy();
  // A browser's overlay, or Margin's window on Windows: no Brief settings.
  for (const other of [{ ...hello, host: undefined }, { ...hello, platform: WINDOWS }]) {
    const h = createAppHost({ hello: other, post: async () => null });
    assert.equal((h.platform.features as any).briefAi, false);
    assert.equal(h.perform('brief.ai.open'), false);
    assert.equal(h.perform('intelligence.open', { tabId: 14 }), false);
    h.receive(said({ small: { backend: 'codex' }, large: null }));
    assert.equal((h.platform.features as any).briefAi, false);
    h.destroy();
  }
});

test('a preview belongs to one space and accepts only the matching pending reply', () => {
  const pending = { request: 11, space: 'a', mode: 'pending' as const, groups: [] };
  const reply = { request: 11, space: 'a', mode: 'grouped', groups: [
    { topic: 'Orchard', tabs: [{ id: 't-a', title: 'Harvest' }, { id: 't-b', title: 'Calendar' }, { id: '../x', title: 'Bad' }] },
    { topic: 'Duplicate', tabs: [{ id: 't-a', title: 'Repeated' }] },
  ] };
  assert.deepEqual(briefArg('brief.preview', { ...reply, prompt: 'ignored' }), { request: 11, space: 'a' });
  assert.equal(briefArg('brief.preview', { space: '', request: 11 }), null);
  assert.equal(previewReply(null, reply), null);
  assert.equal(previewReply(pending, { ...reply, request: 10 }), null);
  assert.equal(previewReply(pending, { ...reply, space: 'b' }), null);
  const done = previewReply(pending, reply)!;
  assert.equal(previewReply(done, reply), null);
  const fields = fieldsIn(settingsFields({}, { briefAi: said({}) }, { briefPreview: done }), 'brief');
  assert.deepEqual(ids(fields), [...HEAD, 'briefChatGroup', 'briefChatHelp', 'briefPreviewGroup', 'briefOpen', 'briefDigest', 'briefPreview', 'briefTopic:0', 'briefTab:t-a', 'briefTab:t-b']);
  assert.equal(fields.find((x) => x.id === 'briefTopic:0')!.label, 'Orchard');
  assert.equal(fields.find((x) => x.id === 'briefTab:t-a')!.label, 'Harvest');
  assert.equal(previewReply(pending, { ...reply, mode: 'unexpected' })!.mode, 'error');
  assert.ok(!fieldsOf(said({}, {}, false)).some((f) => f.id === 'briefPreview'));
});

test('local Brief uses checked activity for the recap and passes only a source id for opening', () => {
  const pending = { request: 15, space: 'b', mode: 'pending' as const, groups: [], digest: true };
  const id = 'b-' + '1'.repeat(64);
  const recent = { id, title: 'Library hours', at: 1790000000000, visits: 0, kept: true };
  const earlier = { ...recent, id: 'b-' + '2'.repeat(64), title: 'Library reading list', visits: 3, at: recent.at - 1000, kept: false };
  const reply = { request: 15, space: 'b', mode: 'grouped', groups: [{ topic: 'Library', tabs: [
    earlier, recent, { ...recent, id: 't-x' }, { ...recent, id: 'b-' + '3'.repeat(64), visits: -1 },
    { ...recent, id: 'b-' + '4'.repeat(64), at: Infinity }, { ...earlier, visits: 99 },
  ] }] };
  const done = previewReply(pending, reply)!;
  const fields = fieldsIn(settingsFields({}, { briefAi: said({}) }, { briefPreview: done }), 'brief');
  const summary = fields.find((f) => f.id === 'briefSummary')!.label;
  assert.match(summary, /2 recent pages · 3 recorded visits/);
  assert.match(summary, /2 pages share the topic “Library”/);
  assert.match(summary, /You visited “Library reading list” 3 times/);
  assert.match(summary, /most recent page was “Library hours”/);
  assert.match(fields.find((f) => f.id === 'briefTab:15:0')!.status, /^History · .* · 3 visits$/);
  const request = { request: 15, space: 'b', source: id };
  assert.deepEqual(briefArg('brief.source', { ...request, url: 'https://ignored.test', title: 'unused' }), request);
  assert.equal(briefArg('brief.source', { ...request, source: 'https://ignored.test' }), null);
  assert.equal(previewReply(done, { ...request, request: 14, type: 'briefSourceFailed' }), null);
  const changed = previewReply(done, { ...request, type: 'briefSourceFailed' })!;
  assert.equal(changed.mode, 'changed');
  assert.deepEqual(changed.groups, []);
  assert.ok(fieldsOf(said({}, {}, false)).some((f) => f.id === 'briefDigest' && f.status.includes('without AI grouping')));
});

test('Brief controls discard extra payloads and calendar events belong to one page visit', () => {
  const request = { space: 'work', request: 42 };
  assert.deepEqual(briefArg('brief.page', { ...request, enable: true }), request);
  assert.deepEqual(briefArg('brief.calendar', { ...request, notes: 'private' }), request);
  assert.equal(briefArg('brief.morning', { ...request, enable: 1 }), null);
  assert.deepEqual(briefArg('brief.morning', { ...request, enable: false }), { ...request, enable: false });
  const current = { ...request, calendar: { request: 43, status: 'pending', events: [] } };
  const event = { title: 'Lunch', start: 1790000000000, allDay: true, notes: 'private' };
  const msg = { space: 'work', request: 43, calendar: { status: 'ready', events: Array(9).fill(event) } };
  assert.equal(calendarReply(current, { ...msg, space: 'home' }), null);
  assert.equal(calendarReply(current, { ...msg, request: 42 }), null);
  const updated = calendarReply(current, msg)!;
  assert.equal(updated.calendar!.events.length, 8);
  assert.match(updated.calendar!.events[0], /All day · Lunch/);
  assert.ok(!JSON.stringify(updated).includes('private'));
  assert.equal(calendarReply(updated, msg), null);
  assert.equal(calendarReply(request, msg), null);
  const fields = settingsFields({}, { briefAi: said({}) }, { briefSession: updated });
  assert.ok(fields.some((f) => f.label === 'Hide calendar'));
  assert.ok(!fields.some((f) => f.id.startsWith('briefAi')));
});

test('Brief app recap accepts only bounded labels and valid times, with separate consent for app names', () => {
  const page = { space: 'work', request: 42 };
  assert.equal(briefArg('brief.activity', { ...page, action: 'save', text: 'unexpected' }), null);
  for (const action of ['enable', 'disable', 'clear', 'remember', 'forget', 'retry']) {
    assert.deepEqual(briefArg('brief.activity', { ...page, action, title: 'unexpected' }), { ...page, action });
  }
  const at = 1790000000000;
  const apps = [{ name: 'Editor', at }, { name: 'Bad', at: Infinity }];
  const summaries = [{ title: 'One', text: 'A sample summary.', at }, { title: 'Bad', text: {}, at }];
  assert.deepEqual(briefActivity({ apps }).apps, []);
  const activity = briefActivity({ enabled: true, apps, summaries });
  assert.equal(activity.apps.length, 1);
  assert.equal(activity.summaries.length, 1);
  assert.match(activity.summaries[0], /One .*A sample summary/);
  assert.equal(briefActivity({ summaries: Array(20).fill(summaries[0]) }).summaries.length, 8);
  const fields = settingsFields({}, { briefAi: said({}) }, { briefSession: { ...page, activity } });
  assert.ok(fields.some((f) => f.label === 'Stop and clear app activity'));
  assert.ok(fields.some((f) => f.id === 'briefAppRecap' && f.label.includes('Editor')));
  assert.ok(fields.some((f) => f.id === 'briefSaved:0' && f.label.includes('A sample summary')));
});

test('Brief links shared words and nearby app times only to the current space and page', () => {
  const at = 1790000000000;
  const activity = briefActivity({
    enabled: true, remembered: true, apps: [{ name: 'Editor', at }, { name: 'Old app', at: at - 901_000 }],
    summaries: [
      { title: 'Notes', text: 'The Orchard launch is tomorrow.', at },
      { title: 'Calendar', text: 'Orchard party.', at },
    ],
  });
  const page = { space: 'work', request: 2, activity };
  const preview = previewReply({ request: 3, space: 'work', page: 2, digest: true, mode: 'pending', groups: [] }, {
    request: 3, space: 'work', mode: 'local', groups: [{ topic: 'Recent', tabs: [
      { id: 'b-' + '1'.repeat(64), title: 'Orchard launch details', at, visits: 1, kept: false },
    ] }],
  })!;
  function fields(space: string, request: number) {
    return settingsFields({}, { briefAi: said({}) }, { briefSession: page, briefPreview: { ...preview, space, page: request } });
  }
  const rows = fields('work', 2);
  const related = rows.filter((f) => f.id.startsWith('briefRelated:'));
  assert.equal(related.length, 2);
  assert.match(related[0].label, /Notes.*Orchard launch details.*orchard, launch/);
  assert.match(related[1].label, /Within 15 minutes.*Editor.*Orchard launch details/);
  assert.ok(rows.some((f) => f.label === 'Keep only until quit'));
  assert.ok(related.every((f) => isBriefField(f.id)));
  assert.ok(!fields('home', 2).some((f) => f.id.startsWith('briefRelated')));
  assert.ok(!fields('work', 1).some((f) => f.id.startsWith('briefRelated')));
  const broken = briefActivity({ storageError: true, remembered: 'yes' });
  assert.equal(broken.remembered, false);
  assert.ok(settingsFields({}, { briefAi: said({}) }, { briefSession: { ...page, activity: broken } })
    .some((f) => f.id === 'briefMemory' && f.error));
});
