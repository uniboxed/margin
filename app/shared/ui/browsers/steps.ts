// The steps and their words, shared by Settings, Set Up and a page waiting to open.
/** One browser as Margin.app says it (`browserSetup.browsers[]`); a fact it doesn't say is left out. */
export type BrowserFacts = {
  id: string, name: string, short?: string, installed: boolean,
  running?: boolean, outside?: boolean, linked?: boolean,
  extension?: 'on' | 'off' | 'missing' | 'unknown', profiles?: number,
  hostFile?: 'ok' | 'missing' | 'other',
  /** Margin is added to it from a file (Firefox's .xpi), not from a folder. */
  fromFile?: boolean,
  /** Margin in it may run on every website (Safari's, as its copy said it last). */
  sites?: boolean,
};
export const BROWSER_IDS = /^[a-z]{2,12}$/;
export const FIX_ACTIONS = ['register', 'extensions', 'quit', 'access'] as const;
export type BrowserFix = typeof FIX_ACTIONS[number];

type Need = {
  id: string,
  /** Whether this browser says this fact at all (none: the need isn't one of its). */
  applies: (b: BrowserFacts) => boolean,
  ok: (b: BrowserFacts) => boolean,
  /** The step, when it isn't met: what to do, and how or why. */
  step: (b: BrowserFacts) => string,
  how: (b: BrowserFacts) => string,
  fix?: { action: BrowserFix, label: string },
};
/** What a browser needs to work in Margin, in the order it's set up: `{name}` its name, `{short}` its short one. */
export const BROWSER_NEEDS: readonly Need[] = Object.freeze([
  {
    id: 'installed', applies: () => true, ok: (b) => b.installed,
    step: () => 'Install {name}', how: () => 'It isn’t on this Mac.',
  },
  {
    id: 'hostFile', applies: (b) => b.hostFile != null, ok: (b) => b.hostFile === 'ok',
    step: () => 'Connect {short} to Margin',
    how: (b) => b.hostFile === 'other' ? '{short} is connected to another copy of Margin.' : 'It lets the two reach each other.',
    fix: { action: 'register', label: 'Connect {short}' },
  },
  {
    // (Linked: added and on, whatever its profiles' files say, as with a profile kept in a folder of its own.)
    id: 'extension', applies: (b) => b.extension != null, ok: (b) => b.extension === 'on' || b.linked === true,
    step: (b) => b.sites != null || b.extension === 'off' ? 'Turn on Margin in {short}' : b.extension === 'unknown' ? 'Check that Margin is in {short}' : 'Add Margin to {short}',
    how: (b) => b.sites != null ? 'In {short}’s list, tick Margin.' : b.extension === 'off' ? 'It’s there, but turned off. Turn it on in {short}’s list of extensions.'
      : b.extension === 'unknown' ? 'Margin couldn’t read {short}’s extensions. Make sure Margin is there and turned on.'
      : b.fromFile ? 'In {short}’s list of extensions, open the gear menu, choose Install Add-on From File, and pick the firefox-extension file that came with Margin.'
      : 'In {short}’s list of extensions, turn on Developer mode, choose Load unpacked, and pick the chromium-extension folder that came with Margin.',
    fix: { action: 'extensions', label: 'Open {short}’s Extensions' },
  },
  {
    id: 'sites', applies: (b) => b.sites != null, ok: (b) => b.sites === true,
    step: () => 'Allow Margin on every website', how: () => 'Choose Margin, then Edit Websites, and allow it on every website.',
    fix: { action: 'extensions', label: 'Open {short}’s Extensions' },
  },
  {
    id: 'outside', applies: (b) => b.outside != null, ok: (b) => b.outside !== true,
    step: () => 'Quit {short} once', how: () => 'It’s open outside Margin. It opens again inside Margin. Text you typed there, unfinished downloads and private windows are lost.',
    fix: { action: 'quit', label: 'Quit {short}' },
  },
  {
    // (Only while it runs: one that isn't open connects as Margin opens it for a page.)
    id: 'linked', applies: (b) => b.linked != null && b.running === true, ok: (b) => b.linked === true,
    step: () => 'Wait for {short}', how: () => 'It’s open but hasn’t connected to Margin yet. If it doesn’t, quit it and open a page in Margin.',
  },
] satisfies Need[]);

