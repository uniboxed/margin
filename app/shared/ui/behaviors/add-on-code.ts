// The place for a card, reached only when this app has the addOns feature.
import type { AddOn } from '../add-ons.ts';
import type { Rt } from '../runtime.ts';

export function installCode(rt: Rt) {
  const unavailable = (_row: AddOn) => { rt.showToast('This version can’t run that add-on.'); };
  return { mount: (_row: AddOn, _card: HTMLElement) => () => {}, press: unavailable, permissions: unavailable };
}
