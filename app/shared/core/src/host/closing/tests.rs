//! A host's close and Margin's quit as runs (ported from the engine's: T/host-tests.swift's close and quit cases,
//! their order and decisions; the Swift ones stay as the engine's integration tests).

use super::*;

fn app() -> Facts {
    Facts { launched_by_margin: true, an_app: true, ..Facts::default() }
}

fn at(now: f64, host: Facts, answer: Option<bool>) -> CloseFacts {
    CloseFacts { now, host, answer }
}

/// Drives a run with the same facts and these answers in turn (a step with no answer takes none), at `now`; the steps.
fn drive(r: &mut CloseRun, now: f64, host: Facts, answers: &[Option<bool>]) -> Vec<CloseStep> {
    answers.iter().map(|a| r.next(&at(now, host, *a))).collect()
}

const W: CloseWaits = CloseWaits { quit: 6.0, close: 0.6, close_press: 0.3, every: 0.02, look_every: 0.05 };

#[test]
fn a_second_document_after_detach_cancels_the_quit_but_still_releases_parked_windows() {
    for shared in [false, true] {
        let mut r = CloseRun::new(Exit::Watched, W);
        let old = Facts { window_mode: true, ..app() };
        let given_back = Facts { launched_by_margin: false, shares_app: shared, ..old };
        assert_eq!(r.next(&at(0.0, old, None)), CloseStep::Hide { finishing: true });
        assert_eq!(r.next(&at(0.0, old, None)), CloseStep::Detach);
        assert_eq!(r.next(&at(0.2, given_back, Some(false))), CloseStep::GiveBack(GiveBack::Frame));
        assert_eq!(r.next(&at(0.2, given_back, None)), CloseStep::Home);
        if !shared {
            assert_eq!(r.next(&at(0.2, given_back, None)), CloseStep::ReleaseOthers);
        }
        assert_eq!(r.next(&at(0.2, given_back, None)), CloseStep::Closed);
    }
}

#[test]
fn a_row_closed_window_mode_its_frame_back_its_close_button_then_asked_to_quit_and_watched() {
    let f = Facts { shown: true, window_mode: true, frame_changed: true, ..app() };
    let mut r = CloseRun::new(Exit::Watched, W);
    let steps = drive(
        &mut r,
        0.0,
        f,
        &[None, None, None, None, None, Some(false), None, Some(true), Some(true), Some(false), None, None],
    );
    assert_eq!(
        steps,
        [
            CloseStep::Hide { finishing: true },
            CloseStep::Detach,
            CloseStep::Freeze,
            CloseStep::GiveBack(GiveBack::Frame),
            CloseStep::Read(CloseRead::KeepsWindows),
            CloseStep::CloseFirst { freeze: true },
            CloseStep::Read(CloseRead::Pressable),
            CloseStep::Press,
            CloseStep::Read(CloseRead::Open),
            CloseStep::ClosedFirst(CloseFirstEnd::Closed),
            CloseStep::ReleaseOthers,
            CloseStep::AskQuitWatched,
        ]
    );
    assert!(!r.is_done());
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Closed, "closed first: nothing to take home");
    assert!(r.is_done());
}

#[test]
fn a_row_closed_while_its_app_asks_something_is_revealed_answered_then_pressed_and_quit() {
    let asking = Facts { asking: true, shown: true, window_mode: true, frame_changed: true, ..app() };
    let answered = Facts { asking: false, ..asking };
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::Reveal, "in front of Margin, its keys: never hidden");
    assert_eq!(r.next(&at(0.0, asking, Some(true))), CloseStep::Detach, "the next item's show never waits");
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(0.0, asking, Some(true))), CloseStep::Wait { until: 6.0, every: 0.05 }, "the person answers");
    // Answered (its dialog gone), its window still open: pressed as the row's close asked.
    assert_eq!(r.next(&at(2.0, answered, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(2.0, answered, Some(true))), CloseStep::Press);
    assert_eq!(r.next(&at(2.0, answered, Some(true))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(2.1, answered, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::Closed));
    assert_eq!(r.next(&at(2.1, answered, None)), CloseStep::ReleaseOthers);
    assert_eq!(r.next(&at(2.1, answered, None)), CloseStep::AskQuitWatched);
    assert_eq!(r.next(&at(2.1, answered, None)), CloseStep::Closed);
    // Its window closed while it was answered (its app's own close): the close goes on, nothing pressed.
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, asking, &[None, Some(true), None]);
    assert_eq!(r.next(&at(1.0, asking, Some(false))), CloseStep::ReleaseOthers);
    assert_eq!(r.next(&at(1.0, asking, None)), CloseStep::AskQuitWatched);
    // (At Margin's quit, or a failed open: given back as any.)
    let mut r = CloseRun::new(Exit::AtQuit, W);
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::Freeze);
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::GiveBack(GiveBack::Frame));
}

#[test]
fn a_revealed_window_never_answered_or_cancelled_is_left_to_the_person_never_hidden_or_quit() {
    let asking = Facts { asking: true, shown: true, window_mode: true, ..app() };
    // Still asking at `quit` after its reveal: the person's from now on.
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, asking, &[None, Some(true), None, Some(true)]);
    assert_eq!(r.next(&at(6.0, asking, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(6.0, asking, Some(true))), CloseStep::Left);
    assert_eq!(r.next(&at(6.0, asking, None)), CloseStep::Closed, "forgotten: its app never asked to quit");
    // Answered, pressed, still open at `close` (its own prompt cancelled): left where the person put it.
    let answered = Facts { asking: false, ..asking };
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, asking, &[None, Some(true), None, Some(true)]);
    drive(&mut r, 1.0, answered, &[None, Some(true), Some(true)]);
    assert_eq!(r.next(&at(1.0, answered, Some(true))), CloseStep::Wait { until: 1.6, every: 0.05 });
    assert_eq!(r.next(&at(1.7, answered, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.7, answered, Some(true))), CloseStep::Left);
    assert_eq!(r.next(&at(1.7, answered, None)), CloseStep::Closed);
    // The person's app asking: revealed and left, never pressed (it was going home anyway).
    let persons = Facts { launched_by_margin: false, person: true, ..asking };
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, persons, None)), CloseStep::Reveal);
    assert_eq!(r.next(&at(0.0, persons, Some(true))), CloseStep::Detach);
    assert_eq!(r.next(&at(0.0, persons, None)), CloseStep::Closed);
    // Couldn't be brought in front: hidden and closed as any row's close.
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::Reveal);
    assert_eq!(r.next(&at(0.0, asking, Some(false))), CloseStep::Hide { finishing: true });
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::Detach);
}

