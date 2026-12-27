//! The ledger: every event the Brief has read, kept so the next read can tell what's new. Dia keeps its ledger for 12
//! hours and asks each sensor to leave out what's already captured; here the code tells it, by id and hash:
//!
//! - an id not kept is **new**;
//! - a kept id whose [`Event::hash`] differs is **changed** (the event replaced, its `changed` time now);
//! - otherwise it's **the same** (only its time and salience follow the source's).
//!
//! A run then takes what's new or changed since the last one ([`Ledger::changed_since`]); routing and synthesis see
//! the rest as history.
//!
//! **Bounded**: an event goes once both its own time and the time it last changed are older than [`MAX_AGE`], and at
//! most [`KEEP`] are kept (past that, the ones changed longest ago go first). **File**: `brief/ledger.json`,
//! `{ version: 1, events: [{ …event, hash, got, changed }] }`, written whole (the events are bounded); each event is
//! checked again as it's read, and one that isn't an event is left out.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::event::Event;
use crate::data::store::write_atomically;

/// The file, inside the library's folder.
pub const FILE: &str = "brief/ledger.json";
/// An event is kept this long after it happened or last changed, whichever is later (ms): two weeks.
pub const MAX_AGE: f64 = 14.0 * 86_400_000.0;
/// The events kept, at most.
pub const KEEP: usize = 5000;
/// The events one read may bring, at most (more are refused: a fetcher gone wrong).
pub const BATCH_MAX: usize = 2000;

/// An event as kept: its hash, when Margin first got it and when it last changed (ms).
#[derive(Clone, Debug, PartialEq)]
pub struct Kept {
    pub event: Event,
    pub hash: String,
    pub got: f64,
    pub changed: f64,
}

/// What a read brought: the ids new and changed (in the order given), how many were the same, how many were refused
/// (beyond BATCH_MAX).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Ingested {
    pub new: Vec<String>,
    pub changed: Vec<String>,
    pub same: usize,
    pub refused: usize,
}

/// The events, and their file (None: kept in memory only, a test's).
#[derive(Debug, Default)]
pub struct Ledger {
    path: Option<PathBuf>,
    events: BTreeMap<String, Kept>,
    read: bool,
}

impl Ledger {
    /// The ledger whose file is in `root` (the library's folder), read when first needed.
    pub fn beside(root: &Path) -> Ledger {
        Ledger { path: Some(root.join(FILE)), events: BTreeMap::new(), read: false }
    }

    /// One kept in memory only.
    pub fn in_memory() -> Ledger {
        Ledger { path: None, events: BTreeMap::new(), read: true }
    }

    pub fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    /// Its file read once. The log's line (counts only), when there was something to say.
    fn ensure_read(&mut self) -> Option<String> {
        if self.read {
            return None;
        }
        self.read = true;
        let path = self.path.clone()?;
        match super::read_json(&path) {
            Ok(None) => None,
            Ok(Some(v)) => match kept_of(&v) {
                Some((events, dropped)) => {
                    self.events = events;
                    let mut line = format!("brief: {} event(s) read", self.events.len());
                    if dropped > 0 {
                        line.push_str(&format!(", {dropped} left out"));
                    }
                    Some(line)
                }
                None => Some("brief: the ledger isn't one of Margin's files: left unread".into()),
            },
            Err(why) => Some(format!("brief: the ledger is {why}: left unread")),
        }
    }

    /// Events read from the sources (`now` ms): each new, changed or the same, the ledger pruned and written. Two
    /// with one id in the batch: the later one counts. The log's line, counts only.
    pub fn ingest(&mut self, events: Vec<Event>, now: f64) -> (Ingested, String) {
        let read = self.ensure_read();
        let mut out = Ingested::default();
        let mut batch: BTreeMap<String, (usize, Event)> = BTreeMap::new();
        for (i, e) in events.into_iter().enumerate() {
            if i >= BATCH_MAX {
                out.refused += 1;
                continue;
            }
            match batch.get(&e.id) {
                Some((_, prev)) if prev.at > e.at => {}
                _ => {
                    batch.insert(e.id.clone(), (i, e));
                }
            }
        }
        let mut order: Vec<(usize, Event)> = batch.into_values().collect();
        order.sort_by_key(|(i, _)| *i);
        for (_, e) in order {
            let hash = e.hash();
            match self.events.get_mut(&e.id) {
                None => {
                    out.new.push(e.id.clone());
                    self.events.insert(e.id.clone(), Kept { event: e, hash, got: now, changed: now });
                }
                Some(k) if k.hash != hash => {
                    out.changed.push(e.id.clone());
                    k.event = e;
                    k.hash = hash;
                    k.changed = now;
                }
                Some(k) => {
                    out.same += 1;
                    k.event.at = k.event.at.max(e.at);
                    k.event.salience = e.salience;
                }
            }
        }
        let pruned = self.prune(now);
        let saved = self.save();
        let mut line = format!(
            "brief: {} new, {} changed, {} the same ({} kept",
            out.new.len(),
            out.changed.len(),
            out.same,
            self.events.len()
        );
        if pruned > 0 {
            line.push_str(&format!(", {pruned} old gone"));
        }
        line.push(')');
        if out.refused > 0 {
            line.push_str(&format!("; {} refused (too many at once)", out.refused));
        }
        if let Err(e) = saved {
            line.push_str(&format!("; not written ({})", e.kind()));
        }
        if let Some(r) = read {
            line = format!("{r}; {line}");
        }
        (out, line)
    }

