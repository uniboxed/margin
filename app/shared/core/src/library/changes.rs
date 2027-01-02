//! Every change to a theme, kept in a list and taken back singly: what was changed, by asking or by hand, each switched
//! off or on again. The list is the truth and the theme's settings (`themeSettings`: session/app_settings.rs) its result,
//! worked out again after every change and saved in one go with it.
//!
//! - **A row** of the collection `changes`: `{ of: "theme:<id>" | "settings", at, by: "asked" | "hand", wish?, name,
//!   named?, kind?, parts: [{ what, to | by, on, was? }], chat? }`. `to` sets a value, `by` is steps on from what's there:
//!   "bigger rows" twice, the first taken back, leaves one step. `was` is only for the words.
//! - **What's in force** ([`look`]): the parts that are on, oldest first, over what the theme has by itself. So a row
//!   switched off is as if it had never been.
//! - **Off isn't deleted**: a deleted item is forgotten after a while (data/set.rs), a row that's off is a live one.
//! - **A turn** (`kind: "turn"`) is a row that names what it switched off (`turned`) and on (`back`), each `<row>/<what>`:
//!   Original, Go Back to Here, a single switch. Switched off itself, it puts back just those.
//! - **What isn't known is left as it is**: a newer Margin's rows, kinds, fields and values, for when it's back.
//!
//! Here are the rules, on rows alone; `changes/list.rs` has one theme's list opened over the library (what's stored brought
//! into line, a change made, the result worked out) and what a page or Ask may ask of it; `changes/settings.rs` the same
//! list for Margin's own settings. The themes made here: library/made_themes.rs.

mod list;
mod settings;

use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use super::fields::{Field, Table, same};
use super::js;

pub(super) use list::{How, List, fitting, hold, new_id, own_back};
pub(crate) use list::{by_hand, start};
pub(crate) use settings::by_hand as settings_by_hand;

/// What a page, or Ask, may ask of the list.
///
/// - `theme.changes { theme }`: the list, newest first, and what can be put back.
/// - `theme.look { theme, without? | only? | rows, on }`: what the theme's settings would be, nothing changed.
/// - `theme.change { theme?, parts: [{ what, to | by }], by?, wish?, name?, chat? }`: one change.
/// - `theme.turn { rows, parts?, on }`: rows, or some of their parts, off or on; a turn's row off puts back what it turned.
/// - `theme.back { theme, to: "original" | <row> }`: Original, or Go Back to Here.
/// - `theme.name { theme | row, name }`.
/// - `theme.make { name, base?, values?, space?, wish?, chat? }`, or `{ copy, row?, name?, space? }`; `theme.delete
///   { theme, back?, changes?, forever? }` (made_themes.rs).
pub const NAMES: [&str; 8] = [
    "theme.changes",
    "theme.look",
    "theme.change",
    "theme.turn",
    "theme.back",
    "theme.name",
    "theme.make",
    "theme.delete",
];

/// One of [`NAMES`], asked by a page (its window's number, when it said one): where it goes, as `ui_request` says it.
pub fn asked(name: &str, payload: &Map<String, Value>, window: Option<i64>) -> Value {
    let mut payload = payload.clone();
    if let Some(w) = window {
        payload.insert("windowId".into(), w.into());
    }
    json!({ "route": "perform", "action": name, "payload": payload })
}

/// The list's collection.
pub const CHANGES: &str = "changes";
/// Whose rows: a theme's (its id after it), or Margin's own settings'.
pub const THEME: &str = "theme:";
pub const SETTINGS: &str = "settings";
/// The rows kept for one theme, and in all.
pub const ROWS_MAX: usize = 200;
pub const ALL_MAX: usize = 2000;
/// The turns kept for a theme that still have something to put back, and as many of the others: a card's Undo finds its own.
const TURNS_MAX: usize = 20;
const PARTS_MAX: usize = 48;
const WISH_MAX: usize = 280;
pub(super) const NAME_MAX: usize = 60;
/// An edit by hand of the same thing within this of the last one goes on with its row: a dragged slider is one change.
const JOIN_MS: f64 = 60_000.0;
/// The steps one part takes at most, either way.
const STEPS_MAX: f64 = 12.0;

