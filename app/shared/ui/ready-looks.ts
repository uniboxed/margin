// Looks that are ready: what people name most, each as ten words (ui/theme-words.ts) and one line of ours about how it
// looks. They're the pictures somebody chooses from, the answer when no AI is connected or one fails, what helps a small one
// with a name it doesn't know, and where Another One takes its clothes from. Nothing in them is a name, a logo or a figure of
// anybody's: `for` is what people say, only ever read; `name` is what's shown.
import { colorHex } from './palette.ts';
import { dressed, fromWords, wordsOf, type Made, type Words } from './theme-words.ts';
import type { MadeValues } from './theme-made.ts';

export interface ReadyLook { name: string, for: readonly string[], looks: string, words: Words }
const look = (line: string, looks: string, ...says: string[]): ReadyLook => { const words = wordsOf(line)!; return { name: words.name!, for: says, looks, words: { ...words, scene: looks } }; };

export const READY_LOOKS: readonly ReadyLook[] = Object.freeze([
  // ---- places and moods
  look('Sunday Kitchen: cream, cherry, light by day, serif, round, roomy, gingham, cards', 'a sunny kitchen: gingham cloth in cherry red, recipe cards, enamel, labels sewn on', 'kitchen', 'grandma’s kitchen', 'granny', 'cottage', 'picnic', 'recipes', 'bakery'),
  look('Reading Room: forest, honey, light by day, serif, slightly round, normal, wood, books', 'an old library: books in piles, green walls, brass plates and lamps', 'library', 'old books', 'bookshop', 'scholar', 'dark academia', 'study'),
  look('Under the Stars: midnight, honey, always dark, rounded, very round, roomy, stars, pills', 'the night sky from a hill: deep blue, a few gold stars, glass', 'night sky', 'stars', 'galaxy', 'moon', 'observatory', 'space at night'),
  look('Rain on the Window: slate, sky, light by day, plain, round, normal, rain, plain', 'rain down a window pane, gray blue, a lamp on somewhere', 'rain', 'rainy day', 'storm', 'fog', 'cozy rain'),
  look('Rainy Evening: denim, honey, always dark, rounded, very round, roomy, rain, plain', 'a rainy evening: drops on the glass, street lights out of focus, one warm lamp', 'rainy evening', 'rainy night', 'evening rain', 'drizzle'),
  look('Night Train: teal, honey, always dark, condensed, slightly round, normal, none, tickets', 'a sleeper train through the mountains: dark green, brass, a ticket for every tab', 'night train', 'sleeper', 'railway', 'orient', 'journey'),
  look('Neon Street: ink, hot pink, always dark, condensed, round, normal, rain, plain', 'a street of neon signs in the wet at two at night, pink and black', 'neon', 'tokyo', 'cyberpunk', 'city at night', 'nightclub', 'vaporwave'),
  look('Garden Diary: mint, rose, light by day, handwritten, round, roomy, leaves, plain', 'a garden kept in a diary: leaves pressed in the pages, roses, photos taped in', 'garden', 'flowers', 'botanical', 'cottagecore', 'herbarium', 'spring'),
  look('Swimming Pool: ice, orange, light by day, rounded, very round, roomy, tiles, pills', 'pool tiles in summer light, an orange float, everything round', 'pool', 'summer', 'swimming', 'holiday', 'beach'),
  look('Harbor: navy, red, light by day, condensed, slightly round, normal, stripes, plain', 'a harbor in the morning: navy cloth, red buoys, painted letters on a boat', 'sea', 'nautical', 'sailor', 'lighthouse', 'boat', 'fisherman'),
  look('Log Cabin: walnut, orange, light by day, serif, slightly round, normal, wood, plain', 'a cabin in the snow: planks, a fire, thick mugs', 'cabin', 'fireplace', 'ski lodge', 'sauna', 'winter', 'autumn'),
  look('Tea House: snow, moss, light by day, serif, slightly round, roomy, none, lines', 'a tea house: white paper, one green, much room and little else', 'tea house', 'zen', 'japan', 'minimal', 'calm', 'ryokan'),
  look('Desert Road: terracotta, cream, light by day, condensed, square, normal, none, tickets', 'a road through red hills, painted boards, a long evening', 'desert', 'western', 'canyon', 'cowboy', 'ranch', 'road trip'),
  look('Cloud Nursery: powder blue, apricot, light by day, rounded, very round, roomy, clouds, stickers', 'a nursery: clouds on the wall, wooden toys, soft corners', 'nursery', 'baby', 'toys', 'kids', 'clouds'),
  look('Bubblegum: blush, hot pink, light by day, rounded, very round, roomy, dots, keys', 'a sweet shop: pink on pink, sugar and gum balls', 'candy', 'bubblegum', 'pink', 'sweets', 'marshmallow'),
  look('Ice Cream Van: mint, cherry, light by day, geometric, very round, roomy, stripes, pills', 'an ice cream van on the promenade: mint stripes, a cherry on top', 'ice cream', 'popsicle', 'gelato', 'summer fair'),
  look('First Snow: snow, denim, light by day, plain, round, roomy, snow, plain', 'the first morning of snow: white, quiet blue shadows, frost on glass', 'snow', 'winter morning', 'ice', 'frost'),
  look('Deep Sea: navy, sea green, always dark, rounded, very round, normal, waves, pills', 'far under the sea: dark water, a green light, slow waves', 'ocean', 'underwater', 'deep sea', 'aquarium', 'submarine'),
  look('Moss and Stone: sage, chocolate, light by day, serif, round, roomy, linen, plain', 'a stone wall with moss, linen, a path through the woods', 'forest', 'moss', 'nature', 'earthy', 'hiking'),
  look('Golden Hour: apricot, plum, light by day, serif, round, roomy, none, pills', 'the last hour of sun: apricot walls, long plum shadows', 'sunset', 'golden hour', 'evening', 'warm', 'cozy'),
  look('Greenhouse: ivory, emerald, light by day, plain, slightly round, normal, leaves, cards', 'a greenhouse in iron and glass, labels on every pot', 'greenhouse', 'plants', 'jungle', 'monstera'),
  look('Lavender Field: lavender, plum, light by day, serif, round, roomy, linen, lines', 'rows of lavender, linen sheets, a warm wind', 'lavender', 'provence', 'purple', 'lilac'),
  // ---- styles of a time
  look('Morning Edition: ivory, ink, light by day, serif, square, tight, none, lines', 'a newspaper: black on warm paper, a masthead between rules', 'newspaper', 'editorial', 'headline', 'the news', 'journal'),
  look('Mixtape: sand, orange, light by day, condensed, slightly round, normal, stripes, cassettes', 'a shelf of tapes from the car: orange labels, felt pen, a tape deck', 'cassette', 'mixtape', 'eighties', '80s', 'tapes', 'boombox'),
  look('Matinee: burgundy, honey, light by day, condensed, slightly round, normal, rays, tickets', 'a picture house: red velvet, gold letters, tickets torn at the door', 'cinema', 'old movies', 'theatre', 'theater', 'film'),
  look('Player One: ink, lime, always dark, pixel, square, normal, scanlines, plain', 'the first games: green on black, a screen that hums', 'arcade', '8-bit', 'video game', 'retro game', 'pixel art', 'console'),
  look('Grand Hotel: emerald, honey, light by day, geometric, square, normal, rays, plain', 'a hotel from the twenties: green marble, thin gold lines, a lift boy', 'art deco', 'gatsby', 'jazz age', 'twenties', 'luxury'),
  look('Space Program: ivory, orange, light by day, geometric, very round, normal, none, pills', 'mission control: ivory panels, orange switches, dots of light', 'space age', 'nasa', 'rocket', 'spaceship', 'seventies sci-fi'),
  look('Lava Lamp: mustard, burgundy, light by day, geometric, very round, roomy, none, plain', 'the seventies: mustard, wine and round letters', 'seventies', '70s', 'disco', 'groovy', 'mid century'),
  look('Teletype: ink, honey, always dark, mono, square, tight, scanlines, plain', 'a terminal in the cellar: amber letters, a cursor', 'terminal', 'hacker', 'amber', 'mainframe', 'command line', 'coder'),
  look('Chalkboard: forest, butter, always dark, handwritten, slightly round, normal, none, lines', 'a school blackboard: chalk, a wooden ledge, yesterday’s sums', 'chalkboard', 'school', 'blackboard', 'teacher', 'classroom'),
  look('Comic Book: yellow, red, light by day, condensed, slightly round, normal, dots, stickers', 'a comic: yellow and red, thick ink, a shout on every page', 'comic', 'comics', 'pop art', 'superhero', 'cartoon'),
  look('Memphis: butter, hot pink, light by day, geometric, round, normal, confetti, keys', 'the loud eighties: squiggles, triangles, pink on yellow', 'memphis', 'party', 'confetti', 'nineties', '90s', 'postmodern'),
  look('Drafting Table: blue, white, light by day, mono, square, normal, grid, lines', 'a blueprint: white lines on blue, measured twice', 'blueprint', 'architect', 'engineer', 'technical', 'construction'),
  look('Law Office: chocolate, emerald, light by day, typewriter, slightly round, normal, none, folders', 'an office with blinds: manila folders, a walnut desk, a typewriter', 'detective', 'noir', 'office', 'lawyer', 'folders', 'files'),
  look('Workshop: charcoal, orange, always dark, condensed, slightly round, normal, none, keys', 'a workshop: steel, orange handles, everything in its place', 'workshop', 'garage', 'industrial', 'tools', 'machine'),
  look('Quilt: blush, denim, light by day, rounded, slightly round, roomy, gingham, plain', 'a quilt: patches, a running stitch, denim', 'quilt', 'sewing', 'craft', 'patchwork', 'knitting'),
  // ---- things people name
  look('Post Office: butter, brick, light by day, typewriter, slightly round, normal, none, cards', 'the counter of a post office: stamps, brown paper, red ink', 'post', 'mail', 'stamps', 'letters', 'parcel'),
  look('Travel Journal: sand, teal, light by day, typewriter, slightly round, roomy, paper, cards', 'a journal from a long trip: photos taped in, tickets, tea stains', 'travel', 'scrapbook', 'journal', 'diary', 'postcards'),
  look('Engineer’s Notebook: white, blue, light by day, mono, square, tight, grid, plain', 'squared paper and a blue pen, one page an idea', 'notebook', 'graph paper', 'math', 'science', 'lab'),
  look('Corner Café: stone, chocolate, light by day, serif, round, normal, linen, pills', 'a café in the morning: brown cups, linen, a chalked menu', 'coffee', 'café', 'espresso', 'latte', 'barista'),
  look('Vinyl: black, red, always dark, condensed, slightly round, normal, none, tickets', 'a record shop: black sleeves, one red label', 'vinyl', 'records', 'jazz', 'music', 'album'),
  look('Hi-Fi: silver, burgundy, light by day, geometric, slightly round, normal, none, keys', 'a stereo from the good years: brushed metal, a wine red lamp', 'hi-fi', 'stereo', 'radio', 'amplifier', 'audio'),
  look('Fashion Week: white, black, light by day, serif, square, roomy, none, lines', 'a fashion magazine: white pages, very tall letters', 'fashion', 'magazine', 'runway', 'elegant', 'black and white'),
  look('Circus: cream, red, light by day, serif, slightly round, normal, rays, tickets', 'a circus poster: red and cream, letters on parade', 'circus', 'carnival', 'fair', 'poster'),
  look('Zine: white, lime, light by day, typewriter, square, tight, dots, stickers', 'a zine from a copy shop: cut and pasted, one loud color', 'zine', 'punk', 'graffiti', 'street', 'skate'),
  look('Lemon Grove: butter, moss, light by day, rounded, round, roomy, leaves, pills', 'lemons and leaves against a warm wall', 'lemon', 'citrus', 'yellow', 'italy', 'sunny'),
  look('Peach: apricot, brick, light by day, rounded, very round, roomy, none, keys', 'a bowl of peaches: soft, warm, a little fuzz', 'peach', 'fruit', 'orange', 'soft'),
  look('Moonlit Library: aubergine, honey, always dark, serif, slightly round, normal, stars, books', 'a library with the lights out: violet dark, gold on the spines', 'witch', 'magic', 'wizard', 'fantasy', 'spells', 'halloween'),
  look('Terrace: terracotta, sea green, light by day, serif, round, roomy, tiles, plain', 'a tiled terrace: terracotta, sea green glass, noon', 'terrace', 'mediterranean', 'morocco', 'spain', 'greece'),
  look('Denim: denim, caramel, light by day, serif, slightly round, normal, linen, plain', 'a pair of jeans: indigo cloth, orange thread', 'jeans', 'denim', 'workwear', 'indigo'),
  look('Birthday: white, orange, light by day, rounded, very round, roomy, confetti, stickers', 'a birthday: paper streamers, candles, presents', 'birthday', 'party', 'celebration', 'new year', 'fun'),
  look('Quiet Gray: stone, slate, light by day, plain, round, normal, none, plain', 'gray on gray, nothing that asks for anything', 'gray', 'quiet', 'neutral', 'plain', 'focus', 'simple'),
  look('Night Shift: charcoal, sky, always dark, plain, round, normal, none, plain', 'a desk at night: charcoal, one cool lamp', 'dark', 'night', 'dark mode', 'work at night'),
  look('Rose Tea: blush, burgundy, light by day, serif, very round, roomy, none, cards', 'tea in thin cups: blush, wine red, a silver spoon', 'romantic', 'rose', 'valentine', 'tea', 'soft pink'),
  look('Ferry Office: teal, butter, light by day, condensed, square, tight, stripes, tickets', 'a ferry office: teal boards, times of departure, paper tickets', 'station', 'airport', 'train', 'departures', 'ferry'),
  look('Honey: honey, chocolate, light by day, rounded, very round, normal, none, pills', 'a jar of honey in the sun', 'honey', 'bees', 'golden', 'autumn gold'),
  look('Ink Garden: white, ink, light by day, serif, slightly round, roomy, leaves, lines', 'plants drawn with a pen, in black, on good paper', 'ink drawing', 'engraving', 'black ink', 'illustration'),
  look('Pinball: purple, yellow, light by day, condensed, round, normal, rays, stickers', 'a pinball table: purple, yellow and bells', 'pinball', 'casino', 'game show', 'loud', 'colorful'),
  look('Weather Station: ice, navy, light by day, mono, slightly round, normal, grid, keys', 'a weather station: pale blue paper, needles that draw', 'weather', 'science', 'instruments', 'data', 'dashboard'),
  look('Olive Grove: olive, cream, light by day, serif, slightly round, roomy, linen, lines', 'olives, dry stone, cloth on a table outside', 'olive', 'tuscany', 'mediterranean garden', 'green'),
  look('Red Velvet: burgundy, blush, always dark, serif, very round, roomy, none, pills', 'a red room, soft and dark', 'velvet', 'opera', 'wine', 'red', 'drama'),
]);

