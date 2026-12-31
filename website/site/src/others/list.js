// Everything on this site that belongs to somebody else: pictures of real public pages and of real apps in the live window, and their icons. The files are
// in icons/ and pictures/ here and nowhere else. /credits/ is made from this list, and the build fails for a file that isn't on it or an entry that's not whole.
//
// One entry puts a real page or app in the live window, in the place of the drawn one (`slot`, by its name in scripts/live/first.js). Without it the drawn one
// is back. WITHOUT takes out everything of an owner in one step:
//   export const WITHOUT = ['apple'];     no icon and no app of Apple's anywhere, the drawn ones instead
//
// Pictures of pages: node tools/others.ts pages [slot …]. Of apps: node tools/others.ts app <slot> <folder>. README.md beside this has the rules.
export const WITHOUT = [];

/** Whose things they are. rule: what they themselves say about it, in their words where it's short. mark: the notice they ask for. */
export const OWNERS = {
};

/**
 * slot: whose place it takes. app: its bundle id, for an app on the Mac (a page has none). title, url: as the tab and the address bar have them.
 * icon: a file in icons/, as its owner made it. say: what to type in the command bar to find it.
 * from, when, license, by: where the picture was taken, on which day, under what terms it may be shown, whose work is in it.
 * changed: what isn't as it was. links: places in the picture that lead to another slot: { find: a selector on the real page, to: a slot }.
 * dark: 'too' if there's a second picture for dark spaces, 'only' if there's just that one.
 */
export const OTHERS = [
];