/// The rows a first start and tidying up make.
const BEFORE: &str = "What you had changed before";
const EARLIER: &str = "Earlier changes";

/// One thing a row changes.
#[derive(Clone, Debug, PartialEq)]
pub struct Part {
    pub what: String,
    /// The value it sets; none: `by` steps on from what's there.
    pub to: Option<Value>,
    pub by: i64,
    pub on: bool,
    pub was: Option<Value>,
}

impl Part {
    pub fn to(what: &str, to: Value) -> Part {
        Part { what: what.into(), to: Some(to), by: 0, on: true, was: None }
    }

    pub fn by(what: &str, by: i64) -> Part {
        Part { what: what.into(), to: None, by, on: true, was: None }
    }

    /// `{ what, to | by }` as it's asked for or kept (a part without `on` is on).
    fn read(v: &Value) -> Option<Part> {
        let what = v.get("what")?.as_str().filter(|w| !w.is_empty() && w.len() <= 64 && !w.contains('/'))?;
        let to = v.get("to").filter(|t| !t.is_null()).cloned();
        let by = v.get("by").and_then(Value::as_f64).filter(|n| n.is_finite()).unwrap_or(0.0);
        if to.is_none() && by == 0.0 {
            return None;
        }
        let by = if to.is_some() { 0 } else { by.clamp(-STEPS_MAX, STEPS_MAX).round() as i64 };
        let on = v.get("on") != Some(&Value::Bool(false));
        Some(Part { what: what.into(), to, by, on, was: v.get("was").cloned() })
    }

    fn json(&self) -> Value {
        let mut o = Map::new();
        o.insert("what".into(), self.what.clone().into());
        match &self.to {
            Some(to) => o.insert("to".into(), to.clone()),
            None => o.insert("by".into(), self.by.into()),
        };
        o.insert("on".into(), self.on.into());
        if let Some(was) = &self.was {
            o.insert("was".into(), was.clone());
        }
        Value::Object(o)
    }

    /// This change with a later one of the same thing in it (`f`: the field, when it's known).
    fn then(&self, next: &Part, f: Option<&Field>) -> Part {
        let mut out = next.clone();
        out.was = self.was.clone();
        match (&self.to, &next.to, f) {
            (Some(to), None, Some(f)) => (out.to, out.by) = (Some(f.step(Some(to), next.by)), 0),
            (Some(to), None, None) => (out.to, out.by) = (Some(to.clone()), 0),
            (None, None, _) => out.by = self.by + next.by,
            _ => {}
        }
        out
    }
}

/// One row of the list, over what's stored of it (`value`: whatever else is in it stays).
#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub id: String,
    pub at: f64,
    pub parts: Vec<Part>,
    pub value: Map<String, Value>,
}

impl Row {
    fn read(id: &str, v: &Value) -> Option<Row> {
        let value = v.as_object()?.clone();
        let parts = value.get("parts").and_then(Value::as_array).into_iter().flatten().filter_map(Part::read).collect();
        let at = value.get("at").and_then(Value::as_f64).filter(|n| n.is_finite()).unwrap_or(0.0);
        Some(Row { id: id.into(), at, parts, value })
    }

    fn text(&self, key: &str) -> &str {
        self.value.get(key).and_then(Value::as_str).unwrap_or("")
    }

    pub fn name(&self) -> &str {
        self.text("name")
    }

    /// `""` for a plain change; `made`: a made theme's own look; `start`: from before the list, or older ones put
    /// together; `turn`.
    pub fn kind(&self) -> &str {
        self.text("kind")
    }

    pub fn is_turn(&self) -> bool {
        self.kind() == "turn"
    }

    pub fn is_made(&self) -> bool {
        self.kind() == "made"
    }

    pub fn by_hand(&self) -> bool {
        self.text("by") == "hand"
    }

    /// On: one of its parts is.
    pub fn is_on(&self) -> bool {
        self.parts.iter().any(|p| p.on)
    }

    /// Several edits at the same millisecond still have to sort in order. Keep the real time for the one-minute rule.
    fn edit_at(&mut self, now: f64) {
        if self.at == now {
            self.value.remove("editedAt");
        } else {
            self.value.insert("editedAt".into(), crate::protocol::number(now).unwrap_or(Value::Null));
        }
    }

