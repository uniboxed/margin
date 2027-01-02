import type { Counts, Source, Why } from './messages.ts';

export const count = (n: number, name: string) => `${n.toLocaleString()} ${name}${n === 1 ? '' : 's'}`;
export const things = (n: number, noun: string) => `${['No', 'One', 'Two', 'Three', 'Four', 'Five'][n] ?? n} ${noun}${n === 1 ? '' : 's'}`;
export function counts(c: Counts, includeOpen = false, and = false) {
  const names = { spaces: 'space', pins: 'pinned tab', folders: 'folder', favorites: 'favorite', rules: 'link rule', archive: 'open tab' };
  const words = (Object.keys(names) as (keyof Counts)[]).flatMap(k => c[k] && (includeOpen || k !== 'archive') ? [count(c[k]!, names[k])] : []);
  return and && words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words.at(-1) : words.join(', ');
}
export function failure(why: Why, name: string) {
  return ({
    broken: `Margin couldn’t read ${name}’s file. Nothing was changed.`,
    unknown: `Margin doesn’t know this version of ${name}’s file yet. Nothing was changed.`,
    empty: `There’s nothing in ${name} to bring.`,
    save: 'Margin couldn’t save this. Nothing was changed. Is your disk full?',
    blocked: `Your Mac didn’t let Margin read ${name}’s file.`,
    wrongFolder: `That isn’t ${name}’s folder. It’s the one the window opens with.`,
    noBookmarks: 'There are no bookmarks in this file. In your old browser, look for Export Bookmarks.',
    offline: `You’re offline. Adding Margin to ${name} needs the internet.`,
    busy: 'Margin is already bringing things over.',
    notNew: 'Choose what to bring into your spaces.',
  })[why];
}

export function explain(s: Source) {
  if (s.id === 'file') return 'In your browser, open its bookmarks and choose Export Bookmarks. Then choose that file here.';
  if (s.way === 'folder') return s.profiles
    ? `Your Mac keeps ${s.name}’s files private. Press Allow in the next window. Margin reads your bookmarks and your profiles’ names there, and nothing else.`
    : `${s.name} keeps its bookmarks private. Press Allow in the next window. Margin reads your bookmarks there and nothing else.`;
  if (s.way === 'browser') return (s.linked ? `${s.name} will ask once. It says ` : `First, add Margin to ${s.name}. Then ${s.name} asks once: `)
    + '“Read and change your bookmarks”. Margin only reads them, and gives the permission back.';
  return `${s.name} keeps its bookmarks to itself. In ${s.name}, open Bookmark Manager, choose Export Bookmarks, then choose the file here.`;
}

/** Which other browsers a bookmarks file can come from: a few by name, those Margin knows that aren't on this Mac. */
export const works = (others: string[]) =>
  `This works with ${others.length ? others.slice(0, 5).join(', ') + ' and any other browser' : 'any browser'} that can save its bookmarks to a file.`;

export function reason(why: string, name: string, n: number) {
  const words: Record<string, string> = {
    onlyThere: `${count(n, 'item')} can only open in ${name}.`,
    notWeb: `${count(n, 'address').replace('addresss', 'addresses')} ${n === 1 ? 'isn’t a web page' : 'aren’t web pages'}.`,
    favorites: `Margin has room for 12 favorites. ${count(n, 'more favorite')} ${n === 1 ? 'is' : 'are'} pinned at the top instead.`,
    archive: `There wasn’t room for ${count(n, 'open tab')} in the Archive.`,
    rules: `Margin couldn’t use ${count(n, 'link rule')}.`,
    there: `${count(n, 'tab')} already here.`,
    removed: `You removed ${count(n, 'tab')} before.`,
    tooMany: `Margin took the first 5,000. ${n.toLocaleString()} more stayed in ${name}.`,
    unreadable: 'This part of the file couldn’t be read.',
  };
  return words[why] ?? count(n, 'item');
}
