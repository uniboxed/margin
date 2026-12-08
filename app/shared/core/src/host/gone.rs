//! An app or its window gone, as every OS hears it (HostEngine `appQuit`, `windowGone`, `heard`): what Margin takes it
//! for, and what's said. The engine's own cleanup (the Mac's tiles and Spaces) stays each OS's; the session maps every
//! kind to its item closed (session/events.rs `host_gone`).

use std::collections::BTreeSet;

/// Why a host is gone, as the engine emits it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GoneKind {
    /// Its app quit, not by Margin.
    QuitByUser,
    /// Its window closed, its app still running.
    WindowClosed,
    /// Closed by Margin (a row's close, Margin's quit).
    Closed,
}

impl GoneKind {
    pub fn name(self) -> &'static str {
        match self {
            GoneKind::QuitByUser => "quitByUser",
            GoneKind::WindowClosed => "windowClosed",
            GoneKind::Closed => "closed",
        }
    }
}

/// What an app said to have quit is taken for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SaidQuit {
    /// Its process still runs (a second, independent read): nothing changes, still hosted and still Margin's if it
    /// was. `say`: the first time for this pid while it's ours (hosted or started by Margin).
    Kept { say: bool },
    /// Quit: its hosts forgotten (`forget`: none while an operation runs; that operation decides) and each emitted
    /// `QuitByUser`.
    Quit { forget: bool },
}

/// The pids said to have quit whose process still ran (each said once).
#[derive(Clone, Debug, Default)]
pub struct Doubts(BTreeSet<i64>);

impl Doubts {
    /// An app said to have quit (the OS's notice, or its process gone at a poll): `runs` the process read again,
    /// `ours` whether a host or Margin's launch is that pid, `busy` whether an operation is under way. 2026-11-17, Maps
    /// (UIKit's), parked with no window, attempted termination and ran on: taken for quit, it was later hosted as "an
    /// app the person opened".
    pub fn said_quit(&mut self, pid: i64, runs: bool, ours: bool, busy: bool) -> SaidQuit {
        if runs {
            return SaidQuit::Kept { say: ours && self.0.insert(pid) };
        }
        self.0.remove(&pid);
        SaidQuit::Quit { forget: !busy }
    }
}

/// What the OS heard from outside about a hosted app's process (the Mac: LaunchServices' notices).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Heard {
    /// Something asked it to open a document or itself (another app, Finder, a link).
    OpenRequest,
    /// Its application type changed (the Mac: it may have become a Dock app).
    TypeChanged,
}

/// What's done about it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HeardDo {
    /// Counted and said (`outsideOpen`): it stays hosted.
    OutsideOpen,
    /// Its type read now: a regular app's is promoted (it has its own Dock icon now), else said only.
    ReadType,
    Nothing,
}

/// A host's facts: given its own Dock icon by Margin (`docked`), started by Margin, already promoted.
pub fn heard(what: Heard, docked: bool, launched_by_margin: bool, promoted: bool) -> HeardDo {
    match what {
        Heard::OpenRequest if !docked => HeardDo::OutsideOpen,
        Heard::TypeChanged if launched_by_margin && !promoted && !docked => HeardDo::ReadType,
        _ => HeardDo::Nothing,
    }
}

/// Whether the person's own open of an app Margin hosts takes them to Margin, to its item (Tirth, 2026-12-07: from
/// the Dock, Spotlight, Finder, ⌘-Tab, a notification): an app's window (`is_app`: a browser's windows come and go
/// with its copies), parked (`parked`: out of sight, and shown in Margin before, so never one made ready out of sight
/// or kept out), when it's heard (`was_parked`: one Margin itself is bringing in is shown by then), its app still the
/// front one (`front`), nothing of it in sight in Margin (`visible`), and no window of it outside Margin (`outside`:
/// macOS goes there, as it would).
pub fn to_margin(is_app: bool, was_parked: bool, parked: bool, front: bool, visible: bool, outside: bool) -> bool {
    is_app && was_parked && parked && front && !visible && !outside
}

/// The first of an app's windows Margin doesn't host (its `candidates`, each with the Spaces the window server lists it
/// in: None, unread) that's outside Margin for the person's own open (`to_margin`'s `outside`): in a Space that isn't
/// Margin's (`margin`: Margin's Space and the hosted windows' own full-screen Spaces), or unread (macOS may go there).
/// macOS brings forward an app's windows in a Space; one in none (a parked window's private Space isn't listed; one its
/// app keeps out of sight) takes it nowhere. The real Mac, 2026-12-07 23:46: Notes' 500×500 window AppKit keeps off
/// screen in no Space, and Music's second 1254×933 one in none, each taken for a window outside Margin: the Dock's click
/// on either app left to macOS, which showed nothing of it, its item never shown.
pub fn outside_window(windows: &[(i64, Option<Vec<u64>>)], margin: &[u64]) -> Option<i64> {
    windows
        .iter()
        .find(|(_, spaces)| spaces.as_ref().is_none_or(|list| list.iter().any(|s| !margin.contains(s))))
        .map(|(number, _)| *number)
}

