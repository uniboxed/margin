# No opening card for an app that is open (`feat/arcadia-details`, 2026-12-28)

Seen frame by frame on the real screen: from a space showing Settings to one showing Calculator, already open, "Opening Calculator…" was there for two frames. A browser's page had been spared that since `feat/quiet-loader`.

- **Its show stays quiet.** The pick covers the page area with a plain fill when every window it needs is open. An app's show then asked for its loader again without the fill. It now keeps it (`show_app`, margin-core `session/requests.rs`); a first open says "Opening …" as before.
- **What stands on the card isn't its edge.** As a space's own theme comes in, the old card's edges fade out. Margin's own parts lie at the card's box too, so Settings, the loader and the fill over it faded with them, and the loader's words shone through. Only what a theme draws round the card fades now (`host/overlay.ts` `edges`).
- **The fill's color** is the theme's loader's. Material and NeXTSTEP mix theirs, which is written back as `color(srgb …)` and was taken for none.

An app's own color isn't used for the fill: Margin never has it as a value, only drawn from the app's live window.
