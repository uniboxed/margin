// A data set's shape (docs/DATA.md): { format: 1, items: { [collection]: { [id]: Item } } }, where an Item is
// { updatedAt, value } (a live item: `value` is any JSON) or { updatedAt, deleted: true } (a tombstone). Pure.
//
// The merge (mergeData, last write wins per item) was the reference here until the link's data sync went, step f2
// of the TS copy's retirement: margin-core's data/set.rs is the merge now, and runs its vectors
// (tests/fixtures/data-merge/*.json). What's left is what shared/data-set.ts reads a set with, and the Mac app's
// tests' stand-in copy (tools/app-tests/fake-extension.mts `liveValues`).

export const DATA_FORMAT = 1;

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
// A collection's or an item's name. Never `__proto__`: these names come from the app and other
// copies, and `x[name] = …` with it would change an object's prototype (CodeQL
// js/remote-property-injection, 2026-11-10). Object.fromEntries and spreads are safe with any name.
export const usableKey = (key: string) => key !== '__proto__';
export const isName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 256 && usableKey(v);

export function isItem(item: any): boolean {
  return isObject(item) && Number.isFinite(item.updatedAt) && (item.deleted === true ? !('value' in item) : 'value' in item && item.deleted === undefined);
}

/** The live items' values of one collection: { id: value }. */
export function liveValues(set: any, collection: string) {
  const list = isObject(set?.items?.[collection]) ? set.items[collection] : {};
  return Object.fromEntries(Object.entries(list).filter(([, item]) => isItem(item) && item.deleted !== true).map(([id, item]) => [id, item.value]));
}