    fn recent(&self, now: f64) -> bool {
        let edited = self.value.get("editedAt").and_then(Value::as_f64).unwrap_or(self.at);
        (0.0..JOIN_MS).contains(&(now - edited))
    }

    /// What it switched off (`turned`), or on (`back`): each `<row>/<what>`.
    fn refs(&self, key: &str) -> Vec<String> {
        let list = self.value.get(key).and_then(Value::as_array).into_iter().flatten();
        list.filter_map(Value::as_str).map(str::to_owned).collect()
    }

    /// The row as it's stored: its parts as they are now, a part this version can't read left as it was.
    pub fn json(&self) -> Value {
        let mut out = self.value.clone();
        let old = self.value.get("parts").and_then(Value::as_array).cloned().unwrap_or_default();
        let mut mine = self.parts.iter();
        let mut parts: Vec<Value> = Vec::new();
        for was in old {
            if Part::read(&was).is_none() {
                parts.push(was);
            } else if let Some(p) = mine.next() {
                parts.push(over(&was, &p.json()));
            }
        }
        parts.extend(mine.map(Part::json));
        if !(parts.is_empty() && self.is_turn()) {
            out.insert("parts".into(), Value::Array(parts));
        }
        out.insert("at".into(), crate::protocol::number(self.at).unwrap_or(Value::Null));
        Value::Object(out)
    }
}

/// `now` over what was there: what isn't known of it stays. (`to` and `by` are one or the other.)
fn over(was: &Value, now: &Value) -> Value {
    let (Some(was), Some(now)) = (was.as_object(), now.as_object()) else { return now.clone() };
    let mut out = was.clone();
    out.retain(|k, _| !matches!(k.as_str(), "what" | "to" | "by" | "on" | "was"));
    let mut all = now.clone();
    all.extend(out);
    Value::Object(all)
}

/// The rows of one theme (or the settings) among all, oldest first.
pub fn rows_of(all: &Map<String, Value>, of: &str) -> Vec<Row> {
    let mine = all.iter().filter(|(_, v)| v.get("of").and_then(Value::as_str) == Some(of));
    let mut rows: Vec<Row> = mine.filter(|(_, v)| !is_mark(v)).filter_map(|(id, v)| Row::read(id, v)).collect();
    rows.sort_by(|a, b| a.at.total_cmp(&b.at).then_with(|| a.id.cmp(&b.id)));
    rows
}

/// A theme's mark: what the list last made its settings, so another's change to them is seen (list.rs).
fn is_mark(v: &Value) -> bool {
    v.get("kind").and_then(Value::as_str) == Some("mark")
}

/// What the rows make of a theme drawn with `base`: each setting (by its key) that differs from the theme's own.
pub fn look(t: &Table, base: &str, rows: &[Row]) -> BTreeMap<String, Value> {
    let mut out = BTreeMap::new();
    for p in rows.iter().flat_map(|r| &r.parts).filter(|p| p.on) {
        put(t, base, p, &mut out);
    }
    out
}

fn put(t: &Table, base: &str, p: &Part, out: &mut BTreeMap<String, Value>) {
    let key = t.key(base, &p.what);
    let Some(f) = t.field(base, &p.what) else {
        // (A field this theme hasn't in this version: what was set stays, unseen, and a step has nothing to go from.)
        if let Some(to) = &p.to {
            out.insert(key, to.clone());
        }
        return;
    };
    let value = match &p.to {
        // (A value this version doesn't have: a newer one's, kept for it.)
        Some(to) => f.value(to, &t.colors).unwrap_or_else(|| to.clone()),
        None => f.step(out.get(&key), p.by),
    };
    if f.is_own(&value) {
        out.remove(&key);
    } else {
        out.insert(key, value);
    }
}

pub(super) fn same_look(a: &BTreeMap<String, Value>, b: &BTreeMap<String, Value>) -> bool {
    a.len() == b.len() && a.iter().all(|(k, v)| b.get(k).is_some_and(|x| same(v, x)))
}

