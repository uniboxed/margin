//! The same list for Margin's own settings: `of: "settings"`, each part `{ what: <the setting>, was, to, on }` (null: the
//! setting's usual value). Two things are different from a theme's: a setting has one value and no steps, so the setting
//! itself (`settings`: session/app_settings.rs) stays the truth and a row switched off puts `was` back, if nobody changed
//! it since; and the rows are kept a month.
//!
//! By hand only what Settings has gets a row (fields.rs `Setting`). Where the sidebar is and how wide isn't in the list:
//! it's where things are, not what was chosen of a look. Margin's own undo covers it.

use serde_json::{Map, Value, json};

use super::super::fields::{Table, capital, same};
use super::super::object::Library;
use super::super::values::Change;
use super::list::{How, new_id, told_row};
use super::{CHANGES, NAME_MAX, Row, SETTINGS, cut, rows_of, said_together};
use crate::session::app_settings::SETTINGS as APP_SETTINGS;

const ROWS_MAX: usize = 100;
const DAYS_MAX: f64 = 30.0;
/// One row at most, as it's stored: a list of a hundred sites isn't kept twice more.
const ROW_BYTES: usize = 4096;
/// Changed by a drag or a key, over and over: never a row by hand.
const NO_ROW: [&str; 3] = ["sidebarPinnedOpen", "sharedSidebarWidth", "sidebarSides"];
/// Those of them that Margin's own undo puts back.
const UNDONE: [&str; 2] = ["sharedSidebarWidth", "sidebarSides"];

/// One setting a row changed.
#[derive(Clone, Debug, PartialEq)]
struct Set {
    key: String,
    was: Value,
    to: Value,
    on: bool,
}

fn sets(row: &Row) -> Vec<Set> {
    let list = row.value.get("parts").and_then(Value::as_array).into_iter().flatten();
    let one = |v: &Value| {
        Some(Set {
            key: v.get("what")?.as_str()?.to_owned(),
            was: v.get("was").cloned().unwrap_or(Value::Null),
            to: v.get("to").cloned().unwrap_or(Value::Null),
            on: v.get("on") != Some(&Value::Bool(false)),
        })
    };
    list.filter_map(one).collect()
}

fn with_sets(row: &Row, sets: &[Set]) -> Value {
    let mut o = row.value.clone();
    let parts: Vec<Value> =
        sets.iter().map(|s| json!({ "what": s.key, "was": s.was, "to": s.to, "on": s.on })).collect();
    o.insert("parts".into(), Value::Array(parts));
    o.insert("at".into(), crate::protocol::number(row.at).unwrap_or(Value::Null));
    Value::Object(o)
}

fn name_of(t: Option<&Table>, sets: &[Set]) -> String {
    let say = |s: &Set| match t.and_then(|t| t.setting(&s.key)) {
        Some(known) => known.say(Some(&s.to).filter(|v| !v.is_null())),
        None => capital(&s.key),
    };
    let said: Vec<String> = sets.iter().map(say).collect();
    said_together(&said)
}

