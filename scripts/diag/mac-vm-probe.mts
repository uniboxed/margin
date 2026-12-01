// A one-off probe of what GitHub's virtual Mac tells the browsers (ci/mac-vm-diagnostics; not for main):
// the media features Margin's themes follow, and how often a frame is drawn, in Chromium and WebKit as the theme
// tests launch them (headless, a fresh context).
import { chromium, webkit } from 'playwright';

const FEATURES = [
  '(prefers-reduced-motion: reduce)',
  '(prefers-reduced-transparency: reduce)',
  '(prefers-contrast: more)',
  '(prefers-color-scheme: dark)',
  '(forced-colors: active)',
];

async function probe(page) {
  return page.evaluate(async (features) => {
    const media = Object.fromEntries(features.map((q) => [q, matchMedia(q).media === 'not all' ? 'unsupported' : matchMedia(q).matches]));
    const gaps = [];
    await new Promise((resolve) => {
      let last = 0;
      const start = performance.now();
      const step = (t) => {
        if (last) gaps.push(t - last);
        last = t;
        if (t - start < 2000) requestAnimationFrame(step); else resolve(null);
      };
      requestAnimationFrame(step);
    });
    gaps.sort((a, b) => a - b);
    const at = (p) => Math.round(gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] * 10) / 10;
    // A 300 ms CSS transition: is it still running two frames in?
    const el = document.body.appendChild(document.createElement('div'));
    el.style.cssText = 'width:10px;height:10px;opacity:0;transition:opacity 300ms linear';
    el.getBoundingClientRect();
    el.style.opacity = '1';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const running = el.getAnimations().length;
    return { media, frames: gaps.length + 1, p50: at(0.5), p95: at(0.95), max: at(1), transitionRunningAfter2Frames: running };
  }, FEATURES);
}

for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  let browser;
  try {
    browser = await engine.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
    console.log(name, 'default context', JSON.stringify(await probe(page)));
    await page.emulateMedia({ reducedMotion: null });
    console.log(name, 'after emulateMedia({ reducedMotion: null })', JSON.stringify(await probe(page)));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    console.log(name, "after emulateMedia({ reducedMotion: 'no-preference' })", JSON.stringify(await probe(page)));
    await context.close();
  } catch (e) {
    console.log(name, 'probe failed:', String(e).split('\n')[0]);
  } finally {
    await browser?.close();
  }
}
