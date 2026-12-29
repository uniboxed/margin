# Margin’s Brief and Ask

## 1. Which one to use

**Open Brief** for a recap of a space on this Mac. **Create a Brief** looks at recent tabs and Margin’s own
history in that space. It can group titles on the Mac and show the sources behind a summary. It can also show
recent visits without a model. Calendar and the optional morning update stay on this Mac. Choosing a web AI in
Ask does not give that service a recurring task, access to a calendar or permission to collect activity.

**Open Ask** for a question or a change. Try “Why do my tabs disappear?” Margin looks up the archive setting
and can show its current value and where to change it. A follow-up like “Keep them for a week” can make a
change. Check the card to see what happened and whether you can undo it. Minimize the panel to keep working.
Closing the panel keeps the conversation.

## 2. What a question uses

Choose an AI before sending a question. With an online service, check what will be sent before agreeing.
Your plan covers the replies. The provider handles sign-in. When available, the usage display shows what
the provider reports. A missing figure means the provider has not supplied one.

Margin uses a short description of the current window and can look up details as needed. A search for an old
tab can include matching visits. A request about a page can include its text. Private windows stay out.
[Privacy](../PRIVACY.md) describes the context, history and controls. The history for Ask is separate from
the optional seven-day memory for a Brief.

The build puts Settings, shortcuts, commands, themes and explanations in `dist/app/facts.json`. Ask reads
the matching entries when a question comes in and can look up more. The core checks setting names, choices,
keyboard shortcuts and proposed changes. If something is missing, Ask can offer to draft a feature request.
Read the draft before opening GitHub. You decide whether to submit it there.

