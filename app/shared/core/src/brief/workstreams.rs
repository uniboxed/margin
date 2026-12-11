//! Workstreams: the efforts the person's work falls into (a feature, an incident, a release, an investigation; never
//! an area like "CI" or "Slack"), each with its members (events), an overview of where it stands and a log of what
//! changed. Dia asks its models to keep to its thresholds; here a model (or a rule) only **proposes**, and the code
//! decides:
//!
//! **Routing** ([`Workstreams::route`]): an attachment below [`CONF_FLOOR`] is dropped; into a large workstream
//! ([`LARGE`] members or more) it needs [`LARGE_FLOOR`], since a broad one draws in what doesn't belong. A slug
//! that doesn't exist yet waits as a proposal, and becomes a workstream only once [`BACKERS`] different events back it
//! within [`PENDING_FOR`] (one item alone never makes an effort).
//!
//! **Links** ([`edges_kept`]): both ends live, no loops, [`EDGE_FLOOR`] or more, one relation per pair (the strongest;
//! `same-effort` written once, the alphabetically first end as `from`), and at most [`EDGES_EACH`] per workstream,
//! the strongest first.
//!
//! **Synthesis** ([`Workstreams::revise`]): a title is a few words and never the slug; the overview is replaced; a log
//! line is added only when it's new (the same words as the last line aren't news).
//!
//! **File**: `brief/workstreams.json`, `{ version: 1, workstreams, pending, edges }`, written whole, checked as read.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::clean;
use crate::data::store::write_atomically;

/// The file, inside the library's folder.
pub const FILE: &str = "brief/workstreams.json";
/// An attachment below this is dropped.
pub const CONF_FLOOR: f64 = 0.75;
/// A workstream with this many members or more is large…
pub const LARGE: usize = 12;
/// …and an attachment into it needs this.
pub const LARGE_FLOOR: f64 = 0.85;
/// The different events a new workstream needs before it's made.
pub const BACKERS: usize = 2;
/// How long a proposed slug waits for its backers (ms): an hour.
pub const PENDING_FOR: f64 = 3_600_000.0;
/// A link below this is dropped.
pub const EDGE_FLOOR: f64 = 0.75;
/// The links a workstream keeps, at most.
pub const EDGES_EACH: usize = 2;
/// The workstreams kept, at most (past that, the ones updated longest ago go).
pub const KEEP: usize = 300;
/// The longest slug (bytes).
pub const SLUG_MAX: usize = 60;
/// The longest title (characters).
pub const TITLE_MAX: usize = 80;
/// The longest overview (characters).
pub const OVERVIEW_MAX: usize = 1200;
/// The longest log line (characters).
pub const LOG_TEXT_MAX: usize = 300;
/// The log lines kept, at most (the oldest go).
pub const LOG_MAX: usize = 60;
/// The members a workstream keeps, at most.
pub const MEMBERS_MAX: usize = 500;

/// One line of a workstream's timeline.
#[derive(Clone, Debug, PartialEq)]
pub struct LogLine {
    pub at: f64,
    pub text: String,
}

/// An effort.
#[derive(Clone, Debug, PartialEq)]
pub struct Workstream {
    pub slug: String,
    /// A short, human name (3–6 words); empty until synthesis gives one.
    pub title: String,
    pub overview: String,
    pub log: Vec<LogLine>,
    pub members: BTreeSet<String>,
    pub created: f64,
    pub updated: f64,
}

/// A slug waiting for its backers.
#[derive(Clone, Debug, PartialEq)]
pub struct Proposal {
    pub slug: String,
    pub backers: BTreeSet<String>,
    pub first: f64,
}

/// How two workstreams relate.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum EdgeKind {
    /// `from` can't finish until `to` does.
    DependsOn,
    /// `from` is the next step after `to`.
    Follows,
    /// `from` replaces `to`.
    Supersedes,
    /// `from` holds `to` up now.
    Blocks,
    /// Two facets of one effort (the one symmetric kind).
    SameEffort,
    /// `from` is a piece of `to`.
    PartOf,
    /// `from` draws on `to`.
    References,
}

