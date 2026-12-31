// Everything on this site that belongs to somebody else: pictures of real public pages and of real apps in the live window, and their icons. The files are
// in icons/ and pictures/ here and nowhere else. /credits/ is made from this list, and the build fails for a file that isn't on it or an entry that's not whole.
//
// One entry puts a real page or app in the live window, in the place of the drawn one (`slot`, by its name in scripts/live/first.js). Without it the drawn one
// is back. WITHOUT takes out everything of an owner in one step:
//   WITHOUT = ['apple'];     no icon and no app of Apple's anywhere, the drawn ones instead
//
// Pictures of pages: node tools/others.ts pages [slot …]. Of apps: node tools/others.ts app <slot> <folder>. README.md beside this has the rules.
export const WITHOUT = ['figma']; // (Figma asks to be asked before its pages are shown: press@figma.com)

/** Whose things they are. rule: what they themselves say about it, in short. mark: the notice they ask for. */
export const OWNERS = {
  wikimedia: { name: 'Wikimedia Foundation', link: 'https://www.wikimedia.org/', rule: 'Trademark policy, 3.6 and 4.4: its marks and the look of its sites may be shown to refer to its sites, truthfully and without a hint of endorsement (nominative use); any other use in a publication needs a license. https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_Trademark_Policy',
    mark: 'Wikipedia, Wikivoyage and Wikimedia Commons are trademarks of the Wikimedia Foundation. We are not endorsed by or affiliated with the Wikimedia Foundation.' },
  osm: { name: 'OpenStreetMap', link: 'https://www.openstreetmap.org/copyright', rule: 'The map: open data (ODbL) and tiles under CC BY-SA 2.0, with the credit in sight. The name and logo: trademark policy, 3.3, to refer to it (nominative use); a screenshot in a publication otherwise needs a license. https://osmfoundation.org/wiki/Trademark_Policy',
    mark: 'OpenStreetMap is a trademark of the OpenStreetMap Foundation. We are not endorsed by or affiliated with the OpenStreetMap Foundation.' },
  mozilla: { name: 'Mozilla', link: 'https://developer.mozilla.org/', rule: 'The words: CC BY-SA 2.5 or later, by Mozilla Contributors, with a link to the page. The logo: to refer truthfully to what it stands for, with the notice, and no hint of endorsement. https://www.mozilla.org/foundation/trademarks/policy/',
    mark: 'MDN and the MDN logo are trademarks of Mozilla.org in the US and other countries. Mozilla isn’t connected with Margin.' },
  figma: { name: 'Figma', link: 'https://www.figma.com/', rule: 'Its marks may be used to identify Figma truthfully, smaller than our own. Screenshots are only named for teaching and school; for anything else it asks to be asked (press@figma.com). https://www.figma.com/using-the-figma-brand/',
    mark: 'Figma and its logo are trademarks of Figma, Inc.' },
  standard: { name: 'Standard Ebooks', link: 'https://standardebooks.org/', rule: 'Everything it makes is given to the public domain (CC0 1.0). https://standardebooks.org/about/standard-ebooks-and-the-public-domain' },
  nasa: { name: 'NASA', link: 'https://www.nasa.gov/', rule: 'Its pictures are generally not under copyright in the US. NASA is named as the source, nothing may suggest that it endorses us, and its insignia isn’t shown. https://www.nasa.gov/nasa-brand-center/images-and-media/',
    mark: 'NASA doesn’t endorse Margin.' },
  godot: { name: 'Godot Engine', link: 'https://godotengine.org/', rule: 'The documentation: CC BY 3.0. The logo: CC BY 4.0, only for Godot itself. https://godotengine.org/press/',
    mark: 'Documentation by Juan Linietsky, Ariel Manzur and the Godot community. Logo by Andrea Calabró.' },
  python: { name: 'Python Software Foundation', link: 'https://www.python.org/psf-landing/', rule: 'The documentation: PSF License Version 2. The logo, unaltered, may be used to refer to Python without asking. https://www.python.org/psf/trademarks/',
    mark: '“Python” and the Python logos are trademarks or registered trademarks of the Python Software Foundation.' },
  apple: { name: 'Apple', link: 'https://www.apple.com/', rule: `“You may not use the Apple Logo or any other Apple-owned graphic symbol, logo, or icon on or in connection with web sites, products, packaging, manuals, promotional/advertising materials, or for any other purpose except pursuant to an express written trademark license from Apple, such as a reseller agreement.” Shown all the same, by our own decision: WITHOUT = ['apple'] takes all of it out. https://www.apple.com/legal/intellectual-property/guidelinesfor3rdparties.html`,
    mark: 'Mac and macOS are trademarks of Apple Inc., registered in the U.S. and other countries and regions.' },
  microsoft: { name: 'Microsoft', link: 'https://code.visualstudio.com/', rule: 'Screenshots may be used on websites: whole, unaltered, under the full name, with the sentence below, and nobody else’s things in them. Its product icons may not be used online, so the icon is one of ours. https://www.microsoft.com/en-us/legal/intellectualproperty/copyright/permissions',
    mark: 'Used with permission from Microsoft.' },
};

