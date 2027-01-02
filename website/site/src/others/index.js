// The list (list.js) as the site uses it: only what may be shown, by its place in the live window.
import { OTHERS, OWNERS, WITHOUT } from './list.js';
import places from './places.json';
export const shown = OTHERS.filter(o => !WITHOUT.includes(o.owner)), owners = Object.entries(OWNERS).filter(([id]) => shown.some(o => o.owner === id));
const at = Object.fromEntries(shown.map(o => [o.slot, o]));
/** What stands in a place, or undefined where the drawn page or app does. */
export const real = slot => at[slot];
/** Its pictures, narrowest first: how wide, how high, the color under them, the links in them; of an app's window the color of its top too (over), and its three buttons (buttons). */
export const sizes = slot => Object.entries(places[slot] ?? {}).map(([w, p]) => ({ w: +w, ...p })).sort((a, b) => a.w - b.w);
export const picture = (slot, w, dark) => `/others/pictures/${slot}-${w}${dark ? '-dark' : ''}.avif`, icon = slot => at[slot].icon && `/others/icons/${at[slot].icon}`;
/** Every file of theirs that goes out with the site. */
export const files = [...new Set(shown.flatMap(o => [...(o.icon ? [icon(o.slot)] : []), ...sizes(o.slot).flatMap(({ w }) => [picture(o.slot, w), ...(o.dark === 'too' ? [picture(o.slot, w, true)] : [])])]))].map(f => f.slice('/others/'.length));
