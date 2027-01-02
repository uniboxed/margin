//! The library's edit rules (docs/CORE-REFACTOR.md step 4): app/shared/library/library.ts over extension/state/model.ts,
//! transliterated function by function. The store itself is data/library.rs (`LibraryStore`).
//!
//! - [`js`]: the JavaScript semantics the rules rely on.
//! - [`state`]: the typed state (`stateOf`), its records and targets.
//! - [`values`]: the state back to stored values (`valuesOf`) and the changes between two (`diff`).
//! - [`snapshot`]: what the UI draws, as its text.
//! - [`model`]: model.ts's rules on the typed state.
//! - [`actions`]: the 59 actions and `perform` over them.
//! - [`changes`]: every change to a theme or a setting, kept in a list and taken back singly.
//! - [`fields`]: what can be changed of a theme and what each change is called, as the page's code has it.
//! - [`commands`]: the command bar's commands (their catalogue, what a window can run now, what each runs).
//! - [`ranking`]: the command bar's ranking (its rule and weights; the page's copy held to it by shared vectors).
//! - [`learned`]: what the command bar learned (the row picked for a text typed), kept beside the library.
//! - [`made_themes`]: the themes made here: made, deleted, put back.
//! - [`history`]: Margin's own browsing history (the pages visited in the tabs it hosts), kept beside the library, and
//!   its search for the command bar.
//! - [`import`]: each profile's set into the library once.
//! - [`object`]: the library object ([`Library`]): the store, the state kept per revision, perform, the import once,
//!   the host's env and observers, the session as the requests' sink; and library.js's entry ([`object::call`]).

pub mod actions;
pub mod add_on_code;
pub mod add_ons;
pub mod changes;
pub mod commands;
pub mod fields;
pub mod history;
pub mod import;
pub mod js;
pub mod learned;
pub mod made_themes;
pub mod model;
pub mod object;
pub mod picks;
pub mod ranking;
pub mod snapshot;
pub mod state;
pub mod toolbar;
pub mod values;

pub use object::{Library, LibraryHost, Performed, PicturesPruned, RequestSink};
// The shared vectors (tests/fixtures/library/), for every part's tests and the platforms' (margin-ffi's, with the
// system's sorter: the `vectors` feature, a dev-dependency's only).
#[cfg(any(test, feature = "vectors"))]
pub mod vectors;
