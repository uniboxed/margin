//! After a crash (HostEngine `recoverNow`, `giveBack`): what the marker a Margin left behind says, decided the same on
//! every OS. Which of its records are still ours (an app Margin started still that launch: `same_marked_launch`; a
//! person's app or a Safari still that launch: `same_launch`; a pid used again is never taken for it), each one's action
//! (out of full screen, given back where it was, on the Desktop, closed later by its copy), the apps Margin started quit
//! all at once and waited for together (`QuitRun`), and whether the last quit was clean (only apps it asked to quit
//! left, still finishing).
//!
//! The marker's payload and file stay each OS's (the Mac's hosted.json, Windows' marker.rs): the shell hands plain
//! facts about each record (its kind, its launch then, what runs as its pid now). Every step (the moves, out of full
//! screen, the frame, the quit) and macOS's own Spaces and tiles stay the shell's.

use serde::{Deserialize, Serialize};

use super::exits::{same_launch, same_marked_launch};

/// What runs as a record's pid now (None in a record's `now`: nothing).
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Running {
    pub bundle: String,
    pub launched_at: Option<f64>,
}

/// An app Margin started, as the marker kept it.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MarkedApp {
    pub pid: i64,
    pub bundle: String,
    pub launched_at: Option<f64>,
    /// Asked to quit (at Margin's quit or by its row's close) and still running then.
    pub quit_asked: bool,
    pub now: Option<Running>,
}

/// A hosted window, as the marker kept it.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MarkedWindow {
    pub pid: i64,
    /// A window Margin made in a Safari it didn't start (never quit, only given back).
    pub own_safari_window: bool,
    /// A Safari window a profile's copy made for Margin (closed by that copy).
    pub copy_window: bool,
    /// An app the person opened (never quit).
    pub person_app: bool,
    /// Its app's bundle (an app the person opened, a window-mode one; a copy's or Margin's own browser window: its
    /// browser's, where the OS has several (Windows); None: not kept, Safari's for a browser window).
    pub bundle: Option<String>,
    /// Its app's (or that Safari's) launch then.
    pub app_launched_at: Option<f64>,
    /// Shown in window mode (else full screen).
    pub window_mode: bool,
    /// Its frame before Margin moved it is kept.
    pub frame: bool,
    /// Margin set its frame and hadn't put it back (None: not kept, taken as so).
    pub frame_changed: Option<bool>,
    pub now: Option<Running>,
}

/// A Safari window Margin asked a copy for, its close not confirmed.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MarkedSafariWindow {
    pub pid: i64,
    pub app_launched_at: Option<f64>,
    pub now: Option<Running>,
}

/// An app a split's pane kept active.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MarkedKept {
    pub pid: i64,
    pub bundle: Option<String>,
    pub launched_at: Option<f64>,
    pub now: Option<Running>,
}

/// The marker as facts (its records in the marker's order), and who reads it.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Marker {
    /// The Margin that wrote it, and what runs as that pid now.
    pub pid: i64,
    pub writer_now: Option<Running>,
    pub apps: Vec<MarkedApp>,
    pub windows: Vec<MarkedWindow>,
    pub safari_windows: Vec<MarkedSafariWindow>,
    pub kept: Vec<MarkedKept>,
    /// How many emptied Spaces and hosted tiles it kept (macOS's: their own clean-up stays the Mac's).
    pub left_spaces: usize,
    pub tiles: usize,
    /// This Margin's pid and bundle; Safari's bundle.
    pub own_pid: i64,
    pub own_bundle: Option<String>,
    pub safari_bundle: String,
}

/// One window's actions, in the order they're done.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowPlan {
    /// Still ours: its app Margin started still that launch, Margin's own Safari window in that Safari, or the person's
    /// app still that launch.
    pub ours: bool,
    /// The person's app, still that launch.
    pub person: bool,
    /// Out of full screen (where the OS acts on it first: the Mac's current Space), before its app is quit.
    pub out_of_full_screen: bool,
    /// Given back where it was (its place first: the Mac's Space it came from), before its app is quit (it saves that).
    pub give_back: bool,
    /// Its frame as it was too (a window-mode window whose frame Margin changed).
    pub restore_frame: bool,
    /// Margin's own Safari window in that Safari: on the Desktop if Margin's quit left it nowhere (the shell reads
    /// where), until its copy closes it.
    pub to_desktop: bool,
    /// A copy's window in a Safari that still runs (not one Margin started): closed later by that copy, once it links.
    pub close_later: bool,
}

