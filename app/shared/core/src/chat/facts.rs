//! What's true about Margin: its settings, keys, commands, themes, what things are, and what it doesn't have. Made at
//! build from the page's own modules (`dist/app/facts.json`) and handed over at start ([`set`]), so there's no second copy
//! that could be wrong, and nothing an AI says about Margin has to be believed: the lines that fit are looked up and put
//! beside the question ([`Facts::find`]), a setting or a key it names has to be in here.
//!
//! The file: `{ "v": 1, "same": [["archive", "closed"]], "lines": [ … ] }`. `same`: words that mean the same here. A line has
//! an `id`, a `kind`, a `name`, `words` (what else people call it) and a `text`, and by its kind:
//!
//! - `thing`: what something is; `missing`: something Margin doesn't have.
//! - `setting`: `place` ("Settings › Tabs"), `form` (`choice`, `toggle`, `number` with `min` and `max`, `text`, `list`: texts with
//!   commas), `values` (`[{ id, name, value }]`), `default`, and `path` where it's kept when that isn't its id
//!   (`["peek", "size", "width"]`).
//! - `key`: `keys` ("⇧⌘C"), `place`, and for editable shortcuts their `commands` (read from Settings at question time).
//! - `command`, `theme`.
//! - `field` of a theme: `form` (`steps`, `choice`, `color`), `values` (ids alone will do).
//!
//! A line that can't be read is passed over, and a kind that isn't known here.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, RwLock};

use serde_json::Value;

use crate::json::{self, Object};
use crate::page::features::Feature;
use crate::shortcuts::{Os, settings_bindings};

static NOW: RwLock<Option<Arc<Facts>>> = RwLock::new(None);

/// The app's file of it, beside its page.
pub const FILE: &str = "facts.json";

/// The file's bytes as the build wrote them, read; none when they're something else.
pub fn read(file: &[u8]) -> Option<Facts> {
    let v: Value = serde_json::from_slice(file).ok()?;
    let o = v.as_object().filter(|o| o.get("lines").is_some_and(Value::is_array))?;
    Some(Facts::from_json(o))
}

/// The app hands the file over at its start. False (and what was known stays) when it can't be read.
pub fn set(file: &[u8], features: &[Feature]) -> bool {
    let Some(mut facts) = read(file) else { return false };
    facts.add_ons = features.contains(&Feature::AddOns);
    // (A lock whose writer failed still holds what was there.)
    *NOW.write().unwrap_or_else(|e| e.into_inner()) = Some(Arc::new(facts));
    true
}

/// The facts handed over; none yet: empty ones (Margin then says it doesn't know).
pub fn now() -> Arc<Facts> {
    NOW.read().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_default()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Setting,
    Thing,
    Missing,
    Key,
    Command,
    Theme,
    Field,
}

impl Kind {
    fn of(name: &str) -> Option<Kind> {
        Some(match name {
            "setting" => Kind::Setting,
            "thing" => Kind::Thing,
            "missing" => Kind::Missing,
            "key" => Kind::Key,
            "command" => Kind::Command,
            "theme" => Kind::Theme,
            "field" => Kind::Field,
            _ => return None,
        })
    }

    /// Of two lines that fit as well, a setting or a word on what something is says more than a command or a theme.
    fn weight(self) -> f64 {
        match self {
            Kind::Setting | Kind::Thing | Kind::Missing => 1.15,
            Kind::Key => 1.0,
            Kind::Field => 0.9,
            Kind::Command | Kind::Theme => 0.8,
        }
    }
}

