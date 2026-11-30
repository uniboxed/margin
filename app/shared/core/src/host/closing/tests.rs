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
fn a_row_closed_window_mode_its_frame_back_its_close_button_then_asked_to_quit_and_watched() {
    let f = Facts { shown: true, window_mode: true, frame_changed: true, ..app() };
    let mut r = CloseRun::new(Exit::Watched, W);
    let steps =
        drive(&mut r, 0.0, f, &[None, None, None, Some(false), None, Some(true), Some(true), Some(false), None, None]);
    assert_eq!(
        steps,
        [
            CloseStep::Freeze,
            CloseStep::GiveBack(GiveBack::Frame),
            CloseStep::Read(CloseRead::KeepsWindows),
            CloseStep::CloseFirst,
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
fn a_row_closed_while_its_app_asks_something_is_asked_to_quit_at_once_and_nothing_else() {
    let asking = Facts { asking: true, shown: true, member: true, ..app() };
    let mut r = CloseRun::new(Exit::Watched, W);
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::QuitAtOnce);
    assert!(r.is_done() && CloseStep::QuitAtOnce.is_last());
    // (At Margin's quit, or a failed open: given back as any.)
    let mut r = CloseRun::new(Exit::AtQuit, W);
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::Freeze);
    assert_eq!(r.next(&at(0.0, asking, None)), CloseStep::GiveBack(GiveBack::OutOfFullScreen));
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
    drive(&mut r, 0.0, f, &[None, None, None, Some(true), Some(true), None]);
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::AskQuitWatched);
    assert_eq!(r.next(&at(0.0, f, None)), CloseStep::Closed);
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
    let start = |r: &mut CloseRun| drive(r, 0.0, f, &[None, None, Some(false), None]);
    // Brought: its press retried until `close_press` after the first.
    let mut r = CloseRun::new(Exit::Watched, W);
    start(&mut r);
    assert_eq!(r.next(&at(1.0, f, Some(false))), CloseStep::Bring);
    assert_eq!(r.next(&at(1.1, f, Some(true))), CloseStep::Press);
    assert_eq!(r.next(&at(1.2, f, Some(false))), CloseStep::Wait { until: 1.1 + 0.3, every: 0.05 });
    assert_eq!(r.next(&at(1.25, f, None)), CloseStep::Press);
    assert_eq!(r.next(&at(1.1 + 0.3, f, Some(false))), CloseStep::ClosedFirst(CloseFirstEnd::NotPressed));
    assert_eq!(r.next(&at(1.4, f, None)), CloseStep::Home, "not closed: a window-mode one goes home");
    assert_eq!(r.next(&at(1.4, f, None)), CloseStep::Read(CloseRead::InMargin));
    // Where it is: pressed once, no retry.
    let mut r = CloseRun::new(Exit::Watched, W);
    start(&mut r);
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
            CloseStep::ToNormal,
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
    assert_eq!(rb.next(&at(0.3, b, Some(false))), CloseStep::CloseFirst);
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
fn the_quit_order_and_a_prompt_that_holds_its_app() {
    let ids = vec!["app:z".to_string(), "safari:1".into(), "app:m".into()];
    assert_eq!(quit_order(Some("app:m"), &ids), ["app:m", "app:z", "safari:1"]);
    assert_eq!(quit_order(None, &ids), ["app:m", "app:z", "safari:1"]);
    // (Asked at 10, quit = 6.)
    assert_eq!(prompt_holds(None, false, 100.0, 6.0, None), PromptHold::Nothing, "nothing asked");
    assert_eq!(prompt_holds(Some(10.0), false, 15.9, 6.0, None), PromptHold::Nothing, "not due yet");
    assert_eq!(prompt_holds(Some(10.0), false, 16.0, 6.0, None), PromptHold::AskRuns);
    assert_eq!(prompt_holds(Some(10.0), false, 16.0, 6.0, Some(true)), PromptHold::Say);
    assert_eq!(prompt_holds(Some(10.0), false, 16.0, 6.0, Some(false)), PromptHold::Nothing, "quit: the poll hears it");
    assert_eq!(prompt_holds(Some(10.0), true, 20.0, 6.0, Some(true)), PromptHold::Nothing, "said once");
}
