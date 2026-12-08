//! An app made ready for hosting: its running instance reused, or it started (HostEngine `openNew`'s first part and
//! `start`), the same on every OS. A run the shell drives: at each `next` it gives what it read now (the app's
//! instances whose process runs, the keys held, whether the open is still wanted, the launch's answer), and does what
//! the step says. `Wait` is a cap, never a sleep: the shell reads again `every` (the Mac) or at its next event
//! (Windows), and the run acts as soon as the evidence is in.
//!
//! The order:
//! 0. An instance of the app still being closed (a row's close finishing in the background, closing.rs `Detach`):
//!    that close waited for first, `quit` at most, so a window being given back is never taken for the open's and an
//!    instance about to be asked to quit is never reused.
//! 1. Each instance a row's close asked to quit and still finishing (exits.rs), in pid order: its exit waited for, at
//!    most `quit` after its ask; still running then, Margin's again (`TakeBack`: the shell's exits take-back).
//! 2. One running: reused as it is (an app the person opened is never started again or quit).
//! 3. Else the keys an app reads as it starts (keys.rs) let go first: said, looked at every `keys_every`, `keys` at
//!    most; given up if the open is no longer wanted, so an app only passed over is never started.
//! 4. Started (the shell's launch, docked or not: docked.rs), its process listed within `launch`; never asked while an
//!    instance is still being closed (`closing`: one that ended in the run, still listed by the OS), `quit` at most.

use std::collections::VecDeque;

use super::keys::holding;

/// The waits a run reads (the shell's options: a test's own).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LaunchWaits {
    pub quit: f64,
    pub keys: f64,
    pub keys_every: f64,
    pub launch: f64,
    pub every: f64,
}

impl Default for LaunchWaits {
    fn default() -> Self {
        let w = super::waits::Waits::default();
        LaunchWaits { quit: w.quit, keys: w.keys, keys_every: w.keys_every, launch: w.launch, every: w.every }
    }
}

/// What the shell read now.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct LaunchFacts {
    pub now: f64,
    /// The app's instances whose process runs, in the OS's order (pids).
    pub live: Vec<i64>,
    /// The modifier keys held (keys.rs's names).
    pub held: Vec<String>,
    /// The open still wanted (no other item picked since).
    pub wanted: bool,
    /// The launch's answer once `Launch` was done: asked (true) or refused (false); None before.
    pub asked: Option<bool>,
    /// An instance of the app is still being closed: a row's close going on in the background, its window out of
    /// sight already (closing.rs `Detach`). Never reused or waited for as finishing until that close is over. Or one
    /// whose process ended that the OS still lists (the Mac's NSWorkspace a moment after an exit): LaunchServices
    /// refuses a launch of the app meanwhile (2026-12-07, Calculator's launch 21 ms after its exit), so none is asked.
    pub closing: bool,
}

/// How the keys' wait ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KeysEnd {
    LetGo,
    /// Still held at the cap: started all the same (a key held by mistake never blocks an app).
    StillHeld,
    /// Another item picked meanwhile: not started.
    GivenUp,
}

/// Why it couldn't be made ready.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LaunchFail {
    /// Another item picked while its keys were held.
    Superseded,
    /// The OS refused to start it.
    NotStarted,
    /// Started, but no process of it listed within `launch`.
    NoProcess,
}

