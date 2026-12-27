// `#engine/capabilities` unbuilt (unit tests in Node: package.json "imports"): an engine's capabilities, by the
// extension's own URL scheme. A build resolves `#engine/capabilities` to its own engine's alone (scripts/build.ts).
import { capabilities as safari } from '../engines/webkit/safari/capabilities.ts';
import { capabilities as chrome } from '../engines/chromium/capabilities.ts';
import { capabilities as firefox } from '../engines/gecko/capabilities.ts';

// Each build's, by its name.
export const CAPABILITIES = { safari, chrome, firefox };
const detect = () => {
  try {
    const api = (globalThis as any).browser ?? (globalThis as any).chrome;
    const at = String(api?.runtime?.getURL?.('') ?? '');
    return at.startsWith('safari-web-extension:') ? 'safari' : at.startsWith('moz-extension:') ? 'firefox' : 'chrome';
  } catch {
    return 'chrome';
  }
};
export const capabilities = CAPABILITIES[detect()];
