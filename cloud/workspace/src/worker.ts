// One Durable Object per encrypted board, plus one for the opt-in gallery. The edit key stays on the clients.
import { look, type Look } from '../../../extension/shared/gallery.ts';

export interface Transaction {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<unknown>;
  setAlarm(at: number): Promise<void>;
}
interface State {
  storage: {
    transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T>;
  };
}
interface Env {
  ROOMS: { idFromName(name: string): unknown, get(id: unknown): { fetch(request: Request): Promise<Response> } };
  LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
}
type Head = { revision: number, chunks: number, expires: number };
const expiry = 30 * 86400000;
const chunk = 96 * 1024;
export const maxBody = 6 * 1024 * 1024;
const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (error: string, status = 400) => reply({ error }, status);

export async function transact(tx: Transaction, p: Record<string, unknown>, now: number) {
  const op = p.op;
  if (op === 'gallery' || op === 'publish') {
    const rows = await tx.get<Look[]>('gallery') ?? [];
    if (op === 'gallery') return reply({ rows });
    const style = look(p.style);
    if (!style) return fail('invalid');
    if (!rows.some(r => JSON.stringify(r) === JSON.stringify(style))) {
      rows.unshift(style);
      await tx.put('gallery', rows.slice(0, 100));
    }
    return reply({ published: true });
  }
  const head = await tx.get<Head>('head');
  if (op === 'create') {
    if (head) return fail('exists', 409);
  } else {
    if (!head || now >= head.expires) return fail('gone', 404);
    if (op === 'read') {
      if (p.revision === head.revision) return reply({ revision: head.revision });
      const chunks = await Promise.all(Array.from({ length: head.chunks }, (_, i) => tx.get<string>('part' + i)));
      if (chunks.some(c => !c)) return fail('unavailable', 503);
      return reply({ revision: head.revision, box: chunks.join('') });
    }
    if (p.revision !== head.revision) return fail('conflict', 409);
  }
  if (op !== 'create' && op !== 'write' && op !== 'stop') return fail('invalid');
  const box = op === 'stop' ? '' : p.box;
  if (typeof box !== 'string' || (op !== 'stop' && (box.length < 40 || box.length > maxBody - 512 || /[^A-Za-z0-9+/=]/.test(box)))) return fail('invalid');
  const chunks = Math.ceil(box.length / chunk);
  const revision = (head?.revision ?? 0) + 1;
  for (let i = 0; i < chunks; i++) await tx.put('part' + i, box.slice(i * chunk, (i + 1) * chunk));
  for (let i = chunks; i < (head?.chunks ?? 0); i++) await tx.delete('part' + i);
  await tx.put('head', { revision, chunks, expires: op === 'stop' ? 0 : now + expiry });
  if (op !== 'stop') await tx.setAlarm(now + expiry);
  return reply({ revision });
}

export class Room {
  private state: State;
  constructor(state: State) { this.state = state; }
  async fetch(request: Request) {
    const p = await request.json() as Record<string, unknown>;
    const now = Date.now();
    return this.state.storage.transaction(tx => transact(tx, p, now));
  }
  async alarm() {
    await this.state.storage.transaction(async tx => {
      const head = await tx.get<Head>('head');
      if (!head) return;
      if (head.expires > Date.now()) return tx.setAlarm(head.expires);
      for (let i = 0; i < head.chunks; i++) await tx.delete('part' + i);
      await tx.delete('head');
    });
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') {
      return new Response('Open Margin → View Easels → Join. Paste the complete invitation link. Anyone with the link can edit.', { headers: { 'Referrer-Policy': 'no-referrer' } });
    }
    if (url.pathname !== '/v1/workspace' || request.method !== 'POST') return fail('missing', 404);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return fail('format', 415);
    const length = Number(request.headers.get('Content-Length'));
    if (!length || length > maxBody) return fail('size', 413);
    const key = request.headers.get('CF-Connecting-IP') ?? 'local';
    if (!(await env.LIMIT.limit({ key })).success) return fail('busy', 429);
    try {
      const p = await request.json() as Record<string, unknown>;
      if (!p || typeof p !== 'object') return fail('invalid');
      const gallery = p.op === 'gallery' || p.op === 'publish';
      if (!gallery && (typeof p.room !== 'string' || !/^[a-f0-9]{64}$/.test(p.room)
          || !['create','read','write','stop'].includes(String(p.op)))) return fail('invalid');
      const name = gallery ? 'gallery' : 'board-' + p.room;
      const actor = env.ROOMS.get(env.ROOMS.idFromName(name));
      return await actor.fetch(new Request('https://workspace.internal/', { method: 'POST', body: JSON.stringify(p) }));
    } catch { return fail('invalid'); }
  },
};
