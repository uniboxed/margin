// The oldest Margin.app this extension works with, said in its hello (docs/PROTOCOL.md `needsApp`). Null: every one
// that can read it, from 0.2.0 on, so nothing is said. Browsers update the extension by their own clock, often before the
// person restarts Margin, so raise it only where an older app really can't go on: that app then looks for its update and
// says so (docs/UPDATES.md "App and extension a version apart"; tests/link-versions.test.ts tells when it has to go up).
export const OLDEST_APP: string | null = null;

/** The hello, with it. (Nothing of this is in the built extension while it's null.) */
export function withOldestApp<T extends object>(hello: T): T | (T & { needsApp: string }) {
  return OLDEST_APP ? { ...hello, needsApp: OLDEST_APP } : hello;
}
