# The Brief: planned, and its core's data and rules (`feat/brief-core`, 2026-12-11)

Plan: docs/BRIEF.md.

Tirth asked for Dia's daily Brief in Margin, as close to Dia's in what it does and how it reads, Margin's own in code,
words and prompts, drawn by each theme and more accurate than Dia's. Dia 1.61.0 was read from its app bundle (its
prompts, agent config and page are files there); the reference material is kept outside the repo (`~/Downloads/dia/`),
and docs/BRIEF.md is the plan, as docs/ARC-COMMAND-BAR.md was for the palette.
- **Decided as recommended (Tirth, 2026-12-11), docs/BRIEF.md §9:** D1 the Brief may send the person's work data to an
  AI *they* choose (off by default, each source opted in, on-device where there is one, nothing to Margin: no Margin
  server or account); D2 signed-in sites are read by the extension's background requests, a script in an open tab only
  where a service needs it (read-only, said in Settings), nothing drawn in pages; D3 the installed CLIs (Claude Code,
  Codex, Gemini) and API keys first, on-device for the small tier; D4 its own tab, `margin://brief`, and a card on the
  launcher; D5 Margin's own CC0 art, themes may bring theirs; D6 the Mac first, Windows at step 10; D7 GitHub, Gmail and
  Slack first after the local sources.
- **Step 1, margin-core `brief/`** (no AI, no UI): `event` (one checked event: its id `<source>:<own id>`, its words the
  source's own, cleaned and cut; a hash of what makes a change, not its time or salience), `refs` (what an event is
  about, named one way across apps: `github:owner/repo#n`, `linear:KEY-n`, `jira:site:KEY-n`, `google:<id>`,
  `notion:<hex>`, `slack:<channel>/<ts>`, `url:<page key>` with tracking parameters dropped), `ledger` (new, changed
  and the same by id and hash; 14 days, 5000 events, 2000 a read), `people` (joined by email, by handle on one source, by
  full name only when exactly one person has it and nothing contradicts; never by a single word), `threads` (events
  sharing an id or ref joined; a plain page named by more than 6 events joins nothing; a bare `ABC-123` joins only its
  one known ticket), `workstreams` (routing: 0.75, 0.85 into a workstream of 12 or more, a new one only with 2 backers
  within the hour; links: 0.75, one per pair, `same-effort` once, 2 each, strongest first, the same whatever the order;
  synthesis: a title never the slug, a log line only when new), `schedule` (the morning's after 05:00 local, a refresh
  every 3 h after it, Refresh at once, never two at once, a run 15 min old taken as gone, wait on battery under 30%, a
  failed run again after 10 min; the window since the last good run, at most 72 h).
- **Files** beside the library, under `brief/` (`ledger.json`, `workstreams.json`, `runs.json`), written as the data sets
  are (temporary file, flushed, renamed; its user's only), read once when first needed, each checked as read (a file
  that isn't one is left unread). Never in the library's set. The log says counts only. `Brief::clear` removes all three
  and their backups (Settings' "Clear Brief data", step 2).
- **Ids and refs:** a ref names where a thing lives, an id who said it; they meet where the source is the thing's own
  service (a GitHub PR's id is its ref). Fetchers give every event its address, since threads join on refs.
- **Written whole, not appended:** the ledger is bounded (5000 events), so each read writes it whole; history.rs's
  appended JSONL and writer thread aren't needed yet. Revisit if a real ledger is slow to write.
- **Not done here:** people aren't kept (built again from the events each run); surfacing's score, feedback, the AI and
  every source come in later steps.
