// What the live window shows by itself: a hand presses Margin's own buttons, types in its command bar, swipes its sidebar. Nothing here draws or moves
// anything of Margin's. The homepage says what to show (go); it goes round until the next is asked for, or somebody takes over.
import { frontOf } from './library.js';
import { SPACES, address, at, paired, title } from './first.js';
import { real } from '../../others/index.js';

export function tour({ app, first, hand, preview, pages, less, mine }) {
  const pair = first.settings.firstStart ? first : paired(first), PAIR = ['hero', 'space', 'themes']; let base = first; // base: what's open at the start. While the page around it says what Margin is and shows its themes, an app stands beside the first page
  const lib = app.lib, all = s => [...document.querySelectorAll(s)], one = s => all(s).find(e => e.getBoundingClientRect().width), here = () => lib.state.activeSpaceByWindow[1], slim = innerWidth < 900; let rounds = 0;
  let pressed = 0, last = ''; const press = (...a) => { pressed = performance.now(); app.press(...a); }, command = (...a) => { pressed = performance.now(); app.command(...a); };
  let run = { on: false }, clean = lib.state; const wait = ms => { const r = run; return new Promise(go => setTimeout(() => r.on && go(), ms)); }, frame = () => { const r = run; return new Promise(go => requestAnimationFrame(() => r.on && go())); };

  // ---- As it was at the start, in the space that's shown or another.
  const standing = (space, front) => { const t = front ? Object.values(base.tabs).find(t => t.url === address(front) && base.tabSpace[t.id] === space) : frontOf(base, space); return { ...base, activeSpaceByWindow: { 1: space }, tabs: Object.fromEntries(Object.values(base.tabs).map(x => [x.id, { ...x, active: x.id === t?.id, ...(x.id === t?.id && { lastActive: Date.now() }) }])) }; };
  // Put there at once: one theme doesn't blend into the other. (Nobody sees it. And a page of Chrome's goes down when themes blend in a frame while the panes change too.)
  let once = 0; const atOnce = to => {
    const mine = ++once, t0 = performance.now(), drawn = () => { if (mine !== once) return; const { themeDrawn, swapsPending } = app.about; if (performance.now() - t0 < 4000 && (themeDrawn !== app.theme || swapsPending)) setTimeout(drawn, 60); else delete document.startViewTransition; };
    document.startViewTransition = undefined; lib.back(to); clean = lib.state; setTimeout(drawn, 60);
  };
  const shut = () => { app.send('blur'); app.send('pressOutside'); app.shutCard?.(); };
  const back = (space = here(), front) => { if (lib.state !== clean || front) { shut(); atOnce(standing(space, front)); } clean = lib.state; };
  const to = space => { if (here() !== space) press('space.switch', space); clean = null; };
  const same = () => { clean = lib.state; }; // (what the tour did itself is as good as new)

  // The theme the first space wears. Only the homepage's first screen gives it another.
  const worn = () => lib.state.spaces.find(s => s.id === 'weekend').theme, dress = theme => { if (worn() !== theme) lib.ask('setSpaceTheme', { spaceId: 'weekend', theme }); };

  // ---- The hand.
  const point = { x: innerWidth * .6, y: innerHeight * .55 }, put = () => { const transform = `translate(${point.x}px,${point.y}px)`; hand.animate([{ transform }, { transform }], { duration: 1, fill: 'forwards' }); }; // (said twice: from the one before it could be taken for from nowhere)
  async function reach(e, act, { x = .5, y = .55, ms = 560 } = {}) { // act: what a press there does, by Margin's own name for it (it takes presses only from a real pointer)
    const b = e?.getBoundingClientRect(); if (!b) return; const a = { ...point }; point.x = b.x + b.width * x; point.y = b.y + b.height * y; hand.classList.add('on');
    hand.animate([{ transform: `translate(${a.x}px,${a.y}px)` }, { transform: `translate(${point.x}px,${point.y}px)` }], { duration: ms, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'forwards' }); await wait(ms + 70); if (act) { nudge(); await wait(90); press(...act); }
  }
  const hit = (e, type, more) => e.dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, composed: true, clientX: point.x, clientY: point.y, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true, ...more }));
  const nudge = () => hand.animate([{ scale: 1 }, { scale: .84 }, { scale: 1 }], { duration: 230 });
  const rest = () => hand.classList.remove('on'), row = (name, s = '.margin-sidebar a,.margin-sidebar .chip') => all(s).find(e => (e.getAttribute('aria-label') === name || e.textContent.trim().startsWith(name)) && e.getBoundingClientRect().width);
  const field = () => one('[m-input=palette]') ?? one('m-palette input,.palette input');
  async function type(text) { for (let i = 1; i <= text.length; i++) { const f = field(); if (!f) return; f.value = text.slice(0, i); f.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await wait(85 + (i * 37) % 55); } }
  const enter = () => field()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, composed: true, cancelable: true }));
  // Two fingers over the sidebar. live/app.js tells Margin when they touch and lift, as the app does.
  async function swipe(way, pushes = Array.from({ length: 13 }, (_, i) => 9 + i * 3)) {
    const s = document.querySelector('[m-swipe=spaces]')?.getBoundingClientRect(); if (!s) return; const x = s.x + s.width / 2, y = s.y + s.height * .6, over = document.elementFromPoint(x, y) ?? document.body;
    for (const push of pushes) { const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: way * push, deltaY: 0, clientX: x, clientY: y }); Object.defineProperty(e, 'timeStamp', { value: performance.now() }); if (push) over.dispatchEvent(e); await frame(); } // (0: the fingers rest)
    app.lift();
  }
  // The line between two panes, dragged.
  async function drag(line, by, ms) {
    const { x, y } = point, t0 = performance.now(); for (let k = 0; k < 1;) { await frame(); k = Math.min(1, (performance.now() - t0) / ms); const d = by * k * k * (3 - 2 * k); if (slim) point.y = y + d; else point.x = x + d; put(); hit(line, 'pointermove', { buttons: 1 }); }
  }

  const beside = () => lib.ask('newTab', { url: address('notes'), pinId: 'weekend-notes', split: true, axis: slim ? 'vertical' : 'horizontal', nextTo: at(lib.state, 'soup').id });

  const said = name => real(name)?.say ?? (name === 'board' ? 'opening' : name); // what's typed to find it

  const linkIn = () => [...pages.querySelectorAll('a.link')].find(a => a.getBoundingClientRect().width); // (a picture has one at each of its widths)

  const PLAYS = {
    async bar() { back('weekend'); await wait(500); for (;;) { rounds++; for (const name of ['soup', 'notes', real('grid') ? 'grid' : 'board', 'weekend']) { if (name === 'weekend') { to('weekend'); same(); await wait(1900); } command('palette'); await wait(700); await type(said(name)); await wait(900); enter(); same(); await wait(2300); } } },
    async spaces() { back('weekend'); await wait(700); for (;;) { rounds++; for (let i = 0; i < 3; i++) { await swipe(1); same(); await wait(2100); } for (let i = 0; i < 3; i++) { await swipe(-1); same(); await wait(1700); } } },
    async apps() { back('weekend'); await wait(500); for (;;) { rounds++; for (const [n, act, x] of [['notes', ['pin.open', 'weekend-notes'], .3], ['music', ['pin.open', 'weekend-music'], .3], ['calendar', ['favorite.open', 'fav-calendar'], .5]]) { await reach(row(title(n)), act, { x }); same(); rest(); await wait(2000); } await reach(row(title('weekend')), ['tab.activate', at(first, 'weekend').id], { x: .3 }); same(); rest(); await wait(1500); } },
    async split() {
      back('weekend', 'soup'); await wait(500);
      for (;;) { rounds++; await wait(900); beside(); same(); await wait(1500);
        const line = one('m-divider'); if (line) { const wide = slim ? innerHeight * .08 : innerWidth * .1; await reach(line); hit(line, 'pointerdown', { buttons: 1 }); await drag(line, wide, 800); await wait(250); await drag(line, -2 * wide, 1100); await wait(200); await drag(line, wide, 700); hit(line, 'pointerup'); rest(); same(); }
        await wait(1200); if (!slim) { lib.ask('addToSplit', { tabId: at(lib.state, 'lemons').id, splitId: lib.state.splits.find(g => g.spaceId === 'weekend').id }); same(); await wait(2600); } back('weekend', 'soup'); await wait(600); }
    },
    async peek() { back('weekend', 'lemons'); await wait(700); for (;;) { rounds++; const link = linkIn(); await reach(link); nudge(); const b = link.getBoundingClientRect(), i = app.area.insets; preview(link.href, [b.x - i.left, b.y - i.top, b.width, b.height]); rest(); await wait(3000); press('preview.close'); await wait(1700); } },
    async tidy() { for (;;) { rounds++; back('weekend'); await wait(900); for (const n of ['tonight', 'crane', 'lemons', 'soup']) { lib.ask('closeTab', { tabId: at(lib.state, n).id }); same(); await wait(480); } await wait(500); await reach(row('Library', '.margin-sidebar button'), ['library.open']); rest(); await wait(3200); press('library.close'); shut(); clean = null; await wait(700); } },
    async room() { back('weekend'); press('sidebar.toggle'); same(); await wait(1500); for (;;) { rounds++; command('toggle-toolbar'); same(); await wait(1700); command('toggle-toolbar'); same(); await wait(1500); press('sidebar.toggle'); same(); await wait(1700); press('sidebar.toggle'); same(); await wait(1500); } },
    // Only for a film: the first start (live/start.js), from the welcome to the first page.
    async begin() {
      const key = k => document.querySelector('[data-start]')?.shadowRoot.querySelector(`.stage [data-key=${k}]`); const click = async (k, at) => { while (!key(k)) await wait(100); await reach(key(k), null, at); nudge(); await wait(90); key(k)?.click(); };
      for (;;) {
        while (!key('begin')) await wait(100); rounds++; await wait(2300); await click('begin'); rest(); setTimeout(() => app.past(), 640); await wait(2100);
        await click('look-material', { y: .4 }); await wait(1900); await click('continue'); rest(); await wait(1300);
        for (let i = 0; i < 3; i++) { await click('fix'); rest(); await wait(1500); }
        await wait(1200); await click('close'); rest(); await wait(2100); rounds++; await wait(1e6);
      }
    },
    // Only for a film: from space to space, each in a theme of its own.
    async themes() { back('weekend'); for (;;) { rounds++; for (const _ of SPACES) { await wait(3600); next(); } } },
    // Only for a film: a swipe that changes its mind, then one that doesn't.
    async follow() { back('weekend'); await wait(500); for (;;) { rounds++; await wait(700); await swipe(1, [...Array(16).fill(9), ...Array(10).fill(0), ...Array(18).fill(-8), ...Array(12).fill(0)]); await wait(1300); for (const way of [1, 1, 1, -1, -1, -1]) { await swipe(way); same(); await wait(1500); } } },
  };
  // For someone who asked for less motion: the same things, already done.
  const STILL = {
    bar() { back('weekend'); command('palette'); const f = field(); if (f) { f.value = said('soup'); f.dispatchEvent(new Event('input', { bubbles: true, composed: true })); } }, spaces: () => to('trip'), apps() { back('weekend'); press('pin.open', 'weekend-notes'); }, split() { back('weekend', 'soup'); beside(); },
    peek() { back('weekend', 'lemons'); requestAnimationFrame(() => preview(linkIn().href)); }, tidy() { back('weekend'); for (const n of ['tonight', 'crane', 'lemons', 'soup']) lib.ask('closeTab', { tabId: at(lib.state, n).id }); }, room() { back('weekend'); press('sidebar.toggle'); },
  };
  const next = () => { const i = SPACES.findIndex(s => s.id === here()); to(SPACES[(i + 1) % SPACES.length].id); same(); };
  const stop = () => { run.on = false; rest(); };
  // Someone who scrolls fast asks for the next thing while a press is still on its way: that one lands first. (From space to space Margin turns by itself.)
  function go(what) {
    stop(); const r = run = { on: true }, left = pressed + 650 - performance.now(), kind = what.split(':')[0], flows = kind === 'space' && last === kind; last = kind;
    if (left > 0 && !flows) setTimeout(() => { if (r.on) start(what); }, left); else start(what);
  }
  function start(what) {
    if (mine.theirs) { mine.theirs = false; document.activeElement?.blur(); shut(); if (lib.state !== clean) back(); }
    const [kind, space] = what.split(':'); if (lib.state.settings.sidebarPinnedOpen !== first.settings.sidebarPinnedOpen || lib.state.settings.pageToolbar !== first.settings.pageToolbar) { clean = null; back(); }
    const wants = PAIR.includes(kind) ? pair : first; if (wants !== base && !(kind === 'space' && space !== 'weekend' && here() === 'weekend')) { base = wants; clean = null; } // (never in sight: the first space is put right while another is shown, or as what's asked for opens)
    if (kind === 'hero') { back(); to('weekend'); same(); } // (it stands still: whoever is there is asked to try it)
    else if (kind === 'space') { back(); if (space !== 'weekend') to(space); else if (here() === 'weekend') dress(SPACES[0].theme); else { dress(SPACES[0].theme); to(space); } same(); } else if (kind === 'mail') { const r = run, far = here() !== 'weekend'; back(); if (far) to('weekend'); setTimeout(() => { if (r.on) { press('favorite.open', 'fav-mail'); same(); } }, far ? 700 : 30); }
    else if (kind === 'make') { back('weekend', 'lemons'); same(); } else (less ? STILL : PLAYS)[kind]?.();
  }
  return {
    go, stop, next, back, here, swipe, reach, nudge, drag, type, enter, row, one, all, rest, hit, point, same, get running() { return run.on; }, /** How often what plays has begun again. */ get rounds() { return rounds; },
    /** In a space at once, nothing moving: for taking the film's place. */
    stand(space, theme = SPACES[0].theme) { base = pair; const s = standing(space); shut(); atOnce({ ...s, spaces: s.spaces.map(x => x.id === 'weekend' ? { ...x, theme } : x) }); mine.theirs = false; },
    /** Whether it stands there already, as nobody has touched it. */
    stands: (space, theme) => base === pair && lib.state === clean && here() === space && (!theme || worn() === theme), /** The theme of the first space, or null when something else is in sight or was changed. */
    get look() { return lib.state === clean && here() === 'weekend' && !mine.theirs ? worn() : null; },
    /** What the visitor changes at "Make your own": the first space's color, and its theme's own options. */
    make(patch) { lib.ask('updateThemeSettings', { themeId: 'arcadia', patch }); same(); }, paint(color) { lib.ask('renameSpace', { spaceId: 'weekend', color }); same(); },
  };
}
