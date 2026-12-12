# Reuse successful merge queue checks on main (`ci/reuse-queue-checks`, 2026-12-12)

For #234 the queue and main ran the same jobs on commit `5ed1bb35` in runs 48929997318 and 48931247513.
Repeating WebKit and the native suites ties up the shared Mac while other changes wait. Keep both checks
before merge and the required `CI result`. A normal push to main can skip the test jobs when the latest
merge group run for this repository's CI workflow completed successfully for the exact pushed SHA and
its queue branch identifies the previous main SHA as the base. Link that run in the push summary.

Only the planning job needs read access to Actions. An unknown queue branch format, incomplete run,
missing record or API error falls back to the existing change-based plan. Force pushes, branch creation
and deletion bypass the lookup. Give pushes separate concurrency groups so they cannot displace pending
fallback, manual or nightly checks. The release workflow is unchanged.
