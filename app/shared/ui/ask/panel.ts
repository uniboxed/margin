// What's inside Ask's panel: the talk, or the theme's two faces (its controls, the list of its changes). It's a script of
// its own (index.ts, dist/app/ask.js), read the first time the panel is opened: the page around it (ui/behaviors/ask.ts)
// draws the box, puts it over the page and closes it, and imports no more than these types.
import type { Host } from '../host.ts';

/** What the panel shows: the talk, the controls of the theme shown, or the list of its changes. */
export type Face = 'talk' | 'edit' | 'changes';

export interface AskAt {
  /** The panel's own box, empty, in its closed root. */
  box: HTMLElement,
  face: Face,
  /** The app's side of it: a request with its answer, and what the app says by itself (ui/ask/messages.ts). */
  host: Pick<Host, 'ask' | 'onAsk'>,
  close(): void,
}

export interface AskPanel {
  /** Another of its faces shown, in the same box. */
  show(face: Face): void,
  /** Where the keys go as it opens; null: the box itself. */
  field(): HTMLElement | null,
  /** The box is closed. The talk and what's asked go on in the app. */
  destroy(): void,
}

const FIELDS: Readonly<Record<Face, string>> = { talk: 'Ask', edit: 'Edit Theme', changes: 'Changes' };

/** (Empty for now: a field with the face's name, for the box, its keys and its place to be tried.) */
export function askPanel({ box, face }: AskAt): AskPanel {
  const field = box.ownerDocument.createElement('textarea');
  const show = (next: Face) => { field.setAttribute('aria-label', FIELDS[next]); };
  show(face);
  box.append(field);
  return { show, field: () => field, destroy: () => field.remove() };
}