const CC = 'https://creativecommons.org/licenses/', FILE = 'https://commons.wikimedia.org/wiki/File:', day = '2026-12-31';
const photo = (file, who, license, what = 'Photo') => [what, who, FILE + file, license, license === 'Public domain' ? 'https://commons.wikimedia.org/wiki/Help:Public_domain' : license === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : CC + license.slice(3).toLowerCase().replace(' ', '/') + '/'];
// (Standard Ebooks' covers are paintings that are free in the US. Here only books whose painter died over 70 years ago, so that they're free in Europe too: a book's colophon there names its painting.)
const wiki = { owner: 'wikimedia', when: day, license: 'Words: CC BY-SA 4.0, by the page’s editors', licenseLink: CC + 'by-sa/4.0/', block: ['**Special:BannerLoader**'], hide: '#siteNotice,.mw-pulsating-dot', changed: 'notices to readers are left out.' }, night = { dark: 'too' }, mac = { owner: 'apple', when: day, license: '© Apple Inc.', changed: 'the window’s three buttons are covered, as Margin does it.' };

/**
 * slot: whose place it takes. app: its bundle id, for an app on the Mac (a page has none). title, url: as the tab and the address bar have them. name: what its tab is called instead, as somebody would rename it in Margin.
 * icon: a file in icons/, as its owner made it (false: the site has none, and Margin draws its own for it). say: what to type in the command bar to find it (false: it's open nowhere, only a link leads to it).
 * from, when, license, by: where the picture was taken, on which day, under what terms it may be shown, whose work is in it.
 * changed: what isn't as it was. links: places in the picture that lead to another slot: { find: a selector on the real page, to: a slot }.
 * draw: for an app without its icon, one of ours and its color (scripts/live/icons.js). own: an app that keeps its own shape, whatever room there is.
 * whole: its window's three buttons aren't covered, as Margin covers them, because its owner wants nothing over its picture.
 * credit: a line that has to stay in sight, at the bottom whatever the place's size. widths: the pane widths a page is taken at. block, hide: what isn't loaded or shown (said in changed).
 * dark: 'too' if there's a second picture for dark spaces, 'only' if there's just that one.
 */
