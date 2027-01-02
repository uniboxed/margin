// What passes between Ask's panel and the app: what the page may ask (`ask.*` the talk, `ai.*` which AI answers), each
// with its argument checked, what the app says to it (`ask`, `ai`: pushes of their own, never part of the state), and
// the one shape an answer has. The core's list is app/shared/core/src/chat/mod.rs (tests/ask-messages.test.ts holds the
// two to each other). A theme's list of changes has its own beside its page: ui/theme-edit/messages.ts.

/** What the app answered. `notYet`: it's known by name, and nothing answers it yet; `refused`: it was understood and not
 *  done; `gone`: no answer came (the window is closing, the app is busy starting). */
export type Answer<T = unknown> = { ok: true, result: T } | { ok: false, code: 'notYet' | 'refused' | 'gone', error: string };

const TEXT_MAX = 20_000;
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v);
const words = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max;
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
type Check = (arg: any) => Record<string, unknown> | null;
const nothing: Check = () => ({});

/** A list of ids (`about`: what a question is about; `rows`, `parts`), null: not one. */
export const idList = (v: unknown, max = 200): string[] | null => (Array.isArray(v) && v.length <= max && v.every(id) ? [...v] : null);
export const isId = id;
export const isWords = words;
export const isPlain = plain;

/** The maker's model names and allowed Thinking values in each AI row. Null model means Automatic.
 *  Each answer's turn carries model, modelName and thinking for the choice that actually answered. */
export type AskModel = { id: string, name: string, thinking: string[], images: boolean };
export type AskModelChoice = { models: AskModel[], model: string | null, thinking: string | null };
export type AskModelChange = { ai: string, model: string, thinking?: string };

/** What the panel may ask: its argument as it's sent, null when it isn't one. */
export const ASK: Readonly<Record<string, Check>> = Object.freeze({
  'ask.open': nothing,
  'ask.new': nothing,
  'ask.pick': (a) => (id(a?.chat) ? { chat: a.chat } : null),
  'ask.delete': (a) => (id(a?.chat) ? { chat: a.chat } : null), // (`all`: every one)
  'ask.typing': nothing, // (the first letters of a question: the AI is started meanwhile)
  'ask.send': (a) => {
    if (a?.addOn !== undefined) return id(a.addOn) && Number.isSafeInteger(a.revision) && a.revision > 0
      ? { addOn: a.addOn, revision: a.revision } : null;
    const about = a?.about === undefined ? [] : idList(a.about, 20);
    return words(a?.text, TEXT_MAX) && about ? { text: a.text, about } : null;
  },
  'ask.stop': nothing,
  // (`fields`: what the person changed in a card before pressing: words, numbers and switches by their field's id.)
  'ask.press': (a) => {
    // Choices are numbered from zero. A string "0" is a different button to the machine.
    if (!id(a?.card) || !(id(a.button) || (Number.isSafeInteger(a.button) && a.button >= 0 && a.button < 200))) return null;
    if (a.fields === undefined) return { card: a.card, button: a.button };
    const fields = plain(a.fields) ? Object.entries(a.fields) : null;
    const fits = fields && fields.length <= 40 && fields.every(([k, v]) => id(k) && (typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= TEXT_MAX)));
    return fits ? { card: a.card, button: a.button, fields: Object.fromEntries(fields) } : null;
  },
  'ask.sent': nothing,
  'ask.drawing': (a) => {
    if (!id(a?.id) || [a.guide, a.fault, a.fits].filter((v) => v !== undefined).length !== 1) return null;
    if (words(a.guide, 96 * 1024)) return { id: a.id, guide: a.guide };
    if (words(a.fault, 800)) return { id: a.id, fault: a.fault };
    // (`seen`: how a big change came out, for the AI to look over once.)
    if (a.fits !== true || (a.seen !== undefined && !words(a.seen, 32 * 1024))) return null;
    return { id: a.id, fits: true, ...(a.seen !== undefined && { seen: a.seen }) };
  },
  'ai.list': nothing,
  'ai.usage': (a) => (id(a?.ai) ? { ai: a.ai } : null),
  'ai.use': (a) => (id(a?.ai) ? { ai: a.ai } : null),
  // Empty model restores Automatic. An omitted or empty Thinking value restores the maker's default.
  'ai.model': (a) => {
    if (!id(a?.ai) || typeof a.model !== 'string' || !/^[A-Za-z0-9._:/@-]{0,100}$/.test(a.model)) return null;
    if (a.thinking === undefined) return { ai: a.ai, model: a.model };
    if (a.thinking !== '' && (!a.model || !id(a.thinking))) return null;
    return { ai: a.ai, model: a.model, thinking: a.thinking };
  },
  // (Where an AI on this computer listens; 0: found by itself.)
  'ai.port': (a) => (Number.isSafeInteger(a?.port) && a.port >= 0 && a.port <= 65_535 ? { port: a.port } : null),
  // (`code`: the one a sign-in page shows to be typed in here. A key never comes this way: the app asks for it itself.)
  'ai.setup': (a) => {
    if (!id(a?.ai) || !id(a.step)) return null;
    if (a.code === undefined) return { ai: a.ai, step: a.step };
    return words(a.code, 400) ? { ai: a.ai, step: a.step, code: a.code.trim() } : null;
  },
  'ai.stop': (a) => (id(a?.ai) ? { ai: a.ai } : null),
});

/** What the app says to the panel: a piece of a talk (`rev`: its place in the order; `add`: what's new in it), or the AIs
 *  there are and how each is. */
export type AskPush = { type: 'ask', chat: string, rev: number, add: unknown[], all?: Record<string, unknown> }
  | { type: 'ask.sent', text: string }
  | { type: 'ask.refused', text: string }
  | { type: 'ai', rows: Record<string, unknown>[] };

/** An app's push read, null: not one of them. What's in `add` and `rows` is the panel's to check, piece by piece. */
export function askPush(msg: any): AskPush | null {
  if (msg?.type === 'ask.sent' && typeof msg.text === 'string') return { type: 'ask.sent', text: msg.text };
  if (msg?.type === 'ask' && typeof msg.refused === 'string') return { type: 'ask.refused', text: msg.refused };
  if (msg?.type === 'ask') return id(msg.chat) && Number.isSafeInteger(msg.rev) && msg.rev >= 0 && Array.isArray(msg.add) ? { type: 'ask', chat: msg.chat, rev: msg.rev, add: msg.add, ...(plain(msg.all) && { all: msg.all }) } : null;
  if (msg?.type === 'ai') return Array.isArray(msg.rows) ? { type: 'ai', rows: msg.rows.filter(plain).slice(0, 40) } : null;
  return null;
}

/** An app's answer read (its JSON, or what it says as one): always one of the shapes, whatever came. */
export function answerOf(said: any): Answer {
  if (said?.ok === true) return { ok: true, result: said.result };
  if (said?.ok === false) return { ok: false, code: said.code === 'notYet' ? 'notYet' : 'refused', error: String(said.error ?? '').slice(0, 300) };
  return { ok: false, code: 'gone', error: 'no answer' };
}
