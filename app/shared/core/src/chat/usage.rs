//! How much of a plan is used, in one shape for every AI: the windows its maker named, a percentage of each, when it
//! starts anew. Asked only when somebody looks ([`EVERY`] apart at most), kept in memory, never on disk. A window whose end
//! has passed says nothing any more; a maker that says nothing is said to say nothing, never guessed.

use serde_json::{Value, json};

use crate::json::{self, Object};

/// The least time between two looks (ms).
pub const EVERY: f64 = 5.0 * 60_000.0;
/// From here on a line over the field says how much is used (once for each window and its end).
pub const NEARLY: f64 = 80.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Span {
    FiveHours,
    Week,
    Month,
    /// So many minutes.
    Other(i64),
}

impl Span {
    pub fn of_minutes(minutes: i64) -> Span {
        match minutes {
            300 => Span::FiveHours,
            10_080 => Span::Week,
            40_320..=44_640 => Span::Month,
            other => Span::Other(other),
        }
    }

    pub fn id(self) -> String {
        match self {
            Span::FiveHours => "five_hours".into(),
            Span::Week => "week".into(),
            Span::Month => "month".into(),
            Span::Other(n) => format!("minutes:{n}"),
        }
    }

    /// "5 hours", "this week".
    pub fn words(self) -> String {
        match self {
            Span::FiveHours => "5 hours".into(),
            Span::Week => "week".into(),
            Span::Month => "month".into(),
            Span::Other(n) if n % 1440 == 0 => super::count((n / 1440) as usize, "day", "days"),
            Span::Other(n) if n % 60 == 0 => super::count((n / 60) as usize, "hour", "hours"),
            Span::Other(n) => super::count(n.max(0) as usize, "minute", "minutes"),
        }
    }

    /// After "38% used": "this week", "of 5 hours".
    pub fn said(self) -> String {
        match self {
            Span::Week | Span::Month => format!("this {}", self.words()),
            _ => format!("of {}", self.words()),
        }
    }
}

/// One window of a plan.
#[derive(Clone, Debug, PartialEq)]
pub struct Bar {
    pub span: Span,
    /// The models it's for, when it isn't for all.
    pub models: Option<String>,
    /// 0 to 100.
    pub used: f64,
    /// When it starts anew (ms); none: not said.
    pub resets: Option<f64>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Known {
    /// Nobody has asked yet.
    #[default]
    NotAsked,
    Yes,
    SignedOut,
    /// The tool doesn't say.
    NotGiven,
    /// It was asked and didn't answer.
    Failed,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Usage {
    pub plan: Option<String>,
    pub bars: Vec<Bar>,
    pub known: Known,
    pub read_at: f64,
}

impl Usage {
    /// The windows said anew, each in its place; one that isn't mentioned stays (Codex tells only what changed).
    pub fn merge(&mut self, bars: Vec<Bar>, now: f64) {
        for bar in bars {
            match self.bars.iter_mut().find(|b| b.span == bar.span && b.models == bar.models) {
                Some(had) => *had = bar,
                None => self.bars.push(bar),
            }
        }
        self.known = if self.bars.is_empty() { Known::NotGiven } else { Known::Yes };
        self.read_at = now;
    }

    /// The windows that still say something.
    pub fn current(&self, now: f64) -> impl Iterator<Item = &Bar> {
        self.bars.iter().filter(move |b| b.resets.is_none_or(|t| t > now))
    }

    /// The window that ends the talk first: the one most used.
    pub fn nearest(&self, now: f64) -> Option<&Bar> {
        self.current(now).max_by(|a, b| a.used.total_cmp(&b.used))
    }

    pub fn is_old(&self, now: f64) -> bool {
        self.known == Known::NotAsked || now - self.read_at >= EVERY || now < self.read_at
    }

    pub fn to_json(&self, now: f64) -> Value {
        let windows: Vec<Value> = self
            .current(now)
            .map(|b| {
                json!({ "kind": b.span.id(), "words": b.span.words(), "models": b.models, "used": b.used.round() as i64,
                    "resets": b.resets.and_then(crate::protocol::number) })
            })
            .collect();
        let state = match self.known {
            Known::NotAsked => "not_asked",
            Known::Yes if windows.is_empty() => "not_given",
            Known::Yes => "known",
            Known::SignedOut => "not_signed_in",
            Known::NotGiven => "not_given",
            Known::Failed => "failed",
        };
        json!({ "plan": self.plan, "windows": windows, "state": state, "read_at": crate::protocol::number(self.read_at) })
    }
}

/// A percentage as it's said (0 to 100, or a part of 1 when `of_one`), held to its range.
pub fn percent(v: Option<&Value>, of_one: bool) -> Option<f64> {
    let n = json::num(v)?;
    Some((if of_one { n * 100.0 } else { n }).clamp(0.0, 100.0))
}

/// A moment as seconds or milliseconds since 1970, or as an ISO text, in ms.
pub fn moment(v: Option<&Value>) -> Option<f64> {
    match v? {
        Value::String(s) => iso(s),
        other => {
            let n = other.as_f64().filter(|n| n.is_finite() && *n > 0.0)?;
            Some(if n < 1e11 { n * 1000.0 } else { n })
        }
    }
}

/// `2026-12-29T14:00:00Z`, with parts of a second and a zone (`+02:00`) or without.
pub fn iso(s: &str) -> Option<f64> {
    let s = s.trim();
    let number = |a: usize, b: usize| s.get(a..b).and_then(|t| t.parse::<i64>().ok());
    let (y, m, d) = (number(0, 4)?, number(5, 7)?, number(8, 10)?);
    let (h, min, sec) = (number(11, 13)?, number(14, 16)?, number(17, 19).unwrap_or(0));
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let last = match m {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        1..=12 => 31,
        _ => return None,
    };
    if !(1..=last).contains(&d) || !(0..24).contains(&h) || !(0..60).contains(&min) || !(0..60).contains(&sec) {
        return None;
    }
    let rest = s.get(19..).unwrap_or("");
    let zone = match rest.rfind(['+', '-']) {
        Some(at) => {
            let sign = if rest[at..].starts_with('-') { -1 } else { 1 };
            let offset = &rest[at + 1..];
            if !matches!(offset.len(), 2 | 4 | 5) {
                return None;
            }
            let hours = offset.get(..2)?.parse::<u8>().ok()?;
            let minutes = match offset.get(2..)? {
                "" => 0,
                tail => tail.strip_prefix(':').unwrap_or(tail).parse::<u8>().ok()?,
            };
            if hours > 23 || minutes > 59 {
                return None;
            }
            sign * (i64::from(hours) * 60 + i64::from(minutes))
        }
        None => 0,
    };
    // (Days since 1970: the count by whole years and leap days, March first.)
    let (yy, mm) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
    let days =
        365 * yy + yy.div_euclid(4) - yy.div_euclid(100) + yy.div_euclid(400) + (mm * 306 + 5) / 10 + d - 1 - 719_468;
    Some(((days * 1440 + h * 60 + min - zone) * 60 + sec) as f64 * 1000.0)
}

/// The bars of a list of windows said in one of the makers' ways, by a reader of one row.
pub fn bars<'a>(rows: impl IntoIterator<Item = &'a Value>, read: impl Fn(&Object) -> Option<Bar>) -> Vec<Bar> {
    rows.into_iter().filter_map(Value::as_object).filter_map(read).collect()
}

#[cfg(test)]
#[path = "usage_tests.rs"]
mod tests;