impl EdgeKind {
    pub const ALL: [EdgeKind; 7] = [
        EdgeKind::DependsOn,
        EdgeKind::Follows,
        EdgeKind::Supersedes,
        EdgeKind::Blocks,
        EdgeKind::SameEffort,
        EdgeKind::PartOf,
        EdgeKind::References,
    ];

    pub fn name(self) -> &'static str {
        match self {
            EdgeKind::DependsOn => "depends-on",
            EdgeKind::Follows => "follows",
            EdgeKind::Supersedes => "supersedes",
            EdgeKind::Blocks => "blocks",
            EdgeKind::SameEffort => "same-effort",
            EdgeKind::PartOf => "part-of",
            EdgeKind::References => "references",
        }
    }

    pub fn of(name: &str) -> Option<EdgeKind> {
        EdgeKind::ALL.into_iter().find(|k| k.name() == name)
    }
}

/// A link between two workstreams.
#[derive(Clone, Debug, PartialEq)]
pub struct Edge {
    pub from: String,
    pub to: String,
    pub kind: EdgeKind,
    pub strength: f64,
}

/// An event proposed for a workstream (by rule or by a model), with how sure.
#[derive(Clone, Debug, PartialEq)]
pub struct Attach {
    pub event: String,
    pub slug: String,
    pub conf: f64,
}

/// What routing did.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Routed {
    /// Events newly in a workstream (one per event and workstream).
    pub attached: usize,
    /// Workstreams made, in the order they were.
    pub admitted: Vec<String>,
    /// Proposals still waiting for their backers.
    pub waiting: usize,
    /// Below the bar for where they'd go.
    pub under: usize,
    /// Not an event the ledger has, or not a slug.
    pub refused: usize,
}

/// The workstreams, the proposals waiting and the links, and their file (None: kept in memory only, a test's).
#[derive(Debug, Default)]
pub struct Workstreams {
    path: Option<PathBuf>,
    streams: BTreeMap<String, Workstream>,
    pending: BTreeMap<String, Proposal>,
    edges: Vec<Edge>,
    read: bool,
}

impl Workstreams {
    /// The workstreams whose file is in `root` (the library's folder), read when first needed.
    pub fn beside(root: &Path) -> Workstreams {
        Workstreams { path: Some(root.join(FILE)), ..Workstreams::default() }
    }

    /// Ones kept in memory only.
    pub fn in_memory() -> Workstreams {
        Workstreams { read: true, ..Workstreams::default() }
    }

    pub fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    fn ensure_read(&mut self) -> Option<String> {
        if self.read {
            return None;
        }
        self.read = true;
        let path = self.path.clone()?;
        match super::read_json(&path) {
            Ok(None) => None,
            Ok(Some(v)) => match file_of(&v) {
                Some((streams, pending, edges)) => {
                    self.streams = streams;
                    self.pending = pending;
                    self.edges = edges;
                    Some(format!("brief: {} workstream(s) read", self.streams.len()))
                }
                None => Some("brief: the workstreams aren't one of Margin's files: left unread".into()),
            },
            Err(why) => Some(format!("brief: the workstreams are {why}: left unread")),
        }
    }

    pub fn get(&mut self, slug: &str) -> Option<&Workstream> {
        self.ensure_read();
        self.streams.get(slug)
    }

    /// Every workstream, by slug.
    pub fn all(&mut self) -> Vec<&Workstream> {
        self.ensure_read();
        self.streams.values().collect()
    }

    pub fn edges(&mut self) -> &[Edge] {
        self.ensure_read();
        &self.edges
    }

    pub fn pending(&mut self) -> Vec<&Proposal> {
        self.ensure_read();
        self.pending.values().collect()
    }

