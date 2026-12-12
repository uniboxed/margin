# Optional workspace server

Margin for Mac can share an encrypted Easel or publish an appearance preset. This service is independent of the
theme store. Margin uses `https://margin-workspace.margin-1f0.workers.dev` when someone shares or joins an
Easel, opens Community or publishes a Boost. Local editing and the built-in gallery make no workspace requests.
A local board stays independent when you share a copy. Keep the invitation somewhere private to rejoin later.
The app does not keep a directory of invitations.

## Try it locally

From the repository root, run `npm run workspace:dev`. This serves the Worker through a loopback adapter with
in-memory storage on port 8791. Restarting it drops everything. With Margin closed, launch a build from a second
terminal using the path of the copy you want to test.

```sh
open "$HOME/Applications/Margin.app" --env MARGIN_WORKSPACE_URL=http://127.0.0.1:8791
```

Open **View Easels**, create a board and choose **Share → Share a copy**. In another window use **Join** and
paste the invitation. Change different cards and let both windows catch up. **Keep a local copy** leaves the
shared board available to other participants. **Stop sharing** removes it for everyone and saves a local copy.
With a site open, choose **Boost Gallery**, pick a preset, adjust it and choose **Publish… → Publish style**.
Open **Community** in the other window. Relaunch without the variable to return to Margin's server. An explicitly empty MARGIN_WORKSPACE_URL disables
online workspace actions. The operator notes in [the theme service guide](../themes/README.md) cover the
shared free quotas. Polling slows from every 2.4 seconds during collaboration to about twice a minute while
unchanged and pauses while the document is hidden.

## Host your own

Use a dedicated origin. In this directory run `npx wrangler@4 dev --local --port 8791` to test the SQLite-backed
Durable Objects, rate limiter and alarms locally. To publish from your own Cloudflare account, review billing,
request limits and logging for that account, then run `npx wrangler@4 deploy`. The configuration creates the
Room class and binds ROOMS and LIMIT. Use the resulting HTTPS origin as MARGIN_WORKSPACE_URL on both Macs.
The client accepts only a bare HTTPS origin or HTTP on 127.0.0.1 and refuses redirects. No deployment credentials are included in the repository.

## Data and limits

- POST `/v1/workspace` accepts JSON. Operations are create, read, write, stop, publish and gallery. Requests
  are capped at 6 MiB and rate limited to 240 per minute per connecting IP at each Cloudflare location.
  The endpoint is public. Any client can create rooms or publish valid presets. Set usage alerts before
  exposing it. The limiter does not cap total requests or storage across different IP addresses.
- Each shared board has a random 256-bit key. The invitation contains it after the fragment marker. Paste the
  link directly into Margin. Opening it in a browser exposes the fragment to any scripts served by that origin.
  The server receives the SHA-256 room identifier and AES-GCM ciphertext authenticated with the revision.
  Treat room identifiers as private too. They authorize access to the ciphertext and deletion. Avoid logging
  request bodies. A host can observe traffic, deny service or replay an older snapshot to a new participant.
- A document is limited to 4 MiB and 200 cards. A write must match the current revision. A read with the
  current revision returns only the revision. Stop removes all ciphertext. A room expires 30 days after its
  last successful write. The production alarm removes expired data. The in-memory adapter enforces expiry
  on read and drops its memory at shutdown.
- One public gallery retains the last 100 distinct appearance presets. It accepts no executable code,
  user-supplied labels or site addresses. Repeated publication of the same appearance creates no duplicate.
  There are no publisher accounts or personal listings.
