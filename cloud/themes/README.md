# Margin's themes server

A Cloudflare Worker on the free plan (docs/THEME-STORE.md). It registers each install's anonymous key, takes uploads
with a cheap check, keeps them for review, and serves a signed index and the packages. It serves `https://margin-themes.margin-1f0.workers.dev`.

| Route | What |
|---|---|
| `GET /v1/challenge` | a proof-of-work challenge |
| `POST /v1/keys` | register the install's key, the work done, signed by that key |
| `GET /v1/me` | signed: the key as the server knows it |
| `POST /v1/themes` | signed: upload a `.margintheme`; author and tags in `X-Margin-Meta` |
| `POST /v1/reports` | signed: report a theme |
| `GET /v1/index` | the signed index of published themes |
| `GET /v1/packages/<sha256>` | a published package |
| `/admin` | the review page (HTTP Basic, `ADMIN_TOKEN`) |

The formats (the challenge, the work, what a request signs) are written at the top of `src/keys.ts`; what the index
signs is in `src/store.ts`. The limits are one table, `RATES` in `src/limits.ts`.

## Tests

`node --test tests/cloud-themes.test.ts`, on fakes of D1 (Node's SQLite with the migrations here), file storage and the Limiter
Durable Objects (tests/cloud-themes/fakes.ts). `npm test` and `npm run test:quick` run them, and `npm run typecheck`
checks this code.

`vectors.json` holds the formats the server and Margin's client (margin-core's `data::theme_store`) must agree on: a key
and what it signs, the proof of work, a signed index, a shared theme's `.margintheme`. The server's own code makes it
(`npm run themes:vectors`); tests/cloud-themes-vectors.test.ts checks it's still what that code makes, and the Rust tests
must produce the same bytes from it.

`npm run themes:dev` runs the server on this Mac (the Worker's code over Node's HTTP, its bindings the tests' fakes, all
in memory) and prints its address, index key and review password. Margin.app uses it when started with
`MARGIN_THEME_STORE_URL` and `MARGIN_THEME_STORE_KEY` set to the first two; the app's end-to-end checks
(tools/app-tests/e2e-store.swift) start it themselves.

## Operating the two Workers

The theme and workspace Workers share the **margin** account. Select its account ID explicitly with
`CLOUDFLARE_ACCOUNT_ID` when using Wrangler. Check `npx wrangler@4 whoami` and confirm Workers Free and
no paid subscriptions in the account before deployment. Keep the free workers.dev routes. No custom domain,
R2 bucket, paid observability destination, image service, browser rendering or AI provider is required.

- [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 100,000 requests per
  account per day and 10 ms of CPU per invocation. Large uploads can fail if they run out of CPU.
- [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) allows five million rows read and
  100,000 written per day, with 5 GB in total. The catalog uses one database.
- [SQLite Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) have separate
  request, duration, storage and row limits. These cover the theme files, limiter, Easels and gallery.
  Daily quotas reset at midnight UTC. Storage limits require freeing space. Exceeding free limits can interrupt
  both services. Leave the account on Free to avoid metered overages. Rate limits reduce traffic but do not
  enforce the account's billing plan.

### Updates

1. Run the repository tests. In each changed Worker's own directory run `npx wrangler@4 deploy --dry-run`
   and review its bindings. Run `npx wrangler@4 d1 migrations list margin-themes --remote` for themes.
   Apply outstanding reviewed migrations with `npx wrangler@4 d1 migrations apply margin-themes --remote`.
2. Deploy the changed Worker with `npx wrangler@4 deploy`. Reuse its existing secrets. Never rerun key
   generation for a deployed store. Replacing the signing key invalidates verification in shipped clients.
3. Check the signed index using the key in Margin, the challenge endpoint and the review page's sign-in
   requirement. Test a disposable encrypted board with two clients, end sharing and check the link is retired.
   Confirm both services still use only the listed bindings and the account still has no paid subscriptions.

### Independent installations

Create a new database with `npx wrangler@4 d1 create margin-themes`, replace the database ID in this directory's
Wrangler configuration and apply the migrations. For a new store only, generate SIGNING_KEY, CHALLENGE_SECRET
and ADMIN_TOKEN using the repository's `npm run themes:keys` command with those three names. Use a private
terminal and save the displayed review password securely. Set your own URL and public verification key in
`app/shared/core/src/data/theme_store.rs`. See [the workspace guide](../workspace/README.md) for its separate
origin. Keep the admin credentials and private signing material out of the app and repository.
