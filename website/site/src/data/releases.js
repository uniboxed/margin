// The changelog, newest first. Written by hand for people, from what is in the version; its own notes (docs/releases/<version>.md) are the source.
// clip: a film of src/films/, recorded from Margin's own page (tools/film.ts). A version that isn't out has no date.
import { inStore, out, repo, since, updates, version } from './latest.js';
const here = out && version?.startsWith('0.2.');
export const RELEASES = [
  {
    id: '0.2.0', name: '0.2.0', date: here ? since : null, title: 'Your pages and your apps, in one window.',
    line: here ? 'Thirty-one themes, split view, and Mac apps where your pages go.' : 'This one isn’t out yet. It’s what this site shows, and what has gone in since the first release.',
    link: here ? ['Full notes on GitHub', repo + '/releases/tag/v' + version] : null,
    shows: [
      { clip: 'themes', what: 'Margin going from space to space, each in another theme. In some of them an app stands beside the page or in its place.', title: 'Thirty-one themes, one for every space', text: 'Work can look nothing like the weekend. The space slides over in the theme you’re in, then the next one comes up around it. Your page stays.' },
      { clip: 'split', what: 'A recipe and a notes app side by side, the line between them dragged, then a third page beside them.', title: 'Split view', text: 'Put pages and apps side by side or on top of each other, and drag the line between them. Drop a tab on the page to add it.' },
      { clip: 'swipe', what: 'A swipe over the sidebar that turns back halfway, then swipes from space to space and back.', title: 'Spaces that follow your fingers', text: 'Swipe slowly, change your mind, swipe back.' },
      { clip: 'bar', what: 'The command bar opening over a page, a few letters typed, and the tab, app or space they name coming to the front.', title: 'A command bar that learns', text: 'It remembers what you pick, runs any of Margin’s actions, and searches a site directly: type its name and press Tab.' },
      { clip: 'peek', what: 'A link opening in a card over the page it’s on, and the card closing back into it.', title: 'Look at a link without leaving', text: 'It opens in a card that grows out of the link and closes back into it. Keep it as a tab if it turns out to be good.' },
      { clip: 'room', what: 'The toolbar coming and going over a page, then the sidebar.', title: 'Show or hide the toolbar', text: 'With it, back, forward and the address stand over the page. Without it, and with the sidebar away, the page has the window to itself.' },
      { clip: 'begin', what: 'Margin’s first start: Get Started goes through the round opening of its logo, a look is picked and the whole window changes to it, three things are allowed one after the other, and the first page opens.', title: 'A new first start', text: 'It goes through the logo’s opening, one question at a time. Pick a look and the window changes around you. Your old browser stays as it is.' },
    ],
    lists: [
      ['Also new', [
        ['Apps next to your tabs.', 'Open Notes or Music from Margin and it sits where the page goes. It needs macOS 27.'],
        ['Ask.', 'Say what you want changed, a theme, your tabs, a setting, and an AI you choose does it. Off until you choose one, and every change can be taken back.'],
        ['A place to find themes.', 'Try one, keep it, change it, or share your own.'],
        ['Bring your things.', 'From Safari, Chrome, Firefox and 18 more: bookmarks, and from some of them spaces, pinned tabs and folders. Never passwords, cookies or history.'],
        ['Brave,', 'beside Safari, Chrome and Edge.'],
        ['Private windows', 'in Margin’s own look, and several windows on several displays.'],
        ['A mini player.', 'Pause what’s playing in another tab without going to look for it.'],
        ['Picture in picture.', 'Leave a video and it comes along, in a corner you choose.'],
        ['Links that know where to go.', 'Say which sites belong to which space, and links from other apps open there.'],
        ['Your own look for any site.', 'Change its type, its colors or its size, and share it if it came out well.'],
        ['Tabs inside tabs.', 'Pages opened from a page can sit under it. Folders go inside folders too.'],
        ['History, kept on your Mac.', 'The command bar can find pages you’ve been to. Clear it or switch it off in Settings.'],
        ['Sidebar on the right.', 'If that’s where you like it. Each theme can have its own side.'],
        ['A show, if you like one.', 'When the theme changes, the old one can burn, shatter or ripple away. Or simply blend.'],
        ['A new icon,', 'with other skies to choose from in Settings.'],
        updates && ['Updates by themselves.', 'Margin gets each new version in the background and puts it in place when you quit or restart it. 0.1.0 can’t, so this one is downloaded by hand once.'],
      ].filter(Boolean)],
      ['Know before you start', [
        ['macOS 27 or later', 'for pages and apps inside Margin’s window. On macOS 14 to 26, pages open in your browser’s own window.'],
        !inStore && ['Chrome, Edge and Brave', 'need Developer mode and a folder dragged in, once. The Chrome Web Store still has 0.1.0, which doesn’t work with this version.'],
        ['Windows', 'is an early preview, not signed and not ready for every day. Firefox comes later.'],
        ['The first Safari page', 'after you open Margin can still take about three seconds.'],
      ].filter(Boolean)],
    ],
  },
  {
    id: '0.1.0', name: '0.1.0', date: '2026-11-10', title: 'The first one.',
    line: 'Early and a bit rough, but it’s the whole idea: your browser, with a new interface drawn around it.',
    link: ['Full notes on GitHub', repo + '/releases/tag/v0.1.0'],
    lists: [
      ['What it came with', [
        ['Spaces.', 'Separate tabs, pins and folders for each part of your life. Switch with a click, a swipe or a key.'],
        ['Pinned tabs and folders.', 'They’re still there tomorrow.'],
        ['The command bar.', 'Press ⌘T to open, search, or jump to any tab.'],
        ['Tabs that put themselves away.', 'Ones you forgot move to the archive.'],
        ['iCloud Tabs.', 'What’s open on your phone, in Safari.'],
        ['Three themes, or your own.', 'A theme is only HTML and CSS, and can’t run code or go online.'],
        ['No account, no analytics.', 'There’s nothing to sign up for.'],
      ]],
    ],
  },
];
