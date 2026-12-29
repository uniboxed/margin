//! A wish or a problem for Margin's makers: the page on GitHub the person sends it from, filled in. Margin opens the page
//! and nothing else: it's the person who sends it. The AI words it, so everything of the person's is taken out of it first:
//! the titles, sites and names of what's open, mail addresses, addresses, folders of this Mac.

use std::collections::BTreeSet;

use crate::library::state::LibState;

use super::cut;
use super::state_text::{is_mail, site};

/// The longest address GitHub and every browser take.
const ADDRESS_MAX: usize = 5_500;
const ISSUES: &str = "https://github.com/uniboxed/margin/issues";
const NEW: &str = "https://github.com/uniboxed/margin/issues/new";

/// A draft, before the person changed anything about it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Draft {
    /// It's a problem, not a wish.
    pub problem: bool,
    pub title: String,
    pub what: String,
    pub why: String,
}

/// The names of the person's own that may not stand in it: titles, sites, spaces, folders.
pub fn private(state: &LibState) -> Vec<String> {
    let mut all: BTreeSet<String> = BTreeSet::new();
    // (Its own names of things, "Settings", "Arcadia", and a word everybody uses aren't anybody's.)
    let mut add = |s: &str| {
        let s = s.trim();
        if s.chars().count() >= 4 && !COMMON.contains(&s.to_lowercase().as_str()) {
            all.insert(s.to_owned());
        }
    };
    for s in state.spaces.iter() {
        add(&s.name);
    }
    for f in state.folders.iter() {
        add(&f.name);
    }
    for title in state
        .kept
        .values()
        .filter_map(|k| k.custom_title.as_deref())
        .chain(state.pins.iter().filter_map(|p| p.custom_title.as_deref()))
        .chain(state.favorites.iter().filter_map(|f| f.custom_title.as_deref()))
    {
        add(title);
    }
    for (title, url) in state
        .kept
        .values()
        .map(|k| (&k.title, &k.url))
        .chain(state.pins.iter().map(|p| (&p.title, &p.url)))
        .chain(state.favorites.iter().map(|f| (&f.title, &f.url)))
        .chain(state.archive.iter().take(2_000).map(|a| (&a.title, &a.url)))
    {
        add(title);
        add(&site(url));
    }
    let mut all: Vec<String> = all.into_iter().collect();
    // (The longest first, so a name inside another doesn't leave its rest.)
    all.sort_by_key(|s| std::cmp::Reverse(s.len()));
    all
}

const COMMON: &[&str] = &[
    "home", "work", "tabs", "settings", "themes", "brief", "margin", "folder", "space", "personal", "school", "news",
    "music", "mail", "new tab", "untitled",
];

/// A text with everything of the person's taken out.
pub fn clean(text: &str, private: &[String]) -> String {
    // Keep the original byte positions. Lowercasing one letter can change the length of the whole line.
    let lower = |c: char| if c == 'İ' { 'i' } else { c };
    let mut low = String::new();
    let mut positions = Vec::new();
    for (i, c) in text.char_indices() {
        positions.push((low.len(), i));
        low.extend(lower(c).to_lowercase());
    }
    positions.push((low.len(), text.len()));
    let original = |at| positions.binary_search_by_key(&at, |p| p.0).ok().map(|n| positions[n].1);
    let mut ranges = vec![];
    for name in private.iter().filter(|s| !s.is_empty()) {
        let find: String = name.chars().map(lower).flat_map(char::to_lowercase).collect();
        for (at, _) in low.match_indices(&find) {
            if whole_word(&low, at, find.len())
                && let (Some(start), Some(end)) = (original(at), original(at + find.len()))
            {
                ranges.push((start, end));
            }
        }
    }
    ranges.sort_unstable();
    let mut out = String::new();
    let mut from = 0;
    for (start, end) in ranges {
        if start >= from {
            out.push_str(&text[from..start]);
            out.push('…');
        }
        from = from.max(end);
    }
    out.push_str(&text[from..]);
    out.split_inclusive(char::is_whitespace)
        .map(|w| {
            let bare = w.trim();
            let of_a_mac = bare.contains("/Users/") || bare.contains(":\\Users\\") || bare.starts_with("~/");
            if is_mail(bare) || bare.contains("://") || of_a_mac { w.replace(bare, "…") } else { w.to_owned() }
        })
        .collect::<String>()
        .trim()
        .to_owned()
}

fn whole_word(text: &str, at: usize, long: usize) -> bool {
    let before = text[..at].chars().next_back().is_none_or(|c| !c.is_alphanumeric());
    before && text[at + long..].chars().next().is_none_or(|c| !c.is_alphanumeric())
}

impl Draft {
    /// The page that says whether somebody asked for it already: a search for its title.
    pub fn search(&self, private: &[String]) -> String {
        let title = cut(&clean(&self.title, private), 80);
        url::Url::parse_with_params(ISSUES, [("q", format!("is:issue {title}"))])
            .map(String::from)
            .unwrap_or_else(|_| ISSUES.into())
    }

    /// The page, filled in, and never longer than it may be: the long text is cut, never the title.
    pub fn address(&self, private: &[String], versions: &str) -> String {
        let (title, what, why) =
            (cut(&clean(&self.title, private), 80), clean(&self.what, private), clean(&self.why, private));
        let (mut what, mut why) = (cut(&what, 1_200), cut(&why, 600));
        let versions = cut(versions, 120);
        loop {
            let Ok(mut url) = url::Url::parse(NEW) else { return ISSUES.into() };
            url.query_pairs_mut()
                .append_pair("template", if self.problem { "bug.yml" } else { "feature.yml" })
                .append_pair("title", &title)
                .append_pair("what", &what)
                .append_pair(if self.problem { "steps" } else { "why" }, &why)
                .append_pair("versions", &versions);
            if url.as_str().len() <= ADDRESS_MAX {
                return url.into();
            }
            if what.is_empty() && why.is_empty() {
                return NEW.into();
            }
            // Either field alone may be too long after encoding.
            let longer = if what.len() >= why.len() { &mut what } else { &mut why };
            *longer = cut(longer, longer.chars().count() * 3 / 4);
            if longer == "…" {
                longer.clear();
            }
        }
    }
}

#[cfg(test)]
#[path = "draft_tests.rs"]
mod tests;
