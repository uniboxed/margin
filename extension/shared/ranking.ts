// The command bar's ranking, as the page runs it on every keystroke (docs/ARC-COMMAND-BAR.md Part 3 step 6). The rule
// and its weights are margin-core's (app/shared/core/src/library/ranking.rs, its one copy, where every feature, boost
// and the order are described); this is that rule in TypeScript, because the page can't ask the core between keys.
// The two never drift: the core's tests write and check tests/fixtures/ranking.json (its WEIGHTS and its answer for
// every case), and tests/command-bar-ranking.test.ts runs every case through this file and asks for the same rows, in
// the same order, with the same scores, and for WEIGHTS to be the core's. Either side changed alone fails its test.
//
// Text is compared as JavaScript's strings are, by UTF-16 units; the core does the same (positions and lengths agree).
// What a row is made of (`Candidate`) is the page's (shared/search.ts makes them from the state); what was learned is
// the core's (library/learned.rs: the state's `learned`).

/** margin-core ranking.rs `WEIGHTS`, field by field (tests/fixtures/ranking.json `weights`). */
export const WEIGHTS = Object.freeze({
  address: -10, titlePhrase: 5, looseCommand: 40,
  tabHere: 30, tabOther: 10, keptHere: 25, keptOther: 8, pinHere: 20, pinOther: 8, command: 12, commandOff: 30,
  history: 5, visits: 15,
  recency: 10, dayMs: 86_400_000, often: 20, exactDomain: 40, appExact: 100, appPrefix: 20, current: 25, searchPage: 60,
  learn: 150, learnTop: 75, learnMore: 0.75, learnLess: 0.4,
  ownMax: 6, archiveMax: 3, appMax: 5, typedMin: 2,
});
export type Weights = typeof WEIGHTS;

// (`history`: a page of Margin's own history, the core's answer to what's typed: library/history.rs.)
export type CandidateKind = 'tab' | 'pin' | 'archive' | 'app' | 'command' | 'history';
/** One row as the ranking reads it (ranking.rs `Candidate`). */
export type Candidate = {
  /** What a pick of it is learned by, and its id in the answer. */
  key: string, kind: CandidateKind, title: string,
  /** Its page's address, its site's domain with no www. ('' none). */
  address?: string, host?: string,
  /** A command's phrases (title, then aliases; lower case). */
  words?: string[],
  /** The space's or folder's name a command is made for, in its phrases (lower case). */
  of?: string,
  here?: boolean, open?: boolean, current?: boolean, disabled?: boolean, searchPage?: boolean,
  /** A command that closes tabs or a window (commands.rs `CLOSES`): first only with its words typed in full. */
  closes?: boolean,
  /** Its last use (ms; 0 none): a history row's last visit. */
  used?: number,
  /** A history row's visits (none: not one). */
  visits?: number,
};
/** What the core learned (the state's `learned`): each pick's text, row and weight now; how often each row was picked. */
export type Learned = { picks: [string, string, number][], often: Record<string, number> };
export type RankInput = {
  query: string, now: number, scope?: 'actions' | null, go?: 'url' | 'search' | null, suggestions?: number,
  learned?: Learned | null, candidates: Candidate[],
};
export type Ranked = { key: string, score?: number };

/** A pick of the typed text's own row (Open… or Search for…, or a suggestion). */
export const GO_KEY = 'go';

// White space as both sides split on it (Unicode's White_Space: Rust's char::is_whitespace).
const SPACES = '\t\n\v\f\r \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
const SPACE_RUN = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;
const WORD_BREAKS = '-_./:';

/** What's typed as it's matched: lower case, its words one space apart. */
export function typedText(q: string) {
  return String(q ?? '').toLowerCase().split(SPACE_RUN).filter(Boolean).join(' ');
}

const isWordStart = (t: string, i: number) => i === 0 || SPACES.includes(t[i - 1]) || WORD_BREAKS.includes(t[i - 1]);

/** Where `token` first starts a word of `text` (-1 none). */
export function wordStartAt(text: string, token: string) {
  for (let at = text.indexOf(token); at >= 0; at = text.indexOf(token, at + 1)) if (isWordStart(text, at)) return at;
  return -1;
}

