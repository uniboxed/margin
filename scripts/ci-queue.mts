// On a push to main, reuse only CI's successful merge group for exactly the range the push would test.
// GitHub names the temporary branch gh-readonly-queue/main/pr-<number>-<base SHA>. If that changes,
// or the run isn't visible yet, CI falls back to the usual file-based plan.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sha = /^[0-9a-f]{40}$/;
function readRuns(endpoint: string) {
  return execFileSync('gh', ['api', endpoint], { encoding: 'utf8', timeout: 10_000 });
}

export function successfulQueueRun(env: NodeJS.ProcessEnv, read = readRuns): number | null {
  const { GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_REPOSITORY: repo, GITHUB_SHA: head, BEFORE: base } = env;
  if (GITHUB_EVENT_NAME !== 'push' || GITHUB_REF !== 'refs/heads/main' || !repo || !head || !sha.test(head)
      || !base || !sha.test(base) || /^0+$/.test(base) || head === base) return null;

  try {
    // Ask for the latest run, including pending or failed ones. Never reach back to an older pass.
    const data = JSON.parse(read(`repos/${repo}/actions/workflows/ci.yml/runs?event=merge_group&head_sha=${head}&per_page=1`));
    if (!Array.isArray(data?.workflow_runs)) return null;
    const run = data.workflow_runs[0];
    if (run?.repository?.full_name === repo && run.path === '.github/workflows/ci.yml'
        && run.event === 'merge_group' && run.head_sha === head
        && typeof run.head_branch === 'string' && new RegExp(`^gh-readonly-queue/main/pr-[0-9]+-${base}$`).test(run.head_branch)
        && run.status === 'completed' && run.conclusion === 'success'
        && Number.isSafeInteger(run.id) && run.id > 0) return run.id;
  } catch {
    console.log('Queue history unavailable. Running the usual checks.');
  }
  return null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const id = successfulQueueRun(process.env);
  if (id === null) {
    console.log('No matching successful queue run. Planning checks for this push.');
  } else {
    const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_STEP_SUMMARY, GITHUB_OUTPUT } = process.env;
    const url = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${id}`;
    const message = `The merge queue already tested ${GITHUB_SHA} on the same base. [View the successful CI run](${url}).`;
    console.log(message);
    if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, message + '\n');
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, 'reuse=true\n');
  }
}