/** A ready look as a theme. */
// (Its name isn't a wish: Rose Tea is blush, and says so.)
export const readyTheme = (l: ReadyLook): Made => fromWords(l.words);
const bare = (s: string) => ` ${s.toLowerCase().replace(/[’']s\b/g, 's').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
/** The ready looks nearest to what was said, best first: ones it names, then ones it shares a word with. Empty: none is near. */
export function readyFor(wish: string): ReadyLook[] {
  const said = bare(wish), words = said.trim().split(' ').filter((w) => w.length > 2 && !SMALL.has(w));
  return READY_LOOKS.map((l, i) => {
    let score = said.includes(bare(l.name)) ? 100 : 0;
    for (const f of l.for) if (said.includes(bare(f))) score = Math.max(score, 40 + f.length) + 4;
    const all = bare([l.name, ...l.for, l.looks].join(' '));
    for (const w of words) if (all.includes(` ${w} `) || all.includes(` ${w}s `) || (w.endsWith('s') && all.includes(` ${w.slice(0, -1)} `))) score += 6;
    return { l, i, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.l);
}
const SMALL = new Set(['the', 'and', 'with', 'that', 'this', 'like', 'make', 'theme', 'look', 'looks', 'for', 'from', 'into', 'very', 'bit', 'more', 'some', 'something', 'want', 'give', 'please', 'feel', 'feels', 'old', 'one', 'color', 'colors']);
/** Another way for a theme to look: its wall and its light stay, all the rest is a ready look's, those nearest its wish first,
 *  and none that was worn already (`seen`: the names). What changes, by field, and whose clothes they are. */
export function anotherOne(v: MadeValues, wish: string, seen: readonly string[] = []): { from: string, change: Record<string, string | number | null> } {
  const near = readyFor(wish).slice(0, 8), rest = READY_LOOKS.filter((l) => !near.includes(l));
  const order = [...near, ...rest.slice(wish.length % 7), ...rest.slice(0, wish.length % 7)].filter((l) => !seen.includes(l.name));
  const now = JSON.stringify([v.tabs, v.pattern, v.font]);
  const pick = order.find((l) => { const t = readyTheme(l).values; return JSON.stringify([t.tabs, t.pattern, t.font]) !== now && (t.feel !== 'neon' || v.light === 'dark') && colorHex(t.accent) !== colorHex(v.ground); }) ?? READY_LOOKS[0];
  return { from: pick.name, change: dressed(v, readyTheme(pick).values) };
}
