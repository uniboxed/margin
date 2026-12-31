// What Set Up stands on: the sky behind Margin's logo, one for each page of it, from dawn to dusk and round to dawn again.
// It's kept as the pages come and go, so a page turned only changes its light. Only opacity and transform move.
import { APP_ICONS } from '../app-icons.ts';
import type { Face } from './faces.ts';

export const SKIES: Readonly<Record<Face, string>> = { hello: 'dawn', where: 'noon', here: 'pink-hour', looks: 'sunset', steps: 'dusk', ready: 'dawn' };
export const skyOf = (id: string) => (APP_ICONS.find((i) => i.id === id) ?? APP_ICONS[0]).sky;

export function scene(doc: Document) {
  const el = doc.createElement('div');
  el.className = 'sky';
  el.setAttribute('aria-hidden', 'true');
  for (const part of ['sun', 'cloud low', 'cloud right', 'cloud high', 'shade']) {
    const i = doc.createElement('i');
    i.className = part;
    el.append(i);
  }
  let now = '';
  return {
    el,
    /** `hidden`: nobody sees it yet, so it's simply there. */
    to(face: Face, hidden = false) {
      const id = SKIES[face];
      if (id === now) return;
      const tone = doc.createElement('i'), was = [...el.querySelectorAll('.tone')];
      tone.className = now && !hidden ? 'tone in' : 'tone';
      tone.style.backgroundImage = `linear-gradient(${skyOf(id)})`;
      now = id;
      if (was.length) was.at(-1)!.after(tone); else el.prepend(tone);
      // (The one under it goes once it's covered. Turned twice at once: every one under the last.)
      const covered = () => { for (const t of was) t.remove(); };
      if (tone.className === 'tone' || doc.defaultView!.matchMedia('(prefers-reduced-motion:reduce)').matches) covered();
      else tone.addEventListener('animationend', covered, { once: true });
    },
  };
}

/** The round opening of Margin's logo, the night going and the sun coming up in it. */
export function opening(doc: Document) {
  const el = doc.createElement('div');
  el.className = 'opening';
  el.setAttribute('aria-hidden', 'true');
  for (const part of ['air', 'sun', 'cloud low', 'cloud right']) {
    const i = doc.createElement('i');
    i.className = part;
    if (part === 'air') i.style.backgroundImage = `linear-gradient(${NIGHT_TO_DAWN})`;
    el.append(i);
  }
  return el;
}
// Twice the opening's height: night above, dawn below it.
const NIGHT_TO_DAWN = '#030407,#0a1024 20%,#16244e 38%,#0a1330 50%,#17306a 61%,#3f72cc 73%,#86b4f7 82%,#cfe1fa 91%,#fbf3e8';
