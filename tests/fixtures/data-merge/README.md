# Merge test vectors

Each file is one case of the lasting data set's merge (`docs/DATA.md`, "The merge"): `base` (the app's data set, or `null` for none), `changes` (the extension's queued changes, applied in order) and `expected` (the merged data set). margin-core runs them (`app/shared/core/src/data/set.rs`, `data/store.rs`: `cargo test`), and the Mac app's tests (`tools/app-tests`, `MARGIN_DATA_VECTORS`). The TypeScript reference (`extension/shared/data-merge.ts` `mergeData`, run by `tests/data-set.test.ts`) went with the copy's data set sync on 2026-12-02 (step f2): the vectors are Rust's now, edited by hand with a rule changed on purpose.

Compare data sets as JSON values: object key order doesn't matter, numbers are compared as numbers.
