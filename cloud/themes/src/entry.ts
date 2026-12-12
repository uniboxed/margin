import worker from './worker.ts';
import { themeFiles } from './files.ts';
import type { DurableObjectNamespace, Env } from './types.ts';
export { ThemeFile } from './files.ts';
export { Limiter } from './limits.ts';

type Bindings = Omit<Env, 'FILES'> & {
  THEME_FILES: DurableObjectNamespace;
  PUBLIC_READS: { limit(options: { key: string }): Promise<{ success: boolean }> };
};

export default {
  async fetch(request: Request, env: Bindings) {
    if (request.method === 'GET' && new URL(request.url).pathname.startsWith('/v1/')) {
      const key = request.headers.get('CF-Connecting-IP') ?? 'local';
      if (!(await env.PUBLIC_READS.limit({ key })).success) {
        return Response.json({ error: 'rate', message: 'Please try again in a minute.' }, { status: 429, headers: { 'Retry-After': '60' } });
      }
    }
    return worker.fetch(request, { ...env, FILES: themeFiles(env.THEME_FILES) });
  },
};
