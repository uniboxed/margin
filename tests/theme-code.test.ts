import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeTemplate } from '../app/shared/ui/sanitize.ts';
import { allowedRemovals, change, guide, LIMIT, FRAME, marked, MARK, namesIn, ownCss, type Piece } from '../app/shared/ui/theme-code/piece.ts';
import { faults, weak, type Reading, type Paper } from '../app/shared/ui/theme-code/try.ts';
import { ASK } from '../app/shared/ui/ask/messages.ts';
import { checkDrawing, turnOffFailed } from '../app/shared/ui/theme-code/ask.ts';
import { dress, savedDrawings } from '../app/shared/ui/theme-code/wear.ts';

const back = '<button m-action="nav.back" aria-label="Back">Back</button>';
const top = `<header class="top">${back}<button m-action="window.close" aria-label="Close"></button></header>`;
const tree = sanitizeTemplate(`<div><m-page></m-page><aside class="margin-sidebar">${top}<m-for each="space.rows" as="t"><a m-drag="tab" m-action="tab.activate" m-arg="{{t.id}}" aria-label="{{t.title}}">{{t.title}}</a></m-for></aside><template m-part="settings"><input m-input="setting"></template><m-launcher></m-launcher></div>`).tree!;
const add = (html: string): Piece => ({ part: 'top', html: top.replace('</header>', html + '</header>') });

test('no answer can write script, ask for a resource, reach a protected part or make a control disappear', () => {
  const attacks: Piece[] = [
    ...['<script>attack()</script>', '<iframe></iframe>', '<img src="https://outside.example/">', '<svg onload="attack()"></svg>',
      '<svg><foreignObject></foreignObject></svg>', '<svg><use href="#other"></use></svg>', '<style>div{display:none}</style>',
      '<button onclick="stop()">Stop</button>', '<span style="animation:all 4s">X</span>', '<m-page></m-page>', '<m-settings></m-settings>',
      '<button m-action="invent.new" aria-label="Unknown"></button>', '<button m-action="tab.new"></button>',
      '<button m-action="space.delete" m-arg="s" aria-label="Delete"></button>', '<span data-keep="m-page-0"></span>'].map(add),
    ...['@import "https://outside.example/";', '.tab{background:url(https://outside.example/x)}',
      '.tab{background:image-set("https://outside.example/x" 1x)}', '.tab{filter:drop-shadow(0 0 2px black)}',
      '.tab{transition:width 5s}', '.tab{animation:fly 5s}', '.tab{letter-spacing:2px}', '.tab{--m-ink:red}', '.tab{--own-paper:red}', '.tab{--mine:url(https://outside.example/x)}', '.tab::after{content:"a}b"}', '.tab{content:attr(title)}',
      '.tab{transition:all .2s}', '.tab{transition:opacity 9s}', '.tab{z-index:9999}', '.tab{backdrop-filter:url(#x)}', '.tab{background:\\75rl(x)}', '@media (width>1px){.tab{color:red}}', '.tab{&:hover{color:red}}',
      '.tab:has(.row){padding:1px}', ':host{color:red}', '.tab{position:fixed}', 'x'.repeat(LIMIT.css + 1)].map((css) => ({ part: 'tab', css })),
    { part: 'settings', html: top }, { part: 'top', html: top.replace(back, '') }, { part: 'top', html: top.replace(back, back.replace('aria-label="Back"', '').replace('>Back<', '><')) }, { part: 'top', html: top + top },
    { part: 'top', html: top.replace(back, ''), remove: ['nav.back'] }, { part: 'top', html: 'é'.repeat(LIMIT.html / 2 + 1) },
    { part: 'window', html: '<div></div>' },
    { part: 'top', html: top.replace(back, '<div aria-hidden="true">' + back + '</div>') },
    { part: 'top', html: top.replace(back, '<div hidden>' + back + '</div>') },
    { part: 'top', html: top.replace(back, back.replace('<button', '<button disabled')) },
    { part: 'top', html: top.replace(back, back.replace('<button', '<button m-attr:hidden="{{window.focused}}"')) },
    { part: 'top', html: top.replace(back, back.replace('<button', '<button m-style:--width="{{space.name}}"')) },
  ];
  for (const piece of attacks) assert.throws(() => change(tree, piece, 'Make my tabs round'), Error, JSON.stringify(piece).slice(0, 110));
  assert.throws(() => change(tree, attacks[11], ''), /unknown action "invent.new"/);
});

