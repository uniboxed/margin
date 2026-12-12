import type { Card, Drawing } from './easel-art.ts';

export type SharedCard = Card & { key: string };
export type DocumentDrawing = { title: string, cards: SharedCard[] };
const number = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100_000;

// Use a new object for every card. Shared data cannot name a file, a local library id, a style or a remote image.
export function documentDrawing(value: unknown): DocumentDrawing | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as DocumentDrawing;
  if (typeof raw.title !== 'string' || raw.title.length > 100 || !Array.isArray(raw.cards) || raw.cards.length > 200) return null;
  const keys = new Set<string>(), cards: SharedCard[] = [];
  for (const c of raw.cards) {
    if (!c || typeof c.key !== 'string' || !/^[a-f0-9]{32}$/.test(c.key) || keys.has(c.key)
      || !number(c.x) || !number(c.y) || !Number.isInteger(c.color) || c.color < 0 || c.color > 4) return null;
    const { key, x, y, color, kind } = c;
    keys.add(key);
    if (kind === 'link' || kind === 'note') {
      if (typeof c.text !== 'string' || c.text.length > 4096) return null;
      cards.push({ key, x, y, color, kind, text: c.text });
    } else if (kind === 'ink') {
      if (!Array.isArray(c.points) || c.points.length < 4 || c.points.length > 4096 || c.points.length % 2 || !c.points.every(number)) return null;
      cards.push({ key, x, y, color, kind, points: c.points.slice() });
    } else if (kind === 'image') {
      if (![c.w,c.h].every(n => Number.isInteger(n) && n > 0 && n <= 1280)
          || typeof c.src !== 'string' || c.src.length > 2_000_023 || !c.src.startsWith('data:image/jpeg;base64,/9j/')
          || /[^A-Za-z0-9+/=]/.test(c.src.slice(23))) return null;
      cards.push({ key, x, y, color, kind, w: c.w, h: c.h, src: c.src });
    } else return null;
  }
  const doc = { title: raw.title, cards };
  return new TextEncoder().encode(JSON.stringify(doc)).length <= 4 * 1024 * 1024 ? doc : null;
}

export function identify(drawing: Drawing, uid: () => string) {
  for (const card of drawing.cards) card.key ??= uid();
  return documentDrawing(drawing);
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

// Three-way merge on stable card ids. Disjoint edits (including moves and typing) compose. A simultaneous
// replacement or delete-vs-edit asks the person to save a separate local copy before anything can be lost.
export function mergeDrawing(base: DocumentDrawing, ours: DocumentDrawing, theirs: DocumentDrawing): DocumentDrawing | null {
  if (ours.title !== base.title && theirs.title !== base.title && ours.title !== theirs.title) return null;
  const title = ours.title === base.title ? theirs.title : ours.title;
  const index = (d: DocumentDrawing) => new Map(d.cards.map(c => [c.key, c]));
  const a = index(base), b = index(ours), c = index(theirs);
  const cards = [];
  for (const key of new Set([...c.keys(), ...b.keys()])) {
    const old = a.get(key), local = b.get(key), remote = c.get(key);
    if (same(local, old) || same(local, remote)) { if (remote) cards.push(remote); continue; }
    if (same(remote, old)) { if (local) cards.push(local); continue; }
    if (!old || !local || !remote || local.kind !== remote.kind || old.kind !== local.kind) return null;
    const merged: Record<string, unknown> = { ...remote };
    for (const [prop, value] of Object.entries(local)) {
      const before = Reflect.get(old, prop);
      if (same(before, value)) continue;
      if (!same(merged[prop], before) && !same(merged[prop], value)) return null;
      merged[prop] = value;
    }
    cards.push(merged);
  }
  return documentDrawing({ title, cards });
}
