//! The Brief (docs/BRIEF.md): each morning, what happened across the person's work, grouped into the efforts it
//! belongs to, ranked, every story with the messages and people behind it. Dia's Brief is the reference (its pipeline
//! and page, read from its app; nothing of Dia's is copied); Margin's rules are its own and live here, in code, so
//! both OSes share them and a model can't bend them.
//!
//! - [`ai`]: provider requests and checked answers.
//! - [`local`]: on-demand tab groups and a recap of this space’s recent activity.
//!
//! - [`event`]: what a source says happened, checked: one [`event::Event`] per PR, mail, message, meeting, visit…
//! - [`refs`]: the canonical name of what an event is about (a PR, a ticket, a doc), from addresses and text.
//! - [`ledger`]: the events kept, new and changed told apart from the same ([`ledger::Ledger::ingest`]).
//! - [`people`]: one person across apps (email, handle, full name).
//! - [`threads`]: events about the same thing joined, whatever app they came from.
//! - [`workstreams`]: the efforts, and the routing and linking rules a model's answers are held to.
//! - [`schedule`]: when a Brief is due, and the window it covers.
//!
//! **Where**: Margin.app's own folder, beside the library (macOS: `~/Library/Application Support/Margin/data/app/
//! brief/`; Windows: Margin's data folder), on this machine only: never in the library's set (so never synced to a
//! browser's copy), written as the data sets are (a temporary file, flushed, renamed; readable by its user only).
//! The log says counts, never a subject, a name, an address or a message. Settings' "Clear Brief data" is
//! [`Brief::clear`].

pub mod ai;
pub mod event;
pub mod ledger;
pub mod local;
pub mod people;
pub mod refs;
pub mod schedule;
pub mod threads;
pub mod workstreams;

use std::fs;
use std::io;
use std::path::Path;

/// The Brief's folder, inside the library's.
pub const DIR: &str = "brief";

/// Everything the Brief keeps: its events, its efforts and its runs, each in its own file under [`DIR`].
#[derive(Debug, Default)]
pub struct Brief {
    pub ledger: ledger::Ledger,
    pub workstreams: workstreams::Workstreams,
    pub runs: schedule::RunsStore,
}

impl Brief {
    /// The Brief whose files are in `root` (the library's folder), each read when first needed.
    pub fn beside(root: &Path) -> Brief {
        Brief {
            ledger: ledger::Ledger::beside(root),
            workstreams: workstreams::Workstreams::beside(root),
            runs: schedule::RunsStore::beside(root),
        }
    }

    /// One kept in memory only (a test's).
    pub fn in_memory() -> Brief {
        Brief {
            ledger: ledger::Ledger::in_memory(),
            workstreams: workstreams::Workstreams::in_memory(),
            runs: schedule::RunsStore::in_memory(),
        }
    }

    /// Everything forgotten (Settings' "Clear Brief data"): each file and its backup removed. The log's line, counts
    /// only.
    pub fn clear(&mut self) -> String {
        let lines = [self.ledger.clear(), self.workstreams.clear(), self.runs.clear()];
        lines.join("; ")
    }
}

/// A file and its backup removed; Err: the first kind that wasn't "not there".
pub(crate) fn remove_with_backup(path: &Path) -> Result<(), io::ErrorKind> {
    let mut failed = None;
    for p in [path.to_path_buf(), crate::data::store::bak_of(path)] {
        if let Err(e) = fs::remove_file(&p)
            && e.kind() != io::ErrorKind::NotFound
        {
            failed.get_or_insert(e.kind());
        }
    }
    failed.map_or(Ok(()), Err)
}

/// A file's JSON, read: Ok(None) when there's none, Err(the log's words) when it isn't readable or isn't JSON.
pub(crate) fn read_json(path: &Path) -> Result<Option<serde_json::Value>, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map(Some).map_err(|_| "not one of Margin's files".to_string()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("not readable ({})", e.kind())),
    }
}

/// Text kept: its control characters gone (a line break kept where `lines`), the ends trimmed, at most `max`
/// characters.
pub(crate) fn clean(s: &str, max: usize, lines: bool) -> String {
    let kept: String = s
        .chars()
        .filter(|&c| !c.is_control() || (lines && c == '\n'))
        .map(|c| if c == '\u{2028}' || c == '\u{2029}' { '\n' } else { c })
        .filter(|&c| lines || c != '\n')
        .collect();
    let cut: String = kept.trim().chars().take(max).collect();
    cut.trim_end().to_string()
}

/// Whether a time (ms since 1970) is one Margin keeps: finite, after 2000 and before 2200.
pub(crate) fn time_ok(t: f64) -> bool {
    t.is_finite() && (946_684_800_000.0..7_258_118_400_000.0).contains(&t)
}

#[cfg(test)]
pub(crate) mod testing;

#[cfg(test)]
#[path = "mod_tests.rs"]
mod tests;
