//! What Margin knows about itself, to answer a question about it truly: its settings, keys, commands and themes, and what
//! a thing in it is, a line each. Made from the code at each build (scripts/facts.ts: `dist/app/facts.json`) and handed
//! over by the app at its start ([`set`]), so nothing made is kept in git and none of it is told from memory.

use std::sync::{Arc, RwLock};

use serde::Deserialize;

/// The app's file of it, beside its page.
pub const FILE: &str = "facts.json";

/// One thing that can be said: `kind` is what it's about (`thing` so far), `words` what else it's called.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct Line {
    pub id: String,
    pub kind: String,
    pub name: String,
    #[serde(default)]
    pub words: Vec<String>,
    pub text: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
pub struct Facts {
    pub lines: Vec<Line>,
}

static NOW: RwLock<Option<Arc<Facts>>> = RwLock::new(None);

/// The file's bytes as the build wrote them, read; `None` when they're something else.
pub fn read(file: &[u8]) -> Option<Facts> {
    serde_json::from_slice(file).ok()
}

/// The app hands the file over. False (and what was known stays) when it can't be read.
pub fn set(file: &[u8]) -> bool {
    let Some(facts) = read(file) else { return false };
    // (A lock whose writer failed still holds what was there.)
    *NOW.write().unwrap_or_else(|e| e.into_inner()) = Some(Arc::new(facts));
    true
}

/// What's known now: nothing before the app has handed it over.
pub fn now() -> Arc<Facts> {
    NOW.read().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A file of the build's shape (tests/facts.test.ts holds the two to one another).
    const FIXTURE: &[u8] = include_bytes!("../../../../../tests/fixtures/facts.json");

    #[test]
    fn whats_handed_over_is_known_and_a_file_that_cant_be_read_changes_nothing() {
        assert_eq!(*now(), Facts::default());
        assert!(set(FIXTURE));
        let line = now().lines[1].clone();
        assert_eq!((line.id.as_str(), line.kind.as_str(), line.words.len()), ("archive", "thing", 2));
        for bad in [&b""[..], b"{", b"[]", b"{}", b"\xff", br#"{"lines":[{"id":"archive"}]}"#] {
            assert!(!set(bad));
        }
        assert_eq!(now().lines.len(), 2);
    }

    #[test]
    fn a_newer_files_other_parts_are_passed_over() {
        let facts = read(br#"{"v":2,"fields":[{"id":"gap"}],"lines":[]}"#);
        assert_eq!(facts, Some(Facts::default()));
    }
}