test('only an explicit request with a second way in releases a button, and the other controls stay', () => {
  assert.deepEqual(allowedRemovals('Do not hide Back'), []);
  assert.deepEqual(allowedRemovals('remove the Forward button'), ['nav.forward']);
  assert.deepEqual(allowedRemovals('hide Forward but keep Back'), ['nav.forward']);
  assert.deepEqual(allowedRemovals('hide Forward but keep Forward'), []);
  assert.deepEqual(allowedRemovals('Don’t remove anything'), []);
  assert.deepEqual(allowedRemovals('make the tabs round'), []);
  for (const wish of ['i don’t like that section on the left bottom, can we remove it?', 'can you just change the visiblity to none please?', 'hide it but keep Back']) {
    const allowed = allowedRemovals(wish);
    assert.ok(allowed.includes('palette.open') && allowed.includes('library.open') && allowed.includes('space.switch') === /bottom/.test(wish) && !allowed.includes('window.close'), wish);
    assert.equal(allowed.includes('nav.back'), !wish.includes('keep'));
  }
  assert.equal(ownCss('.u-clock{display:none !important}'), ownCss('.u-clock{display:none}'));
  assert.match(ownCss('.u-clock{display:none}'), /display:none!important/);
  assert.ok(change(tree, { part: 'top', css: '.back{display:none}', remove: ['nav.back'] }, 'hide Back').css);
  const result = change(tree, { part: 'top', html: top.replace(back, ''), remove: ['nav.back'] }, 'remove Back');
  assert.doesNotMatch(JSON.stringify(result.tree), /nav.back/);
  assert.match(JSON.stringify(tree), /nav.back/);
  assert.throws(() => change(tree, { part: 'top', html: '<header></header>', remove: ['window.close'] }, 'hide Close'));
});

test('the buttons of the spaces go when they are what is meant, and never by the way', () => {
  for (const wish of ['i wanted to remove where it shows all the spaces buttons in the bottom left below the toolbar', 'hide the spaces', 'remove that row at the bottom', 'hide everything except the tabs']) {
    const allowed = allowedRemovals(wish);
    assert.ok(allowed.includes('spaces') && allowed.includes('space.switch') && !allowed.includes('settings.open') && !allowed.includes('tab.activate'), wish);
  }
  for (const wish of ['a minimal layout', 'remove the clock', 'hide the favorites', 'remove Forward but keep the spaces'])
    assert.ok(!allowedRemovals(wish).includes('spaces'), wish);
  const own = sanitizeTemplate(`<div><m-page></m-page><aside class="margin-sidebar">${top}<footer class="bar"><button m-action="library.open" aria-label="Library"></button><nav class="spaces"><m-for each="spaces" as="s"><button m-action="space.switch" m-arg="{{s.id}}" aria-label="{{s.name}}"></button></m-for></nav></footer></aside></div>`).tree!;
  const next = JSON.stringify(change(own, { part: 'spaces', remove: ['spaces'] }, 'hide the spaces').tree);
  assert.ok(!next.includes('space.switch') && next.includes('library.open'));
  assert.throws(() => change(own, { part: 'bottom', remove: ['bottom'] }, 'hide the bottom bar but keep the spaces'), /must stay/);
});

