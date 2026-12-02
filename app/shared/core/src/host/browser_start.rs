//! Starting Chrome or Edge for a profile's web items (docs/HOSTED-WINDOWS-CHROMIUM.md §3.3, §4.4), the rules; each OS
//! supplies the launch, whether the browser runs, and its folders (Chromium's `Local State`).
//!
//! A space knows its profile by its copy's link id (`p-…`); a browser starts a profile by its folder (`Default`,
//! `Profile 1`), which an extension can't read. So the folder of a copy is learned by evidence, never guessed: Margin
//! starts the browser itself, not running before, in one folder (`--profile-directory`, no window of its own), and the
//! first copy of that browser to link soon after is that folder's (only that profile loads). Kept in the app's
//! `browser.json` (`Folders`). A browser running before the launch is never evidence: whatever links then may be any of
//! its profiles.
//!
//! Folder names can carry a person's own profile name: the log says Chromium's own (`Default`, `Profile N`, `Guest
//! Profile`, `System Profile`) as they are, any other hashed (`folder#<number>`).

use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::data::profiles::ReadProfile;

/// A link this long after Margin's launch of a browser still counts as that launch's evidence (the browser started, its
/// profile loaded, its copy's service worker up and linked: seen within 1 s on the PC; a slow disk, a first run).
pub const EVIDENCE_WITHIN: f64 = 30.0;

/// The copies' folders, by `<browser>:<profile>` (the app's `browser.json`, `{ "folders": { … } }`).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Folders {
    map: BTreeMap<String, String>,
}

fn key(browser: &str, profile: &str) -> String {
    format!("{browser}:{profile}")
}

impl Folders {
    /// From `browser.json`'s text; anything not read is none known.
    pub fn read(text: &str) -> Folders {
        let mut map = BTreeMap::new();
        if let Ok(Value::Object(o)) = serde_json::from_str::<Value>(text)
            && let Some(Value::Object(f)) = o.get("folders")
        {
            for (k, v) in f {
                if let Some(v) = v.as_str().filter(|v| valid_folder(v)) {
                    map.insert(k.clone(), v.to_string());
                }
            }
        }
        Folders { map }
    }

    /// Its text for `browser.json`.
    pub fn text(&self) -> String {
        json!({ "folders": self.map }).to_string()
    }

    pub fn get(&self, browser: &str, profile: &str) -> Option<&str> {
        self.map.get(&key(browser, profile)).map(String::as_str)
    }

    /// A copy's folder, learned (true: it changed). Another copy said before to be that folder's is forgotten: one
    /// folder, one copy (a profile's extension reinstalled has a new link id).
    pub fn learn(&mut self, browser: &str, profile: &str, folder: &str) -> bool {
        if !valid_folder(folder) || self.get(browser, profile) == Some(folder) {
            return false;
        }
        let prefix = format!("{browser}:");
        self.map.retain(|k, f| !(k.starts_with(&prefix) && f == folder));
        self.map.insert(key(browser, profile), folder.to_string());
        true
    }

    /// The copy learned to be that folder's (one folder, one copy: `learn`), if any.
    pub fn profile_of(&self, browser: &str, folder: &str) -> Option<&str> {
        let prefix = format!("{browser}:");
        self.map.iter().find(|(k, f)| k.starts_with(&prefix) && *f == folder).map(|(k, _)| &k[prefix.len()..])
    }
}

/// A folder name as Chromium's command line takes it (`--profile-directory`): a plain name, no path, nothing quoted.
pub fn valid_folder(folder: &str) -> bool {
    !folder.is_empty()
        && folder.chars().count() <= 100
        && !folder.contains(['\\', '/', ':', '"', '\0'])
        && folder != "."
        && folder != ".."
}

/// A folder as the log says it: Chromium's own names as they are, any other hashed (it may be a person's name).
pub fn logged_folder(folder: &str) -> String {
    let own = matches!(folder, "Default" | "Guest Profile" | "System Profile")
        || folder.strip_prefix("Profile ").is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
    if own {
        return folder.to_string();
    }
    let hash = folder.bytes().fold(5381u32, |h, b| h.wrapping_mul(33).wrapping_add(u32::from(b)));
    format!("folder#{}", hash % 10000)
}

/// What to do for a web item whose profile's copy isn't linked.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Start {
    /// Start the browser in this folder (`--profile-directory`, no window of its own); `evidence`: the first copy of
    /// it to link soon after is that folder's (it wasn't running).
    Launch { folder: String, evidence: bool },
    /// Nothing Margin can start: why, as the person is told it.
    Cannot(String),
}

