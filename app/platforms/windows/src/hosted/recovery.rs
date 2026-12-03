//! After a crash, on Windows (`--hosted`): the marker a Margin left (marker.rs) handed to margin-core's recovery
//! (host/recovery.rs `plan`) as plain facts, and its plan carried out in Windows' terms. Every decision is the core's:
//! which records are still ours (an app Margin started still that launch, the person's app still that launch, a pid used
//! again never taken for it), what's given back, which apps Margin started are quit (all at once, waited for together:
//! `QuitRun`). Windows' facts: a process's launch is its start time (`GetProcessTimes`, exact; the core's 2 s match
//! includes it), its app's identity its executable's path; every host is in window mode. Windows' own check stays
//! here: a window handle is acted on only while it still names that process's window (a handle can name another
//! window later). A copy's browser window (`browser_window`, always one Margin made) is the core's `copy_window`.
//! OS-neutral, tested on any OS; the reads are the caller's.

use margin_core::host::recovery::{MarkedApp, MarkedWindow, Marker as Facts, Plan, Running};

use crate::marker::{Marker, Record};

/// A process's start time (100 ns since 1601, `GetProcessTimes`) in seconds, as the core compares launches.
pub fn secs(started: u64) -> f64 {
    started as f64 / 1e7
}

/// What runs as a pid now: its executable's path and its start time (None: nothing).
pub type Now<'a> = &'a dyn Fn(u32) -> Option<(String, u64)>;

fn running(now: Now, pid: u32) -> Option<Running> {
    now(pid).map(|(exe, started)| Running { bundle: exe, launched_at: Some(secs(started)) })
}

/// The marker as the core's facts. `own`: this Margin's pid and executable.
pub fn facts(m: &Marker, own: (u32, &str), now: Now) -> Facts {
    let apps = m
        .apps
        .iter()
        .map(|a| MarkedApp {
            pid: i64::from(a.pid),
            bundle: a.exe.clone(),
            launched_at: Some(secs(a.started)),
            quit_asked: a.quit_asked,
            now: running(now, a.pid),
        })
        .collect();
    let windows = m
        .records
        .iter()
        .map(|r| {
            let app_pid = r.app_pid.unwrap_or(r.pid);
            MarkedWindow {
                pid: i64::from(app_pid),
                own_safari_window: false,
                copy_window: r.browser_window.is_some(),
                person_app: r.person,
                bundle: r.exe.clone(),
                app_launched_at: r.app_started.map(secs),
                window_mode: true,
                frame: r.kept.is_some(),
                frame_changed: Some(true),
                now: running(now, app_pid),
            }
        })
        .collect();
    Facts {
        pid: m.pid.map_or(0, i64::from),
        writer_now: m.pid.and_then(|p| running(now, p)),
        apps,
        windows,
        own_pid: i64::from(own.0),
        own_bundle: Some(own.1.to_string()),
        safari_bundle: String::new(),
        ..Facts::default()
    }
}

/// What a recovery does with what's on disk: the start's (before anything else) and the crash watchdog's (watch.rs, the
/// moment the Margin it watched ended) alike, one function so the two never disagree. None: nothing to do (no marker:
/// the last Margin quit with every window given back). Else the core's plan, `another_margins` among it (a marker of a
/// Margin that runs: nothing touched). `own`: the recovering process and its executable.
pub fn decide(m: Option<&Marker>, own: (u32, &str), now: Now) -> Option<Plan> {
    m.map(|m| margin_core::host::recovery::plan(&facts(m, own, now)))
}

/// What's done with one window record.
#[derive(Clone, Debug, PartialEq)]
pub enum Act {
    /// Still ours and its handle still that process's window: put back as kept (shown again, its taskbar button back).
    GiveBack(Record),
    /// A copy's browser window: left for that copy to close once it links (never closed blind).
    CloseLater(Record),
    /// Not ours any more, or its handle names another window now: nothing touched.
    Drop(Record),
}