// Each code point looked for from just after the last one's first unit.
function lettersInOrder(token: string, text: string) {
  let score = 0;
  let from = 0;
  let prev = -2;
  for (const ch of token) {
    const found = text.indexOf(ch, from);
    if (found < 0) return -Infinity;
    score += (found === prev + 1 ? 5 : 1) + (isWordStart(text, found) ? 3 : 0);
    prev = found;
    from = found + 1;
  }
  return score;
}

// Whether each letter starts a word, in order ("nqt": New Quick Tab).
function initials(token: string, text: string) {
  let from = 0;
  for (const ch of token) {
    let at = text.indexOf(ch, from);
    while (at >= 0 && !isWordStart(text, at)) at = text.indexOf(ch, at + 1);
    if (at < 0) return false;
    from = at + 1;
  }
  return true;
}

// The shortest word matched inside a word, by letters in order (Infinity: never; a command's each starting a word), and
// how much lower such a match is.
function loose(kind: CandidateKind, w: Weights): [number, number, number] {
  if (kind === 'command') return [3, 3, w.looseCommand];
  if (kind === 'app') return [Infinity, Infinity, 0];
  // (Thousands of pages: never by scattered letters, inside a word from three.)
  if (kind === 'history') return [3, Infinity, 0];
  return [1, 1, 0];
}

function fieldScore(kind: CandidateKind, w: Weights, field: string, t: string) {
  const n = field.length;
  const l = t.length;
  const at = wordStartAt(field, t);
  if (at >= 0) return at === 0 ? 160 + 2 * l - 0.01 * n : 120 + 2 * l - 0.1 * at - 0.01 * n;
  const [inner, scattered, lower] = loose(kind, w);
  if (l >= inner) {
    const i = field.indexOf(t);
    if (i >= 0) return 100 + 2 * l - 0.1 * i - 0.01 * n - lower;
  }
  if (l >= scattered && (kind !== 'command' || initials(t, field))) {
    const s = lettersInOrder(t, field);
    if (s > -Infinity) return s - 0.01 * n - lower;
  }
  return -Infinity;
}

function matchScore(c: Candidate, w: Weights, tokens: string[]) {
  if (c.kind === 'command') {
    let best = -Infinity;
    (c.words ?? []).forEach((phrase, i) => {
      let total = 0;
      for (const t of tokens) {
        const f = fieldScore(c.kind, w, phrase, t);
        if (f === -Infinity) { total = f; break; }
        total += f;
      }
      if (total === -Infinity) return;
      total = total + (i === 0 ? w.titlePhrase : 0);
      if (total > best) best = total;
    });
    return best;
  }
  const title = c.title.toLowerCase();
  const address = (c.address ?? '').toLowerCase();
  let total = 0;
  for (const t of tokens) {
    const inTitle = fieldScore(c.kind, w, title, t);
    const inAddress = c.kind === 'app' ? -Infinity : fieldScore(c.kind, w, address, t) + w.address;
    const best = Math.max(inTitle, inAddress);
    if (best === -Infinity) return best;
    total += best;
  }
  return total;
}

function related(w: Weights, pick: string, typed: string) {
  if (!typed || !pick) return 0;
  if (pick === typed) return 1;
  if (typed.startsWith(pick)) return w.learnMore;
  if (pick.startsWith(typed)) return w.learnLess;
  return 0;
}

function learnedFor(w: Weights, learned: Learned | null | undefined, key: string, typed: string) {
  let best = 0;
  for (const [q, k, weight] of learned?.picks ?? []) {
    if (k !== key) continue;
    const v = weight * related(w, q, typed);
    if (v > best) best = v;
  }
  return w.learn * best;
}

function prior(c: Candidate, w: Weights) {
  switch (c.kind) {
    case 'tab': return c.open ? (c.here ? w.tabHere : w.tabOther) : (c.here ? w.keptHere : w.keptOther);
    case 'pin': return c.here ? w.pinHere : w.pinOther;
    case 'command': return w.command - (c.disabled ? w.commandOff : 0);
    case 'history': return w.history;
    default: return 0;
  }
}

type Scored = { c: Candidate, score: number, exact: boolean, learned: number };

