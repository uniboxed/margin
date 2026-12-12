// One SQLite-backed Durable Object per package and one for the signed index. Both share the Workers Free
// limits. Store a whole version atomically, with every value below the storage API's per-key limit.
import { hex, sha256 } from './crypto.ts';
import type { DurableObjectNamespace, FileStore } from './types.ts';

const PART = 96 * 1024;
const MAX = 8 * 1024 * 1024;
interface Header { size: number, generation: string }
interface Transaction {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<unknown>;
}
interface State { storage: { transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> } }

export class ThemeFile {
  private state: State;
  constructor(state: State) { this.state = state; }

  async fetch(request: Request): Promise<Response> {
    const data = request.method === 'PUT' ? new Uint8Array(await request.arrayBuffer()) : null;
    const generation = request.headers.get('X-Generation') ?? '';
    if (data && (!data.length || data.length > MAX)) return new Response(null, { status: 413 });
    return this.state.storage.transaction(async tx => {
      const head = await tx.get<Header>('head');
      if (data) {
        // Packages are immutable. A slow index rebuild may finish after a newer generation has been stored.
        if (!head || Number(generation) > Number(head.generation)) {
          await tx.put('head', { size: data.length, generation });
          for (let offset = 0; offset < data.length; offset += PART) {
            await tx.put(String(offset), data.slice(offset, offset + PART));
          }
          for (let offset = Math.ceil(data.length / PART) * PART; offset < (head?.size ?? 0); offset += PART) {
            await tx.delete(String(offset));
          }
        }
        return new Response(null, { status: 204 });
      }
      if (!head) return new Response(null, { status: 404 });
      const bytes = new Uint8Array(head.size);
      for (let offset = 0; offset < head.size; offset += PART) {
        const part = await tx.get<Uint8Array>(String(offset));
        if (!part || part.length !== Math.min(PART, head.size - offset)) throw new Error('Incomplete file');
        bytes.set(part, offset);
      }
      return new Response(bytes, { headers: { 'X-Generation': head.generation, 'X-Size': String(head.size) } });
    });
  }
}

export function themeFiles(objects: DurableObjectNamespace): FileStore {
  const file = (key: string) => objects.get(objects.idFromName(key));
  const url = 'https://file.internal/';
  return {
    async put(key, value, options) {
      const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
      if (options?.sha256 && hex(await sha256(bytes)) !== options.sha256) throw new Error('Package digest mismatch');
      const res = await file(key).fetch(url, {
        method: 'PUT', body: bytes as BodyInit, headers: { 'X-Generation': options?.customMetadata?.generation ?? '' },
      });
      if (!res.ok) throw new Error('Could not save theme file');
    },
    async get(key) {
      const res = await file(key).fetch(url);
      if (res.status === 404) return null;
      if (!res.ok || !res.body) throw new Error('Could not read theme file');
      return {
        body: res.body, size: Number(res.headers.get('X-Size')), text: () => res.text(),
        customMetadata: { generation: res.headers.get('X-Generation') ?? '' },
      };
    },
  };
}
