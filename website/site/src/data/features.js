// What Margin does, for /features/. Written by hand from the app itself: what's in Settings (app/shared/ui/settings/table.ts), the version's notes
// (docs/releases/0.2.0.md) and what the films show. Only what is in the version the site is about.
// film: src/films/<film>, recorded from Margin's own page (tools/film.ts). focus: which part of it a phone shows, from left to right.
// note: a word by hand beside the film. keys: as they come, from the app's own shortcuts; every one can be changed.
import { updates } from './latest.js';
export const GROUPS = [
  { id: 'window', name: 'In one window', features: [
    { id: 'apps', film: 'apps', focus: '0%', tab: 'Apps beside pages', title: 'Your apps open in here, too',
      text: 'Pick Notes or Music in the sidebar and it stands where a page would. Pick a tab, and the page is back.', note: 'No more looking for the right window.',
      what: 'Apps picked in Margin’s sidebar one after the other, each standing where the page was.' },
    { id: 'split', film: 'split', focus: '100%', tab: 'Split view', title: 'Two things at once',
      text: 'Pages and apps side by side, or one above the other. Drag the line between them, or drop another tab in.', keys: [['⌃⇧=', 'puts another beside it']], note: 'A page and a list, for once in one place.',
      what: 'A book’s page and a notes app side by side, the line between them dragged, then a third page beside them.' },
    { id: 'peek', film: 'peek', focus: '45%', tab: 'A look at a link', title: 'Look first, then decide',
      text: 'The page comes up in a card, out of the link you pressed. Close it and you’re back where you were reading, or keep it as a tab.', keys: [['⇧ click', 'on any link']], note: 'It closes back into the link.',
      what: 'A link opening in a card over the page it’s on, and the card closing back into it.' },
    { id: 'room', film: 'room', focus: '0%', tab: 'More room', title: 'Only the page',
      text: 'Put the sidebar away and hide the toolbar, and the page has the whole window. Move the pointer to the edge and the sidebar is there again.', keys: [['⌥S', 'the sidebar'], ['⇧⌘D', 'the toolbar']],
      what: 'The toolbar coming and going over a page, then the sidebar.' },
  ] },
  { id: 'tabs', name: 'Your tabs', features: [
    { id: 'spaces', film: 'swipe', focus: '0%', tab: 'Spaces', title: 'A space for each part of life',
      text: 'Work, a trip, the weekend: each with its own tabs, pins, folders and look. Swipe over the sidebar to get from one to the next.', keys: [['⌥⌘→', 'the next one'], ['⌃1', 'to the first, and so on']], note: 'Stop halfway and it turns back.',
      what: 'A swipe over the sidebar that turns back halfway, then swipes from space to space and back.' },
    { id: 'bar', film: 'bar', focus: '30%', tab: 'The command bar', title: 'Type it, and there it is',
      text: 'An open tab, an app, a space, something you read last week, or anything Margin can do. It remembers what you pick, so the next time it takes fewer letters.', keys: [['⌘T', 'opens it']], note: 'You never have to look for a tab.',
      what: 'The command bar opening over a page, a few letters typed, and the tab, app or space they name coming to the front.' },
    { id: 'pins', film: 'pins', focus: '0%', tab: 'Pins and folders', title: 'What you need stays put',
      text: 'Pin a tab and it’s there tomorrow, too. Put pins that belong together in a folder, and folders in folders.', keys: [['⌘D', 'pins a tab']], note: 'Just drag it in.',
      what: 'A folder opening in the sidebar, a tab dragged into it from the list below, and the folder closing.' },
    { id: 'tidy', film: 'tidy', focus: '0%', tab: 'Tabs that tidy up', title: 'The rest clears itself up',
      text: 'A tab nobody has looked at for 12 hours goes to the Archive, where you can get it back. Make it a day, a week, a month or never. Pinned tabs always stay.', note: 'Half a day in a few seconds.',
      what: 'Tabs leaving the list one after the other, the Library opening with all of them in its archive, and one coming back from there.' },
    { id: 'player', film: 'player', focus: '0%', tab: 'What’s playing', title: 'Pause it from anywhere',
      text: 'Whatever plays in another tab has its buttons at the foot of the sidebar: pause, go on, next piece. Press its name and you’re there.', note: 'So that’s where the music was.',
      what: 'The small player at the foot of the sidebar: paused, played again, then on to the next piece.' },
  ] },
  { id: 'look', name: 'Your look', features: [
    { id: 'themes', film: 'themes', focus: '0%', tab: 'Themes', title: 'Thirty-one looks, one for each space',
      text: 'They don’t only change the color. Each one draws the whole window its own way, and any space can have another one.', more: ['Look through them', '/themes/'], note: 'Your page never changes, only what’s around it.',
      what: 'Margin going from space to space, each in another theme. In some of them an app stands beside the page or in its place.' },
    { id: 'store', film: 'store', focus: '50%', tab: 'Finding a new one', title: 'Try one on',
      text: 'Look through them inside Margin and the window changes as soon as you pick one. Then make it yours: colors, fonts, corners, spacing. Or write your own, in HTML and CSS.',
      what: 'The themes opening inside Margin, one looked at up close, and the whole window changing to it.' },
    { id: 'ask', film: 'ask', focus: '100%', tab: 'Ask', beta: true, title: 'Or just say it',
      text: 'Tell it what you want, a folder, a color, a whole theme, and an AI you chose does it. It’s off until you choose one, it can get things wrong, and every change can be taken back.', small: 'The answer in this film was written for it.', note: 'Undo is always there.',
      what: 'Ask open beside a page. Somebody types: Put the Japan pages in a folder and make this space green. The folder appears, the window turns green, and Ask lists its two changes with Undo.' },
  ] },
  { id: 'start', name: 'Moving in', features: [
    { id: 'begin', film: 'begin', focus: '50%', tab: 'The first start', title: 'Bring your things',
      text: 'One question at a time: where your tabs are, which look you like, what your Mac has to allow. Bookmarks come along from Safari, Chrome, Firefox and 18 more, from some of them pinned tabs and folders too. Never passwords, cookies or history.', note: 'Your old browser stays as it is.',
      what: 'Margin’s first start: Get Started goes through the round opening of its logo, a look is picked and the whole window changes to it, three things are allowed one after the other, and the first page opens.' },
  ] },
];
/** Without a film: a name and a line each. */
export const SMALL = [
  ['Private windows', 'in Margin’s own look. It keeps nothing of them.', '⇧⌘N'],
  ['A quick tab', 'in a small window of its own, for looking something up.', '⌥⌘N'],
  ['Search a site directly.', 'Type its name in the command bar, then your words.', 'Tab'],
  ['Tabs under tabs.', 'A page opened from a page goes under it in the list.'],
  ['The video comes along.', 'Go to another tab and it plays on in a small window.'],
  ['Links find their space.', 'Say which site belongs where, and links from other apps open there.'],
  ['Your own look for any site.', 'Change its type, its colors or its size.'],
  ['Another browser for one space.', 'Or another profile: work here, home there, each signed in on its own.'],
  ['More than one window,', 'and more than one display.'],
  ['The sidebar on the right,', 'if that’s where you like it.'],
  ['History for 90 days,', 'on your Mac only. Clear it or switch it off.'],
  ['Tabs that sleep.', 'They give their memory back when you haven’t used them for a while.'],
  ['A little show.', 'When the look changes, the old one can turn to dust, burn or ripple away. Or simply blend.'],
  ['Twenty skies', 'to choose the app’s icon from.'],
  ['Your own shortcuts.', 'Every key on this page can be another one.'],
  updates && ['Updates by themselves.', 'The next version comes in while you use this one.'],
].filter(Boolean);
