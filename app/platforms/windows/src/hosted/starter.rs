//! Chrome or Edge started for a space's profile whose copy isn't linked (the session's `ensureLinked { profile,
//! browser }`, margin-core session/hosting.rs `browser_linked`): the rules are margin-core's (`host::browser_start`);
//! this carries them out. Asked: what the browser's `Local State` and its running say, planned; a launch in the
//! profile's folder (the shell's), the ask answered once that profile's copy links (`linked: true`), or not within
//! `START_WAIT` (`why: "start"`); nothing Margin can start: at once (`why: "profile"`). The first copy of a browser to
//! link after Margin started it, not running before, is the launch's folder's: learned, kept in `browser.json`.
//! OS-neutral (the shell reads the browser's files and launches it).

use margin_core::host::browser_start::{self, EVIDENCE_WITHIN, Folders, Launched, Start};
use serde_json::{Value, json};

/// How long an ask waits for its copy's link after the launch (the browser's start, its profile's, its copy's).
pub const START_WAIT: f64 = EVIDENCE_WITHIN;

/// What the shell found of a browser as it was asked: whether it runs, the folder its `Local State` used last.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Look {
    pub running: bool,
    pub last_used: Option<String>,
}

/// What the shell carries out, in order.
#[derive(Clone, Debug, PartialEq)]
pub enum StartDo {
    /// The session's ask answered.
    Answer {
        command: u64,
        value: Value,
    },
    /// The browser started in this folder (its failure: `launch_failed`); `window`: with a window of its own (a
    /// browser not running quits at once with none; Margin hides it), else with none (one running loads the profile).
    Launch {
        browser: String,
        folder: String,
        window: bool,
    },
    /// `browser.json`'s new text.
    Save(String),
    Log(String),
}

#[derive(Clone, Debug, PartialEq)]
struct Wait {
    command: u64,
    browser: String,
    profile: String,
    until: f64,
}

#[derive(Debug, Default)]
pub struct Starter {
    folders: Folders,
    launched: Option<Launched>,
    waits: Vec<Wait>,
}

fn name(browser: &str) -> &str {
    match browser {
        "chrome" => "Chrome",
        "edge" => "Edge",
        other => other,
    }
}

impl Starter {
    /// With `browser.json`'s text (none: nothing known).
    pub fn new(text: Option<&str>) -> Starter {
        Starter { folders: text.map(Folders::read).unwrap_or_default(), ..Starter::default() }
    }

    /// The copies' folders learned (each browser's `Local State` names its profiles by folder).
    pub fn folders(&self) -> &Folders {
        &self.folders
    }

    /// The session's ask for profile `profile`'s copy of `browser`.
    pub fn ensure(&mut self, command: u64, browser: &str, profile: &str, look: Look, now: f64) -> Vec<StartDo> {
        let mut out = Vec::new();
        // (Asked again while its launch is under way: that launch waited for, not another.)
        if self.waits.iter().any(|w| w.browser == browser && w.profile == profile) {
            self.waits.push(Wait {
                command,
                browser: browser.into(),
                profile: profile.into(),
                until: now + START_WAIT,
            });
            return out;
        }
        // (Margin's own launch still waiting for its first link: the browser runs, as far as anything else is concerned.)
        let ours = self.launched.as_ref().is_some_and(|l| l.browser == browser && now - l.at <= EVIDENCE_WITHIN);
        let known = self.folders.get(browser, profile).map(str::to_string);
        match browser_start::plan(name(browser), known.as_deref(), look.running || ours, look.last_used.as_deref()) {
            Start::Launch { folder, evidence } => {
                out.push(StartDo::Log(format!(
                    "{browser} started in {} ({}{})",
                    browser_start::logged_folder(&folder),
                    if known.is_some() { "its folder known" } else { "the folder it used last" },
                    if evidence { "; its first link learned" } else { "; it was running: nothing learned" },
                )));
                if evidence {
                    self.launched =
                        Some(Launched { browser: browser.into(), folder: folder.clone(), evidence, at: now });
                }
                self.waits.push(Wait {
                    command,
                    browser: browser.into(),
                    profile: profile.into(),
                    until: now + START_WAIT,
                });
                out.push(StartDo::Launch { browser: browser.into(), folder, window: evidence });
            }
            Start::Cannot(why) => {
                out.push(StartDo::Log(format!("{browser}: {why}")));
                out.push(StartDo::Answer { command, value: json!({ "linked": false, "why": "profile" }) });
            }
        }
        out
    }