/// One line that can be found.
#[derive(Clone, Debug)]
pub struct Fact {
    pub kind: Kind,
    pub id: String,
    pub name: String,
    pub place: String,
    pub help: String,
    pub keys: String,
    commands: Vec<String>,
    themes: Vec<String>,
    key_names: Arc<Object>,
    os: Os,
    /// A setting's or a field's: what it can be.
    pub values: Vec<Choice>,
    pub form: String,
    pub default: Value,
    pub path: Vec<String>,
    pub min: Option<f64>,
    pub max: Option<f64>,
    name_words: Vec<String>,
    other_words: Vec<String>,
    text_words: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Choice {
    pub id: String,
    pub name: String,
    pub value: Value,
}

#[derive(Clone, Debug, Default)]
pub struct Facts {
    pub all: Vec<Fact>,
    /// From the same feature list as the window, never from the file.
    pub(super) add_ons: bool,
    pub(super) recipes: super::looks::Recipes,
    /// How many lines hold a word: a rare one says more.
    held_by: HashMap<String, usize>,
    /// Words that mean the same here, by each of them.
    same: HashMap<String, Vec<String>>,
}

fn text(o: &Object, key: &str) -> String {
    json::string(o.get(key)).unwrap_or("").trim().to_owned()
}

fn choice(v: &Value) -> Option<Choice> {
    if let Some(s) = v.as_str() {
        return Some(Choice { id: s.into(), name: s.into(), value: v.clone() });
    }
    if v.is_number() || v.is_boolean() {
        return Some(Choice { id: v.to_string(), name: v.to_string(), value: v.clone() });
    }
    let o = v.as_object()?;
    let id = json::string(o.get("id"))?.to_owned();
    let name = json::string(o.get("name")).unwrap_or(&id).to_owned();
    let value = o.get("value").cloned().unwrap_or_else(|| id.clone().into());
    Some(Choice { id, name, value })
}

impl Facts {
    pub fn from_json(o: &Object) -> Facts {
        let mut all = Vec::new();
        let os = if text(o, "os") == Os::Windows.page_name() { Os::Windows } else { Os::MacOs };
        let key_names = Arc::new(json::object(o.get("keyNames")).cloned().unwrap_or_default());
        for row in json::array(o.get("lines")).into_iter().flatten().filter_map(Value::as_object) {
            let Some(kind) = Kind::of(&text(row, "kind")) else { continue };
            let id = text(row, "id");
            if id.is_empty() {
                continue;
            }
            let named = text(row, "name");
            let help = text(row, "text");
            let also: Vec<&str> =
                json::array(row.get("words")).into_iter().flatten().filter_map(Value::as_str).collect();
            let values: Vec<Choice> = json::array(row.get("values")).into_iter().flatten().filter_map(choice).collect();
            let place = text(row, "place");
            let mut said = format!("{help} {place}");
            for v in &values {
                said.push(' ');
                said.push_str(&v.name);
            }
            let path: Vec<String> = json::array(row.get("path"))
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect();
            all.push(Fact {
                kind,
                name_words: words(if named.is_empty() { &id } else { &named }),
                other_words: words(&also.join(" ")),
                text_words: words(&said),
                name: if named.is_empty() { id.clone() } else { named },
                place,
                help,
                keys: text(row, "keys"),
                commands: json::array(row.get("commands"))
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .map(str::to_owned)
                    .collect(),
                themes: json::array(row.get("themes"))
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .map(str::to_owned)
                    .collect(),
                key_names: key_names.clone(),
                os,
                form: text(row, "form"),
                default: row.get("default").cloned().unwrap_or(Value::Null),
                path: if path.is_empty() { vec![id.clone()] } else { path },
                min: json::num(row.get("min")),
                max: json::num(row.get("max")),
                values,
                id,
            });
        }
        let mut held_by = HashMap::new();
        for f in &all {
            let mine: HashSet<&String> = f.name_words.iter().chain(&f.other_words).chain(&f.text_words).collect();
            for w in mine {
                *held_by.entry(w.clone()).or_insert(0) += 1;
            }
        }
        let mut same: HashMap<String, Vec<String>> = HashMap::new();
        for group in json::array(o.get("same")).into_iter().flatten().filter_map(Value::as_array) {
            let group: Vec<String> = group.iter().filter_map(Value::as_str).flat_map(words).collect();
            for w in &group {
                same.entry(w.clone()).or_default().extend(group.iter().filter(|g| *g != w).cloned());
            }
        }
        let recipes = o.get("themeRecipes").and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default();
        Facts { all, held_by, same, recipes, add_ons: false }
    }

    pub fn of(&self, kind: Kind) -> impl Iterator<Item = &Fact> {
        self.all.iter().filter(move |f| f.kind == kind)
    }

    pub fn setting(&self, id: &str) -> Option<&Fact> {
        self.of(Kind::Setting).find(|f| f.id == id)
    }

    pub fn field(&self, id: &str) -> Option<&Fact> {
        self.of(Kind::Field).find(|f| f.id == id)
    }

    /// A theme by its id or by its name, however it's written.
    pub fn theme(&self, name: &str) -> Option<&Fact> {
        let asked = squeezed(name);
        self.of(Kind::Theme).find(|f| squeezed(&f.name) == asked || squeezed(&f.id) == asked)
    }