/// What starts profile `profile`'s copy of `browser` (its name for the person: `name`): its folder known, the browser
/// started in it (evidence only if it wasn't running); not known: while the browser isn't running, started in the
/// folder it used last (`last_used`, its `Local State`'s), whose copy is then learned; running, nothing Margin can tell
/// apart.
pub fn plan(name: &str, known: Option<&str>, running: bool, last_used: Option<&str>) -> Start {
    match (known, running) {
        (Some(folder), _) => Start::Launch { folder: folder.to_string(), evidence: !running },
        (None, false) => match last_used.filter(|f| valid_folder(f)) {
            Some(folder) => Start::Launch { folder: folder.to_string(), evidence: true },
            None => Start::Launch { folder: "Default".into(), evidence: true },
        },
        (None, true) => {
            Cannot(format!("this space's {name} profile isn't open: open it in {name}, then pick the item again"))
        }
    }
}

use Start::Cannot;

/// A launch Margin made: its browser, its folder, whether that counts as evidence (the browser wasn't running), when.
#[derive(Clone, Debug, PartialEq)]
pub struct Launched {
    pub browser: String,
    pub folder: String,
    pub evidence: bool,
    pub at: f64,
}

impl Launched {
    /// A copy that linked at `now`: its folder learned when it's that launch's evidence (the same browser, the first to
    /// link, within `EVIDENCE_WITHIN`). The caller forgets the launch after its first link either way.
    pub fn evidence_of(&self, browser: &str, now: f64) -> Option<&str> {
        (self.evidence && browser == self.browser && now >= self.at && now - self.at <= EVIDENCE_WITHIN)
            .then_some(self.folder.as_str())
    }
}

/// A browser's profiles from its `Local State` (read only): the folders it has, and the one it used last.
pub fn local_state(text: &str) -> (Vec<String>, Option<String>) {
    let Ok(v) = serde_json::from_str::<Value>(text) else { return (Vec::new(), None) };
    let profile = v.get("profile");
    let mut folders: Vec<String> = profile
        .and_then(|p| p.get("info_cache"))
        .and_then(Value::as_object)
        .map(|o| o.keys().filter(|k| valid_folder(k)).cloned().collect())
        .unwrap_or_default();
    folders.sort();
    let last = profile.and_then(|p| p.get("last_used")).and_then(Value::as_str).filter(|f| valid_folder(f));
    (folders, last.map(str::to_string))
}

/// A name the browser gave a profile, kept at most (characters).
const NAME_MAX: usize = 100;

