//! Opening Margin at sign-in (overlay retirement's G, 2026-12-02; Tirth chose the setting when the retirement was
//! planned): the rules; each OS supplies what it reads of its own registration and carries out what's asked (Windows:
//! the `Margin` value of `HKCU\…\CurrentVersion\Run`, `"<margin.exe>" --login`, and Settings › Apps › Startup's own
//! switch, `Explorer\StartupApproved\Run`, which Margin reads and never changes).
//!
//! - On by default, as the Mac's login item is (AppDelegate.swift `addLoginItemOnce`): registered once, at the first
//!   start; the marker (`imports.signInAdded`) kept in the library's set, so a registration the person removed is never
//!   made again by itself.
//! - The setting (Settings › Browsing, `openAtSignIn`) is the OS's reading at each draw, never kept: on writes the
//!   registration, off removes it; one the OS's own startup settings turned off is said, and pointed to, never
//!   overridden.
//! - A start at sign-in shows no window (it's up to serve the browsers' copies); a later launch shows the running
//!   Margin's window.

use serde_json::{Value, json};

use crate::json::Object;
use crate::library::Library;

/// The setting's name as the page draws it and asks for it (`updateSettings { patch: { openAtSignIn } }`).
pub const SETTING: &str = "openAtSignIn";
/// Drawn true when the OS's own startup settings turned Margin's registration off (Windows Settings › Apps › Startup).
pub const TURNED_OFF: &str = "openAtSignInTurnedOff";
/// The marker that the registration was made once: `imports.signInAdded`, in the library's set.
pub const IMPORTS: &str = "imports";
pub const ADDED: &str = "signInAdded";

/// What the OS has registered under Margin's name, against this executable's own registration.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Registered {
    /// Nothing.
    None,
    /// This executable's (its command exactly).
    Here,
    /// Margin's, for another copy of it (moved, or installed elsewhere): its command ends with the sign-in flag and
    /// names a `margin.exe`.
    Elsewhere,
    /// Something else under that name: never changed.
    Foreign,
}

/// The registration read (`value`: the command registered, None: none) against this executable's (`here`); `flag`:
/// the sign-in flag Margin's command ends with.
pub fn registered(value: Option<&str>, here: &str, flag: &str) -> Registered {
    let Some(v) = value else { return Registered::None };
    if v == here {
        return Registered::Here;
    }
    let lower = v.to_ascii_lowercase();
    if lower.ends_with(&format!(" {flag}")) && lower.contains("margin.exe\"") {
        Registered::Elsewhere
    } else {
        Registered::Foreign
    }
}

/// What a start does with the registration.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AtStart {
    /// The first start: registered (on by default), and marked.
    Register,
    /// Margin's, for another copy: pointed at this one (and marked).
    Repoint,
    Nothing,
}

/// A start's registration (`added`: the marker's there).
pub fn at_start(added: bool, now: Registered) -> AtStart {
    match now {
        Registered::Elsewhere => AtStart::Repoint,
        Registered::None if !added => AtStart::Register,
        _ => AtStart::Nothing,
    }
}

/// Whether the marker should be written after this start (a registration made, or one found already there).
pub fn marks(added: bool, now: Registered, did: AtStart) -> bool {
    !added && (did != AtStart::Nothing || now == Registered::Here)
}

/// The setting as a window draws it (the OS's reading, never kept): on when this executable is registered and the OS
/// hasn't turned it off; `turned_off`: the OS's own startup settings turned it off.
pub fn drawn(now: Registered, turned_off: bool) -> Object {
    let mut o = Object::new();
    o.insert(SETTING.into(), Value::Bool(now == Registered::Here && !turned_off));
    o.insert(TURNED_OFF.into(), Value::Bool(now == Registered::Here && turned_off));
    o
}

/// What the switch turned on or off asks of the OS.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ask {
    Write,
    Remove,
    Nothing,
}

/// The switch turned `on` or off: on writes this executable's registration (Margin's for another copy pointed here;
/// one the OS turned off is left to the OS's own settings: nothing); off removes Margin's (never another's).
pub fn asked(on: bool, now: Registered, turned_off: bool) -> Ask {
    match (on, now) {
        (true, Registered::None | Registered::Elsewhere) => Ask::Write,
        (true, Registered::Here) if turned_off => Ask::Nothing,
        (false, Registered::Here | Registered::Elsewhere) => Ask::Remove,
        _ => Ask::Nothing,
    }
}

