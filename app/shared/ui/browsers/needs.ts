// The steps and their words, shared by Settings, Set Up and a page waiting to open.
/** One browser as Margin.app says it (`browserSetup.browsers[]`); a fact it doesn't say is left out. */
export type BrowserFacts = {
  id: string, name: string, short?: string, installed: boolean,
  names?: { id: string, name: string }[], tabbed?: boolean, state?: BrowserState, icon?: string, stage?: string, way?: string, corner?: string,
  /** What to press on Margin's page in the Chrome Web Store (way `store`). */
  press?: string,
  running?: boolean, outside?: boolean, linked?: boolean,
  extension?: 'on' | 'off' | 'missing' | 'unknown', profiles?: number,
  hostFile?: 'ok' | 'missing' | 'other',
  /** Margin is added to it from a file (Firefox's .xpi), not from a folder. */
  fromFile?: boolean,
  /** Margin in it may run on every website (Safari's, as its copy said it last). */
  sites?: boolean,
  /** Safari's own settings that suit Margin (EXTRAS), as last seen: its Compact tabs, and Margin for its new windows and tabs. */
  compact?: boolean, newTabs?: boolean,
  /** Whether its Margin is let into its private windows (its copy's `privateAccess`): none, not known. */
  privateAccess?: boolean,
};
const STATES = ['ready', 'new', 'steps', 'closing', 'asking', 'unconnected', 'elsewhere', 'silent', 'outside', 'gone'] as const;
export type BrowserState = typeof STATES[number];
export const BROWSER_IDS = /^[a-z]{2,12}$/;
export const FIX_ACTIONS = ['register', 'extensions', 'quit', 'access', 'get', 'show', 'check', 'settings', 'compact', 'newTabs'] as const;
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
  /** What to press in its settings, where Margin couldn't do it itself. */
  asked?: string,
};
/** What a browser needs to work in Margin, in the order it's set up: `{name}` its name, `{short}` its short one. */
export const BROWSER_NEEDS: readonly Need[] = Object.freeze([
  {
    id: 'installed', applies: () => true, ok: (b) => b.installed,
    step: () => 'Install {name}', how: () => 'It isn’t on this Mac.',
  },
  {
    id: 'hostFile', applies: (b) => b.hostFile != null, ok: (b) => b.hostFile === 'ok',
    step: (b) => b.hostFile === 'other' ? 'Connected to another copy of Margin' : 'Couldn’t connect to {short}',
    how: (b) => b.hostFile === 'other' ? '{short} is connected to another copy of Margin.' : 'It lets the two reach each other.',
    fix: { action: 'register', label: 'Connect {short}' },
  },
  {
    // (Linked: added and on, whatever its profiles' files say, as with a profile kept in a folder of its own.)
    id: 'extension', applies: (b) => b.extension != null, ok: (b) => b.state !== 'silent' && (b.extension === 'on' || b.sites == null && b.linked === true),
    step: (b) => b.sites != null || b.extension === 'off' ? 'Turn on Margin in {short}' : b.extension === 'unknown' ? 'Check that Margin is in {short}' : 'Add Margin to {short}',
    how: (b) => b.sites != null ? 'In {short}’s list, tick Margin. {short} asks about new windows and tabs: press “Use for New Windows and Tabs”.' : b.extension === 'off' ? 'It’s there, but turned off. Turn it on in {short}’s list of extensions.'
      : b.extension === 'unknown' ? 'Margin couldn’t read {short}’s extensions. Make sure Margin is there and turned on.'
      : b.fromFile ? 'In {short}’s list of extensions, open the gear menu, choose Install Add-on From File, and pick the firefox-extension file that came with Margin.'
      : 'In {short}’s list of extensions, turn on Developer mode, choose Load unpacked, and pick the chromium-extension folder that came with Margin.',
    fix: { action: 'extensions', label: 'Open {short}’s Extensions' },
  },
  {
    id: 'sites', applies: (b) => b.sites != null, ok: (b) => b.sites === true,
    step: () => 'Allow Margin on every website', how: () => 'Choose Margin, then Edit Websites, and allow it on every website. Margin uses it to list your tabs, and keeps them on your Mac.',
    fix: { action: 'extensions', label: 'Open {short}’s Extensions' },
  },
  {
    id: 'outside', applies: (b) => b.outside != null, ok: (b) => b.outside !== true,
    step: () => 'Quit {short} once', how: () => 'It’s open outside Margin. It opens again inside Margin. Text you typed there, unfinished downloads and private windows are lost.',
    fix: { action: 'quit', label: 'Quit {short}' },
  },
  {
    // (Only while it runs: one that isn't open connects as Margin opens it for a page.)
    id: 'linked', applies: (b) => !b.state && b.linked != null && b.running === true, ok: (b) => b.linked === true,
    step: () => 'Wait for {short}', how: () => 'It’s open but hasn’t connected to Margin yet. If it doesn’t, quit it and open a page in Margin.',
  },
] satisfies Need[]);

