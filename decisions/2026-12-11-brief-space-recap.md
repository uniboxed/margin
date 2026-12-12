# Build a one-time local Brief from a space’s tabs and visits (`feat/brief-local`, 2026-12-11)

Continues 2026-12-11-brief-local-tab-preview.md and docs/BRIEF.md step 3. The tabs-only action stays separate.
**Create a local Brief** reads the current space’s Margin history for this request. No provider sign-in,
calendar permission, history import, schedule or new activity store is needed.

- The core combines recent web tabs and recorded visits for up to ten pages within 72 hours. It excludes search
  pages and skips history entries whose retained visits have mixed or missing spaces because the title is
  stored per page. An open tab never adds a visit. Repeat loads follow Margin’s existing ten-minute rule.
- Apple’s model sees numbered titles only. A topic needs its phrase on at least two cited pages. Margin ranks
  topics by repeat visits, then recency. The recap uses the records for times and counts. It makes no claims
  about work completed, decisions or tasks based on a page title. Without a model, recent pages still work.
- Theme action ids have a 64-character limit. The settings button uses a short request and position. The
  native core checks the full source fingerprint against the current space before opening a tab or history page.
  The page never supplies a URL. A changed source needs a fresh Brief.
- The isolated tests cover the history window, source isolation, reopening and deletion, duplicate visits, the
  model-free fallback and the live model on synthetic data. The five themes exercise the source buttons.

Calendar input, opt-in scheduled runs, a longer synthesis and the dedicated page remain in the plan.