/// The plan in Windows' terms: each record's act (in the marker's order) and the apps to quit. `owner(hwnd)`: the
/// process a window handle names now and that process's start (None: no such window).
pub fn acts(m: &Marker, plan: &Plan, owner: &dyn Fn(i64) -> Option<(u32, u64)>) -> (Vec<Act>, Vec<i64>) {
    if plan.another_margins {
        return (m.records.iter().cloned().map(Act::Drop).collect(), Vec::new());
    }
    let acts = m
        .records
        .iter()
        .zip(&plan.windows)
        .map(|(r, w)| {
            let same_window = owner(r.hwnd) == Some((r.pid, r.started));
            match (w.close_later, w.give_back && same_window) {
                (true, _) => Act::CloseLater(r.clone()),
                (false, true) => Act::GiveBack(r.clone()),
                _ => Act::Drop(r.clone()),
            }
        })
        .collect();
    (acts, plan.alive.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::marker::{App, Kept, Show};
    use margin_core::geometry::Rect;
    use margin_core::host::recovery::plan;

    const CALC: &str = "C:\\Program Files\\WindowsApps\\Calc\\CalculatorApp.exe";
    const MAP: &str = "C:\\Windows\\System32\\charmap.exe";
    const OWN: &str = "C:\\Margin\\margin.exe";

    fn record(host: &str, hwnd: i64, pid: u32, started: u64, person: bool, exe: &str) -> Record {
        Record {
            host: host.into(),
            hwnd,
            pid,
            started,
            kept: Some(Kept { normal: Rect::new(10.0, 10.0, 600.0, 400.0), show: Show::Normal }),
            taskbar_removed: true,
            hidden: false,
            browser_window: None,
            app_pid: None,
            person,
            exe: Some(exe.into()),
            app_started: Some(started),
        }
    }

    fn marker() -> Marker {
        let mut m = Marker::new(vec![
            record("app:calc", 0x10, 40, 1_000_000_000, false, CALC),
            record("app:map", 0x20, 50, 2_000_000_000, true, MAP),
            record("app:gone", 0x30, 60, 3_000_000_000, false, CALC),
        ]);
        m.apps = vec![App { pid: 40, exe: CALC.into(), started: 1_000_000_000, quit_asked: false }];
        m.pid = Some(7);
        m
    }

    /// The processes now: Calculator and Character Map still those launches; pid 60 another app; the old Margin gone.
    fn now(pid: u32) -> Option<(String, u64)> {
        match pid {
            40 => Some((CALC.into(), 1_000_000_000)),
            50 => Some((MAP.into(), 2_000_000_000)),
            60 => Some(("C:\\Other\\other.exe".into(), 9_000_000_000)),
            _ => None,
        }
    }

    #[test]
    fn its_windows_given_back_its_apps_quit_others_dropped() {
        let m = marker();
        let f = facts(&m, (8, OWN), &now);
        let p = plan(&f);
        let owner = |hwnd: i64| match hwnd {
            0x10 => Some((40, 1_000_000_000)),
            0x20 => Some((50, 2_000_000_000)),
            0x30 => Some((60, 9_000_000_000)),
            _ => None,
        };
        let (acts, quit) = acts(&m, &p, &owner);
        assert!(matches!(&acts[0], Act::GiveBack(r) if r.host == "app:calc"), "Margin's app, still that launch");
        assert!(matches!(&acts[1], Act::GiveBack(r) if r.host == "app:map"), "the person's app, still that launch");
        assert!(matches!(&acts[2], Act::Drop(_)), "its pid another app's now: never touched");
        assert_eq!(quit, vec![40], "the app Margin started quit; the person's left running");
    }

    #[test]
    fn a_handle_that_names_another_window_now_is_never_touched() {
        let m = marker();
        let p = plan(&facts(&m, (8, OWN), &now));
        let (acts, _) = acts(&m, &p, &|_| Some((99, 1)));
        assert!(acts.iter().all(|a| matches!(a, Act::Drop(_))), "{acts:?}");
    }

    #[test]
    fn a_copys_browser_window_is_left_for_its_copy() {
        let mut m = marker();
        m.apps.clear();
        let mut r = record("chrome:p-1", 0x40, 70, 4_000_000_000, false, "C:\\Chrome\\chrome.exe");
        r.kept = None;
        r.browser_window = Some(("chrome:p-1".into(), 77));
        m.records = vec![r];
        let now = |pid: u32| (pid == 70).then(|| ("C:\\Chrome\\chrome.exe".to_string(), 4_000_000_000));
        let f = facts(&m, (8, OWN), &now);
        assert!(f.windows[0].copy_window);
        let p = plan(&f);
        let (acts, quit) = acts(&m, &p, &|_| Some((70, 4_000_000_000)));
        assert!(matches!(&acts[0], Act::CloseLater(_)), "{acts:?}");
        assert!(quit.is_empty());
    }

    #[test]
    fn another_margins_marker_while_it_runs_is_left_alone() {
        let m = marker();
        let now = |pid: u32| if pid == 7 { Some((OWN.to_string(), 5)) } else { now(pid) };
        let p = plan(&facts(&m, (8, OWN), &now));
        assert!(p.another_margins);
        let (acts, quit) = acts(&m, &p, &|_| Some((40, 1_000_000_000)));
        assert!(acts.iter().all(|a| matches!(a, Act::Drop(_))) && quit.is_empty());
    }

    #[test]
    fn the_watchdog_and_the_start_decide_alike() {
        // (The watchdog, pid 9, the same executable: the Margin it watched, pid 7, wrote the marker.)
        assert_eq!(decide(None, (9, OWN), &now), None, "no marker: a quit that gave everything back, nothing to do");
        let m = marker();
        let running = |pid: u32| if pid == 7 { Some((OWN.to_string(), 5)) } else { now(pid) };
        let p = decide(Some(&m), (9, OWN), &running).expect("a plan");
        assert!(p.another_margins, "while the Margin it watches runs: nothing touched");
        let p = decide(Some(&m), (9, OWN), &now).expect("a plan");
        assert!(!p.another_margins, "that Margin ended: its marker is the watchdog's to recover");
        assert_eq!(p, plan(&facts(&m, (9, OWN), &now)));
        assert_eq!(Some(p), decide(Some(&m), (8, OWN), &now), "the next start's plan the same");
    }

    #[test]
    fn a_launch_by_its_exact_start_time_within_the_cores_match() {
        assert_eq!(secs(10_000_000), 1.0);
        assert_eq!(secs(0), 0.0);
    }
}
