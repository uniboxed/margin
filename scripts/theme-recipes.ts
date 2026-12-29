// The chat runs in the core, before there's a window to draw in. Give it the same ready looks and combinations of
// fields as the page, so a short answer can be written down in full in the first change, then edited like any other.
import { READY_LOOKS, readyTheme, type ReadyLook } from '../app/shared/ui/ready-looks.ts';
import { fromWords, WORDS } from '../app/shared/ui/theme-words.ts';
import { ALSO, NAMED } from '../app/shared/ui/palette.ts';
import { keptValues } from '../app/shared/ui/theme-made.ts';

/** A space can override a theme's preferred appearance. Draw both sides, even for an always-dark look. */
export function readyIn(look: ReadyLook, mode: 'light' | 'dark') {
  const saved = keptValues(readyTheme(look).values);
  if (saved.marginScheme !== mode) delete saved.marginScheme;
  return saved;
}

export function themeRecipes() {
  const ready = READY_LOOKS.map((l) => ({ ...readyTheme(l), names: l.for }));
  const defaults = Object.fromEntries((['font', 'pattern', 'tabs', 'room'] as const).flatMap((field) => WORDS[field].map((word) => {
    const key = field === 'room' ? 'rows' : field;
    const { ground, accent, [key]: value = word, ...rest } = fromWords({ [field]: word }).values;
    return [`${key}.${value}`, rest];
  })));
  const colors: Record<string, string> = { ...NAMED, ...Object.fromEntries(Object.entries(ALSO).map(([name, color]) => [name, NAMED[color]])) };
  return { ready, defaults, colors };
}
