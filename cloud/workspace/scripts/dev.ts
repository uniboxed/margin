// Loopback development adapter, like themes:dev. Reuse the Worker and its transaction boundary.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import worker, { Room, maxBody, type Transaction } from '../src/worker.ts';

export class MemoryRoom {
  data = new Map<string, unknown>();
  tail = Promise.resolve();
  alarm = 0;
  transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      const next = new Map(this.data);
      let alarm = this.alarm;
      const response = await run({
        get: async <V>(key: string) => structuredClone(next.get(key)) as V,
        put: async (key, value) => { next.set(key, structuredClone(value)); },
        delete: async key => next.delete(key),
        setAlarm: async at => { alarm = at; },
      });
      this.data = next;
      this.alarm = alarm;
      return response;
    });
    this.tail = result.then(() => {}, () => {});
    return result;
  }
}

export function server() {
  const rooms = new Map<unknown, Room>();
  const env = {
    ROOMS: {
      idFromName: (name: string) => name,
      get(id: unknown) {
        if (!rooms.has(id)) rooms.set(id, new Room({ storage: new MemoryRoom() }));
        return rooms.get(id)!;
      },
    },
    LIMIT: { limit: async () => ({ success: true }) },
  };
  return createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBody) { res.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      const r = await worker.fetch(new Request('http://127.0.0.1' + req.url, {
        method: req.method, body: size ? Buffer.concat(chunks) : undefined,
        headers: { 'Content-Length': String(size), 'Content-Type': req.headers['content-type'] ?? '' },
      }), env);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch { res.writeHead(400).end(); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const listener = server();
  listener.listen(Number(process.env.PORT ?? 8791), '127.0.0.1', () => {
    const addr = listener.address();
    if (addr && typeof addr !== 'string') console.log('http://127.0.0.1:' + addr.port);
  });
}
