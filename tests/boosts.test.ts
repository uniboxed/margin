import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boostCss, boosts, boostSite, initialBoost, fonts } from '../extension/shared/boosts.ts';
import { extent, shape, easelLink, markdownLink } from '../app/shared/ui/easel-art.ts';

test('every Boost face round trips through the fixed local presets', () => {
  for (const [font, family] of Object.entries(fonts)) {
    const saved = { ...initialBoost('example.org'), font };
    const value = boosts([JSON.stringify(saved)]).get(saved.site);
    assert.deepEqual(value, saved);
    if (family) assert.ok(boostCss(value).includes('font-family:' + family + '!important'));
    else assert.equal(boostCss(value), '');
  }
});

test('Boosts use canonical HTTP(S) hostnames and only fixed presets', () => {
  assert.equal(boostSite('https://Example.org:8080/article?a=1#notes'), 'example.org');
  assert.equal(boostSite('file:///article'), '');
  assert.equal(boostSite('about:blank'), '');
  const b = initialBoost('example.org');
  const bad = ['broken', null, {}, ...[
    { site: 'example.org/path' }, { site: '*.example.org' }, { size: '100%;}' }, { tone: 'toString' },
    { font: '__proto__' }, { font: ['Sans'] }, { hideImages: 1 }, { still: 'true' }, { enabled: 1 },
  ].map(change => JSON.stringify({ ...b, ...change }))];
  assert.equal(boosts(bad).size, 0);
  const css = boostCss(boosts([...bad, JSON.stringify({ ...b, font: 'Serif', size: 125, still: true })]).get(b.site));
  assert.match(css, /Georgia/);
  assert.match(css, /zoom:125%/);
  assert.match(css, /animation:none/);
  assert.equal(boostCss({ ...b, enabled: false, tone: 'Warm' }), '');
  assert.equal(boostCss(b), '');
});

test('Easel shapes keep their endpoint and the export includes negative and offset coordinates', () => {
  assert.deepEqual(shape('arrow', -70, 90).slice(0, 4), [0, 0, -70, 90]);
  for (const tool of ['box', 'oval'] as const) {
    const points = shape(tool, -250, -40);
    assert.deepEqual(points.slice(-2), points.slice(0, 2));
    assert.deepEqual(extent([
      { kind: 'ink', x: 30, y: 10, color: 0, points },
      { kind: 'image', src: '', x: 50, y: 60, color: 0, w: 100, h: 80 },
    ]), { left: -220, top: -30, right: 150, bottom: 140 });
  }
});

test('tab links quote embedded Markdown and ignore private or unsupported addresses', () => {
  assert.equal(easelLink('https://user@example.org/'), null);
  assert.equal(easelLink('file:///page'), null);
  assert.equal(markdownLink('A [link]\n*one*', 'https://a.example/(b)'), '[A \\[link\\] \\*one\\*](https://a.example/%28b%29)');
});