/// The parts named by `refs` (a row's id: all of it; `<row>/<what>`: one; a turn's: what it turned, the other way) set to
/// `on`, only those of `what`s when some are given. A made theme's own look can't be switched off. What changed: those
/// now off, those now on.
pub fn turn(rows: &mut [Row], refs: &[String], whats: Option<&[String]>, on: bool) -> (Vec<String>, Vec<String>) {
    let mut goals: Vec<(String, bool)> = Vec::new();
    for r in refs {
        let id = r.split('/').next().unwrap_or(r);
        match rows.iter().find(|row| row.id == id) {
            Some(t) if t.is_turn() => {
                goals.extend(t.refs("turned").into_iter().map(|x| (x, !on)));
                goals.extend(t.refs("back").into_iter().map(|x| (x, on)));
            }
            Some(_) => goals.push((r.clone(), on)),
            None => {}
        }
    }
    let (mut off, mut back) = (Vec::new(), Vec::new());
    for (r, on) in goals {
        let (id, what) = r.split_once('/').map_or((&*r, None), |(id, what)| (id, Some(what)));
        let Some(row) = rows.iter_mut().find(|x| x.id == id && !x.is_turn() && (on || !x.is_made())) else { continue };
        for p in &mut row.parts {
            let meant = what.is_none_or(|w| w == p.what) && whats.is_none_or(|l| l.contains(&p.what));
            if meant && p.on != on {
                p.on = on;
                let list = if on { &mut back } else { &mut off };
                list.push(format!("{id}/{}", p.what));
            }
        }
    }
    (off, back)
}

/// What Original, or Go Back to Here, switches off: every row after `here`, or all of them.
pub fn newer_than(rows: &[Row], here: Option<&str>) -> Option<Vec<String>> {
    let from = match here {
        Some(id) => rows.iter().position(|r| r.id == id)? + 1,
        None => 0,
    };
    Some(rows[from..].iter().filter(|r| !r.is_turn()).map(|r| r.id.clone()).collect())
}

/// What a turn can still put back: the parts it switched off that are off.
pub fn still_off(rows: &[Row], t: &Row) -> usize {
    let off = |r: &String| {
        let Some((id, what)) = r.split_once('/') else { return false };
        rows.iter().any(|x| x.id == id && x.parts.iter().any(|p| p.what == what && !p.on))
    };
    t.refs("turned").iter().filter(|r| off(r)).count()
}

/// The newest later row that sets what this part does, so it isn't seen: "Covered by Green buttons."
pub fn covered_by<'r>(rows: &'r [Row], at: usize, what: &str) -> Option<&'r Row> {
    let sets = |r: &&Row| r.parts.iter().any(|p| p.on && p.to.is_some() && p.what == what);
    rows[at + 1..].iter().rev().find(sets)
}

/// What a change is called, from what it really changed: "Softer colors, bigger rows".
pub fn name_of(t: &Table, base: &str, parts: &[Part]) -> String {
    let mut said: Vec<String> = Vec::new();
    for p in parts {
        let name = match t.field(base, &p.what) {
            Some(f) => f.say(p.to.as_ref(), p.by),
            None => p.what.rsplit('.').next().map(super::fields::capital).unwrap_or_default(),
        };
        if !said.contains(&name) {
            said.push(name);
        }
    }
    said_together(&said)
}

/// Names in one line: up to three, or the first two "and 4 more"; the first word's capital only.
pub(super) fn said_together(said: &[String]) -> String {
    let shown = |n: usize| {
        let mut out = String::new();
        for (i, name) in said.iter().take(n).enumerate() {
            if i > 0 {
                out.push_str(", ");
            }
            out.push_str(&if i > 0 { uncapital(name) } else { name.clone() });
        }
        if said.len() > n {
            out.push_str(&format!(" and {} more", said.len() - n));
        }
        out
    };
    let fits = |s: &String| s.encode_utf16().count() <= NAME_MAX;
    let all = if said.len() <= 3 { said.len() } else { 2 };
    (1..=all.max(1)).rev().map(shown).find(fits).unwrap_or_else(|| cut(&shown(1), NAME_MAX))
}

