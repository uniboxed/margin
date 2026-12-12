import { test } from 'node:test';
import assert from 'node:assert/strict';
import { successfulQueueRun } from '../scripts/ci-queue.mts';
import { plan } from '../scripts/ci-plan.mts';

const push = {
  GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_REPOSITORY: 'owner/margin',
  GITHUB_SHA: 'b'.repeat(40), BEFORE: 'a'.repeat(40),
};
const run = {
  id: 48929997318, repository: { full_name: push.GITHUB_REPOSITORY }, path: '.github/workflows/ci.yml',
  event: 'merge_group', head_sha: push.GITHUB_SHA, head_branch: `gh-readonly-queue/main/pr-234-${push.BEFORE}`,
  status: 'completed', conclusion: 'success',
};
const history = (...runs: unknown[]) => () => JSON.stringify({ workflow_runs: runs });

test('only the push of the exact merge group reuses its success', () => {
  let requested = '';
  assert.equal(successfulQueueRun(push, (endpoint) => {
    requested = endpoint;
    return history(run)();
  }), run.id);
  assert.equal(requested, `repos/owner/margin/actions/workflows/ci.yml/runs?event=merge_group&head_sha=${push.GITHUB_SHA}&per_page=1`);
  assert.equal(successfulQueueRun({ ...push, BEFORE: 'c'.repeat(40) }, history(run)), null);
  assert.equal(successfulQueueRun({ ...push, GITHUB_SHA: 'c'.repeat(40) }, history(run)), null);
});

test('PRs, merge groups, nightly and manual runs never consult queue history', () => {
  let calls = 0;
  for (const change of [
    ...['pull_request', 'merge_group', 'schedule', 'workflow_dispatch'].map((GITHUB_EVENT_NAME) => ({ GITHUB_EVENT_NAME })),
    { GITHUB_REF: 'refs/heads/other' }, { GITHUB_REF: 'refs/tags/v1.0.0' },
    { BEFORE: '0'.repeat(40) }, { BEFORE: '' }, { BEFORE: push.GITHUB_SHA }, { GITHUB_SHA: 'unknown' },
  ]) {
    assert.equal(successfulQueueRun({ ...push, ...change }, () => { calls++; return history(run)(); }), null);
  }
  assert.equal(calls, 0);
});

test('a different workflow, branch or repository and any incomplete or unsuccessful run require fresh checks', () => {
  for (const change of [
    { path: '.github/workflows/release.yml' }, { repository: { full_name: 'another/margin' } },
    { event: 'pull_request' }, { event: 'push' }, { head_branch: 'main' },
    { head_branch: run.head_branch.replace('/main/', '/other/') }, { head_branch: null }, { head_branch: [run.head_branch] },
    { status: 'in_progress' }, { status: 'queued' }, { id: null },
    ...['failure', 'cancelled', 'skipped', 'timed_out', 'neutral', null].map((conclusion) => ({ conclusion })),
  ]) {
    assert.equal(successfulQueueRun(push, history({ ...run, ...change }, run)), null, JSON.stringify(change));
  }
});

test('direct pushes, unavailable history and malformed responses keep the normal plan', () => {
  for (const read of [history(), history(null), () => '{}', () => JSON.stringify({ workflow_runs: { 0: run } }),
    () => 'invalid json', () => { throw new Error('timeout'); }]) {
    assert.equal(successfulQueueRun(push, read), null);
  }
  assert.deepEqual(plan(['scripts/ci-queue.mts']), plan(['.github/workflows/ci.yml']));
});
