// Margin's own updates as the person reads them: what Settings › Apps & Startup says of each state the core's `view` has
// (margin-core updates/mod.rs, told as `settings.updates`), and what's new in this version, from the release's own notes
// (docs/releases/, scripts/news.ts). Words only: the rules are the core's.

export const UPDATE_STATES = ['own', 'place', 'idle', 'looking', 'newest', 'system', 'there', 'coming', 'checking', 'ready', 'restarting', 'failed'] as const;
export type UpdateState = typeof UPDATE_STATES[number];
export const UPDATE_WHYS = ['offline', 'feed', 'download', 'signature', 'space', 'install'] as const;
export type UpdateWhy = typeof UPDATE_WHYS[number];
export type UpdateChannel = 'stable' | 'nightly';
export type UpdatesView = {
  version: string, state: UpdateState, channel: UpdateChannel, byItself: boolean, nightly: boolean,
  from?: string, next?: string, part?: number, why?: UpdateWhy, readAt?: number, password?: boolean, moved?: 'taken' | 'failed',
  /** The card in the sidebar is put away for now. */
  hidden?: boolean,
  /** The browsers whose copy of Margin's extension needs a newer Margin than this one. */
  behind?: { id: string, name: string }[],
};
/** What one of its buttons asks the app for (`host.perform('updates', { do })`). */
export const UPDATE_ACTS = ['look', 'fetch', 'restart', 'restartNow', 'hide', 'notes', 'news', 'move', 'page'] as const;
export type UpdateAct = typeof UPDATE_ACTS[number];

const VERSION = /^\d{1,5}(\.\d{1,5}){2,3}$/;
const ID = /^[a-z]{1,20}$/;
const version = (v: unknown) => (typeof v === 'string' && VERSION.test(v) ? v : undefined);
const one = <T extends string>(all: readonly T[], v: unknown) => all.find((x) => x === v);

/** `settings.updates`, checked; null: the app says nothing of updates. */
export function updatesOf(settings: any): UpdatesView | null {
  const v = settings?.updates, state = one(UPDATE_STATES, v?.state), its = version(v?.version);
  if (!state || !its) return null;
  const behind = (Array.isArray(v.behind) ? v.behind : []).slice(0, 20).filter((b: any) => typeof b?.id === 'string' && ID.test(b.id) && typeof b.name === 'string' && b.name.trim() && b.name.length <= 40)
    .map((b: any) => ({ id: b.id as string, name: b.name as string }));
  const part = Number.isFinite(v.part) ? Math.max(0, Math.min(100, Math.round(v.part))) : undefined;
  return {
    version: its, state, channel: v.channel === 'nightly' ? 'nightly' : 'stable', byItself: v.byItself !== false, nightly: v.nightly === true,
    ...(version(v.from) ? { from: v.from } : {}), ...(version(v.next) ? { next: v.next } : {}), ...(part != null ? { part } : {}),
    ...(one(UPDATE_WHYS, v.why) ? { why: v.why } : {}), ...(Number.isFinite(v.readAt) && Math.abs(v.readAt) < 8.64e15 ? { readAt: v.readAt } : {}),
    ...(v.password === true ? { password: true } : {}), ...(v.hidden === true ? { hidden: true } : {}), ...(v.moved === 'taken' || v.moved === 'failed' ? { moved: v.moved } : {}),
    ...(behind.length ? { behind } : {}),
  };
}

/** Whether the sidebar's card is there: a version is ready, and the card isn't put away. */
export const showsCard = (v: UpdatesView | null) => !!v && (v.state === 'ready' || v.state === 'restarting') && !v.hidden;

const WHY: Record<UpdateWhy, string> = {
  offline: 'Margin can’t reach the internet. It tries again by itself.',
  feed: 'Margin can’t read the list of versions right now. It tries again by itself.',
  download: 'The download broke off. Margin tries again by itself.',
  signature: 'The new version wasn’t signed by Margin’s maker, so it was thrown away. Nothing has changed.',
  space: 'There isn’t enough room on your disk for the new version.',
  install: 'The new version couldn’t be put in place. This one works as before.',
};

/** Margin's extension in a browser needs a newer Margin than this one: what that means, before how the update stands. */
export function behindText(v: UpdatesView) {
  const names = v.behind?.map((b) => b.name) ?? [], last = names.pop();
  if (!last) return '';
  const where = names.length ? `${names.join(', ')} and ${last}` : last;
  return `Margin’s extension in ${where} is newer than this Margin, so some things there may not work until Margin is updated.`;
}

