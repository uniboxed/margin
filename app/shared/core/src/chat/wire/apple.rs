//! The system's own model on this Mac. It has little room and does one thing at a time well, so it isn't given the
//! instructions and the block: it gets short forms with closed lists, held by the system so they can't come out wrong,
//! one after another, and Margin writes the block for it. From there on nothing knows who answered.

use std::sync::Arc;

use serde_json::{Value, json};

use super::{Heard, Launch, Out, Question, Setup, Trouble, Wire};
use crate::brief::ai::schema::check;
use crate::chat::carry::COLORS;
use crate::chat::facts::Facts;
use crate::chat::own::SMALL;
use crate::json::{self, Object};

const SMALL_CHANGE: &str = "a small change to colors, text, corners or spacing";
const WHOLE_LOOK: &str = "a whole new look: a mood, a place, a style, a film, a brand";
const TAKE_BACK: &str = "take back an earlier change to the look";
const OTHER: &str = "something else";

/// What else it can do, a form each.
const DOES: [&str; 7] = [
    QUESTION,
    "open a website or search the web",
    "close tabs now",
    "go to a tab that is open",
    "make a space",
    HOW_IT_WORKS,
    "none of these",
];
const QUESTION: &str = "a question to answer";
const HOW_IT_WORKS: &str = "change how the app works: where the sidebar is, when tabs close, which browser";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum At {
    Rest,
    Kind,
    Pick,
    Fits,
    Make,
    Back,
    Which,
    Answer,
    Open,
    Close,
    Go,
    Space,
    Setting,
}

pub struct Apple {
    setup: Setup,
    facts: Arc<Facts>,
    q: Question,
    at: At,
    /// The form asked, to check the answer against.
    form: Value,
    /// A change picked, until it's said to fit.
    picked: Object,
}

impl Apple {
    pub fn new(setup: Setup) -> Apple {
        let facts = crate::chat::facts::now();
        Apple { setup, facts, q: Question::default(), at: At::Rest, form: Value::Null, picked: Object::new() }
    }

    #[cfg(test)]
    pub fn with(setup: Setup, facts: Arc<Facts>) -> Apple {
        Apple { facts, ..Apple::new(setup) }
    }

    fn form(&mut self, at: At, system: &str, prompt: String, fields: Vec<(&str, Value)>) -> Out {
        let required: Vec<&str> = fields.iter().map(|(k, _)| *k).collect();
        let properties: Object = fields.iter().map(|(k, v)| ((*k).to_owned(), v.clone())).collect();
        self.at = at;
        self.form =
            json!({ "type": "object", "properties": properties, "required": required, "additionalProperties": false });
        Out::Apple(json!({ "system": system, "prompt": prompt, "schema": self.form }))
    }

    fn wish(&self) -> String {
        // (A long wish leaves no room for the answer.)
        crate::chat::cut(&self.q.wish, 600)
    }

    fn values(&self, field: &str) -> Vec<String> {
        self.facts.field(field).map_or_else(Vec::new, |f| f.values.iter().map(|c| c.id.clone()).collect())
    }