function scoreOf(c: Candidate, w: Weights, input: RankInput, typed: string, tokens: string[]): Scored | null {
  const m = matchScore(c, w, tokens);
  if (m === -Infinity) return null;
  const used = c.used ?? 0;
  const recency = used > 0 ? w.recency * w.dayMs / (w.dayMs + Math.max(0, input.now - used)) : 0;
  const often = w.often * (input.learned?.often?.[c.key] ?? 0);
  const n = c.visits ?? 0;
  const visits = n > 0 ? w.visits * n / (n + 3) : 0;
  const host = c.host ?? '';
  const domain = (c.kind === 'tab' || c.kind === 'pin' || c.kind === 'archive' || c.kind === 'history') && host && (typed === host || (host.includes('.') && typed === host.split('.')[0])) ? w.exactDomain : 0;
  const name = c.title.toLowerCase();
  const app = c.kind === 'app' ? (name === typed ? w.appExact : name.startsWith(typed) ? w.appPrefix : 0) : 0;
  const learn = learnedFor(w, input.learned, c.key, typed);
  const current = c.current ? w.current : 0;
  const search = c.searchPage ? w.searchPage : 0;
  const exact = c.kind === 'command' && (c.words ?? []).some((p) => p === typed);
  return { c, score: m + prior(c, w) + recency + often + visits + domain + app + learn - current - search, exact, learned: learn };
}

/** A row's match of what's typed alone (its words; −∞ none): the `match` feature, no prior or boost. */
export function matchOf(c: Candidate, query: string, w: Weights = WEIGHTS) {
  const typed = typedText(query);
  return typed ? matchScore(c, w, typed.split(' ')) : 0;
}

/** Whether what's typed is a command's own name, so that Return may run it (ranking.rs `own_name`): most of its title or
 *  of a name of several words, or the first word of a title of two; an everyday word that's only another name isn't. One
 *  made for a space or folder: its verb and some of the name ("go to new york"); the name alone is searched. */
function ownName(c: Candidate, typed: string) {
  const most = (p: string) => typed.length * 5 >= p.length * 3;
  const bare = (p: string) => p.replace(/…+$/, '');
  const title = bare(c.title.toLowerCase()), names = c.words ?? [], its = typed.split(' '), of = c.of;
  if (of) {
    const verb = (p: string) => (p.startsWith(`${of} `) ? p.slice(of.length + 1) : p).split(' ')[0];
    return names.some((p) => p === typed || (most(p) && anyName([p], typed) && its.includes(verb(p)) && its.some((t) => wordStartAt(of, t) >= 0)));
  }
  if (its.length === 1) {
    const words = title.split(' ');
    return (title.startsWith(typed) && most(title)) || (words.length === 2 && words[0] === typed && names.includes(typed));
  }
  return [title, ...names.map(bare).filter((p) => p.includes(' '))].some((p) => most(p) && anyName([p], typed));
}
/** Whether each word typed starts a word of one of these names (ranking.rs `any_name`). */
const anyName = (names: readonly string[], typed: string) => names.some((p) => typed.split(' ').every((t) => wordStartAt(p, t) >= 0));

/** A clear match of what's typed (ranking.rs `clear`): it may be the top hit. */
function clear(c: Candidate, typed: string) {
  if (typed.length < 2 || c.searchPage) return false;
  const words = typed.split(' ');
  switch (c.kind) {
    case 'app': return c.title.toLowerCase().startsWith(typed);
    case 'command': return !c.disabled && ownName(c, typed);
    case 'tab': case 'pin': case 'history': {
      const title = c.title.toLowerCase();
      return title.startsWith(typed) || (words.length > 1 && words.every((t) => wordStartAt(title, t) >= 0)) || (!!c.host && c.host.startsWith(typed));
    }
    default: return false;
  }
}

const byScore = (a: Scored, b: Scored) => (b.score - a.score) || ((b.c.used ?? 0) - (a.c.used ?? 0));
const ranked = (s: Scored): Ranked => ({ key: s.c.key, score: s.score });