/// A browser's own names for its profiles from its `Local State` (read only: `profile.info_cache[folder].name`), as
/// margin-core's `BrowserProfiles::use_browser_names` takes a browser's read: each folder as the browser's id, its name
/// (trimmed, up to 100 characters), and the copy learned to be that folder's (`Folders`), so its profile is named as
/// the person named it in the browser. In folders' order; a folder with no name is left out.
pub fn local_state_names(text: &str, browser: &str, folders: &Folders) -> Vec<ReadProfile> {
    let Ok(v) = serde_json::from_str::<Value>(text) else { return Vec::new() };
    let Some(cache) = v.get("profile").and_then(|p| p.get("info_cache")).and_then(Value::as_object) else {
        return Vec::new();
    };
    let mut out: Vec<ReadProfile> = cache
        .iter()
        .filter(|(folder, _)| valid_folder(folder))
        .filter_map(|(folder, info)| {
            let name: String = info.get("name")?.as_str()?.trim().chars().take(NAME_MAX).collect();
            (!name.is_empty()).then(|| ReadProfile {
                server_id: folder.clone(),
                name,
                margin: folders.profile_of(browser, folder).map(str::to_string),
            })
        })
        .collect();
    out.sort_by(|a, b| a.server_id.cmp(&b.server_id));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_known_folder_is_started_counted_as_evidence_only_when_the_browser_wasnt_running() {
        assert_eq!(
            plan("Edge", Some("Profile 2"), false, Some("Default")),
            Start::Launch { folder: "Profile 2".into(), evidence: true }
        );
        assert_eq!(
            plan("Edge", Some("Profile 2"), true, None),
            Start::Launch { folder: "Profile 2".into(), evidence: false },
            "running: it opens that profile, nothing learned from what links"
        );
    }

    #[test]
    fn an_unknown_folder_is_the_last_used_ones_while_the_browser_is_closed_and_none_while_it_runs() {
        assert_eq!(
            plan("Edge", None, false, Some("Profile 1")),
            Start::Launch { folder: "Profile 1".into(), evidence: true }
        );
        assert_eq!(plan("Edge", None, false, None), Start::Launch { folder: "Default".into(), evidence: true });
        assert_eq!(
            plan("Edge", None, false, Some("..\\x")),
            Start::Launch { folder: "Default".into(), evidence: true }
        );
        match plan("Edge", None, true, Some("Profile 1")) {
            Start::Cannot(why) => assert!(why.contains("open it in Edge"), "{why}"),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn a_launchs_evidence_is_its_browsers_first_link_soon_after_never_one_running_before() {
        let l = Launched { browser: "edge".into(), folder: "Profile 1".into(), evidence: true, at: 10.0 };
        assert_eq!(l.evidence_of("edge", 11.0), Some("Profile 1"));
        assert_eq!(l.evidence_of("chrome", 11.0), None, "another browser's copy");
        assert_eq!(l.evidence_of("edge", 10.0 + EVIDENCE_WITHIN + 1.0), None, "too late to be its");
        assert_eq!(l.evidence_of("edge", 9.0), None, "before it");
        let running = Launched { evidence: false, ..l };
        assert_eq!(running.evidence_of("edge", 11.0), None, "the browser ran before: never");
    }

    #[test]
    fn the_folders_kept_one_copy_a_folder_read_back_as_written() {
        let mut f = Folders::default();
        assert!(f.learn("edge", "p-a", "Profile 1"));
        assert!(!f.learn("edge", "p-a", "Profile 1"), "the same: no change");
        assert!(f.learn("edge", "p-b", "Profile 1"), "a new copy of that folder (reinstalled)");
        assert_eq!(f.get("edge", "p-a"), None, "the folder's old copy forgotten");
        assert!(f.learn("chrome", "p-c", "Profile 1"), "another browser's folder of that name");
        assert_eq!(f.get("edge", "p-b"), Some("Profile 1"));
        assert!(!f.learn("edge", "p-d", "a\\b"), "not a folder name");
        assert_eq!(Folders::read(&f.text()), f);
        assert_eq!(Folders::read("{\"folders\":{\"edge:p-x\":\"..\",\"edge:p-y\":3}}"), Folders::default());
        assert_eq!(Folders::read("not json"), Folders::default());
    }

    #[test]
    fn a_folder_its_browser_named_is_said_as_it_is_a_persons_name_never() {
        for own in ["Default", "Profile 1", "Profile 12", "Guest Profile", "System Profile"] {
            assert_eq!(logged_folder(own), own);
        }
        for named in ["Ana's work", "Profile x", "Profile ", "profile 1"] {
            let said = logged_folder(named);
            assert!(said.starts_with("folder#") && !said.contains(named.trim()), "{named} → {said}");
        }
    }

    #[test]
    fn local_states_names_each_folders_with_the_copy_learned_to_be_it() {
        let long = "n".repeat(150);
        let text = format!(
            r#"{{"profile":{{"info_cache":{{"Profile 1":{{"name":"  Work "}},"Default":{{"name":"Personal"}},"Profile 2":{{"name":""}},"Profile 3":{{}},"../x":{{"name":"bad"}},"Profile 4":{{"name":"{long}"}}}}}}}}"#
        );
        let mut folders = Folders::default();
        folders.learn("edge", "p-work", "Profile 1");
        folders.learn("chrome", "p-other", "Default");
        let names = local_state_names(&text, "edge", &folders);
        let seen: Vec<(&str, usize, Option<&str>)> =
            names.iter().map(|p| (p.server_id.as_str(), p.name.chars().count(), p.margin.as_deref())).collect();
        assert_eq!(seen, [("Default", 8, None), ("Profile 1", 4, Some("p-work")), ("Profile 4", 100, None)]);
        assert_eq!(names[1].name, "Work", "trimmed");
        assert_eq!(folders.profile_of("chrome", "Default"), Some("p-other"), "another browser's copy: not edge's");
        assert!(local_state_names("x", "edge", &folders).is_empty());
        assert!(local_state_names("{}", "edge", &folders).is_empty());
    }

    #[test]
    fn local_states_folders_and_the_one_used_last() {
        let text = r#"{"profile":{"info_cache":{"Default":{"name":"Person 1"},"Profile 1":{"name":"Work"},"../x":{}},"last_used":"Profile 1"}}"#;
        assert_eq!(local_state(text), (vec!["Default".to_string(), "Profile 1".to_string()], Some("Profile 1".into())));
        assert_eq!(local_state("{}"), (Vec::new(), None));
        assert_eq!(local_state("x"), (Vec::new(), None));
    }
}