    fn names(&self) -> Vec<&'static str> {
        let mut all: Vec<&str> = SMALL.iter().filter(|s| s.is_here(&self.facts)).map(|s| s.name).collect();
        all.push(OTHER);
        all
    }

    fn pick(&mut self) -> Out {
        let names = self.names();
        let list = json!({ "type": "array", "maxItems": 6, "description": "what the person asks for, no others", "items": { "type": "string", "enum": names } });
        let wish = self.wish();
        self.form(
            At::Pick,
            "A person says how a Mac app with tabs in a sidebar should look different. Pick the changes they ask for from the list. Pick as few as possible: one is often enough.",
            wish,
            vec![("changes", list)],
        )
    }

    fn make(&mut self) -> Out {
        let colors: Vec<&str> = COLORS.iter().map(|(n, _)| *n).collect();
        let one = |words: Vec<String>, about: &str| json!({ "type": "string", "enum": words, "description": about });
        let owned = |l: &[&str]| l.iter().map(|s| (*s).to_owned()).collect::<Vec<String>>();
        // (Only what's drawn in this version is in the lists.)
        let only = |field: &str, pairs: &[(&str, &str)]| -> Vec<String> {
            let here = self.values(field);
            pairs.iter().filter(|(_, v)| here.iter().any(|h| h == v)).map(|(w, _)| (*w).to_owned()).collect()
        };
        let mut fields = vec![
            (
                "scene",
                json!({ "type": "string", "maxLength": 300, "description": "one sentence: what this looks like, its light, its materials and its two or three main colors" }),
            ),
            ("ground", one(owned(&colors), "the largest color of that scene")),
            (
                "accent",
                one(owned(&colors), "the color in that scene that stands out most, for buttons; never the largest one"),
            ),
            (
                "light",
                one(
                    owned(&["light by day, dark at night", "always light", "always dark"]),
                    "always dark only for a night, a film, a dark room",
                ),
            ),
        ];
        for (name, field, pairs, about) in [
            ("font", "font", FONTS, "its lettering"),
            ("corners", "corners", CORNERS, "its corners"),
            ("room", "rows", ROOMS, "how much space there is"),
        ] {
            let words = only(field, pairs);
            if words.len() > 1 {
                fields.push((name, one(words, about)));
            }
        }
        for &(name, about) in DETAILS {
            let mut words = self.values(name);
            if words.len() > 1 {
                if name != "pattern" {
                    words.insert(0, "any".into());
                }
                fields.push((name, one(words, about)));
            }
        }
        fields.push(("name", json!({ "type": "string", "maxLength": 40, "description": "a name of two or three words, without any brand or person" })));
        let prompt = format!("The person says: \"{}\"", self.wish());
        self.form(
            At::Make,
            "You design how a Mac app looks: a window with a sidebar of tabs beside web pages. A person names a mood, a place, a thing or a style. First picture it, then fill in the form so the app feels like it.",
            prompt,
            fields,
        )
    }

    fn back(&mut self) -> Out {
        let mut names: Vec<String> = self.q.changes.iter().map(|(_, n)| n.clone()).collect();
        names.dedup();
        names.push("none of these".into());
        let list = json!({ "type": "array", "maxItems": 12, "items": { "type": "string", "enum": names } });
        let wish = self.wish();
        self.form(
            At::Back,
            "A person wants some changes to a theme taken back. Say which ones.",
            wish,
            vec![("changes", list)],
        )
    }

    fn which(&mut self) -> Out {
        let app = self.setup.app.clone();
        let wish = self.wish();
        self.form(
            At::Which,
            &format!(
                "A person types a wish to {app}, a Mac app with their tabs in a sidebar. Say what kind of wish it is."
            ),
            wish,
            vec![("kind", json!({ "type": "string", "enum": DOES }))],
        )
    }

    /// The facts a question found, without the command bar's own names where anything else says it too.
    fn told(&self) -> Vec<&String> {
        let better: Vec<&String> = self.q.lines.iter().filter(|l| !l.starts_with(COMMAND)).collect();
        if better.is_empty() { self.q.lines.iter().collect() } else { better }
    }

    /// It picks the facts that answer, and Margin says them: what it writes by itself about an app isn't to be relied on.
    fn answer(&mut self) -> Out {
        let lines = self.told();
        let mut names: Vec<String> = (1..=lines.len()).map(|n| format!("line {n}")).collect();
        let text: Vec<String> =
            lines.iter().zip(&names).map(|(l, n)| format!("{n}: {}", crate::chat::cut(l, 240))).collect();
        names.push(NO_LINE.into());
        let prompt = format!("{}\n\nThe question: {}", text.join("\n"), self.wish());
        let app = self.setup.app.clone();
        let one = json!({ "type": "string", "enum": names });
        self.form(
            At::Answer,
            &format!("A person asks about {app}, a Mac app. Pick the line that answers the question best. Pick a second line only if it adds what to press or where to go. If no line answers it, pick none."),
            prompt,
            vec![("best", one.clone()), ("second", one)],
        )
    }

    /// The ids in the state's lines that begin so.
    fn ids(&self, signs: &[char]) -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        for word in self.q.state.split(|c: char| !c.is_alphanumeric()) {
            let mut chars = word.chars();
            let first = chars.next().is_some_and(|c| signs.contains(&c));
            if first && word.len() > 1 && chars.all(|c| c.is_ascii_digit()) && !out.iter().any(|o| o == word) {
                out.push(word.to_owned());
            }
        }
        out.truncate(24);
        out
    }

    fn tabs(&mut self, at: At) -> Option<Out> {
        let ids = self.ids(&['t', 'p', 'v']);
        if ids.is_empty() {
            return None;
        }
        let most = if at == At::Go { 1 } else { 12 };
        let list = json!({ "type": "array", "maxItems": most, "items": { "type": "string", "enum": ids } });
        let prompt = format!("{}\n\nThe person says: {}", self.q.state, self.wish());
        let ask = if at == At::Go {
            "Say which tab the person wants to go to."
        } else {
            "Say which tabs the person wants closed. Only the ones they mean."
        };
        Some(self.form(at, ask, prompt, vec![("ids", list)]))
    }

    fn setting(&mut self) -> Option<Out> {
        let ids: Vec<String> = self
            .q
            .lines
            .iter()
            .filter_map(|l| l.strip_prefix('['))
            .filter_map(|l| l.split_once(']'))
            .map(|(id, _)| id.to_owned())
            .collect();
        if ids.is_empty() {
            return None;
        }
        let prompt = format!("{}\n\nThe person says: {}", self.q.lines.join("\n"), self.wish());
        Some(self.form(
            At::Setting,
            "Say which setting the person wants changed, and to which of its values.",
            prompt,
            vec![
                ("setting", json!({ "type": "string", "enum": ids })),
                ("value", json!({ "type": "string", "maxLength": 60, "description": "one of the values in its line" })),
            ],
        ))
    }

    /// The step, as a block, and the answer's end.
    fn step(&mut self, step: Object) -> Vec<Heard> {
        self.at = At::Rest;
        vec![Heard::Words(format!("{}\n{}\n```", self.setup.opening, Value::Object(step))), Heard::Finished]
    }

    fn say(&mut self, words: &str) -> Vec<Heard> {
        self.at = At::Rest;
        vec![Heard::Words(words.to_owned()), Heard::Finished]
    }

    /// The form of one of the things it does ([`DOES`]).
    fn does(&mut self, kind: &str, out: &mut Vec<Out>) -> Vec<Heard> {
        let next = match DOES.iter().position(|d| *d == kind) {
            Some(0) => (!self.q.lines.is_empty()).then(|| self.answer()),
            Some(1) => {
                let wish = self.wish();
                Some(self.form(
                    At::Open,
                    "Say what to open: a web address the person wrote, or the words to search the web for.",
                    wish,
                    vec![("what", json!({ "type": "string", "maxLength": 300 }))],
                ))
            }
            Some(2) => self.tabs(At::Close),
            Some(3) => self.tabs(At::Go),
            Some(4) => {
                let wish = self.wish();
                Some(self.form(
                    At::Space,
                    "A space holds tabs that belong together. Give the one the person wants a short name and a color that fits.",
                    wish,
                    vec![
                        ("name", json!({ "type": "string", "maxLength": 40 })),
                        ("color", json!({ "type": "string", "enum": ["purple", "blue", "green", "yellow", "orange", "red", "pink", "gray"] })),
                    ],
                ))
            }
            Some(5) => self.setting(),
            _ => None,
        };
        match next {
            Some(form) => {
                out.push(form);
                vec![]
            }
            None => self.cant(),
        }
    }

    fn cant(&mut self) -> Vec<Heard> {
        self.say("That's more than the AI on this Mac can do. Another AI could.")
    }
}