#[test]
fn a_hidden_rows_close_its_window_still_open_after_its_press_is_revealed_and_pressed_once_more() {
    let f = Facts { shown: true, window_mode: true, frame_changed: true, ..app() };
    let to_press = |r: &mut CloseRun| {
        let steps = drive(r, 0.0, f, &[None, None, None, None, None, Some(false), None, Some(true), Some(true)]);
        assert_eq!(steps.last(), Some(&CloseStep::Read(CloseRead::Open)), "{steps:?}");
        assert_eq!(r.next(&at(0.0, f, Some(true))), CloseStep::Wait { until: 0.6, every: 0.05 });
        assert_eq!(r.next(&at(0.6, f, None)), CloseStep::Read(CloseRead::Open));
        assert_eq!(r.next(&at(0.6, f, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::StillOpen));
        assert_eq!(r.next(&at(0.6, f, None)), CloseStep::Reveal, "its prompt (or what holds it) seen and answered");
        assert_eq!(r.next(&at(0.6, f, Some(true))), CloseStep::Press, "pressed once more, in front");
    };
    // Saved or discarded: closed, the close goes on.
    let mut r = CloseRun::new(Exit::Watched, W);
    to_press(&mut r);
    assert_eq!(r.next(&at(0.6, f, Some(true))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(0.8, f, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::Closed));
    assert_eq!(r.next(&at(0.8, f, None)), CloseStep::ReleaseOthers);
    assert_eq!(r.next(&at(0.8, f, None)), CloseStep::AskQuitWatched);
    assert_eq!(r.next(&at(0.8, f, None)), CloseStep::Closed);
    // Cancelled: still open at `close` after that press, left to the person.
    let mut r = CloseRun::new(Exit::Watched, W);
    to_press(&mut r);
    assert_eq!(r.next(&at(0.6, f, Some(true))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.3, f, Some(true))), CloseStep::Left);
    assert_eq!(r.next(&at(1.3, f, None)), CloseStep::Closed, "never asked to quit, never hidden again");
    // Its press once more never took (it never came to the front within `close_press`): left to the person all the
    // same, never asked to quit.
    let mut r = CloseRun::new(Exit::Watched, W);
    to_press(&mut r);
    assert_eq!(r.next(&at(0.6, f, Some(false))), CloseStep::Wait { until: 0.6 + 0.3, every: 0.05 }, "pressed again");
    assert_eq!(r.next(&at(0.7, f, None)), CloseStep::Press);
    assert_eq!(r.next(&at(0.9, f, Some(false))), CloseStep::Left);
    assert_eq!(r.next(&at(0.9, f, None)), CloseStep::Closed);
    // Couldn't be revealed: as before (home, then its app asked).
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, f, &[None, None, None, None, None, Some(false), None, Some(true), Some(true), Some(true)]);
    drive(&mut r, 0.6, f, &[None, Some(true), None]);
    assert_eq!(r.next(&at(0.6, f, Some(false))), CloseStep::Home);
    // (Margin's quit: a window still open after its press is kept for the marker, never revealed.)
    let mut r = CloseRun::new(Exit::AtQuit, W);
    let steps = drive(&mut r, 0.0, f, &[None, None, None, Some(false), None, Some(true), Some(true)]);
    assert_eq!(steps.last(), Some(&CloseStep::Read(CloseRead::Open)), "{steps:?}");
    drive(&mut r, 0.0, f, &[Some(true)]);
    assert_eq!(r.next(&at(0.6, f, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::StillOpen));
    assert_ne!(r.next(&at(0.6, f, None)), CloseStep::Reveal);
}

#[test]
fn at_margins_quit_an_app_keeping_its_windows_goes_home_first_then_is_asked_and_what_is_unfinished_kept() {
    // (A parked member whose exit from full screen wasn't confirmed, its app keeping its windows across a quit.)
    let f = Facts { member: true, exit_unconfirmed: true, ..app() };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    let steps = drive(&mut r, 0.0, f, &[None, None, None, Some(true), Some(true), None, None, None, Some(true)]);
    assert_eq!(
        steps,
        [
            CloseStep::Freeze,
            CloseStep::GiveBack(GiveBack::OutOfFullScreen),
            CloseStep::Read(CloseRead::KeepsWindows),
            CloseStep::Read(CloseRead::InMargin),
            CloseStep::HomeBeforeQuit,
            CloseStep::ReleaseOthers,
            CloseStep::AskQuit,
            CloseStep::Read(CloseRead::Open),
            CloseStep::Read(CloseRead::InMargin),
        ]
    );
    assert_eq!(r.next(&at(0.0, f, Some(false))), CloseStep::Unfinished { as_member: true });
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Closed);
    // (Its window gone by then: nothing unfinished; and nothing asked of a window not in Margin's place.)
    let mut r = CloseRun::new(Exit::AtQuit, W);
    drive(&mut r, 0.0, f, &[None, None, None, Some(true)]);
    assert_eq!(r.next(&at(0.0, f, Some(false))), CloseStep::ReleaseOthers, "not in Margin's place: left where it is");
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::AskQuit);
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(0.0, f, Some(false))), CloseStep::Closed, "its window closed: nothing kept");
    // (A row's close never reads what's unfinished.)
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, f, &[None, None, None, None, None, Some(true), Some(true), None]);
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::AskQuitWatched);
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Read(CloseRead::Runs), "its answer to its quit watched");
    assert_eq!(r.next(&at(0.0, f, Some(false))), CloseStep::Closed);
}

#[test]
fn each_decision_asked_with_the_facts_read_at_its_point() {
    // (Its private place gone by the time it's asked where its window goes before the quit: the facts then decide.)
    let parked = Facts { private_space: true, ..app() };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    assert_eq!(r.next(&at(0.0, parked, None)), CloseStep::GiveBack(GiveBack::Nothing), "nothing seen: no freeze");
    assert_eq!(r.next(&at(0.0, parked, None)), CloseStep::Read(CloseRead::KeepsWindows));
    assert_eq!(r.next(&at(0.0, parked, Some(true))), CloseStep::Read(CloseRead::InMargin));
    assert_eq!(r.next(&at(0.0, parked, Some(false))), CloseStep::HomeBeforeQuit, "from a private place: home");
    let mut r = CloseRun::new(Exit::AtQuit, W);
    drive(&mut r, 0.0, parked, &[None, None, Some(true)]);
    assert_eq!(r.next(&at(0.0, app(), Some(false))), CloseStep::ReleaseOthers, "out of it by then: stays");
    // (Shares its app when it's asked whether it quits: neither released nor quit, though the facts change after.)
    let shared = Facts { shares_app: true, window_mode: true, ..app() };
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, shared, None)), CloseStep::Hide { finishing: false });
    assert_eq!(r.next(&at(0.0, shared, None)), CloseStep::Detach);
    assert_eq!(r.next(&at(0.0, shared, None)), CloseStep::GiveBack(GiveBack::Frame));
    assert_eq!(r.next(&at(0.0, shared, None)), CloseStep::Home, "not quit: nothing closed first, home");
    assert_eq!(r.next(&at(0.0, app(), None)), CloseStep::Closed, "no release, no quit");
}

