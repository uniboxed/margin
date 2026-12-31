// The features' page: its window shows where one is the way Margin does. The tab of what's being read is lit in the sidebar, and the window takes the color of its folder.
import './clips.js';
const all = (s, e = document) => [...e.querySelectorAll(s)], box = document.querySelector('.place'), list = document.querySelector('.tabs'), lit = document.querySelector('.lit'), now = document.querySelector('.now');
const parts = all('[data-does]').map(e => ({ e, tab: list.querySelector(`a[href="#${e.id}"]`), space: e.closest('.sheet').dataset.space })); let at = null;
const light = () => { if (at) { lit.style.translate = `0 ${at.tab.offsetTop}px`; lit.style.height = at.tab.offsetHeight + 'px'; } };
function be(part) {
  if (part === at) return; at?.tab.removeAttribute('aria-current'); at = part; at.tab.setAttribute('aria-current', 'true'); box.dataset.space = at.space; light(); now.firstElementChild.textContent = at.tab.textContent;
  const y = at.tab.offsetTop, h = list.clientHeight; if (list.scrollHeight > h) list.scrollTo({ top: y - h / 2, behavior: 'smooth' });
}
be(parts[0]); requestAnimationFrame(() => requestAnimationFrame(() => lit.classList.add('moves')));
// The last one that has come up to the middle of the screen is what's being read.
let due = 0; const read = () => { due = 0; const y = innerHeight * .46; be(parts.findLast(p => p.e.getBoundingClientRect().top < y) ?? parts[0]); };
addEventListener('scroll', () => { due ||= requestAnimationFrame(read); }, { passive: true }); addEventListener('resize', read); read();
addEventListener('resize', light); document.fonts.ready.then(light);

// On a phone the list is above it all, and a small tab leads back to it.
let out = false, inside = false; const show = () => { now.hidden = !(out && inside); };
new IntersectionObserver(([e]) => { out = !e.isIntersecting && e.boundingClientRect.top < 0; show(); }).observe(list); new IntersectionObserver(([e]) => { inside = e.isIntersecting; show(); }, { rootMargin: '0px 0px -40% 0px' }).observe(box);

// The sky is above the window and below it, and a little of it stays over and under the window all the way down: the same picture once more, just where it is on the screen, over what goes
// by under it. Where the window covers the rest of the screen the sky rests.
const strips = all('.edge canvas'), edge = document.querySelector('.edge');
import('./sky.js').then(() => {
  const s = window.stage; if (!s) return; const pens = strips.map(c => c.getContext('2d')); let stood = null;
  s.drawn = () => {
    const from = s.canvas, k = from.width / from.clientWidth; stood = edge.getBoundingClientRect().top;
    strips.forEach((c, i) => { const r = c.getBoundingClientRect(); if (!r.height || r.bottom < 0 || r.top > innerHeight) return; const w = Math.round(r.width * k), h = Math.round(r.height * k); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } pens[i].drawImage(from, r.left * k, r.top * k, r.width * k, r.height * k, 0, 0, w, h); });
  };
  // (It rests only while the window stays: on its way in and out the picture goes along.)
  const rest = () => { const r = box.getBoundingClientRect(); s.idle = r.top < -innerHeight * .5 && r.bottom > innerHeight * 1.5; if (s.still && stood !== edge.getBoundingClientRect().top) s.fresh(); };
  rest(); addEventListener('scroll', rest, { passive: true }); addEventListener('resize', () => { s.idle = false; setTimeout(rest, 300); }); s.drawn(); if (s.still) s.fresh();
});