    /// Attachments proposed (`known`: whether the ledger has that event), held to the bars, at `now` (ms). Written.
    /// The log's line, counts only.
    pub fn route(&mut self, proposals: &[Attach], known: impl Fn(&str) -> bool, now: f64) -> (Routed, String) {
        let read = self.ensure_read();
        let mut out = Routed::default();
        self.pending.retain(|_, p| now - p.first <= PENDING_FOR);
        for a in proposals {
            if !known(&a.event) || !slug_ok(&a.slug) || !a.conf.is_finite() {
                out.refused += 1;
                continue;
            }
            if let Some(w) = self.streams.get_mut(&a.slug) {
                let floor = if w.members.len() >= LARGE { LARGE_FLOOR } else { CONF_FLOOR };
                if a.conf < floor {
                    out.under += 1;
                } else if w.members.len() < MEMBERS_MAX && w.members.insert(a.event.clone()) {
                    w.updated = now;
                    out.attached += 1;
                }
                continue;
            }
            if a.conf < CONF_FLOOR {
                out.under += 1;
                continue;
            }
            let p = self.pending.entry(a.slug.clone()).or_insert_with(|| Proposal {
                slug: a.slug.clone(),
                backers: BTreeSet::new(),
                first: now,
            });
            p.backers.insert(a.event.clone());
            if p.backers.len() >= BACKERS {
                let p = self.pending.remove(&a.slug).unwrap_or_else(|| unreachable!("just looked at"));
                out.attached += p.backers.len();
                self.streams.insert(
                    a.slug.clone(),
                    Workstream {
                        slug: a.slug.clone(),
                        title: String::new(),
                        overview: String::new(),
                        log: Vec::new(),
                        members: p.backers,
                        created: now,
                        updated: now,
                    },
                );
                out.admitted.push(a.slug.clone());
            }
        }
        out.waiting = self.pending.len();
        self.bound();
        let saved = self.save();
        let mut line = format!(
            "brief: routing: {} attached, {} new workstream(s), {} waiting, {} under the bar, {} refused",
            out.attached,
            out.admitted.len(),
            out.waiting,
            out.under,
            out.refused
        );
        if let Err(e) = saved {
            line.push_str(&format!("; not written ({})", e.kind()));
        }
        if let Some(r) = read {
            line = format!("{r}; {line}");
        }
        (out, line)
    }

    /// Synthesis's answer for one workstream, checked: a title (kept as it was when it's empty, too long cut, or the
    /// slug itself), the overview (replaced when there is one), and a log line (added when it isn't empty and isn't the
    /// last line again). Written. Err: no such workstream.
    pub fn revise(
        &mut self,
        slug: &str,
        title: &str,
        overview: &str,
        update: &str,
        now: f64,
    ) -> Result<String, &'static str> {
        self.ensure_read();
        let w = self.streams.get_mut(slug).ok_or("no such workstream")?;
        let title = clean(title, TITLE_MAX, false);
        if !title.is_empty() && !same_words(&title, slug) {
            w.title = title;
        }
        let overview = clean(overview, OVERVIEW_MAX, false);
        if !overview.is_empty() {
            w.overview = overview;
        }
        let update = clean(update, LOG_TEXT_MAX, false);
        let logged = !update.is_empty() && !w.log.last().is_some_and(|l| same_words(&l.text, &update));
        if logged {
            w.log.push(LogLine { at: now, text: update });
            if w.log.len() > LOG_MAX {
                w.log.remove(0);
            }
        }
        w.updated = now;
        let saved = self.save();
        let mut line =
            format!("brief: a workstream revised ({})", if logged { "a log line added" } else { "no new log line" });
        if let Err(e) = saved {
            line.push_str(&format!("; not written ({})", e.kind()));
        }
        Ok(line)
    }

    /// Curation's links, held to the rules ([`edges_kept`]), in place of the ones before. Written. The log's line.
    pub fn set_edges(&mut self, proposed: Vec<Edge>) -> String {
        self.ensure_read();
        let live: BTreeSet<String> = self.streams.keys().cloned().collect();
        let n = proposed.len();
        self.edges = edges_kept(proposed, &live);
        let saved = self.save();
        let mut line = format!("brief: {} link(s) kept of {n}", self.edges.len());
        if let Err(e) = saved {
            line.push_str(&format!("; not written ({})", e.kind()));
        }
        line
    }

    /// Members the ledger no longer has removed, workstreams left with none removed (and their links), expired
    /// proposals gone. Written when anything went. How many workstreams went.
    pub fn prune(&mut self, live: impl Fn(&str) -> bool, now: f64) -> usize {
        self.ensure_read();
        let before = (self.streams.len(), self.pending.len(), self.edges.len());
        let mut members_gone = false;
        for w in self.streams.values_mut() {
            let n = w.members.len();
            w.members.retain(|m| live(m));
            members_gone |= w.members.len() != n;
        }
        self.streams.retain(|_, w| !w.members.is_empty());
        self.pending.retain(|_, p| now - p.first <= PENDING_FOR);
        for p in self.pending.values_mut() {
            p.backers.retain(|b| live(b));
        }
        self.pending.retain(|_, p| !p.backers.is_empty());
        self.bound();
        let after = (self.streams.len(), self.pending.len(), self.edges.len());
        if before != after || members_gone {
            let _ = self.save();
        }
        before.0 - after.0
    }

    /// Everything forgotten: the file and its backup removed. The log's line (how many).
    pub fn clear(&mut self) -> String {
        self.ensure_read();
        let n = self.streams.len();
        self.streams.clear();
        self.pending.clear();
        self.edges.clear();
        match self.path.as_deref().map(super::remove_with_backup) {
            Some(Err(k)) => format!("brief: the workstreams cleared ({n}); their file not removed ({k})"),
            _ => format!("brief: the workstreams cleared ({n})"),
        }
    }

    /// At most KEEP workstreams (the ones updated longest ago go), and links only between live ones.
    fn bound(&mut self) {
        if self.streams.len() > KEEP {
            let mut by_age: Vec<(f64, String)> = self.streams.values().map(|w| (w.updated, w.slug.clone())).collect();
            by_age.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
            for (_, slug) in by_age.into_iter().take(self.streams.len() - KEEP) {
                self.streams.remove(&slug);
            }
        }
        let streams = &self.streams;
        self.edges.retain(|e| streams.contains_key(&e.from) && streams.contains_key(&e.to));
    }

    fn save(&self) -> std::io::Result<()> {
        let Some(path) = &self.path else { return Ok(()) };
        let streams: Vec<Value> = self
            .streams
            .values()
            .map(|w| {
                json!({
                    "slug": w.slug, "title": w.title, "overview": w.overview,
                    "log": w.log.iter().map(|l| json!({ "at": crate::data::number(l.at), "text": l.text })).collect::<Vec<_>>(),
                    "members": w.members, "created": crate::data::number(w.created), "updated": crate::data::number(w.updated),
                })
            })
            .collect();
        let pending: Vec<Value> = self
            .pending
            .values()
            .map(|p| json!({ "slug": p.slug, "backers": p.backers, "first": crate::data::number(p.first) }))
            .collect();
        let edges: Vec<Value> = self
            .edges
            .iter()
            .map(|e| json!({ "from": e.from, "to": e.to, "kind": e.kind.name(), "strength": e.strength }))
            .collect();
        let body = json!({ "version": 1, "workstreams": streams, "pending": pending, "edges": edges });
        write_atomically(&crate::data::sorted_json(&body), path)
    }
}