#[test]
fn the_persons_app_is_never_quit_its_window_home() {
    let f = Facts { person: true, an_app: true, shown: true, member: true, ..Facts::default() };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    let steps = drive(&mut r, 0.0, f, &[None, None, None, None, None, Some(true)]);
    assert_eq!(
        steps,
        [
            CloseStep::Freeze,
            CloseStep::GiveBack(GiveBack::OutOfFullScreen),
            CloseStep::Home,
            CloseStep::ReleaseOthers,
            CloseStep::Read(CloseRead::Open),
            CloseStep::Read(CloseRead::InMargin),
        ]
    );
    assert_eq!(r.next(&at(0.0, f, Some(false))), CloseStep::Closed, "home, out of full screen: nothing kept");
}

#[test]
fn the_close_button_retried_only_when_brought_its_window_waited_for_within_close() {
    let f = Facts { window_mode: true, ..app() };
    let start = |r: &mut CloseRun| drive(r, 0.0, f, &[None, None, None, None, Some(false), None]);
    // Brought: its press retried until `close_press` after the first.
    let mut r = CloseRun::new(Exit::Watched, W);
    start(&mut r);
    assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::Bring);
    assert_eq!(r.next(&at(1.1, f, Some(true))), CloseStep::Press);
    assert_eq!(r.next(&at(1.2, f, Some(false))), CloseStep::Wait { until: 1.1 + 0.3, every: 0.05 });
    assert_eq!(r.next(&at(1.25, f, None)), CloseStep::Press);
    // (A hidden close's press not taken: its app's answer looked for `close` all the same, then not pressed.)
    assert_eq!(r.next(&at(1.1 + 0.3, f, Some(false))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(2.0, f, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::NotPressed));
    assert_eq!(r.next(&at(2.0, f, None)), CloseStep::Home, "not closed: a window-mode one goes home");
    assert_eq!(r.next(&at(2.0, f, None)), CloseStep::Read(CloseRead::InMargin));
    // Where it is: pressed once, no retry.
    let mut r = CloseRun::new(Exit::Watched, W);
    start(&mut r);
    assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Press);
    assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.6, f, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::NotPressed));
    // (A failed open's: not pressed at once, as before.)
    let mut r = CloseRun::new(Exit::Waited, W);
    drive(&mut r, 0.0, f, &[None, None, None, Some(false), None]);
    assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Press);
    assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::NotPressed));
    // Not brought: quit with it open.
    let mut r = CloseRun::new(Exit::Watched, W);
    start(&mut r);
    r.next(&at(1.0, f, Some(false)));
    assert_eq!(r.next(&at(1.1, f, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::NotBrought));
    // Pressed and still open `close` after the press.
    let mut r = CloseRun::new(Exit::Watched, W);
    start(&mut r);
    r.next(&at(1.0, f, Some(true)));
    assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Wait { until: 1.6, every: 0.05 });
    assert_eq!(r.next(&at(1.3, f, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.6, f, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::StillOpen));
    // (Accessibility refused its frame: never pressed; its app never asked whether it keeps its windows.)
    let mut r = CloseRun::new(Exit::Watched, W);
    let refused = Facts { ax_refused: true, ..f };
    drive(&mut r, 0.0, refused, &[None, None]);
    assert_eq!(r.next(&at(0.0, refused, None)), CloseStep::GiveBack(GiveBack::Frame));
    assert_eq!(r.next(&at(0.0, refused, None)), CloseStep::Home);
}

#[test]
fn a_failed_opens_close_waits_for_the_quit_not_gone_its_window_to_the_desktop_and_failed() {
    let parked = Facts { private_space: true, ..app() };
    let begin = |r: &mut CloseRun| {
        let s = drive(r, 0.0, parked, &[None, None, Some(true), Some(true), None, None]);
        assert_eq!(
            s,
            [
                CloseStep::GiveBack(GiveBack::Nothing),
                CloseStep::Read(CloseRead::KeepsWindows),
                CloseStep::Read(CloseRead::InMargin),
                CloseStep::ReleaseOthers,
                CloseStep::Terminate,
                CloseStep::Terminate,
            ],
            "(in a private place, waited for: nothing before its quit; asked until it's answered)"
        );
    };
    let mut r = CloseRun::new(Exit::Waited, W);
    begin(&mut r);
    assert_eq!(r.next(&at(1.0, parked, Some(true))), CloseStep::Read(CloseRead::Runs));
    assert_eq!(r.next(&at(1.0, parked, Some(true))), CloseStep::Wait { until: 7.0, every: 0.02 });
    assert_eq!(r.next(&at(2.0, parked, None)), CloseStep::Read(CloseRead::Runs));
    assert_eq!(r.next(&at(7.0, parked, Some(true))), CloseStep::QuitEnd(QuitEnd::NotQuit { to_desktop: true }));
    assert_eq!(r.next(&at(7.0, parked, None)), CloseStep::Closed, "a failed open: nothing kept for the marker");
    // Gone in time.
    let mut r = CloseRun::new(Exit::Waited, W);
    begin(&mut r);
    r.next(&at(1.0, parked, Some(true)));
    assert_eq!(r.next(&at(1.5, parked, Some(false))), CloseStep::QuitEnd(QuitEnd::Gone));
    // No app runs as it: nothing asked, nothing waited for.
    let mut r = CloseRun::new(Exit::Waited, W);
    begin(&mut r);
    assert_eq!(r.next(&at(1.0, parked, Some(false))), CloseStep::QuitEnd(QuitEnd::NotListed));
    // Out of its private place by then: left where it is.
    let mut r = CloseRun::new(Exit::Waited, W);
    begin(&mut r);
    r.next(&at(1.0, parked, Some(true)));
    assert_eq!(r.next(&at(7.0, app(), Some(true))), CloseStep::QuitEnd(QuitEnd::NotQuit { to_desktop: false }));
    // (Waited for, its window in Margin's place: out of sight meanwhile.)
    let mut r = CloseRun::new(Exit::Waited, W);
    drive(&mut r, 0.0, app(), &[None, None, Some(true)]);
    assert_eq!(r.next(&at(0.0, app(), Some(true))), CloseStep::OutOfSight);
    assert_eq!(r.next(&at(0.0, app(), None)), CloseStep::ReleaseOthers);
}