**Reading the original Brief plan.** Sections 3 through 6 and 8 through 10 record the design from 2026-12-11.
They include proposed sources and background work. They do not describe what access Ask gets. For the local
features and their checks, see [section 7](#7-local-brief-on-the-mac).

## 3. Where it runs

```text
 extension (in the person's browser)          Margin.app / margin.exe                       the person's AI
 ─────────────────────────────────          ───────────────────────────────────────         ───────────────
 session fetches for signed-in sites  ◄──── margin-core  brief/ (Rust, both OSes)            installed CLI
 (Gmail, Slack, Teams…), on the core's      · scheduler · fetchers · ledger                  (claude, codex,
 request over the existing link       ────► · router · synthesis · curator · writer  ──────► gemini) or API
                                            · verifier · feedback · store                    key, or on-device
                                            platform: HTTP, process, Keychain,
                                            EventKit (Mac), on-device model (Mac)
                                            UI runtime: brief view model, `brief` part
```

- **margin-core `brief/`** owns every rule (what to fetch, the ledger, routing, thresholds, the checks, ranking) and
  builds every request and reads every answer, as `data/theme_store.rs` does. The platforms only send: HTTP
  (URLSession on the Mac, a new WinHTTP transport on Windows), a CLI process, the Keychain or Credential Manager.
- **The extension** makes the requests that need the person's sign-in (the browser holds the cookies), when the core
  asks, over the link. It draws nothing (principle 3); see decision D2.
- **Data stays on the Mac** under `Application Support/Margin/data/app/brief/` (Windows: `%LOCALAPPDATA%\Margin\…`),
  written as the data sets are (temporary file, flush, rename; readable by the person only), **never in the
  library's set, never synced** to a browser's copy, kept 14 days. The log says counts and timings, never a subject,
  a name or a message. Settings › Smart Intelligence › "Clear Brief data" removes it all.
- **Off until turned on**, then each source turned on by itself, each showing what it reads. Data leaves the Mac only
  to the AI the person picked (or doesn't, with on-device).

## 4. Sources (connectors)

Margin lives in the person's browser, signed in already, so most sources need **no app registration, no OAuth review
and no fee**. Four ways in, cheapest first:

| Way | How | Free? |
|---|---|---|
| **Local** | Margin's own data, and the OS's | yes |
| **Session** | the extension reads the service as the signed-in person (`<all_urls>` is already granted) | yes |
| **MCP** | the service's own remote MCP server, OAuth by the device (dynamic registration, PKCE) | yes |
| **OAuth** | Margin's own app registration, only where nothing else works | yes for Microsoft and Google Calendar; **not Gmail** (restricted scopes need a paid yearly assessment): avoid |

| Source | Margin's way in (first, then fallback) | Other route | Reads |
|---|---|---|---|
| Margin's history, spaces, pins, open tabs | Local (core) | — | what was worked on, by space |
| Calendar (iCloud, Google, Exchange, Outlook) | **Local: EventKit** on the Mac (every account in Calendar.app, one permission); a calendar's private iCal address on Windows | Graph and Google REST, OAuth | today's and tomorrow's meetings, attendees |
| Gmail | Session: the unread inbox feed (verify); then a read of an open Gmail tab | none (page only) | unread threads: sender, subject, snippet |
| Outlook mail | Session: Outlook on the web's own calls (verify); then Graph with a public client | Graph, OAuth | unread and flagged mail |
| Teams | Session, check available services | session | chats and mentions |
| Slack | Slack's MCP where the workspace allows it (verify); then session from an open Slack tab | session | DMs, mentions, threads the person is in |
| GitHub | The person's `gh` sign-in or GitHub's MCP; REST and GraphQL with Margin's exact queries | OAuth, REST + GraphQL | PRs authored, review requests, recently closed |
| Notion, Linear, Atlassian (Jira, Confluence), Granola | MCP | MCP | edited pages, assigned issues, meeting notes |
| Google Drive, Docs | Session (verify) | OAuth + session | docs edited or shared |

Every session way is marked **verify**: it's an inside service of someone else's, so each has a health check, a
version (`v1`, `v2`…), recorded fixtures for its tests, and a plain message when it stops
working ("Slack: sign in to Slack in Safari"). The first release needs none of them: Local alone makes a Brief (step 3).

## 5. The pipeline, Margin's way

Each stage is a module of `brief/`, with its own tests over recorded fixtures.

1. **Schedule.** The first time a browser opens after 05:00 on a day (Margin.app starts with the browser), on power
   or above 30% battery; again at most every 3 hours while Margin runs, quietly. "Refresh" any time. Never two at once.
2. **Fetch** (code). Each source's exact queries since the last run (≤ 72 h): ids, times, authors, addresses,
   states. Delta against what's stored by content hash; stable ids (`pr:owner/repo#123`, `mail:<id>`…).
3. **Extract** (small model, only for free text). Slack, Teams and mail threads become **turns** (request,
   commitment, decision, blocker, context; who → whom; the message's number), transcripts a few lines of what was
   decided. The quote kept is the message's own text, by number, never the model's.
4. **Merge** (code). Canonical addresses (a PR, a ticket, a doc) and people (email, handle, name) join events across
   sources.
5. **Route.** By rule first: a shared PR, ticket or doc; the same thread; a space's pins and tabs. What's left goes to
   the small model with the existing workstreams; the code keeps only attachments ≥ 0.75, ≥ 0.85 into a large
   workstream, and admits a new one only when two events name it.
6. **Synthesize** (large model) each changed workstream: title, overview, log line, each sentence citing its events.
7. **Curate.** Links found by code (shared members, refs) are labelled by the small model; at most two per
   workstream, symmetric ones once. Surfacing is a score (recent activity, salience, what waits on the person,
   feedback), not a guess, with the model only breaking ties.
8. **Write** (large model): through-lines, stories (label, headline, body, "For you", sources by id, related),
   ranked.
9. **Verify** (code): every quote found in its source, every name, number and link in the events, every story with at
   least one source; a failure drops the sentence or asks once again. Counts go to the log ("3 sentences dropped").
10. **Store and show**: the Brief as data (`briefs/<date>.json`), turned into the view model; feedback kept for the
    next run.

**Prompts** are Margin's own, written fresh, one file each with its JSON schema (`brief/prompts/*.md`, built in with
`include_str!`), versioned; each changes only with its tests. **Model tiers**: "small" (extract, route, label) and
"large" (synthesize, write), each set to any backend.

**Model choice.** Automatic grouping and recaps use the on-device model when it is available.
The provider checks built for the original plan are separate from both the local Brief and Ask.
A scheduled task must never spend a question on a connected plan.

## 6. The page, in every theme

The Brief is a themed part, as Settings and the preview card are (`app/shared/ui/themes/README.md`).

- **Where it shows.** Its own tab, `margin://brief` (a sidebar row with a dot while unread, the palette's "Open
  Brief", Settings' button); and a short card at the top of the launcher (the new-tab page) with today's first
  stories. See decision D4.
- **The part.** `<template m-part="brief">` drawn in `<m-brief>` while `brief` is set; a theme without it gets
  Margin's default, `m-brief[m-default]`, in `Canvas` and `CanvasText`, restylable, as the page loader's.
- **The view model** (`brief`): `state` (`off`, `setup`, `running`, `ready`, `failed`), `title` ("The Thursday
  Brief", Margin's words), `date`, `updated`, `art` and its caption, `throughLines[]` (`name`, `selected`, `count`),
  `current` (the picked through-line: `status`, `week[]`), `stories[]` (`label`, `headline`, `apps[]`, `people[]`,
  `done`, `saved`), `story` (open: `sources[]` with `app`, `person`, `face`, `quote`, `date`, `place`; `body`,
  `forYou`, `related[]`, `rating`), `progress[]` per source, `problems[]` per source (with the fix), `watch`,
  `readFrom[]`, `caughtUp`, `labels`.
- **Actions**: `brief.open`, `brief.refresh`, `brief.filter`, `brief.story`, `brief.back`, `brief.done`,
  `brief.save`, `brief.rate`, `brief.ask`, `brief.source` (opens a source in Margin's preview card), `brief.watch`,
  `brief.watchRemove`, `brief.setup`. Inputs: `m-input="brief-ask"`, `m-input="brief-watch"`. Arguments checked
  against the state, as every action's.
- **The sanitizer**: AI text is bound as text only, never markup. Two new bindings, allowed only in the `brief` part
  (as `pageLoader.icon` is only in the loader): `m-art` (the day's picture, a stored `data:` image) and faces
  (`m-icon` on a person, a stored `data:` image, else a letter avatar).
- **Art.** Margin's own small set of public-domain (CC0) works, chosen by Margin, sized for the page (1600 px long
  edge, quality 85, sRGB, progressive, no metadata), one a weekday. A theme may bring its own in `images/` and name
  them in `theme.json` (`"brief": { "art": [...] }`): Pixel's pixel scenes, for one. See D5.
- **Each built-in theme's Brief**, in its own language:
  - **Arcadia**: the art full width, a serif masthead, quiet cards in the space's colour.
  - **Neubrutalism**: a front page: heavy rules, blocks, the headline in its display type, stamps for Done and Saved.
  - **Pixel**: a quest log: the day's art as a pixel scene, stories as quests, Done as a check, Saved as a bookmark
    sprite, the meter for progress.
  - **Liquid Glass**: glass cards over the art, lit in the space's colour.
  - **Material**: Material 3 cards, chips for through-lines, its colour roles from the space's colour.
- **Motion and states** follow the themes' rules (transform and opacity, ≤ 150 ms, still with Reduce Motion), and each
  state is drawn: setting up, running (each source's progress), a source failing (its fix), nothing new, caught up.

## 7. Local Brief on the Mac

**Open Brief** in Settings leads to this space’s recap and the controls for activity, Calendar and morning
updates. Disabling a feature also stops its work. Saving or clearing a recap leaves chat history alone.

### Earlier local comparisons

The original on-device panel had these controls for reviewing text and summaries. Their local-only rules
apply to a Brief or comparison on this Mac. A new question to a web AI follows section 2.

### Comparing text on this Mac

From a fresh chat, choose **Compare page** for a website or **Compare editor** for a focused
native text area or supported web editor. Return to the app or page, make a change and bring the
panel back into focus. **Check now** also requests a fresh comparison. There is no timer. Only
the first 1,800 characters are compared, and a change in whitespace alone is ignored. A page
excerpt excludes editors. Comparing a web editor requires an explicitly focused editable region
outside a form. Standard input fields, textareas and embedded frames are excluded.

**Earlier** and **Now** show the differing span with nearby words. **Summarize changes** asks the
on-device model about those two passages, with up to 850 characters per side. Review the result
before choosing **Add to Brief**. **Start here** makes the latest excerpt the new starting point.
**Stop comparing** discards the excerpts and conversation. Opening a new chat or changing the hosted
source also ends the comparison. Ordinary questions during comparison use the latest excerpt.

A comparison can show a text difference, including an edit by a collaborator or a live page update.
It cannot establish who made the change, whether a file was saved, or whether a document was created.
Some applications reuse the same editor for several documents. When in doubt, stop and restart
comparison after switching documents.

### Summaries and app activity

1. Review the attached text (up to 1,800 characters) and press **Summarize for Brief**. The on-device
   model gets the attached passage and source label, with no earlier questions or answers.
2. Check the sentence against the attachment. **Add to Brief** saves the sentence, its source label
   and the time in this space. The attachment and conversation stay out of the Brief.
3. Open **Settings › Smart Intelligence › Open Brief**. **Clear saved summaries** removes this
   space’s summaries. Margin keeps the most recent eight per space, up to 32 across spaces.

On the same page, **Include app activity** opts this space into a separate session recap. Margin
lists up to eight recently shown native apps with their last display times. It observes which
app Margin shows, never infers a document edit or how long you worked, and never reads application
text for this list. **Stop and clear app activity** removes the list and stops observation in this
space. Explicitly saved summaries remain separate. Neither feature needs Automation, screen recording
or an account connection.

**Auto-draft changes on this Mac** is available during a comparison. It starts off, and applies to this
comparison alone. When you return to the chat panel or use **Check now**, a new change triggers an
on-device draft. An unchanged comparison skips the model. **Add to Brief** still requires review.

### Memory and questions about recent activity

- **Remember for 7 days** in the Brief saves current and future summaries and any included app
  activity on this Mac for this space. The app activity setting is also remembered. Each record
  expires seven days after its own timestamp. Expiry runs at the next deadline and on launch.
  **Keep only until quit** deletes this space’s disk copy and returns to the default behavior.
  Deleting the space also removes its records. A storage error appears on the Brief page.
- **Related activity** shows up to three connections between visible records. Two summaries, or
  a summary and a recent web title in a generated Brief, can share two or more words. An app and
  a web page shown within 15 minutes can also appear together. Timing alone cannot tell you
  whether two records belong to the same project.
- In chat next to an app or tab, choose **Attach this space’s Brief**. Review the sample of saved
  summaries, included app names and recent web titles with local times, then ask a question. The
  sample has a limit of 1,800 characters and may omit records. Changing the underlying sample
  invalidates it on return, before the model request or before showing the answer. Calendar data,
  links and other spaces are excluded. This comparison uses the on-device model.

### Checking the AI

The earlier connectivity tests used a fixed exercise with no browsing data. The provider selectors for those
tests were hidden on 2026-12-28. Ask has its own choice and its own checks, described in
[Contributing](../CONTRIBUTING.md#checking-an-answer-in-ask).

**Create a Brief** looks at this space’s recent web tabs and Margin history once. It covers up to ten
pages from the last 72 hours, including pages whose tabs have closed. Margin counts recorded visits and shows
when each page was last active. A tab alone adds no visit. A page with recorded visits in different spaces or
an unknown space is left out of the history input because history keeps one title per page. Search results are
excluded. Clearing history removes the visits. A matching tab can still appear as a tab.

When available, Apple’s on-device model groups numbered titles. Margin checks the topics against the titles,
ranks groups by repeat visits and recency, and calculates the recap from those records. A second on-device
request writes a sentence for each accepted topic using excerpts from two different titles. Margin checks
the wording and marks the two sources **Cited**. If the check fails, the topic and links still appear.
Without the model, the same button gives a recap in recency order. No API key or account is required. Select a source to return to its tab
or reopen the history page. A changed or deleted source requires a refresh. Leaving the category or space
discards the result. This action grants no continuing access.

**Open Brief** opens a dedicated tab in Margin.app on the Mac. **Create a Brief** and **Refresh Brief**
work on demand. Two optional features are available on this page.

- **Show calendar** asks macOS for Calendar access on first use. Apple calls this full access. Margin only
  reads upcoming events, including those in progress, from today and tomorrow. It shows up to eight titles
  and start times. **Hide calendar** removes them from the page. Leaving the page or space clears the list.
  Calendar data stays out of AI requests, automatic runs and saved Brief data. To revoke access, use
  System Settings → Privacy & Security → Calendars.
- **Enable morning updates** remembers one space on this Mac. Choosing a different one replaces the prior
  selection. Margin checks every five minutes while running and when the Brief opens. It prepares the first
  update from 5 AM local time while a window shows the space, then refreshes at most every three hours.
  On battery below 30% it waits. **Turn off morning updates** discards the automatic result. Quitting also
  clears the result and run times, so relaunching can produce a fresh update. No wake or background service
  is installed.

On a Mac with Apple’s on-device model available, **Group Recent Tabs** makes a one-time preview.
It uses up to ten distinct web tabs in the current space used in the last 72 hours. Only numbered titles go to
Apple’s model on the Mac, regardless of either provider choice. Pick a title to return to that tab. Leaving
Brief clears the preview. Tabs keep their order. With no usable groups, the titles appear in recency order.
This preview does not enable a daily Brief, read page contents or connect a source.

- `MARGIN_E2E_ONLY=brief tools/app-tests/run.sh e2e` exercises the off-screen Settings page, including an intentionally
  incorrect answer, a correct answer, switching providers, a local Chat Completions test server on a free port,
  an empty space, grouping sample tabs, a recap with a closed page, a deleted source and the no-model fallback.
  It also opens the Brief tab, simulates Calendar denial and sample events, and checks low battery, morning
  updates and disabling them. It needs no AI account. The normal app suite includes it.
- `MARGIN_E2E_ONLY=brief MARGIN_BRIEF_AI_LIVE=on-device tools/app-tests/run.sh e2e` uses Apple’s model for the
  provider check, sample tabs, local recap, changes and questions about synthetic activity.
  Both the live model and the local test server passed on 2026-12-12.

The earlier checks are recorded in [the backend decision](../decisions/2026-12-11-brief-ai-backends.md).

## 8. Steps

Each step is its own branch (`feat/brief-…`), reaches the Mac, so `npm run gate` before main.

| Step | What | Done when |
|---|---|---|
| 1 | **Core skeleton**: `brief/` in margin-core: event and workstream types, the store, delta and merge, schedule; no AI, no UI | unit tests over fixtures; the files written and cleared as the data sets are |
| 2 | **AI backends**: request and answer for each provider with schemas, CLI runs, the fake backend for tests; Keychain; Settings › Smart Intelligence › AI with Test | a schema'd answer from each backend by hand; tests on the fake |
| 3 | **First Brief from Local only**: history, spaces and tabs, EventKit; route, synthesize, curate, write, verify | a Brief from a week of real use on this Mac, no source signed in |
| 4 | **The page**: view model, actions, sanitizer bindings, `margin://brief`, launcher card, palette; Margin's default and **Arcadia's** part | theme tests (`tests/theme/`), security tests for the bindings, looked at by hand |
| 5 | **The other four themes' Briefs**, and the art set | each theme's part through `theme:check` and the theme tests |
| 6 | **Session sources**, one branch each: GitHub, Gmail, Slack, Outlook, Teams, Drive | each against a real account, its fixtures recorded, its failure message seen |
| 7 | **MCP sources**: Notion, Linear, Atlassian, Granola | each connected and read on a real account |
| 8 | **Feedback**: Done, Save, thumbs, keep-an-eye-out into the next run; Ask's hand-off | the next run seen to follow each |
| 9 | **Accuracy suite**: recorded days with the stories expected; grounding rate, wrong attachments, duplicates, per backend | numbers recorded in this file; run by hand (models aren't in the gate) |
| 10 | **Windows**: WinHTTP transport, Credential Manager, iCal for calendars | `docs/windows/UNVERIFIED.md` lines seen on the PC |

## 9. Decisions (taken as recommended, 2026-12-11)

| # | Question | Decided |
|---|---|---|
| D1 | The Brief sends the person's work data to an AI of their choosing. Is that within "private by default"? | Yes: off by default, each source opted in, on-device where possible, nothing to Margin. |
| D2 | Reading signed-in sites through the extension: within "never inside the page"? | Background requests only (no script in pages); reading an already open tab only where a service needs it (Slack), read-only, and said in Settings. |
| D3 | The first AI backend | Installed CLI and API key together (step 2); on-device for the small tier where the Mac has it. |
| D4 | Where the Brief lives | Its own tab `margin://brief`, plus a card on the launcher; not replacing the launcher. |
| D5 | The masthead art | Margin's own CC0 set by default, and themes may bring their own. |
| D6 | The Brief before Windows | Mac first (steps 1–9), Windows at step 10, as the rest of Margin. |
| D7 | The first sources after Local | GitHub, Gmail, Calendar (already Local), Slack: what most people's work lives in. |

## 10. Risks

- **Session ways break** when a service changes its inside calls. Health checks, versions, fixtures and plain
  messages; MCP or OAuth where they exist.
- **Terms.** Some services' terms limit automated reading even as the signed-in person. Each session source is checked
  before it ships, and MCP or official APIs are preferred where they're open to everyone.
- **Prompt injection** from mail and messages: no tools that act, text only, the verifier; at worst a skewed summary.
- **Cost and speed** fall on the person's AI. The small tier does most calls; the large one runs once per changed
  workstream and once for the Brief.
- **Accuracy can't be seen in the gate.** Step 9's recorded days are the measure, run by hand per backend.