/** The rows in the order the bar shows them (ranking.rs `rank`). */
export function rankCandidates(input: RankInput, w: Weights = WEIGHTS): Ranked[] {
  const typed = typedText(input.query);
  const tokens = typed ? typed.split(' ') : [];

  if (input.scope === 'actions') {
    const commands = input.candidates.filter((c) => c.kind === 'command');
    if (!typed) return commands.map((c) => ({ key: c.key }));
    return commands.map((c) => scoreOf(c, w, input, typed, tokens)).filter((s): s is Scored => !!s)
      .sort((a, b) => (Number(b.exact) - Number(a.exact)) || (b.score - a.score))
      .map(ranked);
  }

  if (!typed) {
    const order = (k: CandidateKind) => (k === 'tab' ? 0 : k === 'pin' ? 2 : 1);
    return input.candidates
      .filter((c) => (c.kind === 'tab' || c.kind === 'pin') && !c.current)
      .sort((a, b) => (order(a.kind) - order(b.kind)) || (prior(b, w) - prior(a, w)) || ((b.used ?? 0) - (a.used ?? 0)))
      .map((c) => ({ key: c.key, score: prior(c, w) }));
  }

  const offered = (c: Candidate) => (c.kind === 'command' || c.kind === 'app' ? typed.length >= w.typedMin : true);
  const all: Scored[] = [];
  const apps: Scored[] = [];
  for (const c of input.candidates) {
    if (!offered(c)) continue;
    const s = scoreOf(c, w, input, typed, tokens);
    if (s) (c.kind === 'app' ? apps : all).push(s);
  }
  apps.sort((a, b) => b.score - a.score);
  apps.length = Math.min(apps.length, w.appMax);
  // (The command typed in full by its own name: first of all, the best if more; one that can't run never.)
  let e = -1;
  all.forEach((s, i) => { if (s.exact && !s.c.disabled && ownName(s.c, typed) && (e < 0 || s.score > all[e].score)) e = i; });
  const exact = e >= 0 ? all.splice(e, 1)[0] : null;
  all.push(...apps);
  all.sort(byScore);
  const own = all.filter((s) => s.c.kind !== 'archive');
  const archived = all.filter((s) => s.c.kind === 'archive' && !s.c.searchPage).slice(0, w.archiveMax);

  const goLearned = input.go === 'search' ? learnedFor(w, input.learned, GO_KEY, typed) : 0;
  // (The top hit is never a command that closes something, nor the tab in front: a tab or pin that is one may take its
  // place, another command not.)
  const may = (s: Scored) => !s.c.closes && !s.c.current;
  const command = (s: Scored) => s.c.kind === 'command' && !s.c.disabled;
  const siteHit = own.findIndex((s) => may(s) && (s.c.kind === 'tab' || s.c.kind === 'pin') && clear(s.c, typed));
  let top: number | null = null;
  const at = own.findIndex(may);
  const first = own[at];
  if (first && input.go !== 'url') {
    const learnedTop = first.learned >= w.learnTop && !first.c.disabled && !first.c.searchPage;
    const named = command(first) && anyName(first.c.words ?? [], typed), its = clear(first.c, typed);
    if ((named || learnedTop || its) && goLearned <= first.learned) {
      top = named && !learnedTop ? (siteHit >= 0 ? siteHit : at === 0 && its ? 0 : null) : at;
    }
  }

  // A command by another of its names (typed in full, or the best row of all): right below the search, never above it.
  let second = -1;
  if (input.go === 'search' && !exact && !(top != null && command(own[top]))) {
    second = own.findIndex((s) => command(s) && s.exact);
    if (second < 0 && top == null && own[0] && may(own[0]) && command(own[0]) && anyName(own[0].c.words ?? [], typed)) second = 0;
  }

  const out: Ranked[] = [];
  if (exact) out.push(ranked(exact));
  if (top != null) out.push(ranked(own[top]));
  if (input.go) out.push({ key: GO_KEY });
  if (second >= 0) out.push(ranked(own[second]));
  for (let i = 0; i < (input.suggestions ?? 0); i++) out.push({ key: `suggest:${i}` });
  const room = w.ownMax - (top != null ? 1 : 0) - (second >= 0 ? 1 : 0);
  out.push(...own.filter((_, i) => i !== top && i !== second).slice(0, room).map(ranked));
  out.push(...archived.map(ranked));
  return out;
}

/** The state's `learned` (the core's), each part's shape checked; null: nothing learned (or a state from before). */
export function learnedOf(state: unknown): Learned | null {
  const l = (state as { learned?: any } | null)?.learned;
  if (!l || typeof l !== 'object' || !Array.isArray(l.picks)) return null;
  const picks = l.picks.filter((p: unknown): p is [string, string, number] => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string' && typeof p[2] === 'number' && Number.isFinite(p[2]));
  const often: Record<string, number> = Object.create(null);
  if (l.often && typeof l.often === 'object') for (const [k, v] of Object.entries(l.often)) if (typeof v === 'number' && Number.isFinite(v)) often[k] = v;
  return { picks, often };
}