/** What isn't needed for pages to open, and makes a browser suit Margin better: asked once its steps are done, and one press
 *  each (engines/webkit/safari/SafariSetup.swift does it). The person can leave them. */
export const EXTRAS: readonly Need[] = Object.freeze([
  {
    id: 'compact', applies: (b) => b.compact != null, ok: (b) => b.compact === true,
    step: () => 'Use {short}’s Compact tabs', how: () => 'Its tabs and address share one thin bar, so your pages get more room.',
    fix: { action: 'compact', label: 'Use Compact' }, asked: 'In {short}’s Settings, open Tabs and choose Compact.',
  },
  {
    id: 'newTabs', applies: (b) => b.newTabs != null, ok: (b) => b.newTabs === true,
    step: () => 'Open new {short} tabs with Margin', how: () => 'New windows and tabs in {short} start with Margin. You can change it in {short}’s Settings.',
    fix: { action: 'newTabs', label: 'Use Margin' }, asked: 'In {short}’s Settings, open General and choose Margin beside “New windows open with” and “New tabs open with”.',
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
    const state = one(b.state, STATES);
    if (state) facts.state = state;
    if (typeof b.icon === 'string' && /^data:image\/png;base64,[a-z0-9+/=]+$/i.test(b.icon)) facts.icon = b.icon;
    for (const k of ['stage', 'way', 'corner', 'press'] as const) if (typeof b[k] === 'string') facts[k] = b[k];
    if (Array.isArray(b.names)) facts.names = b.names.slice(0, 100).filter((p: any) => typeof p?.id === 'string' && p.id && p.id.length <= 256 && typeof p.name === 'string')
      .map((p: any) => ({ id: p.id, name: p.name.slice(0, 40) }));
    if (typeof b.short === 'string') facts.short = b.short;
    for (const k of ['running', 'outside', 'linked', 'fromFile', 'sites', 'privateAccess', 'tabbed', 'compact', 'newTabs'] as const) if (typeof b[k] === 'boolean') facts[k] = b[k];
    const ext = one(b.extension, ['on', 'off', 'missing', 'unknown'] as const);
    if (ext) facts.extension = ext;
    if (Number.isInteger(b.profiles) && b.profiles >= 0) facts.profiles = b.profiles;
    const host = one(b.hostFile, ['ok', 'missing', 'other'] as const);
    if (host) facts.hostFile = host;
    out.push(facts);
  }
  return out;
}


export type Step = { id: string, title: string, how: string, button: string, action: string, browser: string, done: boolean,
  /** Not needed for pages to open (EXTRAS). */
  extra?: boolean };

/** What Margin does with what it sees through macOS's permission to place windows, said wherever it's asked for (Set Up,
 *  Settings, a page waiting for it; StepCard.swift beside System Settings has the same words; PRIVACY.md "Permissions"). */
export const ACCESS_PROMISE = 'What Margin sees this way stays on your Mac. We don’t collect it, and it isn’t sent to anyone.';

// Older hosts name the pane in "access". They don't send the separate name or show a card there.
export function accessStep(access: string, name?: string): Step {
  const old = access === 'accessibility' || access === 'protection';
  const how = old ? 'macOS asks for your permission first. ' + (access === 'accessibility'
    ? 'In System Settings, turn on Margin.' : 'In System Settings, allow Margin to place windows for every app.')
    : access === 'some' ? 'macOS lets Margin place only some apps. Take Margin out with −, add it again, and choose “Override System Protections”.'
    : access === 'again' ? 'macOS needs Margin to open once more. You’ll be back right here.'
    : 'Margin puts your browser’s windows and your apps inside its own window, and presses their buttons for you.' + (name ? ` macOS calls that “${name}”.` : '');
  return { id: 'access', title: old ? 'Let Margin show your apps and pages' : 'Let Margin place windows', how: access === 'on' || access === 'again' ? how : `${how} ${ACCESS_PROMISE}`,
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
    if (n.id === 'hostFile' && n.ok(b)) continue;
    steps.push({ id: n.id, title: words(n.step(b)), how: words(n.how(b)), done: n.ok(b), browser: b.id,
      button: n.id === 'hostFile' ? (b.hostFile === 'other' ? 'Connect Here' : 'Try Again') : n.fix ? words(n.fix.label) : `Get ${short}`, action: n.fix?.action ?? 'get' });
    if (!b.installed) return steps;
    if (n.id === 'extension' && b.way === 'folder') {
      const current = steps.at(-1)!;
      current.button = 'Open Both';
      current.how = (b.state === 'silent' ? 'If Margin is in the list, turn it on. Otherwise, ' : '') +
        `Turn on Developer mode at the ${b.corner || 'top right'}. Drag the Margin folder onto the page. Leave the folder where it is. If that doesn’t work, press Load unpacked and drag the folder there. If ${short} asks about your new tab page, keep Margin’s.`;
    }
    if (n.id === 'extension' && b.way === 'store') {
      const press = b.press || 'Add Margin there.';
      Object.assign(steps.at(-1)!, { button: 'Open Chrome Web Store',
        how: (b.state === 'silent' ? `If Margin is in ${short}’s extensions, turn it on there. Otherwise, ${press[0].toLowerCase()}${press.slice(1)}` : press) +
          ` If ${short} asks about your new tab page, keep Margin’s.` });
    }
    if (n.id === 'extension' && b.way === 'absent') {
      // (The app GitHub builds has no add-on of Firefox's in it: the signed one is on the release page. ShellBrowsers.swift opens it.)
      if (b.fromFile) Object.assign(steps.at(-1)!, { button: `Get It in ${short}`,
        how: (b.state === 'silent' ? `If Margin is in ${short}’s add-ons, turn it on. Otherwise, ` : '') +
          `Margin’s page on GitHub opens in ${short}. Press the file that ends in firefox-extension.xpi, allow it, then press Add.` });
      else steps.at(-1)!.how = 'This copy of Margin couldn’t prepare the folder. If you already added Margin, turn it on in Extensions.';
    }
    if (n.id === 'extension' && b.way === 'file') {
      Object.assign(steps.at(-1)!, { button: `Open ${short}`, how: `${short} asks once. Press Add.` });
    }
    if (n.id === 'extension' && b.stage === 'waiting') steps.at(-1)!.how += ' Waiting for ' + short + '…';
  }
  if (setup.access) steps.push(accessStep(setup.access, setup.accessName));
  if (b.outside && (b.state || steps.every(s => s.done))) {
    const quit = BROWSER_NEEDS.find(n => n.id === 'outside')!;
    steps.push({ id: 'outside', title: words(quit.step(b)), how: words(quit.how(b)), done: false, browser: b.id, button: words(quit.fix!.label), action: 'quit' });
  }
  return steps;
}

/** What to ask for once a browser's steps are done: none for one that has steps left, or that says nothing of these. */
export function extrasFor(setup: any, id?: string): Step[] {
  const all = browserList(setup), b = all.find(row => row.id === (id || setup?.chosen)) ?? all[0];
  if (!b?.installed || setup?.older) return [];
  const short = b.short || b.name, words = (s: string) => s.replaceAll('{short}', short).replaceAll('{name}', b.name);
  return EXTRAS.filter(n => n.applies(b)).map(n => ({ id: n.id, title: words(n.step(b)), how: words(b.stage === 'byHand' ? n.asked! : n.how(b)),
    done: n.ok(b), browser: b.id, button: words(n.fix!.label), action: n.fix!.action, extra: true }));
}

/** Older hosts report just the individual facts. A previous answer counts even when the app is asleep. */
export function browserState(b: BrowserFacts): BrowserState {
  if (b.state) return b.state;
  if (!b.installed) return 'gone';
  if (b.hostFile === 'other') return 'elsewhere';
  if (b.hostFile === 'missing') return 'unconnected';
  if (b.extension && b.extension !== 'on' && !b.linked) return 'new';
  if (b.sites === false) return 'steps';
  return b.outside ? 'outside' : 'ready';
}

export function browserWords(b: BrowserFacts, names: string[]) {
  const short = b.short || b.name;
  const used = names.length > 2 ? `Used in ${names.length} spaces` : names.length ? 'Used in ' + names.join(' and ') : 'No space uses it yet';
  const words = (state: string, button: string, note = '') => ({ state, button, note });
  switch (browserState(b)) {
    case 'gone': return words('Not on this Mac any more', 'Get…', used);
    case 'new': return words('Not set up', 'Set Up…');
    case 'steps': {
      const left = stepsFor({ browsers: [b] }).filter(s => !s.done);
      return words(left.length > 1 ? `${left.length} steps left` : 'One step left', 'Continue…', left[0]?.title || '');
    }
    case 'closing': return words(`${short} is closing…`, '');
    case 'asking': return words(`${short} is asking you something`, `Show ${short}`);
    case 'unconnected': return words(`Couldn’t connect to ${short}`, 'Try Again');
    case 'elsewhere': return words('Connected to another copy of Margin', 'Connect Here');
    case 'silent': return words(`${short} didn’t answer`, 'Set Up Again', 'Is Margin still turned on in it?');
    case 'outside': return words('Open outside Margin', `Quit ${short}`, 'It has to quit once before Margin can show its pages.');
    case 'ready': return words('Ready', '', used);
  }
}
