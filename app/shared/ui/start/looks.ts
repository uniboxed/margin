import { BUILTIN_FACTS } from '../theme-store/catalogue.ts';

const FIRST = ['arcadia', 'liquid-glass', 'material', 'luna', 'macintosh', 'duolingo'];
/** Every look, six quite different ones first. */
export const LOOKS = [...FIRST.map(id => BUILTIN_FACTS.find(t => t.id === id)!), ...BUILTIN_FACTS.filter(t => !FIRST.includes(t.id))];
export const ALL = `All ${BUILTIN_FACTS.length} Looks`;
