// Exercise the standalone tab function in WebKit on Mac. The Chromium hosted test
// covers the extension transport. This fixture makes no requests to real sites.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { chatExcerpt } from '../../extension/background/chat-excerpt.ts';

test('Smart Intelligence reads only the requested page or focused editor in WebKit', {
  skip: process.platform !== 'darwin',
}, async () => {
  const browser = await webkit.launch();
  try {
    const tab = await browser.newPage();
    await tab.setContent(`<main><p>Plan for Tuesday</p>
      <div hidden>hidden</div><span data-private>private</span>
      <div contenteditable="true" id="editor"><p>Original draft</p></div>
      <form><div contenteditable="true" id="form">Secret</div></form></main>`);
    await tab.addScriptTag({ content: 'window.readExcerpt = ' + chatExcerpt.toString() });
    const compare = async (mode: 'editor' | 'page', key?: string) => {
      return tab.evaluate(({ mode, key }) => {
        const read = (window as unknown as { readExcerpt: typeof chatExcerpt }).readExcerpt;
        return read(location.href, true, mode, key) as { text: string, identity: string } | null;
      }, { mode, key });
    };
    assert.equal(await tab.evaluate('window.readExcerpt(location.href, false)'), null);
    assert.equal(await compare('editor'), null);
    const page = await compare('page');
    assert.equal(page?.text, 'Plan for Tuesday');
    await tab.locator('#editor').focus();
    const draft = await compare('editor');
    assert.equal(draft?.text, 'Original draft');
    assert.match(draft!.identity, /^[0-9a-f]{32}$/);
    await tab.locator('#editor').fill('Revised draft');
    assert.deepEqual(await compare('editor', draft!.identity), { ...draft, text: 'Revised draft' });
    assert.deepEqual(await compare('page', page!.identity), page);
    await tab.locator('#form').focus();
    assert.equal(await compare('editor'), null);
    await tab.evaluate(() => {
      const main = document.querySelector('main')!;
      main.replaceWith(main.cloneNode(true));
    });
    assert.equal(await compare('page', page!.identity), null);
  } finally {
    await browser.close();
  }
});
