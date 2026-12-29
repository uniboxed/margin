// Only names, aliases and choices are searchable. A line explaining why a setting is disabled
// mustn't make it look like the answer to something else.
import { rowById } from './table.ts';

const small = new Set('a an i my you your me this these those that it its the am want how do does did why what is are was can could should will for in of at and on to off with when by go get use show change turn margin make set from as after too no dont not'.split(' '));
const aliases: Record<string, string> = {
  copyUrl: 'link url', reopenArchived: 'archived restore', littleArc: 'little quick window',
  nextSpace: 'switch', prevSpace: 'switch', spaceDigits: 'switch',
  nextTab: 'switch jump control tab', prevTab: 'switch jump', itemDigits: 'switch jump',
  addSplit: 'screen side by side', resetShortcuts: 'shortcut defaults reset keyboard',
  trackpadTicks: 'buzzing vibrating', archiveAfterHours: 'deleting vanishing vanished',
  themeStore: 'dark mode light night theme gallery dracula nord retro compact',
  favoritesScope: 'favourites', whenQuit: 'sure confirm closing popup',
  smartAsk: 'smart intelligence brief summary calendar usage', openAtSignIn: 'mac autostart sign-in',
  spaceBrowser: 'profile chrome profile', searchWith: 'perplexity kagi', spaceTransition: 'changing',
};
const plain = (s: string) => s.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f’']/g, '');
const stem = (s: string) => s.length > 4 ? s.replace(/ies$/, 'y').replace(/(sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1') : s;
const words = (s: string) => (plain(s).match(/[a-z0-9]+/g) ?? []).map(stem);
const keys = (s: string) => plain(s).replace(/command|cmd|⌘/g, ' meta ').replace(/shift|⇧/g, ' shift ')
  .replace(/option|⌥/g, ' alt ').replace(/control|⌃/g, ' ctrl ').split(/[^a-z0-9]+/).filter(Boolean);

function slip(a: string, b: string) {
  if (a === 'print' || a.length < 5 || a[0] !== b[0] || Math.abs(a.length - b.length) > 1) return false;
  let i = 1;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i + +(a.length > b.length)) === b.slice(i + +(b.length > a.length));
  return a.slice(i + 1) === b.slice(i + 1) || a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

export type Target = { id: string, label: string, title?: string, find?: string, value?: string, isShortcut?: boolean, options?: readonly { label: string }[] };
const cache = new Map<string, ReturnType<typeof prepare>>();
function prepare(f: Target) {
  const row = rowById.get(f.id);
  const name = words(row?.name || f.title || f.label);
  const also = words([row?.find, aliases[f.id], f.find, f.isShortcut ? 'shortcut keyboard hotkey keys key' : ''].join(' '));
  const values = words((f.options ?? []).map(o => o.label).join(' '));
  const weights = new Map<string, number>();
  for (const w of values) weights.set(w, 2);
  for (const w of also) weights.set(w, 4);
  for (const w of name) weights.set(w, 6);
  return { name: name.join(' '), also: also.join(' '), weights, combo: f.isShortcut && f.value ? keys(f.value) : [] };
}

export function findSettings<T extends Target>(fields: T[], query: string) {
  const q = words(query.slice(0, 100)), meaningful = q.filter(w => !small.has(w));
  const terms = [...new Set(meaningful.length ? meaningful : q)];
  const combo = /[⌥⌘⇧⌃]|\b(cmd|command|ctrl|control|option|alt|shift)\b/i.test(query) ? keys(query) : [];
  const rows = fields.map(f => {
    // Never retain library text, profile names, search strings or link rules in the cache.
    const fixed = rowById.has(f.id) && !f.find && !['webBrowser', 'privateBrowser', 'archiveAfterHours'].includes(f.id);
    const data = fixed && cache.get(f.id) || prepare(f);
    if (fixed) cache.set(f.id, data);
    const exactKey = combo.length && data.combo.length > 1 && data.combo.every(w => combo.includes(w));
    return { f, ...data, score: exactKey ? 1000 : 0, hits: 0 };
  });
  let known = 0;
  for (const term of terms) {
    const match = (typo: boolean) => rows.map(row => {
      const exact = row.weights.get(term);
      if (exact) return exact;
      let best = 0;
      for (const [word, value] of row.weights) {
        if (typo ? slip(term, word) : term.length >= 2 && word.startsWith(term)) best = Math.max(best, value * (typo ? .6 : .75));
      }
      return best;
    });
    let scores = match(false);
    if (!scores.some(Boolean) && term.length >= 5) scores = match(true);
    const n = scores.filter(Boolean).length;
    if (!n) continue;
    known++;
    const importance = 1 + Math.log((rows.length + 1) / (n + 1));
    scores.forEach((s, i) => { if (s) { rows[i].score += s * importance; rows[i].hits++; } });
  }
  const phrase = q.join(' ');
  for (const r of rows) {
    if (r.hits && phrase.length > 1) r.score += r.name === phrase ? 35 : r.name.includes(phrase) ? 15 : r.also.includes(phrase) ? 9 : 0;
  }
  const found = rows.filter(r => r.score > 0).sort((a,b) => b.score - a.score);
  const good = found.filter(r => r.score >= 1000 || r.hits * 2 >= known);
  return { hits: (good.length ? good : found.slice(0, 3)).map(r => r.f), near: !good.length && !!found.length };
}
