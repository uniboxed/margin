# Hosting on Workers Free (`feat/arcadia-workspace`, 2026-12-11)

This updates the unconfigured endpoints in 2026-12-11-arcadia-sharing.md and the initial theme store plan.
Both services run on the margin account's existing workers.dev subdomain. The workspace server is contacted
only for explicit online actions. Local boards and featured Boosts still work offline. Unchanged boards
progressively slow their checks to about twice per minute. An empty MARGIN_WORKSPACE_URL disables sharing.
The theme store opens from Settings and verifies the signed catalog with its pinned public key.

The original R2 plan could incur [usage charges](https://developers.cloudflare.com/r2/pricing/). The theme
store uses SQLite-backed Durable Objects for content-addressed packages and the signed catalog. A transaction
writes each file in 96 KiB parts. Older catalog builds cannot replace newer generations. D1 keeps the existing
review records and the limiter remains SQLite-backed. The two Workers use separate rate limit namespaces.
Public version previews are disabled. See [operations](../cloud/themes/README.md) for quota behavior.

Checked the account subscriptions before and after deployment, the actual Worker bindings and all three
namespaces. No subscription, payment method, domain or AI service was added. Reaching free limits can interrupt
service. Changing plans or adding paid services requires a separate cost decision. The live checks used a
disposable Easel, the empty public gallery and the signed catalog. No user board or theme was published.
