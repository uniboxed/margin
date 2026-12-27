//! When a Brief is made, and what it covers (docs/BRIEF.md §5, "Schedule"). The platform asks [`due`] now and then
//! (and when the person presses Refresh); the rules are here so both OSes keep them:
//!
//! - **The morning's**: the first time it's asked on a day at or after [`MORNING_HOUR`] local time (Margin.app starts
//!   with the browser, so it's usually the first browser of the day), unless a Brief was already made since then.
//! - **A refresh**: once there's been a Brief, again at most every [`REFRESH_EVERY`], not before the morning hour.
//! - **Asked** (Refresh): at once, whatever the time or battery.
//! - **Never two at once**: while one runs, wait; one that started over [`RUN_STALE`] ago is taken as gone (a crash).
//! - **Not on a low battery** (below [`LOW_BATTERY`], on battery): wait, unless asked.
//! - **Not over and over**: a run that failed is tried again after [`RETRY_AFTER`].
//!
//! **What it covers**: since the start of the last good run (nothing falls between two runs), at most
//! [`WINDOW_MAX`] back: Dia's fixed 12 hours would leave the weekend out of Monday's.
//!
//! The local time comes from the platform as an offset from UTC in minutes (east positive), as macOS's
//! `secondsFromGMT` and Windows' bias give it; times are ms since 1970. **File**: `brief/runs.json`,
//! `{ version: 1, started, running, done, morningDay }`.

use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use crate::data::store::write_atomically;

/// The file, inside the library's folder.
pub const FILE: &str = "brief/runs.json";
const HOUR: f64 = 3_600_000.0;
const DAY: f64 = 24.0 * HOUR;
/// The morning's Brief is made from this hour, local time.
pub const MORNING_HOUR: f64 = 5.0;
/// A refresh at most this often (ms).
pub const REFRESH_EVERY: f64 = 3.0 * HOUR;
/// A Brief covers at most this far back (ms).
pub const WINDOW_MAX: f64 = 72.0 * HOUR;
/// A run that started this long ago is taken as gone (ms).
pub const RUN_STALE: f64 = 15.0 * 60_000.0;
/// A run that failed is tried again after this (ms).
pub const RETRY_AFTER: f64 = 10.0 * 60_000.0;
/// On battery below this share, wait.
pub const LOW_BATTERY: f64 = 0.30;
/// The largest offset from UTC a place has (minutes): UTC+14.
const OFFSET_MAX: i32 = 14 * 60;

/// The power the Mac or PC is on, as the platform reads it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Power {
    Plugged,
    /// On battery, its charge from 0 to 1.
    Battery(f64),
    Unknown,
}

/// Why a run is due.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Why {
    Morning,
    Refresh,
    Asked,
}

/// Why not now.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wait {
    Running,
    LowBattery,
    TriedJustNow,
    NotYet,
}

/// What [`due`] says.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Due {
    /// Make one now, covering what's new or changed since `since` (ms).
    Run {
        why: Why,
        since: f64,
    },
    Wait(Wait),
}

/// The runs so far.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Runs {
    /// When the last run started (ms).
    pub started: Option<f64>,
    /// Whether it's still running.
    pub running: bool,
    /// When the last good run started (ms): the next one covers from there.
    pub done: Option<f64>,
    /// The local day (days since 1970) whose morning's Brief is made.
    pub morning_day: Option<i64>,
}

/// Whether a run is due now (`now` ms, `offset` minutes east of UTC), and what it covers.
pub fn due(r: &Runs, now: f64, offset: i32, power: Power, asked: bool) -> Due {
    if r.running && r.started.is_some_and(|t| now - t < RUN_STALE) {
        return Due::Wait(Wait::Running);
    }
    let since = r.done.map_or(now - WINDOW_MAX, |d| d.max(now - WINDOW_MAX)).min(now);
    if asked {
        return Due::Run { why: Why::Asked, since };
    }
    if let Power::Battery(level) = power
        && level < LOW_BATTERY
    {
        return Due::Wait(Wait::LowBattery);
    }
    if r.started.is_some_and(|t| now - t < RETRY_AFTER) {
        return Due::Wait(Wait::TriedJustNow);
    }
    if local_hour(now, offset) < MORNING_HOUR {
        return Due::Wait(Wait::NotYet);
    }
    if r.morning_day != Some(local_day(now, offset)) {
        return Due::Run { why: Why::Morning, since };
    }
    if r.done.is_some() && r.started.is_none_or(|t| now - t >= REFRESH_EVERY) {
        return Due::Run { why: Why::Refresh, since };
    }
    Due::Wait(Wait::NotYet)
}

