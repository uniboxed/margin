//! The window an app is hosted by, found (HostEngine `openNew`'s `lookForWindow` and the reopen ladder after it), the
//! same on every OS. A run the shell drives: each read it gives what it read now, and the run says what to read more
//! of, what to do, or what it found. A read's facts start afresh; within one read the shell adds what was asked for
//! (`ReadListed`, `ReadOne`) and the answer of what it did (`Unhide`, `Reopen`), and calls `next` again.
//!
//! The order of a read (each a step of the Mac's, measured there):
//! 1. Given up when another item was picked (an app's own open; never while it's made ready out of sight).
//! 2. The OS's accessibility asked only once the window server lists a window of it (a launching app can't answer it
//!    yet, and each read waits for it): an app the person opened, or a browser's, at once.
//! 3. The window server's word alone is taken for an app that's hidden (it lists nothing to accessibility), the
//!    person's, or `server_after` into the wait; and at once for the one window placed (on screen or in a desktop)
//!    that accessibility reads by its number but doesn't list as standard (a window that can't go full screen: the
//!    Calculator, the Phone). Only minimized windows: never.
//! 4. An app Margin started with exactly one window already in its own full-screen desktop (the Mac): that one.
//! 5. The choice (choice.rs).
//! 6. Hidden with no window yet, `unhide` in: unhidden (some apps make their window only then).
//! 7. No window at all `reopen_after` in, an app Margin started: reopened once (a Dock-icon click).
//!
//! After the wait (`window`, or `person_window` for the person's app): still none, its process running and not only
//! minimized windows, the reconciler's next correction (unhide or reopen, within its budget) and `reopen` more, from
//! then the window server's word at once.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use super::choice::{ChoiceRule, choose};
use super::reconciler::{Correction, Desired, Situation, step};
use crate::system::ServerWindow;

/// The waits a run reads (the shell's options).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AcquireWaits {
    pub window: f64,
    pub person_window: f64,
    pub server_after: f64,
    pub unhide: f64,
    pub reopen_after: f64,
    pub reopen: f64,
    pub every: f64,
}

impl Default for AcquireWaits {
    fn default() -> Self {
        let w = super::waits::Waits::default();
        AcquireWaits {
            window: w.window,
            person_window: w.person_window,
            server_after: w.server_after,
            unhide: w.unhide,
            reopen_after: w.reopen_after,
            reopen: w.reopen,
            every: w.every,
        }
    }
}

/// What the run is for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AcquireFor {
    /// An app's window (false: a browser's window, made by its copy).
    pub is_app: bool,
    /// The person's own app (running before Margin asked for it).
    pub personal: bool,
    /// Given up when another item is picked (an app's own open).
    pub checks_wanted: bool,
    /// The OS's fact: a reopen starts the app again (Windows: its exe launched again, a second instance of an app that
    /// allows several), where the Mac's only asks the running app for a window. Then an app Margin started for this
    /// open is never reopened: its window is waited for to the wait's end, then none. Absent: false (the Mac's).
    #[serde(default)]
    pub reopen_starts_again: bool,
    /// The shell is looking only for windows of one known process. Its exit is final.
    /// False for apps matched across several processes (including Windows launchers).
    #[serde(default)]
    pub fixed_pid: bool,
}

/// One of the app's windows the window server lists (not hosted), with what the shell read of it.
#[derive(Clone, Debug, PartialEq)]
pub struct Candidate {
    pub window: ServerWindow,
    /// In a desktop (a Space) now.
    pub in_space: bool,
    /// In a full-screen desktop of its own app's.
    pub own_full_screen: bool,
}

/// What the shell read now (a read's facts; `listed`, `main`, `focused`, `one`, `unhid`, `reopened` added when asked).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct AcquireFacts {
    pub now: f64,
    pub wanted: bool,
    /// Its process runs.
    pub runs: bool,
    pub candidates: Vec<Candidate>,
    pub hidden: Option<bool>,
    /// The OS knows which apps own full-screen desktops (the Mac: read; elsewhere false).
    pub owners_known: bool,
    /// Accessibility's windows of it (not hosted): (number, minimized). None: not read in this read.
    pub listed: Option<Vec<(i64, bool)>>,
    pub main: Option<i64>,
    pub focused: Option<i64>,
    /// `ReadOne`'s answer: Some(Some(minimized)) read, Some(None) unread.
    pub one: Option<Option<bool>>,
    /// `Unhide`'s answer (taken), `Reopen`'s (sent).
    pub unhid: Option<bool>,
    pub reopened: Option<bool>,
}

