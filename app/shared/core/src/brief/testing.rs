//! The tests' events: a draft with sensible values, changed by the test.

use super::event::{Draft, Event, Kind, PersonRef};

/// 2025-12-01 12:00 UTC (ms).
pub(crate) const NOW: f64 = 1_764_590_400_000.0;
pub(crate) const HOUR: f64 = 3_600_000.0;
pub(crate) const DAY: f64 = 24.0 * HOUR;

/// An event of `kind` with this id and text, an hour before NOW.
pub(crate) fn ev(id: &str, kind: Kind, text: &str) -> Event {
    Event::new(draft(id, kind, text)).expect("a test's event")
}

pub(crate) fn draft(id: &str, kind: Kind, text: &str) -> Draft {
    Draft {
        id: id.into(),
        kind: Some(kind),
        at: NOW - HOUR,
        title: format!("about {id}"),
        text: text.into(),
        salience: 0.5,
        ..Draft::default()
    }
}

pub(crate) fn person(name: &str, email: Option<&str>, handle: Option<&str>) -> PersonRef {
    PersonRef::checked(name, email, handle).expect("a test's person")
}