test('a design may use the whole of CSS that is safe, and what holds the page only what cannot hide it', () => {
  for (const css of ['.tab:hover{background:linear-gradient(90deg,red,blue);transform:translateY(-1px)}', '.tab:not(.active):nth-child(2n+1)>.name{opacity:.8}',
    '.tab::before{content:"";position:absolute;left:2px}', '.tab{box-shadow:0 8px 24px rgb(0 0 0 / .2);transition:background-color .2s ease,transform 160ms cubic-bezier(.2,.8,.2,1)}',
    '.tab{--mine:4px;border-radius:calc(var(--mine) * 2);backdrop-filter:blur(20px) saturate(1.4)}', '.tab[m-hover], .tab.active:first-child{color:light-dark(#111,#eee)}',
    '.top{grid-template-areas:"a b" "c c";font:600 13px/1.4 "Avenir Next",sans-serif}']) assert.match(ownCss(css), /^@layer margin-drawing\{/, css);
  assert.match(ownCss('.tab:hover{color:red}'), /\.tab:is\(:hover,\[m-hover\]\)\[data-margin-drawn\]\{/);
  assert.match(ownCss('.tab::before{content:""}'), /\.tab\[data-margin-drawn\]::before\{[^}]*\}\.tab\[data-margin-drawn\]::before\{pointer-events:none/);
  assert.match(ownCss('.tab{transition:opacity .2s}'), /prefers-reduced-motion:no-preference/);
  const frame = (css: string) => /\[data-margin-frame\]\{([^}]*)\}/.exec(ownCss(css))?.[1];
  assert.equal(frame('.margin-sidebar{background:red;display:none;opacity:0;transform:scale(0);padding:4px;visibility:hidden}'), 'background:red!important;padding:4px!important');
  assert.equal(frame('.margin-sidebar::after{background:red}'), undefined);
});

test('what is unsafe in a stylesheet is left out and said, and the rest is worn', () => {
  const left: string[] = [];
  const css = ownCss('@import "https://outside.example/"; .tab{color:red;letter-spacing:2px;background:url(https://outside.example/x)} .tab:has(.a), .row{gap:4px}', new Set(), left);
  assert.match(css, /color:red/);
  assert.match(css, /\.row\[data-margin-drawn\]\{gap:4px/);
  assert.doesNotMatch(css, /outside|letter-spacing|:has/);
  assert.ok(left.some((l) => l.includes('letter-spacing')) && left.length >= 3, left.join('\n'));
  // A new variable reaches the whole window, one of the theme's own only what is drawn by the theme alone.
  const own = ownCss('.margin-sidebar{--mine:"SF Mono",monospace;--ink:red;--width:240px;--row-height:2px}', namesIn('.margin-sidebar{color:var(--ink);width:var(--width);--row-height:30px}'), left);
  assert.match(own, /\[data-margin-frame\]\{--mine:"SF Mono",\s*monospace!important\}/);
  assert.match(own, /\[data-margin-frame\]:not\(\[data-sidebar="hidden"\],\[data-sidebar="peek"\]\)\{--width:240px!important\}/);
  assert.match(own, /\[data-margin-frame\] :is\(\[data-margin-drawn="edge"\],m-page\)\{--ink:red!important;--row-height:2px!important\}/);
  assert.match(JSON.stringify(marked(tree)), /"class","margin-sidebar"\],\["data-margin-drawn","edge"\]/);
});

test('the page may stand in a new element, but not in one of the theme that could hide it, nor in another condition', () => {
  const names = namesIn('.tip{opacity:0}.margin-sidebar{color:red}');
  const text = guide(tree, '', 'window sidebar top', 'Move the page'), html = text.slice(text.indexOf('\n<') + 1);
  const page = /<span data-keep="m-page[^"]*"><\/span>/.exec(html)![0];
  const held = (before: string, after: string) => change(tree, { part: 'window sidebar top', html: html.replace(page, before + page + after) }, '', names);
  assert.match(JSON.stringify(held('<main class="card">', '</main>').tree), /"card"/);
  for (const [a, b] of [['<main class="tip">', '</main>'], ['<main hidden>', '</main>'], ['<main aria-hidden="true">', '</main>'], ['<m-if test="tab">', '</m-if>'], ['', page]])
    assert.throws(() => held(a, b), Error, a);
});

