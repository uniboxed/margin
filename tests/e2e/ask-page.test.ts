import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { palette, reference } from '../../app/shared/ui/ask/reference.ts';
import { askPage, type PageJob, type PageResult } from '../../extension/background/ask-page.ts';

for (const engine of [chromium, ...(process.platform === 'darwin' ? [webkit] : [])]) {
  test(engine.name() + ' turns a local image into a reviewable reference without uploading it', async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      const requests: string[] = [];
      page.on('request', req => requests.push(req.url()));
      await page.addScriptTag({ content: palette.toString() + '\n' + reference.toString() });
      const words = await page.evaluate(async () => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 60;
        const pen = canvas.getContext('2d')!;
        pen.fillStyle = '#004466';
        pen.fillRect(0, 0, 60, 60);
        pen.fillStyle = '#ffcc00';
        pen.fillRect(0, 0, 60, 20);
        const blob = await new Promise<Blob>(done => canvas.toBlob(b => done(b!), 'image/png'));
        return (window as any).reference(new File([blob], 'my-private-name.png', { type: blob.type }));
      });
      assert.match(words, /#004466 #ffcc00/);
      assert.match(words, /#ffcc00 #ffcc00 #ffcc00 \/ #004466/);
      assert.doesNotMatch(words, /private|base64|data:/);
      assert.deepEqual(requests, []);
    } finally {
      await browser.close();
    }
  });

  test(engine.name() + ' checks page references, reads excerpts and changes only the reviewed control', async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      const address = 'https://store.example/plan';
      const run = (job: PageJob): Promise<PageResult> => page.evaluate(([address, job]) =>
        (window as any).requestPage(address, job), [address, job] as const);
      await page.route('**/*', r => r.fulfill({ contentType: 'text/html', body: `
        <main><h1>Options</h1><p>Before <b>Annual</b> after</p>
        <p aria-hidden="true">Secret</p><p data-private>Secret</p><div contenteditable>Secret</div>
        <div style="opacity:0"><p>Secret</p></div><form><p>Secret</p></form>
        <table><tr><th>Option</th><th>Cost</th></tr><tr><td>Weekend</td><td>$10</td></tr></table>
        <input aria-label="Filter" type="search"><textarea aria-label="Notes">Secret</textarea>
        <select aria-label="Seats"><option>Two</option><option>Four</option></select>
        <details><summary>Terms</summary>Renewal</details>
        <a href="/next">Next</a> <a href="https://bad.example/">Across</a>
        <button type="submit">Send</button><div style="height:2000px"></div></main>` }));
      const inject = () => page.addScriptTag({ content: 'window.requestPage = ' + askPage.toString() });
      await page.goto(address);
      await inject();
      const first = await run({ mode: 'text' });
      assert.doesNotMatch(first.text, /Secret/);
      assert.ok(first.documentToken);
      assert.equal((await run({ mode: 'table', documentToken: first.documentToken })).documentToken, first.documentToken);
      assert.equal((await run({ mode: 'outline' })).text, 'Options');
      assert.match((await run({ mode: 'table' })).text, /row 2 cell 2 \$10/);
      await page.evaluate(() => {
        const text = document.querySelector('b')!.firstChild!;
        getSelection()!.setBaseAndExtent(text, 1, text, 4);
      });
      assert.equal((await run({ mode: 'selection' })).text, 'nnu');
      assert.ok((await run({ mode: 'picture' })).error);
      let view = await run({ mode: 'controls' });
      assert.doesNotMatch(view.text, /Across|Secret|Send|Notes/);
      assert.match(view.text, /r1 fill/);
      assert.match(view.text, /r2 choose/);
      assert.match(view.text, /r3 press/);
      const fill = { mode: 'act', op: 'fill', view: view.view, ref: 'r1', value: 'flowers' } as const;
      await page.evaluate(() => { const e = document.querySelector('input')!; e.replaceWith(e.cloneNode()); });
      assert.ok((await run(fill)).error, 'detached node refused');
      assert.equal(await page.locator('input').inputValue(), '');
      view = await run({ mode: 'controls' });
      assert.match((await run({ ...fill, view: view.view })).text, /entered/);
      assert.equal(await page.locator('input').inputValue(), 'flowers');
      assert.ok((await run({ ...fill, view: view.view })).error, 'one use');
      view = await run({ mode: 'controls' });
      await page.evaluate(() => { document.querySelectorAll('option')[1].value = 'private value'; });
      assert.ok((await run({ mode: 'act', op: 'choose', view: view.view, ref: 'r1', value: 'Four' })).error);
      view = await run({ mode: 'controls' });
      assert.doesNotMatch(JSON.stringify(view), /private value/);
      assert.match((await run({ mode: 'act', op: 'choose', view: view.view, ref: 'r1', value: 'Four' })).text, /selected/);
      assert.equal(await page.locator('select').inputValue(), 'private value');
      view = await run({ mode: 'controls' });
      assert.match((await run({ mode: 'act', op: 'press', view: view.view, ref: 'r2' })).text, /Expanded/);
      view = await run({ mode: 'controls' });
      await page.evaluate(() => { document.querySelector('a')!.href = '/changed'; });
      assert.ok((await run({ mode: 'act', op: 'press', view: view.view, ref: 'r3' })).error);
      view = await run({ mode: 'controls' });
      assert.match((await run({ mode: 'act', op: 'down', view: view.view })).text, /Scrolled/);
      await page.reload();
      await inject();
      // Chromium may restore the scroll offset. Exercise a real control in view.
      await page.evaluate(() => scrollTo(0, 0));
      view = await run({ mode: 'controls' });
      assert.match(view.text, /r1 fill/);
      await page.reload();
      await inject();
      assert.ok((await run({ ...fill, view: view.view })).error, 'same URL, new document');
      assert.ok((await run({ mode: 'text', documentToken: first.documentToken })).error, 'old read cannot cross reload');
      await page.evaluate(() => {
        const label = document.createElement('label');
        label.innerHTML = 'Search <span data-private>Secret</span><input type="search">';
        document.body.prepend(label);
        scrollTo(0, 0);
      });
      const changed = await run({ mode: 'controls' });
      assert.match(changed.text, /Search/);
      assert.doesNotMatch(changed.text, /Secret/);
      await page.evaluate(() => { document.querySelector('input')!.type = 'password'; });
      for (const mode of ['text','controls','selection','picture','table'] as const) assert.ok((await run({ mode })).error);
      await page.goto('https://mybank.example/plan');
      await inject();
      assert.ok(await page.evaluate(() => (window as any).requestPage(location.href, { mode: 'text' }).error));
    } finally {
      await browser.close();
    }
  });
}