    /// The browser didn't start: its asks answered, its launch forgotten.
    pub fn launch_failed(&mut self, browser: &str, why: &str) -> Vec<StartDo> {
        if self.launched.as_ref().is_some_and(|l| l.browser == browser) {
            self.launched = None;
        }
        let mut out = vec![StartDo::Log(format!("{browser} didn't start: {why}"))];
        out.extend(self.answer_where(|w| w.browser == browser, json!({ "linked": false, "why": "start" })));
        out
    }

    /// A copy linked: the launch's evidence when it's the first of that browser soon after; its asks answered.
    pub fn linked(&mut self, browser: &str, profile: &str, now: f64) -> Vec<StartDo> {
        let mut out = Vec::new();
        if let Some(l) = self.launched.take_if(|l| l.browser == browser) {
            if let Some(folder) = l.evidence_of(browser, now) {
                if self.folders.learn(browser, profile, folder) {
                    out.push(StartDo::Log(format!(
                        "{browser}: a copy's folder learned, {} (Margin started it there)",
                        browser_start::logged_folder(folder)
                    )));
                    out.push(StartDo::Save(self.folders.text()));
                }
            }
        }
        out.extend(self.answer_where(|w| w.browser == browser && w.profile == profile, json!({ "linked": true })));
        out
    }

    /// The asks past their wait: answered (`why: "start"`).
    pub fn tick(&mut self, now: f64) -> Vec<StartDo> {
        let late: Vec<&Wait> = self.waits.iter().filter(|w| w.until <= now).collect();
        let mut out: Vec<StartDo> = late
            .iter()
            .map(|w| {
                StartDo::Log(format!("{}: its profile's copy not linked {START_WAIT} s after its start", w.browser))
            })
            .collect();
        out.dedup();
        out.extend(self.answer_where(|w| w.until <= now, json!({ "linked": false, "why": "start" })));
        out
    }

    /// When the next ask runs out (none: none waits).
    pub fn next_deadline(&self) -> Option<f64> {
        self.waits.iter().map(|w| w.until).reduce(f64::min)
    }