/// Its first letter small, unless the word is all capitals (or a color's number).
fn uncapital(s: &str) -> String {
    let mut c = s.chars();
    let (first, second) = (c.next(), c.clone().next());
    match first {
        Some(f) if !second.is_some_and(char::is_uppercase) => f.to_lowercase().chain(c).collect(),
        _ => s.into(),
    }
}

/// A text as it's kept: its spaces single, cut to `max` with an ellipsis.
pub(super) fn cut(s: &str, max: usize) -> String {
    let s = js::squash_spaces(s);
    let s = js::trim(&s);
    if s.encode_utf16().count() <= max {
        return s.into();
    }
    format!("{}\u{2026}", js::slice16(s, max - 1).trim_end())
}

/// Several changes of one thing in one row made one.
fn single(t: &Table, base: &str, parts: Vec<Part>) -> Vec<Part> {
    let mut out: Vec<Part> = Vec::new();
    for p in parts {
        match out.iter_mut().find(|x| x.what == p.what) {
            Some(had) => *had = had.then(&p, t.field(base, &p.what).map(|f| &**f)),
            None => out.push(p),
        }
    }
    // Opposite steps cancel. A zero step isn't a part and would disappear on the next read.
    out.retain(|p| p.to.is_some() || p.by != 0);
    out
}

/// The rows held to `max` (turns aren't counted: they have their own limit), with what's in force as it was: those that are
/// off go first, oldest first; when all that's left is on, the two oldest are put together.
pub fn tidy(t: &Table, base: &str, rows: &mut Vec<Row>, max: usize) {
    if rows.iter().filter(|r| r.is_turn()).count() > TURNS_MAX {
        for shown in [true, false] {
            // (A turn with nothing left to put back is only there for a card's Undo.)
            let turns = rows.iter().filter(|r| r.is_turn() && shown_turn(rows, r) == shown).map(|r| r.id.clone());
            let turns: Vec<String> = turns.collect();
            let old = &turns[..turns.len().saturating_sub(TURNS_MAX)];
            rows.retain(|r| !old.contains(&r.id));
        }
    }
    let mut over = count(rows).saturating_sub(max);
    rows.retain(|r| {
        let go = over > 0 && !r.is_turn() && !r.is_made() && !r.is_on();
        over -= usize::from(go);
        !go
    });
    while count(rows) > max && put_together(t, base, rows) {}
}

/// The rows that count: the changes, not the turns.
fn count(rows: &[Row]) -> usize {
    rows.iter().filter(|r| !r.is_turn()).count()
}

/// A turn the list shows: Original or Go Back to Here, while it still has something to put back.
pub fn shown_turn(rows: &[Row], r: &Row) -> bool {
    matches!(r.text("why"), "original" | "back") && still_off(rows, r) > 0
}

/// The two oldest rows made one that sets what stood after both.
fn put_together(t: &Table, base: &str, rows: &mut Vec<Row>) -> bool {
    let mut two = rows.iter().enumerate().filter(|(_, r)| !r.is_turn() && !r.is_made()).map(|(i, _)| i);
    let (Some(a), Some(b)) = (two.next(), two.next()) else { return false };
    let then = look(t, base, &rows[..=b]);
    let mut parts: Vec<Part> = Vec::new();
    for p in rows[a].parts.iter().chain(&rows[b].parts).filter(|p| p.on) {
        if parts.iter().any(|x| x.what == p.what) {
            continue;
        }
        let own = || t.field(base, &p.what).map(|f| f.own.clone());
        // (Nothing stands and nothing's known of it: a step of a field that's gone.)
        if let Some(to) = then.get(&t.key(base, &p.what)).cloned().or_else(own) {
            parts.push(Part::to(&p.what, to));
        }
    }
    let of = rows[a].value.get("of").cloned().unwrap_or(Value::Null);
    let value = json!({ "of": of, "at": 0, "by": "hand", "name": EARLIER, "kind": "start" });
    let one =
        Row { id: rows[a].id.clone(), at: rows[b].at, parts, value: value.as_object().cloned().unwrap_or_default() };
    rows[b] = one;
    rows.remove(a);
    true
}

#[cfg(test)]
#[path = "changes_tests.rs"]
pub(super) mod tests;
