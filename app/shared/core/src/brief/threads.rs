//! Events about the same thing, joined whatever app they came from: the PR, the Slack thread that links it and the
//! mail GitHub sent about it are one thread, so the Brief tells it once with three sources. This is the rule-based
//! part of routing (docs/BRIEF.md §5, "Route": by rule first), done before any model sees the events.
//!
//! Two events join when they share a key: an event's id, or a ref either names (refs.rs). Two guards keep a thread to
//! one thing:
//!
//! - **A plain page** (`url:…`) named by more than [`HUB`] events joins nothing: a team's wiki home in everyone's
//!   signature, a dashboard everyone links, says nothing about which effort a message is about.
//! - **A bare ticket key** (`ENG-142` in a message) joins only when exactly one Linear or Jira ref with that key is
//!   among the events (refs.rs `keys_in`): `ISO-8601` is never a ticket.

use std::collections::{BTreeMap, BTreeSet};

use super::event::Event;
use super::refs;

/// A plain page named by more events than this joins nothing.
pub const HUB: usize = 6;

/// Events about one thing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Thread {
    /// Its events' ids, oldest first (by their time, then id).
    pub events: Vec<String>,
    /// What its events name between them (refs.rs), hubs left out, sorted.
    pub refs: Vec<String>,
}

/// The threads of a run's events, in the order of each one's oldest event. An event that shares nothing is a thread of
/// its own.
pub fn threads(events: &[&Event]) -> Vec<Thread> {
    let keys = keys_of(events);
    let mut parent: Vec<usize> = (0..events.len()).collect();
    let mut first: BTreeMap<&str, usize> = BTreeMap::new();
    for (i, ks) in keys.iter().enumerate() {
        for k in ks {
            match first.get(k.as_str()) {
                Some(&j) => union(&mut parent, i, j),
                None => {
                    first.insert(k.as_str(), i);
                }
            }
        }
    }
    let mut groups: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for i in 0..events.len() {
        let root = find(&mut parent, i);
        groups.entry(root).or_default().push(i);
    }
    let mut out: Vec<(f64, String, Thread)> = groups
        .into_values()
        .map(|mut members| {
            members
                .sort_by(|&a, &b| events[a].at.total_cmp(&events[b].at).then_with(|| events[a].id.cmp(&events[b].id)));
            let refs: BTreeSet<String> = members
                .iter()
                .flat_map(|&i| keys[i].iter())
                .filter(|k| !members.iter().any(|&m| events[m].id == **k) || is_ref_too(k, events, &members))
                .cloned()
                .collect();
            let oldest = &events[members[0]];
            let thread = Thread {
                events: members.iter().map(|&i| events[i].id.clone()).collect(),
                refs: refs.into_iter().collect(),
            };
            (oldest.at, oldest.id.clone(), thread)
        })
        .collect();
    out.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    out.into_iter().map(|(_, _, t)| t).collect()
}

/// Each event's keys: its id, its refs but the hubs, and the refs its bare ticket keys stand for.
fn keys_of(events: &[&Event]) -> Vec<BTreeSet<String>> {
    // How many events name each plain page.
    let mut named: BTreeMap<&str, usize> = BTreeMap::new();
    for e in events {
        let mine: BTreeSet<&str> = e.refs.iter().map(String::as_str).filter(|r| refs::is_generic(r)).collect();
        for r in mine {
            *named.entry(r).or_default() += 1;
        }
    }
    // The ticket refs among the events, by key: a bare key joins only when it stands for exactly one.
    let mut tickets: BTreeMap<&str, BTreeSet<&str>> = BTreeMap::new();
    for e in events {
        for r in e.refs.iter().map(String::as_str).chain(std::iter::once(e.id.as_str())) {
            if let Some(k) = refs::key_of(r) {
                tickets.entry(k).or_default().insert(r);
            }
        }
    }
    events
        .iter()
        .map(|e| {
            let mut ks: BTreeSet<String> = BTreeSet::new();
            ks.insert(e.id.clone());
            for r in &e.refs {
                if !refs::is_generic(r) || named.get(r.as_str()).is_some_and(|&n| n <= HUB) {
                    ks.insert(r.clone());
                }
            }
            for k in refs::keys_in(&e.title).into_iter().chain(refs::keys_in(&e.text)) {
                if let Some(found) = tickets.get(k.as_str())
                    && let [only] = found.iter().collect::<Vec<_>>()[..]
                {
                    ks.insert((*only).to_string());
                }
            }
            ks
        })
        .collect()
}

/// Whether an event's id is also a ref another member names (a PR's id is its own ref): kept in the thread's refs.
fn is_ref_too(key: &str, events: &[&Event], members: &[usize]) -> bool {
    members.iter().any(|&m| events[m].refs.iter().any(|r| r == key))
}

fn find(parent: &mut [usize], i: usize) -> usize {
    let mut root = i;
    while parent[root] != root {
        root = parent[root];
    }
    let mut j = i;
    while parent[j] != root {
        let next = parent[j];
        parent[j] = root;
        j = next;
    }
    root
}

fn union(parent: &mut [usize], a: usize, b: usize) {
    let (ra, rb) = (find(parent, a), find(parent, b));
    if ra != rb {
        // The lower index is the root: a thread's root is its first event read.
        let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
        parent[hi] = lo;
    }
}

#[cfg(test)]
#[path = "threads_tests.rs"]
mod tests;