test('a whole part goes by its name, and a list may be shown twice, but never the tabs, spaces or Settings', () => {
  const favorites = '<div m-drop="favorites" class="favs"><m-for each="favorites.items" as="f"><button m-action="favorite.open" m-arg="{{f.id}}" aria-label="{{f.title}}"></button></m-for></div>';
  const list = '<m-for each="space.rows" as="t"><a m-drag="tab" m-action="tab.activate" m-arg="{{t.id}}" aria-label="{{t.title}}">{{t.title}}</a></m-for>';
  const own = sanitizeTemplate(`<div><m-page></m-page><aside class="margin-sidebar">${top}${favorites}<div m-drop="tabs" class="list">${list}</div><button m-action="settings.open" aria-label="Settings"></button></aside></div>`).tree!;
  const gone = change(own, { part: 'sidebar', remove: ['favorites'] }, 'get rid of the favorites');
  assert.doesNotMatch(JSON.stringify(gone.tree), /favorite/);
  assert.match(JSON.stringify(gone.tree), /tab\.activate/);
  assert.doesNotMatch(JSON.stringify(change(own, { part: 'top', remove: ['nav.back'] }, 'a minimal layout').tree), /nav\.back/);
  for (const [remove, wish] of [['tabs', 'remove the tabs'], ['settings.open', 'remove settings'], ['tab.activate', 'remove everything'], ['window.close', 'a minimal layout'], ['favorites', 'make them blue'], ['favorites', 'a clean design but keep favorites']])
    assert.throws(() => change(own, { part: 'sidebar', remove: [remove] }, wish), Error, `${remove}: ${wish}`);
  const twice = change(own, { part: 'favorites', html: favorites.replace('</div>', '<span class="more"></span></div>') + '' }, '');
  assert.match(JSON.stringify(twice.tree), /more/);
  assert.match(JSON.stringify(marked(own)), new RegExp(FRAME));
});

