// Settings › Brief (docs/BRIEF.md §5 "The AI backends"): where the Brief's AI answers come from, one choice per tier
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
const BRIEF_FIELDS = new Set(['briefAiGroup', 'briefAiAbout', 'briefAiLoading', 'briefAiKeys']);
const BRIEF_PREFIXES = [BRIEF_CHOOSE, BRIEF_MODEL, BRIEF_PORT, BRIEF_TEST, BRIEF_KEY, BRIEF_FORGET];
export const NOT_CHOSEN = 'none';

/** Whether a Settings field is Settings › Brief's. */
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

type Status = Record<string, { text: string, error?: boolean } | undefined>;
type Make = (f: { id: string, kind: 'choice' | 'button' | 'info' | 'group', label: string, help?: string, value?: string, options?: { id: string, label: string, selected: boolean }[], status?: string, error?: boolean }) => any;

/** Settings › Brief's fields (`features.briefAi`: what the app said; `make`: the form's field). */
export function briefFields(briefAi: unknown, status: Status, make: Make) {
  if (!briefAi) return [];
  const st = briefState(briefAi);
  const line = (id: string, fallback = '') => ({ status: status[id]?.text ?? fallback, error: !!status[id]?.error });
  const out = [
    make({ id: 'briefAiGroup', kind: 'group', label: 'AI' }),
    make({ id: 'briefAiAbout', kind: 'info', label: 'The Brief is written by an AI you choose: one you already use on this Mac, an API key of yours, or Apple’s model on this Mac. Margin has no server of its own: what the Brief reads goes only to the one you choose.' }),
  ];
  if (!st.loaded) return [...out, make({ id: 'briefAiLoading', kind: 'info', label: 'Asking Margin what’s on this Mac…' })];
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
    out.push(make({ id: `${BRIEF_TEST}${tier}`, kind: 'button', label: 'Test', ...line(`${BRIEF_TEST}${tier}`, keyless ? `Add your ${b.label} key below first.` : 'Asks it one short question, to see that it answers as the Brief needs.') }));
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

/** What a Settings › Brief field asks of the app (`brief.ai.*`), or null: a choice changed, or a button pressed. */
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
