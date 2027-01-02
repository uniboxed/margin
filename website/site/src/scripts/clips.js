// The films play while they're in sight, one at a time, and stop when somebody stops them. Side by side (data-turns) they take turns. None begins while the page scrolls.
const still = matchMedia('(prefers-reduced-motion:reduce)').matches, clips = [...document.querySelectorAll('.clip')].map(box => ({ box, film: box.querySelector('video'), button: box.querySelector('button'), seen: 0, played: 0, stopped: still }));
let scrolls = 0; const choose = () => { let best = document.hidden ? null : clips.filter(c => c.seen > .45 && !c.stopped).sort((a, b) => b.seen - a.seen || a.played - b.played)[0]; if (scrolls && best?.film.paused) best = null; for (const c of clips) if (c === best) c.film.play().catch(() => {}); else c.film.pause(); };
for (const c of clips) {
  const say = () => { const on = !c.film.paused; c.box.classList.toggle('on', on); c.button.setAttribute('aria-label', on ? 'Pause' : 'Play'); }; c.film.addEventListener('play', say); c.film.addEventListener('pause', say);
  c.film.addEventListener('playing', () => c.box.classList.add('has'), { once: true }); // (its first frame is the picture under it)
  if (c.box.closest('[data-turns]')) { c.film.loop = false; c.film.addEventListener('ended', () => { c.played++; choose(); }); }
  c.box.addEventListener('click', () => { if (c.film.paused) { for (const o of clips) if (o !== c) o.film.pause(); c.stopped = false; c.film.play().catch(() => {}); } else { c.stopped = true; c.film.pause(); } });
}
const look = new IntersectionObserver(list => { for (const e of list) clips.find(c => c.box === e.target).seen = e.intersectionRatio; choose(); }, { threshold: [0, .25, .46, .6, .8, 1] }); for (const c of clips) look.observe(c.box);
document.addEventListener('visibilitychange', choose); addEventListener('scroll', () => { clearTimeout(scrolls); scrolls = setTimeout(() => { scrolls = 0; choose(); }, 160); }, { passive: true });
