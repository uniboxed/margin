# Smart Intelligence gets a master off switch and one per feature, enforced in the app (`feat/smart-intelligence-controls`, 2026-12-26)

Tirth asked for user controls over the whole AI feature: a way to turn the entire thing off, and a
way to turn each feature off on its own. This adds them to **Settings › Smart Intelligence**
(docs/BRIEF.md §7).

## What

Six kept settings, each a plain Settings toggle (saved as `{ [id]: boolean }` through `updateSettings`,
kept by `session/app_settings.rs` with no allowlist change — bools already survive `clean_settings`):

- `smartIntelligence` — the master. Off hides every other row in the category and, in the app, switches
  all of it off.
- `smartAsk` — right-click Ask (the on-device chat).
- `smartLocal` — the local Brief (group recent tabs, the cited digest, summaries).
- `smartMorning` — the automatic morning updates (the scheduler).
- `smartApps` — including app names shown in a space.
- `smartCalendar` — reading today's and tomorrow's events.

A missing key is **on**, so what the app does today stays on until the person turns it off; nobody is
newly disabled.

## Where it's enforced

The core `brief/` stays **settings-blind by design** (`app_settings.rs:13`: the library's rules never
read these collections). So the app — not the core — enforces the person's choice. One helper,
`Shell.smartEnabled(_ feature:)` (ShellBrief.swift), reads the kept settings live (so a change takes
effect at once, in every window; the master short-circuits every per-feature check), and gates at each
feature's entry point:

- master: `Shell.briefAsked` (refuses every `brief.*`, provider setup included).
- Ask: `Shell.showChat` and the chat's `current` closure (an open panel closes when Ask goes off).
- Local Brief: the `brief.preview`/`digest`/`source` branch of `briefAsked`.
- Morning updates: `BriefMorning.tick` and `schedule` (no timer armed), plus `brief.morning` enrolment.
- App activity: `BriefActivity.changed` (stops new collection), plus the `brief.activity` branch.
- Calendar: the `brief.calendar` branch.

The UI hides a feature's rows when its switch is off (`brief-settings.ts` `briefFields`/`pageControls`),
and the master off leaves only the master switch. The category stays visible (`view-model.ts` keys it to
`features.briefAi`, i.e. "the Mac app with Brief support", which is **not** the master — they're
separate), so the master switch is always reachable to turn it back on.

## Notes

- `chatSource` stays a **pure** source resolver: app-activity recording reuses it, so gating chat there
  would have wrongly stopped app activity whenever Ask was off. Ask is gated at `showChat` instead.
- Morning and Local Brief are independent switches (scheduled vs manual), so morning can still run with
  Local Brief off; that matches "every feature, on its own".
- Covered by `tests/brief-settings.test.ts` (master off leaves only itself; each feature off drops its
  rows in the category and the Brief page; persistence is the generic toggle path, already tested in
  `app_settings_tests.rs`). The Swift guards compile and run in CI.

## Follow-ups (decisions/follow-ups.md)

- A Swift unit test for the gates (needs a `library.settings()` stand-in).
- When `smartMorning` is turned on while no Brief page is open, the morning timer re-arms only at the next
  open/launch; the `tick` guard already prevents any run while off, so this is cosmetic.