/// Whether a slug is one: lower-case letters and digits in words joined by single dashes, 3 to SLUG_MAX bytes.
pub fn slug_ok(s: &str) -> bool {
    (3..=SLUG_MAX).contains(&s.len())
        && s.split('-').all(|w| !w.is_empty() && w.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

/// The links kept of the ones proposed (see the module's note), strongest first.
pub fn edges_kept(proposed: Vec<Edge>, live: &BTreeSet<String>) -> Vec<Edge> {
    // One relation per pair: the strongest proposed.
    let mut best: BTreeMap<(String, String), Edge> = BTreeMap::new();
    for mut e in proposed {
        if !live.contains(&e.from) || !live.contains(&e.to) || e.from == e.to || !e.strength.is_finite() {
            continue;
        }
        e.strength = e.strength.min(1.0);
        if e.strength < EDGE_FLOOR {
            continue;
        }
        if e.kind == EdgeKind::SameEffort && e.from > e.to {
            std::mem::swap(&mut e.from, &mut e.to);
        }
        let pair = if e.from < e.to { (e.from.clone(), e.to.clone()) } else { (e.to.clone(), e.from.clone()) };
        match best.get(&pair) {
            Some(b) if !stronger(&e, b) => {}
            _ => {
                best.insert(pair, e);
            }
        }
    }
    let mut list: Vec<Edge> = best.into_values().collect();
    list.sort_by(|a, b| {
        b.strength
            .total_cmp(&a.strength)
            .then_with(|| a.from.cmp(&b.from))
            .then_with(|| a.to.cmp(&b.to))
            .then_with(|| a.kind.cmp(&b.kind))
    });
    let mut count: BTreeMap<String, usize> = BTreeMap::new();
    let mut out = Vec::new();
    for e in list {
        let (f, t) = (count.get(&e.from).copied().unwrap_or(0), count.get(&e.to).copied().unwrap_or(0));
        if f < EDGES_EACH && t < EDGES_EACH {
            *count.entry(e.from.clone()).or_default() += 1;
            *count.entry(e.to.clone()).or_default() += 1;
            out.push(e);
        }
    }
    out
}

/// Whether `a` beats `b` for one pair: stronger, or as strong and first in a fixed order (so the answer never depends
/// on the order proposed).
fn stronger(a: &Edge, b: &Edge) -> bool {
    match a.strength.total_cmp(&b.strength) {
        std::cmp::Ordering::Equal => (a.kind, &a.from, &a.to) < (b.kind, &b.from, &b.to),
        o => o == std::cmp::Ordering::Greater,
    }
}

/// Two texts with the same words (case, spacing and punctuation aside): a title that is its slug, a log line again.
fn same_words(a: &str, b: &str) -> bool {
    let words = |s: &str| -> Vec<String> {
        s.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(str::to_lowercase).collect()
    };
    words(a) == words(b)
}

type FileParts = (BTreeMap<String, Workstream>, BTreeMap<String, Proposal>, Vec<Edge>);

fn file_of(v: &Value) -> Option<FileParts> {
    let o = v.as_object()?;
    if o.get("version").and_then(Value::as_u64) != Some(1) {
        return None;
    }
    let time = |v: Option<&Value>| v.and_then(Value::as_f64).filter(|t| super::time_ok(*t));
    let strings = |v: Option<&Value>, max: usize| -> BTreeSet<String> {
        v.and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .filter(|s| super::event::source_of_id(s).is_some())
                    .take(max)
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default()
    };
    let mut streams = BTreeMap::new();
    for w in o.get("workstreams")?.as_array()?.iter().take(KEEP) {
        let Some(slug) = w.get("slug").and_then(Value::as_str).filter(|s| slug_ok(s)) else { continue };
        let (Some(created), Some(updated)) = (time(w.get("created")), time(w.get("updated"))) else { continue };
        let members = strings(w.get("members"), MEMBERS_MAX);
        if members.is_empty() {
            continue;
        }
        let log: Vec<LogLine> = w
            .get("log")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|l| {
                        let text = clean(l.get("text")?.as_str()?, LOG_TEXT_MAX, false);
                        (!text.is_empty()).then_some(LogLine { at: time(l.get("at"))?, text })
                    })
                    .take(LOG_MAX)
                    .collect()
            })
            .unwrap_or_default();
        let text =
            |k: &str, max: usize| w.get(k).and_then(Value::as_str).map(|s| clean(s, max, false)).unwrap_or_default();
        streams.insert(
            slug.to_string(),
            Workstream {
                slug: slug.to_string(),
                title: text("title", TITLE_MAX),
                overview: text("overview", OVERVIEW_MAX),
                log,
                members,
                created,
                updated,
            },
        );
    }
    let mut pending = BTreeMap::new();
    for p in o.get("pending").and_then(Value::as_array).into_iter().flatten() {
        let Some(slug) = p.get("slug").and_then(Value::as_str).filter(|s| slug_ok(s) && !streams.contains_key(*s))
        else {
            continue;
        };
        let Some(first) = time(p.get("first")) else { continue };
        let backers = strings(p.get("backers"), BACKERS);
        if !backers.is_empty() {
            pending.insert(slug.to_string(), Proposal { slug: slug.to_string(), backers, first });
        }
    }
    let proposed: Vec<Edge> = o
        .get("edges")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|e| {
            Some(Edge {
                from: e.get("from")?.as_str()?.to_string(),
                to: e.get("to")?.as_str()?.to_string(),
                kind: EdgeKind::of(e.get("kind")?.as_str()?)?,
                strength: e.get("strength")?.as_f64()?,
            })
        })
        .collect();
    let live: BTreeSet<String> = streams.keys().cloned().collect();
    let edges = edges_kept(proposed, &live);
    Some((streams, pending, edges))
}

#[cfg(test)]
#[path = "workstreams_tests.rs"]
mod tests;
