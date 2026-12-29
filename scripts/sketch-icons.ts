// The icons drawn by hand (app/shared/ui/themes/blank/icons/sketch.svg), one of the sets a made theme can have: the plain
// set's own shapes (packages.ts ICON_SETS) gone over again with a hand that isn't quite steady: every line leans a little,
// runs past its corner, and is gone over once more. The same picture each time it's run.
//   node scripts/sketch-icons.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { webkit } from 'playwright';
import { ICON_SETS } from '../app/shared/ui/themes/packages.ts';

const THEMES = new URL('../app/shared/ui/themes/', import.meta.url);
const plain = readFileSync(new URL(`${ICON_SETS.plain}/icons/icons.svg`, THEMES), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const browser = await webkit.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.setContent(plain);
  const icons = await page.evaluate(() => {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const n = (x: number) => String(Math.round(x * 10) / 10);
    const out: [string, string][] = [];
    for (const g of document.querySelectorAll('svg > g')) {
      const drawn: string[] = [];
      for (const el of g.querySelectorAll<SVGGeometryElement>('path, rect, circle, ellipse, line, polyline, polygon')) {
        const filled = el.getAttribute('fill') === 'currentColor' || (el.getAttribute('stroke') === 'none' && el.getAttribute('fill') !== 'none');
        // (Each run of the pen by itself: a path's own subpaths.)
        const d = el.tagName === 'path' ? el.getAttribute('d')! : null;
        const parts = d ? d.split(/(?=[Mm])/).filter((x) => x.trim()) : [null];
        const whole = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        let before = '';
        for (const part of parts) {
          let shape: SVGGeometryElement = el, from = 0;
          if (part !== null) {
            whole.setAttribute('d', before + part);
            document.querySelector('svg')!.append(whole);
            const skip = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            skip.setAttribute('d', before || 'M0 0');
            from = before ? skip.getTotalLength() : 0;
            before += part;
            shape = whole;
          }
          const length = shape.getTotalLength() - from;
          if (length < 0.2) { const p = shape.getPointAtLength(from); drawn.push(`<circle fill="currentColor" stroke="none" cx="${n(p.x * 2)}" cy="${n(p.y * 2)}" r="1.5"/>`); continue; }
          const pass = (amount: number, width: number) => {
            const steps = Math.max(2, Math.min(18, Math.round(length / 2.1)));
            const [dx, dy, wx, wy] = [random() * amount, random() * amount, random() * 6, random() * 6];
            const closed = Math.hypot(shape.getPointAtLength(from + 0.01).x - shape.getPointAtLength(from + length - 0.01).x, shape.getPointAtLength(from + 0.01).y - shape.getPointAtLength(from + length - 0.01).y) < 0.3;
            const points = Array.from({ length: steps + 1 }, (_, i) => {
              const p = shape.getPointAtLength(from + (length * i) / steps), lean = Math.sin((i / steps) * 5 + wx) * amount * 0.5, side = Math.cos((i / steps) * 4 + wy) * amount * 0.5;
              return [p.x * 2 + dx + lean + random() * amount * 0.35, p.y * 2 + dy + side + random() * amount * 0.35];
            });
            // (A closed one doesn't quite meet where it began, and runs a little past it.)
            if (closed && !filled) points.push([points[1][0] * 0.6 + points[0][0] * 0.4 + 0.5, points[1][1] * 0.6 + points[0][1] * 0.4 - 0.4]);
            let path = `M${n(points[0][0])} ${n(points[0][1])}`;
            for (let i = 1; i < points.length - 1; i++) path += `Q${n(points[i][0])} ${n(points[i][1])} ${n((points[i][0] + points[i + 1][0]) / 2)} ${n((points[i][1] + points[i + 1][1]) / 2)}`;
            path += `L${n(points.at(-1)![0])} ${n(points.at(-1)![1])}`;
            return filled ? `<path fill="currentColor" stroke="none" d="${path}z"/>` : `<path fill="none" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" d="${path}"/>`;
          };
          drawn.push(pass(0.7, 2.1));
          if (!filled && length > 5) drawn.push(pass(1.5, 0.9));
        }
        whole.remove();
      }
      out.push([g.id, drawn.join('')]);
    }
    return out;
  });
  const file = new URL('blank/icons/sketch.svg', THEMES);
  writeFileSync(file, `<!-- Drawn for Margin: ${ICON_SETS.plain}'s icons gone over by hand (scripts/sketch-icons.ts makes this). One icon a line, by Margin's names for them (scripts/build.ts withIcons). -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">\n${icons.map(([id, body]) => `<g id="${id}">${body}</g>`).join('\n')}\n</svg>\n`);
  console.log(`${icons.length} icons in ${file.pathname}`);
} finally { await browser.close(); }
