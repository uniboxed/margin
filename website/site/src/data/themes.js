// Margin's built-in themes, read from the app itself (app/shared/ui/themes), so a theme that's renamed, added or taken out there is so here too.
import { ORDER } from './order.js';
const told = import.meta.glob('../../../../app/shared/ui/themes/*/theme.json', { eager: true, import: 'default' }), at = id => told[`../../../../app/shared/ui/themes/${id}/theme.json`];
export const THEMES = ORDER.map(id => ({ id, name: at(id).name, tagline: at(id).tagline }));

// Their pictures: the theme store's own.
const pictures = import.meta.glob('../../../../app/shared/ui/theme-store/pictures/*.card.*.webp', { eager: true, query: '?url', import: 'default' });
export const picture = (id, look = 'light') => pictures[`../../../../app/shared/ui/theme-store/pictures/${id}.card.${look}.webp`];