/// How the window was found.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Found {
    Choice(ChoiceRule),
    /// Already in its own full-screen desktop.
    FullScreen,
}

/// What the shell does now.
#[derive(Clone, Debug, PartialEq)]
pub enum AcquireStep {
    /// Read accessibility's windows of the app (not hosted), its main and focused window; then `next` again.
    ReadListed,
    /// Read this window by its number (whether it's minimized); then `next` again.
    ReadOne(i64),
    /// Unhide the app; give whether it took (`unhid`).
    Unhide,
    /// Reopen the app (a Dock-icon click); give whether it was sent (`reopened`). `ladder`: after the wait, the
    /// reconciler's correction.
    Reopen { ladder: bool },
    /// The reconciler's unhide after the wait; give whether it took (`unhid`).
    LadderUnhide,
    /// Read again `every` (or at the next event), `until` at the latest.
    Wait { until: f64, every: f64 },
    /// This window.
    Found { number: i64, how: Found },
    /// Another item was picked.
    GivenUp,
    /// No window Margin can host (`minimized_only`: it has only minimized ones).
    NoWindow { minimized_only: bool },
}

impl AcquireStep {
    pub fn is_last(&self) -> bool {
        matches!(self, AcquireStep::Found { .. } | AcquireStep::GivenUp | AcquireStep::NoWindow { .. })
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Phase {
    /// Looking, until then.
    Look {
        until: f64,
    },
    /// The wait over: the ladder's next correction asked of the shell.
    Ladder,
    Done,
}

/// One open's run.
#[derive(Clone, Debug)]
pub struct AcquireRun {
    of: AcquireFor,
    waits: AcquireWaits,
    phase: Phase,
    /// Since when the window server's word is counted (moved back at a ladder's correction: taken at once then).
    looking: f64,
    unhidden: bool,
    reopened: u32,
    minimized_only: bool,
    /// The ladder's correction under way.
    ladder: Option<Correction>,
}

impl AcquireRun {
    pub fn new(of: AcquireFor, waits: AcquireWaits, now: f64) -> Self {
        let first = if of.personal { waits.person_window } else { waits.window };
        AcquireRun {
            of,
            waits,
            phase: Phase::Look { until: now + first },
            looking: now,
            unhidden: false,
            reopened: 0,
            minimized_only: false,
            ladder: None,
        }
    }

    pub fn is_done(&self) -> bool {
        self.phase == Phase::Done
    }

    /// How many reopens and unhides were sent (the reopen budget's count).
    pub fn reopened(&self) -> u32 {
        self.reopened
    }

    fn end(&mut self, s: AcquireStep) -> AcquireStep {
        self.phase = Phase::Done;
        s
    }

    pub fn next(&mut self, f: &AcquireFacts) -> AcquireStep {
        // The macOS process check is independent of the app list, which can disappear
        // while the process is alive. An exited PID cannot produce a window or take a reopen.
        if self.of.fixed_pid && self.of.is_app && !f.runs && !self.is_done() {
            self.minimized_only = false;
            return self.no_window(f);
        }
        match self.phase {
            Phase::Done => AcquireStep::Wait { until: f.now, every: self.waits.every },
            Phase::Ladder => self.ladder(f),
            Phase::Look { until } => self.read(f, until),
        }
    }

    fn read(&mut self, f: &AcquireFacts, until: f64) -> AcquireStep {
        let (of, w) = (self.of, self.waits);
        if of.checks_wanted && !f.wanted {
            return self.end(AcquireStep::GivenUp);
        }
        let server_has = of.personal || !of.is_app || !f.candidates.is_empty();
        let listed: &[(i64, bool)] = if server_has {
            match &f.listed {
                None => return AcquireStep::ReadListed,
                Some(l) => l,
            }
        } else {
            &[]
        };
        let usable: Vec<i64> = listed.iter().filter(|(_, m)| !m).map(|(n, _)| *n).collect();
        let minimized_only = !listed.is_empty() && usable.is_empty();
        self.minimized_only = minimized_only;
        let hidden = !of.personal && (self.unhidden || f.hidden == Some(true));
        let mut server_allowed =
            of.is_app && !minimized_only && (of.personal || hidden || f.now - self.looking >= w.server_after);
        if of.is_app && !server_allowed && usable.is_empty() && !minimized_only {
            let placed: Vec<&Candidate> = f.candidates.iter().filter(|c| c.window.on_screen || c.in_space).collect();
            if let [one] = placed.as_slice() {
                match f.one {
                    None => return AcquireStep::ReadOne(one.window.number),
                    Some(Some(false)) => server_allowed = true,
                    Some(_) => {}
                }
            }
        }
        if server_has && !of.personal && of.is_app && usable.is_empty() && f.owners_known {
            let own: Vec<&Candidate> = f.candidates.iter().filter(|c| c.own_full_screen).collect();
            if let [one] = own.as_slice() {
                let number = one.window.number;
                return self.end(AcquireStep::Found { number, how: Found::FullScreen });
            }
        }
        if server_has {
            let minimized: BTreeSet<i64> = listed.iter().filter(|(_, m)| *m).map(|(n, _)| *n).collect();
            let candidates: Vec<ServerWindow> = f
                .candidates
                .iter()
                .filter(|c| !minimized.contains(&c.window.number))
                .map(|c| c.window.clone())
                .collect();
            let in_space: BTreeSet<i64> = f.candidates.iter().filter(|c| c.in_space).map(|c| c.window.number).collect();
            let main = f.main.filter(|n| !minimized.contains(n));
            let focused = if f.main.is_none() { f.focused.filter(|n| !minimized.contains(n)) } else { None };
            if let Some((number, rule)) = choose(&candidates, &in_space, main, focused, &usable, server_allowed) {
                return self.end(AcquireStep::Found { number, how: Found::Choice(rule) });
            }
        }
        if of.is_app && hidden && !self.unhidden && f.now - self.looking >= w.unhide {
            match f.unhid {
                None => return AcquireStep::Unhide,
                Some(taken) => self.unhidden = taken,
            }
        }
        if of.is_app
            && !of.personal
            && !self.starts_again()
            && self.reopened == 0
            && f.now - self.looking >= w.reopen_after
            && f.candidates.is_empty()
        {
            match f.reopened {
                None => return AcquireStep::Reopen { ladder: false },
                Some(_) => self.reopened += 1,
            }
        }
        if f.now >= until {
            self.phase = Phase::Ladder;
            return self.ladder(f);
        }
        // (Read again by the next time gate still ahead at the latest, so a shell that reads only on its events never
        // misses one: the window server's word alone, the unhide, the reopen.)
        let mut gates = vec![until];
        if of.is_app && !of.personal {
            gates.push(self.looking + w.server_after);
            if !self.unhidden {
                gates.push(self.looking + w.unhide);
            }
            if self.reopened == 0 && !self.starts_again() {
                gates.push(self.looking + w.reopen_after);
            }
        }
        let next = gates.into_iter().filter(|g| *g > f.now).fold(until, f64::min);
        AcquireStep::Wait { until: next, every: w.every }
    }

    fn ladder(&mut self, f: &AcquireFacts) -> AcquireStep {
        let (of, w) = (self.of, self.waits);
        if let Some(c) = self.ladder.take() {
            let sent = if c == Correction::Unhide { f.unhid } else { f.reopened };
            match sent {
                None => {
                    self.ladder = Some(c.clone());
                    return if c == Correction::Unhide {
                        AcquireStep::LadderUnhide
                    } else {
                        AcquireStep::Reopen { ladder: true }
                    };
                }
                Some(false) => {
                    self.reopened += 1;
                    return self.no_window(f);
                }
                Some(true) => {
                    self.reopened += 1;
                    if c == Correction::Unhide {
                        self.unhidden = true;
                    }
                    self.looking = f.now - w.server_after;
                    let until = f.now + w.reopen;
                    self.phase = Phase::Look { until };
                    return AcquireStep::Wait { until, every: w.every };
                }
            }
        }
        if !of.is_app || self.minimized_only || !f.runs || self.reopened >= Correction::Reopen.budget() {
            return self.no_window(f);
        }
        let s = Situation {
            hidden: f.hidden,
            launched_by_margin: !of.personal,
            tries: [("reopen".to_string(), self.reopened)].into_iter().collect(),
            ..Situation::default()
        };
        match step(&s, Desired::Shown).first() {
            Some(Correction::Reopen) if self.starts_again() => self.no_window(f),
            Some(c @ (Correction::Reopen | Correction::Unhide)) => {
                self.ladder = Some(c.clone());
                if *c == Correction::Unhide { AcquireStep::LadderUnhide } else { AcquireStep::Reopen { ladder: true } }
            }
            _ => self.no_window(f),
        }
    }

    /// A reopen would start again an app this open started (`reopen_starts_again`: a second instance): never sent.
    fn starts_again(&self) -> bool {
        self.of.reopen_starts_again && !self.of.personal
    }

    fn no_window(&mut self, f: &AcquireFacts) -> AcquireStep {
        if self.of.checks_wanted && !f.wanted {
            return self.end(AcquireStep::GivenUp);
        }
        let minimized_only = self.minimized_only;
        self.end(AcquireStep::NoWindow { minimized_only })
    }
}

/// Whether an open asks the person before taking the window it found (Tirth, 2026-12-07): an app the person opened
/// (`personal`), the window found theirs (no reopen of Margin's made it: `reopened`, the reopens sent, 0; an unhide
/// only shows their own windows), this open asking first
/// (`asks`: the session's own open of an item, until its card's Open in Margin is clicked; never a layout's pane).
/// Then nothing of it is moved or changed, and Margin's window says the app is open outside Margin (session/outside.rs).
pub fn asks_first(asks: bool, personal: bool, reopened: u32) -> bool {
    asks && personal && reopened == 0
}

/// An open given up for another item: its app asked to quit (not waited for) when Margin started it and nothing of it
/// is hosted (Tirth, 2026-11-20: an app only passed over holds no memory). The person's own is left as it is.
pub fn quits_given_up(launched_by_margin: bool, pid_hosted: bool) -> bool {
    launched_by_margin && !pid_hosted
}

/// No window found: its app quit when this open started it, or when Margin started it and nothing of it is hosted.
pub fn quits_no_window(started_now: bool, launched_by_margin: bool, is_app: bool, pid_hosted: bool) -> bool {
    started_now || (launched_by_margin && is_app && !pid_hosted)
}

/// The window a browser's copy made (the window server's, every desktop): a layer-0 window of its process, at least
/// 200×200, that wasn't there before the ask and isn't hosted; of several, the one within 4 pt of the bounds the copy
/// gave. (The window, how many new ones there were.)
pub fn new_browser_window(
    server: &[ServerWindow],
    pid: u32,
    before: &BTreeSet<i64>,
    hosted: &BTreeSet<i64>,
    near: Option<crate::geometry::Rect>,
) -> (Option<i64>, usize) {
    let fresh = fresh_browser_windows(server, pid, before, hosted);
    if let Some(near) = near {
        let at: Vec<&&ServerWindow> = fresh.iter().filter(|w| super::layout::near(&w.bounds, &near, 4.0)).collect();
        if let [one] = at.as_slice() {
            return (Some(one.number), fresh.len());
        }
    }
    (if let [one] = fresh.as_slice() { Some(one.number) } else { None }, fresh.len())
}

/// The new windows `new_browser_window` chooses among.
pub fn fresh_browser_windows<'a>(
    server: &'a [ServerWindow],
    pid: u32,
    before: &BTreeSet<i64>,
    hosted: &BTreeSet<i64>,
) -> Vec<&'a ServerWindow> {
    server
        .iter()
        .filter(|w| {
            w.pid == pid
                && w.layer == 0
                && w.bounds.width >= 200.0
                && w.bounds.height >= 200.0
                && !before.contains(&w.number)
                && !hosted.contains(&w.number)
        })
        .collect()
}

