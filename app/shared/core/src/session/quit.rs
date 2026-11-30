//! What Margin's quit prompt says (the Mac's QuitPrompt; Windows' the same): what quitting closes, counted. Web items
//! with a page (their browser windows closed, the items kept in their spaces), apps Margin started (quit), and apps the
//! person had open themselves that Margin hosts (given back as they were, left open). Numbers and Margin's own words
//! only: never a title, an address or an app's name.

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

#[cfg(test)]
mod tests {
    use super::QuitSummary;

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