/// What's done about a marker.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    /// Another Margin's marker, and that Margin runs: nothing touched.
    pub another_margins: bool,
    /// The apps Margin started still that launch (pids, the marker's order): quit all at once (`QuitRun`).
    pub alive: Vec<i64>,
    /// Each kept-active app still that launch (deactivated if not in front and still active: `releases_kept`).
    pub kept: Vec<bool>,
    pub windows: Vec<WindowPlan>,
    /// Each Safari window Margin asked for still that Safari's (not one Margin started): closed later by its copy.
    pub safari_windows: Vec<bool>,
    /// Only apps asked to quit at Margin's last quit left, nothing else: that quit was clean (they were still
    /// finishing), said so.
    pub clean_last_quit: bool,
}

/// A record's app still that launch, its bundle the same (`marked`: the crash recovery's rule for an app Margin
/// started, `same_marked_launch`; else `same_launch`).
fn still(bundle: Option<&str>, then: Option<f64>, now: Option<&Running>, marked: bool) -> bool {
    let Some(now) = now else { return false };
    if bundle.is_some_and(|b| b != now.bundle) {
        return false;
    }
    if marked { same_marked_launch(then, now.launched_at) } else { same_launch(then, now.launched_at) }
}

/// The marker's plan.
pub fn plan(m: &Marker) -> Plan {
    let writer = m.writer_now.as_ref();
    let another_margins =
        m.pid != m.own_pid && m.own_bundle.as_deref().is_some_and(|own| writer.is_some_and(|w| w.bundle == own));
    if another_margins {
        return Plan { another_margins, ..Plan::default() };
    }
    let alive: Vec<i64> =
        m.apps.iter().filter(|a| still(Some(&a.bundle), a.launched_at, a.now.as_ref(), true)).map(|a| a.pid).collect();
    let kept = m.kept.iter().map(|k| still(k.bundle.as_deref(), k.launched_at, k.now.as_ref(), false)).collect();
    let safari = Some(m.safari_bundle.as_str());
    let windows = m
        .windows
        .iter()
        .map(|w| {
            let person = w.person_app
                && w.bundle.is_some()
                && still(w.bundle.as_deref(), w.app_launched_at, w.now.as_ref(), false);
            // (Its browser: its own when the marker keeps it (Windows: a copy's window is Chrome's or Edge's), else Safari.)
            let browser = if w.copy_window || w.own_safari_window { w.bundle.as_deref().or(safari) } else { safari };
            let same_safari = still(browser, w.app_launched_at, w.now.as_ref(), false);
            let started = alive.contains(&w.pid);
            let close_later = w.copy_window && !started && same_safari;
            let ours = started || (w.own_safari_window && same_safari) || person;
            let give_back = ours && (w.window_mode || person);
            WindowPlan {
                ours,
                person,
                out_of_full_screen: ours && !w.window_mode && !close_later,
                give_back,
                restore_frame: give_back && w.window_mode && w.frame_changed != Some(false) && w.frame,
                to_desktop: w.own_safari_window && same_safari,
                close_later,
            }
        })
        .collect();
    let safari_windows = m
        .safari_windows
        .iter()
        .map(|s| !alive.contains(&s.pid) && still(safari, s.app_launched_at, s.now.as_ref(), false))
        .collect();
    let clean_last_quit = m.apps.iter().all(|a| a.quit_asked)
        && m.windows.is_empty()
        && m.left_spaces == 0
        && m.safari_windows.is_empty()
        && m.tiles == 0;
    Plan { another_margins, alive, kept, windows, safari_windows, clean_last_quit }
}

/// A kept-active app still that launch: deactivated when it isn't the front one and still takes itself for the active
/// app (unread: taken as so).
pub fn releases_kept(front: bool, active: Option<bool>) -> bool {
    !front && active != Some(false)
}

