// Settings › Smart Intelligence (docs/BRIEF.md §5 "The AI backends"): where the Brief's AI answers come from, one choice per tier
// (quick work, and writing the Brief), in Margin.app's own window on the Mac (`features.briefAi`: what the app last
// said, `{ backends, settings, keys, onDevice }`, app/platforms/macos/shell/ShellBrief.swift; `{}` until it has).
// Choosing, a model's name, a port and each key are the app's to ask for: a key is typed in the app's own prompt and
// kept in the Keychain, never in a page. Every word here is Margin's; what the app says is checked and capped. Pure:
// runs in Node.

export const BRIEF_TIERS = Object.freeze(['small', 'large'] as const);
export type BriefTier = typeof BRIEF_TIERS[number];
const TIER_NAMES: Record<BriefTier, { label: string, help: string }> = {
  small: { label: 'Quick work', help: 'Sorting what comes in, labels and short summaries: many small asks.' },
  large: { label: 'Writing the Brief', help: 'Putting your day together and writing it: a few long asks.' },
};

// Its fields' ids: a tier's choice, Choose the model…, Choose the port…, Test; a provider's key added and removed.
export const BRIEF_CHOOSE = 'briefAi:';
export const BRIEF_MODEL = 'briefAiModel:';
export const BRIEF_PORT = 'briefAiPort:';
export const BRIEF_TEST = 'briefAiTest:';
export const BRIEF_KEY = 'briefAiKey:';
export const BRIEF_FORGET = 'briefAiForget:';
export const BRIEF_TAB = 'briefTab:';
const BRIEF_FIELDS = new Set(['briefMemoryGroup', 'briefMemory', 'briefRelatedGroup', 'briefActivityGroup', 'briefApps', 'briefAppRecap', 'briefSavedGroup', 'briefClearSaved', 'briefChatGroup', 'briefChatHelp', 'briefOpen', 'briefMorning', 'briefCalendar', 'briefScheduleGroup', 'briefCalendarGroup', 'briefDigest', 'briefSummary', 'briefPreview', 'briefPreviewGroup', 'briefAiGroup', 'briefAiAbout', 'briefAiLoading', 'briefAiKeys']);
const BRIEF_PREFIXES = [BRIEF_TAB, 'briefRelated:', 'briefSaved:', 'briefTopic:', 'briefStory:', 'briefEvent:', BRIEF_CHOOSE, BRIEF_MODEL, BRIEF_PORT, BRIEF_TEST, BRIEF_KEY, BRIEF_FORGET];
export const NOT_CHOSEN = 'none';

// The on/off switches (docs/BRIEF.md §7): a master for all of Smart Intelligence, then one per feature. Each is a plain
// kept setting — settings-form.ts saves a toggle as `{ [id]: boolean }` and app_settings.rs keeps it; absent means on,
// so what the app does by default stays on until the person turns it off. The app reads the same keys on the Mac
// (ShellBrief.swift, BriefMorning.swift, ShellAsk.swift) to refuse a feature that's off; here they decide which rows to
// draw. The master off hides every other row and, in the app, stops all of it.
export const SMART_ON = 'smartIntelligence';
export const SMART_ASK = 'smartAsk';
export const SMART_LOCAL = 'smartLocal';
export const SMART_MORNING = 'smartMorning';
export const SMART_APPS = 'smartApps';
export const SMART_CALENDAR = 'smartCalendar';
export const SMART_TOGGLES = Object.freeze([SMART_ON, SMART_ASK, SMART_LOCAL, SMART_MORNING, SMART_APPS, SMART_CALENDAR] as const);
const SMART_SET = new Set<string>([...SMART_TOGGLES, 'smartFeaturesGroup', 'smartOff']);

export type SmartState = { on: boolean, ask: boolean, local: boolean, morning: boolean, apps: boolean, calendar: boolean };

/** The switches as the kept settings hold them: a missing one is on (the app's default). Morning updates write the local
 *  Brief, so they're off with it (Shell.smartEnabled says the same). */
export function smartState(settings: unknown): SmartState {
  const s = settings && typeof settings === 'object' ? settings as Record<string, unknown> : {};
  const on = (key: string) => s[key] !== false;
  return { on: on(SMART_ON), ask: on(SMART_ASK), local: on(SMART_LOCAL), morning: on(SMART_MORNING) && on(SMART_LOCAL), apps: on(SMART_APPS), calendar: on(SMART_CALENDAR) };
}

