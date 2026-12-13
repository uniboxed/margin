// Installed apps (Margin.app with `MarginHosted` on: docs/MARGIN-APP.md, phase 4): the Mac's apps Margin can
// host in its page area, as the app read them (app/platforms/macos/shell/AppCatalog.swift) and gives every
// overlay (`apps` in its hello, then `{ type: 'apps', apps }`: docs/PROTOCOL.md "Installed apps"). The palette
// finds them (shared/search.ts), and picking one asks the app to open it (`app.open`). This file checks what
// the app sent (`appsOf`). Pure: no browser APIs, runs in Node.

export type InstalledApp = { bundleId: string, name: string, icon: string | null };

export const MAX_APPS = 3000;
// A bundle id as macOS allows it (letters, digits, '-', '.'; '_' too, which older apps use).
const BUNDLE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/;
// The app's icons: small PNGs, base64.
const ICON = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const ICON_MAX = 64 * 1024;
// eslint-disable-next-line no-control-regex
const plain = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

export const isBundleId = (v: unknown): v is string => typeof v === 'string' && BUNDLE_ID.test(v);

/**
 * What the app sent, checked and capped (a bad entry is left out, a bundle id listed twice kept once):
 * null when there's nothing (hosting off, or not read yet).
 * */
export function appsOf(raw: unknown): InstalledApp[] | null {
  if (!Array.isArray(raw)) return null;
  const out: InstalledApp[] = [];
  const seen = new Set<string>();
  for (const a of raw) {
    if (out.length >= MAX_APPS) break;
    if (!a || typeof a !== 'object' || !isBundleId(a.bundleId) || seen.has(a.bundleId.toLowerCase())) continue;
    const name = typeof a.name === 'string' ? plain(a.name.slice(0, 128)) : '';
    if (!name) continue;
    seen.add(a.bundleId.toLowerCase());
    const icon = typeof a.icon === 'string' && a.icon.length <= ICON_MAX && ICON.test(a.icon) ? a.icon : null;
    out.push({ bundleId: a.bundleId, name, icon });
  }
  return out;
}

// Each list's icons by bundle id (lowercased: macOS matches bundle ids so), made once per list the app sent.
const iconsByList = new WeakMap<readonly InstalledApp[], Map<string, string>>();

/** An installed app's icon (a PNG data URL) by its bundle id; null when it isn't installed or has none. */
export function appIcon(apps: readonly InstalledApp[] | null | undefined, bundleId: unknown): string | null {
  if (!Array.isArray(apps) || !isBundleId(bundleId)) return null;
  let icons = iconsByList.get(apps);
  if (!icons) {
    icons = new Map();
    for (const a of apps) if (a?.icon && isBundleId(a.bundleId) && !icons.has(a.bundleId.toLowerCase())) icons.set(a.bundleId.toLowerCase(), a.icon);
    iconsByList.set(apps, icons);
  }
  return icons.get(bundleId.toLowerCase()) ?? null;
}

/** An item's app, if it's an app item (library.ts: `target: { kind: 'app', bundleId }`, its address `app://<bundle id>`). */
export function appOfItem(item: { url?: unknown, target?: unknown } | null | undefined): string | null {
  const target = item?.target as { kind?: unknown, bundleId?: unknown } | null | undefined;
  if (target && typeof target === 'object' && target.kind === 'app') return isBundleId(target.bundleId) ? target.bundleId : null;
  const m = typeof item?.url === 'string' ? /^app:\/\/([^/?#]+)\/?$/.exec(item.url) : null;
  return m && isBundleId(m[1]) ? m[1] : null;
}

// Display names can change or collide. Keep the model's bundle ids intact,
// and derive the friendly addresses once per installed-app catalogue.
type AppAddress = { app: InstalledApp, address: string };
const addresses = new WeakMap<readonly InstalledApp[], Map<string, AppAddress>>();
function addressIndex(apps: readonly InstalledApp[]) {
  const cached = addresses.get(apps);
  if (cached) return cached;
  const byId = new Map<string, AppAddress>();
  const counts = new Map<string, number>();
  for (const app of apps) {
    if (!isBundleId(app?.bundleId) || typeof app.name !== 'string') continue;
    const id = app.bundleId.toLowerCase();
    if (byId.has(id)) continue;
    const slug = app.name.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)?.join('-');
    const address = 'app://' + (slug || id);
    counts.set(address, (counts.get(address) ?? 0) + 1);
    byId.set(id, { app, address });
  }
  for (const [id, entry] of byId) {
    if (counts.get(entry.address)! > 1) entry.address += '/' + id;
  }
  addresses.set(apps, byId);
  return byId;
}

export function appAddress(apps: readonly InstalledApp[] | null | undefined, bundleId: string) {
  const id = bundleId.toLowerCase();
  return (apps && addressIndex(apps).get(id)?.address) || 'app://' + id;
}

/** Only resolve entries from the current catalogue. A qualified address
 * still works after its namesake is removed. Never guess among namesakes. */
export function appAddresses(apps: readonly InstalledApp[] | null | undefined, input: string) {
  if (!apps) return null;
  const match = /^app:\/\/([\p{L}\p{N}\p{M}._-]*)(?:\/([a-z0-9._-]+))?\/?$/u.exec(input.normalize('NFC').toLowerCase());
  if (!match) return null;
  const [, slug, qualifier] = match;
  if (!slug && input.toLowerCase() !== 'app://') return null;
  const index = addressIndex(apps);
  const base = 'app://' + slug;
  if (qualifier) {
    const entry = index.get(qualifier);
    return entry && (entry.address === base || entry.address === base + '/' + qualifier)
      ? { rows: [entry], requiresChoice: false } : null;
  }
  const exact: AppAddress[] = [], prefix: AppAddress[] = [];
  for (const entry of index.values()) {
    if (entry.address === base || entry.address.startsWith(base + '/')) exact.push(entry);
    else if (entry.address.startsWith(base)) prefix.push(entry);
  }
  // Also accept the original app://<bundle id> from saved items.
  const original = index.get(slug);
  if (exact.length) return { rows: exact, requiresChoice: exact.length > 1 };
  if (original) return { rows: [original], requiresChoice: false };
  // Removing Notes must never silently redirect app://notes to Notes Pro.
  return { rows: prefix, requiresChoice: true };
}
