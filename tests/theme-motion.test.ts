// Motion advice shared by the theme tools, preview and Share.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { motionAdvice, motionNotes } from '../scripts/theme-motion.ts';
import { builtinThemeSource } from '../scripts/build.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { readTheme } from './theme/package.ts';
import { motionSummary } from '../app/shared/ui/theme-motion.ts';

test('motion: transitions and keyframes of layout properties are noted, with their lines', () => {
  const css = [
    '.a { transition: left 200ms ease; }', // 1
    '.b { transition: opacity 1s, transform 1s, translate 1s; }', // 2
    '.c { transition-property: width, opacity; }', // 3
    '.d { transition: all .2s; }', // 4
    '@keyframes grow { 0% { height: 4px; } 100% { height: 12px; margin-left: 2px; } }', // 5
    '@keyframes fade { from { opacity: 0; } to { opacity: 1; transform: scale(1.1); } }', // 6
    '/* .e { transition: top 1s; } */', // 7: a comment
    '.f { transition: background-color .2s, box-shadow .2s; }', // 8: paints, doesn't lay out
  ].join('\n');
  assert.deepEqual(motionNotes(css).map((n) => [n.line, n.what, n.property]), [
    [1, 'transition', 'left'],
    [3, 'transition', 'width'],
    [4, 'transition', 'all'],
    [5, 'animation', 'height'],
    [5, 'animation', 'margin-left'],
    [8, 'transition', 'box-shadow'],
  ]);
  assert.match(motionAdvice(motionNotes(css))[0], /^ {2}theme\.css:1: a transition of `left`: .*`transform`/);
});

test('motion: the built-in themes animate layout only where it\'s deliberate', () => {
  const notes = (css: string) => motionNotes(css).filter(n => n.reason === 'layout');
  // (Arcadia's card edge used to follow the sidebar by its left side; with Margin's own window the sidebar stays docked.)
  for (const id of PACKAGE_THEMES) assert.deepEqual(notes(builtinThemeSource(id)), [], id);
  assert.deepEqual(notes(readTheme().css), [], 'nor the theme kit\'s example');
});

test('motion: list timing, nested hovers, keyframes, delayed fills and continuous effects', () => {
  const css = [
    '/* transition: width 1s; */',
    '.row { transition: 100ms cubic-bezier(.1,0,.2,1) background-color 20ms, transform 1s; }',
    '@media (hover: hover) { .row { &:hover { transition: transform .2s 40ms; } } }',
    'button:hover { animation: pop 80ms steps(4, start) .4s; }',
    '.shade { transition-property: opacity, backdrop-filter; }',
    'a { transition-delay: 0s, 2ms; }',
    '.spin { animation: 1s linear infinite turn, appear 2s; }',
    '.caption { animation-iteration-count: infinite; }',
    '@keyframes change { 0% {box-shadow: none} 50% {filter: blur(2px)} to {box-shadow: none} }',
    '.x { transition: 2s ease; }',
    '@media (hover:hover) { .slide { transition: transform 100ms 10ms; } }',
  ].join('\r\n');
  const notes = motionNotes(css);
  assert.deepEqual(notes.map(n => [n.line, n.reason, n.property]), [
    [2, 'delay', 'transition-delay'], [3, 'delay', 'transition-delay'], [4, 'delay', 'animation-delay'],
    [5, 'paint', 'backdrop-filter'], [6, 'delay', 'transition-delay'], [7, 'loop', 'infinite'],
    [8, 'loop', 'infinite'], [9, 'paint', 'box-shadow'], [9, 'paint', 'filter'], [10, 'layout', 'all'],
  ]);
  assert.match(motionSummary(css), /delayed feedback.*looping animations.*line 2/);
  assert.ok(motionAdvice(notes).every(line => /theme\.css:\d+:/.test(line)));
});

test('motion: no false warnings for strings, static effects, finite icons or immediate transitions', () => {
  const css = [
    '.row { content: "transition: width 2s"; box-shadow: 0 3px 7px; filter: blur(2px); }',
    '.row:hover { transition: background .2s 0ms, transform 500ms -30ms; animation: bounce 1s ease; }',
    '.row { transition: all 0s; animation: none; transition-property: color, transform; }',
    '.icon { transition: opacity var(--duration, 80ms), transform 100ms steps(2, start); }',
    '.gesture.done { transition: opacity 200ms ease 160ms, translate 300ms ease; }',
    '/* .other:hover { transition-delay: 1s; } */',
    '@media (prefers-reduced-motion: reduce) { .x { animation: none !important; transition: none } }',
  ].join('\n');
  assert.deepEqual(motionNotes(css), []);
  assert.equal(motionSummary(css), '');
});
