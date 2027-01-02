// How a branch gets into main (scripts/merge-gate.mts): always its pull request and main's merge queue, `CI result`
// green; whether the change reaches the Mac (its jobs run) or not (Windows-only, documentation, the website).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeGate } from '../scripts/merge-gate.mts';
import { plan } from '../scripts/ci-plan.mts';

test('every branch: its pull request and the merge queue', () => {
  for (const files of [['README.md'], ['app/shared/core/src/session/quit.rs'], []]) assert.equal(mergeGate(files).gate, 'queue', String(files));
});

test('windows-only and its docs: no mac job', () => {
  assert.equal(mergeGate(['app/platforms/windows/src/hosted/win32.rs', 'app/platforms/windows/Cargo.toml']).mac, false);
  assert.equal(mergeGate(['app/platforms/windows/src/hosting/apps.rs', 'docs/windows/UNVERIFIED.md', 'DECISIONS.md']).mac, false);
  assert.equal(mergeGate(['docs/HOSTED-WINDOWS-CHROMIUM.md']).mac, false);
  assert.equal(mergeGate(['README.md', 'docs/HOST-ENGINE-CORE.md']).mac, false, 'documentation only');
  assert.equal(mergeGate(['decisions/2026-12-04-one-wait-rule.md', 'decisions/follow-ups.md']).mac, false, 'a decision recorded');
});

test('the website alone: no mac job, and none of CI’s others', () => {
  const site = ['website/site/src/pages/index.astro', 'website/site/public/hero.mp4', 'website/site/package-lock.json', 'website/site/README.md'];
  assert.deepEqual(mergeGate(site), { gate: 'queue', mac: false, reasons: ['the website only: no Mac job'] });
  const { themes, browsers, browsers_linux, ...jobs } = plan(site);
  assert.deepEqual([...new Set(Object.values(jobs)), themes.files.length, browsers.include.length, browsers_linux.include.length], [false, 0, 0, 0]);
  assert.equal(mergeGate([...site, 'extension/background.ts']).mac, true);
  assert.equal(mergeGate(['website/other/x.ts']).mac, true, 'not the site');
});

test('the lock file with a windows-only change: CI; with the workspace changed or no windows code: the gate', () => {
  assert.equal(mergeGate(['app/platforms/windows/Cargo.toml', 'Cargo.lock']).mac, false);
  assert.equal(mergeGate(['app/platforms/windows/Cargo.toml', 'Cargo.lock', 'Cargo.toml']).mac, true);
  assert.equal(mergeGate(['Cargo.lock']).mac, true);
});

test('anything that can reach the mac: the gate, each such file said', () => {
  for (const f of [
    'app/shared/core/src/session/quit.rs',
    'app/shared/ui/quit-prompt.ts',
    'app/engines/chromium/src/lib.rs',
    'app/platforms/macos/shell/HostEngine.swift',
    'extension/background.ts',
    'scripts/build.ts',
    'tests/theme/arcadia.test.ts',
    '.github/workflows/ci.yml',
    'package.json',
    'Cargo.toml',
    'xcode/make-xcode.sh',
    'tools/app-tests/run.sh',
  ]) {
    const g = mergeGate(['app/platforms/windows/src/main.rs', f]);
    assert.equal(g.mac, true, f);
    assert.deepEqual(g.reasons, [`${f}: can reach the Mac`], f);
  }
});

test('nothing changed: the gate, to be safe', () => {
  assert.equal(mergeGate([]).mac, true);
  assert.equal(mergeGate(['', '  ']).mac, true);
});

test('a look-alike path outside the windows folder: the gate', () => {
  assert.equal(mergeGate(['app/platforms/windows-old/x.rs']).mac, true);
  assert.equal(mergeGate(['docs/windows.png']).mac, true, 'not markdown, not under docs/windows/');
  assert.equal(mergeGate(['app/shared/core/README.md']).mac, true, 'a README inside the code folders: not root documentation');
});
