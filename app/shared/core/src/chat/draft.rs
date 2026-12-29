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
    let mut out = text.to_owned();
    for name in private {
        loop {
            let (low, find) = (out.to_lowercase(), name.to_lowercase());
            // (A text whose small letters are longer than its large ones can't be cut by its places: kept from the start.)
            if low.len() != out.len() || find.is_empty() {
                break;
            }
            let Some(at) = low.match_indices(&find).map(|(i, _)| i).find(|i| whole_word(&low, *i, find.len())) else {
                break;
            };
            out.replace_range(at..at + find.len(), "…");
        }
    }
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
        let (mut what, why) = (cut(&what, 1_200), cut(&why, 600));
        loop {
            let mut url = url::Url::parse(NEW).map(|mut u| {
                u.query_pairs_mut()
                    .append_pair("template", if self.problem { "bug.yml" } else { "feature.yml" })
                    .append_pair("title", &title)
                    .append_pair("what", &what)
                    .append_pair("why", &why)
                    .append_pair("versions", versions);
                u.to_string()
            });
            if let Ok(u) = &mut url
                && (u.len() <= ADDRESS_MAX || what.is_empty())
            {
                return std::mem::take(u);
            }
            what = cut(&what, what.chars().count() * 3 / 4);
            if what == "…" || url.is_err() {
                what.clear();
            }
        }
    }
}

#[cfg(test)]
#[path = "draft_tests.rs"]
mod tests;
