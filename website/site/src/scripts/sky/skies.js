// Every sky a visitor can get. THINGS are what there is to see, KINDS (kinds.js) how each of them can differ: dress() puts the two together.
// at: where it sits. ev: brightness. fine: how many dots it's worked out for. halves: half of it a frame. calm: how much a new frame counts, less for what hardly moves. stars: how many, how many big ones. far, band: the sky behind it.
import { KINDS } from './kinds.js';
const hole = { sim: 'hole', name: 'Black hole', hint: 'Move to heat the gas. Drag to look around. Click to throw in a star.' };
export const LOAD = { photo: () => import('./photo/photo.js'), hole: () => import('./black-hole/black-hole.js'), object: () => import('./objects/objects.js'), flow: () => import('./flow/flow.js'), row: () => import('./objects/row.js') };
// These fill the screen, so they don't move aside for the words or the browser.
export const WIDE = ['aurora', 'links', 'dawn', 'rise', 'arches', 'parade', 'moons'];
// Nebulas grown from puffs of gas. focus: what sits in the middle. deep: how strong the depth is.
// The puffs were measured from NASA's and STScI's telescope pictures; the README lists which.
const grown = (preset, name, far, more) => ({ sim: 'photo', preset, name, how: far + ' light-years away', asis: 1, pixels: 5.2e6, hint: 'Move to fly through. Scroll to zoom in. Click to light a star.', ...more });
const object = (name, preset, hint) => ({ sim: 'object', name, preset, hint });
const sun = object('A sun', 'sun', 'Move to warm it. Click for a flare.'), magnet = object('Magnetic star', 'pulsar', 'Move to spin it up.'), planets = object('Newborn planets', 'disc', 'Move to carve a path. Click to add a planet.'), dying = object('Dying star', 'ripple', 'Move through it. Click to send a wave.'), comet = object('Comet', 'comet', 'It follows you.'), broken = object('Broken star', 'veil', 'Move to stir it. Click to light it.'), wings = object('Butterfly nebula', 'wings', 'Move through it. Click to send a wave.');
const ringed = object('Ringed planet', 'rings', 'Move the sun. Click to shake the rings.'),
  giant = object('Giant planet', 'giant', 'Stir it. Click to start a storm.'),
  eclipse = object('Eclipse', 'eclipse', 'Move the moon. Click for a flare.'),
  fire = object('Fire world', 'lava', 'Move to melt it. Click to hit it.'),
  bent = object('Bent light', 'lens', 'Move the heavy galaxy. Click to add another.'),
  aurora = object('Aurora', 'aurora', 'It reaches for you. Click to send a wave.'),
  ripples = object('Ripples in space', 'waves', 'Press on space itself. Click to send a wave.'),
  links = object('Constellations', 'links', 'Move to join the stars. Click to join them all.'),
  wormhole = object('Wormhole', 'wormhole', 'It follows you. Click to shake it.'),
  young = object('Young stars', 'reflect', 'Move to light the mist. Click to light a star.'),
  jets = object('Star with jets', 'jet', 'Aim it. Click for more power.'),
  nursery = object('Star nursery', 'nest', 'Carry a light through the dust. Click to light a star.'),
  dawn = object('Sunrise from orbit', 'dawn', 'Move the sun. Click for lightning.'),
  living = object('Living planet', 'earth', 'Move the sun. Click for lightning.'),
  red = object('Desert world', 'mars', 'Move the sun. Click to hit it.'),
  icy = object('Ice moon', 'ice', 'Move the sun. Click to crack the ice.'),
  boiling = object('Volcano moon', 'volcano', 'Move the sun. Click to hit it.'),
  rise = object('Earthrise', 'rise', 'Move the sun. Click to throw a stone.'),
  twins = object('Two suns', 'twins', 'Click to send a wave.'),
  blast = object('Exploding star', 'nova', 'Drag to turn it. Click to blow it up again.'),
  arches = object('Solar storm', 'arches', 'Move to light the arches. Click for a flare.'),
  belt = object('Asteroid belt', 'belt', 'Push the rocks. Click to scatter them.'),
  parade = object('Row of planets', 'parade', 'Point at one. Click to send a wave.'),
  golden = object('Space telescope', 'mirror', 'Tilt it. Click to ripple the mirrors.'),
  crash = object('Worlds colliding', 'crash', 'Click for another blow.'),
  moons = object('Moons of a giant', 'moons', 'Stir the clouds. Click to start a storm.'),
  pair = object('Two black holes', 'pair', 'Move to look around. Click to feed them.');