    /// The `most` lines that fit a question best, the best first; none that has nothing to do with it.
    pub fn find(&self, question: &str, most: usize) -> Vec<&Fact> {
        self.find_now(question, most, &Object::new(), "")
    }

    /// A shortcut written out can be the whole question, and may have been changed or turned off.
    pub fn find_now(&self, question: &str, most: usize, settings: &Object, theme: &str) -> Vec<&Fact> {
        let asked = words(question);
        let keys = super::claims::combos(question);
        if asked.is_empty() && keys.is_empty() {
            return Vec::new();
        }
        // The same option may have different limits or choices in different themes. Use the one in the
        // question, otherwise the window's. A made theme has no entry under its own id.
        let lower = question.to_lowercase();
        let selected = self
            .of(Kind::Theme)
            .filter(|t| {
                lower.match_indices(&t.name.to_lowercase()).any(|(i, name)| {
                    !lower[..i].ends_with(char::is_alphanumeric)
                        && !lower[i + name.len()..].starts_with(char::is_alphanumeric)
                })
            })
            .max_by_key(|t| t.name.len())
            .or_else(|| self.theme(theme));
        let mut found: Vec<(f64, usize, &Fact)> = Vec::new();
        for (at, f) in self.all.iter().enumerate().filter(|(_, f)| f.kind != Kind::Field) {
            if !f.themes.is_empty()
                && match selected {
                    Some(t) => !f.themes.contains(&t.id),
                    None => !theme.is_empty(),
                }
            {
                continue;
            }
            let mut score =
                if f.kind == Kind::Key && keys.iter().any(|k| f.matches_key(k, settings)) { 100.0 } else { 0.0 };
            for w in &asked {
                let mut best = self.hit(f, w);
                for other in self.same.get(w).into_iter().flatten() {
                    best = best.max(self.hit(f, other) * 0.8);
                }
                score += best;
            }
            if score > 0.0 {
                // (The question names it whole: "What's a space?" is about spaces, more than about a space's color.)
                // A Settings button's label alone (e.g. “Show” beside every browser) doesn't name the row.
                let button = f.kind == Kind::Thing && !f.place.is_empty();
                if !button && !f.name_words.is_empty() && f.name_words.iter().all(|w| asked.contains(w)) {
                    score *= 1.5;
                }
                // (A long line has more words to be hit by chance.)
                let long = 1.0 + (f.text_words.len() as f64 / 60.0).min(0.5);
                found.push((score * f.kind.weight() / long, at, f));
            }
        }
        found.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        let least = found.first().map_or(0.0, |f| f.0 * 0.25);
        found.into_iter().take_while(|f| f.0 >= least).take(most).map(|f| f.2).collect()
    }

    fn hit(&self, f: &Fact, word: &str) -> f64 {
        let in_list = |list: &[String]| list.iter().any(|w| w == word);
        let place = if in_list(&f.name_words) {
            3.0
        } else if in_list(&f.other_words) {
            2.5
        } else if in_list(&f.text_words) {
            1.0
        } else {
            return 0.0;
        };
        let held = self.held_by.get(word).copied().unwrap_or(1) as f64;
        place * (1.0 + ((self.all.len() as f64 + 1.0) / held).ln())
    }

    /// Whether a combination of keys is one of Margin's or its menus'.
    pub fn has_keys(&self, combo: &str) -> bool {
        self.has_keys_now(combo, &Object::new())
    }

    pub fn has_keys_now(&self, combo: &str, settings: &Object) -> bool {
        self.of(Kind::Key).any(|f| f.matches_key(combo, settings))
    }
}

/// A combination with its marks in one order.
fn combo_of(keys: &str) -> String {
    let (mut marks, rest): (Vec<char>, Vec<char>) = keys.chars().partition(|c| "⌃⌥⇧⌘".contains(*c));
    marks.sort_unstable();
    marks.into_iter().chain(rest).collect::<String>().to_uppercase()
}

impl Fact {
    fn matches_key(&self, combo: &str, settings: &Object) -> bool {
        let asked = combo_of(combo);
        self.current_keys(settings).split_whitespace().any(|k| combo_of(k) == asked)
    }

