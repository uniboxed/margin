// A space's or a folder's icon: one whole character as a person sees it (an emoji of any length, a letter, a symbol),
// kept as text so that every theme, menu and message draws it. Pure.

/** The longest the library keeps (UTF-16 units: margin-core's state.rs `str(_, 16)`): every emoji there is fits. */
export const ICON_MAX = 16;
const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** The whole characters in what's typed, blanks left out. */
export const iconsIn = (text: unknown): string[] => [...characters.segment(String(text ?? ''))].map((s) => s.segment)
  // eslint-disable-next-line no-control-regex
  .filter((s) => s.trim() && !/[\u0000-\u001f\u007f]/.test(s) && s.length <= ICON_MAX);

/** The one icon a field holds: the character just typed in place of the one there (`before`); '' for none. */
export function oneIcon(text: unknown, before = ''): string {
  const all = iconsIn(text);
  const had = all.length > 1 ? all.indexOf(before) : -1;
  if (had >= 0) all.splice(had, 1);
  return all.at(-1) ?? '';
}

/** Whether it's an emoji (or a flag), not a letter, digit or plain symbol. */
export const isEmoji = (icon: string) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(icon) && !icon.endsWith('\ufe0e');
