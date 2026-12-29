// The script of Ask's panel (dist/app/ask.js: scripts/build.ts), beside Margin's page and read when the panel is first
// opened (app/shared/host/overlay.ts `askScript`): nothing of it is in the page before.
import { storeEditor } from '../theme-edit/store.ts';
import { settingsAI } from './embedded.ts';
import { askPanel } from './panel.ts';

(globalThis as { marginAsk?: unknown }).marginAsk = Object.freeze({ askPanel, settingsAI, storeEditor });
