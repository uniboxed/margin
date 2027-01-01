// One sky behind a page of words: the one its canvas names (data-sky), beside the words, or on a narrow screen over them.
import { stage } from './sky/stage.js';
import { THINGS, LOAD, dress } from './sky/skies.js';
const canvas = document.querySelector('#sky'), s = window.stage = await stage(canvas);
if (s) {
  s.spot = () => innerWidth <= 900 ? { at: [0, .3], r: Math.min(.2, .4 * s.aspect) } : { at: [.3 * s.aspect, .02], r: Math.min(.32, .19 * s.aspect) };
  const look = dress(THINGS.find(t => t.name === canvas.dataset.sky), 0); await s.show(look.sim, LOAD[look.sim], look.preset, look); canvas.classList.add('on');
  // It goes with the mouse, but not while somebody uses the window in front of it (the features' page): then it keeps still.
  addEventListener('pointermove', e => { s.calm = !!e.target.closest?.('.window'); if (!s.calm) s.hover(e.clientX / innerWidth, e.clientY / innerHeight); }, { passive: true });
}
// Words that scroll away under the menu fade before they reach it.
const bar = document.querySelector('header'), over = () => bar.classList.toggle('over', scrollY > 24); over(); addEventListener('scroll', over, { passive: true });
window.ready = true;
