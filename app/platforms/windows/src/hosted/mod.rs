//! `margin.exe --hosted` (docs/HOSTED-WINDOWS-CHROMIUM.md §11 step 6): Margin's window hosting the library's items,
//! driven by margin-core's session, the page's own state margin-core's `Page`. Behind `--hosted` until a real-PC run
//! passes docs/windows/UNVERIFIED.md's hosting list; the default launch (the overlay shell) is untouched.
//!
//! 6a-1 (this): Margin's window and its page, the library over margin-core's data store, the session with the ports
//! Windows has, the settings and theme by margin-core's window source (`source`); what isn't here yet (the engine, the
//! copies' links, the Mac's jobs) answered neutrally and said in the log (`answers`).

pub mod answers;
pub mod ports;
pub mod source;
#[cfg(windows)]
pub mod win32;
pub mod window;
