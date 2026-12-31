//! Bringing a person's things from another browser into the library: spaces, pinned tabs, folders, favorites, link rules
//! and the tabs left open. Pure: bytes in, changes out. No file is opened, no window, no message here.
//!
//! ```text
//! a browser's files ──read::read──▶ Plan ──look::look──▶ Look      what would come: nothing written
//!                                    │
//!                                    └──apply::bring──▶ Done       the new state and the run's record,
//!                                                                  apply::take_out the way back
//! ```
//!
//! What the other parts use:
//!
//! - **The Mac (or Windows) reads.** [`read::wanted`] says which files of a source's folder a format needs and how to
//!   hand each over (as it is, a property list or a database's rows as JSON, only its time and size); [`read::read`] takes them
//!   ([`read::Given`]) and answers a [`Plan`] or a [`Why`]. A bookmarks file the person chose: [`read::html::read`]. Which
//!   browsers there are, their folders and whether macOS guards them: [`crate::browsers::sources`]. The page never
//!   hands in a path or a plan.
//! - **The session** holds the last [`Plan`] and asks the library ([`crate::library::Library`], its part in `library.rs`
//!   here): `import_look`, `import_first` (the first start's one press: only while the library is as Margin made it),
//!   `import_plan`, `import_more` (the other bookmarks), `import_opens`, `take_out`, `import_since` (a source's row),
//!   `import_linked` (a copy of the extension linked: a space gets the profile it waits for). Each is one save and one
//!   round of observers, and answers only once it's on disk: a save that failed leaves nothing, in memory or in the
//!   files ([`Why::Save`]). [`Look::to_json`], [`Here::to_json`] and [`TakenOut::to_json`] are the page's messages but
//!   for their `step`; [`apply::left_groups`] is what See shows.
//! - **The caller sets the app's own "new tabs open in"** to the run's browser when [`Here::alone`] says the library has no
//!   other space: that setting is kept outside the library.
//!
//! The record of a run ([`record::Run`]) is in the library's collection `imports`, beside the first import's marks. It
//! holds ids and counts: no title and no address, and neither does the log. The titles of what stayed behind ([`Left`])
//! are in memory only.
//!
//! The same thing twice: a sidebar's things go by their own ids, bookmarks by their folders' names and their address
//! ([`plan::Rows`]), so a browser's own file, its bookmarks file and its extension give the same ids. What's there is left
//! as it is; what was brought once and is gone stays gone.

pub mod apply;
mod library;
pub mod look;
pub mod marks;
pub mod plan;
pub mod read;
pub mod record;

pub use apply::{Choice, Done, Here, TakenOut};
pub use look::Look;
pub use plan::{Left, LeftWhy, Plan};
pub use record::Run;

/// Why nothing was brought, as the page has a sentence for each.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Why {
    /// macOS didn't let Margin read it.
    Blocked,
    /// The file is there and can't be read.
    Broken,
    /// It reads, but its shape isn't one Margin knows.
    Unknown,
    /// Nothing in it to bring.
    Empty,
    /// The folder the person picked isn't that browser's.
    WrongFolder,
    /// The file the person picked has no bookmarks in it, or the browser no longer writes them where they can be read.
    NoBookmarks,
    /// It couldn't be saved: nothing changed.
    Save,
    Offline,
    /// One is running already.
    Busy,
    /// The first start's one press, with a library that has something of the person's in it.
    NotNew,
}

impl Why {
    pub const ALL: [Why; 10] = [
        Why::Blocked,
        Why::Broken,
        Why::Unknown,
        Why::Empty,
        Why::WrongFolder,
        Why::NoBookmarks,
        Why::Save,
        Why::Offline,
        Why::Busy,
        Why::NotNew,
    ];

    /// The word the page gets.
    pub const fn word(self) -> &'static str {
        match self {
            Why::Blocked => "blocked",
            Why::Broken => "broken",
            Why::Unknown => "unknown",
            Why::Empty => "empty",
            Why::WrongFolder => "wrongFolder",
            Why::NoBookmarks => "noBookmarks",
            Why::Save => "save",
            Why::Offline => "offline",
            Why::Busy => "busy",
            Why::NotNew => "notNew",
        }
    }
}

/// Links in one import, at most.
pub const LINKS_MAX: usize = 5_000;
/// A file, in bytes, at most: the reader of files checks it before reading, the readers here again.
pub const FILE_MAX: usize = 64 << 20;
/// A packed file unpacked, at most: checked before unpacking.
pub const UNPACKED_MAX: usize = 160 << 20;
/// An address's length, in bytes, at most (as `library/history.rs`).
pub const ADDRESS_MAX: usize = 2_048;

/// The app's name in the ids and the record when the things came from a bookmarks file of no browser in particular.
pub const FROM_FILE: &str = "file";

/// Whether an archive entry is a tab that was open in another browser when it was brought, not one the person closed
/// here: Reopen Closed Tab goes by it.
pub fn was_open_there(archive_id: &str) -> bool {
    use crate::browsers::sources::{Brings, source};
    archive_id.split_once(':').and_then(|(app, _)| source(app)).is_some_and(|s| s.brings == Brings::Sidebar)
}

#[cfg(test)]
mod tests;
