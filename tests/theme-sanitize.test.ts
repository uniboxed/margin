// The theme sanitizer and the action checks (PLAN.md §4), with known XSS,
// CSS-leak and action-abuse payloads. The same payloads run live in WebKit
// and Chromium in tests/theme/browser.test.ts (npm run test:theme).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeTemplate, sanitizeCss, sanitizeDeclarations, checkCssValue, checkIconUrl, iconFailed,
  tokenizeCss, parseInterpolation, isBundledPath, LIMITS, VISUAL_EFFECTS,
} from '../app/shared/ui/sanitize.ts';
import { ACTIONS, checkAction, contextFromState, isAction } from '../app/shared/ui/actions.ts';
import { checkManifest, wantsSystemMaterials } from '../app/shared/ui/theme-schema.ts';
import { sanitizeTheme } from '../app/shared/ui/theme-loader.ts';
import { HTML_PAYLOADS, CSS_PAYLOADS, ACTION_PAYLOADS, wrap } from './theme/payloads.ts';
import { auditTree } from './theme/audit.ts';
import { readTheme } from './theme/package.ts';
import { MockState, pngIcon } from './theme/view-model.ts';

const leaks = (text: string) => /evil\.test|javascript:|vbscript:|expression\(/i.test(text);

// --- The theme kit's example passes the rules (skills/margin-theme/; the built-in themes: ui-theme.test.ts) ----------

test('the example passes the sanitizer with nothing removed', () => {
  const t = readTheme();
  const r = sanitizeTheme({ ...t, files: Object.keys(t.files) });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.removed, []);
  assert.equal(r.ok, true);
  assert.equal(r.stats.pages, 1);
  assert.deepEqual(auditTree(r.tree), []);
  assert.equal(r.manifest.fonts.length, 4);
  assert.ok(r.css.includes('.page{'), 'the page card survives');
  assert.ok(!/@import|url\(/.test(r.css), 'no imports or URLs in the theme');
});

test('the example bundles its fonts as woff2 with the OFL text, and the template names no font service', () => {
  const t = readTheme();
  for (const f of ['fonts/press-start-2p-latin.woff2', 'fonts/pixelify-sans-latin.woff2']) {
    assert.ok(t.files[f], f);
    assert.equal(t.files[f].subarray(0, 4).toString('latin1'), 'wOF2', `${f} is woff2`);
  }
  for (const f of ['fonts/OFL-PressStart2P.txt', 'fonts/OFL-PixelifySans.txt']) assert.match(t.files[f].toString(), /SIL Open Font License, Version 1\.1/);
  assert.doesNotMatch(t.html + t.css + t.manifest, /fonts\.googleapis|fonts\.gstatic|https?:\/\//);
});

// --- HTML payloads ------------------------------------------------------------

for (const [name, fragment] of HTML_PAYLOADS) {
  test(`html payload: ${name}`, () => {
    const r = sanitizeTemplate(wrap(fragment), { files: [] });
    const violations = auditTree(r.tree);
    assert.deepEqual(violations, [], 'nothing dangerous survives');
    const kept = JSON.stringify(r.tree);
    assert.ok(!/"on[a-z]+"/i.test(kept), 'no on* attribute');
    assert.ok(!/"(srcdoc|formaction|srcset|ping)"/.test(kept));
    // Fine as written: the danger is in the view model's values, which the
    // renderer checks when they arrive (tests/theme/browser.test.ts).
    const benign = /xmlns attributes|kept: images are sandboxed|^comment$|fed a URL|fed a remote|view-model HTML|double interpolation/.test(name);
    if (!benign) assert.ok(r.removed.length > 0 || r.errors.length > 0, `the sanitizer reports what it removed (${name})`);
  });
}

test('the sanitizer reports each removal with what, why and where', () => {
  const r = sanitizeTemplate(wrap('\n<img src=x onerror="__trip(1)">\n<script>__trip(2)</script>'), { files: [] });
  assert.deepEqual(r.removed.map((x) => [x.kind, x.name, x.at]), [
    ['element', 'script', 3],
    ['attribute', '<img> src', 2],
    ['attribute', '<img> onerror', 2],
  ]);
  assert.match(r.removed.find((x) => x.name === '<img> onerror')!.reason, /event handlers/); // listed just above
});

// A theme marks a decoration as never empty (a double-click there doesn't open the palette: ui/empty.ts); it can't
// make anything empty, so `never` is the attribute's only value.
test('m-empty: "never" kept on any element, every other value removed and reported', () => {
  const kept = sanitizeTemplate(wrap('<div class="title" m-empty="never">Pinned</div><span m-empty="never"></span>'));
  assert.deepEqual(kept.removed, []);
  assert.equal(JSON.stringify(kept.tree).match(/"m-empty","never"|"m-empty":"never"/g)?.length, 2, JSON.stringify(kept.tree).slice(0, 400));
  for (const value of ['always', 'yes', '', 'true', 'NEVER']) {
    const r = sanitizeTemplate(wrap(`<div m-empty="${value}">x</div>`));
    assert.deepEqual(r.removed.map((x) => [x.kind, x.name]), [['attribute', '<div> m-empty']], value);
    assert.match(r.removed[0].reason, /unknown m-empty value/, value);
  }
});

test('m-clock: on an empty <time> only, one of its kinds', () => {
  assert.deepEqual(sanitizeTemplate(wrap('<time m-clock="time"></time><time m-clock="weekday-short"></time>')).removed, []);
  for (const [html, name, why] of [['<span m-clock="time"></span>', '<span> m-clock', /only on <time>/], ['<time m-clock="seconds"></time>', '<time> m-clock', /unknown m-clock value/]] as const) {
    const r = sanitizeTemplate(wrap(html));
    assert.deepEqual(r.removed.map((x) => x.name), [name]);
    assert.match(r.removed[0].reason, why);
  }
});

test('entity-encoded and obfuscated javascript: links are removed, # links kept', () => {
  for (const href of ['&#106;avascript:x', 'java&#x09;script:x', 'JAVASCRIPT:x', ' #x', 'https://evil.test', '//evil.test', '#x y']) {
    const r = sanitizeTemplate(wrap(`<a href="${href}">x</a>`));
    assert.ok(!JSON.stringify(r.tree).includes('"href"'), href);
  }
  for (const href of ['#', '#top']) {
    const r = sanitizeTemplate(wrap(`<a href="${href}">x</a>`));
    assert.ok(JSON.stringify(r.tree).includes(`["href","${href}"]`), href);
  }
});

test('bundled images only: present in the package, no traversal, rewritten through assetUrl', () => {
  const files = ['images/a.png', 'fonts/x.woff2'];
  const assetUrl = (p: string) => `margin-theme://t/${p}`;
  const keep = sanitizeTemplate(wrap('<img src="images/a.png" alt="">'), { files, assetUrl });
  assert.ok(JSON.stringify(keep.tree).includes('margin-theme://t/images/a.png'));
  for (const src of ['images/b.png', '../images/a.png', 'images/../images/a.png', '/images/a.png', 'fonts/x.woff2', 'images/a.png?x', './images/a.png']) {
    const r = sanitizeTemplate(wrap(`<img src="${src}" alt="">`), { files, assetUrl });
    assert.ok(!JSON.stringify(r.tree).includes('"src"'), src);
  }
  assert.equal(isBundledPath('images/a.png', files), true);
  assert.equal(isBundledPath('images/a.png', undefined), false);
});

test('a data: image is kept in an <img>; other data: types are not', () => {
  const png = pngIcon([1, 2, 3]);
  assert.ok(JSON.stringify(sanitizeTemplate(wrap(`<img src="${png}" alt="">`)).tree).includes(png));
  for (const src of ['data:text/html,<b>x</b>', 'data:image/png,notbase64', 'data:image/png;base64,@@@', 'data:application/javascript;base64,YQ==', 'DATA:image/png;base64,AAAA']) {
    assert.ok(!JSON.stringify(sanitizeTemplate(wrap(`<img src="${src}" alt="">`)).tree).includes('"src"'), src);
  }
});

test('bindings may only target allowed attributes', () => {
  const ok = sanitizeTemplate(wrap('<button type="button" aria-label="Go to {{t.title}}" title="{{t.title}}" data-id="{{t.id}}" m-attr:aria-pressed="{{s.active}}" m-class:on="{{t.active}}" m-style:--accent="{{space.color}}">x</button>'));
  assert.deepEqual(ok.removed, []);
  const bad = [
    '<a href="{{tab.url}}">x</a>', '<img src="{{t.icon}}" alt="">', '<div style="color:{{c}}">x</div>', '<div class="{{c}}">x</div>',
    '<div id="{{c}}">x</div>', '<div m-attr:href="{{u}}">x</div>', '<div m-attr:src="{{u}}">x</div>', '<div m-attr:style="{{u}}">x</div>',
    '<div m-attr:onclick="{{u}}">x</div>', '<div m-attr:srcdoc="{{u}}">x</div>', '<div m-attr:class="{{u}}">x</div>',
    '<div m-style:color="{{u}}">x</div>', '<div m-style:--x="red">x</div>', '<div m-class:on="yes">x</div>', '<img m-icon="data:image/png;base64,AA" alt="">',
    '<div m-icon="{{t.icon}}">x</div>',
  ];
  for (const html of bad) {
    const r = sanitizeTemplate(wrap(html));
    assert.ok(r.removed.some((x) => x.kind === 'attribute'), html);
    assert.doesNotMatch(JSON.stringify(r.tree), /\{\{(tab\.url|t\.icon|c|u)\}\}/, html);
  }
});

// Margin.app's loader: the opening app's icon (ui/view-model.ts pageLoader.icon, checked with checkIconUrl as a
// row's icon) binds as an icon does, and only in the loader.
test('pageLoader.icon: an <img m-icon> (or an m-if or m-class test) in the page-loader part or its slot; anywhere else, or as text or another value, removed', () => {
  const part = (inner: string) => wrap(`<m-page-loader></m-page-loader><template m-part="page-loader"><div class="opening">${inner}<span>{{pageLoader.label}}</span></div></template>`);
  const ok = sanitizeTemplate(part('<m-if test="pageLoader.icon"><span m-class:with-icon="{{pageLoader.icon}}"><img alt="" m-icon="{{ pageLoader.icon }}"></span></m-if><m-if test="!pageLoader.icon"><i></i></m-if>'));
  assert.deepEqual(ok.removed, [], 'in the part: an img\'s m-icon, an m-if, an m-class');
  assert.equal(JSON.stringify(ok.tree).match(/pageLoader\.icon/g)?.length, 4);
  assert.deepEqual(sanitizeTemplate(wrap('<m-page-loader><img alt="" m-icon="{{pageLoader.icon}}"></m-page-loader>')).removed, [], 'in the slot (its fallback)');
  const bad = [
    wrap('<img alt="" m-icon="{{pageLoader.icon}}">'), // (outside the loader)
    wrap('<m-if test="pageLoader.icon"><i></i></m-if>'),
    wrap('<template m-part="palette-row"><img alt="" m-icon="{{pageLoader.icon}}"></template>'),
    part('<div m-icon="{{pageLoader.icon}}"></div>'), // (not an img)
    part('<span title="{{pageLoader.icon}}"></span>'), part('<span data-icon="{{pageLoader.icon}}"></span>'),
    part('<span m-attr:aria-label="{{pageLoader.icon}}"></span>'), part('<span m-style:--icon="{{pageLoader.icon}}"></span>'),
    part('<img alt="" src="{{pageLoader.icon}}">'), part('<img alt="" m-attr:src="{{pageLoader.icon}}">'),
    part('<m-for each="pageLoader.icon" as="x"><i></i></m-for>'),
    part('<svg viewBox="0 0 1 1"><image href="{{pageLoader.icon}}"></image></svg>'),
  ];
  for (const html of bad) {
    const r = sanitizeTemplate(html);
    assert.ok(r.removed.length > 0, html);
    assert.doesNotMatch(JSON.stringify(r.tree), /pageLoader\.icon/, html);
  }
  const text = sanitizeTemplate(part('<b>{{pageLoader.icon}}</b>'));
  assert.ok(text.removed.some((x) => x.kind === 'text' && /pageLoader\.icon/.test(x.reason)), 'as text: removed');
  assert.doesNotMatch(JSON.stringify(text.tree), /pageLoader\.icon/);
  // (Its value is the view model's, checked as every icon: a data: image only, never an address.)
  for (const v of ['https://evil.test/i.png', 'javascript:alert(1)', 'data:text/html;base64,PGI+', 'data:image/svg+xml,<svg/>']) assert.equal(checkIconUrl(v), false, v);
});

test('bindings are dotted paths only: no expressions, no prototype walks', () => {
  assert.deepEqual(parseInterpolation('{{a.b}} tabs').parts, [{ path: ['a', 'b'] }, ' tabs']);
  assert.deepEqual(parseInterpolation('{{ list.0.name }}').parts, [{ path: ['list', '0', 'name'] }]);
  for (const bad of ['{{a + b}}', '{{a()}}', "{{a['b']}}", '{{__proto__}}', '{{a.constructor}}', '{{a.prototype.x}}', '{{0.a}}', '{{a..b}}', '{{a.b-c}}']) {
    assert.equal(parseInterpolation(bad).bound, false, bad);
    assert.ok(parseInterpolation(bad).bad !== null, bad);
  }
  const r = sanitizeTemplate(wrap('<m-for each="spaces" as="__proto__"><i>x</i></m-for><m-if test="a.constructor"><i>y</i></m-if>'));
  assert.ok(!JSON.stringify(r.tree).includes('m-for'));
  assert.ok(!JSON.stringify(r.tree).includes('m-if'));
});

test('m-for\'s window: a flag kept (no value), any value refused', () => {
  const kept = JSON.stringify(sanitizeTemplate(wrap('<div><m-for each="library.items" as="r" window><i>{{r.title}}</i></m-for></div>')).tree);
  assert.ok(kept.includes('"window",""'), kept);
  const named = sanitizeTemplate(wrap('<div><m-for each="library.items" as="r" window="window"><i></i></m-for></div>'));
  assert.ok(JSON.stringify(named.tree).includes('"window",""'), 'its own name as its value: the flag');
  const bad = sanitizeTemplate(wrap('<div><m-for each="library.items" as="r" window="200"><i></i></m-for><div window=""></div></div>'));
  assert.ok(!JSON.stringify(bad.tree).includes('"window"'), 'a value, or on another element: dropped');
  assert.ok(bad.removed.some((r: { name?: string, where?: string }) => JSON.stringify(r).includes('window')), JSON.stringify(bad.removed));
});

test('m-action only on buttons and links, only listed actions', () => {
  const r = sanitizeTemplate(wrap('<button m-action="tab.activate" m-arg="{{t.id}}">a</button><a href="#" m-action="space.new">b</a><div m-action="tab.close">c</div><button m-action="eval">d</button><button m-arg="{{x}}">e</button>'));
  const kept = JSON.stringify(r.tree);
  assert.ok(kept.includes('"m-action","tab.activate"'));
  assert.ok(kept.includes('"m-action","space.new"'));
  assert.equal((kept.match(/m-action/g) ?? []).length, 2);
  assert.ok(!kept.includes('"m-arg","{{x}}"'), 'm-arg without an action');
});

test('template structure: one root, exactly one <m-page>, outside lists', () => {
  assert.match(sanitizeTemplate('<div></div>').errors.join(), /exactly one <m-page>/);
  assert.match(sanitizeTemplate('<div><m-page></m-page><m-page></m-page></div>').errors.join(), /found 2/);
  assert.match(sanitizeTemplate('<div><m-page></m-page></div><div></div>').errors.join(), /one root element/);
  assert.match(sanitizeTemplate('<div><m-for each="a" as="b"><m-page></m-page></m-for><m-page></m-page></div>').errors.join(), /inside <m-for>/);
  const deep = '<m-for each="a" as="b">'.repeat(4) + '</m-for>'.repeat(4);
  assert.match(sanitizeTemplate(wrap(deep)).errors.join(), /nested deeper than 3/);
  assert.match(sanitizeTemplate(wrap('<div>'.repeat(60))).errors.join(), /nested deeper/);
  assert.match(sanitizeTemplate('x'.repeat(LIMITS.htmlBytes + 1)).errors.join(), /larger than/);
  assert.match(sanitizeTemplate(wrap('<i></i>'.repeat(LIMITS.htmlNodes))).errors.join(), /nodes/);
});

// A text of lines (each `line` and its LF) just under `limit` (`over`: just over it), as written with LF, and the same
// text with CRLF (Windows, or a checkout with core.autocrlf), CR alone and FF: the limits count each line ending as one LF.
function sized(head: string, line: string, tail: string, limit: number, over = false) {
  const room = limit - head.length - tail.length;
  const n = Math.floor(room / (line.length + 1)) + (over ? 1 : 0);
  const lf = head + `${line}\n`.repeat(n) + tail;
  assert.ok(over ? lf.length > limit : lf.length <= limit && lf.length > limit - line.length - 1, 'sized as asked');
  return { lf, crlf: lf.replace(/\n/g, '\r\n'), cr: lf.replace(/\n/g, '\r'), ff: lf.replace(/\n/g, '\f') };
}

test('size limits count a line ending as one LF: just under with LF is under with CRLF, CR or FF; over is refused either way', () => {
  // The style sheet: what's kept is the same whichever line endings it was written with.
  const css = sized('a{color:red}\n', `/*${'x'.repeat(60)}*/`, 'b{color:blue}\n', LIMITS.cssBytes);
  assert.ok(css.crlf.length > LIMITS.cssBytes, 'with CRLF, longer than the limit as written');
  const kept = sanitizeCss(css.lf);
  assert.deepEqual(kept.errors, [], 'LF: accepted');
  for (const [name, text] of [['CRLF', css.crlf], ['CR', css.cr], ['FF', css.ff]]) {
    const got = sanitizeCss(text);
    assert.deepEqual(got.errors, [], `${name}: accepted`);
    assert.equal(got.css, kept.css, `${name}: the same style sheet kept`);
  }
  const cssOver = sized('a{color:red}\n', `/*${'x'.repeat(60)}*/`, '', LIMITS.cssBytes, true);
  for (const text of [cssOver.lf, cssOver.crlf, cssOver.cr]) assert.match(sanitizeCss(text).errors.join(), /css: larger than/);
  // Lines with nothing on them: CRLF doubles the text, and it's still the LF text's size.
  const blank = sized('a{color:red}', '', '', LIMITS.cssBytes);
  assert.deepEqual(sanitizeCss(blank.crlf).errors, [], 'blank lines with CRLF: accepted');
  assert.match(sanitizeCss(sized('a{color:red}', '', '', LIMITS.cssBytes, true).crlf).errors.join(), /larger than/, 'one past: refused');

  // The template.
  const html = sized('<div class="r"><m-page></m-page><p>', 'x'.repeat(60), '</p></div>', LIMITS.htmlBytes);
  assert.ok(html.crlf.length > LIMITS.htmlBytes);
  assert.deepEqual(sanitizeTemplate(html.lf).errors, [], 'LF: accepted');
  assert.deepEqual(sanitizeTemplate(html.crlf).errors, [], 'CRLF: accepted');
  const htmlOver = sized('<div class="r"><m-page></m-page><p>', 'x'.repeat(60), '</p></div>', LIMITS.htmlBytes, true);
  for (const text of [htmlOver.lf, htmlOver.crlf]) assert.match(sanitizeTemplate(text).errors.join(), /template: larger than/);

  // theme.json.
  const fields = '"format":2,"id":"mine","name":"Mine","version":"1.0.0"}';
  const manifest = sized('{', ' '.repeat(60), fields, LIMITS.manifestBytes);
  assert.ok(manifest.crlf.length > LIMITS.manifestBytes);
  assert.ok(checkManifest(manifest.lf).manifest, 'LF: accepted');
  assert.ok(checkManifest(manifest.crlf).manifest, `CRLF: accepted (${checkManifest(manifest.crlf).errors.join()})`);
  const manifestOver = sized('{', ' '.repeat(60), fields, LIMITS.manifestBytes, true);
  for (const text of [manifestOver.lf, manifestOver.crlf]) assert.match(checkManifest(text).errors.join(), /larger than/);
});

test('buttons are always type=button (never submit), inputs need m-input', () => {
  const r = sanitizeTemplate(wrap('<button>a</button><input placeholder="x"><input m-input="palette" type="password">'));
  const kept = JSON.stringify(r.tree);
  assert.ok(kept.includes('["type","button"]'));
  assert.equal((kept.match(/"input"/g) ?? []).length, 1, 'only the m-input one');
  assert.ok(!kept.includes('password'));
});

test('svg: drawing elements kept, scripts, foreign content, animation and external references removed', () => {
  const r = sanitizeTemplate(wrap('<svg viewBox="0 0 24 24" class="ico"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs><path d="M0 0" fill="url(#g)"/><use href="#g"/><use href="https://evil.test/x#y"/><animate attributeName="href"/><foreignObject/><image href="x.png"/></svg>'));
  const kept = JSON.stringify(r.tree);
  for (const ok of ['"viewBox"', '"linearGradient"', '"url(#g)"', '["href","#g"]']) assert.ok(kept.includes(ok), ok);
  for (const gone of ['evil.test', 'animate', 'foreignObject', '"image"']) assert.ok(!kept.includes(gone), gone);
});

// --- CSS payloads ------------------------------------------------------------

for (const [name, css] of CSS_PAYLOADS) {
  test(`css payload: ${name}`, () => {
    const r = sanitizeCss(css, { files: [] });
    assert.ok(!leaks(r.css), `nothing that loads or runs survives: ${r.css.slice(0, 200)}`);
    assert.ok(!/@import|@namespace|@document|@-moz-document|attr\(|image\("|src\(/i.test(r.css), r.css.slice(0, 200));
    if (/kept, sandboxed/.test(name)) {
      assert.match(r.css, /data:image\/svg\+xml;base64/);
      return;
    }
    if (/comment splitting property name/.test(name)) {
      assert.equal(r.css, '.a{}', 'two idents are no declaration');
      return;
    }
    assert.ok(r.removed.length > 0 || r.errors.length > 0, 'reported');
  });
}

test('css: kept rules come out equivalent, with bundled and data: URLs, and comments become separators', () => {
  const files = ['images/dot.png', 'fonts/a.woff2'];
  const assetUrl = (p: string) => `margin-theme://t/${p}`;
  const r = sanitizeCss(`
    .a { color: red !important; background: url(images/dot.png) no-repeat }
    .b/**/.c { font-family: "\\2192" }
    @font-face { font-family: A; src: url("fonts/a.woff2") format("woff2") }
    @media (max-width: 600px) { .a:hover > .b { --x: calc(1px + 2px) } }
    .d { background-image: url(data:image/png;base64,iVBORw0KGgo=) }
    .e { & .f { color: blue } }
    @keyframes spin { to { transform: rotate(360deg) } }
    @layer base, theme;
  `, { files, assetUrl });
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.errors, []);
  assert.match(r.css, /\.a\{color:red !important;background:url\("margin-theme:\/\/t\/images\/dot\.png"\) no-repeat;\}/);
  assert.match(r.css, /\.b\/\*\*\/\.c\{font-family:"→";\}/);
  assert.match(r.css, /@font-face\{font-family:A;src:url\("margin-theme:\/\/t\/fonts\/a\.woff2"\) format\("woff2"\);\}/);
  assert.match(r.css, /@media \(max-width: 600px\)\{\.a:hover > \.b\{--x:calc\(1px \+ 2px\);\}\}/);
  assert.match(r.css, /\.e\{& \.f\{color:blue;\}\}/);
  assert.match(r.css, /@keyframes spin\{to\{transform:rotate\(360deg\);\}\}/);
  assert.match(r.css, /@layer base, theme;/);
});

test('css: keep selector lists intact, including forgiving :is() lists', () => {
  // An invalid choice in :is() is ignored. Moving it into the outer list would lose the whole rule.
  for (const selector of ['.a, .list > :is(.tab, .pin):not(.busy):hover::before', '.list :is(.tab,.1)', '.x :is(.a,.b) :is(.c,.d)',
    '.list :is(.tab,m-pane)', '.list :is(.tab,.pin.open)', '.list :is(.a .b,.c .d)', '.list .tab:is(.a,.b)', ':is(.a,.b) .tab',
    '.list :is(.a,.b):not(.c) .tab', '.x:not(.y :is(.a,.b))', '.x:has(> :is(.a,.b)):hover', '.list :where(.a,.b)', '.x[data-a=":is(.b,.c)"]']) {
    const css = `${selector}{top:0;}`, r = sanitizeCss(css);
    assert.deepEqual([r.css, r.errors, r.removed], [css, [], []]);
  }
});

test('css tokenizer: escapes are decoded where CSS decodes them, so u\\72l( is a url token', () => {
  const kinds = (s: string) => tokenizeCss(s).filter((t) => t.t !== 'ws').map((t) => `${t.t}:${t.v ?? ''}`);
  assert.deepEqual(kinds('u\\72l(x)'), ['url:x']);
  assert.deepEqual(kinds('\\75 rl(x)'), ['url:x']);
  assert.deepEqual(kinds('url( "x" )'), ['func:url', 'str:x', '):']);
  assert.deepEqual(kinds('ur/**/l(x)'), ['ident:ur', 'func:l', 'ident:x', '):']);
  assert.deepEqual(kinds('"a\\"b"'), ['str:a"b']);
  assert.deepEqual(kinds('url(a b)'), ['badurl:']);
  assert.deepEqual(kinds('@\\69mport'), ['at:import']);
  assert.ok(tokenizeCss('u\\72l(x)')[0].esc, 'marked as escaped');
});

test('css limits: bytes, rules, nesting, selector length', () => {
  assert.match(sanitizeCss('a{}'.repeat(LIMITS.cssRules + 1)).errors.join(), /more than \d+ rules/);
  assert.match(sanitizeCss(`/*${'x'.repeat(LIMITS.cssBytes)}*/`).errors.join(), /larger than/);
  assert.match(sanitizeCss(`${'a{'.repeat(12)}color:red${'}'.repeat(12)}`).errors.join(), /nested deeper/);
  assert.equal(sanitizeCss(`${'.x'.repeat(600)}{color:red}`).removed[0].reason, 'selector too long');
  assert.equal(sanitizeCss('a{color:red}\u0000').errors[0], 'css: NUL character');
});

test('style attributes go through the same CSS rules', () => {
  assert.equal(sanitizeDeclarations('color: red; background: url(https://evil.test/x)').css, 'color:red;');
  assert.equal(sanitizeDeclarations('width: expression(alert(1)); color: blue').css, 'color:blue;');
  assert.equal(sanitizeDeclarations('a{color:red}').css, '');
});

test('-apple-visual-effect: the system\'s materials by name, one keyword from the list and nothing else', () => {
  assert.deepEqual([...VISUAL_EFFECTS], ['none', '-apple-system-glass-material', '-apple-system-glass-material-clear', '-apple-system-glass-material-subdued', '-apple-system-blur-material',
    '-apple-system-blur-material-thin', '-apple-system-blur-material-ultra-thin', '-apple-system-blur-material-thick', '-apple-system-blur-material-chrome',
    '-apple-system-vibrancy-label', '-apple-system-vibrancy-fill'], 'the list is exactly these');
  for (const value of VISUAL_EFFECTS) {
    const r = sanitizeCss(`.a{-apple-visual-effect:${value}}`);
    assert.deepEqual([r.css, r.removed], [`.a{-apple-visual-effect:${value};}`, []], value);
  }
  // The pattern a theme writes: the plain look, then the material where the browser has it.
  const pattern = '.panel{background:rgba(255,255,255,.6)}@supports (-apple-visual-effect: -apple-system-glass-material){.panel{background:none;-apple-visual-effect:-apple-system-glass-material}}';
  const kept = sanitizeCss(pattern);
  assert.deepEqual(kept.removed, []);
  assert.equal(kept.css, '.panel{background:rgba(255,255,255,.6);}@supports (-apple-visual-effect: -apple-system-glass-material){.panel{background:none;-apple-visual-effect:-apple-system-glass-material;}}');
  // Any case and `!important`: the same rule.
  assert.equal(sanitizeCss('.a{-Apple-Visual-Effect: -APPLE-SYSTEM-BLUR-MATERIAL-THICK !important}').removed.length, 0);
  // Never in a `style` attribute (M2.9 step 5): an element made while Edit Theme Color's panel holds the switch on
  // would keep it, in a theme that never asked for the materials. Only in a stylesheet, read with the theme's switch.
  const inline = sanitizeDeclarations('-apple-visual-effect: -apple-system-vibrancy-fill; color: red');
  assert.equal(inline.css, 'color:red;');
  assert.deepEqual(inline.removed.map((x) => [x.name, x.reason]), [['-apple-visual-effect', 'only in the theme\'s stylesheet, inside @supports']]);
  assert.equal(sanitizeDeclarations('-Apple-Visual-Effect: none').css, '', 'any case');
  // Refused: a material not on the list, a variable (it could hold one), two values, a wide keyword, a string, nothing,
  // a name split by a comment.
  for (const bad of ['-apple-system-glass-material-media-controls', '-apple-system-hosted-material', 'var(--material)', '-apple-system-glass-material -apple-system-blur-material',
    'inherit', '"-apple-system-glass-material"', '', '-apple-system-glass-material/**/-subdued', '-apple-system-glass-material !important !important', 'env(material)']) {
    const r = sanitizeCss(`.a{color:red;-apple-visual-effect:${bad}}`);
    assert.equal(r.css, '.a{color:red;}', bad);
    assert.deepEqual(r.removed.map((x) => [x.kind, x.reason]), [['css-declaration', 'not one of the materials Margin knows']], bad);
  }
  assert.equal(sanitizeDeclarations('-apple-visual-effect: -apple-system-glass-material-media-controls; color: red').css, 'color:red;');
});

test('theme.json: systemMaterials is a plain yes or no, read before the theme loads', () => {
  const base = { format: 2, id: 'x', name: 'X', version: '1.0.0' };
  const yes = checkManifest(JSON.stringify({ ...base, systemMaterials: true }));
  assert.deepEqual([yes.errors, yes.removed, yes.manifest.systemMaterials], [[], [], true]);
  assert.equal(checkManifest(JSON.stringify(base)).manifest.systemMaterials, undefined, 'absent: not asked for');
  assert.match(checkManifest(JSON.stringify({ ...base, systemMaterials: 'yes' })).errors.join(), /bad systemMaterials/);
  assert.equal(wantsSystemMaterials(JSON.stringify({ ...base, systemMaterials: true })), true);
  for (const no of [JSON.stringify(base), JSON.stringify({ ...base, systemMaterials: false }), JSON.stringify({ ...base, systemMaterials: 'true' }), JSON.stringify({ ...base, systemMaterials: 1 }),
    JSON.stringify([{ systemMaterials: true }]), JSON.stringify({ layout: { systemMaterials: true } }), 'not json', '', null, undefined, 7, `{"systemMaterials":true,"pad":"${'x'.repeat(LIMITS.manifestBytes)}"}`]) {
    assert.equal(wantsSystemMaterials(no), false, String(no).slice(0, 60));
  }
});

test('values Margin binds into CSS variables: colors and lengths, never URLs, strings or escapes', () => {
  for (const ok of ['#ffd23f', 'red', '12px', 'rgb(1 2 3 / 50%)', 'calc(100% - 4px)', 'color-mix(in srgb, red, blue)', 3, '-1.5em', 'linear-gradient(180deg, #3d6fd1, #e8a33b)', 'linear-gradient(to bottom, rgb(1 2 3) 10%, #fff)']) assert.equal(checkCssValue(ok), true, String(ok));
  // (A gradient holds only what a value may: no picture, no other image function inside it.)
  for (const bad of ['linear-gradient(url(x), red)', 'linear-gradient(red, image-set("x" 1x))', 'linear-gradient(red, "x")', 'radial-gradient(red, blue)', 'repeating-linear-gradient(red, blue)', 'cross-fade(red, blue)']) assert.equal(checkCssValue(bad), false, bad);
  for (const bad of ['url(https://evil.test/x)', 'u\\72l(x)', '"a"', "'x'", 'red;background:url(x)', 'image-set("x" 1x)', 'red !important', 'attr(x)', '{', 'a\nb', 'x'.repeat(300), NaN, Infinity, null, {}, 'expression(1)', 'env(x)', 'src("x")']) {
    assert.equal(checkCssValue(bad), false, String(bad));
  }
});

test('icon values: base64 data: images only', () => {
  assert.equal(checkIconUrl(pngIcon([9, 9, 9])), true);
  for (const bad of ['https://evil.test/i.png', 'javascript:alert(1)', 'data:image/svg+xml,<svg/>', 'data:text/html;base64,PGI+', 'data:image/png;base64,@@', null, 3]) assert.equal(checkIconUrl(bad), false, String(bad));
});

test('an icon the page couldn\'t draw is no icon from then on; a picture\'s length, another address or a flood of them changes nothing', () => {
  const icon = pngIcon([1, 2, 3]), other = pngIcon([3, 2, 1]);
  assert.equal(iconFailed(icon), true, 'news: draw again');
  assert.equal(iconFailed(icon), false, 'known by now');
  assert.equal(checkIconUrl(icon), false);
  assert.equal(checkIconUrl(other), true, 'another icon is still one');
  for (const bad of ['https://evil.test/i.png', '', null, undefined, 3]) assert.equal(iconFailed(bad), false, String(bad));
  const long = `data:image/png;base64,${'A'.repeat(64_000)}`;
  assert.equal(iconFailed(long), false);
  assert.equal(checkIconUrl(long), true, 'too long to keep: left as it is');
  let kept = 0;
  for (let i = 0; i < 1000; i++) if (iconFailed(`data:image/png;base64,${btoa(String(i))}`)) kept++;
  assert.ok(kept > 100 && kept < 400, `only so many are kept (${kept})`);
});

test('theme.json: fields checked, unknown ones removed, fonts must be bundled woff2', () => {
  const r = checkManifest(JSON.stringify({ format: 2, id: 'x', name: 'X', version: '1.0.0', script: 'alert(1)', fonts: [{ family: 'A', file: 'fonts/a.woff2' }, { family: 'B', file: 'https://evil.test/b.woff2' }, { family: 'C"; src:url(x)', file: 'fonts/a.woff2' }] }), { files: ['fonts/a.woff2'] });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.manifest.fonts.map((f: { family: string }) => f.family), ['A']);
  assert.deepEqual(r.removed.map((x) => x.name).sort(), ['fonts[1]', 'fonts[2]', 'script']);
  assert.match(checkManifest('{"id":"X Y"}').errors.join(), /bad id/);
  assert.match(checkManifest('nope').errors.join(), /theme\.json/);
  const s = checkManifest(JSON.stringify({ format: 2, id: 'x', name: 'X', version: '1.0.0', settings: { accent: { type: 'color', default: 'url(https://evil.test/beacon)' }, gap: { type: 'length', default: '16px' } } }));
  assert.deepEqual(Object.keys(s.manifest.settings), ['gap'], 'a setting default is a bound CSS value: no URLs');
});

// --- Actions -----------------------------------------------------------------

test('the action list is PLAN.md §3\'s, plus palette.run and the behaviors\' and menus\' own', () => {
  const plan = ['tab.activate', 'tab.close', 'tab.new', 'tab.pin', 'tab.unpin', 'tab.moveToSpace', 'pin.open', 'folder.toggle', 'folder.new', 'space.switch', 'space.new', 'space.edit', 'today.clear', 'nav.back', 'nav.forward', 'nav.reload', 'palette.open', 'palette.close', 'sidebar.toggle', 'archive.open', 'archive.restore', 'window.close', 'window.minimise', 'window.fullscreen', 'settings.open'];
  const step2 = ['tab.move', 'tab.nest', 'tab.pinAt', 'pin.move', 'folder.newWithTab', 'folder.newWithPin', 'folder.rename', 'folder.setName', 'folder.move', 'folder.delete', 'space.rename', 'space.setName', 'space.update', 'space.delete', 'menu.open', 'menu.run', 'menu.close', 'editor.save', 'editor.cancel', 'editor.delete', 'editor.color'];
  const step3 = ['notice.run', 'notice.close', 'prompt.run', 'prompt.close', 'launcher.more'];
  const step4 = ['settings.run'];
  // Margin.app's Settings tab (2026-11-20): its categories' sidebar.
  const settingsTab = ['settings.category', 'settings.show'];
  // A theme per space (2026-11-20): the editor's theme, a space's menu's and Settings' Theme.
  const spaceThemes = ['editor.theme', 'space.setTheme'];
  // The first start, and bringing things from another browser (2026-12-29).
  const firstStart = ['setup.open', 'import.open'];
  // A space's icon picked, its browser profile, its deleting asked about (2026-12-28).
  const spaceEdits = ['space.icon', 'editor.profile', 'space.setProfile', 'space.askDelete'];
  // Track 2 M2.1 (Arc QoL): copy URL, duplicate, mute, unload/sleep, reopen last archived (a toast goes by itself: no close).
  const arcQol = ['tab.ask', 'tab.copyUrl', 'pin.copyUrl', 'tab.duplicate', 'tab.mute', 'tab.unload', 'archive.restoreLast'];
  // Track 2 M2.2 (Sticky Pins, Inline Rename, Nested Folders).
  const arcM22 = ['tab.rename', 'tab.setTitle', 'pin.reset', 'pin.rename', 'pin.setTitle', 'folder.newIn', 'folder.nest'];
  // Track 2 M2.3 (Favorites Grid).
  const arcM23 = ['favorite.open', 'favorite.add', 'favorite.addPin', 'favorite.remove', 'favorite.reset', 'favorite.rename', 'favorite.setTitle', 'favorite.move', 'favorite.copyUrl'];
  // Track 2 M2.4 (Mini Player).
  const arcM24 = ['media.toggle', 'media.prev', 'media.next', 'media.mute', 'media.focus', 'media.dismiss'];
  // Track 2 M2.5 (The preview card and Quick Tab).
  const arcM25 = ['preview.close', 'preview.expand', 'preview.copyUrl', 'preview.setSpace', 'preview.back', 'preview.forward', 'quickTab.open'];
  // Track 2 M2.6 (Link Rules).
  const arcM26 = ['linkRules.addHost', 'linkRules.remove', 'linkRules.toggle'];
  // Track 2 M2.7 (Universal Split View).
  const arcM27 = ['split.add', 'split.open', 'split.focus', 'split.breakOut', 'split.closePane', 'split.swap', 'split.toggleAxis',
    // (feat/split, docs/PEEK-SPLIT.md §4: split.add's README name, a pane out with the rest shown, a divider let go.)
    'split.addPane', 'split.remove', 'split.resize'];
  // Track 2 M2.9 (Space backgrounds, docs/SPACE-BACKGROUNDS.md §4, §5b): Edit Theme Color opened, its value saved,
  // a theme's own picker's items.
  const arcM29 = ['space.editBackground', 'space.setBackground', 'picker.run'];
  // Track 2 M2.10 (Arc's sidebar, docs/ARC-SIDEBAR.md): Arc's "+" New Split, as Margin.app's ⌃⇧= makes one.
  const arcM210 = ['activity.media', 'activity.downloads', 'boost.gallery', 'tab.keepOpen', 'tab.markdown', 'tab.preview', 'tab.easel', 'library.filter', 'quickTab.pick', 'boost.open', 'preview.split', 'preview.reload', 'folder.copyLinks', 'folder.easel', 'pins.toggle', 'split.new', 'folder.icon', 'folder.setIcon', 'preview.openIn', 'easel.new', 'easel.open', 'pin.separate', 'split.separate'];
  // The flexible split view (docs/FLEX-SPLIT.md step 2): a sidebar row dropped on the page.
  const flexSplit = ['split.drop', 'split.swapPanes', 'split.arrange'];
  // M2.10, the ends of the spaces (docs/ARC-SIDEBAR.md): Arc's Library and its Create a Space.
  const arcEnds = ['library.open', 'library.close', 'library.section', 'library.searchHistory', 'archive.remove', 'archive.clear', 'space.menu', 'space.move', 'newSpace.open', 'newSpace.cancel', 'newSpace.create', 'newSpace.theme', 'newSpace.color', 'newSpace.profile'];
  // The theme store, a page of Margin's own (docs/THEME-STORE.md).
  const themeStore = ['themes.open'];
  // A split's pane's site controls, from its menu where its toolbar has no room for their button.
  const narrowPane = ['site.controls'];
  // Ask's panel over the page, the theme's controls and the list of its changes in it (behaviors/ask.ts).
  const askPanel = ['ask.toggle', 'theme.edit', 'theme.changes'];
  // The command bar's New Window (docs/ARC-COMMAND-BAR.md step 6): a Margin window of its own, as ⌘N.
  const commandBar = ['window.new'];
  // Margin's own history (docs/ARC-COMMAND-BAR.md step 7): a history row's ✕, "Delete Suggestion"; View History's list.
  const history = ['palette.forget', 'activity.history'];
  // The hint beside the command bar's field, clicked: what Tab does.
  const scope = ['palette.scope'];
  // Picture in picture (docs/PICTURE-IN-PICTURE.md): the command bar's, for the item in front.
  const pip = ['pip.open'];
  // Reload's button while the page loads (Arc's): Stop.
  const stop = ['nav.stop', 'nav.reloadOrStop'];
  // Margin's own bar over a quick window (ui/quick-bar.ts, docs/LINK-ROUTING.md): its window's buttons, its field, Open
  // in ⟨space⟩ and its menu.
  // The window's own buttons, each theme's (themes README "The window's buttons"): the list's `window.minimise` kept.
  const windowButtons = ['window.minimize'];
  const quickBar = ['quickBar.close', 'quickBar.minimize', 'quickBar.zoom', 'quickBar.copy', 'quickBar.open', 'quickBar.menu', 'quickBar.openIn'];
  // Undo (2026-12-28): the last change of the library, the toast's button; pins, folders and favorites dropped anywhere they can go.
  const undo = ['undo', 'toast.run', 'pin.toTabs', 'pin.moveToSpace', 'folder.moveToSpace', 'favorite.addAt', 'favorite.addPinAt', 'favorite.pinAt', 'favorite.toTabs', 'split.addPin', 'split.addFavorite', 'pin.toTabsAt', 'favorite.toTabsAt', 'split.dropPin', 'split.dropFavorite'];
  // Show Toolbar and Hide Toolbar (2026-12-30, ui/toolbar-shown.ts), in the theme in front.
  const toolbar = ['toolbar.toggle'];
  // A browser's private window (⇧⌘N, 2026-12-29): its row's two, and what the menus open one with.
  const privates = ['private.new', 'private.show', 'private.close', 'private.tab', 'private.pin', 'private.favorite', 'private.archived', 'private.preview'];
  // A new version of Margin that's ready (2026-12-31, ui/updates.ts): the sidebar's card for it.
  const updates = ['update.restart', 'update.settings'];
  assert.deepEqual(Object.keys(ACTIONS).sort(), [...plan, ...updates, ...toolbar, ...privates, ...undo, ...stop, 'palette.run', ...step2, ...step3, ...step4, ...settingsTab, ...spaceThemes, ...firstStart, ...spaceEdits, ...arcQol, ...arcM22, ...arcM23, ...arcM24, ...arcM25, ...arcM26, ...arcM27, ...arcM29, ...arcM210, ...flexSplit, ...arcEnds, ...themeStore, ...narrowPane, ...askPanel, ...commandBar, ...scope, ...history, ...pip, ...windowButtons, ...quickBar].sort());
  assert.ok(isAction('tab.activate'));
  assert.equal(isAction('toString'), false);
  assert.equal(isAction('__proto__'), false);
});

const mock = new MockState();
const ctx = contextFromState(mock.state);

// Its rows: a name, the action, its argument.
for (const [name, action, arg] of ACTION_PAYLOADS as [string, string, unknown][]) {
  test(`action abuse: ${name}`, () => {
    const verdict = checkAction(action, arg, ctx);
    assert.equal(verdict.ok, false);
  });
}

test('good actions pass the checks; refused ones say why', () => {
  const tab = mock.vm.space.today[0].id;
  assert.equal(checkAction('tab.activate', tab, ctx).ok, true);
  assert.equal(checkAction('space.switch', 'work', ctx).ok, true);
  assert.equal(checkAction('folder.toggle', 'personal-f0', ctx).ok, true);
  assert.equal(checkAction('today.clear', undefined, ctx).ok, true);
  assert.equal(checkAction('tab.new', 'studio', ctx).ok, true);
  assert.equal(checkAction('tab.moveToSpace', { tab, space: 'work' }, ctx).ok, true);
  assert.equal(checkAction('archive.restore', 'a1', ctx).ok, true);
  assert.equal(checkAction('tab.close', tab, ctx).ok, true);
  assert.equal(checkAction('tab.close', 999999, ctx).ok, false);
  const evil = checkAction('eval', 'alert(1)', ctx);
  assert.equal(evil.ok, false);
  assert.match((evil as { reason: string }).reason, /unknown action/);
  // (A refused one logged and never run: the runtime's, tests/theme/browser.test.ts.)
});
