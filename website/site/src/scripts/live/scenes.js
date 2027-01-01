// Scenes that are only filmed (tools/film.ts), beside those in live/tour.js. A real mouse moves in them: they say what it does (window.film), the film's
// tool does it, and what it does to Margin is Margin's own: a row under the pointer, a tab carried into a folder.
import { title } from './first.js';

export function scenes({ app, lib, tour, at }, answers) {
  const { wait, frame, back, row, one, all, hand, nudge, point, put, rest, type } = tour, film = window.film, mouse = (...a) => film.push(a), turn = () => { tour.round(); };
  const inside = k => [...document.querySelectorAll('*')].map(e => window.roots.get(e)?.querySelector(k)).find(e => e?.getBoundingClientRect().width); // (in one of Margin's own closed roots)
  const until = async f => { for (let i = 0; i < 400; i++) { const e = f(); if (e) return e; await wait(30); } throw Error('not there: ' + f); };

  // The mouse, and the hand drawn over it.
  async function glide(to, { x = .5, y = .5, ms = 620 } = {}) {
    const b = to.getBoundingClientRect?.() ?? { x: to[0], y: to[1], width: 0, height: 0 }, a = { ...point }, z = { x: b.x + b.width * x, y: b.y + b.height * y }, t0 = performance.now(); hand.classList.add('on');
    for (let k = 0; k < 1;) { await frame(); k = Math.min(1, (performance.now() - t0) / ms); const e = k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; point.x = a.x + (z.x - a.x) * e; point.y = a.y + (z.y - a.y) * e; put(); mouse('move', point.x, point.y); }
  }
  const click = async (e, how) => { await glide(e, how); await wait(110); nudge(); mouse('down'); await wait(70); mouse('up'); };
  const carry = async (e, to, how) => { await glide(e, how); await wait(140); nudge(); mouse('down'); await wait(160); await glide(to, { ms: 1050, ...how?.to }); await wait(420); mouse('up'); };
  const leave = async (x = innerWidth * .62, y = innerHeight * .8) => { await glide([x, y], { ms: 520 }); rest(); };

  // ---- What plays in a tab behind: two pieces, a hundred years old.
  const PIECES = ['Gymnopédie No. 1', 'Gymnopédie No. 2', 'Gymnopédie No. 3']; let piece = 0, playing = true;
  const says = on => app.send('media', { sources: on ? [{ tabId: at(lib.state, 'lemons').id, title: PIECES[piece], subtitle: 'Erik Satie', playing, muted: false, canPrev: true, canNext: true, updatedAt: Date.now(), pausedAt: playing ? null : Date.now() }] : [] });
  answers['ask:mediaControl'] = ({ command }) => { if (command === 'toggle') playing = !playing; else piece = (piece + (command === 'next' ? 1 : 2)) % 3; says(true); };

  // ---- Ask, with an answer that was written for the film. What it does to the window is Margin's own doing.
  let rev = 0, chat = 0; const ask = (add, more = {}) => app.send('ask', { chat: 'film-' + chat, rev: ++rev, add, ...more }), AI = { id: 'mac', name: 'On This Mac', line: 'Apple’s own. Private, works offline', state: 'ready', chosen: true, agreed: true };
  const words = async (n, text) => { for (const w of text.match(/\S+\s*/g)) { ask([{ n, words: w }]); await wait(52); } };

  const asked = async (say, does, answer, done) => { // one question, typed, and what comes of it
    turn(); back('weekend'); rev = 0; chat++; await wait(700); app.press('ask.toggle'); tour.stale(); const field = await until(() => inside('textarea')); app.send('ai', { rows: [AI] }); ask([], { all: { talks: [], turns: [], cards: [], busy: false } }); await wait(1000);
    for (let i = 1; i <= say.length; i++) { field.value = say.slice(0, i); field.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await wait(38 + (i * 37) % 40); }
    await wait(600); field.value = ''; field.dispatchEvent(new Event('input', { bubbles: true })); ask([{ turn: { n: 1, who: 'person', text: say } }, { turn: { n: 2, who: 'mac', name: 'On This Mac', text: '' } }, { doing: 'Asking On This Mac…' }]); await wait(1300); ask([{ doing: 'Doing it…' }]); await wait(700);
    await does(); await words(2, answer); ask([{ n: 2, card: { id: 'done-2', kind: 'done', title: done.length + ' changes', state: 'open', items: done.map((text, i) => ({ id: 'ab'[i], text, things: [] })), main: { words: 'Undo' } } }, { n: 2, end: 'done' }]); await wait(3200);
    app.press('ask.toggle'); await wait(900);
  };

  Object.assign(tour.plays, {
    async pins() {
      for (;;) {
        turn(); back('weekend'); await wait(900); await click(row('Summer trip'), { x: .3 }); await wait(1300);
        await carry(row(title('weekend')), row(title('packing')), { x: .3, to: { x: .3, y: .8 } }); await wait(1500);
        await click(row('Summer trip'), { x: .3 }); await wait(1100); await leave(); await wait(1500);
      }
    },
    async tidy() {
      for (;;) {
        turn(); back('weekend'); await wait(900); for (const n of ['tonight', 'crane', 'lemons', 'soup']) { lib.ask('closeTab', { tabId: at(lib.state, n).id }); tour.stale(); await wait(430); }
        await wait(700); await click(row('Library', '.margin-sidebar button')); await wait(1700); await click(await until(() => row(title('soup'), '.margin-sidebar *,.library *')), { x: .3 }); await wait(700); await leave(); await wait(2200); app.press('library.close'); tour.shut(); tour.stale(); await wait(700);
      }
    },
    async player() {
      piece = 0; playing = true;
      for (;;) {
        turn(); back('weekend'); says(true); await wait(1500); const player = await until(() => one('.margin-sidebar [aria-label="Play or pause"]')); await glide(player, { y: .5 }); await wait(1500);
        for (const [what, ms] of [['Play or pause', 1300], ['Play or pause', 900], ['Next track', 1700]]) { await click(one(`.margin-sidebar [aria-label="${what}"]`)); await wait(ms); }
        await leave(); await wait(1200); piece = 0; says(true); await wait(300);
      }
    },
    async store() {
      for (;;) {
        turn(); back('weekend'); await wait(700); app.press('themes.open'); tour.stale(); await wait(1700);
        await click(await until(() => inside('[data-key="cap:crowd"]')), { y: -1.8 }); await wait(1500); await click(await until(() => inside('[data-key="use:crowd"]'))); await wait(2600); await leave(); await wait(900);
      }
    },
    async ask() {
      for (;;) await asked('Put the Japan pages in a folder and make this space green', async () => {
        const { folderId } = lib.ask('createFolder', {}); lib.ask('renameFolder', { folderId, name: 'Japan' }); lib.ask('moveFolder', { folderId }); lib.ask('pinTab', { tabId: at(lib.state, 'weekend').id, folderId }); lib.ask('movePin', { pinId: 'weekend-ferry', folderId }); await wait(900);
        lib.ask('renameSpace', { spaceId: 'weekend', color: '#6fbf8b' }); await wait(700);
      }, 'Done. The two Japan pages are in a folder of their own, and the space is green.', ['Made the folder Japan with 2 things', 'Changed Weekend: color']);
    },
    // The two on the homepage, in a smaller window: a look made by asking, and the same by hand on the theme's own page.
    async say() {
      for (;;) await asked('Rounder, roomier, and all in green', async () => {
        lib.ask('renameSpace', { spaceId: 'weekend', color: '#6fbf8b' }); await wait(900); lib.ask('updateThemeSettings', { themeId: 'arcadia', patch: { marginCorners: 'more', marginRows: 'roomy' } }); await wait(700);
      }, 'Done. Weekend is green, with rounder corners and higher rows.', ['Changed Weekend: color', 'Higher rows, rounder corners']);
    },
    async hand() {
      const opt = k => inside(`[data-key="opt:${k}"]`), slide = async (y, ms = 700) => { const body = inside('.body'), a = body.scrollTop, t0 = performance.now(); for (let k = 0; k < 1;) { await frame(); k = Math.min(1, (performance.now() - t0) / ms); body.scrollTop = a + (y - a) * k * k * (3 - 2 * k); } };
      back('weekend'); await wait(700); app.press('themes.open'); tour.stale(); await wait(1200); (await until(() => inside('[data-key="cap:arcadia"]'))).click(); await until(() => opt('tint:most')); await wait(600); document.activeElement?.blur();
      const top = inside('.options').offsetTop - 64; await slide(top, 1); await wait(300);
      for (;;) {
        turn(); await wait(700); await click(opt('tint:most')); await wait(900); await click(opt('front:color')); await wait(900); await slide(top + 330); await wait(200);
        for (const k of ['font:rounded', 'rows:roomy', 'tiles:large', 'corners:more']) { await click(opt(k)); await wait(900); }
        await wait(700); await slide(top); await wait(300); await click(inside('[data-key="opt:reset"]')); await wait(900); await leave(); await wait(900);
      }
    },
  });
}