/** The browsers Margin.app says, each only with the facts it gave and their kinds as they should be. */
export function browserList(setup: unknown): BrowserFacts[] {
  const list = (setup as { browsers?: unknown } | null)?.browsers;
  if (!Array.isArray(list)) return [];
  const out: BrowserFacts[] = [];
  const one = <T extends string>(v: unknown, ok: readonly T[]) => (ok.includes(v as T) ? v as T : undefined);
  for (const b of list.slice(0, 8)) {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !BROWSER_IDS.test(b.id) || out.some((o) => o.id === b.id)) continue;
    const facts: BrowserFacts = { id: b.id, name: typeof b.name === 'string' ? b.name : b.id, installed: b.installed === true };
    if (typeof b.short === 'string') facts.short = b.short;
    for (const k of ['running', 'outside', 'linked', 'fromFile', 'sites'] as const) if (typeof b[k] === 'boolean') facts[k] = b[k];
    const ext = one(b.extension, ['on', 'off', 'missing', 'unknown'] as const);
    if (ext) facts.extension = ext;
    if (Number.isInteger(b.profiles) && b.profiles >= 0) facts.profiles = b.profiles;
    const host = one(b.hostFile, ['ok', 'missing', 'other'] as const);
    if (host) facts.hostFile = host;
    out.push(facts);
  }
  return out;
}


export type Step = { id: string, title: string, how: string, button: string, action: string, browser: string, done: boolean };

// Older hosts name the pane in "access". They don't send the separate name or show a card there.
export function accessStep(access: string, name?: string): Step {
  const old = access === 'accessibility' || access === 'protection';
  const how = old ? 'macOS asks for your permission first. ' + (access === 'accessibility'
    ? 'In System Settings, turn on Margin.' : 'In System Settings, allow Margin to place windows for every app.')
    : access === 'some' ? 'macOS lets Margin place only some apps. Take Margin out with −, add it again, and choose “Override System Protections”.'
    : access === 'again' ? 'macOS needs Margin to open once more. You’ll be back right here.'
    : 'Margin puts your browser’s windows and your apps inside its own window, and presses their buttons for you.' + (name ? ` macOS calls that “${name}”.` : '');
  return { id: 'access', title: old ? 'Let Margin show your apps and pages' : 'Let Margin place windows', how,
    button: access === 'again' ? 'Open Margin Again' : 'Open System Settings',
    browser: 'margin', action: access === 'again' ? 'again' : 'access', done: access === 'on' };
}

/** The one place where Set Up needs to know how Settings describes a browser. */
export function stepsFor(setup: any, id?: string): Step[] {
  const all = browserList(setup);
  const b = all.find(row => row.id === (id || setup?.chosen)) ?? all[0];
  if (!b || setup?.older) return [];
  const short = b.short || b.name;
  const words = (s: string) => s.replaceAll('{short}', short).replaceAll('{name}', b.name);
  const steps: Step[] = [];
  for (const n of BROWSER_NEEDS) {
    if (!n.applies(b) || n.id === 'outside' || n.id === 'linked' || n.id === 'installed' && b.installed) continue;
    steps.push({ id: n.id, title: words(n.step(b)), how: words(n.how(b)), done: n.ok(b), browser: b.id,
      button: n.fix ? words(n.fix.label) : `Get ${short}`, action: n.fix?.action ?? 'get' });
    if (!b.installed) return steps;
  }
  if (setup.access) steps.push(accessStep(setup.access, setup.accessName));
  if (steps.every(s => s.done) && b.outside) {
    const quit = BROWSER_NEEDS.find(n => n.id === 'outside')!;
    steps.push({ id: 'outside', title: words(quit.step(b)), how: words(quit.how(b)), done: false, browser: b.id, button: words(quit.fix!.label), action: 'quit' });
  }
  return steps;
}