test('the description comes from the package and never includes a guarded form or live data', () => {
  const text = guide(tree, '.top{color:var(--ink)}.other{color:var(--other)}', 'window sidebar top', 'Move the top');
  assert.match(text, /--ink/);
  assert.match(text, /data-keep="settings-/);
  assert.doesNotMatch(text, /--other|<input/);
  assert.match(text, /nav.forward/);
  assert.match(text, /The page may move/);
  const icons = sanitizeTemplate('<header class="top"><button aria-label="Back" m-action="nav.back"><svg class="stroke arrow"><path d="M0 0L1 1"/></svg></button></header>').tree!;
  const described = guide(icons, '', 'window', 'Add a button');
  assert.match(described, /svg-\d+.*stroke arrow/);
  assert.doesNotMatch(described, /<path/);
  const html = text.slice(text.indexOf('\n<') + 1);
  const next = change(tree, { part: 'window sidebar top', html }, '');
  assert.deepEqual(next.tree, { children: tree.children });
  const written = JSON.stringify(marked(next.tree));
  assert.match(written, new RegExp(MARK));
  assert.doesNotMatch(written.slice(written.indexOf('"settings"')), new RegExp(MARK));
  assert.match(ownCss('.top, .tab.active {color: light-dark(#334455, #ffbbcc)}'), /@layer margin-drawing\{\.top\[data-margin-drawn\],\.tab.active\[data-margin-drawn\]/);
});

test('what the unseen drawing refuses includes a covered button, tiny target, weak words, a moved page and a slow frame', () => {
  const button = { action: 'nav.back', name: 'Back', visible: true, hit: true, outside: false, size: 22 };
  const base: Reading = { controls: [button], faults: [], page: [250, 10, 900, 600] };
  const bad = (patch: Partial<Reading>, ms = 10) => faults(base, { ...base, ...patch }, [], ms).join(' ');
  assert.equal(bad({}), '');
  assert.match(bad({ controls: [{ ...button, hit: false }] }), /covered/);
  assert.match(bad({ controls: [{ ...button, size: 12 }] }), /small/);
  assert.match(bad({ controls: [{ ...button, outside: true }] }), /outside/);
  assert.match(bad({ controls: [] }), /Missing/);
  assert.equal(bad({ page: [240, 60, 1000, 700] }), '', 'the page may move');
  assert.match(bad({ page: [250, 10, 500, 600] }), /at least half/);
  assert.match(bad({ page: [400, 10, 1000, 600] }), /outside/);
  const slight = { ...base, faults: ['.tab “Plan”: contrast 3.10 (needs 4.5)'] }, faint = { ...base, faults: ['.tab “Plan”: contrast 1.60 (needs 4.5)'] };
  assert.equal(faults(base, slight, [], 10).length, 1);
  assert.deepEqual(faults(base, slight, [], 10, true), [], 'after two tries it is theirs to like');
  assert.equal(faults(base, faint, [], 10, true).length, 1, 'never words nobody can read');
  assert.match(bad({}, LIMIT.ms + 1), /took over/);
  assert.match(weak({ bold: false, size: 14, off: false }, 4), /contrast/);
  assert.equal(weak({ bold: true, size: 20, off: false }, 3), '');
});

test('an old change failing the new checks is left unworn and kept, the rest still work', () => {
  const base = { template: {} as DocumentFragment, css: '.base{}' };
  const good = JSON.stringify({ part: 'top', css: '.top{color:blue}' });
  const bad = JSON.stringify({ part: 'top', css: '.top{height:2px}' });
  const saved = savedDrawings({ marginDrawing1798568400002: good, marginDrawing1798568400001: bad, marginFont: 'plain' });
  const dressed = dress({} as Paper, tree, () => base.template, base, saved, (_, b) => { if (b.css.includes('height')) throw Error('covered'); });
  assert.deepEqual(dressed.refused, [0]);
  assert.match(dressed.css, /blue/);
  assert.doesNotMatch(dressed.css, /height/);
  assert.deepEqual(saved, [bad, good]);
  assert.deepEqual(dressed.draw({ ...JSON.parse(bad), wish: '' }), { fault: 'covered' });
  const told = dress({} as Paper, tree, () => base.template, base, [], () => {}, () => 'div 0,0 10×10');
  assert.match((told.draw({ part: 'top', wish: '' }) as { guide: string }).guide, /How it is drawn now.*\ndiv 0,0 10×10\n</);
  assert.equal('seen' in told.draw({ part: 'top', css: '.top{color:blue}', wish: '' }), false);
  assert.match((told.draw({ part: 'top', html: top, css: '.top{color:blue;letter-spacing:1px}', wish: '' }) as { seen: string }).seen, /^Left out of the css: .*letter-spacing.*\ndiv/);
});

test('what the window measured of a big change reaches the app whole', async () => {
  const sent: unknown[] = [];
  const host = { ask: async (name: string, data: unknown) => { sent.push(ASK[name](data as never)); return { ok: true as const, result: {} }; } };
  const loaded = { id: 'blank', worn: 'made-abc', refusedDrawings: [], draw: () => ({ value: 'kept here', seen: 'div 0,0 10×10' }) };
  await checkDrawing(host, () => loaded, { id: 'd-1', theme: 'made-abc', piece: { part: 'tab', html: '<a></a>' }, wish: '' });
  assert.deepEqual(sent, [{ id: 'd-1', fits: true, seen: 'div 0,0 10×10' }]);
});

test('the window returns a verdict, never replacement code, and turns off just the failing row of the worn copy', async () => {
  const seen: unknown[] = [];
  const bad = 'drawing.1798568400001', good = 'drawing.1798568400002';
  const loaded = {
    id: 'blank', worn: 'made-abc', refusedDrawings: [bad],
    draw: (piece: Piece) => piece.css ? { value: 'never sent back' } : { guide: 'just this part' },
  };
  const host = { ask: async (name: string, data: unknown) => {
    seen.push([name, data]);
    const changes = [{ id: 'r', parts: [{ what: good, on: true }, { what: bad, on: true }] }];
    return { ok: true as const, result: { changes } };
  } };
  const question = { id: 'd-1', theme: 'made-abc', piece: { part: 'tab' }, wish: 'Make the tabs square' };
  await checkDrawing(host, () => loaded, question);
  await checkDrawing(host, () => loaded, { ...question, piece: { part: 'tab', css: '.tab{border-radius:0}' } });
  await turnOffFailed(host, loaded);
  assert.deepEqual(seen, [
    ['ask.drawing', { id: 'd-1', guide: 'just this part' }],
    ['ask.drawing', { id: 'd-1', fits: true }],
    ['theme.changes', { theme: 'made-abc' }],
    ['theme.turn', { rows: ['r/' + bad], on: false }],
  ]);
});