/** Whether the page card of a browser that didn't answer says so: its extension is too new for this Margin. */
export const tooNewIn = (settings: any, browser: string | null | undefined) => !!browser && !!updatesOf(settings)?.behind?.some((b) => b.id === browser);

/** When the list was last read, by the clock: it's drawn once and stays true. */
export function checkedText(at: number | undefined, now = new Date()) {
  if (at == null) return '';
  const then = new Date(at), before = new Date(now);
  before.setDate(now.getDate() - 1);
  const day = then.toDateString() === now.toDateString() ? 'today' : then.toDateString() === before.toDateString() ? 'yesterday' : `on ${then.toLocaleDateString()}`;
  return `Checked ${day} at ${then.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.`;
}

/** The row's line and its button (none: nothing to press); `by`: the downloads page offered under it. */
type Words = { text: string, button?: string, act?: UpdateAct, waits?: boolean, by?: boolean, error?: boolean };
export function updateWords(v: UpdatesView, at: { mac?: boolean, now?: Date } = {}): Words {
  const words = standing(v, at), behind = behindText(v);
  return behind ? { ...words, text: `${behind} ${words.text}` } : words;
}
function standing(v: UpdatesView, { mac = true, now = new Date() }: { mac?: boolean, now?: Date }): Words {
  const next = v.next ? `Margin ${v.next}` : 'A new version', checked = checkedText(v.readAt, now), system = mac ? 'macOS' : 'Windows';
  const look = { button: 'Check for Updates', act: 'look' as const };
  switch (v.state) {
    case 'own': return { text: 'This copy was built on this computer, so it doesn’t update itself.' };
    case 'place': return {
      text: v.moved === 'taken' ? 'Another Margin is open in Applications. Quit that one, then try again.'
        : v.moved === 'failed' ? 'Margin couldn’t move itself. Quit it, then drag it to Applications in the Finder.'
        : 'Margin can’t be updated from where it was opened. Move it to Applications to get new versions.',
      button: 'Move to Applications', act: 'move', error: !!v.moved,
    };
    case 'idle': return { text: checked || 'Not checked yet.', ...look };
    case 'looking': return { text: 'Looking for a new version…', ...look, waits: true };
    case 'newest': return {
      // (The extension came out first: nothing newer to offer yet.)
      text: [v.behind ? 'The newer Margin isn’t out yet.' : v.nightly && v.channel === 'stable' ? 'You keep this nightly until a newer stable version is out.' : 'You have the newest version.', checked].filter(Boolean).join(' '), ...look,
    };
    case 'system': return { text: `There’s a newer version, but it needs a newer ${system}. ${checked}`.trim(), ...look };
    case 'there': return { text: `${next} is here.${v.password ? ` ${system} asks for your password to put it in place.` : ''}`, button: 'Download', act: 'fetch' };
    // (In tens: a screen reader says each change of it.)
    case 'coming': return { text: `Downloading ${next}: ${Math.floor((v.part ?? 0) / 10) * 10}%. You can go on using Margin.`, ...look, waits: true };
    case 'checking': return { text: `Getting ${next} ready…`, ...look, waits: true };
    case 'ready': return { text: `${next} is ready. It’s put in place when you restart or quit Margin.`, button: 'Restart to Update', act: 'restart' };
    case 'restarting': return { text: 'Margin is restarting…', button: 'Restart to Update', act: 'restart', waits: true };
    case 'failed': {
      const why = v.why ?? 'feed';
      return { text: WHY[why], button: 'Try Again', act: 'look', error: true, by: why === 'signature' || why === 'install' };
    }
  }
}

export const CHANNEL_WORDS = { stable: 'Stable: finished versions, tried out before they reach you.', nightly: 'Nightly: a new one most nights, with the newest work. Some of it may break.' };
export function channelHelp(v: UpdatesView) {
  if (v.nightly && v.channel === 'stable') return `${CHANNEL_WORDS.stable} You have a nightly now, and keep it until a newer stable version is out.`;
  return `${CHANNEL_WORDS.stable} ${CHANNEL_WORDS.nightly}`;
}

// ---- what's new ----

export type News = { version: string, lines: string[] };
// (Put in by the build, scripts/build.ts; none in a build without notes, and in tests.)
declare const MARGIN_NEWS: News | null | undefined;
export const builtNews = (): News | null => (typeof MARGIN_NEWS === 'undefined' ? null : MARGIN_NEWS ?? null);