const NO_LINE: &str = "none";
const COMMAND: &str = "Command: ";

/// A fact's line ([`super::super::facts::Fact::line`]) as words for the person.
fn plain(line: &str, app: &str) -> String {
    let parts: Vec<&str> = line.split(" | ").map(str::trim).filter(|p| !p.is_empty()).collect();
    let (first, rest) = parts.split_first().map_or(("", &[][..]), |(f, r)| (*f, r));
    let last = rest.last().copied().unwrap_or("");
    let end = |s: String| if s.ends_with(['.', '!', '?']) { s } else { format!("{s}.") };
    if let Some(name) = first.strip_prefix("Doesn't have: ") {
        return [end(format!("{app} doesn't have this: {name}")), last.to_owned()].join(" ").trim().to_owned();
    }
    if let Some(name) = first.strip_prefix(COMMAND) {
        return format!("Type \u{201c}{name}\u{201d} in the command bar.");
    }
    if first.starts_with('[') {
        let place = rest.first().copied().unwrap_or("");
        let now = rest.iter().find_map(|p| p.strip_prefix("now: ")).map(|n| n.replace(" (the default)", ""));
        // (Its values come before its help; a help that only repeats its name says nothing.)
        let help = if rest.len() > 3 && !place.ends_with(last) { last } else { "" };
        let is = now.map_or_else(String::new, |n| format!(" It's now: {n}."));
        return format!("{}{is} {help}", end(place.to_owned())).trim().to_owned();
    }
    end(format!("{first}: {}", rest.join(". ").replace(".. ", ". "))).trim().to_owned()
}