/// What a change of the settings (`before` to `after`) puts in the list, for the same save, and what its undo is kept
/// with. By hand, a setting put back as the last row found it takes that row back.
pub(crate) fn by_hand(
    lib: &Library,
    t: Option<&Table>,
    before: &Map<String, Value>,
    after: &Map<String, Value>,
    payload: &Value,
    now: f64,
) -> (Vec<Value>, Option<Value>) {
    let how = How::of(payload);
    let known = |k: &str| t.is_some_and(|t| t.setting(k).is_some()) && !NO_ROW.contains(&k);
    let keys = before.keys().chain(after.keys().filter(|k| !before.contains_key(*k)));
    let value = |m: &Map<String, Value>, k: &str| m.get(k).cloned().unwrap_or(Value::Null);
    let all: Vec<Set> = keys
        .map(|k| Set { key: k.clone(), was: value(before, k), to: value(after, k), on: true })
        .filter(|s| !same(&s.was, &s.to))
        .collect();
    let card = payload.get("after").is_some_and(Value::is_object);
    let listed: Vec<Set> = all.iter().filter(|s| card || how.asked || known(&s.key)).cloned().collect();
    if t.is_none() || listed.is_empty() {
        let moved = all.iter().filter(|s| t.is_some() && UNDONE.contains(&s.key.as_str()));
        let moved: Vec<Value> = moved.map(|s| json!({ "key": s.key, "before": s.was, "after": s.to })).collect();
        return (Vec::new(), (!moved.is_empty()).then(|| json!({ "set": moved })));
    }
    let set = |id: &str, value: Value| json!({ "collection": CHANGES, "id": id, "value": value });
    let rows = rows_of(&lib.live(CHANGES), SETTINGS);
    // A card takes back the parts it left, even if another setting has since been changed.
    if card && let Some(chat) = how.chat {
        for row in
            rows.iter().rev().filter(|r| r.value.get("chat").and_then(Value::as_str) == Some(chat) && !r.by_hand())
        {
            let mut had = sets(row);
            let matches = |s: &Set, h: &Set| h.on && h.key == s.key && same(&h.to, &s.was) && same(&h.was, &s.to);
            if listed.iter().all(|s| had.iter().any(|h| matches(s, h))) {
                let mut turned = Vec::new();
                for h in &mut had {
                    if listed.iter().any(|s| matches(s, h)) {
                        h.on = false;
                        turned.push(format!("{}/{}", row.id, h.key));
                    }
                }
                return (vec![set(&row.id, with_sets(row, &had))], Some(json!({ "settings": turned, "on": true })));
            }
        }
    }
    if let Some(last) = rows.last() {
        let had = sets(last);
        let of = |s: &Set| had.iter().find(|h| h.key == s.key && h.on);
        let same_things =
            had.len() == listed.len() && listed.iter().all(|s| of(s).is_some_and(|h| same(&h.to, &s.was)));
        // (Put back as it was: the row says so. Asked for too: that's how Ask takes one back.)
        if same_things && listed.iter().all(|s| of(s).is_some_and(|h| same(&h.was, &s.to))) {
            let off: Vec<Set> = had.iter().map(|h| Set { on: false, ..h.clone() }).collect();
            return (vec![set(&last.id, with_sets(last, &off))], Some(json!({ "row": last.id, "on": true })));
        }
        if same_things && !how.asked && last.by_hand() && !last.value.contains_key("named") && last.recent(now) {
            let next: Vec<Set> = had
                .iter()
                .map(|h| Set {
                    to: listed.iter().find(|s| s.key == h.key).map_or(Value::Null, |s| s.to.clone()),
                    ..h.clone()
                })
                .collect();
            let mut row = last.clone();
            row.at = now.max(last.at + 1.0);
            row.edit_at(now);
            row.value.insert("name".into(), name_of(t, &next).into());
            return (vec![set(&row.id, with_sets(&row, &next))], Some(json!({ "row": row.id })));
        }
    }
    let name = how.name.map_or_else(|| name_of(t, &listed), |n| cut(n, NAME_MAX));
    let at = rows.last().map_or(now, |r| now.max(r.at + 1.0));
    let mut row = Row { id: new_id(), at, parts: Vec::new(), value: how.row(SETTINGS, name) };
    row.edit_at(now);
    let value = with_sets(&row, &listed);
    if value.to_string().len() > ROW_BYTES {
        let undo: Vec<Value> = listed.iter().map(|s| json!({ "key": s.key, "before": s.was, "after": s.to })).collect();
        return (Vec::new(), Some(json!({ "set": undo })));
    }
    let mut out = vec![set(&row.id, value)];
    for old in rows.iter().take((rows.len() + 1).saturating_sub(ROWS_MAX)) {
        out.push(json!({ "collection": CHANGES, "id": old.id, "deleted": true }));
    }
    (out, Some(json!({ "row": row.id })))
}

/// Rows, or some of what they changed, switched off (each setting back as it was) or on, where the setting is still as
/// the row left it. What to write, and the exact parts that changed, so Undo can leave all others alone.
pub(super) fn turn(
    lib: &Library,
    all: &Map<String, Value>,
    refs: &[String],
    whats: Option<&[String]>,
    on: bool,
) -> (Vec<Change>, Vec<String>) {
    let mut now = lib.live(APP_SETTINGS);
    let (mut out, mut turned) = (Vec::new(), Vec::new());
    let mut rows = rows_of(all, SETTINGS);
    // (The newest first when they go off, the oldest first when they come on: each finds what it left.)
    if !on {
        rows.reverse();
    }
    let mut touched: Vec<String> = Vec::new();
    for row in &rows {
        let meant = |s: &Set| {
            let named = refs.iter().any(|r| *r == row.id || *r == format!("{}/{}", row.id, s.key));
            named && s.on != on && whats.is_none_or(|w| w.contains(&s.key))
        };
        let mut list = sets(row);
        let mut any = false;
        for s in list.iter_mut().filter(|s| meant(s)) {
            let (here, back) = if on { (&s.was, &s.to) } else { (&s.to, &s.was) };
            if !same(now.get(&s.key).unwrap_or(&Value::Null), here) {
                continue;
            }
            if back.is_null() {
                now.remove(&s.key);
            } else {
                now.insert(s.key.clone(), back.clone());
            }
            turned.push(format!("{}/{}", row.id, s.key));
            touched.push(s.key.clone());
            (s.on, any) = (on, true);
        }
        if any {
            out.push(Change::Set { collection: CHANGES, id: row.id.clone(), value: with_sets(row, &list) });
        }
    }
    touched.sort();
    touched.dedup();
    for key in touched {
        if key == "theme" {
            out.extend(crate::session::app_settings::spaces_in(lib, now.get(&key)));
        }
        out.push(match now.get(&key) {
            Some(v) => Change::Set { collection: APP_SETTINGS, id: key.clone(), value: v.clone() },
            None => Change::Deleted { collection: APP_SETTINGS, id: key },
        });
    }
    (out, turned)
}

/// The rows past a month, let go.
pub(super) fn let_go(all: &Map<String, Value>, now: f64) -> Vec<Change> {
    let old = rows_of(all, SETTINGS).into_iter().filter(|r| now - r.at > DAYS_MAX * 86_400_000.0);
    old.map(|r| Change::Deleted { collection: CHANGES, id: r.id }).collect()
}

/// The list as it's told, newest first.
pub(super) fn told(all: &Map<String, Value>) -> Vec<Value> {
    let told = |r: &Row| {
        let mut o = told_row(r);
        let list = sets(r);
        o.insert("on".into(), list.iter().any(|s| s.on).into());
        o.insert("parts".into(), with_sets(r, &list)["parts"].clone());
        Value::Object(o)
    };
    rows_of(all, SETTINGS).iter().rev().map(told).collect()
}
