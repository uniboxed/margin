// What a behavior keeps for its window over a change of theme: another space's theme is drawn by a runtime of its own
// (host/overlay.ts), the behaviors installed anew with it. A still drawing's host isn't the window's: nothing is kept there.
export function keptByWindow<T>(): { get(host: object): T | null, set(host: object, value: T | null): void } {
  const windows = new WeakMap<object, T>();
  return {
    get: (host) => windows.get(host) ?? null,
    set(host, value) { if (value == null) windows.delete(host); else windows.set(host, value); },
  };
}
