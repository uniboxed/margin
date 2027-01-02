// Only the worker in the app's stable folder has a build number. A store copy or
// a folder someone loaded themselves must never be reloaded on the app's behalf.
export function folderBuild(): number | undefined {
  const value = (globalThis as typeof globalThis & { marginBuild?: number }).marginBuild;
  return value && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

type Watch = { query(): Promise<{ url?: string, pendingUrl?: string }[]>, listen(fn: () => void): void, reload(): void };
export function upgradeWhenIdle(watch: Watch, current = folderBuild()) {
  let waiting = false, generation = 0;
  async function check() {
    const token = ++generation;
    const pages = await watch.query().catch(() => null);
    if (!waiting || token !== generation || !pages) return;
    if (pages.some(p => p.pendingUrl || !p.url || !/^(?:about:blank|(?:chrome|edge|brave):\/\/(?:newtab|extensions)\/?)$/.test(p.url))) return;
    waiting = false;
    watch.reload();
  }
  return (build: number) => {
    if (!current || !Number.isSafeInteger(build) || build <= current || waiting) return false;
    waiting = true;
    watch.listen(() => { if (waiting) void check(); });
    void check();
    return true;
  };
}

// A version the browser's store has approved and the browser has brought already. The browser puts it in place once this
// copy is idle, which a copy linked to Margin.app never is (its link keeps it running): without this it would wait for the
// browser's next start. Starting again loses nothing in a page, but the link is gone for a moment. So Margin.app says when
// (ExtensionTurn.swift: nobody is at the computer), and with no link it's now.
export const TRY_AGAIN_MS = 60_000;
export const LINK_COMES_MS = 10_000;
type StoreWatch = {
  /** Something a new start would forget, or somebody would notice: Margin's private pages and quick windows, sound. */
  inUse(): Promise<boolean>,
  /** Margin.app told that this version waits; false: there's no link to it. */
  tell(version: string): boolean,
  /** The link's word is 'off': not one that's only being mended. */
  alone(): boolean,
  reload(): void,
  later(fn: () => void, ms: number): void,
};
export function storeUpdate(watch: StoreWatch) {
  let version: string | null = null;
  let going = false, looks = false;
  const take = async () => {
    if (!version || going || await watch.inUse().catch(() => true) || going) return false;
    going = true;
    // (Margin.app's request is answered first.)
    watch.later(watch.reload, 250);
    return true;
  };
  // With no link: now, or looked at again. (A link that's back has told Margin.app: `link`.)
  const byItself = async () => {
    if (!version || looks || !watch.alone() || await take()) return;
    byItselfIn(TRY_AGAIN_MS);
  };
  const byItselfIn = (ms: number) => {
    if (looks) return;
    looks = true;
    watch.later(() => { looks = false; void byItself(); }, ms);
  };
  return {
    /** runtime.onUpdateAvailable. */
    found(next: unknown) {
      if (typeof next !== 'string' || !next) return;
      version = next;
      if (!watch.tell(version)) byItselfIn(LINK_COMES_MS);
    },
    /** The link's state, each time it changes (link.ts `onPageState`). */
    link(state: string) {
      if (version && state === 'linked') watch.tell(version);
      else if (state === 'off') void byItself();
    },
    /** Margin.app: now. False: not yet, asked again later. */
    take,
  };
}
