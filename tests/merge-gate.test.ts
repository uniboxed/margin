// Which check a branch needs before main (scripts/merge-gate.mts): GitHub's CI on its pull request for a change that
// can't reach the Mac (Windows-only, documentation), the Mac's own gate for everything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeGate } from '../scripts/merge-gate.mts';

test('windows-only and its docs: the pull request\'s CI', () => {
  assert.equal(mergeGate(['app/platforms/windows/src/hosted/win32.rs', 'app/platforms/windows/Cargo.toml']).gate, 'ci');
  assert.equal(mergeGate(['app/platforms/windows/src/hosting/apps.rs', 'docs/windows/UNVERIFIED.md', 'DECISIONS.md']).gate, 'ci');
  assert.equal(mergeGate(['docs/HOSTED-WINDOWS-CHROMIUM.md']).gate, 'ci');
  assert.equal(mergeGate(['README.md', 'docs/HOST-ENGINE-CORE.md']).gate, 'ci', 'documentation only');
});

test('the lock file with a windows-only change: CI; with the workspace changed or no windows code: the gate', () => {
  assert.equal(mergeGate(['app/platforms/windows/Cargo.toml', 'Cargo.lock']).gate, 'ci');
  assert.equal(mergeGate(['app/platforms/windows/Cargo.toml', 'Cargo.lock', 'Cargo.toml']).gate, 'local');
  assert.equal(mergeGate(['Cargo.lock']).gate, 'local');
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
    assert.equal(g.gate, 'local', f);
    assert.deepEqual(g.reasons, [`${f}: can reach the Mac`], f);
  }
});

test('nothing changed: the gate, to be safe', () => {
  assert.equal(mergeGate([]).gate, 'local');
  assert.equal(mergeGate(['', '  ']).gate, 'local');
});

test('a look-alike path outside the windows folder: the gate', () => {
  assert.equal(mergeGate(['app/platforms/windows-old/x.rs']).gate, 'local');
  assert.equal(mergeGate(['docs/windows.png']).gate, 'local', 'not markdown, not under docs/windows/');
  assert.equal(mergeGate(['app/shared/core/README.md']).gate, 'local', 'a README inside the code folders: not root documentation');
});
