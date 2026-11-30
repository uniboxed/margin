//! Keys held as an app starts (Tirth, 2026-11-29: Music opened in safe mode when Margin started it as ⌘⌥↑ was still
//! held). Apps read the keyboard's modifier keys once as they start and act on them: Music turns on safe mode with ⌥
//! and ⌘ (read from the window server, `CGSInputModifierKeyState`, the same for every app: nothing can show one app other
//! keys), Music and Photos ask which library to open with ⌥, many apps don't reopen their windows with ⇧. Margin's own
//! shortcuts hold these keys (⌘⌥↑/↓ to the next row), so an app it has to start then is started only once they're let
//! go: its loader says which keys, and the switch to an app already running isn't held at all.
//!
//! Any OS's rule; the platform says which keys are held by these names and waits.

/// The keys that hold an app's start, in the order macOS writes them, each with its symbol.
const ORDER: [(&str, &str); 4] = [("control", "⌃"), ("option", "⌥"), ("shift", "⇧"), ("command", "⌘")];

/// The symbols of the held keys that hold an app's start, in macOS's order; empty: it starts now. Other keys (Fn, Caps
/// Lock) never hold it.
pub fn holding(held: &[String]) -> Vec<&'static str> {
    ORDER.iter().filter(|(name, _)| held.iter().any(|h| h == name)).map(|(_, symbol)| *symbol).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn the_keys_an_app_reads_as_it_starts_hold_its_start_in_macos_order() {
        assert_eq!(holding(&names(&["command", "option"])), vec!["⌥", "⌘"], "Margin's ⌘⌥↑: Music's safe mode");
        assert_eq!(holding(&names(&["shift", "control", "command", "option"])), vec!["⌃", "⌥", "⇧", "⌘"]);
        assert_eq!(holding(&names(&["option"])), vec!["⌥"], "a library's chooser");
    }

    #[test]
    fn nothing_held_or_only_other_keys_it_starts_now() {
        assert!(holding(&[]).is_empty());
        assert!(holding(&names(&["fn", "capslock", "nonsense"])).is_empty());
    }
}
