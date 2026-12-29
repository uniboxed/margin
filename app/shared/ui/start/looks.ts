import { BUILTIN_FACTS } from '../theme-store/catalogue.ts';

export const LOOKS = ['arcadia', 'liquid-glass', 'material', 'luna', 'macintosh', 'duolingo'].map(id => BUILTIN_FACTS.find(t => t.id === id)!);
export const ALL = `All ${BUILTIN_FACTS.length} Looks`;