/// Whether a host is quit and opened again with no Dock icon, its item shown (Tirth, 2026-12-07): an app's window
/// (`is_app`) in window mode (`window_mode`: a full-screen one's Space is its own, the Dock never follows it), started
/// by Margin with none (`launched_by_margin`, not `docked`), that became a Dock app (`promoted`) by the person's own
/// open of it (`opened_from_outside`: LaunchServices makes a running app with no Dock icon a Dock app when it's asked to
/// open, and nothing outside it can undo that). As a Dock app the Dock takes the display to its Desktop each time it
/// comes in front (its window in Margin's Space isn't one the Dock sees). Its state is lost, as when it quits. One that
/// became a Dock app with no open of the person's heard isn't: Margin's own start of it again never loops.
pub fn redock_promoted(
    is_app: bool,
    window_mode: bool,
    launched_by_margin: bool,
    docked: bool,
    promoted: bool,
    opened_from_outside: bool,
) -> bool {
    is_app && window_mode && launched_by_margin && !docked && promoted && opened_from_outside
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_mode_app_margin_started_made_a_dock_app_by_the_persons_open_is_opened_again_with_none() {
        assert!(redock_promoted(true, true, true, false, true, true), "promoted by the person's open: opened again");
        assert!(!redock_promoted(false, true, true, false, true, true), "a browser's window: never");
        assert!(
            !redock_promoted(true, false, true, false, true, true),
            "full screen (a tile): the Dock never follows it"
        );
        assert!(!redock_promoted(true, true, false, false, true, true), "the person's own app: never quit");
        assert!(!redock_promoted(true, true, true, true, true, true), "given its Dock icon by Margin: it needs it");
        assert!(!redock_promoted(true, true, true, false, false, true), "still with no Dock icon");
        assert!(
            !redock_promoted(true, true, true, false, true, false),
            "no open of the person's heard: not theirs (a loop's guard)"
        );
    }

    #[test]
    fn the_persons_own_open_of_a_parked_app_goes_to_margin_unless_its_seen_or_has_a_window_outside() {
        assert!(to_margin(true, true, true, true, false, false), "parked, front, nothing of it elsewhere: to Margin");
        assert!(!to_margin(false, true, true, true, false, false), "a browser's window: never");
        assert!(!to_margin(true, false, true, true, false, false), "shown when it came forward (Margin's own show)");
        assert!(!to_margin(true, true, false, true, false, false), "shown meanwhile");
        assert!(!to_margin(true, true, true, false, false, false), "another app in front since");
        assert!(!to_margin(true, true, true, true, true, false), "something of it in sight in Margin");
        assert!(!to_margin(true, true, true, true, false, true), "a window of it outside Margin: macOS goes there");
    }

    #[test]
    fn only_a_window_in_a_space_that_isnt_margins_is_outside() {
        let margin = [10, 20];
        assert_eq!(outside_window(&[], &margin), None, "no other window");
        assert_eq!(
            outside_window(&[(5, Some(vec![]))], &margin),
            None,
            "in no Space (kept out of sight, or parked): not outside"
        );
        assert_eq!(outside_window(&[(5, Some(vec![10]))], &margin), None, "in Margin's Space: not outside");
        assert_eq!(
            outside_window(&[(5, Some(vec![20]))], &margin),
            None,
            "in a hosted window's own full-screen Space: not outside"
        );
        assert_eq!(outside_window(&[(5, Some(vec![1]))], &margin), Some(5), "on a Desktop: outside");
        assert_eq!(
            outside_window(&[(5, Some(vec![10, 1]))], &margin),
            Some(5),
            "on every Space, a Desktop among them: outside"
        );
        assert_eq!(outside_window(&[(5, None)], &margin), Some(5), "its Spaces unread: outside, as before");
        assert_eq!(
            outside_window(&[(5, Some(vec![])), (6, Some(vec![10])), (7, Some(vec![3]))], &margin),
            Some(7),
            "the first outside one, past those that aren't"
        );
    }

    #[test]
    fn an_app_said_quit_whose_process_runs_is_kept_said_once_while_ours() {
        let mut d = Doubts::default();
        assert_eq!(d.said_quit(7, true, true, false), SaidQuit::Kept { say: true });
        assert_eq!(d.said_quit(7, true, true, false), SaidQuit::Kept { say: false }, "said once");
        assert_eq!(d.said_quit(8, true, false, false), SaidQuit::Kept { say: false }, "not ours: nothing said");
        assert_eq!(d.said_quit(7, false, true, false), SaidQuit::Quit { forget: true });
        assert_eq!(d.said_quit(7, true, true, false), SaidQuit::Kept { say: true }, "a new doubt after it's gone");
        assert_eq!(
            d.said_quit(9, false, true, true),
            SaidQuit::Quit { forget: false },
            "an operation under way decides"
        );
    }

    #[test]
    fn heard_from_outside_by_the_hosts_facts() {
        assert_eq!(heard(Heard::OpenRequest, false, true, false), HeardDo::OutsideOpen);
        assert_eq!(
            heard(Heard::OpenRequest, true, true, false),
            HeardDo::Nothing,
            "its own Dock icon: its opens are its"
        );
        assert_eq!(heard(Heard::TypeChanged, false, true, false), HeardDo::ReadType);
        assert_eq!(heard(Heard::TypeChanged, false, false, false), HeardDo::Nothing, "the person's app");
        assert_eq!(heard(Heard::TypeChanged, false, true, true), HeardDo::Nothing, "promoted already");
        assert_eq!(heard(Heard::TypeChanged, true, true, false), HeardDo::Nothing);
        assert_eq!(GoneKind::QuitByUser.name(), "quitByUser");
    }
}