#[test]
fn a_copys_window_made_normal_closed_by_its_copy_else_on_the_desktop_and_a_browser_window_left_to_the_person() {
    let copy = Facts { copy_window: true, private_space: true, ..Facts::default() };
    let mut r = CloseRun::new(Exit::Watched, W);
    let s = drive(&mut r, 0.0, copy, &[None, None, None, Some(false), None]);
    assert_eq!(
        s,
        [
            CloseStep::GiveBack(GiveBack::Nothing),
            CloseStep::ToNormal { in_place: false },
            CloseStep::CloseByCopy,
            CloseStep::ToDesktop(ToDesktop::CopyNotClosed),
            CloseStep::ReleaseOthers,
        ]
    );
    assert_eq!(r.next(&at(0.0, copy, None)), CloseStep::Closed, "its Safari the person's: not quit");
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, copy, &[None, None, None]);
    assert_eq!(r.next(&at(0.0, copy, Some(true))), CloseStep::ReleaseOthers, "closed by its copy");
    // (A Safari Margin started, waited for: its copy's window waits with it.)
    let started = Facts { launched_by_margin: true, ..copy };
    let mut r = CloseRun::new(Exit::Waited, W);
    drive(&mut r, 0.0, started, &[None, None, None]);
    assert_eq!(r.next(&at(0.0, started, Some(false))), CloseStep::ReleaseOthers);
    assert_eq!(r.next(&at(0.0, started, None)), CloseStep::Terminate);
    // A Safari window Margin made, in a private place: left to the person.
    let made = Facts { safari: true, made_by_margin: true, private_space: true, ..Facts::default() };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    assert_eq!(r.next(&at(0.0, made, None)), CloseStep::GiveBack(GiveBack::Nothing));
    assert_eq!(r.next(&at(0.0, made, None)), CloseStep::ToDesktop(ToDesktop::LeftToPerson));
    assert_eq!(r.next(&at(0.0, made, None)), CloseStep::ReleaseOthers);
    // (Shared with another host when its quit was decided: left to the person too, nothing released.)
    let shared = Facts { safari: true, shares_app: true, private_space: true, ..Facts::default() };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    r.next(&at(0.0, shared, None));
    assert_eq!(r.next(&at(0.0, shared, None)), CloseStep::ToDesktop(ToDesktop::LeftToPerson));
    assert_eq!(r.next(&at(0.0, shared, None)), CloseStep::Read(CloseRead::Open));
}

#[test]
fn at_margins_quit_a_copys_window_is_closed_where_its_parked_and_one_its_copy_didnt_close_is_left_for_its_safaris_exit()
{
    // (A Safari Margin started, several of its windows hosted (shared): Margin's quit asks it to quit after.)
    let copy = Facts {
        copy_window: true,
        private_space: true,
        launched_by_margin: true,
        shares_app: true,
        ..Facts::default()
    };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    let s = drive(&mut r, 0.0, copy, &[None, None, None, None, Some(false)]);
    assert_eq!(
        s,
        [
            CloseStep::Freeze,
            CloseStep::GiveBack(GiveBack::Nothing),
            CloseStep::ToNormal { in_place: true },
            CloseStep::CloseByCopy,
            CloseStep::LeftParked,
        ],
        "under the freeze (its exit is drawn over the Desktop), made normal and closed where it's parked; not closed: \
         never onto the Desktop, left for its Safari's exit"
    );
    // (Released: nothing of its app's is, it's shared; then what's unfinished read.)
    assert_eq!(r.next(&at(0.0, Facts { private_space: false, ..copy }, None)), CloseStep::Read(CloseRead::Open));
    // Closed by its copy: nothing left.
    let mut r = CloseRun::new(Exit::AtQuit, W);
    drive(&mut r, 0.0, copy, &[None, None, None, None]);
    assert_eq!(r.next(&at(0.0, copy, Some(true))), CloseStep::Read(CloseRead::Open), "closed: on to the end");
    // Its Safari the person's (not started by Margin, not asked to quit): on the Desktop, theirs, as before.
    let persons = Facts { launched_by_margin: false, ..copy };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    drive(&mut r, 0.0, persons, &[None, None, None, None]);
    assert_eq!(r.next(&at(0.0, persons, Some(false))), CloseStep::ToDesktop(ToDesktop::CopyNotClosed));
    // Not parked (its own full-screen Space, or a Desktop already): nothing to keep out of sight; as before.
    let unparked = Facts { private_space: false, ..copy };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    drive(&mut r, 0.0, unparked, &[None, None, None, None]);
    assert_eq!(r.next(&at(0.0, unparked, Some(false))), CloseStep::Read(CloseRead::Open));
    // Covered (Margin's window over it): no freeze.
    let covered = Facts { covered: true, ..copy };
    let mut r = CloseRun::new(Exit::AtQuit, W);
    assert_eq!(r.next(&at(0.0, covered, None)), CloseStep::GiveBack(GiveBack::Nothing));
    // A row's close (Margin keeps running): onto the Desktop first, as before; not closed there, closed later.
    let mut r = CloseRun::new(Exit::Watched, W);
    let s = drive(&mut r, 0.0, copy, &[None, None, None, Some(false)]);
    assert_eq!(
        s,
        [
            CloseStep::GiveBack(GiveBack::Nothing),
            CloseStep::ToNormal { in_place: false },
            CloseStep::CloseByCopy,
            CloseStep::ToDesktop(ToDesktop::CopyNotClosed),
        ]
    );
}

#[test]
fn margins_quit_waits_for_an_app_with_a_window_left_out_of_sight_and_puts_those_still_running_on_the_desktop() {
    let parked = |now: f64, pids: Vec<i64>| QuitAllFacts { parked: pids, ..qa(now, true) };
    let to_ask = |r: &mut QuitAllRun| {
        r.next(&qa(0.0, true));
        r.next(&qa(0.0, true));
        r.next(&qa(0.0, true));
        r.next(&qa(0.0, true));
        assert_eq!(r.next(&qa(0.0, true)), QuitAllStep::AskQuit(vec![10, 30]));
    };
    // Gone in time: its windows with it, nothing on the Desktop.
    let mut r = QuitAllRun::new(8.0, 0.02).with_quit(6.0);
    to_ask(&mut r);
    assert_eq!(r.next(&parked(0.1, vec![30, 10, 30])), QuitAllStep::Wait { until: 6.1, every: 0.02 });
    assert_eq!(
        r.next(&parked(0.9, vec![30])),
        QuitAllStep::Wait { until: 6.1, every: 0.02 },
        "the cap kept from the first look"
    );
    assert_eq!(r.next(&parked(1.2, vec![])), QuitAllStep::Finish, "all gone: finished at once");
    assert!(r.is_done());
    // Still running at the cap (asking something): those windows onto the Desktop, in pid order, once.
    let mut r = QuitAllRun::new(8.0, 0.02).with_quit(6.0);
    to_ask(&mut r);
    r.next(&parked(0.1, vec![30, 10, 30]));
    assert_eq!(r.next(&parked(6.1, vec![30, 10, 30])), QuitAllStep::ParkedToDesktop(vec![10, 30]));
    assert_eq!(r.next(&parked(6.1, vec![30, 10])), QuitAllStep::Finish);
    // Nothing out of sight: no wait at all, as before.
    let mut r = QuitAllRun::new(8.0, 0.02).with_quit(6.0);
    to_ask(&mut r);
    assert_eq!(r.next(&qa(0.1, true)), QuitAllStep::Finish);
    // No wait set (0): onto the Desktop at once.
    let mut r = QuitAllRun::new(8.0, 0.02);
    to_ask(&mut r);
    assert_eq!(r.next(&parked(0.1, vec![30])), QuitAllStep::ParkedToDesktop(vec![30]));
    // Nothing to ask, a window still out of sight all the same (a woken one of an app asked by its close): waited for.
    let mut r = QuitAllRun::new(8.0, 0.02).with_quit(6.0);
    let asked_all = |now: f64, pids: Vec<i64>| QuitAllFacts { asked: vec![10, 20, 30], parked: pids, ..qa(now, true) };
    for _ in 0..4 {
        r.next(&asked_all(0.0, vec![]));
    }
    assert_eq!(r.next(&asked_all(0.0, vec![20])), QuitAllStep::Wait { until: 6.0, every: 0.02 });
}

