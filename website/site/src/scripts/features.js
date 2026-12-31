// The features' page: its window shows where one is the way Margin does. The tab of what's being read is lit in the sidebar, and the window takes the color of its folder.
import './clips.js';
const all = (s, e = document) => [...e.querySelectorAll(s)], box = document.querySelector('.window'), list = document.querySelector('.tabs'), lit = document.querySelector('.lit'), now = document.querySelector('.now');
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

// The sky is above the window and below it. Where the window covers the screen it rests.
import('./sky.js').then(() => { const s = window.stage; if (s) new IntersectionObserver(([e]) => { s.idle = e.isIntersecting; }, { rootMargin: '-1% 0px -98% 0px' }).observe(box); });