    fn answer_where(&mut self, which: impl Fn(&Wait) -> bool, value: Value) -> Vec<StartDo> {
        let (hit, keep): (Vec<Wait>, Vec<Wait>) = std::mem::take(&mut self.waits).into_iter().partition(|w| which(w));
        self.waits = keep;
        hit.into_iter().map(|w| StartDo::Answer { command: w.command, value: value.clone() }).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn closed(last: Option<&str>) -> Look {
        Look { running: false, last_used: last.map(str::to_string) }
    }
    fn answers(out: &[StartDo]) -> Vec<(u64, Value)> {
        out.iter()
            .filter_map(|d| match d {
                StartDo::Answer { command, value } => Some((*command, value.clone())),
                _ => None,
            })
            .collect()
    }
    fn launches(out: &[StartDo]) -> Vec<(String, String)> {
        out.iter()
            .filter_map(|d| match d {
                StartDo::Launch { browser, folder, .. } => Some((browser.clone(), folder.clone())),
                _ => None,
            })
            .collect()
    }

    #[test]
    fn a_closed_browser_started_in_the_folder_it_used_last_its_first_copy_learned_and_kept() {
        let mut s = Starter::new(None);
        let out = s.ensure(1, "edge", "p-a", closed(Some("Profile 1")), 10.0);
        assert_eq!(launches(&out), [("edge".into(), "Profile 1".into())]);
        let window = |out: &[StartDo]| out.iter().any(|d| matches!(d, StartDo::Launch { window: true, .. }));
        assert!(window(&out), "closed: started with a window that keeps it up");
        assert!(answers(&out).is_empty(), "answered once its copy links");
        assert_eq!(s.next_deadline(), Some(10.0 + START_WAIT));
        let out = s.linked("edge", "p-a", 11.0);
        assert_eq!(answers(&out), [(1, json!({ "linked": true }))]);
        let saved = out.iter().find_map(|d| if let StartDo::Save(t) = d { Some(t.clone()) } else { None });
        let kept = Folders::read(&saved.expect("browser.json written"));
        assert_eq!(kept.get("edge", "p-a"), Some("Profile 1"));
        assert_eq!(s.next_deadline(), None);
        // (Read back: the folder known, the browser started there next time.)
        let mut again = Starter::new(Some(&kept.text()));
        let out = again.ensure(2, "edge", "p-a", Look { running: true, last_used: Some("Default".into()) }, 50.0);
        assert_eq!(launches(&out), [("edge".into(), "Profile 1".into())], "running: its known folder opened");
        assert!(!window(&out), "running: no window of its own");
        again.linked("edge", "p-b", 51.0);
        assert_eq!(again.folders.get("edge", "p-b"), None, "a running browser's link is never evidence");
    }

    #[test]
    fn a_running_browsers_unknown_profile_is_answered_at_once_why_profile() {
        let mut s = Starter::new(None);
        let out = s.ensure(1, "chrome", "p-a", Look { running: true, last_used: Some("Default".into()) }, 0.0);
        assert!(launches(&out).is_empty());
        assert_eq!(answers(&out), [(1, json!({ "linked": false, "why": "profile" }))]);
    }

    #[test]
    fn no_link_within_the_wait_or_no_start_is_why_start() {
        let mut s = Starter::new(None);
        s.ensure(1, "edge", "p-a", closed(None), 0.0);
        assert!(answers(&s.tick(START_WAIT - 1.0)).is_empty());
        assert_eq!(answers(&s.tick(START_WAIT)), [(1, json!({ "linked": false, "why": "start" }))]);
        let mut s = Starter::new(None);
        s.ensure(1, "edge", "p-a", closed(None), 0.0);
        let out = s.launch_failed("edge", "not installed");
        assert_eq!(answers(&out), [(1, json!({ "linked": false, "why": "start" }))]);
        assert!(s.linked("edge", "p-a", 1.0).iter().all(|d| !matches!(d, StartDo::Save(_))), "its launch forgotten");
    }

    #[test]
    fn asked_twice_one_launch_both_answered_and_another_profile_meanwhile_isnt_guessed() {
        let mut s = Starter::new(None);
        s.ensure(1, "edge", "p-a", closed(Some("Default")), 0.0);
        let out = s.ensure(2, "edge", "p-a", closed(Some("Default")), 1.0);
        assert!(launches(&out).is_empty(), "the launch under way waited for");
        // (Edge's own lockfile may not be there yet: Margin's launch counts as running.)
        let out = s.ensure(3, "edge", "p-b", closed(Some("Default")), 1.5);
        assert_eq!(answers(&out), [(3, json!({ "linked": false, "why": "profile" }))]);
        let out = s.linked("edge", "p-a", 2.0);
        assert_eq!(answers(&out), [(1, json!({ "linked": true })), (2, json!({ "linked": true }))]);
    }

    #[test]
    fn the_first_link_is_the_evidence_whoever_it_is_and_only_the_first() {
        let mut s = Starter::new(None);
        s.ensure(1, "edge", "p-a", closed(Some("Profile 2")), 0.0);
        // (Another copy of that browser linked first: that folder is that copy's; the ask keeps waiting.)
        let out = s.linked("edge", "p-x", 1.0);
        assert!(answers(&out).is_empty());
        assert_eq!(s.folders.get("edge", "p-x"), Some("Profile 2"));
        s.linked("edge", "p-a", 1.5);
        assert_eq!(s.folders.get("edge", "p-a"), None, "only the first");
        // (Another browser's link: never this launch's.)
        let mut s = Starter::new(None);
        s.ensure(1, "edge", "p-a", closed(None), 0.0);
        s.linked("chrome", "p-c", 1.0);
        assert_eq!(s.folders.get("chrome", "p-c"), None);
        s.linked("edge", "p-a", 2.0);
        assert_eq!(s.folders.get("edge", "p-a"), Some("Default"));
    }

    #[test]
    fn the_log_says_chromiums_own_folder_names_a_persons_never() {
        let mut s = Starter::new(Some(r#"{"folders":{"edge:p-a":"Ana work"}}"#));
        let out = s.ensure(1, "edge", "p-a", closed(None), 0.0);
        let logs: Vec<&String> =
            out.iter().filter_map(|d| if let StartDo::Log(t) = d { Some(t) } else { None }).collect();
        assert!(logs.iter().all(|l| !l.contains("Ana")), "{logs:?}");
        assert!(logs.iter().any(|l| l.contains("folder#")), "{logs:?}");
    }
}
