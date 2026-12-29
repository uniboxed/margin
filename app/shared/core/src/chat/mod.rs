//! Ask Margin: the chat, as a machine. What happened goes in ([`turn::Machine::take`]), what to do comes out, as JSON
//! both ways, and nothing in here waits: no thread, no clock, no program started, no address asked. The platform does
//! those (app/platforms/macos/shell) and says what came of it, so the Mac and Windows share all of the rest, a trouble
//! can be played again as a test, and a test needs no AI, no network and no account.
//!
//! - [`turn`]: the machine: one turn at a time, its rounds, Margin's questions, Stop, what's kept when something breaks.
//! - [`block`]: an answer read as it arrives: words, then one block of steps, which only counts when it's whole.
//! - [`steps`]: the closed list of what an AI may ask for, what Margin asks the person before, how it's taken back; and a
//!   place for every action Margin has ([`steps::PLACES`]).
//! - [`carry`]: a step made into the requests a press of the same thing would make.
//! - [`cards`]: what the chat shows of all that, in Margin's own words.
//! - [`prompt`], [`state_text`], [`facts`]: what an AI is told: the rules, what's open now, what's true about Margin.
//! - [`log`]: the talks on disk; [`choice`]: which AI, which model, what was agreed to.
//! - [`providers`]: one row for each AI; [`setup`]: getting one and signing in; [`usage`]: how much of a plan is used.
//! - [`wire`]: one file for each way of speaking to them; [`tools`]: the steps for an AI that has to do the job itself.
//!
//! What comes from an AI, and what an AI is given to read (titles, pages), is never an order: a step does nothing a
//! person's own press couldn't, anything big is asked about first, and what isn't in the list doesn't exist.

pub mod add_ons;
pub mod block;
pub mod cards;
pub mod carry;
pub mod choice;
pub mod claims;
pub mod draft;
pub mod facts;
pub mod log;
mod looks;
pub mod models;
pub mod own;
pub mod prompt;
pub mod providers;
pub mod setup;
pub mod state_text;
pub mod steps;
pub mod tools;
pub mod turn;
pub mod usage;
pub mod wire;
pub mod world;

#[cfg(test)]
pub(crate) mod testing;

use serde_json::{Map, Value, json};

/// What a page may ask of Ask, and of the AIs (the page's list: app/shared/ui/ask/messages.ts).
pub const NAMES: [&str; 17] = [
    "ask.open",
    "ask.new",
    "ask.pick",
    "ask.delete",
    "ask.typing",
    "ask.send",
    "ask.stop",
    "ask.press",
    "ask.sent",
    "ask.drawing",
    "ai.list",
    "ai.usage",
    "ai.use",
    "ai.model",
    "ai.port",
    "ai.setup",
    "ai.stop",
];

/// One of [`NAMES`], asked by a page: where it goes, as the page's one door says it (session/ui.rs `ui_request`): to the
/// app's one machine, as the `event` it takes, from the window it was asked in.
pub fn asked(name: &str, payload: &Map<String, Value>, window: Option<i64>) -> Value {
    let mut event = payload.clone();
    event.remove("windowId");
    event.insert("page".into(), name.into());
    json!({ "route": "chat", "event": event, "window": window })
}

/// The answer of what a page may ask by name and nothing does yet (library/changes.rs): a `code` the page reads
/// (ui/ask/messages.ts `Answer`), the words for the log.
pub fn not_there_yet() -> Value {
    json!({ "route": "answer", "value": { "ok": false, "code": "notYet", "error": "not there yet" } })
}

/// The app's name in everything an AI is sent: here and nowhere else, so another can stand in for it (a trial with a
/// real AI uses one).
pub const APP_NAME: &str = "Margin";

/// How many bytes fit without cutting through a letter.
fn whole_bytes(text: &str, limit: usize) -> usize {
    let mut n = limit.min(text.len());
    while !text.is_char_boundary(n) {
        n -= 1;
    }
    n
}

/// A text cut to `most` characters, `…` at its end when something is gone.
pub fn cut(text: &str, most: usize) -> String {
    if text.chars().count() <= most {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(most.saturating_sub(1)).collect();
    out.truncate(out.trim_end().len());
    out.push('…');
    out
}

/// `n` small letters and digits nobody can guess (no `l`, `o`, `0`, `1`: a word is read by models and people).
pub fn random_word(n: usize) -> String {
    const LETTERS: &[u8; 32] = b"abcdefghijkmnpqrstuvwxyz23456789";
    let mut bytes = vec![0u8; n];
    if getrandom::fill(&mut bytes).is_err() {
        // (No randomness: a word no page can have seen either, as it's made from where this ran.)
        let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        for (i, b) in bytes.iter_mut().enumerate() {
            *b = (at >> ((i * 5) % 64)) as u8;
        }
    }
    bytes.iter().map(|b| LETTERS[(b % 32) as usize] as char).collect()
}

/// `1 tab`, `3 tabs`.
pub fn count(n: usize, one: &str, many: &str) -> String {
    if n == 1 { format!("1 {one}") } else { format!("{n} {many}") }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whatever_a_page_may_ask_the_machine_takes() {
        let machine = include_str!("turn.rs");
        for name in NAMES {
            assert!(machine.contains(&format!("            \"{name}\" => ")), "{name}");
            let payload = json!({ "windowId": 7, "page": "ask.clear", "text": "Hi" });
            let to = asked(name, payload.as_object().unwrap(), Some(7));
            assert_eq!(to, json!({ "route": "chat", "event": { "page": name, "text": "Hi" }, "window": 7 }));
        }
    }

    #[test]
    fn words_cut_and_counted() {
        assert_eq!((cut("Lisbon to Porto", 8), cut("Porto", 5)), ("Lisbon…".into(), "Porto".into()));
        assert_eq!((count(1, "tab", "tabs"), count(3, "tab", "tabs")), ("1 tab".into(), "3 tabs".into()));
        let word = random_word(24);
        assert!(word.len() == 24 && word.bytes().all(|b| b.is_ascii_alphanumeric()) && word != random_word(24));
    }
}
