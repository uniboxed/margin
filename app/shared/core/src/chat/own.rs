//! Wishes Margin understands by itself, whole and word for word: the names of small changes to a theme ("bigger text",
//! "less blue"), "undo", "back to the original". They cost no question to an AI, work with none, and the same names are
//! the list Apple's small model picks from ([`super::wire::apple`]). A wish with one word more goes to the AI.

use serde_json::{Value, json};

use crate::json::Object;

use super::facts::Facts;

/// What a small change does to one of the theme's fields.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum To {
    By(i64),
    Is(&'static str),
}

/// A small change by its name, and other ways of saying it.
pub struct Small {
    pub name: &'static str,
    also: &'static [&'static str],
    fields: &'static [(&'static str, To)],
}

const fn small(name: &'static str, also: &'static [&'static str], fields: &'static [(&'static str, To)]) -> Small {
    Small { name, also, fields }
}

/// The small changes, by the names people use. One is offered only when this version's themes have its field and value.
pub const SMALL: &[Small] = &[
    small(
        "larger text",
        &[
            "bigger text",
            "text larger",
            "text bigger",
            "bigger letters",
            "larger letters",
            "larger font",
            "bigger font",
        ],
        &[("text", To::By(1))],
    ),
    small("much larger text", &["much bigger text", "text much larger"], &[("text", To::By(2))]),
    small("smaller text", &["text smaller", "smaller letters", "smaller font"], &[("text", To::By(-1))]),
    small(
        "higher rows",
        &[
            "bigger rows",
            "taller rows",
            "larger rows",
            "rows higher",
            "rows bigger",
            "more space between tabs",
            "roomier",
        ],
        &[("rows", To::By(1))],
    ),
    small(
        "lower rows",
        &["smaller rows", "tighter rows", "compact rows", "less space between tabs", "more compact", "compact"],
        &[("rows", To::By(-1))],
    ),
    small(
        "rounder corners",
        &["more rounded corners", "rounder", "corners rounder", "round corners"],
        &[("corners", To::By(1))],
    ),
    small("sharper corners", &["less rounded corners", "corners sharper", "less round"], &[("corners", To::By(-1))]),
    small("square corners", &["no round corners", "no rounded corners"], &[("corners", To::Is("square"))]),
    small("warmer colors", &["warmer", "colors warmer"], &[("warmth", To::By(1))]),
    small("cooler colors", &["cooler", "colder colors", "colors cooler"], &[("warmth", To::By(-1))]),
    small(
        "softer colors",
        &["calmer colors", "calmer", "softer", "less colorful", "paler colors", "colors softer"],
        &[("strength", To::By(-1))],
    ),
    small(
        "stronger colors",
        &["brighter colors", "more colorful", "colors stronger", "bolder colors"],
        &[("strength", To::By(1))],
    ),
    small("darker", &["darker background", "a darker background"], &[("depth", To::By(1))]),
    small("lighter", &["lighter background", "brighter", "a lighter background"], &[("depth", To::By(-1))]),
    small("always dark", &["dark", "dark mode"], &[("light", To::Is("dark"))]),
    small("always light", &["light mode"], &[("light", To::Is("light"))]),
    small(
        "light by day, dark at night",
        &["automatic", "follow the system", "as the mac does"],
        &[("light", To::Is("auto"))],
    ),
    small("less red", &[], &[("less", To::Is("red"))]),
    small("less orange", &[], &[("less", To::Is("orange"))]),
    small("less yellow", &[], &[("less", To::Is("yellow"))]),
    small("less green", &[], &[("less", To::Is("green"))]),
    small("less blue", &[], &[("less", To::Is("blue"))]),
    small("less purple", &[], &[("less", To::Is("purple"))]),
    small("less pink", &[], &[("less", To::Is("pink"))]),
    small("rounded letters", &["rounded font", "rounded text"], &[("font", To::Is("rounded"))]),
    small(
        "letters with serifs",
        &["serif font", "serif", "serif letters", "letters like a book"],
        &[("font", To::Is("serif"))],
    ),
    small(
        "letters like code",
        &["monospace font", "mono font", "monospace", "mono", "typewriter font"],
        &[("font", To::Is("mono"))],
    ),
    small("plain letters", &["system font", "plain font", "normal font"], &[("font", To::Is("system"))]),
    small("the theme's own letters", &["its own font", "original font"], &[("font", To::Is("own"))]),
    small("more shadow", &["deeper shadow", "shadow deeper"], &[("shadow", To::By(1))]),
    small("less shadow", &["softer shadow"], &[("shadow", To::By(-1))]),
    small("no shadow", &["no shadows", "without shadow"], &[("shadow", To::Is("none"))]),
    small("dots in the background", &["dots", "a dotted background"], &[("pattern", To::Is("dots"))]),
    small("a grid in the background", &["grid", "a grid"], &[("pattern", To::Is("grid"))]),
    small("stripes in the background", &["stripes", "striped background"], &[("pattern", To::Is("stripes"))]),
    small("grain in the background", &["grain", "like paper"], &[("pattern", To::Is("grain"))]),
    small("no pattern", &["plain background", "without a pattern"], &[("pattern", To::Is("none"))]),
    small("the tab in front filled", &["fill the active tab"], &[("front", To::Is("fill"))]),
    small("the tab in front with a bar", &["a bar at the active tab"], &[("front", To::Is("bar"))]),
    small("the tab in front outlined", &["outline the active tab"], &[("front", To::Is("outline"))]),
    small("the tab in front underlined", &["underline the active tab"], &[("front", To::Is("underline"))]),
    small("the tab in front like a card", &["the active tab as a card"], &[("front", To::Is("card"))]),
    small("the tab in front in the accent color", &["the active tab in color"], &[("front", To::Is("accent"))]),
];

impl Small {
    /// Its fields as a `change_theme` has them.
    pub fn step(&self) -> Object {
        let mut o = Object::new();
        o.insert("do".into(), "change_theme".into());
        for (field, to) in self.fields {
            let value = match to {
                To::By(n) => Value::from(*n),
                To::Is(word) => Value::from(*word),
            };
            o.insert((*field).to_owned(), value);
        }
        o
    }

    /// The themes here have what it changes.
    pub fn is_here(&self, facts: &Facts) -> bool {
        self.fields.iter().all(|(field, to)| {
            facts.field(field).is_some_and(|f| match to {
                To::By(_) => f.form == "steps",
                To::Is(word) => f.values.iter().any(|v| v.id == *word),
            })
        })
    }
}

/// Words around a wish that change nothing of it.
const AROUND: &[&str] = &[
    "can you make the",
    "can you make it",
    "could you make the",
    "could you make it",
    "make everything",
    "make the",
    "make it",
    "make my",
    "give me the",
    "give me",
    "i want the",
    "i want",
    "i'd like",
    "with the",
    "with",
    "please",
    "a little bit",
    "a little",
    "a bit",
    "slightly",
    "now",
    "the",
    "some",
    "it",
];

fn bare(wish: &str) -> String {
    let mut w: String = wish.to_lowercase().replace('’', "'").trim().trim_end_matches(['.', '!', '?', ' ']).to_owned();
    loop {
        let before = w.clone();
        for word in AROUND {
            if let Some(rest) = w.strip_prefix(word).filter(|r| r.starts_with(' ')) {
                w = rest.trim_matches([' ', ',']).to_owned();
            }
            if let Some(rest) = w.strip_suffix(word).filter(|r| r.ends_with(' ')) {
                w = rest.trim_matches([' ', ',']).to_owned();
            }
        }
        if w == before {
            return w;
        }
    }
}

/// One small change by its whole name.
fn named<'a>(wish: &str, facts: &Facts) -> Option<&'a Small> {
    // (Its own names first, as they stand, before anything is taken off a wish.)
    let (as_said, bare) = (wish.trim().to_lowercase(), bare(wish));
    let is = |s: &Small, w: &str| {
        std::iter::once(&s.name).chain(s.also).any(|name| *name == w || name.strip_prefix("the ") == Some(w))
    };
    // ("rows bigger" and "text larger" are names; "the text a bit larger" leaves its middle.)
    let joined = bare.replace(" a bit ", " ").replace(" a little ", " ").replace(" slightly ", " ");
    SMALL.iter().find(|s| is(s, &as_said) || is(s, &bare) || is(s, &joined)).filter(|s| s.is_here(facts))
}

/// The steps of a wish that is, whole, one or a few names; none: it's for an AI.
pub fn understood(wish: &str, facts: &Facts) -> Option<Vec<Object>> {
    let w = bare(wish);
    if w.is_empty() || w.chars().count() > 120 {
        return None;
    }
    let object = |v: Value| v.as_object().cloned().unwrap_or_default();
    match w.as_str() {
        "undo" | "undo that" | "undo this" | "take that back" | "take it back" | "undo it" => {
            return Some(vec![object(json!({ "do": "undo" }))]);
        }
        "original"
        | "back to original"
        | "back to the original"
        | "original theme"
        | "back to the original theme"
        | "reset the theme"
        | "reset theme" => {
            return Some(vec![object(json!({ "do": "take_back", "changes": ["all"] }))]);
        }
        _ => {}
    }
    if let Some(one) = named(wish, facts) {
        return Some(vec![one.step()]);
    }
    if let Some(name) = facts.recipes.named(wish) {
        return Some(vec![object(json!({ "do": "make_theme", "name": name }))]);
    }
    // (Several names, one after another: one change, as it's one wish. Two for the same field aren't one.)
    let parts: Vec<&str> =
        w.split([',', ';']).flat_map(|p| p.split(" and ")).map(str::trim).filter(|p| !p.is_empty()).collect();
    if !(2..=5).contains(&parts.len()) {
        return None;
    }
    let mut all = Object::new();
    for part in parts {
        for (key, value) in named(part, facts)?.step() {
            if key != "do" && all.contains_key(&key) {
                return None;
            }
            all.insert(key, value);
        }
    }
    Some(vec![all])
}

#[cfg(test)]
#[path = "own_tests.rs"]
mod tests;