#[test]
fn closes_run_interleaved_each_its_own_sequence() {
    // (Margin's quit: two hosts given back at once, their steps taken in turn.)
    let a = Facts { shown: true, window_mode: true, ..app() };
    let b = Facts { member: true, ..app() };
    let mut ra = CloseRun::new(Exit::AtQuit, W);
    let mut rb = CloseRun::new(Exit::AtQuit, W);
    assert_eq!(ra.next(&at(0.0, a, None)), CloseStep::Freeze);
    assert_eq!(rb.next(&at(0.0, b, None)), CloseStep::Freeze);
    assert_eq!(ra.next(&at(0.1, a, None)), CloseStep::GiveBack(GiveBack::Frame));
    assert_eq!(rb.next(&at(0.1, b, None)), CloseStep::GiveBack(GiveBack::OutOfFullScreen));
    assert_eq!(ra.next(&at(0.2, a, None)), CloseStep::Read(CloseRead::KeepsWindows));
    assert_eq!(rb.next(&at(0.2, b, None)), CloseStep::Read(CloseRead::KeepsWindows));
    assert_eq!(rb.next(&at(0.3, b, Some(false))), CloseStep::CloseFirst { freeze: true });
    assert_eq!(ra.next(&at(0.3, a, Some(true))), CloseStep::Home, "a keeps its windows: home");
    assert_eq!(rb.next(&at(0.4, b, None)), CloseStep::Read(CloseRead::Pressable));
    assert_eq!(rb.next(&at(0.4, b, Some(true))), CloseStep::Press);
    assert_eq!(ra.next(&at(0.4, a, None)), CloseStep::Read(CloseRead::InMargin));
    assert_eq!(
        rb.next(&at(0.5, b, Some(false))),
        CloseStep::ClosedFirst(CloseFirstEnd::NotPressed),
        "where it is: pressed once"
    );
    assert_eq!(ra.next(&at(0.5, a, Some(false))), CloseStep::ReleaseOthers);
    assert_eq!(rb.next(&at(0.5, b, None)), CloseStep::Read(CloseRead::InMargin));
}

#[test]
fn a_shell_reading_only_at_its_events_is_woken_at_each_due_moment() {
    // (No event at all: each Wait names the next cap, so the press retry, the window's close and the app's exit are
    // each looked at when they're due.)
    let f = Facts { window_mode: true, private_space: true, ..app() };
    let mut r = CloseRun::new(Exit::Waited, W);
    let mut now = 0.0;
    let mut answer = None;
    let mut seen = Vec::new();
    let mut steps = Vec::new();
    for _ in 0..40 {
        let s = r.next(&at(now, f, answer.take()));
        steps.push(s);
        match s {
            CloseStep::Wait { until, .. } => {
                seen.push(until);
                now = until;
            }
            CloseStep::Read(CloseRead::KeepsWindows) | CloseStep::Read(CloseRead::Pressable) => answer = Some(false),
            CloseStep::Read(_) => answer = Some(true),
            CloseStep::Bring | CloseStep::Terminate => answer = Some(true),
            CloseStep::Press => answer = Some(false),
            CloseStep::Closed => break,
            _ => {}
        }
    }
    assert_eq!(seen, [0.3, 6.3], "the press's cap, then the quit's: {steps:?}");
    assert!(steps.contains(&CloseStep::QuitEnd(QuitEnd::NotQuit { to_desktop: true })), "{steps:?}");
    assert!(r.is_done());
}

#[test]
fn a_waited_quit_on_its_own() {
    let mut q = QuitRun::new(6.0, 0.02);
    let f = |now: f64, answer: Option<bool>| QuitFacts { now, answer, private_space: false };
    assert_eq!(q.next(&f(0.0, None)), QuitStep::Terminate);
    assert_eq!(q.next(&f(0.0, Some(true))), QuitStep::ReadRuns, "read at once after its ask");
    assert_eq!(q.next(&f(0.0, Some(true))), QuitStep::Wait { until: 6.0, every: 0.02 });
    assert_eq!(q.next(&f(5.99, None)), QuitStep::ReadRuns);
    assert_eq!(q.next(&f(5.99, Some(true))), QuitStep::Wait { until: 6.0, every: 0.02 });
    assert_eq!(q.next(&f(6.0, None)), QuitStep::ReadRuns);
    assert_eq!(q.next(&f(6.0, Some(true))), QuitStep::End(QuitEnd::NotQuit { to_desktop: false }));
    assert!(q.is_done());
    let mut q = QuitRun::new(6.0, 0.02);
    q.next(&f(0.0, None));
    assert_eq!(q.next(&f(0.0, Some(false))), QuitStep::End(QuitEnd::NotListed));
    let mut q = QuitRun::new(6.0, 0.02);
    q.next(&f(0.0, None));
    q.next(&f(0.0, Some(true)));
    assert_eq!(q.next(&f(0.1, Some(false))), QuitStep::End(QuitEnd::Gone));
}

fn qa(now: f64, ahead_over: bool) -> QuitAllFacts {
    QuitAllFacts {
        now,
        ahead_over,
        shown: Some("app:b".into()),
        hosts: vec!["app:c".into(), "app:b".into(), "app:a".into()],
        launched: vec![30, 10, 20],
        asked: vec![20],
        closing: false,
        parked: vec![],
    }
}

