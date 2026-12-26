// Whether a tab can go back and forward (extension/shared/tab-history.ts), against a stand-in browser that knows: many
// tabs walked at random over a few sites, each page saying what a real one can see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { historySeen, historyStep, type HistoryEnds, type HistorySeen, type TabHistory } from '../extension/shared/tab-history.ts';

type Entry = { key: string, site: string };
class Browser {
  list: Entry[] = [];
  at = -1;
  n = 0;
  most: number;
  constructor(most: number) { this.most = most; }
  push(site: string) {
    this.list = [...this.list.slice(0, this.at + 1), { key: 'k' + this.n++, site }].slice(-this.most);
    this.at = this.list.length - 1;
    return this.see('push');
  }
  replace(site: string) {
    const old = this.list[this.at];
    this.list[this.at] = { key: old.site === site ? old.key : 'k' + this.n++, site };
    return this.see('replace');
  }
  go(by: number) { this.at += by; return this.see('traverse'); }
  see(type: HistorySeen['type']): HistorySeen {
    const { site, key } = this.list[this.at];
    let from = this.at, to = this.at;
    while (from > 0 && this.list[from - 1].site === site) from--;
    while (to < this.list.length - 1 && this.list[to + 1].site === site) to++;
    return { key, length: this.list.length, index: this.at - from, entries: to - from + 1, type };
  }
  get ends() { return { back: this.at > 0, forward: this.at < this.list.length - 1 }; }
}
// The same numbers each run.
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const ends = ({ back, forward }: HistoryEnds) => ({ back, forward });

test('a tab followed from its start: always known, and right', () => {
  for (let run = 0; run < 300; run++) {
    const next = random(run + 1), full = run % 10 === 0, tab = new Browser(full ? 50 : 100);
    let seen = tab.push('a'), was: TabHistory & HistoryEnds = historyStep(null, seen);
    for (let step = 0; step < (full ? 500 : 80); step++) {
      const site = 'abc'[Math.floor(next() * 3)], r = next();
      if (r < 0.4) seen = tab.push(site);
      else if (r < 0.5) seen = tab.replace(site);
      else if (r < 0.55) seen = tab.see('reload');
      else if (r < 0.6) seen = tab.see(null);
      else {
        const by = Math.round(next() * 4) - 2;
        if (!by || tab.at + by < 0 || tab.at + by >= tab.list.length) continue;
        seen = tab.go(by);
      }
      assert.ok(historySeen(seen));
      was = historyStep(was, seen);
      const is = tab.ends;
      for (const side of ['back', 'forward'] as const) if (tab.list.length < 50 || was[side] != null) assert.equal(was[side], is[side], `${side}, run ${run}, step ${step}: ${JSON.stringify(seen)}`);
    }
  }
});

test('a tab first met midway, and one with pages that say nothing: never wrong, known again at the next page gone to', () => {
  let known = 0, all = 0;
  for (let run = 0; run < 300; run++) {
    const next = random(run + 7), full = run % 10 === 0, tab = new Browser(full ? 50 : 100);
    for (let i = 0; i < 5; i++) tab.push('abc'[Math.floor(next() * 3)]);
    if (run % 2) tab.go(-2);
    let was: (TabHistory & HistoryEnds) | null = null;
    for (let step = 0; step < (full ? 500 : 60); step++) {
      const quiet = next() < 0.2, site = quiet ? 'pdf' : 'abc'[Math.floor(next() * 3)], r = next();
      let seen: HistorySeen;
      if (r < 0.45) seen = tab.push(site);
      else {
        const by = next() < 0.6 ? -1 : 1;
        if (tab.at + by < 0 || tab.at + by >= tab.list.length) continue;
        seen = tab.go(by);
      }
      if (tab.list[tab.at].site === 'pdf') continue;
      was = historyStep(was, seen);
      const is = tab.ends;
      for (const side of ['back', 'forward'] as const) {
        all++;
        if (was[side] != null) { known++; assert.equal(was[side], is[side], `run ${run}, step ${step}, ${side}: ${JSON.stringify(seen)}`); }
      }
      if (seen.type === 'push') assert.notEqual(was.back ?? was.forward, null);
    }
  }
  assert.ok(known / all > 0.85, `known ${known} of ${all}`);
});

test('a frame gone somewhere is an entry of the tab\'s: back there is; gone back over, not known', () => {
  const page = (length: number, type: HistorySeen['type'] = null): HistorySeen => ({ key: 'k', length, index: 0, entries: 1, type });
  let was = historyStep(null, page(1, 'push'));
  assert.deepEqual(ends(was), { back: false, forward: false });
  was = historyStep(was, page(2));
  assert.deepEqual(ends(was), { back: true, forward: false });
  was = historyStep(was, page(2));
  assert.deepEqual(ends(was), { back: null, forward: null });
  was = historyStep(was, { key: 'n', length: 3, index: 0, entries: 1, type: 'push' });
  assert.equal(was.forward, false);
  was = historyStep(was, page(3, 'traverse'));
  assert.deepEqual(ends(was), { back: null, forward: true });
});
