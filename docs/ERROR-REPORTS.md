# Error reports

How an error in somebody's Margin gets to us, if they say so, and how to read them. What a person is told:
[PRIVACY.md](../PRIVACY.md) "Error reports". Why it is this way: `decisions/2027-01-02-error-reports-say-only-where.md`.

## What a report is

```json
{ "macos": "27.3.1", "errors": [{ "margin": "0.2.2", "kind": "warn", "at": ["HostEngine.swift:2121"], "times": 3 }] }
```

| `kind` | `at` | From |
| --- | --- | --- |
| `warn` | the line that logged a warning | `Diagnostics.warn`, by where it's called |
| `card` | `start`, `ended`, `window`, `silent` or `none` | the card in a page's or an app's place that says it couldn't be shown (margin-core `session/failed.rs`); never in a private window |
| `script` | file, line and column | an error in the scripts of Margin's own window (`app/shared/host/script-errors.ts`), never a theme's |
| `crash` | up to 12 places, as bytes from the start of Margin's file | the report macOS leaves in `~/Library/Logs/DiagnosticReports`; only the frames in Margin itself |

Nothing else fits. `MarginError` in the app and `readReport` on the server each hold every place against the same pattern, and the
server throws away a whole report with anything else in it. `tests/error-reports.test.ts` checks that the two have the same ones.
Never add words, a time, or anything that could tell one Mac from another. A new kind is a new pattern on both sides, the server's
first.

## In the app

`app/platforms/macos/shell/ErrorReports.swift`. Errors wait in the app's defaults, at most 20 places, each with its count. What
happens to them is up to the person's answer:

- **Not asked yet:** the question comes up as a notice, once in each version, not in the first 24 hours, and only where it can be
  seen: in the normal window in front, with somebody at the Mac. Closing it is no answer. Only a crash, a card or a script's error
  brings it up (`isSeen`): a warning is often about nothing anybody could see, so it waits for one of those and goes along.
- **Send:** sent a minute after Margin starts and every four hours, if there are any. One that can't be sent waits.
  Crashes are read from macOS's own reports as Margin starts and with each of these looks: macOS writes one up to half a minute
  after the crash, when Margin may be running again.
- **Don't Send:** thrown away, and none are noted from then on. macOS's crash reports aren't read either.

The answer is this Mac's alone: it's not in the library's settings, and Put Everything Back leaves it.

The address is in the Info.plist of a Margin that was given out (`MarginErrors`, from `app/platforms/macos/updates/updates.json` by
`scripts/updates.mts`). A build made on somebody's own Mac has none, so it notes, asks and sends nothing.

## The server

`cloud/errors/`, a Cloudflare Worker at `errors.margin.style` with a D1 database. It keeps a count for each day, place, Margin and
macOS, for 180 days. No address, no hour, no request log (`observability` is off). Deploying it:

1. Once: in `cloud/errors/`, `npx wrangler@4 d1 create margin-errors` and its id into `wrangler.toml`.
2. `npx wrangler@4 d1 migrations apply margin-errors --remote`, then `npx wrangler@4 deploy`.
3. Send it one: `curl -i https://errors.margin.style/ -d '{"macos":"27.0","errors":[{"margin":"0.0.0","kind":"card","at":["none"],"times":1}]}'`
   answers 204. (Version 0.0.0 is nobody's.)

## Reading them

`npm run errors` lists the last 30 days, the most often reported first, with the line of code each stands for, taken from that
version's tag. For a crash or a script it needs the app of that version: `npm run errors -- --app <folder>/Margin.app`. It takes
the Cloudflare sign-in `wrangler` has on that computer.