/// Whether a start shows Margin's window: never at sign-in (a later launch shows it).
pub fn shows_window(at_sign_in: bool) -> bool {
    !at_sign_in
}

/// The marker's there (the registration was made once).
pub fn is_added(lib: &Library) -> bool {
    lib.item(IMPORTS, ADDED).is_some_and(|v| v.is_object())
}

/// The marker written at `at` (ms).
pub fn mark_added(lib: &Library, at: f64) {
    lib.apply(&[json!({ "collection": IMPORTS, "id": ADDED, "value": { "at": at } })], at);
}

#[cfg(test)]
mod tests {
    use super::*;

    const HERE: &str = r#""C:\Programs\Margin\margin.exe" --login"#;

    fn reg(v: Option<&str>) -> Registered {
        registered(v, HERE, "--login")
    }

    #[test]
    fn the_registration_read_is_this_copys_another_copys_or_somethings_else() {
        assert_eq!(reg(None), Registered::None);
        assert_eq!(reg(Some(HERE)), Registered::Here);
        assert_eq!(reg(Some(r#""D:\Old\Margin\margin.exe" --login"#)), Registered::Elsewhere, "moved");
        assert_eq!(reg(Some(r#""D:\Old\MARGIN.EXE" --LOGIN"#)), Registered::Elsewhere, "Windows' paths ignore case");
        assert_eq!(reg(Some(r#""C:\Other\other.exe" --login"#)), Registered::Foreign, "not a margin.exe");
        assert_eq!(reg(Some(r#""C:\Programs\Margin\margin.exe""#)), Registered::Foreign, "not Margin's command");
    }

    #[test]
    fn registered_once_at_the_first_start_another_copys_pointed_here_a_removal_kept() {
        assert_eq!(at_start(false, Registered::None), AtStart::Register, "on by default, the first start");
        assert_eq!(at_start(true, Registered::None), AtStart::Nothing, "removed since: never again by itself");
        assert_eq!(at_start(true, Registered::Elsewhere), AtStart::Repoint, "Margin moved: its own pointed here");
        assert_eq!(at_start(false, Registered::Elsewhere), AtStart::Repoint);
        assert_eq!(at_start(false, Registered::Foreign), AtStart::Nothing, "another's: never touched");
        assert_eq!(at_start(false, Registered::Here), AtStart::Nothing);
        assert!(marks(false, Registered::None, AtStart::Register));
        assert!(marks(false, Registered::Here, AtStart::Nothing), "there already: marked");
        assert!(!marks(false, Registered::Foreign, AtStart::Nothing), "another's: not marked (tried again)");
        assert!(!marks(true, Registered::None, AtStart::Nothing), "marked once");
    }

    #[test]
    fn the_switch_is_the_oss_reading_and_on_or_off_asks_it_never_over_its_own_settings() {
        let d = |r, off| Value::Object(drawn(r, off));
        assert_eq!(d(Registered::Here, false), json!({ "openAtSignIn": true, "openAtSignInTurnedOff": false }));
        assert_eq!(d(Registered::Here, true), json!({ "openAtSignIn": false, "openAtSignInTurnedOff": true }));
        assert_eq!(d(Registered::None, false), json!({ "openAtSignIn": false, "openAtSignInTurnedOff": false }));
        assert_eq!(d(Registered::Foreign, true), json!({ "openAtSignIn": false, "openAtSignInTurnedOff": false }));
        assert_eq!(asked(true, Registered::None, false), Ask::Write);
        assert_eq!(asked(true, Registered::Elsewhere, false), Ask::Write);
        assert_eq!(asked(true, Registered::Here, true), Ask::Nothing, "turned off in the OS's settings: left there");
        assert_eq!(asked(true, Registered::Here, false), Ask::Nothing, "on already");
        assert_eq!(asked(false, Registered::Here, false), Ask::Remove);
        assert_eq!(asked(false, Registered::Here, true), Ask::Remove, "off: Margin's removed whatever the OS said");
        assert_eq!(asked(false, Registered::Foreign, false), Ask::Nothing, "another's: never removed");
        assert_eq!(asked(true, Registered::Foreign, false), Ask::Nothing);
        assert!(!shows_window(true) && shows_window(false));
    }
}
