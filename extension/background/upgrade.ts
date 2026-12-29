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