/// The local day of a time: days since 1970-01-01 in that place.
pub fn local_day(t: f64, offset: i32) -> i64 {
    ((t + f64::from(clamp_offset(offset)) * 60_000.0) / DAY).floor() as i64
}

/// The day of the week of a local day, Monday 0 … Sunday 6 (1970-01-01 was a Thursday).
pub fn weekday(day: i64) -> u8 {
    (day + 3).rem_euclid(7) as u8
}

/// The local hour of a time, 0 to 24 (fractional).
pub fn local_hour(t: f64, offset: i32) -> f64 {
    let local = t + f64::from(clamp_offset(offset)) * 60_000.0;
    local.rem_euclid(DAY) / HOUR
}

fn clamp_offset(offset: i32) -> i32 {
    if offset.abs() <= OFFSET_MAX { offset } else { 0 }
}

/// The runs, and their file (None: kept in memory only, a test's).
#[derive(Debug, Default)]
pub struct RunsStore {
    path: Option<PathBuf>,
    runs: Runs,
    read: bool,
}

impl RunsStore {
    /// The runs whose file is in `root` (the library's folder), read when first needed.
    pub fn beside(root: &Path) -> RunsStore {
        RunsStore { path: Some(root.join(FILE)), runs: Runs::default(), read: false }
    }

    pub fn in_memory() -> RunsStore {
        RunsStore { path: None, runs: Runs::default(), read: true }
    }

    pub fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    fn ensure_read(&mut self) {
        if self.read {
            return;
        }
        self.read = true;
        if let Some(path) = &self.path
            && let Ok(Some(v)) = super::read_json(path)
            && let Some(r) = runs_of(&v)
        {
            self.runs = r;
        }
    }

    pub fn runs(&mut self) -> Runs {
        self.ensure_read();
        self.runs
    }

    /// Whether a run is due now ([`due`] over what's kept).
    pub fn due(&mut self, now: f64, offset: i32, power: Power, asked: bool) -> Due {
        self.ensure_read();
        due(&self.runs, now, offset, power, asked)
    }

    /// A run started at `now`. Written.
    pub fn start(&mut self, now: f64) -> String {
        self.ensure_read();
        self.runs.started = Some(now);
        self.runs.running = true;
        self.written("brief: a run started")
    }

    /// The run ended (`ok`: it made a Brief), at local `offset`. A good run started at or after the morning hour makes
    /// that day's morning done. Written.
    pub fn finish(&mut self, ok: bool, offset: i32) -> String {
        self.ensure_read();
        let started = self.runs.started;
        self.runs.running = false;
        if ok && let Some(t) = started {
            self.runs.done = Some(t);
            if local_hour(t, offset) >= MORNING_HOUR {
                self.runs.morning_day = Some(local_day(t, offset));
            }
        }
        self.written(if ok { "brief: a run made a Brief" } else { "brief: a run ended without a Brief" })
    }

    /// Everything forgotten: the file and its backup removed.
    pub fn clear(&mut self) -> String {
        self.ensure_read();
        self.runs = Runs::default();
        match self.path.as_deref().map(super::remove_with_backup) {
            Some(Err(k)) => format!("brief: the runs cleared; their file not removed ({k})"),
            _ => "brief: the runs cleared".into(),
        }
    }

    fn written(&self, line: &str) -> String {
        let Some(path) = &self.path else { return line.to_string() };
        let mut o = Map::new();
        o.insert("version".into(), json!(1));
        o.insert("running".into(), json!(self.runs.running));
        if let Some(t) = self.runs.started {
            o.insert("started".into(), crate::data::number(t));
        }
        if let Some(t) = self.runs.done {
            o.insert("done".into(), crate::data::number(t));
        }
        if let Some(d) = self.runs.morning_day {
            o.insert("morningDay".into(), json!(d));
        }
        match write_atomically(&crate::data::sorted_json(&Value::Object(o)), path) {
            Ok(()) => line.to_string(),
            Err(e) => format!("{line}; not written ({})", e.kind()),
        }
    }
}

fn runs_of(v: &Value) -> Option<Runs> {
    let o = v.as_object()?;
    if o.get("version").and_then(Value::as_u64) != Some(1) {
        return None;
    }
    let time = |k: &str| o.get(k).and_then(Value::as_f64).filter(|t| super::time_ok(*t));
    Some(Runs {
        started: time("started"),
        running: o.get("running").and_then(Value::as_bool).unwrap_or(false),
        done: time("done"),
        morning_day: o.get("morningDay").and_then(Value::as_i64).filter(|d| (10_957..=91_311).contains(d)),
    })
}

#[cfg(test)]
#[path = "schedule_tests.rs"]
mod tests;