/** Whether a Settings field is Settings › Smart Intelligence's. */
export const isBriefField = (id: string) => BRIEF_FIELDS.has(id) || SMART_SET.has(id) || BRIEF_PREFIXES.some((p) => id.startsWith(p));

const BACKEND_ID = /^[a-z][a-z-]{1,19}$/;
const MODEL = /^[A-Za-z0-9._:/@-]{1,100}$/;
const INVISIBLE = /[\u0000-\u001f\u007f؜​-‏‪-‮⁠-⁩﻿]/g;
const words = (v: unknown, max: number) => { const t = String(v ?? '').replace(INVISIBLE, '').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const model = (v: unknown) => (typeof v === 'string' && MODEL.test(v) ? v : '');

export type BriefBackend = { id: string, label: string, key: boolean, needsModel: boolean, small: string, large: string };
export type BriefChoice = { backend: string, model: string, port: number | null };
export type BriefState = { loaded: boolean, backends: BriefBackend[], settings: Record<BriefTier, BriefChoice | null>, keys: Record<string, boolean>, onDevice: boolean, providers: boolean };

/**
 * What the app said (`briefAi`), checked: unknown backends and choices of them left out. `providers`: something uses the
 * AI chosen for each task. Nothing does yet (the Brief and Ask use Apple's model alone), so the app says no and
 * Settings draws no choice, no test and no key (decisions/2026-12-28-settings.md); the rows wait here for the one that will.
 */
export function briefState(said: unknown): BriefState {
  const s = said && typeof said === 'object' ? said as Record<string, any> : {};
  const backends: BriefBackend[] = (Array.isArray(s.backends) ? s.backends : []).slice(0, 20)
    .filter((b: any) => b && typeof b.id === 'string' && BACKEND_ID.test(b.id))
    .map((b: any) => ({ id: b.id, label: words(b.label, 60) || b.id, key: typeof b.key === 'string' || b.key === true, needsModel: b.needsModel === true, small: model(b.small), large: model(b.large) }));
  const known = (id: unknown) => backends.some((b) => b.id === id);
  const choice = (c: any): BriefChoice | null => (c && typeof c === 'object' && known(c.backend)
    ? { backend: c.backend, model: model(c.model), port: Number.isInteger(c.port) && c.port > 0 && c.port < 65536 ? c.port : null } : null);
  const settings = s.settings && typeof s.settings === 'object' ? s.settings : {};
  const keys: Record<string, boolean> = {};
  for (const b of backends) if (b.key) keys[b.id] = s.keys?.[b.id] === true;
  return { loaded: Array.isArray(s.backends), backends, settings: { small: choice(settings.small), large: choice(settings.large) }, keys, onDevice: s.onDevice === true, providers: s.providers === true };
}

/** What the model line says for a tier's choice. */
export function modelLine(b: BriefBackend, c: BriefChoice, tier: BriefTier): string {
  const port = b.id === 'local' ? ` On port ${c.port ?? 11434}.` : '';
  if (c.model) return `Model: ${c.model}.${port}`;
  if (b.id === 'on-device') return 'Apple’s model on this Mac: what the Brief reads stays on it.';
  if (b[tier]) return `Model: ${b[tier]}, the default.${port}`;
  if (b.needsModel) return `Choose the model to use.${port}`;
  return `${b.label}’s own model, with your sign-in on this Mac.`;
}

const SOURCE_ID = /^b-[a-f0-9]{64}$/;
const PREVIEW_LINES = {
  local: 'Recent activity on this Mac.',
  pending: 'Grouping titles on this Mac…',
  empty: 'No recent web tabs in this space. Try again after visiting a few pages.',
  single: 'Only one recent tab in this space. Visit another page to try grouping.',
  grouped: 'Choose a tab below to open it. Your tabs stay in their original order.',
  recent: 'No clear groups found. Here are your recent tabs.',
  failed: 'Apple’s model couldn’t group these titles. Here are your recent tabs.',
  changed: 'The tabs in this space changed. Try again.',
  busy: 'A preview is already running. Try again in a moment.',
  error: 'Margin couldn’t prepare a preview. Try again.',
};
type Source = { id: string, title: string, activity?: { at: number, visits: number, kept: boolean } };
type PreviewGroup = { topic: string, tabs: Source[], summary?: string, citations?: number[] };
export type BriefPage = {
  space: string, request: number, enabled?: boolean, elsewhere?: boolean, running?: boolean, changed?: boolean, error?: boolean,
  activity?: {
    enabled: boolean, remembered: boolean, storageError: boolean, unreadable: boolean, apps: string[], summaries: string[],
    shown: { name: string, at: number }[], saved: { title: string, text: string }[],
  },
  at?: number, calendar?: { request: number, status: string, events: string[] },
};
export type BriefPreview = { request: number, space: string, digest?: boolean, page?: number, automatic?: boolean, mode: keyof typeof PREVIEW_LINES, groups: PreviewGroup[] };

const DIGEST_LINES: Record<BriefPreview['mode'], string> = {
  ...PREVIEW_LINES,
  pending: 'Preparing your Brief on this Mac…',
  empty: 'No recent web pages in this space.',
  single: 'One recent page in this space.',
  grouped: 'Topics with more repeat visits appear first. Choose a source to open it.',
  recent: 'No clear topics found. Pages are listed by recency.',
  failed: 'Apple’s model couldn’t group the titles. Your activity is still available below.',
  changed: 'A source changed or is no longer available. Create a new Brief to refresh it.',
  local: 'Showing recent activity without AI grouping.',
};

// Facts come only from the checked records in the window, including when the model is unavailable.
function recap(preview: BriefPreview): string {
  const pages = preview.groups.flatMap((g) => g.tabs)
    .flatMap((p) => p.activity ? [{ title: p.title, ...p.activity }] : [])
    .sort((a, b) => b.at - a.at);
  if (!pages.length) return '';
  const visits = pages.reduce((sum, p) => sum + p.visits, 0);
  const top = pages.reduce((a, b) => a.visits >= b.visits ? a : b);
  const lead = `Last 72 hours · ${pages.length} recent ${pages.length === 1 ? 'page' : 'pages'} · ${visits} recorded ${visits === 1 ? 'visit' : 'visits'}.`;
  const first = preview.groups[0];
  const topic = preview.mode === 'grouped' ? ` ${first.tabs.length} pages share the topic “${first.topic}”.` : '';
  const focus = top.visits > 1 ? ` You visited “${top.title}” ${top.visits} times.` : '';
  const latest = pages[0] !== top || !focus ? ` Your most recent page was “${pages[0].title}”.` : '';
  return lead + topic + focus + latest;
}

function sourceLine({ at, visits, kept }: NonNullable<Source['activity']>): string {
  const when = new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const count = visits ? ` · ${visits} ${visits === 1 ? 'visit' : 'visits'}` : '';
  return `${kept ? 'Tab' : 'History'} · ${when}${count}`;
}

// Theme action ids fit 64 characters. Keep the full source fingerprint inside the request's data.
export const sourceButton = (request: number, index: number) => `${BRIEF_TAB}${request}:${index}`;

/** Accept one reply for the visible request. Tab buttons use library ids only. */
export function previewReply(current: BriefPreview | null | undefined, msg: any): BriefPreview | null {
  if (!current || msg.request !== current.request || msg.space !== current.space) return null;
  if (msg.type === 'briefSourceFailed' && current.digest && current.groups.length) return { ...current, mode: 'changed', groups: [] };
  if (current.mode !== 'pending') return null;
  const mode = typeof msg.mode === 'string' && msg.mode !== 'pending' && Object.hasOwn(PREVIEW_LINES, msg.mode) ? msg.mode : 'error';
  const groups: PreviewGroup[] = [];
  const seen = new Set<string>();
  if (['grouped', 'recent', 'failed', 'single', 'local'].includes(mode) && Array.isArray(msg.groups)) {
    for (const g of msg.groups.slice(0, 4)) {
      if (typeof g?.topic !== 'string' || !Array.isArray(g.tabs)) continue;
      const tabs: Source[] = [];
      for (const t of g.tabs.slice(0, 10)) {
        if (seen.size >= 10 || typeof t?.id !== 'string' || seen.has(t.id)) continue;
        const title = typeof t.title === 'string' && words(t.title, 100);
        if (!title) continue;
        if (current.digest) {
          if (!SOURCE_ID.test(t.id) || !Number.isFinite(t.at) || t.at < 946684800000 || t.at >= 7258118400000
              || !Number.isSafeInteger(t.visits) || t.visits < 0 || t.visits > 50000 || typeof t.kept !== 'boolean') continue;
          tabs.push({ id: t.id, title, activity: { at: t.at, visits: t.visits, kept: t.kept } });
        } else {
          if (!/^t-[A-Za-z0-9]{1,30}$/.test(t.id)) continue;
          tabs.push({ id: t.id, title });
        }
        seen.add(t.id);
      }
      if (tabs.length) {
        const group: PreviewGroup = { topic: words(g.topic, 60) || 'Recent tabs', tabs };
        if (current.digest && mode === 'grouped' && tabs.length === g.tabs.length && typeof g.summary === 'string'
            && Array.isArray(g.citations) && g.citations.length === 2 && g.citations[0] !== g.citations[1]
            && g.citations.every((n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= tabs.length)) {
          group.summary = words(g.summary, 200);
          group.citations = g.citations;
        }
        groups.push(group);
      }
    }
  }
  return { ...current, mode, groups };
}

type Status = Record<string, { text: string, error?: boolean } | undefined>;
type Make = (f: { id: string, kind: 'choice' | 'button' | 'info' | 'group' | 'toggle', label: string, title?: string, help?: string, value?: string, checked?: boolean, options?: { id: string, label: string, selected: boolean }[], status?: string, error?: boolean }) => any;

/**
 * Settings › Smart Intelligence's fields (`features.briefAi`: what the app said; `smart`: the on/off switches as the
 * kept settings hold them, smartState(); `make`: the form's field). The category draws the switches and, with the
 * master on, the rows for the features still switched on; the Brief page (`page`) draws no switches but honors them. The
 * master off leaves only the master switch — and the app stops every feature regardless (ShellBrief.swift).
 */
export function briefFields(briefAi: unknown, smart: SmartState, status: Status, make: Make, preview?: BriefPreview | null, page?: BriefPage | null) {
  if (!briefAi) return [];
  // The switches, in the category only (the Brief page shows none). The master off draws just itself.
  const head: any[] = [];
  if (!page) {
    head.push(make({ id: SMART_ON, kind: 'toggle', label: 'Smart Intelligence', checked: smart.on,
      help: 'Ask, your local Brief and Calendar. You choose which AI answers questions.' }));
    if (!smart.on) return [...head, make({ id: 'smartOff', kind: 'info', label: 'Smart Intelligence is off. Turn it on to use Ask, your Brief, morning updates and Calendar.' })];
    head.push(
      make({ id: 'smartFeaturesGroup', kind: 'group', label: 'Features' }),
      make({ id: SMART_ASK, kind: 'toggle', label: 'Ask', checked: smart.ask, help: 'Ask about Margin or a tab. A web AI receives your question and details from Margin.' }),
      make({ id: SMART_LOCAL, kind: 'toggle', label: 'Local Brief', checked: smart.local, help: 'Group recent tabs and write a cited Brief of your activity, on this Mac. Morning updates need it.' }),
      ...(smart.local ? [make({ id: SMART_MORNING, kind: 'toggle', label: 'Morning updates', checked: smart.morning, help: 'Prepare your Brief automatically each morning, for one space you choose.' })] : []),
      make({ id: SMART_APPS, kind: 'toggle', label: 'App activity', checked: smart.apps, help: 'Include the names of apps shown in a space, and when, in your Brief. No window contents are read.' }),
      make({ id: SMART_CALENDAR, kind: 'toggle', label: 'Calendar', checked: smart.calendar, help: 'Show today’s and tomorrow’s events in your Brief. Titles and times stay on this Mac.' }),
    );
  } else if (!smart.on) return [make({ id: 'smartOff', kind: 'info', label: 'Your Brief is off. Turn on what you want in it in Settings › AI.' })];
  const st = briefState(briefAi);
  const line = (id: string, fallback = '') => ({ status: status[id]?.text ?? fallback, error: !!status[id]?.error });
  const out = !st.providers ? [] : [
    make({ id: 'briefAiGroup', kind: 'group', label: 'AI' }),
    make({ id: 'briefAiAbout', kind: 'info', label: 'Choose and test an AI for each task. Test sends a sample question with no browsing data. Your provider may charge for the request. Local Briefs always use this Mac, regardless of these choices.' }),
  ];
  if (!st.loaded) return [...head, ...out, make({ id: 'briefAiLoading', kind: 'info', label: 'Asking Margin what’s on this Mac…' })];
  const local = [
    ...(page || !smart.ask ? [] : [
      make({ id: 'briefChatGroup', kind: 'group', label: 'Ask Smart Intelligence' }),
      make({ id: 'briefChatHelp', kind: 'info', label: st.onDevice
        ? 'Right-click the active tab or app to ask a question. Check what will be sent before choosing a web AI.'
        : 'To ask on this Mac without a web AI, check Apple Intelligence in System Settings.' }),
    ]),
    // The Brief page opens from here; its own features (morning, calendar, app activity) have their switches above, so
    // Open Brief stays even with Local Brief off. On the page, the local-Brief rows appear only with it on.
    ...(page && !smart.local ? [] : [make({ id: 'briefPreviewGroup', kind: 'group', label: 'Local Brief' })]),
    ...(page ? [] : [make({ id: 'briefOpen', kind: 'button', title: 'Your Brief', label: 'Open Brief', status: 'What you looked at in this space. Morning updates, app activity and Calendar are there too.' })]),
    ...(smart.local ? [make({ id: 'briefDigest', kind: 'button', title: 'This space’s Brief', label: page && preview ? 'Refresh Brief' : 'Create a Brief',
      status: preview?.digest ? DIGEST_LINES[preview.mode]
        : 'Uses up to 10 pages from this space’s tabs and Margin history over the last 72 hours. '
          + (st.onDevice ? 'Only titles go to Apple’s model on this Mac.' : 'Shows activity on this Mac without AI grouping.'),
      error: preview?.digest && preview.mode === 'error' })] : []),
  ];
  if (!page && smart.local && st.onDevice) local.push(make({ id: 'briefPreview', kind: 'button', title: 'Tabs by topic', label: 'Group Recent Tabs',
    status: preview && !preview.digest ? PREVIEW_LINES[preview.mode] : 'Apple’s on-device model uses only the titles of up to 10 web tabs used in this space in the last 72 hours.',
    error: !preview?.digest && (preview?.mode === 'error' || preview?.mode === 'failed') }));
  if (smart.local && preview?.digest && preview.groups.length) local.push(make({ id: 'briefSummary', kind: 'info', label: recap(preview) }));
  let index = 0;
  if (smart.local) for (const [i, group] of (preview?.groups ?? []).entries()) {
    local.push(make({ id: `briefTopic:${i}`, kind: 'group', label: group.topic }));
    if (group.summary) local.push(make({ id: `briefStory:${i}`, kind: 'info', label: group.summary }));
    for (const [j, tab] of group.tabs.entries()) local.push(make({ id: preview?.digest ? sourceButton(preview.request, index++) : BRIEF_TAB + tab.id, kind: 'button', label: tab.title,
      status: tab.activity ? (group.citations?.includes(j + 1) ? 'Cited · ' : '') + sourceLine(tab.activity) : '' }));
  }
  if (page) return [...local, ...pageControls(page, smart, make, preview)];
  out.unshift(...local);
  for (const tier of st.providers ? BRIEF_TIERS : []) {
    const c = st.settings[tier];
    const b = c ? st.backends.find((x) => x.id === c.backend)! : null;
    const offered = st.backends.filter((x) => x.id !== 'on-device' || st.onDevice || c?.backend === 'on-device');
    out.push(make({
      id: `${BRIEF_CHOOSE}${tier}`, kind: 'choice', label: TIER_NAMES[tier].label,
      help: TIER_NAMES[tier].help,
      value: c?.backend ?? NOT_CHOSEN,
      options: [{ id: NOT_CHOSEN, label: 'Not chosen', selected: !c }, ...offered.map((x) => ({ id: x.id, label: x.label, selected: x.id === c?.backend }))],
      // (Under the choice, as every theme draws a choice's line: the model it uses, or what the tier does; a refusal of
      // the app's in its place.)
      ...line(`${BRIEF_CHOOSE}${tier}`, b && c ? modelLine(b, c, tier) : TIER_NAMES[tier].help),
    }));
    if (!b) continue;
    if (b.id !== 'on-device') out.push(make({ id: `${BRIEF_MODEL}${tier}`, kind: 'button', label: 'Choose the model…' }));
    if (b.id === 'local') out.push(make({ id: `${BRIEF_PORT}${tier}`, kind: 'button', label: 'Choose the port…' }));
    const keyless = b.key && !st.keys[b.id];
    out.push(make({ id: `${BRIEF_TEST}${tier}`, kind: 'button', label: 'Test', ...line(`${BRIEF_TEST}${tier}`, keyless ? `Add your ${b.label} key below first.` : 'Checks that the answer is correct and in the format the Brief needs.') }));
  }
  // Keys: the providers chosen, and any whose key is kept (with none to choose, only a kept one, to remove).
  const keyed = st.backends.filter((b) => b.key && (st.keys[b.id] || (st.providers && BRIEF_TIERS.some((t) => st.settings[t]?.backend === b.id))));
  if (keyed.length) {
    out.push(make({ id: 'briefAiKeys', kind: 'group', label: 'Keys' }));
    for (const b of keyed) {
      const kept = st.keys[b.id];
      if (st.providers) out.push(make({ id: `${BRIEF_KEY}${b.id}`, kind: 'button', label: kept ? `Replace your ${b.label} key…` : `Add your ${b.label} key…`, ...line(`${BRIEF_KEY}${b.id}`, kept ? 'Kept in your Keychain, on this Mac only.' : '') }));
      if (kept) out.push(make({ id: `${BRIEF_FORGET}${b.id}`, kind: 'button', label: `Remove your ${b.label} key` }));
    }
  }
  return [...head, ...out];
}

/** Remove your … key asks first: a key can't be put back, only added again. */
export function forgetKeyPrompt(backend: string, label: string) {
  return {
    id: `forget-key:${backend}`, title: 'Remove key', text: `${label}? To use it again, you’d add it again.`,
    actions: [{ id: 'remove', label: 'Remove', danger: true }, { id: 'cancel', label: 'Cancel' }],
  };
}

/** A Settings line an answer of the app's may go to. */
export const briefKey = (key: unknown): key is string => typeof key === 'string' && /^briefAi(Test|Key)?:[a-z][a-z-]{1,19}$/.test(key);

/** What a Settings › Smart Intelligence field asks of the app (`brief.ai.*`), or null: a choice changed, or a button pressed. */
export function briefRequest(id: string, value?: string): { name: string, arg: Record<string, unknown> } | null {
  const tierOf = (prefix: string) => { const t = id.slice(prefix.length); return (BRIEF_TIERS as readonly string[]).includes(t) ? t : null; };
  const backendOf = (prefix: string) => { const b = id.slice(prefix.length); return BACKEND_ID.test(b) ? b : null; };
  if (id.startsWith(BRIEF_CHOOSE)) {
    const tier = tierOf(BRIEF_CHOOSE);
    if (!tier || typeof value !== 'string' || (value !== NOT_CHOSEN && !BACKEND_ID.test(value))) return null;
    return { name: 'brief.ai.set', arg: { tier, backend: value === NOT_CHOSEN ? null : value } };
  }
  for (const [prefix, what] of [[BRIEF_MODEL, 'model'], [BRIEF_PORT, 'port']] as const) {
    if (id.startsWith(prefix)) { const tier = tierOf(prefix); return tier ? { name: 'brief.ai.ask', arg: { tier, what } } : null; }
  }
  if (id.startsWith(BRIEF_TEST)) { const tier = tierOf(BRIEF_TEST); return tier ? { name: 'brief.ai.test', arg: { tier } } : null; }
  if (id.startsWith(BRIEF_KEY)) { const backend = backendOf(BRIEF_KEY); return backend ? { name: 'brief.ai.ask', arg: { backend, what: 'key' } } : null; }
  if (id.startsWith(BRIEF_FORGET)) { const backend = backendOf(BRIEF_FORGET); return backend ? { name: 'brief.ai.forget', arg: { backend } } : null; }
  return null;
}

/** A `brief.ai.*` request's argument as it may go to the app (host-app.ts), else null. Never a key or free text. */
export function briefArg(name: string, arg: any): Record<string, unknown> | null {
  const tier = (BRIEF_TIERS as readonly string[]).includes(arg?.tier) ? arg.tier as string : null;
  const backend = typeof arg?.backend === 'string' && BACKEND_ID.test(arg.backend) ? arg.backend as string : null;
  switch (name) {
    case 'brief.open': return {};
    case 'brief.activity':
    case 'brief.calendar':
    case 'brief.page':
    case 'brief.morning':
    case 'brief.digest':
    case 'brief.source':
    case 'brief.preview': {
      if (typeof arg?.space !== 'string' || !arg.space || arg.space.length > 256 || !Number.isSafeInteger(arg.request) || arg.request < 1) return null;
      const request = { request: arg.request, space: arg.space };
      if (name === 'brief.activity') return ['enable', 'disable', 'clear', 'remember', 'forget', 'retry'].includes(arg.action) ? { ...request, action: arg.action } : null;
      if (name === 'brief.morning') return typeof arg.enable === 'boolean' ? { ...request, enable: arg.enable } : null;
      if (name !== 'brief.source') return request;
      return typeof arg.source === 'string' && SOURCE_ID.test(arg.source) ? { ...request, source: arg.source } : null;
    }
    case 'brief.ai.open': return {};
    case 'brief.ai.set': return tier && (backend || arg?.backend === null) ? { tier, backend } : null;
    case 'brief.ai.ask':
      if (arg?.what === 'key') return backend ? { backend, what: 'key' } : null;
      return tier && (arg?.what === 'model' || arg?.what === 'port') ? { tier, what: arg.what } : null;
    case 'brief.ai.test': return tier ? { tier } : null;
    case 'brief.ai.forget': return backend ? { backend } : null;
    default: return null;
  }
}

// A calendar reply belongs only to the button press that requested it. Keep display text only.
export function calendarReply(page: BriefPage, msg: any): BriefPage | null {
  if (msg.space !== page.space || !page.calendar || page.calendar.status !== 'pending' || msg.request !== page.calendar.request) return null;
  const answer = msg.calendar;
  const status = answer?.status === 'ready' || answer?.status === 'denied' ? answer.status : 'unavailable';
  const events: string[] = [];
  if (status === 'ready' && Array.isArray(answer.events)) {
    for (const event of answer.events.slice(0, 8)) {
      if (typeof event?.title !== 'string' || !Number.isFinite(event.start) || !Number.isFinite(new Date(event.start).getTime())) continue;
      const start = new Date(event.start);
      const when = event.allDay === true ? start.toLocaleDateString(undefined, { weekday: 'short' }) + ' · All day'
        : start.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
      events.push(when + ' · ' + (words(event.title, 100) || 'Untitled event'));
    }
  }
  return { ...page, calendar: { request: msg.request, status, events } };
}

// Only the native panel can add a summary. The theme receives bounded plain text and
// can change retention and app activity or clear the current space’s saved summaries.
export function briefActivity(value: any): NonNullable<BriefPage['activity']> {
  const enabled = value?.enabled === true;
  const apps: string[] = [], summaries: string[] = [];
  const shown: { name: string, at: number }[] = [], saved: { title: string, text: string }[] = [];
  function when(at: unknown) {
    return typeof at === 'number' && Number.isFinite(at) && at >= 946684800000 && at < 7258118400000
      ? new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  }
  if (enabled && Array.isArray(value.apps)) for (const app of value.apps.slice(0, 8)) {
    const name = typeof app?.name === 'string' && words(app.name, 100);
    const time = when(app?.at);
    if (name && time) {
      apps.push(name + ' (' + time + ')');
      shown.push({ name, at: app.at });
    }
  }
  if (Array.isArray(value?.summaries)) for (const row of value.summaries.slice(0, 8)) {
    const title = typeof row?.title === 'string' && words(row.title, 100);
    const text = typeof row?.text === 'string' && words(row.text, 400);
    const time = when(row?.at);
    if (title && text && time) {
      summaries.push(title + ' · ' + time + ' — ' + text);
      saved.push({ title, text });
    }
  }
  return { enabled, remembered: value?.remembered === true, storageError: value?.storageError === true, unreadable: value?.unreadable === true, apps, summaries, shown, saved };
}

// Derive these only from what this page already shows. Keep timing and shared words
// separate so a nearby visit never becomes evidence of editing or work on a project.
function relatedActivity(page: BriefPage, preview?: BriefPreview | null): string[] {
  const activity = page.activity;
  if (!activity) return [];
  const tabs = preview?.digest && preview.space === page.space && preview.page === page.request
    ? preview.groups.flatMap((group) => group.tabs) : [];
  const ignore = new Set('about after before changes document editor from have into notes page saved summary that their this updated were what when which with your'.split(' '));
  const terms = (s: string) => new Set((s.normalize('NFKC').toLowerCase().match(/\p{L}[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !ignore.has(w)));
  const topics = new Set<string>();
  const sources = [...activity.saved, ...tabs.map(({ title }) => ({ title, text: '' }))]
    .map(({ title, text }) => ({ title, keys: terms(text || title) }));
  for (const [i, source] of sources.slice(0, activity.saved.length).entries()) {
    for (const other of sources.slice(i + 1)) {
      if (source.title === other.title) continue;
      const overlap = [...source.keys].filter((key) => other.keys.has(key));
      if (overlap.length >= 2) topics.add('“' + source.title + '” and “' + other.title + '” both mention ' + overlap.slice(0, 3).join(', ') + '.');
      if (topics.size === 3) return [...topics];
    }
  }
  for (const app of activity.shown) {
    const nearby = tabs.filter((tab) => tab.activity && Math.abs(tab.activity.at - app.at) <= 15 * 60_000)
      .sort((a, b) => Math.abs(a.activity!.at - app.at) - Math.abs(b.activity!.at - app.at))[0];
    if (nearby) topics.add('Within 15 minutes of each other · ' + app.name + ' and “' + nearby.title + '”.');
    if (topics.size === 3) break;
  }
  return [...topics];
}

function pageControls(page: BriefPage, smart: SmartState, make: Make, preview?: BriefPreview | null) {
  const activity = page.activity;
  const related = smart.local ? relatedActivity(page, preview) : [];
  const recent = activity?.apps ?? [];
  const saved = activity?.summaries ?? [];
  // (Nothing saves a summary any more; one from before then is named until it's gone: docs/BRIEF.md "App activity".)
  const kept = saved.length ? 'Saved summaries and app activity' : 'App activity';
  const cal = page.calendar;
  const visible = cal?.status === 'ready';
  const status = cal?.status === 'pending' ? 'Checking Calendar…'
    : visible ? (cal.events.length ? 'Today and tomorrow on this Mac.' : 'No upcoming events today or tomorrow.')
    : cal?.status === 'denied' ? 'Allow access in System Settings → Privacy & Security → Calendars, then try again.'
    : cal ? 'Calendar is unavailable. Try again later.'
    : 'Show up to 8 events for today and tomorrow. Titles and times stay on this Mac and are never sent to AI.';
  const timing = 'After 5 AM local time, then every 3 hours while Margin has this space open. Skips low battery. Results last until you quit.';
  const updated = page.at ? 'Last automatic update ' + new Date(page.at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + '. ' : '';
  const morning = page.error ? 'Couldn’t check morning updates. Reopen the Brief to try again.'
    : page.running ? 'Preparing your morning update…'
    : page.changed ? 'Activity changed since the last update. Refresh your Brief for the latest pages.'
    : (page.elsewhere ? 'Enabling here replaces updates in your other space. ' : updated) + timing;
  return [
    ...(related.length ? [
      make({ id: 'briefRelatedGroup', kind: 'group', label: 'Related activity' }),
      ...related.map((label, i) => make({ id: 'briefRelated:' + i, kind: 'info', label })),
    ] : []),
    ...(saved.length ? [
      make({ id: 'briefSavedGroup', kind: 'group', label: 'Saved summaries' }),
      ...saved.map((label, i) => make({ id: 'briefSaved:' + i, kind: 'info', label })),
      make({ id: 'briefClearSaved', kind: 'button', label: 'Clear saved summaries', status: 'Removes all saved summaries in this space.' }),
    ] : []),
    ...(smart.apps ? [
      make({ id: 'briefActivityGroup', kind: 'group', label: 'Apps in this space' }),
      ...(activity?.enabled ? [make({ id: 'briefAppRecap', kind: 'info', label: recent.length
        ? 'Recently shown in Margin, most recent first — ' + recent.join(', ') + '.'
        : 'No apps shown yet. Open an app in this space to see it here.' })] : []),
      make({ id: 'briefApps', kind: 'button', label: activity?.enabled ? 'Stop and clear app activity' : 'Include app activity',
        status: 'Include app names and when they were last shown in this space. No window contents are read.' }),
    ] : []),
    make({ id: 'briefMemoryGroup', kind: 'group', label: 'Memory in this space' }),
    activity?.unreadable ? make({ id: 'briefMemory', kind: 'info', label: 'Couldn’t read saved activity. The original file is unchanged. Using session-only memory until you restart Margin.' })
      : make({ id: 'briefMemory', kind: 'button', label: activity?.storageError ? 'Retry memory update' : activity?.remembered ? 'Keep only until quit' : 'Remember for 7 days',
      status: activity?.storageError ? 'Couldn’t update memory on disk. Older records may remain. Check storage and try again.'
        : activity?.remembered ? `Removes the disk copy now. ${kept} will clear when you quit.`
        : `By default, quitting clears this data. ${kept} can stay on this Mac for up to 7 days instead. App activity stays enabled across restarts if selected.`,
      error: activity?.storageError }),
    ...(smart.calendar ? [
      make({ id: 'briefCalendarGroup', kind: 'group', label: 'Calendar' }),
      make({ id: 'briefCalendar', kind: 'button', label: visible ? 'Hide calendar' : 'Show calendar', status }),
      ...(cal?.events ?? []).map((label, i) => make({ id: 'briefEvent:' + i, kind: 'info', label })),
    ] : []),
    ...(smart.morning ? [
      make({ id: 'briefScheduleGroup', kind: 'group', label: 'Morning updates' }),
      make({ id: 'briefMorning', kind: 'button', label: page.enabled ? 'Turn off morning updates' : 'Enable morning updates', status: morning }),
    ] : []),
  ];
}