    fn current_keys(&self, settings: &Object) -> String {
        if self.commands.is_empty() || settings.is_empty() {
            return self.keys.clone();
        }
        // Use the same rules as the keys held by the window, including conflicts, ranges and
        // the defaults when a Mac library comes to Windows.
        let held = settings_bindings(settings, self.os);
        self.commands
            .iter()
            .flat_map(|command| {
                held.iter().filter_map(move |(combo, action)| (action.name() == command).then_some(combo))
            })
            .map(|combo| {
                let code = combo.code();
                let key = self
                    .key_names
                    .get(code)
                    .and_then(Value::as_str)
                    .or_else(|| code.strip_prefix("Key"))
                    .or_else(|| code.strip_prefix("Digit"))
                    .unwrap_or(code);
                combo.to_string().replace(code, key)
            })
            .collect::<Vec<_>>()
            .join(" ")
    }

    /// Its value now in the person's settings, or the default.
    pub fn value<'a>(&'a self, settings: &'a Object) -> &'a Value {
        let mut at: Option<&Value> = None;
        for (i, key) in self.path.iter().enumerate() {
            at = if i == 0 { settings.get(key) } else { at.and_then(Value::as_object).and_then(|o| o.get(key)) };
        }
        at.filter(|v| !v.is_null()).unwrap_or(&self.default)
    }

    /// The name of one of its values, as the person sees it.
    pub fn named(&self, value: &Value) -> String {
        if let Some(c) = self.values.iter().find(|c| c.value == *value || value.as_str() == Some(&c.id)) {
            return c.name.clone();
        }
        match value {
            Value::Bool(on) => if *on { "On" } else { "Off" }.into(),
            Value::String(s) => super::cut(s, 60),
            Value::Null => "not set".into(),
            Value::Array(list) => list.iter().filter_map(Value::as_str).take(12).collect::<Vec<_>>().join(", "),
            other => other.to_string(),
        }
    }

    /// The value a word of the AI's means, as it's kept; none: it isn't one of its values.
    pub fn read(&self, said: &str) -> Option<Value> {
        let said = said.trim();
        let low = said.to_lowercase();
        if let Some(c) = self
            .values
            .iter()
            .find(|c| c.id == said)
            .or_else(|| self.values.iter().find(|c| c.id.to_lowercase() == low || c.name.to_lowercase() == low))
        {
            return Some(c.value.clone());
        }
        match self.form.as_str() {
            "toggle" => match low.as_str() {
                "on" | "true" | "yes" | "1" => Some(true.into()),
                "off" | "false" | "no" | "0" => Some(false.into()),
                _ => None,
            },
            "number" => {
                let n: f64 = low.parse().ok().filter(|n: &f64| n.is_finite())?;
                if self.min.is_some_and(|m| n < m) || self.max.is_some_and(|m| n > m) {
                    return None;
                }
                crate::protocol::number(n)
            }
            "text" => Some(super::cut(said, 500).into()),
            "list" => {
                let rows: Vec<Value> = said
                    .split([',', '\n'])
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .take(100)
                    .map(|s| super::cut(s, 200).into())
                    .collect();
                Some(Value::Array(rows))
            }
            _ => None,
        }
    }

    /// The change of the settings that gives it this value (null: back to its default).
    pub fn patch(&self, value: &Value, settings: &Object) -> Object {
        let mut out = Object::new();
        let Some(first) = self.path.first() else { return out };
        if self.path.len() == 1 {
            out.insert(first.clone(), value.clone());
            return out;
        }
        // (A setting kept inside another: the others in there stay.)
        let mut whole =
            settings.get(first).cloned().filter(Value::is_object).unwrap_or_else(|| Value::Object(Object::new()));
        let mut at = &mut whole;
        for key in &self.path[1..self.path.len() - 1] {
            at = &mut at[key.as_str()];
        }
        if let Some(last) = self.path.last() {
            if value.is_null() {
                if let Some(o) = at.as_object_mut() {
                    o.remove(last);
                }
            } else {
                at[last.as_str()] = value.clone();
            }
        }
        out.insert(first.clone(), whole);
        out
    }

