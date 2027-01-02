// The themes the site shows, in its own order (the app keeps its own: app/shared/ui/themes/packages.ts).
import { PACKAGE_THEMES } from '../../../../app/shared/ui/themes/packages.ts';
const FIRST = ['arcadia', 'dots', 'crowd', 'material', 'pixel', 'omarchy'], NOT = ['blocks']; // NOT: in the app, and not on the site
export const ORDER = [...FIRST, ...PACKAGE_THEMES].filter((id, i, all) => PACKAGE_THEMES.includes(id) && !NOT.includes(id) && all.indexOf(id) === i);
