// A theme's rules filed under what they're about (ui/subject-css.ts): the last `:is()` of a selector written out, and only
// where the rule stays the same rule: each choice as strong as the others, nothing in it an engine might not know.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subjectsCss } from '../app/shared/ui/subject-css.ts';
import { sanitizeCss } from '../app/shared/ui/sanitize.ts';
import { themePackage } from '../scripts/build.ts';

const same = (css: string) => assert.equal(subjectsCss(css), css);
const becomes = (css: string, to: string) => { assert.equal(subjectsCss(css), to); same(to); };

test('the last part\'s choices written out, what stands beside them kept', () => {
  becomes('.list :is(.tab, .pin){color:red}', '.list .tab,.list .pin{color:red}');
  becomes('.a,.list>:is(.tab,.pin):not(.busy):hover::before{color:red}.b{}', '.a,.list>.tab:not(.busy):hover::before,.list>.pin:not(.busy):hover::before{color:red}.b{}');
  becomes('@media (min-width:1px){.x :hover:is(a,b){top:0}}', '@media (min-width:1px){.x a:hover,.x b:hover{top:0}}');
  same('.x :is([m-a="1,2"],.b:is(.c,.d)){top:0}');
  becomes('.x :is(.tab){top:0}', '.x .tab{top:0}');
});

test('left as it is where it wouldn\'t be the same rule, or gains nothing', () => {
  same('.list :is(.tab,m-pane){top:0}'); // (not as strong as each other: both count as the strongest in it)
  same('.list :is(.tab,.pin.open){top:0}');
  same('.list :is(.a .b,.c .d){top:0}'); // (the first's `.a` may be anywhere above, `.list` or not)
  same('.list :is(:hover,:focus){top:0}'); // (filed under nothing either way)
  same('.list :is(.a,.b:-moz-odd){top:0}'); // (not known to an engine: it would take `.a` with it)
  same('.list .tab:is(.a,.b){top:0}'); // (filed under `.tab`)
  same(':is(.a,.b) .tab{top:0}');
  same('.list :where(.a,.b){top:0}');
  same('.a{content:":is(.b,.c){";--x: :is(.b)}');
  same('.a{&:is(.b,.c){top:0}}');
});

test('of a built-in theme: no rule more or fewer, nothing but selectors changed, and fewer left without a name', () => {
  const bodies = (css: string) => {
    let out = '', from = 0;
    for (const { 0: c, index: i } of css.matchAll(/"(?:[^"\\]|\\.)*"|[{};]/gs)) {
      if (c.length > 1) continue;
      const part = css.slice(from, i + 1);
      out += c === '{' && part[0] !== '@' ? '{' : part;
      from = i + 1;
    }
    return out;
  };
  const unfiled = (css: string) => css.match(/(?<=[\s>+~,{}]):is\([^{}]*?\)(?=[,{])/g)?.length ?? 0;
  for (const id of ['arcadia', 'gray']) {
    const { css, files } = themePackage(id), clean = sanitizeCss(css, { files: Object.keys(files) }).css, out = subjectsCss(clean);
    assert.equal(bodies(out), bodies(clean), id);
    assert.ok(unfiled(out) < unfiled(clean) * 0.75, `${id}: ${unfiled(out)} of ${unfiled(clean)}`);
    assert.ok(out.length < clean.length * 1.05, `${id}: ${out.length} from ${clean.length}`);
  }
});