const isle = (name, p, more) => ({ ...object(name, 'galaxy', 'Move to pull the stars. Click to send a wave.'), seed: 3, at: [0, 0], zoom: 1, pal: ['#8fb0ff', '#ffffff', '#ffc890'], p, stars: [500, 2], ...more });
const place = {
  pillars: grown('webb-pillars', 'Pillars of Creation', '6,500', { focus: [.56, .30], phone: [.56, .34] }),
  orion: grown('roman-orion', 'Orion Nebula', '1,300', { focus: [.55, .47] }),
  horsehead: grown('webb-horsehead', 'Horsehead Nebula', '1,300', { focus: [.5, .62], phone: [.45, .6] }),
  tarantula: grown('webb-tarantula', 'Tarantula Nebula', '161,000', { focus: [.55, .45] }),
  milkyWay: grown('roman-milky-way', 'Heart of the Milky Way', '26,000', { focus: [.5, .5], deep: .7 }),
  cliffs: grown('webb-cliffs', 'Cosmic Cliffs', '7,600', { focus: [.5, .5], phone: [.35, .5] }),
  rho: grown('webb-rho-ophiuchi', 'Rho Ophiuchi', '390', { focus: [.55, .42] }),
  carina: grown('roman-carina', 'Carina Nebula', '7,500', { focus: [.48, .55] }),
  helix: grown('webb-helix', 'Helix Nebula', '650', { focus: [.5, .5] }),
  fornax: grown('roman-fornax-a', 'Fornax A', '62 million', { focus: [.5, .42] }),
};
const live = 'drawn live';
// What there is to see. Neighbours never look alike.
export const THINGS = [
  place.fornax,
  { ...wings, how: live, halves: 1, calm: .045, seed: 7, at: [.2, .03], zoom: 1, pal: ['#f0322c', '#8ad0ff', '#ff9a50'], roll: .75, ev: 1.1, fine: .55 },
  { ...fire, how: live, seed: 5, at: [.3, .03], zoom: 1, pal: ['#ff4a10', '#fff0b8', '#ff9a20', '#4a3e42'], p: [.37], stars: [1200, 2] },
  place.rho,
  { ...isle('Spiral galaxy', [0, .5, 2.5, .6], { seed: 3 }), how: live },
  { ...giant, how: live, fine: .85, seed: 3, at: [.33, .03], zoom: 1, pal: ['#a4633c', '#ecdcc6', '#cf9a6a', '#b8472a'], p: [.4, .6], stars: [1200, 2] },
  { ...broken, how: live, fine: .72, seed: 3, at: [.12, 0], zoom: 1, pal: ['#ff7a4a', '#5fd0ff', '#ff4a7a'], p: [.4, 9] },
  place.cliffs,
  { ...bent, how: live, seed: 4, at: [.22, .04], zoom: 1, pal: ['#ffcf90', '#6fa8ff', '#ff7a9a'], p: [.17], stars: [200, 2], ev: 1 },
  { ...aurora, how: live, seed: 3, at: [0, 0], zoom: 1, fine: .6, pal: ['#3dff86', '#c8ffd0', '#8a4cff', '#14284a'], p: [0], stars: [2000, 2] },
  { ...hole, how: 'worked out live from the physics' },
  place.pillars,
  { ...comet, how: live, seed: 3, at: [.34, .16], zoom: 1.1, pal: ['#ffe0b8', '#6fb4ff', '#b8ffd0'], p: [-.45], stars: [1200, 2] },
  { ...isle('Colliding galaxies', [1, .62, 2.3, .8], { seed: 5 }), how: live },
  { ...links, how: live, halves: 1, seed: 3, at: [0, 0], zoom: 1, pal: ['#4a6ad8', '#bcd4ff', '#ffc890', '#0c1a44'], p: [5.62, 2, 1.02], stars: [1800, 0], far: 1.6, band: [.5, 3] },
  place.carina,
  { ...ringed, how: live, seed: 3, at: [.24, .05], zoom: 1, pal: ['#c98f55', '#f3dcae', '#fff1d6'], p: [.36, .17], roll: -.38, stars: [1600, 3] },
  place.horsehead,
  { ...jets, how: live, calm: .04, seed: 3, at: [.16, .06], fine: .52, zoom: 1, pal: ['#b8462c', '#a8dcff', '#ff9c66'], p: [-.5], spikes: 6 },
  { ...sun, how: live, fine: .85, seed: 3, at: [.32, .02], zoom: 1.35, pal: ['#ff5a1a', '#fff2c0', '#ffb040'], p: [.3], stars: [500, 0] },
  place.orion,
  { ...isle('Ring galaxy', [2, .78, 2, .3], { seed: 4, roll: .5 }), how: live },
  { ...dawn, how: live, seed: 3, at: [0, 0], zoom: 1, fine: .7, pal: ['#a2c5ff', '#98ffb7', '#ffba73', '#0a1a30'], p: [0], stars: [1500, 0], ev: .95 },
  place.milkyWay,
  { ...magnet, how: live, halves: 1, calm: .05, seed: 3, at: [.2, .04], fine: .6, zoom: 1, pal: ['#5a68ff', '#a8e4ff', '#ff8a70'], p: [.5] },
  { ...wormhole, how: live, seed: 3, at: [.22, .04], zoom: 1, pal: ['#31508c', '#9cc4ff', '#ffc98a', '#060a16'], p: [.19], stars: [0, 0] },
  { ...eclipse, how: live, seed: 3, at: [.23, .07], zoom: 1.15, pal: ['#8fa8d8', '#ffffff', '#ff3d5e'], p: [0], stars: [1200, 0] },
  place.tarantula,
  { sim: 'flow', name: 'Rivers of galaxies', preset: 'rivers', how: live, hint: 'Move to pull the threads. Drag to look around. Click to send a wave.', ev: .9 },
  { ...dying, how: live, fine: .75, seed: 3, at: [.22, .05], zoom: 1, pal: ['#a83a2a', '#ffe8c0', '#ff9a50'], p: [.042, .7], ev: 1.7, far: .5, stars: [900, 2], spikes: 6 },
  place.helix,
  { ...ripples, how: live, seed: 3, at: [.2, 0], zoom: 1.1, pal: ['#1d3f9a', '#86c4ff', '#ffe6c8'], p: [0], stars: [900, 0] },
  { ...isle('Tilted galaxy', [0, 1.17, 2.9, .75], { seed: 7, roll: .42 }), how: live },
  { ...nursery, how: live, halves: 1, calm: .04, seed: 6, at: [.12, .02], zoom: 1.2, fine: .53, pal: ['#ff9d5c', '#4f9df0', '#a83a30', '#1c1830'], p: [0], stars: [1500, 3], spikes: 6 },
  { ...planets, how: live, halves: 1, seed: 3, at: [.22, .04], fine: .6, zoom: .92, pal: ['#c4683c', '#fff0d0', '#f2b070', '#7d8fb4'], p: [.9], roll: .35, ev: 1.3, stars: [1400, 3] },
  { ...young, how: live, seed: 3, at: [.14, .08], zoom: 1.05, pal: ['#5a7ac8', '#9cc4ff', '#c08a70'], p: [0], stars: [1500, 0], ev: .9 },
  { ...living, how: live, halves: 1, fine: .92, seed: 3, at: [.32, .03], zoom: 1, pal: ['#0c2f6e', '#3f5a24', '#5aa0ff', '#b08a55', '#ffc878', '#ffffff'], p: [.36, .06], stars: [1400, 2] },
  { ...red, how: live, halves: 1, fine: .92, seed: 3, at: [.32, .03], zoom: 1, pal: ['#a4532c', '#d99a64', '#4a2c24', '#f4f2f0', '#9cc0e8'], p: [.36], stars: [1400, 2] },
  { ...icy, how: live, halves: 1, fine: .9, seed: 3, at: [.3, .06], zoom: 1, pal: ['#8fb8d8', '#eef6fb', '#8a5238', '#bfe0ff'], p: [.36], stars: [1400, 2] },
  { ...boiling, how: live, halves: 1, fine: .9, seed: 3, at: [.3, .03], zoom: 1, pal: ['#d8a83a', '#f6e8b0', '#b8401c', '#2a1c18', '#7ab0ff'], p: [.36], stars: [1400, 2] },
  { ...rise, how: live, halves: 1, lift: [.13, 1.1], seed: 3, at: [0, 0], zoom: 1, fine: .78, pal: ['#0c2f6e', '#3f5a24', '#5aa0ff', '#b08a55', '#ffc878', '#a8a29c'], p: [.24, .20, .145, 1], q: [.06], stars: [1600, 0] },
  { ...twins, how: live, seed: 3, at: [.24, .04], zoom: 1, pal: ['#ff5a1c', '#ffe0a0', '#6fa8ff', '#9cc8ff'], p: [.20, .36, .62, .34], stars: [1400, 2] },
  { ...blast, how: live, halves: 1, fine: .52, seed: 3, at: [.24, .03], zoom: 1, pal: ['#e0401c', '#5aa8ff', '#ffb050', '#b83a78'], p: [.32, .4, .35], stars: [1400, 2] },
  { ...arches, how: live, lift: [.19, 1.05], seed: 3, at: [0, 0], zoom: 1, fine: .85, pal: ['#ff6a14', '#fff4d0', '#ffc050', '#9adcff'], p: [5], stars: [1200, 0] },
  { ...belt, how: live, halves: 1, seed: 3, at: [.24, .03], zoom: 1, fine: .72, pal: ['#6a5a4c', '#b09a80', '#8fb0e0', '#8a4a30'], p: [.24], stars: [1400, 2] },
  { ...parade, how: live, lift: [.23, 1.12], seed: 3, at: [0, 0], zoom: 1, pal: ['#a8683c', '#ecd9ba', '#ffd9a0', '#d8a860', '#8fe0e0', '#3a6ae0'], p: [.14, 0, 0], stars: [1600, 0] },
  { ...golden, how: live, seed: 3, at: [.24, .04], zoom: 1, pal: ['#a85a1c', '#3a78c0', '#ffd8a0', '#8a5a9a', '#c8b8e0'], p: [.42, -.12], stars: [1500, 2] },
  { ...crash, how: live, seed: 3, at: [.24, .02], zoom: 1, fine: .85, pal: ['#ff4a12', '#fff2d0', '#ffb040', '#54443c'], p: [.265, .50, 2.35], stars: [1400, 2] },
  { ...moons, how: live, lift: [.05, 1], seed: 3, at: [0, 0], zoom: 1, fine: .80, pal: ['#a4633c', '#ecdcc6', '#cf9a6a', '#b8472a', '#e0a83a', '#c8dcec'], p: [-.12, -.68, 0], stars: [1500, 0] },
  { ...pair, how: live, fine: .6, seed: 3, at: [.22, .04], zoom: 1, pal: ['#d8481c', '#ffd8a0', '#2a5ae0', '#c0e0ff'], p: [.92, .20, 11, .72], stars: [1200, 2] },
];
// How many kinds a thing comes in.
export const kindsOf = thing => KINDS[thing.name]?.[0].length || 1;
// One of its kinds: which colours, which shape. Anything can come with anything.
export function dress(thing, kind = 0, shape = kind) {
  const n = THINGS.findIndex(t => t.name === thing.name), [colours, shapes] = KINDS[thing.name] || [[{}], [{}]], c = colours[kind % colours.length], f = shapes[shape % shapes.length];
  return { ...thing, ...c, ...f, ...(c.air && { q: c.air }), kind: kind % colours.length, shape: shape % shapes.length, sky: n + 40 * (shape % shapes.length) }; // sky: which stars lie behind it
}
// A row of worlds for a page that scrolls (objects/row.js): one size, one place, one lean and the same stars, so only the ground changes.
// It starts with a living one; after that never the same one twice in a row, each in colours of its own.
export function worlds(many) {
  const names = ['Living planet', 'Desert world', 'Ice moon', 'Volcano moon'], shuffled = l => l.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]), used = {}, row = []; let bag = names.slice(1);
  for (let i = 0; i < many; i++) { let name = names[0]; if (i) { if (!bag.length) bag = names.filter(n => n !== row.at(-1).name); bag = shuffled(bag); name = bag.pop(); }
    const kind = used[name] === undefined ? Math.random() * 6 | 0 : (used[name] + 1 + (Math.random() * 5 | 0)) % 6; used[name] = kind; const k = dress(THINGS.find(t => t.name === name), kind); row.push({ ...k, roll: ROLL, reach: k.p[0], ...{ 'Ice moon': { p: [k.p[0], 1] }, 'Volcano moon': { p: [k.p[0], 0, 1] } }[k.name], sky: 0, stars: [1400, 2], far: 1, band: undefined, ev: k.name === 'Ice moon' ? .7 : .9 }); }
  return { ...row[0], sim: 'row', preset: 'row', row };
}
const ROLL = 1.15; // up the page, with the sun over its top
