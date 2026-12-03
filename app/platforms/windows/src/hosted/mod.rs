//! Margin on Windows (docs/HOSTED-WINDOWS-CHROMIUM.md §11 step 6): Margin's window hosting the library's items, driven
//! by margin-core's session, the page's own state margin-core's `Page`. `margin.exe`'s default launch since
//! 2026-12-02 (`--hosted`, its earlier flag, the same; the overlay shell removed: overlay retirement's G and H).
//!
//! 6a-1 (this): Margin's window and its page, the library over margin-core's data store, the session with the ports
//! Windows has, the settings and theme by margin-core's window source (`source`); what isn't here yet (the engine, the
//! copies' links, the Mac's jobs) answered neutrally and said in the log (`answers`).

pub mod answers;
pub mod apps;
#[cfg(windows)]
pub mod apps_win32;
pub mod close;
pub mod engine;
#[cfg(windows)]
pub mod engine_win32;
pub mod frame_host;
pub mod keys;
pub mod links;
pub mod open;
pub mod ports;
pub mod recovery;
pub mod source;
pub mod starter;
#[cfg(test)]
mod tests;
#[cfg(windows)]
pub mod win32;
pub mod window;

use serde_json::{Value, json};

/// What the session is told as Margin starts, in order (the Mac's ShellHostedGlue): the library open (the first run:
/// with no space, one made to start in, margin-core session/first_run.rs), then its window, before its page loads.
pub fn launch_inputs(window: i64) -> [Value; 2] {
    [json!({ "type": "firstRun" }), json!({ "type": "windowOpened", "window": window })]
}

/// What it's told when a window's page is drawn (the first run's space's editor opened there, the first time).
pub fn page_drawn(window: i64) -> Value {
    json!({ "type": "pageDrawn", "window": window })
}