/// Whether a wish is plainly a question, by its first words. ("Can you …", "could you …" ask for something to be done.)
/// Other languages, and a question said another way: the model says.
fn asks(wish: &str) -> bool {
    let low = wish.trim().to_lowercase().replace('\u{2019}', "'");
    let mut words = low.split_whitespace();
    let (first, second) = (words.next().unwrap_or(""), words.next().unwrap_or(""));
    match first.split('\'').next().unwrap_or("") {
        "how" => second != "about",
        "why" | "where" | "when" | "which" | "who" => !second.is_empty(),
        "what" => !matches!(second, "" | "about" | "if"),
        "is" | "are" | "does" | "do" | "did" | "has" => low.ends_with('?'),
        "can" | "could" | "will" | "would" => low.ends_with('?') && second != "you",
        _ => false,
    }
}

/// Whether a wish begins by saying what should not happen: then nothing is closed for it.
fn never(wish: &str) -> bool {
    let low = wish.trim().to_lowercase().replace('\u{2019}', "'");
    ["never ", "don't ", "do not ", "stop "].iter().any(|w| low.starts_with(w))
}

const FONTS: &[(&str, &str)] = &[
    ("plain", "system"),
    ("rounded", "rounded"),
    ("serif", "serif"),
    ("typewriter", "typewriter"),
    ("handwritten", "handwritten"),
    ("mono", "mono"),
    ("condensed", "condensed"),
    ("pixel", "pixel"),
    ("geometric", "geometric"),
];
const CORNERS: &[(&str, &str)] =
    &[("square", "square"), ("slightly round", "less"), ("round", "normal"), ("very round", "more")];
const ROOMS: &[(&str, &str)] = &[("tight", "compact"), ("normal", "normal"), ("roomy", "roomy")];
// The model can leave details to the theme maker. The available choices come straight from the field table.
const DETAILS: &[(&str, &str)] = &[
    ("pattern", "a quiet pattern on the background"),
    ("tabs", "the shape of the tabs, or any to go with the pattern"),
    ("favorites", "the shape of favorite sites, or any to go with the scene"),
    ("foot", "a picture at the foot of the sidebar, or any to go with the scene"),
    ("front", "a mark on the tab in front, or any to go with the scene"),
];

fn word<'a>(pairs: &[(&str, &'a str)], said: Option<&Value>) -> Option<&'a str> {
    let said = json::string(said)?;
    pairs.iter().find(|(w, _)| *w == said).map(|(_, v)| *v)
}