    /// As an AI reads it: one line.
    pub fn line(&self, settings: &Object) -> String {
        let mut parts = vec![self.id.clone()];
        match self.kind {
            Kind::Setting => {
                parts[0] = format!("[{}]", self.id);
                parts.push(format!("{} › {}", self.place, self.name).trim_start_matches(" › ").to_owned());
                let now = self.value(settings);
                let same = if *now == self.default { " (the default)" } else { "" };
                // List entries can be sites, custom addresses or profile names. Only their number is public.
                if !super::steps::off_limits(&self.id) {
                    let said = if self.form == "list" {
                        super::count(now.as_array().map_or(0, Vec::len), "entry", "entries")
                    } else {
                        self.named(now)
                    };
                    parts.push(format!("now: {said}{same}"));
                }
                if self.values.is_empty() {
                    parts.push(match self.form.as_str() {
                        "toggle" => "on, off".into(),
                        "number" => match (self.min, self.max) {
                            (Some(a), Some(b)) => format!("{a} to {b}"),
                            _ => "a number".into(),
                        },
                        "list" => "a list, with commas".into(),
                        _ => "a text".into(),
                    });
                } else {
                    let all: Vec<String> = self
                        .values
                        .iter()
                        .map(|c| if c.id == c.name { c.id.clone() } else { format!("{} {}", c.id, c.name) })
                        .collect();
                    parts.push(all.join(", "));
                }
            }
            Kind::Key => {
                let keys = self.current_keys(settings);
                parts = vec![self.name.clone(), if keys.is_empty() { "no key".into() } else { keys }];
                if !self.place.is_empty() {
                    parts.push(self.place.clone());
                }
            }
            Kind::Missing => parts = vec![format!("Doesn't have: {}", self.name)],
            Kind::Command => parts = vec![format!("Command: {}", self.name)],
            Kind::Theme => parts = vec![format!("Theme: {}", self.name)],
            Kind::Thing | Kind::Field => parts = vec![self.name.clone()],
        }
        if !self.help.is_empty() {
            parts.push(self.help.clone());
        }
        super::cut(&parts.join(" | "), 600)
    }
}

/// Letters and digits only, small: two ways of writing one name are the same.
pub fn squeezed(name: &str) -> String {
    name.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

/// Words that say nothing about what's asked.
const SMALL: &[&str] = &[
    "a", "about", "all", "also", "am", "an", "and", "any", "are", "as", "at", "be", "been", "but", "by", "can",
    "could", "did", "do", "does", "doing", "don", "for", "from", "get", "go", "got", "had", "has", "have", "how", "i",
    "if", "in", "into", "is", "it", "its", "just", "let", "like", "make", "margin", "me", "my", "no", "not", "of",
    "on", "or", "our", "please", "possible", "put", "set", "should", "so", "some", "that", "the", "their", "them",
    "then", "there", "these", "they", "thing", "this", "to", "too", "up", "use", "want", "was", "way", "we", "what",
    "when", "where", "which", "who", "why", "will", "with", "work", "would", "you", "your",
];

/// A text's words that count, cut to their stem.
pub fn words(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut spaced = String::with_capacity(text.len() + 8);
    let mut last = ' ';
    for c in text.chars() {
        // (`archiveAfterHours` is three words.)
        if c.is_uppercase() && last.is_lowercase() {
            spaced.push(' ');
        }
        // (An apostrophe is part of its word: "don't" is a small one.)
        if c != '\'' && c != '’' {
            spaced.push(c);
        }
        last = c;
    }
    for w in spaced.to_lowercase().split(|c: char| !c.is_alphanumeric()) {
        if w.len() < 2
            || SMALL.contains(&w)
            || matches!(w, "dont" | "doesnt" | "cant" | "isnt" | "wont" | "im" | "ive" | "whats")
        {
            continue;
        }
        let w = stem(w);
        if !out.contains(&w) {
            out.push(w);
        }
    }
    out
}

/// A rough English stem: enough that "tabs", "tabbed" and "tab" are one.
fn stem(word: &str) -> String {
    let mut w = word;
    for (end, least) in [
        ("ings", 4),
        ("ing", 4),
        ("ies", 3),
        ("ied", 3),
        ("edly", 4),
        ("ed", 4),
        ("es", 4),
        ("ly", 4),
        ("s", 3),
        ("er", 5),
    ] {
        if let Some(cut) = w.strip_suffix(end)
            && cut.len() >= least - 1
            && !(end == "s" && cut.ends_with(['s', 'u', 'i']))
        {
            if end.starts_with("ie") {
                return format!("{cut}y");
            }
            w = cut;
            break;
        }
    }
    // ("pinned" → "pinn" → "pin", "archive" → "archiv": both ends of a pair come out the same.)
    let mut out = w.to_owned();
    let b = out.as_bytes();
    let twice =
        b.len() > 3 && b[b.len() - 1] == b[b.len() - 2] && b.is_ascii() && !matches!(b[b.len() - 1], b's' | b'l');
    if twice || (out.len() > 4 && out.ends_with('e')) {
        out.pop();
    }
    out
}

#[cfg(test)]
#[path = "facts_tests.rs"]
mod tests;