#[test]
fn margins_quit_held_at_most_quit_held_then_every_host_at_once_shown_first_then_the_rest_asked() {
    let mut r = QuitAllRun::new(8.0, 0.02);
    assert_eq!(r.next(&qa(1.0, false)), QuitAllStep::Wait { until: 9.0, every: 0.02 });
    assert_eq!(r.next(&qa(5.0, false)), QuitAllStep::Wait { until: 9.0, every: 0.02 });
    assert_eq!(r.next(&qa(9.0, false)), QuitAllStep::Held { over: false, after: 8.0 }, "gone on without it");
    assert_eq!(
        r.next(&qa(9.0, true)),
        QuitAllStep::Close(vec!["app:b".into(), "app:a".into(), "app:c".into()]),
        "the one shown first, then by id"
    );
    assert_eq!(r.next(&qa(9.5, true)), QuitAllStep::Tidy);
    assert_eq!(r.next(&qa(9.5, true)), QuitAllStep::TakeBackOverdue);
    assert_eq!(r.next(&qa(9.5, true)), QuitAllStep::AskQuit(vec![10, 30]), "pid order, the one asked by its close not");
    assert_eq!(r.next(&qa(9.5, true)), QuitAllStep::Finish);
    assert!(r.is_done());
    // (Over in time; nothing under way at all; nothing left to ask.)
    let mut r = QuitAllRun::new(8.0, 0.02);
    r.next(&qa(0.0, false));
    assert_eq!(r.next(&qa(0.5, true)), QuitAllStep::Held { over: true, after: 8.0 });
    let mut r = QuitAllRun::new(8.0, 0.02);
    let none = QuitAllFacts { ahead_over: true, ..QuitAllFacts::default() };
    assert_eq!(r.next(&none), QuitAllStep::Held { over: true, after: 8.0 });
    assert_eq!(r.next(&none), QuitAllStep::Close(vec![]));
    assert_eq!(r.next(&none), QuitAllStep::Tidy);
    assert_eq!(r.next(&none), QuitAllStep::TakeBackOverdue);
    assert_eq!(r.next(&none), QuitAllStep::Finish, "nothing to ask: no ask step");
}

#[test]
fn the_quit_order() {
    let ids = vec!["app:z".to_string(), "safari:1".into(), "app:m".into()];
    assert_eq!(quit_order(Some("app:m"), &ids), ["app:m", "app:z", "safari:1"]);
    assert_eq!(quit_order(None, &ids), ["app:m", "app:z", "safari:1"]);
}

// ---- a row's close: out of sight at once, the slow part in the background (fix/instant-close) ----

#[test]
fn a_rows_close_of_an_app_hides_it_and_lets_the_queue_go_before_anything_slow() {
    // (Music shown, a full-screen member Margin started: out of sight and the queue let go first; then, Margin's window
    // over it, given back with no freeze, its close button pressed with none, its app asked and watched.)
    let f = Facts { shown: true, member: true, ..app() };
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Hide { finishing: true }, "hidden before anything else");
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Detach, "then the queue let go");
    let hidden = Facts { covered: true, shown: false, ..f };
    let steps =
        drive(&mut r, 0.1, hidden, &[None, None, Some(false), None, Some(true), Some(true), Some(false), None, None]);
    assert_eq!(
        steps,
        [
            CloseStep::GiveBack(GiveBack::OutOfFullScreen),
            CloseStep::Read(CloseRead::KeepsWindows),
            CloseStep::CloseFirst { freeze: false },
            CloseStep::Read(CloseRead::Pressable),
            CloseStep::Press,
            CloseStep::Read(CloseRead::Open),
            CloseStep::ClosedFirst(CloseFirstEnd::Closed),
            CloseStep::ReleaseOthers,
            CloseStep::AskQuitWatched,
        ],
        "covered by Margin's window: nothing of it seen, no freeze over the next item's show"
    );
    assert_eq!(r.next(&at(0.1, hidden, None)), CloseStep::Closed);
    // (Margin's place not where the OS acts by then, a Space swiped to: given back under the freeze as before.)
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, f, &[None, None]);
    let seen = Facts { shown: false, ..f };
    assert_eq!(r.next(&at(0.1, seen, None)), CloseStep::Freeze);
    assert_eq!(r.next(&at(0.1, seen, None)), CloseStep::GiveBack(GiveBack::OutOfFullScreen));
    assert_eq!(r.next(&at(0.1, seen, None)), CloseStep::Read(CloseRead::KeepsWindows));
    assert_eq!(r.next(&at(0.1, seen, Some(false))), CloseStep::CloseFirst { freeze: true });
}

#[test]
fn nothing_slow_or_seen_before_the_queue_goes_whatever_the_app() {
    // (Every combination of an app's facts a row's close can meet, its app Margin's or the person's: only the hide
    // before the queue is let go, or the reveal of an app asking something, then the queue let go all the same.)
    let bits = [0u32, 2, 3, 5, 6, 7, 8, 10, 11, 12, 15, 16];
    for mask in 0..(1u32 << bits.len()) {
        let raw =
            bits.iter().enumerate().fold(1 << 4, |acc, (i, b)| if mask & (1 << i) != 0 { acc | 1 << b } else { acc });
        let f = Facts::from_bits(raw);
        let mut r = CloseRun::new(Exit::Watched, W);
        let first = r.next(&at(0.0, f, None));
        if f.asking {
            assert_eq!(first, CloseStep::Reveal, "{f:?}");
            assert_eq!(r.next(&at(0.0, f, Some(true))), CloseStep::Detach, "{f:?}");
            continue;
        }
        assert_eq!(first, CloseStep::Hide { finishing: close::quits(&f) }, "{f:?}");
        assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Detach, "{f:?}");
    }
    // (A Safari window's host, a copy's window, Margin's quit and a failed open: as before, nothing hidden first.)
    let copy = Facts { copy_window: true, shown: true, member: true, via_copy: true, ..Facts::default() };
    assert!(!matches!(CloseRun::new(Exit::Watched, W).next(&at(0.0, copy, None)), CloseStep::Hide { .. }));
    let safari = Facts { safari: true, shown: true, member: true, ..Facts::default() };
    assert!(!matches!(CloseRun::new(Exit::Watched, W).next(&at(0.0, safari, None)), CloseStep::Hide { .. }));
    let shown = Facts { shown: true, member: true, ..app() };
    assert_eq!(CloseRun::new(Exit::AtQuit, W).next(&at(0.0, shown, None)), CloseStep::Freeze);
    assert_eq!(CloseRun::new(Exit::Waited, W).next(&at(0.0, shown, None)), CloseStep::Freeze);
}

#[test]
fn its_quit_decided_as_it_hides_holds_to_the_end() {
    // (Finishing from the hide: asked at the end, though another host of its app came meanwhile.)
    let f = Facts { member: true, ..app() };
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Hide { finishing: true });
    r.next(&at(0.0, f, None));
    let later = Facts { shares_app: true, covered: true, ..f };
    let steps = drive(&mut r, 0.1, later, &[None, None, Some(true), None, Some(true), None, None]);
    assert!(steps.contains(&CloseStep::AskQuitWatched), "{steps:?}");
    // (Not finishing from the hide: never asked, though nothing shares its app any more by the end.)
    let shared = Facts { shares_app: true, window_mode: true, ..app() };
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, shared, None)), CloseStep::Hide { finishing: false });
    assert_eq!(r.next(&at(0.0, shared, None)), CloseStep::Detach);
    let alone = Facts { shares_app: false, covered: true, ..shared };
    let steps = drive(&mut r, 0.1, alone, &[None, None, None]);
    assert_eq!(steps, [CloseStep::GiveBack(GiveBack::Frame), CloseStep::Home, CloseStep::Closed]);
    // (The person's app: hidden, never finishing, its window home.)
    let person = Facts { person: true, an_app: true, shown: true, member: true, ..Facts::default() };
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, person, None)), CloseStep::Hide { finishing: false });
}