/// What the shell does now.
#[derive(Clone, Debug, PartialEq)]
pub enum LaunchStep {
    /// Read again `every` (or at the next event), `until` at the latest.
    Wait {
        until: f64,
        every: f64,
    },
    /// A finishing instance's process is gone: its exit heard (the shell's exits).
    Exited(i64),
    /// A finishing instance still runs past its cap: it didn't quit, Margin's again (the shell's take-back, said).
    TakeBack(i64),
    /// This running instance is hosted as it is.
    Reuse(i64),
    /// These keys are held (the loader says to let go of them); said again when they change.
    KeysHeld(Vec<&'static str>),
    /// The keys' wait is over (the loader's words gone).
    KeysDone(KeysEnd),
    /// Start it now and give the answer in the next facts (`asked`).
    Launch,
    /// Started: this process.
    Launched(i64),
    Failed(LaunchFail),
}

impl LaunchStep {
    /// Whether the run is over with this step.
    pub fn is_last(&self) -> bool {
        matches!(self, LaunchStep::Reuse(_) | LaunchStep::Launched(_) | LaunchStep::Failed(_))
    }
}

#[derive(Clone, Debug, PartialEq)]
enum Phase {
    Closing { until: Option<f64> },
    Exits,
    Reuse,
    Keys { since: Option<f64>, told: Vec<&'static str> },
    Launching { until: Option<f64> },
    Process { until: f64 },
    Done,
}

/// One app's run.
#[derive(Clone, Debug)]
pub struct LaunchRun {
    /// The instances still finishing (pid, when it was asked to quit), in pid order.
    dying: VecDeque<(i64, f64)>,
    waits: LaunchWaits,
    phase: Phase,
    later: VecDeque<LaunchStep>,
}

impl LaunchRun {
    pub fn new(dying: Vec<(i64, f64)>, waits: LaunchWaits) -> Self {
        let mut dying = dying;
        dying.sort_by_key(|d| d.0);
        LaunchRun { dying: dying.into(), waits, phase: Phase::Closing { until: None }, later: VecDeque::new() }
    }

    pub fn is_done(&self) -> bool {
        self.phase == Phase::Done && self.later.is_empty()
    }

