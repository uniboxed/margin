//! Margin's quit prompt (the Mac's QuitPrompt and ShellQuit; Windows' the same): when it asks, what each choice does,
//! and what it says: what quitting closes, counted. Web items with a page (their browser windows closed, the items kept
//! in their spaces), apps Margin started (quit), and apps the person had open themselves that Margin hosts (given back as
//! they were, left open). Numbers and Margin's own words only: never a title, an address or an app's name. The Mac's
//! ShellQuit decides the choices in Swift until it switches.

/// The counts the prompt is made from (the shell's: its open items with a page, its engine's hosted apps).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct QuitSummary {
    pub tabs: usize,
    pub apps: usize,
    pub kept: usize,
}

impl QuitSummary {
    /// The prompt's words.
    pub fn note(&self) -> String {
        fn count(n: usize, one: &str, many: &str) -> String {
            if n == 1 { format!("1 {one}") } else { format!("{n} {many}") }
        }
        let (tabs, apps) = (self.tabs, self.apps);
        let mut out = match (tabs > 0, apps > 0) {
            (true, true) => format!(
                "Margin will close {} and quit {} it opened. Your tabs stay in their spaces, but unsaved work may be lost.",
                count(tabs, "open tab", "open tabs"),
                count(apps, "app", "apps")
            ),
            (true, false) => format!(
                "Margin will close {}. {}, but unsaved work may be lost.",
                count(tabs, "open tab", "open tabs"),
                if tabs == 1 { "It stays in its space" } else { "They stay in their spaces" }
            ),
            (false, true) => {
                format!("Margin will quit {} it opened. Unsaved work may be lost.", count(apps, "app", "apps"))
            }
            (false, false) => "Nothing Margin opened is running.".to_string(),
        };
        if self.kept > 0 {
            out += &format!(
                " {} open.",
                count(self.kept, "app you opened yourself stays", "apps you opened yourself stay")
            );
        }
        out
    }
}

/// What the person chose in the prompt (QuitPrompt.swift `QuitChoice`): Quit (its button, Return, the quit key again),
/// Always quit, Cancel (Escape, its button, a press in one of Margin's windows), or `Left`: taken down because something
/// else took the keys or the front (a press in another app's window, another app in front).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum QuitChoice {
    Quit,
    Always,
    Cancel,
    Left,
}

impl QuitChoice {
    /// The prompt page's word for it (`quit`, `always`, `cancel`, `left`).
    pub fn parse(word: &str) -> Option<QuitChoice> {
        match word {
            "quit" => Some(QuitChoice::Quit),
            "always" => Some(QuitChoice::Always),
            "cancel" => Some(QuitChoice::Cancel),
            "left" => Some(QuitChoice::Left),
            _ => None,
        }
    }
}

/// What a choice does (ShellQuit.swift): quit as Margin always does; stop asking (the setting off); the keys back where
/// they were.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct QuitDo {
    pub quit: bool,
    pub stop_asking: bool,
    pub keys_back: bool,
}

pub fn after(choice: QuitChoice) -> QuitDo {
    match choice {
        QuitChoice::Quit => QuitDo { quit: true, ..QuitDo::default() },
        QuitChoice::Always => QuitDo { quit: true, stop_asking: true, ..QuitDo::default() },
        QuitChoice::Cancel => QuitDo { keys_back: true, ..QuitDo::default() },
        // (Nothing given back: what took the keys or the front has them.)
        QuitChoice::Left => QuitDo::default(),
    }
}

/// Whether a quit asks first: only the person's own quit key (`by_key`), with asking on (`setting`); a quit that isn't
/// the key (the menu's, the Dock's, a new build, logging out) never asks.
pub fn asks(by_key: bool, setting: bool) -> bool {
    by_key && setting
}

#[cfg(test)]
mod tests {
    use super::{QuitChoice, QuitDo, QuitSummary, after, asks};

    #[test]
    fn what_each_choice_does() {
        // (ShellQuit.swift: Quit quits; Always quit quits and stops asking; Cancel gives the keys back where they were;
        // taken down by something else, nothing is given back: what took the keys has them.)
        assert_eq!(after(QuitChoice::Quit), QuitDo { quit: true, stop_asking: false, keys_back: false });
        assert_eq!(after(QuitChoice::Always), QuitDo { quit: true, stop_asking: true, keys_back: false });
        assert_eq!(after(QuitChoice::Cancel), QuitDo { quit: false, stop_asking: false, keys_back: true });
        assert_eq!(after(QuitChoice::Left), QuitDo::default());
    }

    #[test]
    fn only_the_persons_key_asks_and_only_with_asking_on() {
        assert!(asks(true, true));
        assert!(!asks(true, false), "Always quit chosen once: the key quits at once");
        assert!(!asks(false, true), "the menu's quit, a new build, logging out: never asks");
        assert!(!asks(false, false));
    }

    #[test]
    fn the_pages_words() {
        assert_eq!(QuitChoice::parse("quit"), Some(QuitChoice::Quit));
        assert_eq!(QuitChoice::parse("always"), Some(QuitChoice::Always));
        assert_eq!(QuitChoice::parse("cancel"), Some(QuitChoice::Cancel));
        assert_eq!(QuitChoice::parse("left"), Some(QuitChoice::Left));
        assert_eq!(QuitChoice::parse("Quit"), None);
        assert_eq!(QuitChoice::parse(""), None);
    }
    fn note(tabs: usize, apps: usize, kept: usize) -> String {
        QuitSummary { tabs, apps, kept }.note()
    }

    #[test]
    fn what_quitting_closes_in_numbers() {
        assert_eq!(
            note(3, 2, 0),
            "Margin will close 3 open tabs and quit 2 apps it opened. Your tabs stay in their spaces, but unsaved work may be lost."
        );
        assert_eq!(
            note(1, 1, 0),
            "Margin will close 1 open tab and quit 1 app it opened. Your tabs stay in their spaces, but unsaved work may be lost."
        );
        assert_eq!(note(1, 0, 0), "Margin will close 1 open tab. It stays in its space, but unsaved work may be lost.");
        assert_eq!(
            note(4, 0, 0),
            "Margin will close 4 open tabs. They stay in their spaces, but unsaved work may be lost."
        );
        assert_eq!(note(0, 1, 0), "Margin will quit 1 app it opened. Unsaved work may be lost.");
        assert_eq!(note(0, 3, 0), "Margin will quit 3 apps it opened. Unsaved work may be lost.");
        assert_eq!(
            note(0, 1, 1),
            "Margin will quit 1 app it opened. Unsaved work may be lost. 1 app you opened yourself stays open."
        );
        assert_eq!(note(0, 0, 2), "Nothing Margin opened is running. 2 apps you opened yourself stay open.");
        assert_eq!(note(0, 0, 0), "Nothing Margin opened is running.");
    }
}
