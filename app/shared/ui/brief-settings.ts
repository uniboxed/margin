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
const BRIEF_FIELDS = new Set(['briefActivityGroup', 'briefApps', 'briefAppRecap', 'briefSavedGroup', 'briefClearSaved', 'briefChatGroup', 'briefChatHelp', 'briefOpen', 'briefMorning', 'briefCalendar', 'briefScheduleGroup', 'briefCalendarGroup', 'briefDigest', 'briefSummary', 'briefPreview', 'briefPreviewGroup', 'briefAiGroup', 'briefAiAbout', 'briefAiLoading', 'briefAiKeys']);
const BRIEF_PREFIXES = [BRIEF_TAB, 'briefSaved:', 'briefTopic:', 'briefStory:', 'briefEvent:', BRIEF_CHOOSE, BRIEF_MODEL, BRIEF_PORT, BRIEF_TEST, BRIEF_KEY, BRIEF_FORGET];
export const NOT_CHOSEN = 'none';

/** Whether a Settings field is Settings › Smart Intelligence's. */
export const isBriefField = (id: string) => BRIEF_FIELDS.has(id) || BRIEF_PREFIXES.some((p) => id.startsWith(p));

const BACKEND_ID = /^[a-z][a-z-]{1,19}$/;
const MODEL = /^[A-Za-z0-9._:/@-]{1,100}$/;
const INVISIBLE = /[\u0000-\u001f\u007f؜​-‏‪-‮⁠-⁩﻿]/g;
const words = (v: unknown, max: number) => { const t = String(v ?? '').replace(INVISIBLE, '').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const model = (v: unknown) => (typeof v === 'string' && MODEL.test(v) ? v : '');

export type BriefBackend = { id: string, label: string, key: boolean, needsModel: boolean, small: string, large: string };
export type BriefChoice = { backend: string, model: string, port: number | null };
export type BriefState = { loaded: boolean, backends: BriefBackend[], settings: Record<BriefTier, BriefChoice | null>, keys: Record<string, boolean>, onDevice: boolean };

/** What the app said (`briefAi`), checked: unknown backends and choices of them left out. */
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
  return { loaded: Array.isArray(s.backends), backends, settings: { small: choice(settings.small), large: choice(settings.large) }, keys, onDevice: s.onDevice === true };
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
  activity?: { enabled: boolean, apps: string[], summaries: string[] },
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
type Make = (f: { id: string, kind: 'choice' | 'button' | 'info' | 'group', label: string, help?: string, value?: string, options?: { id: string, label: string, selected: boolean }[], status?: string, error?: boolean }) => any;

/** Settings › Smart Intelligence's fields (`features.briefAi`: what the app said; `make`: the form's field). */
export function briefFields(briefAi: unknown, status: Status, make: Make, preview?: BriefPreview | null, page?: BriefPage | null) {
  if (!briefAi) return [];
  const st = briefState(briefAi);
  const line = (id: string, fallback = '') => ({ status: status[id]?.text ?? fallback, error: !!status[id]?.error });
  const out = [
    make({ id: 'briefAiGroup', kind: 'group', label: 'AI' }),
    make({ id: 'briefAiAbout', kind: 'info', label: 'Choose and test an AI for each task. Test sends a sample question with no browsing data. Your provider may charge for the request. Local Briefs always use this Mac, regardless of these choices.' }),
  ];
  if (!st.loaded) return [...out, make({ id: 'briefAiLoading', kind: 'info', label: 'Asking Margin what’s on this Mac…' })];
  const local = [
    ...(page ? [] : [
      make({ id: 'briefChatGroup', kind: 'group', label: 'Ask Smart Intelligence' }),
      make({ id: 'briefChatHelp', kind: 'info', label: st.onDevice
        ? 'Right-click the active tab or app to ask a question. Only its title is included until you attach text. Chat stays on this Mac.'
        : 'Chat requires Apple Intelligence on macOS 26 or later. Check Apple Intelligence in System Settings.' }),
    ]),
    make({ id: 'briefPreviewGroup', kind: 'group', label: 'Local Brief' }),
    ...(page ? [] : [make({ id: 'briefOpen', kind: 'button', label: 'Open Brief', status: 'See saved summaries, include app activity and set up morning updates.' })]),
    make({ id: 'briefDigest', kind: 'button', label: page && preview ? 'Refresh Brief' : 'Create a local Brief',
      status: preview?.digest ? DIGEST_LINES[preview.mode]
        : 'Uses up to 10 pages from this space’s tabs and Margin history over the last 72 hours. '
          + (st.onDevice ? 'Only titles go to Apple’s model on this Mac.' : 'Shows activity on this Mac without AI grouping.'),
      error: preview?.digest && preview.mode === 'error' }),
  ];
  if (!page && st.onDevice) local.push(make({ id: 'briefPreview', kind: 'button', label: 'Group recent tabs on this Mac',
    status: preview && !preview.digest ? PREVIEW_LINES[preview.mode] : 'Apple’s on-device model uses only the titles of up to 10 web tabs used in this space in the last 72 hours.',
    error: !preview?.digest && (preview?.mode === 'error' || preview?.mode === 'failed') }));
  if (preview?.digest && preview.groups.length) local.push(make({ id: 'briefSummary', kind: 'info', label: recap(preview) }));
  let index = 0;
  for (const [i, group] of (preview?.groups ?? []).entries()) {
    local.push(make({ id: `briefTopic:${i}`, kind: 'group', label: group.topic }));
    if (group.summary) local.push(make({ id: `briefStory:${i}`, kind: 'info', label: group.summary }));
    for (const [j, tab] of group.tabs.entries()) local.push(make({ id: preview?.digest ? sourceButton(preview.request, index++) : BRIEF_TAB + tab.id, kind: 'button', label: tab.title,
      status: tab.activity ? (group.citations?.includes(j + 1) ? 'Cited · ' : '') + sourceLine(tab.activity) : '' }));
  }
  if (page) return [...local, ...pageControls(page, make)];
  out.unshift(...local);
  for (const tier of BRIEF_TIERS) {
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
  // Keys: the providers chosen, and any whose key is kept.
  const keyed = st.backends.filter((b) => b.key && (st.keys[b.id] || BRIEF_TIERS.some((t) => st.settings[t]?.backend === b.id)));
  if (keyed.length) {
    out.push(make({ id: 'briefAiKeys', kind: 'group', label: 'Keys' }));
    for (const b of keyed) {
      const kept = st.keys[b.id];
      out.push(make({ id: `${BRIEF_KEY}${b.id}`, kind: 'button', label: kept ? `Replace your ${b.label} key…` : `Add your ${b.label} key…`, ...line(`${BRIEF_KEY}${b.id}`, kept ? 'Kept in your Keychain, on this Mac only.' : '') }));
      if (kept) out.push(make({ id: `${BRIEF_FORGET}${b.id}`, kind: 'button', label: `Remove your ${b.label} key` }));
    }
  }
  return out;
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
      if (name === 'brief.activity') return ['enable', 'disable', 'clear'].includes(arg.action) ? { ...request, action: arg.action } : null;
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
// can ask to enable/disable app names or clear the current space's saved summaries.
export function briefActivity(value: any): NonNullable<BriefPage['activity']> {
  const enabled = value?.enabled === true;
  const apps: string[] = [], summaries: string[] = [];
  function when(at: unknown) {
    return typeof at === 'number' && Number.isFinite(at) && at >= 946684800000 && at < 7258118400000
      ? new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  }
  if (enabled && Array.isArray(value.apps)) for (const app of value.apps.slice(0, 8)) {
    const name = typeof app?.name === 'string' && words(app.name, 100);
    const time = when(app?.at);
    if (name && time) apps.push(name + ' (' + time + ')');
  }
  if (Array.isArray(value?.summaries)) for (const row of value.summaries.slice(0, 8)) {
    const title = typeof row?.title === 'string' && words(row.title, 100);
    const text = typeof row?.text === 'string' && words(row.text, 400);
    const time = when(row?.at);
    if (title && text && time) summaries.push(title + ' · ' + time + ' — ' + text);
  }
  return { enabled, apps, summaries };
}

function pageControls(page: BriefPage, make: Make) {
  const activity = page.activity;
  const recent = activity?.apps ?? [];
  const saved = activity?.summaries ?? [];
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
    ...(saved.length ? [
      make({ id: 'briefSavedGroup', kind: 'group', label: 'Saved summaries' }),
      ...saved.map((label, i) => make({ id: 'briefSaved:' + i, kind: 'info', label })),
      make({ id: 'briefClearSaved', kind: 'button', label: 'Clear saved summaries', status: 'Removes all saved summaries in this space. They also clear when you quit.' }),
    ] : []),
    make({ id: 'briefActivityGroup', kind: 'group', label: 'Apps in this space' }),
    ...(activity?.enabled ? [make({ id: 'briefAppRecap', kind: 'info', label: recent.length
      ? 'Recently shown in Margin, most recent first — ' + recent.join(', ') + '.'
      : 'No apps shown yet. Open an app in this space to see it here.' })] : []),
    make({ id: 'briefApps', kind: 'button', label: activity?.enabled ? 'Stop and clear app activity' : 'Include app activity',
      status: 'Remember app names and when they were last shown in this space until you quit. No window contents are read.' }),
    make({ id: 'briefCalendarGroup', kind: 'group', label: 'Calendar' }),
    make({ id: 'briefCalendar', kind: 'button', label: visible ? 'Hide calendar' : 'Show calendar', status }),
    ...(cal?.events ?? []).map((label, i) => make({ id: 'briefEvent:' + i, kind: 'info', label })),
    make({ id: 'briefScheduleGroup', kind: 'group', label: 'Morning updates' }),
    make({ id: 'briefMorning', kind: 'button', label: page.enabled ? 'Turn off morning updates' : 'Enable morning updates', status: morning }),
  ];
}