#[test]
fn margins_quit_waits_for_a_close_still_finishing_in_the_background() {
    let closing = |now: f64, closing: bool| QuitAllFacts { closing, ..qa(now, true) };
    let mut r = QuitAllRun::new(8.0, 0.02);
    assert_eq!(r.next(&closing(1.0, true)), QuitAllStep::Wait { until: 9.0, every: 0.02 }, "its close not over");
    assert_eq!(r.next(&closing(1.4, false)), QuitAllStep::Held { over: true, after: 8.0 }, "over: then the quit");
    assert!(matches!(r.next(&closing(1.4, false)), QuitAllStep::Close(_)));
    // (One never over: gone on without it at the cap, as with an operation under way.)
    let mut r = QuitAllRun::new(8.0, 0.02);
    r.next(&closing(1.0, true));
    assert_eq!(r.next(&closing(9.0, true)), QuitAllStep::Held { over: false, after: 8.0 });
}

// ---- after its press, its app asking (a question up): revealed, whatever the press said (the real screen, 2026-12-01:
// an app-modal alert run just after its press returned, the press read as not taken, the window taken home and its
// app asked to quit with the alert unseen on the Desktop; a sheet up after its press revealed only at `close`) ----

#[test]
fn after_its_press_not_taken_its_app_asking_is_revealed_never_taken_home() {
    // (Out of full screen first, then brought where its button is pressed, as on the Mac.)
    let f = Facts { window_mode: true, ..app() };
    let asking = Facts { asking: true, ..f };
    let answered = Facts { asking: false, ..f };
    let start = |r: &mut CloseRun| {
        drive(r, 0.0, f, &[None, None, None, None, Some(false), None]);
        assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::Bring);
        assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Press);
        // (Not taken by Accessibility's word; its alert comes a moment after.)
        assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::Wait { until: 1.3, every: 0.05 });
    };
    let mut r = CloseRun::new(Exit::Watched, W);
    start(&mut r);
    assert_eq!(
        r.next(&at(1.05, asking, None)),
        CloseStep::ClosedFirst(CloseFirstEnd::NotPressed),
        "never pressed again"
    );
    assert_eq!(r.next(&at(1.05, asking, None)), CloseStep::Reveal, "its question seen: never home, never quit");
    // (Revealed with that press's question up: the person answers it, as long as `quit`, never pressed again.)
    assert_eq!(r.next(&at(1.05, asking, Some(true))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.05, asking, Some(true))), CloseStep::Wait { until: 7.05, every: 0.05 });
    // Don't Save: the question gone, then its window: the close goes on, its app asked to quit.
    assert_eq!(r.next(&at(2.0, answered, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(2.0, answered, Some(true))), CloseStep::Read(CloseRead::Open), "its window waited for");
    assert_eq!(r.next(&at(2.1, answered, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::Closed));
    assert_eq!(r.next(&at(2.1, answered, None)), CloseStep::ReleaseOthers);
    assert_eq!(r.next(&at(2.1, answered, None)), CloseStep::AskQuitWatched);
    assert_eq!(r.next(&at(2.1, answered, None)), CloseStep::Closed);
    // Its question there already as the press answers: revealed at once.
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, f, &[None, None, None, None, Some(false), None, Some(false), Some(true)]);
    assert_eq!(r.next(&at(1.0, asking, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::NotPressed));
    assert_eq!(r.next(&at(1.0, asking, None)), CloseStep::Reveal);
    // Where it is (pressed once, no retry): its app's answer to that press looked for `close` before it goes home.
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, f, &[None, None, None, None, Some(false), None]);
    assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Press);
    assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Wait { until: 1.6, every: 0.05 });
    assert_eq!(r.next(&at(1.05, asking, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.05, asking, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::NotPressed));
    assert_eq!(r.next(&at(1.05, asking, None)), CloseStep::Reveal);
    // ...gone within it (the press took after all): closed first, the close goes on.
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, f, &[None, None, None, None, Some(false), None, Some(true)]);
    assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.2, f, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::Closed));
    // ...neither: not pressed, home as before.
    let mut r = CloseRun::new(Exit::Watched, W);
    drive(&mut r, 0.0, f, &[None, None, None, None, Some(false), None, Some(true)]);
    assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(1.6, f, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::NotPressed));
    assert_eq!(r.next(&at(1.6, f, None)), CloseStep::Home);
    // (Margin's quit: never revealed, as before.)
    let mut r = CloseRun::new(Exit::AtQuit, W);
    drive(&mut r, 0.0, f, &[None, None, None, Some(false), None]);
    assert_eq!(r.next(&at(0.0, asking, Some(true))), CloseStep::Press);
    assert_eq!(r.next(&at(0.0, asking, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::NotPressed));
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::Home);
}

#[test]
fn after_its_press_taken_its_app_asking_is_revealed_at_once_then_left_only_once_answered() {
    let f = Facts { window_mode: true, ..app() };
    let asking = Facts { asking: true, ..f };
    let answered = Facts { asking: false, ..f };
    let pressed = |r: &mut CloseRun| {
        drive(r, 0.0, f, &[None, None, None, None, Some(false), None]);
        assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Press);
        assert_eq!(r.next(&at(1.0, f, Some(true))), CloseStep::Read(CloseRead::Open));
    };
    let mut r = CloseRun::new(Exit::Watched, W);
    pressed(&mut r);
    // (Its sheet up 0.1 s after the press: revealed then, never at `close`.)
    assert_eq!(r.next(&at(1.1, asking, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::StillOpen));
    assert_eq!(r.next(&at(1.1, asking, None)), CloseStep::Reveal);
    assert_eq!(r.next(&at(1.1, asking, Some(true))), CloseStep::Read(CloseRead::Open));
    // Still asking past `close`: never left before the person answers.
    assert_eq!(r.next(&at(1.8, asking, Some(true))), CloseStep::Wait { until: 7.1, every: 0.05 });
    // Cancel: its question gone, its window kept `close` later: left, never pressed again, its app never asked.
    assert_eq!(r.next(&at(3.0, answered, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(3.0, answered, Some(true))), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(3.0, answered, Some(true))), CloseStep::Wait { until: 3.6, every: 0.05 });
    assert_eq!(r.next(&at(3.6, answered, None)), CloseStep::Read(CloseRead::Open));
    assert_eq!(r.next(&at(3.6, answered, Some(true))), CloseStep::Left);
    assert_eq!(r.next(&at(3.6, answered, None)), CloseStep::Closed);
    // Never answered: left at `quit`.
    let mut r = CloseRun::new(Exit::Watched, W);
    pressed(&mut r);
    drive(&mut r, 1.1, asking, &[Some(true), None, Some(true)]);
    assert_eq!(r.next(&at(7.1, asking, Some(true))), CloseStep::Left);
    // (Not asking, still open at `close`: revealed and pressed once more, as before.)
    let mut r = CloseRun::new(Exit::Watched, W);
    pressed(&mut r);
    assert_eq!(r.next(&at(1.6, f, Some(true))), CloseStep::ClosedFirst(CloseFirstEnd::StillOpen));
    assert_eq!(r.next(&at(1.6, f, None)), CloseStep::Reveal);
    assert_eq!(r.next(&at(1.6, f, Some(true))), CloseStep::Press);
}