/// The apps Margin started still that launch, quit together: each asked at once, then their exits waited for in one
/// wait (`quit` at most, never one wait per app). One still running at the cap is left running (it didn't quit:
/// unsaved work, the person's to see).
#[derive(Clone, Debug)]
pub struct QuitRun {
    pids: Vec<i64>,
    quit: f64,
    every: f64,
    phase: QuitPhase,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum QuitPhase {
    Ask,
    Waiting { until: Option<f64> },
    Done,
}

/// What the shell does now.
#[derive(Clone, Debug, PartialEq)]
pub enum QuitStep {
    /// Ask each of these to quit now, all at once.
    Quit(Vec<i64>),
    /// Read again `every` (or at the next exit heard), `until` at the latest.
    Wait { until: f64, every: f64 },
    /// Over: the ones that quit, the ones still running (left).
    Done { quit: Vec<i64>, running: Vec<i64> },
}

impl QuitRun {
    pub fn new(pids: Vec<i64>, quit: f64, every: f64) -> Self {
        QuitRun { pids, quit, every, phase: QuitPhase::Ask }
    }

    pub fn is_done(&self) -> bool {
        self.phase == QuitPhase::Done
    }

    /// The next step, from the pids of the run's apps still running now.
    pub fn next(&mut self, now: f64, live: &[i64]) -> QuitStep {
        let done = |pids: &[i64]| {
            let (running, quit) = pids.iter().partition(|p| live.contains(p));
            QuitStep::Done { quit, running }
        };
        match self.phase {
            QuitPhase::Ask if self.pids.is_empty() => {
                self.phase = QuitPhase::Done;
                done(&self.pids)
            }
            QuitPhase::Ask => {
                self.phase = QuitPhase::Waiting { until: None };
                QuitStep::Quit(self.pids.clone())
            }
            QuitPhase::Waiting { until } => {
                let until = until.unwrap_or(now + self.quit);
                if !self.pids.iter().any(|p| live.contains(p)) || now >= until {
                    self.phase = QuitPhase::Done;
                    return done(&self.pids);
                }
                self.phase = QuitPhase::Waiting { until: Some(until) };
                QuitStep::Wait { until, every: self.every }
            }
            QuitPhase::Done => done(&self.pids),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAFARI: &str = "com.apple.Safari";

    fn runs(bundle: &str, at: Option<f64>) -> Option<Running> {
        Some(Running { bundle: bundle.into(), launched_at: at })
    }

    fn app(pid: i64, bundle: &str, at: Option<f64>, now: Option<Running>) -> MarkedApp {
        MarkedApp { pid, bundle: bundle.into(), launched_at: at, quit_asked: false, now }
    }

    fn marker() -> Marker {
        Marker {
            pid: 1,
            own_pid: 2,
            own_bundle: Some("com.unibox.margin".into()),
            safari_bundle: SAFARI.into(),
            ..Default::default()
        }
    }

    #[test]
    fn an_app_margin_started_is_ours_only_while_it_is_that_launch() {
        let mut m = marker();
        m.apps = vec![
            app(10, "com.apple.Notes", Some(100.0), runs("com.apple.Notes", Some(101.0))),
            app(11, "com.apple.Maps", Some(100.0), runs("com.apple.Maps", Some(500.0))), // its pid used again
            app(12, "com.apple.Maps", Some(100.0), runs("com.apple.TextEdit", Some(100.0))), // another app as its pid
            app(13, "com.apple.Maps", Some(100.0), None),                                // gone
            app(14, "com.apple.Maps", Some(100.0), runs("com.apple.Maps", None)), // marked with its time, now's unread
            app(15, "com.apple.Chess", None, runs("com.apple.Chess", Some(9.0))), // marked without: the same
        ];
        assert_eq!(plan(&m).alive, vec![10, 15]);
    }

    #[test]
    fn another_running_margins_marker_is_left_alone() {
        let mut m = marker();
        m.writer_now = runs("com.unibox.margin", Some(1.0));
        m.apps = vec![app(10, "a", None, runs("a", None))];
        let p = plan(&m);
        assert!(p.another_margins && p.alive.is_empty() && p.windows.is_empty(), "{p:?}");
        // (Its own pid, or what runs as that pid another app: a crashed Margin's.)
        m.pid = 2;
        assert!(!plan(&m).another_margins);
        m.pid = 1;
        m.writer_now = runs("com.apple.Notes", None);
        assert!(!plan(&m).another_margins);
        m.writer_now = None;
        assert!(!plan(&m).another_margins);
        m.own_bundle = None;
        m.writer_now = runs("com.unibox.margin", None);
        assert!(!plan(&m).another_margins, "its own bundle unknown: never another's");
    }

    fn window(pid: i64, now: Option<Running>) -> MarkedWindow {
        MarkedWindow { pid, now, ..Default::default() }
    }

    #[test]
    fn a_full_screen_window_of_an_app_still_ours_comes_out_of_full_screen() {
        let mut m = marker();
        m.apps = vec![app(10, "com.apple.Notes", Some(1.0), runs("com.apple.Notes", Some(1.0)))];
        m.windows = vec![window(10, runs("com.apple.Notes", Some(1.0))), window(11, runs("com.apple.Maps", None))];
        let p = plan(&m);
        assert_eq!(
            p.windows[0],
            WindowPlan { ours: true, out_of_full_screen: true, ..Default::default() },
            "out of full screen only: nothing else to give back"
        );
        assert_eq!(p.windows[1], WindowPlan::default(), "an app not Margin's: never touched");
    }

    #[test]
    fn a_window_mode_window_is_given_back_with_its_frame_when_margin_changed_it() {
        let mut m = marker();
        m.apps = vec![app(10, "com.apple.Notes", Some(1.0), runs("com.apple.Notes", Some(1.0)))];
        let w = MarkedWindow { window_mode: true, frame: true, frame_changed: Some(true), ..window(10, None) };
        m.windows = vec![
            w.clone(),
            MarkedWindow { frame_changed: Some(false), ..w.clone() },
            MarkedWindow { frame_changed: None, ..w.clone() },
            MarkedWindow { frame: false, ..w.clone() },
        ];
        let p = plan(&m);
        assert_eq!(p.windows[0], WindowPlan { ours: true, give_back: true, restore_frame: true, ..Default::default() });
        assert!(!p.windows[1].restore_frame && p.windows[1].give_back, "its frame never changed: its place only");
        assert!(p.windows[2].restore_frame, "unknown: taken as changed");
        assert!(!p.windows[3].restore_frame && p.windows[3].give_back, "no frame kept: its place only");
        assert!(p.windows.iter().all(|w| !w.out_of_full_screen), "window mode: never full screen");
    }

    #[test]
    fn the_persons_app_is_given_back_while_it_is_that_launch_never_quit() {
        let mut m = marker();
        let w = MarkedWindow {
            person_app: true,
            bundle: Some("com.apple.Maps".into()),
            app_launched_at: Some(50.0),
            ..window(20, runs("com.apple.Maps", Some(51.0)))
        };
        m.windows = vec![
            w.clone(),
            MarkedWindow { now: runs("com.apple.Maps", Some(60.0)), ..w.clone() }, // restarted: its pid used again
            MarkedWindow { now: runs("com.apple.Maps", None), ..w.clone() },       // its time unread: the same
            MarkedWindow { now: runs("com.apple.Notes", Some(50.0)), ..w.clone() }, // another app
            MarkedWindow { bundle: None, ..w.clone() },                            // no bundle kept
        ];
        let p = plan(&m);
        assert_eq!(
            p.windows[0],
            WindowPlan { ours: true, person: true, out_of_full_screen: true, give_back: true, ..Default::default() }
        );
        assert_eq!(p.windows[1], WindowPlan::default());
        assert!(p.windows[2].person);
        assert_eq!(p.windows[3], WindowPlan::default());
        assert_eq!(p.windows[4], WindowPlan::default());
        assert!(p.alive.is_empty(), "never quit");
    }

    #[test]
    fn a_copys_window_matched_against_its_own_browser_when_the_marker_keeps_it() {
        // (Windows: a copy's window may be Chrome's or Edge's; its record keeps its browser's identity.)
        const CHROME: &str = "C:\\Chrome\\chrome.exe";
        const EDGE: &str = "C:\\Edge\\msedge.exe";
        let mut m = marker();
        let copy = |bundle: &str, now: Option<Running>| MarkedWindow {
            copy_window: true,
            bundle: Some(bundle.into()),
            app_launched_at: Some(5.0),
            ..window(30, now)
        };
        m.windows = vec![
            copy(CHROME, runs(CHROME, Some(5.5))),
            copy(EDGE, runs(EDGE, Some(5.0))),
            copy(EDGE, runs(CHROME, Some(5.0))),    // its pid another browser's now
            copy(CHROME, runs(CHROME, Some(90.0))), // another launch
        ];
        let p = plan(&m);
        assert!(p.windows[0].close_later && p.windows[1].close_later, "{:?}", p.windows);
        assert_eq!(p.windows[2], WindowPlan::default());
        assert_eq!(p.windows[3], WindowPlan::default());
        // (No browser kept: Safari's, as before.)
        let mac = MarkedWindow { bundle: None, ..copy(CHROME, runs(SAFARI, Some(5.0))) };
        m.windows = vec![mac];
        assert!(plan(&m).windows[0].close_later);
    }

    #[test]
    fn margins_own_safari_window_and_a_copys_window_in_the_same_safari() {
        let mut m = marker();
        let own =
            MarkedWindow { own_safari_window: true, app_launched_at: Some(5.0), ..window(30, runs(SAFARI, Some(5.5))) };
        let copy = MarkedWindow { own_safari_window: false, copy_window: true, ..own.clone() };
        m.windows = vec![
            own.clone(),
            MarkedWindow { now: runs(SAFARI, Some(90.0)), ..own.clone() }, // another Safari launch
            copy.clone(),
            MarkedWindow { now: runs(SAFARI, Some(90.0)), ..copy.clone() },
            MarkedWindow { now: runs("com.apple.Notes", Some(5.0)), ..copy.clone() },
        ];
        let p = plan(&m);
        assert_eq!(
            p.windows[0],
            WindowPlan { ours: true, out_of_full_screen: true, to_desktop: true, ..Default::default() }
        );
        assert_eq!(p.windows[1], WindowPlan::default(), "another Safari launch: never touched");
        assert_eq!(p.windows[2], WindowPlan { close_later: true, ..Default::default() }, "closed by its copy later");
        assert_eq!(p.windows[3], WindowPlan::default());
        assert_eq!(p.windows[4], WindowPlan::default());
        // A copy's window in a Safari Margin started and that still runs: that Safari is quit, nothing kept to close.
        m.apps = vec![app(30, SAFARI, Some(5.0), runs(SAFARI, Some(5.5)))];
        m.windows = vec![copy];
        assert_eq!(
            plan(&m).windows[0],
            WindowPlan { ours: true, out_of_full_screen: true, ..Default::default() },
            "its Safari quit with it, the window out of full screen first"
        );
    }

    #[test]
    fn safari_windows_left_to_close_only_in_that_safari_and_one_margin_didnt_start() {
        let mut m = marker();
        let s = |pid: i64, now: Option<Running>| MarkedSafariWindow { pid, app_launched_at: Some(5.0), now };
        m.apps = vec![app(31, SAFARI, Some(7.0), runs(SAFARI, Some(7.0)))];
        m.safari_windows = vec![
            s(30, runs(SAFARI, Some(5.0))),
            s(30, runs(SAFARI, Some(40.0))),
            s(30, None),
            s(31, runs(SAFARI, Some(5.0))),
            s(32, runs("com.apple.Notes", Some(5.0))),
        ];
        assert_eq!(plan(&m).safari_windows, vec![true, false, false, false, false]);
    }

    #[test]
    fn a_kept_active_app_still_that_launch_let_go_unless_in_front_or_not_active() {
        let mut m = marker();
        let k = |bundle: Option<&str>, at: Option<f64>, now: Option<Running>| MarkedKept {
            pid: 40,
            bundle: bundle.map(str::to_string),
            launched_at: at,
            now,
        };
        m.kept = vec![
            k(Some("com.apple.Notes"), Some(3.0), runs("com.apple.Notes", Some(3.5))),
            k(None, Some(3.0), runs("com.apple.Maps", Some(3.0))),
            k(Some("com.apple.Notes"), Some(3.0), runs("com.apple.Maps", Some(3.0))),
            k(Some("com.apple.Notes"), Some(3.0), runs("com.apple.Notes", Some(30.0))),
            k(Some("com.apple.Notes"), Some(3.0), runs("com.apple.Notes", None)),
            k(Some("com.apple.Notes"), Some(3.0), None),
        ];
        assert_eq!(plan(&m).kept, vec![true, true, false, false, true, false]);
        assert!(releases_kept(false, Some(true)) && releases_kept(false, None), "unread: taken as active");
        assert!(!releases_kept(true, Some(true)) && !releases_kept(false, Some(false)));
    }

    #[test]
    fn a_clean_last_quit_only_asked_apps_left_and_nothing_else() {
        let mut m = marker();
        let asked = |pid: i64| MarkedApp { quit_asked: true, ..app(pid, "a", None, None) };
        m.apps = vec![asked(1), asked(2)];
        assert!(plan(&m).clean_last_quit);
        m.apps.push(app(3, "a", None, None));
        assert!(!plan(&m).clean_last_quit, "an app not asked: Margin didn't quit cleanly");
        m.apps.pop();
        for f in [
            |m: &mut Marker| m.windows.push(MarkedWindow::default()),
            |m: &mut Marker| m.left_spaces = 1,
            |m: &mut Marker| m.safari_windows.push(MarkedSafariWindow::default()),
            |m: &mut Marker| m.tiles = 1,
        ] {
            let mut n = m.clone();
            f(&mut n);
            assert!(!plan(&n).clean_last_quit, "{n:?}");
        }
        // (Kept-active apps don't count; nor does an empty marker's: no app, nothing else.)
        m.kept.push(MarkedKept::default());
        assert!(plan(&m).clean_last_quit);
        assert!(plan(&marker()).clean_last_quit);
    }

    #[test]
    fn the_apps_are_asked_at_once_and_waited_for_together_up_to_the_cap() {
        let mut r = QuitRun::new(vec![10, 11, 12], 6.0, 0.02);
        assert_eq!(r.next(0.0, &[10, 11, 12]), QuitStep::Quit(vec![10, 11, 12]), "all at once");
        assert_eq!(r.next(0.5, &[10, 11, 12]), QuitStep::Wait { until: 6.5, every: 0.02 }, "one wait from now");
        assert_eq!(r.next(1.0, &[11]), QuitStep::Wait { until: 6.5, every: 0.02 });
        assert_eq!(r.next(1.5, &[]), QuitStep::Done { quit: vec![10, 11, 12], running: vec![] }, "all gone: at once");
        assert!(r.is_done());
        // (One that doesn't quit: left running at the cap, the others counted.)
        let mut r = QuitRun::new(vec![10, 11], 6.0, 0.02);
        r.next(0.0, &[10, 11]);
        r.next(0.0, &[10, 11]);
        assert_eq!(r.next(6.0, &[11]), QuitStep::Done { quit: vec![10], running: vec![11] }, "the cap exactly");
        // (None alive: nothing asked, nothing waited for.)
        let mut r = QuitRun::new(vec![], 6.0, 0.02);
        assert_eq!(r.next(0.0, &[]), QuitStep::Done { quit: vec![], running: vec![] });
        assert!(r.is_done());
    }

    #[test]
    fn a_run_with_no_events_waits_until_its_cap_then_ends() {
        // (A shell that reads only at its events misses nothing: `until` is the cap all along.)
        let mut r = QuitRun::new(vec![7], 6.0, 0.02);
        assert_eq!(r.next(10.0, &[7]), QuitStep::Quit(vec![7]));
        let first = r.next(10.0, &[7]);
        assert_eq!(first, QuitStep::Wait { until: 16.0, every: 0.02 });
        assert_eq!(r.next(15.99, &[7]), first);
        assert_eq!(r.next(16.0, &[7]), QuitStep::Done { quit: vec![], running: vec![7] });
        assert!(r.is_done());
        assert!(matches!(r.next(17.0, &[7]), QuitStep::Done { .. }), "over: said again");
    }
}
