// schedule.rs: the morning's run after 05:00 local (once a day, any good run after 05:00 counting), refreshes every
// three hours after it, Refresh at once, never two at once (a stale one gone), a low battery waiting, a failed run tried
// again after ten minutes; the window since the last good run, at most 72 hours; local days and weekdays; the file.

use super::*;
use crate::brief::testing::{DAY, HOUR, NOW};

// NOW is 2025-12-01 12:00 UTC, a Monday. Offsets in minutes east of UTC.
const UTC: i32 = 0;
const NEW_YORK: i32 = -5 * 60;
const TOKYO: i32 = 9 * 60;

fn run(why: Why, since: f64) -> Due {
    Due::Run { why, since }
}

#[test]
fn local_days_hours_and_weekdays() {
    assert_eq!(weekday(local_day(NOW, UTC)), 0, "a Monday");
    assert_eq!(local_hour(NOW, UTC), 12.0);
    assert_eq!(local_hour(NOW, NEW_YORK), 7.0);
    assert_eq!(local_hour(NOW, TOKYO), 21.0);
    // 02:00 UTC Monday is still Sunday in New York.
    let early = NOW - 10.0 * HOUR;
    assert_eq!(weekday(local_day(early, NEW_YORK)), 6);
    assert_eq!(local_day(NOW, 99_999), local_day(NOW, UTC), "a bad offset is taken as none");
}

#[test]
fn the_mornings_run_then_refreshes() {
    let fresh = Runs::default();
    // Before 05:00 local: not yet. 04:00 in New York is 09:00 UTC.
    assert_eq!(due(&fresh, NOW - 3.0 * HOUR, NEW_YORK, Power::Plugged, false), Due::Wait(Wait::NotYet));
    // After: the morning's, covering 72 hours (never run before).
    assert_eq!(due(&fresh, NOW, NEW_YORK, Power::Plugged, false), run(Why::Morning, NOW - WINDOW_MAX));

    let mut store = RunsStore::in_memory();
    store.start(NOW);
    assert_eq!(store.due(NOW + 60_000.0, NEW_YORK, Power::Plugged, false), Due::Wait(Wait::Running));
    store.finish(true, NEW_YORK);
    let r = store.runs();
    assert_eq!((r.done, r.morning_day, r.running), (Some(NOW), Some(local_day(NOW, NEW_YORK)), false));
    // Done for the morning; a refresh three hours after the last start, covering since it.
    assert_eq!(store.due(NOW + HOUR, NEW_YORK, Power::Plugged, false), Due::Wait(Wait::NotYet));
    assert_eq!(store.due(NOW + 3.0 * HOUR, NEW_YORK, Power::Plugged, false), run(Why::Refresh, NOW));
    // The next day, after 05:00 local: the morning's again; before it, nothing (no refresh overnight).
    let next_early = NOW + DAY - 3.0 * HOUR;
    assert_eq!(store.due(next_early, NEW_YORK, Power::Plugged, false), Due::Wait(Wait::NotYet));
    assert_eq!(store.due(NOW + DAY, NEW_YORK, Power::Plugged, false), run(Why::Morning, NOW));
}

#[test]
fn a_run_before_the_morning_hour_doesnt_count_as_the_mornings() {
    let mut store = RunsStore::in_memory();
    let three_am = NOW - 4.0 * HOUR; // 03:00 in New York
    store.start(three_am);
    store.finish(true, NEW_YORK);
    assert_eq!(store.runs().morning_day, None);
    assert_eq!(store.due(NOW, NEW_YORK, Power::Plugged, false), run(Why::Morning, three_am));
}

#[test]
fn asked_battery_retry_and_a_stale_run() {
    let mut store = RunsStore::in_memory();
    store.start(NOW);
    store.finish(false, UTC);
    let r = store.runs();
    assert_eq!((r.done, r.morning_day), (None, None), "a failed run made nothing");
    assert_eq!(store.due(NOW + 60_000.0, UTC, Power::Plugged, false), Due::Wait(Wait::TriedJustNow));
    assert_eq!(
        store.due(NOW + RETRY_AFTER, UTC, Power::Plugged, false),
        run(Why::Morning, NOW + RETRY_AFTER - WINDOW_MAX)
    );
    assert_eq!(store.due(NOW + RETRY_AFTER, UTC, Power::Battery(0.2), false), Due::Wait(Wait::LowBattery));
    assert_eq!(
        store.due(NOW + RETRY_AFTER, UTC, Power::Battery(0.5), false),
        run(Why::Morning, NOW + RETRY_AFTER - WINDOW_MAX)
    );
    assert_eq!(
        store.due(NOW + 1.0, UTC, Power::Battery(0.1), true),
        run(Why::Asked, NOW + 1.0 - WINDOW_MAX),
        "asked: at once"
    );

    store.start(NOW + 2.0 * HOUR);
    assert_eq!(
        store.due(NOW + 2.0 * HOUR + 1.0, UTC, Power::Plugged, true),
        Due::Wait(Wait::Running),
        "never two at once"
    );
    let later = NOW + 2.0 * HOUR + RUN_STALE;
    assert_eq!(store.due(later, UTC, Power::Plugged, true), run(Why::Asked, later - WINDOW_MAX), "a stale run is gone");
}

#[test]
fn the_window_is_since_the_last_good_run_at_most_72_hours() {
    let r = Runs { done: Some(NOW - 5.0 * DAY), started: Some(NOW - 5.0 * DAY), ..Runs::default() };
    assert_eq!(due(&r, NOW, UTC, Power::Unknown, true), run(Why::Asked, NOW - WINDOW_MAX));
    let r = Runs { done: Some(NOW - 30.0 * HOUR), ..Runs::default() };
    assert_eq!(
        due(&r, NOW, UTC, Power::Unknown, true),
        run(Why::Asked, NOW - 30.0 * HOUR),
        "a weekend's Monday covers since Friday's"
    );
}

#[test]
fn written_read_back_and_cleared() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = RunsStore::beside(dir.path());
    store.start(NOW);
    store.finish(true, TOKYO);
    let mut back = RunsStore::beside(dir.path());
    assert_eq!(
        back.runs(),
        Runs { started: Some(NOW), running: false, done: Some(NOW), morning_day: Some(local_day(NOW, TOKYO)) }
    );
    back.clear();
    assert!(!dir.path().join(FILE).exists());
    assert_eq!(RunsStore::beside(dir.path()).runs(), Runs::default());
}