    /// The next step, from what the shell read now.
    pub fn next(&mut self, f: &LaunchFacts) -> LaunchStep {
        if let Some(s) = self.later.pop_front() {
            return s;
        }
        let w = self.waits;
        loop {
            match &mut self.phase {
                Phase::Done => return LaunchStep::Wait { until: f.now, every: w.every },
                Phase::Closing { until } => {
                    let cap = *until.get_or_insert(f.now + w.quit);
                    if f.closing && f.now < cap {
                        return LaunchStep::Wait { until: cap, every: w.every };
                    }
                    self.phase = Phase::Exits;
                }
                Phase::Exits => {
                    let Some(&(pid, asked_at)) = self.dying.front() else {
                        self.phase = Phase::Reuse;
                        continue;
                    };
                    if !f.live.contains(&pid) {
                        self.dying.pop_front();
                        return LaunchStep::Exited(pid);
                    }
                    let cap = asked_at + w.quit;
                    if f.now >= cap {
                        self.dying.pop_front();
                        return LaunchStep::TakeBack(pid);
                    }
                    return LaunchStep::Wait { until: cap, every: w.every };
                }
                Phase::Reuse => {
                    if let Some(&pid) = f.live.first() {
                        self.phase = Phase::Done;
                        return LaunchStep::Reuse(pid);
                    }
                    self.phase = Phase::Keys { since: None, told: Vec::new() };
                }
                Phase::Keys { since, told } => {
                    let keys = holding(&f.held);
                    let Some(t0) = *since else {
                        if keys.is_empty() {
                            self.phase = Phase::Launching { until: None };
                            continue;
                        }
                        *since = Some(f.now);
                        *told = keys.clone();
                        return LaunchStep::KeysHeld(keys);
                    };
                    if !f.wanted {
                        self.phase = Phase::Done;
                        self.later.push_back(LaunchStep::Failed(LaunchFail::Superseded));
                        return LaunchStep::KeysDone(KeysEnd::GivenUp);
                    }
                    if keys.is_empty() {
                        self.phase = Phase::Launching { until: None };
                        return LaunchStep::KeysDone(KeysEnd::LetGo);
                    }
                    if f.now >= t0 + w.keys {
                        self.phase = Phase::Launching { until: None };
                        return LaunchStep::KeysDone(KeysEnd::StillHeld);
                    }
                    if keys != *told {
                        *told = keys.clone();
                        return LaunchStep::KeysHeld(keys);
                    }
                    return LaunchStep::Wait { until: t0 + w.keys, every: w.keys_every };
                }
                Phase::Launching { until } => match f.asked {
                    None => {
                        let cap = *until.get_or_insert(f.now + w.quit);
                        if f.closing && f.now < cap {
                            return LaunchStep::Wait { until: cap, every: w.every };
                        }
                        return LaunchStep::Launch;
                    }
                    Some(false) => {
                        self.phase = Phase::Done;
                        return LaunchStep::Failed(LaunchFail::NotStarted);
                    }
                    Some(true) => self.phase = Phase::Process { until: f.now + w.launch },
                },
                Phase::Process { until } => {
                    if let Some(&pid) = f.live.first() {
                        self.phase = Phase::Done;
                        return LaunchStep::Launched(pid);
                    }
                    if f.now >= *until {
                        self.phase = Phase::Done;
                        return LaunchStep::Failed(LaunchFail::NoProcess);
                    }
                    return LaunchStep::Wait { until: *until, every: w.every };
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts(now: f64, live: &[i64]) -> LaunchFacts {
        LaunchFacts { now, live: live.to_vec(), held: Vec::new(), wanted: true, asked: None, closing: false }
    }

    #[test]
    fn a_running_instance_is_reused_as_it_is() {
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        assert_eq!(r.next(&facts(0.0, &[42, 43])), LaunchStep::Reuse(42));
        assert!(r.is_done());
    }

    #[test]
    fn none_running_it_is_started_and_its_process_waited_for() {
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        assert_eq!(r.next(&facts(0.0, &[])), LaunchStep::Launch);
        assert_eq!(r.next(&facts(0.0, &[])), LaunchStep::Launch, "asked again until it's answered");
        let asked = |now: f64, live: &[i64]| LaunchFacts { asked: Some(true), ..facts(now, live) };
        assert_eq!(r.next(&asked(1.0, &[])), LaunchStep::Wait { until: 11.0, every: 0.02 });
        assert_eq!(r.next(&asked(2.0, &[77])), LaunchStep::Launched(77));
        // (Refused by the OS; or no process within `launch`.)
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        r.next(&facts(0.0, &[]));
        assert_eq!(
            r.next(&LaunchFacts { asked: Some(false), ..facts(0.0, &[]) }),
            LaunchStep::Failed(LaunchFail::NotStarted)
        );
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        r.next(&facts(0.0, &[]));
        r.next(&asked(0.0, &[]));
        assert_eq!(r.next(&asked(9.99, &[])), LaunchStep::Wait { until: 10.0, every: 0.02 });
        assert_eq!(r.next(&asked(10.0, &[])), LaunchStep::Failed(LaunchFail::NoProcess));
    }

    #[test]
    fn a_finishing_instance_is_waited_for_in_pid_order_then_taken_back_at_its_cap() {
        // (5 asked at 0, 3 asked at 1: 3 first; quit = 6.)
        let mut r = LaunchRun::new(vec![(5, 0.0), (3, 1.0)], LaunchWaits::default());
        assert_eq!(r.next(&facts(2.0, &[3, 5])), LaunchStep::Wait { until: 7.0, every: 0.02 });
        assert_eq!(r.next(&facts(2.5, &[5])), LaunchStep::Exited(3), "its process gone: its exit heard");
        assert_eq!(r.next(&facts(2.5, &[5])), LaunchStep::Wait { until: 6.0, every: 0.02 });
        assert_eq!(r.next(&facts(6.0, &[5])), LaunchStep::TakeBack(5), "still running at its cap: Margin's again");
        assert_eq!(r.next(&facts(6.0, &[5])), LaunchStep::Reuse(5), "then reused, as it runs");
    }

    #[test]
    fn held_keys_said_then_the_start_once_let_go_at_the_cap_all_the_same_or_given_up() {
        let held = |now: f64, keys: &[&str], wanted: bool| LaunchFacts {
            held: keys.iter().map(|k| k.to_string()).collect(),
            wanted,
            ..facts(now, &[])
        };
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        let first = r.next(&held(0.0, &["option", "command"], true));
        assert!(matches!(&first, LaunchStep::KeysHeld(k) if !k.is_empty()), "{first:?}");
        assert_eq!(r.next(&held(0.05, &["option", "command"], true)), LaunchStep::Wait { until: 30.0, every: 0.05 });
        let changed = r.next(&held(0.1, &["option"], true));
        assert!(
            matches!(&changed, LaunchStep::KeysHeld(k) if k.len() == 1),
            "said again when they change: {changed:?}"
        );
        assert_eq!(r.next(&held(0.2, &[], true)), LaunchStep::KeysDone(KeysEnd::LetGo));
        assert_eq!(r.next(&held(0.2, &[], true)), LaunchStep::Launch);
        // (Still held at the cap: started all the same.)
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        r.next(&held(0.0, &["option"], true));
        assert_eq!(r.next(&held(30.0, &["option"], true)), LaunchStep::KeysDone(KeysEnd::StillHeld));
        assert_eq!(r.next(&held(30.0, &["option"], true)), LaunchStep::Launch);
        // (Another item picked meanwhile: given up, never started.)
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        r.next(&held(0.0, &["option"], true));
        assert_eq!(r.next(&held(1.0, &["option"], false)), LaunchStep::KeysDone(KeysEnd::GivenUp));
        assert_eq!(r.next(&held(1.0, &["option"], false)), LaunchStep::Failed(LaunchFail::Superseded));
        assert!(r.is_done());
        // (Nothing held: no keys' step at all.)
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        assert_eq!(r.next(&held(0.0, &["fn"], false)), LaunchStep::Launch, "keys no app reads: not held for");
    }

    #[test]
    fn an_instance_still_being_closed_is_waited_for_first_then_its_exit() {
        // (Music closed from its row at 0, out of sight, its close going on in the background and asked to quit at 0.8;
        // opened again at 0.1: its close waited for, then its exit; never reused as it runs meanwhile.)
        let closing = |now: f64, live: &[i64], closing: bool| LaunchFacts { closing, ..facts(now, live) };
        let mut r = LaunchRun::new(vec![(9, 0.0)], LaunchWaits::default());
        assert_eq!(r.next(&closing(0.1, &[9], true)), LaunchStep::Wait { until: 6.1, every: 0.02 });
        assert_eq!(r.next(&closing(0.5, &[9], true)), LaunchStep::Wait { until: 6.1, every: 0.02 });
        assert_eq!(r.next(&closing(0.9, &[9], false)), LaunchStep::Wait { until: 6.0, every: 0.02 }, "its exit next");
        assert_eq!(r.next(&closing(1.2, &[], false)), LaunchStep::Exited(9));
        assert_eq!(r.next(&closing(1.2, &[], false)), LaunchStep::Launch, "started anew");
        // (The person's app, given back in the background and never quit: reused only once its close is over.)
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        assert_eq!(r.next(&closing(0.1, &[4], true)), LaunchStep::Wait { until: 6.1, every: 0.02 });
        assert_eq!(r.next(&closing(0.4, &[4], false)), LaunchStep::Reuse(4));
        // (A close never over: gone on at `quit`, as a finishing one is.)
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        r.next(&closing(0.0, &[4], true));
        assert_eq!(r.next(&closing(6.0, &[4], true)), LaunchStep::Reuse(4));
        // (A finishing one past its cap while its close is still waited for: taken back once that's over.)
        let mut r = LaunchRun::new(vec![(9, 0.0)], LaunchWaits::default());
        r.next(&closing(0.0, &[9], true));
        assert_eq!(r.next(&closing(6.0, &[9], false)), LaunchStep::TakeBack(9));
    }

    #[test]
    fn never_launched_while_an_ended_instance_is_still_listed() {
        // (Calculator quit to be opened again (the real Mac, 2026-12-07 20:13:21): its process gone, the OS still listing
        // it; LaunchServices refuses a launch meanwhile. Waited for, at the start or once its exit is heard in the run.)
        let closing = |now: f64, live: &[i64], closing: bool| LaunchFacts { closing, ..facts(now, live) };
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        assert_eq!(r.next(&closing(0.0, &[], true)), LaunchStep::Wait { until: 6.0, every: 0.02 });
        assert_eq!(r.next(&closing(0.05, &[], false)), LaunchStep::Launch, "no longer listed: started");
        // (A finishing one's exit heard, still listed: the launch held until it isn't.)
        let mut r = LaunchRun::new(vec![(9, 0.0)], LaunchWaits::default());
        assert_eq!(r.next(&closing(0.5, &[], false)), LaunchStep::Exited(9));
        assert_eq!(
            r.next(&closing(0.5, &[], true)),
            LaunchStep::Wait { until: 6.5, every: 0.02 },
            "listed after its exit"
        );
        assert_eq!(r.next(&closing(0.6, &[], false)), LaunchStep::Launch);
        // (Listed on and on: started at `quit` all the same.)
        let mut r = LaunchRun::new(Vec::new(), LaunchWaits::default());
        r.next(&closing(0.0, &[], true));
        assert_eq!(r.next(&closing(6.0, &[], true)), LaunchStep::Wait { until: 12.0, every: 0.02 });
        assert_eq!(r.next(&closing(12.0, &[], true)), LaunchStep::Launch);
    }
}
