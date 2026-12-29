// A show step names a place, never a command, a selector or a script. Use the same actions as
// the buttons, with the person's words in the search box where the place has one.
type Show = { place?: unknown, id?: unknown, setting?: unknown, words?: unknown };
type Press = (name: string, target?: string, search?: string) => void;

export function showFromAsk(msg: Show, press: Press, label: (id: string) => string | undefined) {
  const search = (typeof msg.words === 'string' ? msg.words.trim() : '').slice(0, 100);
  switch (msg.place) {
    case 'settings': {
      const field = typeof msg.setting === 'string' ? label(msg.setting) : undefined;
      return press('settings.open', undefined, field || search);
    }
    case 'themes': return press('themes.open', undefined, search.slice(0, 80));
    case 'brief': return press('brief.open');
    case 'history': case 'downloads': case 'media': return press('activity.' + msg.place, undefined, search);
    case 'easels': return typeof msg.id === 'string' && msg.id ? press('easel.open', msg.id) : press('library.open', 'easels', search);
    case 'archive': case 'spaces': return press('library.open', msg.place, search);
    case 'site_looks': return press('library.open', 'boosts', search);
    case 'link_rules': return press('library.open', 'routing', search);
  }
}
