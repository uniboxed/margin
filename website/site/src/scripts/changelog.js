// The changelog: a world beside the notes that turns as they're read, and films in them (scripts/clips.js).
import { stage } from './sky/stage.js';
import { LOAD, worlds } from './sky/skies.js';
import { colourIn } from './sky/colour.js';
import './clips.js';
const all = (s, e = document) => [...e.querySelectorAll(s)], wait = ms => new Promise(r => setTimeout(r, ms)), canvas = document.querySelector('#sky'), log = document.querySelector('.log'), small = matchMedia('(max-width:900px)');

// One world turns with the page, and others take its place on the way down (sky/objects/row.js).
const s = window.stage = await stage(canvas), releases = all('.release'), EVERY = 1.9; let many = 1, tint = null; // EVERY: screens of scrolling from one world to the next
if (s) s.spot = () => small.matches ? { at: [0, .1], r: Math.min(.3, .4 * s.aspect) } : { at: [-.02, .09], r: Math.min(.34, .42 * s.aspect) };
const length = () => document.documentElement.scrollHeight - innerHeight, along = () => { const l = length(); return l > 0 ? scrollY / l * (many - 1) : 0; };
if (s) {
  many = Math.max(2, Math.round(length() / innerHeight / EVERY) + 1); const row = worlds(many);
  s.show('row', LOAD.row, 'row', row).then(async () => {
    canvas.classList.add('on'); const roll = () => { if (!s.still) s.sim?.go(along()); }; roll(); addEventListener('scroll', roll, { passive: true }); addEventListener('resize', roll);
    // The page's own colour follows the world, once it has stopped changing.
    for (;;) { await wait(600); if (s.sim?.calm && !s.idle && s.sim.world !== tint) { const k = s.sim.world, px = await s.pixels(); if (s.sim.world === k) { tint = k; log.style.setProperty('--margin-space', colourIn(px)); } } }
  });
}
// On a small screen the notes cover the sky; it rests then.
if (s) { const look = () => { s.idle = small.matches && !releases.some(r => { const b = r.getBoundingClientRect(); return b.y > -innerHeight * .58 && b.y < innerHeight * .64; }); }; addEventListener('scroll', look, { passive: true }); addEventListener('resize', look); }
const at = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height]; };
canvas.addEventListener('pointermove', e => s?.hover(...at(e))); canvas.addEventListener('pointerleave', () => s?.leave()); canvas.addEventListener('click', e => s?.tap(...at(e)));

window.ready = true;