export const OTHERS = [
  // The first page, beside Notes: the start of a trip.
  { ...wiki, slot: 'weekend', title: 'Kyoto – Travel guide at Wikivoyage', url: 'https://en.wikivoyage.org/wiki/Kyoto', icon: 'wikivoyage.png', say: 'kyoto', widths: [400, 540, 980, 1240],
    by: [photo('Kyoto_banner_Fushimi_Inari_Torii.png', 'Paul Vlaar', 'CC BY-SA 3.0'), photo('Kiyomizu_Temple_in_Kyoto.jpg', 'Tmv', 'CC BY-SA 4.0'), photo('Kyotomap.png', 'Stefan Ertmann and OpenStreetMap', 'CC BY-SA 2.0', 'Map'), photo('Map_mag.png', 'FatCow Web Hosting, Mey2008', 'CC BY-SA 3.0', 'Small icon')] },
  { slot: 'soup', owner: 'standard', title: 'Walden, by Henry David Thoreau - Free ebook download - Standard Ebooks: Free and liberated ebooks, carefully produced for the true book lover', url: 'https://standardebooks.org/ebooks/henry-david-thoreau/walden', icon: 'standard.png', say: 'walden', hide: 'aside.donation', changed: 'a call for donations is left out.', when: day, license: 'CC0 1.0', licenseLink: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { ...wiki, ...night, slot: 'lemons', title: 'Lemonade - Wikipedia', url: 'https://en.wikipedia.org/wiki/Lemonade', darkUrl: 'https://en.wikipedia.org/wiki/Lemonade?vectornightmode=1', icon: 'wikipedia.png', say: 'lemonade', links: [{ find: '#mw-content-text p a[title="Lemon"]', to: 'winter' }],
    by: [photo('Lemonade_-_27682817724.jpg', 'HarshLight', 'CC BY 2.0'), photo('R_Whites_lemonade_(2).JPG', 'Storye book', 'CC BY-SA 4.0')] },
  { ...wiki, slot: 'winter', title: 'Lemon - Wikipedia', url: 'https://en.wikipedia.org/wiki/Lemon', icon: 'wikipedia.png', say: false, 
    by: [photo('P1030323.JPG', 'Elena Chochkova', 'CC BY-SA 4.0'), photo('Lemon-citrus_limon_seedling.jpg', 'Davidals', 'CC BY 3.0'), photo('Citrus_limon_-_Lemon_tree_-_Limonero_-_Limoeiro.JPG', 'Xosema', 'CC BY-SA 4.0'), photo('Flowers_blossoms.jpg', 'Jon Sullivan', 'Public domain')] },
  { ...wiki, ...night, slot: 'crane', title: 'Red panda - Wikipedia', url: 'https://en.wikipedia.org/wiki/Red_panda', darkUrl: 'https://en.wikipedia.org/wiki/Red_panda?vectornightmode=1', icon: 'wikipedia.png', say: 'red panda',
    by: [photo('Red_Panda_(24986761703).jpg', 'Mathias Appel', 'CC0'), photo('Status_iucn3.1_EN_WCAG.svg', 'Pengo', 'CC BY 2.5', 'Drawing')] },
  { slot: 'tonight', owner: 'nasa', title: 'PIA26681~large.jpg (1920×1920)', name: 'The Sun', url: 'https://images-assets.nasa.gov/image/PIA26681/PIA26681~large.jpg', icon: false, say: 'the sun', when: day, license: 'NASA media usage guidelines', licenseLink: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
    by: [['Picture of the Sun', 'NASA/GSFC/Solar Dynamics Observatory', 'https://images.nasa.gov/details/PIA26681', 'no copyright in the US', 'https://www.nasa.gov/nasa-brand-center/images-and-media/']] },
  { ...wiki, slot: 'ferry', title: 'Rail travel in Japan – Travel guide at Wikivoyage', url: 'https://en.wikivoyage.org/wiki/Rail_travel_in_Japan', icon: 'wikivoyage.png', say: 'rail', by: [photo('Hakata_general_train_base_banner.jpg', 'Rsa', 'CC BY-SA 3.0')] },
  { ...wiki, slot: 'packing', title: 'Packing list – Travel guide at Wikivoyage', url: 'https://en.wikivoyage.org/wiki/Packing_list', icon: 'wikivoyage.png', say: 'packing',
    by: [photo('Packing_list_Wikivoyage_banner_2.jpg', 'Carlos Luna, ויקיג\'אנקי', 'CC BY 2.0'), photo('Holiday_Packing_List_-_Packing_Luggage_for_Vacation.jpg', 'Familydestinationsguide.com', 'CC BY 2.0')] },
  { ...wiki, ...night, slot: 'market', title: 'Orizuru - Wikipedia', url: 'https://en.wikipedia.org/wiki/Orizuru', darkUrl: 'https://en.wikipedia.org/wiki/Orizuru?vectornightmode=1', icon: 'wikipedia.png', say: 'orizuru',
    by: [photo('Cranes_made_by_Origami_paper.jpg', 'Laitche', 'Public domain'), photo('Papercranespinninginthewind-2019-12-12.webm', 'Nesnad', 'CC BY 4.0', 'Still of a film'), photo('Origami_Hyakkaku_(One_hundred_cranes).jpg', 'Stu', 'CC BY-SA 3.0')] },
  { slot: 'board', owner: 'figma', title: 'What is color theory? | Figma', url: 'https://www.figma.com/resource-library/what-is-color-theory/', icon: 'figma.png', say: 'color theory', when: day, license: '© Figma, Inc.' },
  { slot: 'budget', owner: 'standard', title: '8. Typography - The Standard Ebooks Manual of Style - Standard Ebooks: Free and liberated ebooks, carefully produced for the true book lover', url: 'https://standardebooks.org/manual/1.9.1/8-typography', icon: 'standard.png', say: '8. typography', when: day, license: 'CC0 1.0', licenseLink: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { ...wiki, ...night, slot: 'poster', title: 'File:Tsunami by hokusai 19th century.jpg - Wikimedia Commons', url: 'https://commons.wikimedia.org/wiki/File:Tsunami_by_hokusai_19th_century.jpg', darkUrl: 'https://commons.wikimedia.org/wiki/File:Tsunami_by_hokusai_19th_century.jpg?vectornightmode=1', icon: 'commons.png', say: 'file:tsunami',
    by: [photo('Tsunami_by_hokusai_19th_century.jpg', 'Katsushika Hokusai', 'Public domain', 'Print')] },
  { slot: 'setlist', owner: 'godot', title: 'Your first 2D game — Godot Engine (stable) documentation in English', url: 'https://docs.godotengine.org/en/stable/getting_started/first_2d_game/index.html', icon: 'readthedocs.png', say: 'your first', when: day, license: 'CC BY 3.0', licenseLink: CC + 'by/3.0/', dark: 'only' },
  // Only real ones, the first pages for work and for code: without them those spaces open with the first page and the night sky.
  { slot: 'grid', owner: 'mozilla', title: 'CSS grid layout - CSS | MDN', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout', icon: 'mdn.png', say: 'css grid', when: day, license: 'Words: CC BY-SA 2.5, by Mozilla Contributors', licenseLink: CC + 'by-sa/2.5/', dark: 'too', block: ['**/pong/**'], hide: 'mdn-placement-top,.page-layout__banner', changed: 'ads are left out.' },
  { slot: 'python', owner: 'python', title: '3. An Informal Introduction to Python — Python 3.15.3 documentation', url: 'https://docs.python.org/3/tutorial/introduction.html', icon: 'python.png', say: '3. an informal', when: day, license: 'PSF License Version 2', licenseLink: 'https://docs.python.org/3/license.html', dark: 'only' },
  // The favorites.
  { slot: 'mail', owner: 'osm', title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/#map=15/35.0020/135.7750', icon: 'osm.png', say: 'openstreet', when: day, license: '© OpenStreetMap contributors, ODbL; map tiles CC BY-SA 2.0', licenseLink: 'https://www.openstreetmap.org/copyright', dark: 'too', hide: '.leaflet-control-attribution', credit: '© OpenStreetMap contributors', changed: 'the welcome is closed, and the credit stands at the bottom of the picture at every size.' },
  { slot: 'news', owner: 'standard', title: 'The Secret Garden, by Frances Hodgson Burnett - Free ebook download - Standard Ebooks: Free and liberated ebooks, carefully produced for the true book lover', url: 'https://standardebooks.org/ebooks/frances-hodgson-burnett/the-secret-garden', icon: 'standard.png', say: 'the secret', hide: 'aside.donation', changed: 'a call for donations is left out.', when: day, license: 'CC0 1.0', licenseLink: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { slot: 'radio', owner: 'python', title: 'The Python Tutorial — Python 3.15.3 documentation', url: 'https://docs.python.org/3/tutorial/index.html', icon: 'python.png', say: 'the python', when: day, license: 'PSF License Version 2', licenseLink: 'https://docs.python.org/3/license.html', dark: 'too' },
  // The apps. What's in each was made up for the picture.
  { ...mac, slot: 'notes', app: 'com.apple.Notes', title: 'Notes', icon: 'notes.png', say: 'notes', dark: 'too' },
  { ...mac, slot: 'music', app: 'com.apple.Chess', title: 'Chess', icon: 'chess.png', say: 'chess', dark: 'only', own: true },
  { ...mac, slot: 'calendar', app: 'com.apple.grapher', title: 'Grapher', icon: 'grapher.png', say: 'grapher', dark: 'too' },
  { ...mac, slot: 'terminal', app: 'com.apple.Terminal', title: 'Terminal', icon: 'terminal.png', say: 'terminal', dark: 'only' },
  // Only real ones, in the spaces for design and for code.
  { ...mac, slot: 'preview', app: 'com.apple.Preview', title: 'Preview', icon: 'preview.png', say: 'preview', dark: 'too', by: [photo('Tsunami_by_hokusai_19th_century.jpg', 'Katsushika Hokusai', 'Public domain', 'The print in it')] },
  { slot: 'editor', owner: 'microsoft', app: 'com.microsoft.VSCode', title: 'Visual Studio Code', icon: false, draw: ['code', '#2f6fd0'], say: 'visual', when: day, license: '© Microsoft', dark: 'only', whole: true },
];
