import { startPage } from './page.ts';

(globalThis as { marginStart?: unknown }).marginStart = Object.freeze({ startPage });
