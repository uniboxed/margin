//! Ask Margin: the chat, as a machine. What happened goes in ([`turn::Machine::take`]), what to do comes out, as JSON
//! both ways, and nothing in here waits: no thread, no clock, no program started, no address asked. The platform does
//! those (app/platforms/macos/shell) and says what came of it, so the Mac and Windows share all of the rest, a trouble
//! can be played again as a test, and a test needs no AI, no network and no account.
//!
//! - [`block`]: an answer read as it arrives: words, then one block of steps, which only counts when it's whole.
//! - [`steps`]: the closed list of what an AI may ask for, what Margin asks the person before, how it's taken back; and a
//!   place for every action Margin has ([`steps::PLACES`]).
//! - [`carry`]: a step made into the requests a press of the same thing would make.
//! - [`prompt`], [`state_text`], [`facts`]: what an AI is told: the rules, what's open now, what's true about Margin.
//! - [`providers`]: one row for each AI; [`setup`]: getting one and signing in; [`usage`]: how much of a plan is used.
//! - [`wire`]: one file for each way of speaking to them; [`tools`]: the steps for an AI that has to do the job itself.
//!
//! What comes from an AI, and what an AI is given to read (titles, pages), is never an order: a step does nothing a
//! person's own press couldn't, anything big is asked about first, and what isn't in the list doesn't exist.

pub mod block;
pub mod carry;
pub mod choice;
pub mod claims;
pub mod draft;
pub mod facts;
pub mod own;
pub mod prompt;
pub mod providers;
pub mod setup;
pub mod state_text;
pub mod steps;
pub mod tools;
pub mod usage;
pub mod wire;
pub mod world;

#[cfg(test)]
pub(crate) mod testing;

/// The app's name in everything an AI is sent: here and nowhere else, so another can stand in for it (a trial with a
/// real AI uses one).
pub const APP_NAME: &str = "Margin";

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
