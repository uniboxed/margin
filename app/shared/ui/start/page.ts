import type { Rt } from '../runtime.ts';
import type { View } from './messages.ts';

export function startPage(rt: Rt, root: ShadowRoot, view?: View) {
  const title = rt.doc.createElement('h1');
  title.textContent = 'Set Up';
  root.append(title);
  return { draw(_next?: View) {}, destroy() {} };
}
