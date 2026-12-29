//! Ask: the talk with the AI a person chose, and which AI that is (docs/BRIEF.md has the AI there was before). What its
//! page may ask (`ask.*`, `ai.*`: the page's list is app/shared/ui/ask/messages.ts, compared by tests/ask-messages.test.ts)
//! comes here through the page's one door (session/ui.rs `ui_request`), on every OS. Nothing answers yet: each says so,
//! in a word the page can tell from a mistake ([`not_there_yet`]).
//!
//! The app's words to the page are two pushes of their own, `ask` (`{ chat, rev, add }`) and `ai` (`{ rows }`), never
//! part of the state that goes with every change.

pub mod facts;

use serde_json::{Map, Value, json};

/// What a page may ask of Ask, and of the AIs.
pub const NAMES: [&str; 13] = [
    "ask.open",
    "ask.new",
    "ask.pick",
    "ask.delete",
    "ask.send",
    "ask.stop",
    "ask.press",
    "ask.sent",
    "ai.list",
    "ai.use",
    "ai.model",
    "ai.setup",
    "ai.stop",
];

/// One of [`NAMES`], asked by a page (its window's number, when it said one): where it goes, as `ui_request` says it.
pub fn asked(_name: &str, _payload: &Map<String, Value>, _window: Option<i64>) -> Value {
    not_there_yet()
}

/// The answer of what isn't built yet: a `code` the page reads (ui/ask/messages.ts `Answer`), the words for the log.
pub fn not_there_yet() -> Value {
    json!({ "route": "answer", "value": { "ok": false, "code": "notYet", "error": "not there yet" } })
}
