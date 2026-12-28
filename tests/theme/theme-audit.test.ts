// The audit of a theme's surfaces (scripts/theme-audit.ts) finds what it says it finds, and says nothing of what's right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { absent } from './engines.ts';
import { audit } from '../../scripts/theme-audit.ts';

const PAGE = `<!doctype html><style>
  body { margin: 0; background: #fff; color: #111; font: 14px/20px Arial, sans-serif; }
  div, button { position: absolute; margin: 0; padding: 0; border: 0; font: inherit; background: none; color: inherit; white-space: nowrap; }
</style>
<div class="good" style="left:20px;top:10px">Strong words</div>
<div class="weak" style="left:20px;top:40px;color:#aaa">Weak words</div>
<div class="faded" style="left:20px;top:70px;opacity:.3">Faded words</div>
<div style="left:20px;top:100px;width:200px;height:30px;background:#222"><span class="dark" style="color:#444">Dark on dark</span></div>
<div class="cut" style="left:20px;top:140px;width:50px;overflow:hidden">Cut off with nothing to say so</div>
<div class="dots" style="left:20px;top:170px;width:50px;overflow:hidden;text-overflow:ellipsis">Cut off with three dots</div>
<div class="under" style="left:20px;top:200px">One line of words</div><div class="over" style="left:40px;top:204px">Another over it</div>
<div class="out" style="left:560px;top:230px">Past the edge of the window</div>
<button class="fine" style="left:300px;top:10px;width:80px;height:28px">Fine</button>
<button class="tiny" style="left:300px;top:50px;width:30px;height:10px" aria-label="Tiny"></button>
<button class="nameless" style="left:300px;top:80px;width:30px;height:30px"></button>
<button class="hidden-under" style="left:300px;top:120px;width:60px;height:28px">Under</button><div class="lid" style="left:300px;top:120px;width:60px;height:28px"></div>
<button class="off" style="left:300px;top:160px;width:80px;height:28px;color:#999" disabled>Off</button>`;

test('the audit finds weak, cut, crossed and covered things, and nothing else', { skip: absent(webkit) }, async () => {
  const browser = await webkit.launch({ headless: true });
  try {
    const [page, helper] = [await browser.newPage({ viewport: { width: 640, height: 300 } }), await browser.newPage()];
    await page.setContent(PAGE);
    const found = (await audit(page, helper, null)).map((f) => `${f.what}: ${f.path.split('.').pop()}`).sort();
    assert.deepEqual(found, [
      'covered: hidden-under', 'cut off at the side: cut', 'no name for a screen reader: nameless', 'past the window\'s edge: out',
      'small to hit: tiny', 'weak words: dark', 'weak words: faded', 'weak words: weak', 'words over words: under',
    ]);
    assert.equal(await page.locator('[data-audit]').count(), 0, 'its own style is gone again');
  } finally { await browser.close(); }
});
