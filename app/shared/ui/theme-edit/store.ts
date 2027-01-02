import { within } from '../ask/embedded.ts';
import type { Rt } from '../runtime.ts';
import { themeEditor } from './editor.ts';

export function storeEditor(rt: Rt, mount: HTMLElement, theme: string, tryIt: () => void) {
  const editor = themeEditor(rt, { theme, mode: 'edit', tryIt });
  within(rt, mount).append(editor.box);
  return editor;
}
