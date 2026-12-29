//! What an answer says about Margin, held to what's true: a setting named in brackets becomes its real name and its value
//! now; a key or a setting that doesn't exist is taken out; "I closed it" in a turn that changed nothing gets the truth
//! under it. What an AI says of the rest of the world Margin can't check, and doesn't.

use serde_json::{Value, json};

use crate::json::Object;

use super::facts::Facts;

/// An answer's text for the page: the text, with each `[id]`'s name in its place, and what they stand for.
#[derive(Clone, Debug, PartialEq)]
pub struct Checked {
    pub text: String,
    /// `{ id, name, place, now }`, one for each setting named.
    pub settings: Vec<Value>,
    /// Sentences taken out, as something in them doesn't exist.
    pub wrong: Vec<String>,
}

/// The text with its brackets looked up and its untrue sentences gone.
pub fn check(text: &str, facts: &Facts, settings: &Object) -> Checked {
    let mut named: Vec<Value> = Vec::new();
    let mut wrong = Vec::new();
    let mut out = String::with_capacity(text.len());
    for line in text.split_inclusive('\n') {
        for sentence in sentences(line) {
            if facts.all.is_empty() {
                out.push_str(sentence);
                continue;
            }
            let ids = bracketed(sentence);
            let unknown = ids.iter().any(|id| facts.setting(id).is_none());
            let made_up = combos(sentence).iter().any(|k| !facts.has_keys_now(k, settings))
                || places(&with_names(sentence, facts)).iter().any(|p| !is_place(facts, p));
            if unknown || made_up {
                wrong.push(sentence.trim().to_owned());
                // (The line it stood at the end of still ends.)
                if sentence.ends_with('\n') {
                    out.truncate(out.trim_end_matches(' ').len());
                    out.push('\n');
                }
                continue;
            }
            for id in ids {
                if let Some(f) = facts.setting(id)
                    && !named.iter().any(|n| n["id"] == *f.id)
                {
                    named.push(
                        json!({ "id": f.id, "name": f.name, "place": f.place, "now": f.named(f.value(settings)) }),
                    );
                }
            }
            out.push_str(&with_names(sentence, facts));
        }
    }
    Checked { text: out.trim().to_owned(), settings: named, wrong }
}

/// A line's sentences, each with the space after it.
fn sentences(line: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut from = 0;
    let bytes = line.as_bytes();
    for (i, c) in line.char_indices() {
        let next = bytes.get(i + 1).copied().unwrap_or(b' ');
        if matches!(c, '.' | '!' | '?') && (next == b' ' || next == b'\n') {
            let end = (i + 2).min(line.len());
            out.push(&line[from..end]);
            from = end;
        }
    }
    if from < line.len() {
        out.push(&line[from..]);
    }
    out
}

/// `[archiveAfterHours]`: one word of letters in brackets, not a link's (`[words](…)`).
fn bracketed(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = s;
    while let Some(at) = rest.find('[') {
        let Some(end) = rest[at..].find(']').map(|e| at + e) else { break };
        let id = &rest[at + 1..end];
        let link = rest[end + 1..].starts_with('(');
        if !link
            && id.len() > 2
            && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_' | b':'))
            && id.starts_with(|c: char| c.is_ascii_lowercase())
        {
            out.push(id);
        }
        rest = &rest[end + 1..];
    }
    out
}

/// `[archiveAfterHours]` as a person reads it: the setting's name.
pub fn with_names(text: &str, facts: &Facts) -> String {
    bracketed(text).into_iter().fold(text.to_owned(), |out, id| match facts.setting(id) {
        Some(f) => out.replace(&format!("[{id}]"), &f.name),
        None => out,
    })
}

/// The longest id waited for.
const ID_MAX: usize = 48;

/// More of an answer while it's still coming, as the page may show it: a setting's id never stands there, not even half
/// of it. What's held back until it's whole is in `held`.
pub fn pour(held: &mut String, more: &str, facts: &Facts) -> String {
    held.push_str(more);
    let id = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ':');
    let open = held.rfind('[').filter(|at| held.len() - at <= ID_MAX && held[at + 1..].chars().all(id));
    let rest = held.split_off(open.unwrap_or(held.len()));
    with_names(&std::mem::replace(held, rest), facts)
}

/// Combinations of keys: one of ⌃ ⌥ ⇧ ⌘ or more, then the key.
pub(super) fn combos(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut now = String::new();
    for (i, c) in s.char_indices() {
        if "⌃⌥⇧⌘".contains(c) {
            now.push(c);
        } else if !now.is_empty() {
            if !c.is_whitespace() && !matches!(c, ')' | '"') {
                // A comma or full stop can itself be a key. So can Space, written out by Settings.
                if s[i..].starts_with("Space") {
                    now.push_str("Space");
                } else {
                    now.push(c);
                    if c == 'F' {
                        now.extend(s[i + 1..].chars().take(2).take_while(char::is_ascii_digit));
                    }
                }
                out.push(std::mem::take(&mut now));
            } else {
                now.clear();
            }
        }
    }
    out
}

/// What's written as a place in Settings: "Settings › Tabs › …", to the end of its words.
fn places(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    for sign in ["Settings › ", "Settings > "] {
        for (at, _) in s.match_indices(sign) {
            let rest = &s[at + sign.len()..];
            let end = rest.find(['.', ';', ')', '"', '”', '\n']).unwrap_or(rest.len());
            out.push(rest[..end].trim());
        }
    }
    out
}

/// Each part must be on the same route, in order. A heading may be left out. After the last part
/// the answer can go on in ordinary words, as in “Settings › Tabs to change it”.
fn is_place(facts: &Facts, words: &str) -> bool {
    let lower = words.to_lowercase();
    let route: Vec<_> = lower.split(['›', '>']).map(str::trim).collect();
    facts.all.iter().filter(|f| !f.place.is_empty()).any(|f| {
        let mut names = f.place.split('›').skip(1).chain([f.name.as_str()]).map(|p| p.trim().to_lowercase());
        route.iter().enumerate().all(|(i, part)| {
            names.any(|name| {
                !name.is_empty()
                    && (*part == name
                        || (i + 1 == route.len()
                            && part.strip_prefix(&name).is_some_and(|tail| tail.starts_with([' ', ',', ':']))))
            })
        })
    })
}

/// Words that say something was done.
const DONE: &[&str] = &[
    "i closed",
    "i've closed",
    "i have closed",
    "i opened",
    "i've opened",
    "i moved",
    "i've moved",
    "i deleted",
    "i've deleted",
    "i changed",
    "i've changed",
    "i have changed",
    "i set",
    "i've set",
    "i have set",
    "i made",
    "i've made",
    "i created",
    "i've created",
    "i cleared",
    "i've cleared",
    "i renamed",
    "i've renamed",
    "i pinned",
    "i've pinned",
    "i turned",
    "i've turned",
    "all done",
    "it's done",
    "done!",
    "is now set",
    "are now closed",
    "have been closed",
    "has been changed",
    "i've added",
    "i added",
    "i removed",
    "i've removed",
];

/// Whether a text says it did something.
pub fn says_done(text: &str) -> bool {
    let low = text.to_lowercase().replace('’', "'");
    DONE.iter().any(|d| low.match_indices(d).any(|(i, _)| !low[..i].ends_with(|c: char| c.is_alphanumeric())))
        || low.trim() == "done."
}

#[cfg(test)]
#[path = "claims_tests.rs"]
mod tests;
