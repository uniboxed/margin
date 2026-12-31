// Margin's built-in themes, read from the app itself (app/shared/ui/themes), so a theme that's renamed, added or taken out there is so here too.
import { PACKAGE_THEMES } from '../../../../app/shared/ui/themes/packages.ts';
const told = import.meta.glob('../../../../app/shared/ui/themes/*/theme.json', { eager: true, import: 'default' }), at = id => told[`../../../../app/shared/ui/themes/${id}/theme.json`];
export const THEMES = PACKAGE_THEMES.map(id => ({ id, name: at(id).name, tagline: at(id).tagline }));
export const theme = id => THEMES.find(t => t.id === id);

// Their pictures: the theme store's own.
const pictures = import.meta.glob('../../../../app/shared/ui/theme-store/pictures/*.card.*.webp', { eager: true, query: '?url', import: 'default' });
export const picture = (id, look = 'light') => pictures[`../../../../app/shared/ui/theme-store/pictures/${id}.card.${look}.webp`];

const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'], ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** A number from 20 to 59 in words. */
export const words = n => TENS[n / 10 | 0] + (n % 10 ? '-' + ONES[n % 10] : '');
export const upper = s => s[0].toUpperCase() + s.slice(1);