/// Drives a run to `until` (included), answering each read as `read` says, a press or a bring as taken, and every other
/// step with none; the steps.
fn drive_to(r: &mut CloseRun, f: Facts, read: impl Fn(CloseRead) -> bool, until: CloseStep) -> Vec<CloseStep> {
    let mut steps = vec![];
    let mut answer = None;
    while steps.last() != Some(&until) {
        assert!(steps.len() < 40, "never came to {until:?}: {steps:?}");
        let step = r.next(&at(0.0, f, answer));
        answer = match step {
            CloseStep::Read(what) => Some(read(what)),
            CloseStep::Press | CloseStep::Bring => Some(true),
            _ => None,
        };
        steps.push(step);
    }
    steps
}

/// A row's close of a window-mode app keeping its windows across a quit (TextEdit): out of sight, its frame back, home,
/// its app asked, then its answer watched (its process read).
fn kept_asked(r: &mut CloseRun, f: Facts) {
    let steps = drive_to(r, f, |what| what == CloseRead::KeepsWindows, CloseStep::AskQuitWatched);
    assert_eq!(
        steps,
        [
            CloseStep::Hide { finishing: true },
            CloseStep::Detach,
            CloseStep::GiveBack(GiveBack::Frame),
            CloseStep::Read(CloseRead::KeepsWindows),
            CloseStep::Home,
            CloseStep::Read(CloseRead::InMargin),
            CloseStep::ReleaseOthers,
            CloseStep::AskQuitWatched,
        ]
    );
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Read(CloseRead::Runs));
}

#[test]
fn a_kept_app_answering_its_quit_with_a_question_is_brought_back_and_revealed_its_quit_standing() {
    // (TextEdit, an edited untitled document, the real Mac 2026-12-18 06:04:58: its "keep this new document?" sheet up
    // on its Desktop 0.3 s after its quit was asked, out of sight; it never quit.)
    let f = Facts { window_mode: true, frame_changed: true, covered: true, ..app() };
    let asking = Facts { asking: true, ..f };
    let mut r = CloseRun::new(Exit::Watched, W);
    kept_asked(&mut r, f);
    // Still running, nothing asked yet: watched until `quit` after its ask (at 0).
    assert_eq!(r.next(&at(0.1, f, Some(true))), CloseStep::Wait { until: 6.0, every: 0.02 });
    assert_eq!(r.next(&at(0.12, f, None)), CloseStep::Read(CloseRead::Runs));
    // Its question up: brought back into Margin's place and revealed there, the person's to answer.
    assert_eq!(r.next(&at(0.3, asking, Some(true))), CloseStep::BringToReveal, "never left out of sight");
    assert_eq!(r.next(&at(0.4, asking, Some(true))), CloseStep::Reveal);
    // Revealed: its quit stands (never asked again, never pressed); the shell follows the revealed window.
    assert_eq!(r.next(&at(0.4, asking, Some(true))), CloseStep::Closed);
    assert!(r.is_done());
}

#[test]
fn a_kept_apps_question_not_brought_or_not_revealed_is_left_where_it_is_or_taken_home_again() {
    let f = Facts { window_mode: true, frame_changed: true, covered: true, ..app() };
    let asking = Facts { asking: true, ..f };
    // Not brought (Margin's Space not the current one): left where it is, its exit watched by the shell as before.
    let mut r = CloseRun::new(Exit::Watched, W);
    kept_asked(&mut r, f);
    assert_eq!(r.next(&at(0.3, asking, Some(true))), CloseStep::BringToReveal);
    assert_eq!(r.next(&at(0.3, asking, Some(false))), CloseStep::Closed);
    // Brought but not revealed: taken home again, never left in Margin's place unseen.
    let mut r = CloseRun::new(Exit::Watched, W);
    kept_asked(&mut r, f);
    assert_eq!(r.next(&at(0.3, asking, Some(true))), CloseStep::BringToReveal);
    assert_eq!(r.next(&at(0.4, asking, Some(true))), CloseStep::Reveal);
    assert_eq!(r.next(&at(0.4, asking, Some(false))), CloseStep::Home);
    assert_eq!(r.next(&at(0.4, f, None)), CloseStep::Closed);
}

#[test]
fn a_kept_app_that_quits_or_runs_on_without_asking_ends_its_watch_at_its_exit_or_quit() {
    let f = Facts { window_mode: true, covered: true, ..app() };
    // Gone: over at once.
    let mut r = CloseRun::new(Exit::Watched, W);
    kept_asked(&mut r, f);
    assert_eq!(r.next(&at(0.5, f, Some(false))), CloseStep::Closed);
    // Still running at `quit` after its ask, nothing asked (an iPad app's own 5 s watchdog, Maps): over, its exit the
    // shell's to watch as before (taken back, said not quit).
    let mut r = CloseRun::new(Exit::Watched, W);
    kept_asked(&mut r, f);
    assert_eq!(r.next(&at(5.9, f, Some(true))), CloseStep::Wait { until: 6.0, every: 0.02 });
    assert_eq!(r.next(&at(6.0, f, None)), CloseStep::Read(CloseRead::Runs));
    assert_eq!(r.next(&at(6.0, f, Some(true))), CloseStep::Closed);
}

#[test]
fn only_a_rows_close_with_its_window_still_open_watches_its_apps_answer() {
    assert!(close::watches_answer(Exit::Watched, false, &app()));
    assert!(!close::watches_answer(Exit::Watched, true, &app()), "closed by its close button: nothing to show");
    assert!(!close::watches_answer(Exit::AtQuit, false, &app()), "Margin's quit: the person lands on its Desktop");
    assert!(!close::watches_answer(Exit::Waited, false, &app()), "a failed open's: waited for");
    assert!(!close::watches_answer(Exit::Watched, false, &Facts { copy_window: true, ..app() }));
    assert!(!close::watches_answer(Exit::Watched, false, &Facts { an_app: false, ..app() }));
    // Closed first (pressable, then gone): asked, over at once (as before).
    let f = Facts { window_mode: true, covered: true, ..app() };
    let mut r = CloseRun::new(Exit::Watched, W);
    let steps = drive_to(&mut r, f, |what| what == CloseRead::Pressable, CloseStep::AskQuitWatched);
    assert!(steps.contains(&CloseStep::ClosedFirst(CloseFirstEnd::Closed)), "{steps:?}");
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Closed);
    // Margin's quit, kept, home: asked, never watched.
    let mut r = CloseRun::new(Exit::AtQuit, W);
    drive_to(&mut r, f, |what| what == CloseRead::KeepsWindows || what == CloseRead::InMargin, CloseStep::AskQuit);
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Read(CloseRead::Open));
}