/// Where a browser's window is when its copy asks the browser to put it in full screen.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CopyAskFrom {
    /// Where it is (on a Desktop, or already full screen in a full-screen Space it fills).
    Here,
    /// On its display's Desktop first (the Mac: out of sight, Margin's Space stays current), then asked.
    Desktop,
}

/// Where a browser's window is asked into full screen from, by its copy (the Mac's Safari). macOS gives a normal window
/// standing in a full-screen Space no full-screen Space of its own: asked there, nothing comes ("no full-screen Space of
/// its own within 6 s"). Safari opens Margin's window in a full-screen Space when its key window is there: one of its
/// own (a woken window's, current a moment: 2026-11-20 19:11:29), or Margin's, where its other window is a member or
/// where it restored one (2026-12-05 17:18:11, a profile on the members route: every open failed). Such a window is
/// asked from its display's Desktop. `member`: a full-screen member of Margin's Space (never asked again); `in_margin`:
/// it's in Margin's Space; `in_other`: it's in another full-screen Space, `fills` whether it fills it (`None`: unread).
pub fn copy_ask_from(member: bool, in_margin: bool, in_other: bool, fills: Option<bool>) -> CopyAskFrom {
    if member {
        return CopyAskFrom::Here;
    }
    if in_margin || (in_other && fills == Some(false)) { CopyAskFrom::Desktop } else { CopyAskFrom::Here }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::Rect;

    fn win(number: i64, on_screen: bool) -> ServerWindow {
        ServerWindow {
            number,
            pid: 9,
            layer: 0,
            bounds: Rect::new(0.0, 0.0, 800.0, 600.0),
            on_screen,
            alpha: 1.0,
            order: number as usize,
        }
    }
    fn cand(number: i64, on_screen: bool, in_space: bool) -> Candidate {
        Candidate { window: win(number, on_screen), in_space, own_full_screen: false }
    }
    const MARGINS: AcquireFor =
        AcquireFor { is_app: true, personal: false, checks_wanted: true, reopen_starts_again: false, fixed_pid: false };
    fn facts(now: f64) -> AcquireFacts {
        AcquireFacts { now, wanted: true, runs: true, ..AcquireFacts::default() }
    }

    #[test]
    fn the_persons_own_window_asked_for_first_unless_a_reopen_of_margins_made_it() {
        assert!(asks_first(true, true, 0), "the person's window found by an item's own open: asked first");
        assert!(!asks_first(false, true, 0), "Open in Margin clicked, or a layout's pane: taken");
        assert!(!asks_first(true, false, 0), "an app Margin started: its window is Margin's");
        assert!(!asks_first(true, true, 1), "running with none, the window a reopen of Margin's made: taken");
    }

    #[test]
    fn accessibility_asked_only_once_the_window_server_lists_one_then_the_choice() {
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        assert_eq!(r.next(&facts(0.1)), AcquireStep::Wait { until: 0.5, every: 0.02 }, "none listed: nothing read");
        let mut f = AcquireFacts { candidates: vec![cand(5, true, true)], ..facts(0.5) };
        assert_eq!(r.next(&f), AcquireStep::ReadListed);
        f.listed = Some(vec![(5, false)]);
        f.main = Some(5);
        assert_eq!(r.next(&f), AcquireStep::Found { number: 5, how: Found::Choice(ChoiceRule::Main) });
        assert!(r.is_done());
    }

    #[test]
    fn the_one_placed_window_accessibility_reads_by_number_taken_at_once() {
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        let mut f = AcquireFacts { candidates: vec![cand(7, false, true)], ..facts(0.2) };
        assert_eq!(r.next(&f), AcquireStep::ReadListed);
        f.listed = Some(vec![]);
        assert_eq!(r.next(&f), AcquireStep::ReadOne(7));
        f.one = Some(Some(false));
        let found = r.next(&f);
        assert!(matches!(found, AcquireStep::Found { number: 7, .. }), "{found:?}");
        // (Minimized: not taken; the window server's word waited for.)
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        let f = AcquireFacts {
            candidates: vec![cand(7, false, true)],
            listed: Some(vec![]),
            one: Some(Some(true)),
            ..facts(0.2)
        };
        assert_eq!(r.next(&f), AcquireStep::Wait { until: 0.5, every: 0.02 });
    }

    #[test]
    fn the_window_servers_word_alone_after_server_after_never_for_only_minimized() {
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        let two = vec![cand(5, false, false), cand(6, false, false)];
        let f = AcquireFacts { candidates: two.clone(), listed: Some(vec![]), ..facts(1.0) };
        assert_eq!(r.next(&f), AcquireStep::Wait { until: 1.5, every: 0.02 }, "not yet");
        let f = AcquireFacts { candidates: two, listed: Some(vec![]), ..facts(3.0) };
        assert!(matches!(r.next(&f), AcquireStep::Found { .. }), "3 s in: the window server's");
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        let f = AcquireFacts { candidates: vec![cand(5, true, true)], listed: Some(vec![(5, true)]), ..facts(5.0) };
        assert_eq!(r.next(&f), AcquireStep::Wait { until: 12.0, every: 0.02 }, "only minimized: never");
    }

    #[test]
    fn its_own_full_screen_window_taken_as_it_is() {
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        let mut c = cand(8, false, true);
        c.own_full_screen = true;
        let f = AcquireFacts { candidates: vec![c], listed: Some(vec![]), owners_known: true, ..facts(0.1) };
        // (One placed: read by number first; unread, then its own full screen.)
        assert_eq!(r.next(&f), AcquireStep::ReadOne(8));
        let f = AcquireFacts { one: Some(None), ..f };
        assert_eq!(r.next(&f), AcquireStep::Found { number: 8, how: Found::FullScreen });
    }

    #[test]
    fn hidden_unhidden_at_half_a_second_reopened_once_at_one_and_a_half() {
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        let hidden = |now: f64| AcquireFacts { hidden: Some(true), ..facts(now) };
        assert_eq!(r.next(&hidden(0.4)), AcquireStep::Wait { until: 0.5, every: 0.02 });
        assert_eq!(r.next(&hidden(0.5)), AcquireStep::Unhide);
        assert_eq!(
            r.next(&AcquireFacts { unhid: Some(true), ..hidden(0.5) }),
            AcquireStep::Wait { until: 1.5, every: 0.02 }
        );
        assert_eq!(r.next(&facts(1.5)), AcquireStep::Reopen { ladder: false });
        assert_eq!(
            r.next(&AcquireFacts { reopened: Some(true), ..facts(1.5) }),
            AcquireStep::Wait { until: 3.0, every: 0.02 }
        );
        assert_eq!(r.next(&facts(2.0)), AcquireStep::Wait { until: 3.0, every: 0.02 }, "once");
        assert_eq!(r.reopened(), 1);
        // (The person's app: never unhidden or reopened in the wait; 2 s.)
        let mut r = AcquireRun::new(AcquireFor { personal: true, ..MARGINS }, AcquireWaits::default(), 0.0);
        let f = AcquireFacts { listed: Some(vec![]), hidden: Some(true), ..facts(1.9) };
        assert_eq!(r.next(&f), AcquireStep::Wait { until: 2.0, every: 0.02 });
    }

    #[test]
    fn an_app_margin_started_whose_reopen_starts_it_again_is_never_reopened_its_window_waited_for_to_the_end() {
        // (Windows: a reopen launches the exe again, a second instance of an app that allows several: 2026-12-02, a
        // test app slow to show its first window started twice.)
        let windows = AcquireFor { reopen_starts_again: true, ..MARGINS };
        let mut r = AcquireRun::new(windows, AcquireWaits::default(), 0.0);
        let mut now = 0.1;
        let mut wakes = 0;
        let end = loop {
            match r.next(&facts(now)) {
                AcquireStep::Wait { until, .. } => now = until,
                AcquireStep::Reopen { .. } => panic!("reopened at {now}"),
                other => break other,
            }
            wakes += 1;
            assert!(wakes < 20, "few wakes");
        };
        assert_eq!(end, AcquireStep::NoWindow { minimized_only: false });
        assert!(now >= 12.0, "waited to the wait's end: {now}");
        assert_eq!(r.reopened(), 0);
        // (A window slow to come, within the wait: found.)
        let mut r = AcquireRun::new(windows, AcquireWaits::default(), 0.0);
        assert!(matches!(r.next(&facts(1.5)), AcquireStep::Wait { .. }), "no reopen at 1.5 s");
        let f = AcquireFacts {
            candidates: vec![cand(5, true, true)],
            listed: Some(vec![(5, false)]),
            main: Some(5),
            ..facts(4.0)
        };
        assert!(matches!(r.next(&f), AcquireStep::Found { number: 5, .. }));
        // (The person's own app running with no window: reopened as before, after its wait.)
        let mut r = AcquireRun::new(AcquireFor { personal: true, ..windows }, AcquireWaits::default(), 0.0);
        assert_eq!(r.next(&AcquireFacts { listed: Some(vec![]), ..facts(2.0) }), AcquireStep::Reopen { ladder: true });
        // (The flag absent, as the Mac sends it: false.)
        let of: AcquireFor =
            serde_json::from_value(serde_json::json!({ "isApp": true, "personal": false, "checksWanted": true }))
                .expect("read");
        assert!(!of.reopen_starts_again);
    }

    #[test]
    fn after_the_wait_the_ladder_within_the_budget_then_no_window() {
        let w = AcquireWaits::default();
        let mut r = AcquireRun::new(MARGINS, w, 0.0);
        // (Reopened once in the wait already.)
        r.next(&facts(1.5));
        r.next(&AcquireFacts { reopened: Some(true), ..facts(1.5) });
        assert_eq!(r.next(&facts(12.0)), AcquireStep::Reopen { ladder: true });
        assert_eq!(
            r.next(&AcquireFacts { reopened: Some(true), ..facts(12.0) }),
            AcquireStep::Wait { until: 14.0, every: 0.02 }
        );
        // (From then the window server's word at once.)
        let f = AcquireFacts {
            candidates: vec![cand(5, false, false), cand(6, false, false)],
            listed: Some(vec![]),
            ..facts(12.1)
        };
        assert!(matches!(r.next(&f), AcquireStep::Found { .. }));
        // (The budget spent: no window.)
        let mut r = AcquireRun::new(MARGINS, w, 0.0);
        r.next(&facts(1.5));
        r.next(&AcquireFacts { reopened: Some(true), ..facts(1.5) });
        r.next(&facts(12.0));
        r.next(&AcquireFacts { reopened: Some(true), ..facts(12.0) });
        assert_eq!(r.next(&facts(14.0)), AcquireStep::NoWindow { minimized_only: false });
        // (Its process gone, or only minimized windows: no ladder.)
        let mut r = AcquireRun::new(MARGINS, w, 0.0);
        let f = AcquireFacts {
            runs: false,
            candidates: vec![cand(5, true, true)],
            listed: Some(vec![(5, true)]),
            ..facts(12.0)
        };
        assert_eq!(r.next(&f), AcquireStep::NoWindow { minimized_only: true });
        // (A reopen not sent: no window.)
        let mut r = AcquireRun::new(MARGINS, w, 0.0);
        r.next(&facts(1.5));
        r.next(&AcquireFacts { reopened: Some(false), ..facts(1.5) });
        assert_eq!(r.next(&facts(12.0)), AcquireStep::Reopen { ladder: true });
        assert_eq!(
            r.next(&AcquireFacts { reopened: Some(false), ..facts(12.0) }),
            AcquireStep::NoWindow { minimized_only: false }
        );
    }

    #[test]
    fn a_fixed_process_exit_ends_the_wait_even_before_reopen() {
        let fixed = AcquireFor { fixed_pid: true, ..MARGINS };
        let mut r = AcquireRun::new(fixed, AcquireWaits::default(), 0.0);
        assert!(matches!(r.next(&facts(0.1)), AcquireStep::Wait { .. }));
        let gone = AcquireFacts { runs: false, ..facts(0.17) };
        assert_eq!(r.next(&gone), AcquireStep::NoWindow { minimized_only: false });
        assert!(r.is_done());
        assert_eq!(r.reopened(), 0);
        let mut r = AcquireRun::new(fixed, AcquireWaits::default(), 0.0);
        assert_eq!(r.next(&AcquireFacts { wanted: false, ..gone.clone() }), AcquireStep::GivenUp);
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        assert!(matches!(r.next(&gone), AcquireStep::Wait { .. }), "a different process can still open it");
    }

    #[test]
    fn given_up_for_another_item_and_who_is_quit() {
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        assert_eq!(r.next(&AcquireFacts { wanted: false, ..facts(0.1) }), AcquireStep::GivenUp);
        // (Made ready out of sight: never given up.)
        let mut r = AcquireRun::new(AcquireFor { checks_wanted: false, ..MARGINS }, AcquireWaits::default(), 0.0);
        assert_eq!(
            r.next(&AcquireFacts { wanted: false, ..facts(0.1) }),
            AcquireStep::Wait { until: 0.5, every: 0.02 }
        );
        assert!(quits_given_up(true, false) && !quits_given_up(true, true) && !quits_given_up(false, false));
        assert!(quits_no_window(true, false, true, true));
        assert!(quits_no_window(false, true, true, false) && !quits_no_window(false, true, true, true));
        assert!(!quits_no_window(false, true, false, false) && !quits_no_window(false, false, true, false));
    }

    #[test]
    fn a_browsers_window_waits_only_for_the_choice() {
        let of = AcquireFor {
            is_app: false,
            personal: false,
            checks_wanted: false,
            reopen_starts_again: false,
            fixed_pid: false,
        };
        let mut r = AcquireRun::new(of, AcquireWaits::default(), 0.0);
        assert_eq!(r.next(&facts(0.1)), AcquireStep::ReadListed, "a browser's: accessibility at once");
        let f = AcquireFacts { listed: Some(vec![]), hidden: Some(true), ..facts(5.0) };
        assert_eq!(r.next(&f), AcquireStep::Wait { until: 12.0, every: 0.02 }, "never unhidden or reopened");
        assert_eq!(
            r.next(&AcquireFacts { listed: Some(vec![]), ..facts(12.0) }),
            AcquireStep::NoWindow { minimized_only: false }
        );
    }

    #[test]
    fn a_browsers_new_window_the_one_not_there_before_told_apart_by_its_bounds() {
        let w = |n: i64, x: f64, size: f64, layer: i32| ServerWindow {
            number: n,
            pid: 9,
            layer,
            bounds: Rect::new(x, 0.0, size, size),
            on_screen: true,
            alpha: 1.0,
            order: 0,
        };
        let none = BTreeSet::new();
        let before: BTreeSet<i64> = [1].into_iter().collect();
        let server = vec![w(1, 0.0, 500.0, 0), w(2, 100.0, 500.0, 0), w(3, 0.0, 150.0, 0), w(4, 0.0, 500.0, 3)];
        assert_eq!(new_browser_window(&server, 9, &before, &none, None), (Some(2), 1), "new, big enough, layer 0");
        let two = vec![w(2, 100.0, 500.0, 0), w(5, 300.0, 500.0, 0)];
        assert_eq!(new_browser_window(&two, 9, &none, &none, None), (None, 2), "two: none told apart");
        let near = Some(Rect::new(302.0, 0.0, 500.0, 500.0));
        assert_eq!(new_browser_window(&two, 9, &none, &none, near), (Some(5), 2), "by the copy's bounds");
        let hosted: BTreeSet<i64> = [5].into_iter().collect();
        assert_eq!(new_browser_window(&two, 9, &none, &hosted, None), (Some(2), 1), "a hosted one isn't new");
        assert_eq!(new_browser_window(&two, 8, &none, &none, None), (None, 0), "another process's");
    }

    #[test]
    fn a_browser_window_standing_in_a_full_screen_space_is_asked_from_its_desktop() {
        // (On a Desktop: asked where it is.)
        assert_eq!(copy_ask_from(false, false, false, None), CopyAskFrom::Here);
        // (In Margin's Space, a normal window there: Safari opened it beside its member, 2026-12-05 17:18:11.)
        assert_eq!(copy_ask_from(false, true, false, None), CopyAskFrom::Desktop);
        assert_eq!(
            copy_ask_from(false, true, false, Some(true)),
            CopyAskFrom::Desktop,
            "Margin's Space is never its own"
        );
        // (A member of Margin's Space: full screen already, never moved for an ask.)
        assert_eq!(copy_ask_from(true, true, false, None), CopyAskFrom::Here);
        // (In another full-screen Space: one it doesn't fill isn't its full screen; one it fills, or unread, is taken.)
        assert_eq!(copy_ask_from(false, false, true, Some(false)), CopyAskFrom::Desktop);
        assert_eq!(copy_ask_from(false, false, true, Some(true)), CopyAskFrom::Here);
        assert_eq!(copy_ask_from(false, false, true, None), CopyAskFrom::Here);
    }

    #[test]
    fn a_shell_reading_only_at_its_events_is_woken_by_each_time_gate() {
        // (No event at all: each Wait names the next gate, so the unhide, the reopen and the window server's word come
        // when they're due.)
        let mut r = AcquireRun::new(MARGINS, AcquireWaits::default(), 0.0);
        let mut now = 0.0;
        let mut seen = Vec::new();
        for _ in 0..20 {
            let f = AcquireFacts {
                hidden: Some(true),
                unhid: Some(false),
                reopened: Some(true),
                candidates: if now >= 2.0 { vec![cand(5, false, false), cand(6, false, false)] } else { vec![] },
                listed: Some(vec![]),
                ..facts(now)
            };
            match r.next(&f) {
                AcquireStep::Wait { until, .. } => {
                    seen.push(until);
                    now = until;
                }
                AcquireStep::Found { number, .. } => {
                    seen.push(now);
                    assert_eq!(number, 5);
                    break;
                }
                other => panic!("{other:?}"),
            }
        }
        assert_eq!(seen, [0.5, 1.5, 3.0, 3.0], "{seen:?}");
    }
}
