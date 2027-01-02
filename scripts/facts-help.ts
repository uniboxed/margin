// What a button's name alone can't say. A chapter names what it's based on, a gap what would close it.
// Numbers come from the limit itself. Copy names, places and combinations from the live rows, never into the prose.
import { readFileSync } from 'node:fs';
import { BUILTIN_FACTS } from '../app/shared/ui/theme-store/catalogue.ts';
import type { PageBrowser } from '../app/shared/ui/platform.ts';
import { MAC_FEATURES, WINDOWS_FEATURES } from '../tests/support/app-platform.ts';
import type { Fact, System } from './facts.ts';

function limit(file: string, key: string) {
  const source = readFileSync(new URL(`../app/shared/core/src/${file}.rs`, import.meta.url), 'utf8');
  const n = source.match(new RegExp(`const ${key}: \\w+ = ([0-9_]+)(?:\\.0)?(?: \\* DAY| \\* 86_400_000.0)?;`));
  if (!n) throw Error(`Check ${file}.rs for ${key}`);
  return Number(n[1].replaceAll('_', ''));
}

export function chapters(lines: Fact[], actions: string[], browsers: PageBrowser[], os: System): Fact[] {
  const features = os === 'mac' ? MAC_FEATURES : WINDOWS_FEATURES;
  const known = new Set([...lines.map((l) => l.id), ...actions, ...features, ...browsers.map((b) => b.id)]);
  const out: Fact[] = [];
  const has = (id: string) => known.has(id);
  const topic = (id: string, proof: string, name: string, words: string, text: string) => {
    for (const key of proof.split(' ')) if (!has(key)) throw Error(`Review ${id}: no ${key}`);
    out.push({ id: `about:${id}`, kind: 'thing', name, words: words.split(' '), text });
  };
  const missing = (id: string, check: RegExp, name: string, words: string, text: string) => {
    // A command can use hyphens where its action uses capitals.
    const added = [...known].find((key) => check.test(key) || check.test(key.replace(/^(?:key|cmd):/, '').replace(/[-._]/g, '')));
    if (added) throw Error(`Review ${id}: ${added} may now do it`);
    out.push({ id: `no:${id}`, kind: 'missing', name, words: words.split(' '), text });
  };
  const names = browsers.map((b) => b.name).join(', ');
  const archive = limit('library/model/kept', 'ARCHIVE_CAP');
  const favorites = limit('library/model/mod', 'FAVORITES_CAP');
  const depth = limit('library/model/mod', 'MAX_FOLDER_DEPTH');
  const panes = limit('library/state', 'MAX_SPLIT_PANES');
  const days = limit('library/history', 'MAX_AGE');
  const undo = limit('library/actions/undo', 'KEPT');

  topic('shortcuts', 'key:newTab resetShortcuts', 'Fixed shortcuts', 'change menu shortcuts keys', 'Menu shortcuts and the new tab shortcut are fixed. Other shortcuts shown in Settings can be changed or turned off.');
  missing('ask-import', /^ask\.import|^import_bookmarks$/, 'Importing bookmarks through Ask', 'bring over browser bookmarks chrome import', 'Ask cannot read a browser profile or import bookmarks for you. Choose what to bring over by hand.');
  topic('tabs', 'newTab tab.activate', 'Tabs', 'open page website', 'A tab holds a page or app in a space. Choose a saved tab to open it again.');
  topic('archive', 'restoreArchive cmd:archive archiveAfterHours', 'Archive', 'disappear vanished missing gone closed back reopen yesterday accident recover', `Find closed and automatically archived tabs in the Library. It keeps the latest ${archive} distinct addresses with no time limit. Restore one there or use the command for the last closed tab.`);
  topic('pins', 'pinTab cmd:pin', 'Pin a tab', 'pinned save keep bookmark', 'Drag a tab above the line in the sidebar or pin it from its menu. Pins stay in their space.');
  topic('close-pin', 'closeTab pin.open', 'Close a pinned tab', 'pin stays disappears', 'Closing its page leaves the pin in place. Unpin it to make it an ordinary tab.');
  topic('pin-reset', 'resetPin cmd:reset-tab', 'Reset a pin', 'pinned changed address original back', 'Go back to the page you pinned, even after following a link in that tab.');
  topic('favorites', 'addFavorite favoritesScope', 'Favorites', 'limit maximum many top icons different profile', `Up to ${favorites} at the top of the sidebar. Share them across all spaces or just spaces using the same browser profile.`);
  topic('folders', 'createFolder nestFolder deleteFolder', 'Folders', 'folder group nested delete organize pins inside', `A folder holds pins and other folders, up to ${depth} levels deep. Deleting a folder moves its contents up a level.`);
  topic('nested', 'tab.nest nestWebTabs nestAppTabs', 'Nested tabs', 'flat tree underneath children indent', 'A new tab can sit under the one that opened it. Turn off nesting for sites and apps for a flat list.');
  topic('rename', 'renameTab cmd:rename-tab', 'Rename a tab', 'custom title name', 'Use the tab’s menu. The name you give it appears in the sidebar.');
  topic('select', 'tab.move', 'Select several tabs', 'multiple range together', 'Shift-click for a range. On a Mac, Command-click adds or removes individual tabs.');
  topic('split', 'createSplit cmd:add-split', 'Split View', 'panes two side by side together next grid many limit', `See up to ${panes} pages or apps together. Drag a tab onto a page to start or add a pane.`);
  topic('split-apart', 'breakOutSplit cmd:separate-pane', 'Take a split apart', 'separate remove pane', 'Separate a page from a split to keep it as a tab. Closing a pane closes its page.');
  topic('spaces', 'createSpace space.icon', 'Spaces', 'workspace group rename emoji icon work', 'A space has its own tabs, pins, folders, name, icon and look. Edit it from its menu.');
  topic('space-delete', 'deleteSpace', 'Delete a space', 'last remove tabs go', 'Its tabs and pins move to the first other space. You cannot delete the last space.');
  topic('space-theme', 'setSpaceTheme themes.open', 'A theme per space', 'different switch each look', 'Choose a theme for this space from its menu. Other spaces can use another theme.');
  topic('space-background', 'space.editBackground space.setBackground', 'Space color and background', 'picture photo wallpaper gradient paint image', 'Open the space’s color editor to choose a color, gradient or picture. You pick the file yourself.');
  topic('sidebar', 'sidebar.toggle sidebarSide', 'Hide the sidebar', 'show left edge keep open hidden hover', 'Toggle the sidebar to keep it open or hide it. Move the pointer to its edge to bring it out temporarily.');
  if (has('pageToolbar')) topic('toolbar', 'toolbar.toggle pageToolbar', 'Show or hide the toolbar', 'address url bar back forward reload arrows top strip above page full height', 'Shown, the address, Back, Forward and Reload are above the page. Hidden, they are in the sidebar and the page has the full height. Each theme keeps its own.');
  topic('width', 'sidebar.toggle', 'Sidebar width', 'narrower wider resize drag', 'Drag the inside edge of the docked sidebar. The theme sets its narrowest and widest sizes.');
  const make = lines.some((l) => l.kind === 'field') ? ' You can also describe a new look in Ask.' : '';
  topic('themes', 'themes.open cmd:settings-themes', 'Themes', 'many number count own make create import', `There are ${BUILTIN_FACTS.length} built-in themes. Choose one in Themes or add a theme from a file.${make}`);
  topic('edit', 'theme.edit', 'Edit Theme', 'letters tiny bigger font text rows spacing size corners', 'Edit the current theme by hand. Available options depend on the theme. An edit can affect other spaces wearing it.');
  topic('changes', 'theme.changes', 'Theme changes', 'reset history original undo restore edits return', 'Turn an edit off or back on. Returning to the original look keeps your list of changes.');
  topic('library', 'library.open library.section', 'Library', 'contains find collections', 'Find Link Rules, Media, Downloads, Easels, Spaces, Boosts and Archive here.');
  topic('link-rules', 'addAirTrafficRule cmd:link-rules', 'Link Rules', 'always website route automatic open work', 'Send links for a site to a chosen space. Change or turn off its rule in the Library.');
  topic('downloads', 'activity.downloads cmd:recent-downloads', 'Downloads', 'files folder downloaded progress', 'See recent downloads in the Library. Your browser chooses where files are saved. Showing a file leaves it on disk.');
  topic('media', 'activity.media media.focus', 'Media', 'playing music video song sound player', 'Find recent media in the Library. Use the player to go to the source or pause playback.');
  topic('mute', 'muteTab cmd:mute-all cmd:unmute-all', 'Mute tabs', 'silence sound everything noise audio', 'Mute a single tab from its menu or mute all tabs from the command bar. You can unmute them there too.');
  if (has('autoPip')) topic('pip', 'pip.open autoPip', 'Picture in Picture', 'video player corner floating move resize', 'Drag the little video to move it, pinch to change its size. You can turn off automatic pop-out.');
  topic('boosts', 'boost.open cmd:site-boost', 'Boosts', 'website bigger brighten dark zoom pictures', 'Change text size, colors or other parts of one site. A Boost styles the site. A theme styles the window around it.');
  topic('easels', 'easel.new cmd:new-easel', 'Easels', 'board canvas export image notes html', 'Collect links, notes and pictures on a board. Export an easel as a picture or an HTML file.');
  topic('sleep', 'unloadTab', 'Sleeping tabs', 'memory page reload loading again unloaded return come back awake sleep', 'An unloaded page stays in the sidebar and loads again when opened. It has not been archived.');
  topic('history', 'activity.history keepHistory', 'Browsing history', 'search visits kept yesterday read browsing history long', `Margin keeps its own visits for up to ${days} days. Search in the command bar or open History. Your browser keeps its own record.`);
  topic('data', 'keepHistory searchSuggestions', 'Privacy', 'data sent anywhere share who see browsing', 'Your library lives on this computer. Search suggestions can send what you type to your search engine. A web AI receives your question and details from Margin when you ask.');
  topic('browsers', 'setSpaceProfile', 'Supported browsers', 'which work support compatible', `On ${os === 'mac' ? 'Mac' : 'Windows'}: ${names}. Your browser opens the actual pages.`);
  topic('extensions', 'setSpaceProfile', 'Browser extensions', 'plugins work add-ons', 'Your browser’s extensions still belong to that browser and profile. Manage them there.');
  topic('passwords', 'setSpaceProfile', 'Passwords and sign-ins', 'cookies accounts log out logout credentials', 'They stay in the browser and profile that opens the page. Manage them there. Ask cannot read passwords or sign you out.');
  topic('space-browser', 'setSpaceProfile', 'Browser for a space', 'change profile new pages different browser', 'Choose a browser or profile for a space in its editor. New pages use it. Open tabs stay in their browser.');
  topic('preview', 'tab.preview autoPeekPins', 'Link preview', 'popup peek card shift click', 'Shift-click a link to preview it over the page. Links to other sites from pins and favorites can open this way automatically.');
  topic('windows', 'window.new cmd:new-window', 'Another window', 'second screen display new window', 'Open a new window from the command bar. A second window can show another space.');
  topic('full-page', 'window.fullscreen cmd:full-page', 'Full screen', 'enter exit page', 'Use the window’s full-screen control. Full Page lets you concentrate on the page.');
  topic('undo', 'undo', 'Undo', 'back restore changes many far', `Margin keeps up to ${undo} undoable library changes while it runs. A theme’s list of changes is separate.`);
  topic('bar', 'palette.open', 'Command bar', 'address url type search open tab', 'Start a new tab to search, enter an address or run a command. Edit the current address to stay in the same tab.');
  topic('ask', 'ask.toggle', 'Ask', 'ai chat question assistant minimize', 'Ask about Margin or describe a change. Check the card for what actually happened. You can make the panel small while it works.');
  topic('talks', 'ask.toggle', 'Chat history', 'conversation saved forget kept long', `Closing the panel leaves the conversation in Margin. Chats expire after ${limit('chat/log', 'KEPT_FOR')} days without a new message.`);
  topic('report', 'ask.toggle', 'Feature requests and problems', 'report bug broken suggestion github', 'Review the draft before opening GitHub. You decide whether to submit it there. Report a security problem privately.');
  if (os === 'mac') {
    topic('apps', 'palette.open', 'Mac apps', 'app open use launch', 'Type an installed app’s name in the command bar to open it beside your tabs.');
    const host = readFileSync(new URL('../app/platforms/macos/shell/HostDestination.swift', import.meta.url), 'utf8');
    const version = host.match(/version.majorVersion >= (\d+)/)?.[1];
    if (!version) throw Error('Check the Mac version in HostDestination.swift');
    topic('needs', 'window.new', 'Mac requirements', 'macos version 15 system support', `Showing pages and apps inside Margin needs macOS ${version} or later and Accessibility permission.`);
    if (!has('openAtSignIn')) missing('startup', /^openAtSignIn$/, 'Launch at sign-in on Mac', 'login start automatically boot startup', 'Use the Mac’s Login Items to choose what opens when you sign in.');
  }
  if (has('privateBrowser')) topic('private', 'privateBrowser', 'Private windows', 'incognito private browsing', 'Use the private window command by hand. Private pages stay out of Ask and Margin history.');
  else topic('private', 'keepHistory', 'Private windows here', 'incognito private browsing', 'Open a private window in the browser itself. Ask cannot see private pages.');

  if ([...known].some(k => /^(topTabs|tabsAtTop|tabBarPosition)$/i.test(k.replace(/^cmd:/, '').replaceAll('-', ''))))
    throw Error('Review top-tabs: a native setting may now do it');
  topic('top-tabs', 'tab.activate', 'Tabs across the top', 'horizontal row top bar', 'Ask can try a theme drawing to place tabs across the top. Keep the tab list visible. For left or right, use the sidebar side setting.');
  missing('sync', /^(?:syncSpaces|syncLibrary|cloudSync|sync\.start)$/i, 'Sync between computers', 'spaces cloud other mac device synchronize', 'Margin has no automatic sync for your spaces. Offer a feature request.');
  missing('phone', /^(?:ios|mobile|iphone|android)$/i, 'Phone app', 'iphone ipad ios android mobile', 'There is no mobile version.');
  missing('schedule', /scheduleTabs|openAtTime|remindTab|tab\.remind/i, 'Scheduled pages and reminders', 'remind tomorrow morning automatically timer daily', 'Pin a page or put the pages in a folder to open together later. Offer a feature request.');
  missing('lock', /lockSpace|space\.lock|spacePassword/i, 'Lock a space', 'password protect passcode', 'A space is not a password-protected area. Offer a feature request.');
  missing('move-open', /moveTabToBrowser|tab\.changeBrowser/i, 'Move a live tab between browsers', 'move open tab switch browser', 'Open its address in a space using the other browser. The original page and its sign-in stay where they are.');
  missing('duckduckgo', /^duckduckgo$/i, 'DuckDuckGo as a browser', 'duckduckgo browser', 'You can choose it for search, but it cannot host pages in Margin.');
  missing('ad-block', /blockAds|adBlock|vpn\.start/i, 'Built-in ad blocker or VPN', 'ads tracking blockers', 'Use a compatible extension in the browser that opens the page.');
  missing('sleep-hours', /sleepAfter|unloadAfter|sleepTimer/i, 'Sleep timer for tabs', 'hours minutes delay sleep', 'There is no setting for when pages sleep. The archive delay controls when unused tabs close instead.');
  missing('language', /^(language|locale|uiLanguage)$/i, 'Changing the interface language', 'german english translate localization', 'Margin’s interface is in English. Ask can answer in other languages.');
  missing('linux', /^linux$/i, 'Linux version', 'run linux ubuntu', 'There is no Linux build.');
  missing('print', /^(?:print|page\.print|cmd:print)$/i, 'Printing in Ask', 'print page paper', 'Use Print in the app or browser showing the page.');
  missing('find', /^(?:findOnPage|page\.find|cmd:find)$/i, 'Find text on a page in Ask', 'find word search page', 'Use Find in the app or browser showing the page.');
  if (has('ask')) {
    topic('fill', 'ask tab.activate', 'Acting inside a website', 'buy book type submit fill form purchase scroll click choose', 'Inspect visible controls first. With permission, scroll, follow a simple link on this site, open details, fill an empty text field with the person’s words or choose an option. Leave submission, purchases and sensitive pages to the person.');
    topic('page-excerpts', 'ask tab.activate', 'Compare pages and check the deciding line', 'find catch summarize extract table headings selection screenshot cite verify sources', 'Identify the open tabs first. With permission, read bounded excerpts or tables and quote the exact passage supporting each claim. Point out missing evidence. A screenshot uses local text recognition. Pasting a reference picture gives a palette.');
    topic('resume', 'ask tab.activate', 'Before the interruption', 'outside link return previous before interrupted', 'Find before_link for the last tab displaced by an outside link in this window, then open that tab if requested.');
    topic('copies', 'ask tab.activate', 'Other copies', 'duplicate copies open address browsers', 'Find other_copies for other open tabs with this exact address. Keep their browser and space separate.');
    topic('draft', 'ask tab.activate', 'Unfinished typing', 'unsaved edits draft unsent', 'Read the draft flag for a supported open tab. This reports possible unfinished edits without reading what was typed.');
    topic('keep-side', 'ask createSplit', 'Keep this side', 'replace swap split keep pane', 'Use split with shape keep. Give the tab to keep first and the new partner second.');
  }
  missing('files', /deleteDownload|file\.delete/i, 'Deleting downloaded files', 'trash remove file download', 'Show the file in its folder and remove it there yourself.');
  missing('browser-history', /clearBrowserHistory|deleteCookies/i, 'Clearing a browser’s own history', 'erase wipe cookies', 'Clear the browser’s own history and cookies in that browser. Clearing Margin’s history is separate.');
  return out;
}
