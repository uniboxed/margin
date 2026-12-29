// The machine owns the talk. The page keeps a drawing of it, by turn and by card, so a word arriving never redraws
// somebody's earlier answer, or the form they're still editing.
import { isId, isPlain, type AskPush } from './messages.ts';

export type Data = Record<string, unknown>;
export const words = (v: unknown): string => typeof v === 'string' ? v : '';
export const list = (v: unknown): Data[] => Array.isArray(v) ? v.filter(isPlain) : [];
export const rowsOf = (v: unknown) => list(v).filter((r) => isId(r.id) && words(r.name));
export type Turn = { n: number, who: string, name: string, model: string, modelName: string, text: string, end: string, note: string, small: string, cards: Map<string, Data> };
type Chat = Extract<AskPush, { type: 'ask' }>;
const BATCH = 50;
const index = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;

export function when(until: unknown) {
  if (!Number.isFinite(until) || !Number.isFinite(new Date(Number(until)).getTime())) return 'later';
  const date = new Date(Number(until));
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? `at ${time}` : `on ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${time}`;
}
export const timed = (text: unknown, until: unknown) => words(text).replaceAll('{until}', () => when(until));

export class Talk {
  chat = '';
  rev = -1;
  turns = new Map<number, Turn>();
  earlier: Data[] = [];
  private limit = BATCH;
  get shown() { return Array.from(this.turns.values()).slice(-this.limit); }
  showEarlier() { this.limit += BATCH; }
  busy = false;
  doing = '';
  warning = '';
  code = '';
  rows: Data[] = [];
  /** The field and card edits survive a space's window being drawn anew, never on disk. */
  draft = '';
  queued = '';
  about: string[] = [];
  edits = new Map<string, Record<string, string>>();
  get chosen() { return this.rows.find((r) => r.chosen === true); }
  get last() { return Array.from(this.turns.values()).at(-1); }
  get title() { return words(this.earlier.find((r) => r.id === this.chat)?.name) || 'Ask'; }
  get waiting() {
    const open = Array.from(this.last?.cards.values() ?? []).filter((c) => c.state === 'open');
    return open.find((c) => ['permission', 'choice', 'question', 'address', 'connect', 'feature', 'report'].includes(words(c.kind)));
  }
  get status() {
    const last = this.last, waiting = this.waiting;
    if (this.warning && !this.busy) return { kind: 'error', text: this.warning };
    const cards = Array.from(last?.cards.values() ?? []);
    const error = cards.find((c) => c.state === 'open' && ['trouble', 'limit'].includes(words(c.kind)));
    const done = cards.find((c) => c.kind === 'done');
    if (waiting) return { kind: 'question', text: words(waiting.title) || 'Finish setting up your AI' };
    if (error) return { kind: 'error', text: timed(error.title, error.until) };
    if (this.busy) return { kind: 'busy', text: this.doing || (last?.name ? `Asking ${last.name}…` : 'Working…') };
    const undo = done?.state === 'open' && isPlain(done.main) && done.main.words === 'Undo' ? words(done.id) : '';
    return { kind: 'done', text: last?.note || words(done?.said) || words(done?.title) || (last ? 'Answer ready' : 'Ask'), undo };
  }

  take(msg: Chat) {
    if (msg.chat === this.chat && msg.rev <= this.rev) return 'old';
    if (!msg.all && this.chat && (this.chat !== msg.chat || msg.rev !== this.rev + 1)) return 'missed';
    const all = msg.all;
    if (all) {
      if (msg.chat !== this.chat) {
        this.limit = BATCH;
        this.edits.clear();
        if (this.chat) this.draft = this.queued = '';
      }
      this.turns.clear();
      this.earlier = rowsOf(all.talks);
      this.busy = all.busy === true;
      this.warning = this.code = this.doing = '';
      for (const t of list(all.turns)) this.turn(t);
      for (const c of list(all.cards)) this.card(c);
    }
    this.chat = msg.chat;
    this.rev = msg.rev;
    let justWords = !all;
    for (const a of list(msg.add)) {
      if (typeof a.words !== 'string' && a.doing !== null) justWords = false;
      if (isPlain(a.turn) && this.turn(a.turn)) {
        this.busy = true;
        this.doing = this.code = '';
      }
      if (index(a.gone)) this.turns.delete(a.gone);
      if ('doing' in a) this.doing = words(a.doing);
      if (a.nearly) this.warning = timed(a.nearly, a.until);
      if (a.code) this.code = words(a.code);
      if (!index(a.n)) continue;
      const t = this.turns.get(a.n);
      if (!t) continue;
      if (isPlain(a.card)) {
        this.card(a);
        // A choice before the AI starts isn't running work. A question in the middle of a turn is.
        if (t.who === 'person' && a.card.state === 'open') this.busy = false;
      }
      if (typeof a.model === 'string') t.model = a.model;
      if (typeof a.modelName === 'string') t.modelName = a.modelName;
      if (a.small) t.small = words(a.small);
      if (typeof a.text === 'string') t.text = a.text;
      if (typeof a.words === 'string') t.text += a.words;
      if (a.end) {
        t.end = words(a.end);
        t.note = words(a.note);
        this.busy = false;
        this.doing = '';
      }
    }
    return justWords ? 'words' : 'changed';
  }

  private turn(t: Data) {
    if (!index(t.n) || !words(t.who)) return false;
    this.turns.set(t.n, { n: t.n, who: words(t.who), name: words(t.name), model: words(t.model), modelName: words(t.modelName), text: words(t.text), end: words(t.end), note: '', small: '', cards: new Map() });
    return true;
  }
  private card(a: Data) {
    const c = a.card;
    if (!index(a.n) || !isPlain(c) || !isId(c.id) || !words(c.kind)) return;
    this.turns.get(a.n)?.cards.set(c.id, c);
    if (c.state !== 'open') this.edits.delete(c.id);
  }
}