impl Wire for Apple {
    fn launch(&self) -> Option<Launch> {
        None
    }

    fn begin(&mut self) -> Vec<Out> {
        vec![]
    }

    fn ask(&mut self, q: &Question) -> Vec<Out> {
        // (What came of its own step isn't asked about again: the card has said it.)
        if q.wish.is_empty() {
            return vec![Out::Apple(json!({ "rest": true }))];
        }
        self.q = q.clone();
        self.picked = Object::new();
        // (A question is answered, never taken for a look: it isn't left to the model where the words say it.)
        if !q.lines.is_empty() && asks(&q.wish) {
            return vec![self.answer()];
        }
        let app = self.setup.app.clone();
        let (wish, never) = (self.wish(), never(&q.wish));
        let kinds: Vec<&str> =
            [SMALL_CHANGE, WHOLE_LOOK, TAKE_BACK].into_iter().chain(DOES).filter(|k| !never || *k != DOES[2]).collect();
        vec![self.form(
            At::Kind,
            &format!("A person types to {app}, a Mac app that has their tabs in a sidebar. They may ask something, want something done, or want the app to look different. Say which it is. A sentence that asks how, why, what or where is a question to answer. A name or a scene alone, like a film, a brand or a place, or something like them, is a whole new look."),
            wish,
            vec![("kind", json!({ "type": "string", "enum": kinds }))],
        )]
    }

    fn stop(&mut self) -> Vec<Out> {
        self.at = At::Rest;
        vec![Out::Drop]
    }

