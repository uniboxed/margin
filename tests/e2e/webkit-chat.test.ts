// Exercise the standalone tab function in WebKit on Mac. The Chromium hosted test
// covers the extension transport. This fixture makes no requests to real sites.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { chatExcerpt } from '../../extension/background/chat-excerpt.ts';

test('Ask reads the requested page without editors or form contents in WebKit', {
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
    const read = () => tab.evaluate('window.readExcerpt(location.href)');
    assert.equal(await tab.evaluate('window.readExcerpt(location.href + "#elsewhere")'), null);
    assert.equal(await read(), 'Plan for Tuesday');
    await tab.locator('#editor').focus();
    await tab.locator('#editor').fill('Revised draft');
    assert.equal(await read(), 'Plan for Tuesday');
    await tab.locator('#form').focus();
    assert.equal(await read(), 'Plan for Tuesday');
    await tab.evaluate(() => { document.querySelector('main')!.setAttribute('contenteditable', 'true'); });
    assert.equal(await read(), null);
  } finally {
    await browser.close();
  }
});