    /// The events new or changed at or after `t` (ms), oldest first (by their own time, then id).
    pub fn changed_since(&mut self, t: f64) -> Vec<&Event> {
        self.ensure_read();
        let mut out: Vec<&Event> = self.events.values().filter(|k| k.changed >= t).map(|k| &k.event).collect();
        out.sort_by(|a, b| a.at.total_cmp(&b.at).then_with(|| a.id.cmp(&b.id)));
        out
    }

    /// Every event kept, oldest first.
    pub fn all(&mut self) -> Vec<&Event> {
        self.changed_since(f64::NEG_INFINITY)
    }

    pub fn get(&mut self, id: &str) -> Option<&Kept> {
        self.ensure_read();
        self.events.get(id)
    }

    pub fn len(&mut self) -> usize {
        self.ensure_read();
        self.events.len()
    }

    pub fn is_empty(&mut self) -> bool {
        self.len() == 0
    }

    /// Everything forgotten: the file and its backup removed. The log's line (how many).
    pub fn clear(&mut self) -> String {
        self.ensure_read();
        let n = self.events.len();
        self.events.clear();
        match self.path.as_deref().map(super::remove_with_backup) {
            Some(Err(k)) => format!("brief: the ledger cleared ({n} event(s)); its file not removed ({k})"),
            _ => format!("brief: the ledger cleared ({n} event(s))"),
        }
    }

    /// The old ones gone, then the ones changed longest ago beyond KEEP. How many went.
    fn prune(&mut self, now: f64) -> usize {
        let before = self.events.len();
        self.events.retain(|_, k| now - k.event.at.max(k.changed) <= MAX_AGE);
        if self.events.len() > KEEP {
            let mut by_age: Vec<(f64, String)> =
                self.events.values().map(|k| (k.changed, k.event.id.clone())).collect();
            by_age.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
            for (_, id) in by_age.into_iter().take(self.events.len() - KEEP) {
                self.events.remove(&id);
            }
        }
        before - self.events.len()
    }

    fn save(&self) -> std::io::Result<()> {
        let Some(path) = &self.path else { return Ok(()) };
        let list: Vec<Value> = self
            .events
            .values()
            .map(|k| {
                let mut v = k.event.json();
                if let Some(o) = v.as_object_mut() {
                    o.insert("hash".into(), json!(k.hash));
                    o.insert("got".into(), crate::data::number(k.got));
                    o.insert("changed".into(), crate::data::number(k.changed));
                }
                v
            })
            .collect();
        write_atomically(&crate::data::sorted_json(&json!({ "version": 1, "events": list })), path)
    }
}

/// A file's events, each checked (its hash as written, worked out again when it's missing or not one), and how many
/// weren't events; None: not one of these files.
fn kept_of(v: &Value) -> Option<(BTreeMap<String, Kept>, usize)> {
    let o = v.as_object()?;
    if o.get("version").and_then(Value::as_u64) != Some(1) {
        return None;
    }
    let list = o.get("events")?.as_array()?;
    let mut out = BTreeMap::new();
    let mut dropped = 0;
    for item in list {
        let kept = Event::of_json(item).and_then(|event| {
            let got = item.get("got").and_then(Value::as_f64).filter(|t| super::time_ok(*t))?;
            let changed = item.get("changed").and_then(Value::as_f64).filter(|t| super::time_ok(*t))?;
            let hash = item
                .get("hash")
                .and_then(Value::as_str)
                .filter(|h| h.len() == 16 && h.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')))
                .map_or_else(|| event.hash(), str::to_string);
            Some(Kept { event, hash, got, changed })
        });
        match kept {
            Some(k) if out.len() < KEEP => {
                out.insert(k.event.id.clone(), k);
            }
            _ => dropped += 1,
        }
    }
    Some((out, dropped))
}

#[cfg(test)]
#[path = "ledger_tests.rs"]
mod tests;