    /// `{ answer: "…" }` (a JSON text in the form asked for), or `{ failed: "off|loading|refused|…" }`.
    fn heard(&mut self, message: &str, out: &mut Vec<Out>) -> Vec<Heard> {
        let Ok(v) = serde_json::from_str::<Value>(message) else { return vec![] };
        if json::boolean(v.get("rest")) == Some(true) {
            return vec![Heard::Finished];
        }
        if self.at == At::Rest {
            return vec![];
        }
        if let Some(why) = json::string(v.get("failed")) {
            self.at = At::Rest;
            return vec![Heard::Trouble(match why {
                "refused" => Trouble::Refused,
                "off" => Trouble::SignedOut,
                "loading" => Trouble::Busy,
                other => Trouble::Other(crate::brief::ai::their_words(other)),
            })];
        }
        let answer = match v.get("answer") {
            Some(Value::String(s)) => serde_json::from_str(s).unwrap_or(Value::Null),
            Some(other) => other.clone(),
            None => return vec![],
        };
        if check(&self.form, &answer).is_err() {
            return self.cant();
        }
        let list = |k: &str| -> Vec<String> {
            json::array(answer.get(k)).into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect()
        };
        match self.at {
            At::Kind => {
                let next = match json::string(answer.get("kind")) {
                    Some(SMALL_CHANGE) => self.pick(),
                    Some(WHOLE_LOOK) => self.make(),
                    Some(TAKE_BACK) if self.q.changes.is_empty() => self.which(),
                    Some(TAKE_BACK) => self.back(),
                    Some(kind) => {
                        let kind = kind.to_owned();
                        return self.does(&kind, out);
                    }
                    None => self.which(),
                };
                out.push(next);
                vec![]
            }
            At::Pick => {
                let mut all = Object::new();
                for name in list("changes") {
                    if let Some(s) = SMALL.iter().find(|s| s.name == name) {
                        for (k, v) in s.step() {
                            // (Two for one field: the first one said counts.)
                            all.entry(k).or_insert(v);
                        }
                    }
                }
                if all.is_empty() {
                    out.push(self.which());
                    return vec![];
                }
                let names: Vec<String> = list("changes").into_iter().filter(|n| n != OTHER).collect();
                self.picked = all;
                let prompt = format!("The person says: \"{}\"\nThe change: {}", self.wish(), names.join(", "));
                out.push(self.form(
                    At::Fits,
                    "A person asked for a change to how an app looks. The app found one it can make. Say whether it is what they asked for.",
                    prompt,
                    vec![("does_it", json!({ "type": "boolean", "description": "true if this change is what the person asked for; false if they asked for something else" }))],
                ));
                vec![]
            }
            At::Fits => {
                if json::boolean(answer.get("does_it")) == Some(true) {
                    let step = std::mem::take(&mut self.picked);
                    return self.step(step);
                }
                self.cant()
            }
            At::Make => {
                let mut step = Object::new();
                step.insert("do".into(), "make_theme".into());
                let name =
                    json::string(answer.get("name")).map(str::trim).filter(|n| !n.is_empty()).unwrap_or("My Theme");
                step.insert("name".into(), crate::chat::cut(name, 40).into());
                for k in ["ground", "accent"] {
                    if let Some(c) = json::string(answer.get(k)) {
                        step.insert(k.into(), c.into());
                    }
                }
                // (The same color twice would leave its buttons unseen: the theme's own accent then.)
                if step.get("ground") == step.get("accent") {
                    step.remove("accent");
                }
                let light = match json::string(answer.get("light")) {
                    Some("always light") => "light",
                    Some("always dark") => "dark",
                    _ => "auto",
                };
                step.insert("light".into(), light.into());
                for (k, field, pairs) in
                    [("font", "font", FONTS), ("corners", "corners", CORNERS), ("room", "rows", ROOMS)]
                {
                    if let Some(v) = word(pairs, answer.get(k)) {
                        step.insert(field.into(), v.into());
                    }
                }
                for &(field, _) in DETAILS {
                    if let Some(v) = json::string(answer.get(field)).filter(|s| *s != "any") {
                        step.insert(field.into(), v.into());
                    }
                }
                self.step(step)
            }
            At::Back => {
                let named = list("changes");
                let ids: Vec<Value> = self
                    .q
                    .changes
                    .iter()
                    .filter(|(_, n)| named.contains(n))
                    .map(|(id, _)| Value::from(id.clone()))
                    .collect();
                if ids.is_empty() {
                    return self.cant();
                }
                self.step(json!({ "do": "take_back", "changes": ids }).as_object().cloned().unwrap_or_default())
            }
            At::Which => {
                let kind = json::string(answer.get("kind")).unwrap_or("").to_owned();
                self.does(&kind, out)
            }
            At::Answer => {
                let told = self.told();
                let mut picked: Vec<usize> = ["best", "second"]
                    .iter()
                    .filter_map(|k| json::string(answer.get(*k))?.strip_prefix("line ")?.parse::<usize>().ok())
                    .collect();
                picked.dedup();
                let said: Vec<String> =
                    picked.iter().filter_map(|n| told.get(n - 1)).map(|l| plain(l, &self.setup.app)).collect();
                if said.is_empty() { self.say("I don't know. Another AI might.") } else { self.say(&said.join("\n\n")) }
            }
            At::Open => {
                let what = json::string(answer.get("what")).unwrap_or("").trim().to_owned();
                if what.is_empty() {
                    return self.cant();
                }
                self.step(json!({ "do": "open", "what": [what] }).as_object().cloned().unwrap_or_default())
            }
            At::Close | At::Go => {
                let ids = list("ids");
                if ids.is_empty() {
                    return self.say("I couldn't find that tab.");
                }
                let step = if self.at == At::Close {
                    json!({ "do": "close", "ids": ids })
                } else {
                    json!({ "do": "open", "what": ids })
                };
                self.step(step.as_object().cloned().unwrap_or_default())
            }
            At::Space => {
                let step = json!({ "do": "make_space", "name": answer["name"], "color": answer["color"] });
                self.step(step.as_object().cloned().unwrap_or_default())
            }
            At::Setting => {
                let step = json!({ "do": "change_setting", "setting": answer["setting"], "value": answer["value"] });
                self.step(step.as_object().cloned().unwrap_or_default())
            }
            At::Rest => vec![],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_question_is_known_by_its_first_words() {
        for q in [
            "How do I open a private window?",
            "how can I get a closed tab back",
            "What's a space?",
            "What\u{2019}s a space?",
            "Is there a dark mode?",
            "Can I have two pages side by side?",
            "Does Margin work with Firefox?",
        ] {
            assert!(asks(q), "{q}");
        }
        for w in [
            "Can you make it pink?",
            "could you use a warmer color",
            "How about a cosy cabin?",
            "what if it was blue",
            "Is this real life",
            "Blade Runner",
            "do it like last time",
            "bigger letters please",
            "",
        ] {
            assert!(!asks(w), "{w}");
        }
    }

    #[test]
    fn a_question_is_answered_and_never_made_a_look() {
        let mut a = Apple::new(Setup::default());
        let q = Question {
            wish: "How do I open a private window?".into(),
            lines: vec!["New private window: Shift-Command-N.".into()],
            ..Question::default()
        };
        let Some(Out::Apple(form)) = a.ask(&q).into_iter().next() else { panic!() };
        assert!(form["schema"]["properties"]["best"].is_object(), "{form}");
        // Another language's: the model says it's a question, and the next form is the answer's.
        a.ask(&Question { wish: "wie öffne ich ein privates Fenster?".into(), ..q.clone() });
        let mut out = vec![];
        a.heard(&json!({ "answer": { "kind": QUESTION } }).to_string(), &mut out);
        let Some(Out::Apple(form)) = out.pop() else { panic!() };
        assert!(form["schema"]["properties"]["best"].is_object(), "{form}");
    }

    #[test]
    fn nothing_is_closed_for_a_wish_that_says_never() {
        let mut a = Apple::new(Setup::default());
        let kinds = |a: &mut Apple, w: &str| {
            let Some(Out::Apple(form)) = a.ask(&Question { wish: w.into(), ..Question::default() }).pop() else {
                panic!()
            };
            form["schema"]["properties"]["kind"]["enum"].to_string()
        };
        assert!(!kinds(&mut a, "never close my tabs").contains(DOES[2]));
        assert!(kinds(&mut a, "close my tabs").contains(DOES[2]));
    }

    #[test]
    fn a_fact_picked_is_said_in_its_own_words() {
        let say = |l: &str| plain(l, "Margin");
        assert_eq!(
            say(
                "Open a private window | \u{21e7}\u{2318}N | Settings \u{203a} Keyboard \u{203a} Window | You can change this shortcut."
            ),
            "Open a private window: \u{21e7}\u{2318}N. Settings \u{203a} Keyboard \u{203a} Window. You can change this shortcut."
        );
        assert_eq!(
            say("Doesn't have: Built-in ad blocker or VPN | Use a compatible extension."),
            "Margin doesn't have this: Built-in ad blocker or VPN. Use a compatible extension."
        );
        assert_eq!(
            say(
                "[archiveAfterHours] | Settings \u{203a} Tabs \u{203a} Close unused tabs | now: After 12 hours (the default) | 12 After 12 hours, 0 Never | They wait in the Archive."
            ),
            "Settings \u{203a} Tabs \u{203a} Close unused tabs. It's now: After 12 hours. They wait in the Archive."
        );
        assert_eq!(say("Command: Themes | In the command bar."), "Type \u{201c}Themes\u{201d} in the command bar.");
        // The command's own name isn't offered where a better line is, and what it picks is what's said.
        let mut a = Apple::new(Setup { app: "Margin".into(), ..Setup::default() });
        a.ask(&Question {
            wish: "How do I open a private window?".into(),
            lines: vec![
                "Command: New Private Window | In the command bar.".into(),
                "Open a private window | \u{21e7}\u{2318}N".into(),
            ],
            ..Question::default()
        });
        let said = a.heard(&json!({ "answer": { "best": "line 1", "second": "none" } }).to_string(), &mut vec![]);
        assert!(matches!(&said[0], Heard::Words(w) if w == "Open a private window: \u{21e7}\u{2318}N."));
    }
}
