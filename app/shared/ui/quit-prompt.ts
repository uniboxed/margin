// Margin's quit prompt (margin-core session/quit.rs: when it asks, what each choice does, what it says; the Mac's
// QuitPrompt.swift draws its own, which may move onto this page later): the page of its own small window, centred on
// Margin's window above whatever is hosted there. The question, the note the app sends (QuitSummary::note: numbers
// and Margin's own words only), and three choices, as Arc's: Always quit, Cancel (Escape), Quit (Enter). The app's
// side says `left` when the prompt loses the keys or the front; the page never does. OS-neutral.
import { pickBridge, type Post } from './overlay-bridge.ts';
import { lookFrom, ownVars, type OwnLook } from './own-tokens.ts';

export const QUESTION = 'Are you sure you want to quit Margin?';

export type Choice = 'quit' | 'always' | 'cancel';

/// What a key does while the prompt is up (`KeyboardEvent.key`): Enter quits, Escape cancels.
export function keyChoice(key: string): Choice | null {
  if (key === 'Enter') return 'quit';
  if (key === 'Escape') return 'cancel';
  return null;
}

/// The message that tells the app a choice.
export function choiceMessage(choice: Choice): { op: 'quitChoice', choice: Choice } {
  return { op: 'quitChoice', choice };
}

/// Its card's height for the app (CSS pixels, whole, up): its window then fits the card, whatever the note's lines.
export function sizeMessage(height: number): { op: 'size', height: number } {
  return { op: 'size', height: Math.ceil(height) };
}

function button(label: string, badge: string | null, className: string, onPick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  if (badge) {
    const k = document.createElement('kbd');
    k.textContent = badge;
    b.append(k);
  }
  b.addEventListener('click', onPick);
  return b;
}

/// The page in the theme's look (ui/own-tokens.ts, the app's `hello`): its colours, corners, edges and type.
function dress(look: OwnLook) {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(ownVars(look))) root.style.setProperty(name, value);
  root.style.colorScheme = look.mode ?? 'light dark';
  root.dataset.own = look.light.hi ? 'raised' : '';
}

/// The prompt drawn in the page's card with its note (text, never markup), each choice told once.
function draw(post: Post, note: string) {
  let told = false;
  const pick = (choice: Choice) => {
    if (told) return;
    told = true;
    void post(choiceMessage(choice)).catch(() => {});
  };
  const card = document.createElement('main');
  card.className = 'card';
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-labelledby', 'question');
  card.setAttribute('aria-describedby', 'note');
  const title = document.createElement('h1');
  title.id = 'question';
  title.textContent = QUESTION;
  const text = document.createElement('p');
  text.id = 'note';
  text.textContent = note;
  const row = document.createElement('div');
  row.className = 'buttons';
  const quit = button('Quit', '↩', 'quit', () => pick('quit'));
  row.append(
    button('Always quit', null, 'plain always', () => pick('always')),
    button('Cancel', 'esc', 'plain', () => pick('cancel')),
    quit,
  );
  card.append(title, text, row);
  document.body.replaceChildren(card);
  void post(sizeMessage(card.getBoundingClientRect().height)).catch(() => {});
  document.addEventListener('keydown', (e) => {
    const choice = keyChoice(e.key);
    if (!choice) return;
    e.preventDefault();
    pick(choice);
  });
  quit.focus();
}

async function start() {
  const post = pickBridge(globalThis);
  if (!post) return;
  const hello = await post({ op: 'hello' }).catch(() => null);
  const text = typeof hello === 'string' ? JSON.parse(hello) : hello;
  const note = typeof text?.note === 'string' ? text.note : '';
  const look = lookFrom(text?.look);
  if (look) dress(look);
  draw(post, note);
}

if (typeof document !== 'undefined') void start();
