//! One person across apps: the same colleague in Slack, GitHub and mail is one face in the Brief. Joined in code, in
//! this order, never by a model:
//!
//! 1. the same **email** (lower case);
//! 2. the same **handle on the same source** (`slack:U024…`, `github:octocat`);
//! 3. the same **full name** (two words or more, case and spacing aside), only when exactly one person has it, that
//!    person has no other handle on this source, and the two don't both have emails (two emails and one name are
//!    likely two people). A single word ("Sam") never joins: too many Sams.
//!
//! When one ref's email and handle point at two people, they're one: merged (the first made keeps its id). Built
//! again from the events each run ([`People::of_events`]), so nothing about people is kept apart from the events.
//! An id is the first thing the person was known by, hashed (`p:` and 12 hex digits): the same events give the same
//! ids.

use std::collections::{BTreeMap, BTreeSet};

use super::event::{Event, PersonRef, Source};

/// A person as the Brief knows them.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Person {
    pub id: String,
    /// The fullest name seen (the most words; the first one of those).
    pub name: String,
    pub emails: BTreeSet<String>,
    pub handles: BTreeSet<(Source, String)>,
}

/// The people in a run's events.
#[derive(Debug, Default)]
pub struct People {
    people: BTreeMap<String, Person>,
    /// The order each was made in (merges keep the first).
    made: BTreeMap<String, usize>,
    by_email: BTreeMap<String, String>,
    by_handle: BTreeMap<(Source, String), String>,
    by_name: BTreeMap<String, BTreeSet<String>>,
    /// Merged ids to the id they went into.
    aliases: BTreeMap<String, String>,
}

impl People {
    /// The people of events, read in the order given: each author and each person aimed at.
    pub fn of_events<'a>(events: impl IntoIterator<Item = &'a Event>) -> People {
        let mut p = People::default();
        for e in events {
            for r in e.author.iter().chain(&e.to) {
                p.resolve(e.source, r);
            }
        }
        p
    }

    /// The person a source's ref is, made or joined, and what it says of them added. Their id.
    pub fn resolve(&mut self, source: Source, r: &PersonRef) -> String {
        let handle = r.handle.as_ref().map(|h| (source, h.to_lowercase()));
        let by_email = r.email.as_ref().and_then(|e| self.by_email.get(e)).cloned();
        let by_handle = handle.as_ref().and_then(|h| self.by_handle.get(h)).cloned();
        let id = match (by_email, by_handle) {
            (Some(a), Some(b)) if a != b => self.merge(a, b),
            (Some(a), _) | (None, Some(a)) => a,
            (None, None) => match self.by_name_alone(source, r) {
                Some(a) => a,
                None => self.make(source, r),
            },
        };
        self.add(&id, r, handle);
        id
    }

    /// The person a ref is, without adding anyone.
    pub fn find(&self, source: Source, r: &PersonRef) -> Option<&Person> {
        let id = r
            .email
            .as_ref()
            .and_then(|e| self.by_email.get(e))
            .or_else(|| r.handle.as_ref().and_then(|h| self.by_handle.get(&(source, h.to_lowercase()))))
            .cloned()
            .or_else(|| self.by_name_alone(source, r))?;
        self.get(&id)
    }

    /// A person by id (a merged one's id leads to who they became).
    pub fn get(&self, id: &str) -> Option<&Person> {
        let mut id = id;
        while let Some(next) = self.aliases.get(id) {
            id = next;
        }
        self.people.get(id)
    }

    pub fn all(&self) -> impl Iterator<Item = &Person> {
        self.people.values()
    }

    pub fn len(&self) -> usize {
        self.people.len()
    }

    pub fn is_empty(&self) -> bool {
        self.people.is_empty()
    }

    fn by_name_alone(&self, source: Source, r: &PersonRef) -> Option<String> {
        let key = name_key(&r.name)?;
        let ids = self.by_name.get(&key)?;
        let [id] = ids.iter().collect::<Vec<_>>()[..] else { return None };
        let p = self.people.get(id)?;
        let other_handle_here = r.handle.is_some() && p.handles.iter().any(|(s, _)| *s == source);
        let two_emails = r.email.is_some() && !p.emails.is_empty();
        (!other_handle_here && !two_emails).then(|| id.clone())
    }

    fn make(&mut self, source: Source, r: &PersonRef) -> String {
        let first = r
            .email
            .clone()
            .or_else(|| r.handle.as_ref().map(|h| format!("{}:{}", source.name(), h.to_lowercase())))
            .or_else(|| name_key(&r.name))
            .unwrap_or_else(|| r.name.clone());
        let mut id = format!("p:{}", &crate::chunks::sha256_hex(first.as_bytes())[..12]);
        // (Two different firsts with one hash: never in practice; kept apart all the same.)
        while self.people.contains_key(&id) || self.aliases.contains_key(&id) {
            id.push('x');
        }
        self.made.insert(id.clone(), self.made.len());
        self.people.insert(
            id.clone(),
            Person { id: id.clone(), name: String::new(), emails: BTreeSet::new(), handles: BTreeSet::new() },
        );
        id
    }

    fn add(&mut self, id: &str, r: &PersonRef, handle: Option<(Source, String)>) {
        let Some(p) = self.people.get_mut(id) else { return };
        if words(&r.name) > words(&p.name) {
            if let Some(old) = name_key(&p.name)
                && let Some(ids) = self.by_name.get_mut(&old)
            {
                ids.remove(id);
            }
            p.name = r.name.clone();
        }
        if let Some(key) = name_key(&p.name) {
            self.by_name.entry(key).or_default().insert(id.to_string());
        }
        if let Some(e) = &r.email {
            p.emails.insert(e.clone());
            self.by_email.insert(e.clone(), id.to_string());
        }
        if let Some(h) = handle {
            p.handles.insert(h.clone());
            self.by_handle.insert(h, id.to_string());
        }
    }

    /// Two people found to be one: the later made goes into the first. The id kept.
    fn merge(&mut self, a: String, b: String) -> String {
        let (keep, gone) = if self.made.get(&a) <= self.made.get(&b) { (a, b) } else { (b, a) };
        let Some(g) = self.people.remove(&gone) else { return keep };
        self.made.remove(&gone);
        for e in &g.emails {
            self.by_email.insert(e.clone(), keep.clone());
        }
        for h in &g.handles {
            self.by_handle.insert(h.clone(), keep.clone());
        }
        for ids in self.by_name.values_mut() {
            if ids.remove(&gone) {
                ids.insert(keep.clone());
            }
        }
        self.aliases.insert(gone, keep.clone());
        if let Some(k) = self.people.get_mut(&keep) {
            k.emails.extend(g.emails);
            k.handles.extend(g.handles);
            if words(&g.name) > words(&k.name) {
                k.name = g.name;
            }
        }
        keep
    }
}

/// A full name's key: lower case, its words one space apart, nothing but letters, digits, `'` and `-` in them; None
/// for fewer than two words.
pub fn name_key(name: &str) -> Option<String> {
    let parts: Vec<String> = name
        .split_whitespace()
        .map(|w| {
            w.chars().filter(|c| c.is_alphanumeric() || matches!(c, '\'' | '-')).collect::<String>().to_lowercase()
        })
        .filter(|w| !w.is_empty())
        .collect();
    (parts.len() >= 2).then(|| parts.join(" "))
}

fn words(name: &str) -> usize {
    name.split_whitespace().count()
}

#[cfg(test)]
#[path = "people_tests.rs"]
mod tests;
