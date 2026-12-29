//! The themes made here, by asking or by hand: the collection `madeThemes` (session/app_settings.rs `MADE_THEMES`), one
//! per theme by its id (`made-` and eight letters): `{ name, base, at, wish?, from?, removed?, spaces? }`. `base` is the
//! theme it's drawn with (`Library::base_of`); all that makes it look different is the first row of its list
//! (library/changes.rs, `kind: "made"`), which can't be switched off: Original is the theme as it was first made.
//!
//! - **`from`** is what the space it was made in wore before: a deleted theme's spaces go back to it.
//! - **Deleted** is marked (`removed`: when, `spaces`: who wore it), so it can be put back; after two months it's gone,
//!   with its list.

use std::collections::BTreeMap;
use std::rc::Rc;
use std::sync::Arc;

use serde_json::{Map, Value, json};

use super::changes::{CHANGES, How, List, NAME_MAX, Row, THEME, cut, fitting, hold, new_id};
use super::fields::{self, Table};
use super::js;
use super::model::spaces::wear;
use super::object::{Library, Performed};
use super::state::{Space, theme_id_ok};
use super::values::{self, Change};
use crate::data::themes::BUILTINS;
use crate::session::app_settings::{MADE_THEMES, SETTINGS, THEME_SETTINGS};
use crate::session::window_source::THEMES_MAX;

/// The themes made here, at most (deleted ones not counted).
pub const MADE_MAX: usize = 50;
const DAYS_KEPT: f64 = 60.0;
/// The base of a theme made from nothing: a plain window (Arcadia, in a version without it).
const BLANK: &str = "blank";
const WISH_MAX: usize = 280;

pub(super) fn is_removed(v: &Value) -> bool {
    v.get("removed").is_some_and(|r| !r.is_null())
}

/// Made here and not deleted.
pub(super) fn is_live(lib: &Library, id: &str) -> bool {
    lib.item(MADE_THEMES, id).is_some_and(|v| !is_removed(&v))
}

/// A made theme's own name; none: a built-in's or an imported one's, which the page knows.
pub(super) fn name(lib: &Library, id: &str) -> Value {
    lib.item(MADE_THEMES, id).and_then(|v| v.get("name").cloned()).unwrap_or(Value::Null)
}

/// The ones a page lists (its state's `madeThemes`), oldest first: `{ id, name, base, at, wish? }`.
pub fn listed(lib: &Library) -> Vec<Value> {
    let mut all: Vec<(String, Value)> = lib.live(MADE_THEMES).into_iter().filter(|(_, v)| !is_removed(v)).collect();
    let at = |v: &Value| v.get("at").and_then(Value::as_f64).unwrap_or(0.0);
    all.sort_by(|a, b| at(&a.1).total_cmp(&at(&b.1)).then_with(|| a.0.cmp(&b.0)));
    let told = |(id, v): (String, Value)| {
        let mut o = Map::new();
        o.insert("base".into(), lib.base_of(&id).into());
        o.insert("id".into(), id.into());
        for key in ["name", "at", "wish"] {
            if let Some(x) = v.get(key) {
                o.insert(key.into(), x.clone());
            }
        }
        Value::Object(o)
    };
    all.into_iter().map(told).collect()
}

/// `name`, with a number after it when one of the others has it.
fn own_name(lib: &Library, name: &str) -> String {
    let taken: Vec<String> = lib
        .live(MADE_THEMES)
        .values()
        .filter(|v| !is_removed(v))
        .filter_map(|v| v.get("name")?.as_str().map(str::to_lowercase))
        .collect();
    let numbered = |n: usize| match n {
        1 => name.to_owned(),
        n => format!("{} {n}", cut(name, NAME_MAX - 4)),
    };
    (1..).map(numbered).find(|n| !taken.contains(&n.to_lowercase())).unwrap_or_default()
}

/// Making, removing or putting a theme back changes which themes are available, sometimes the profile's too.
/// Compare each space once, including those following the profile, and keep its look with the same save.
fn worn(lib: &Library, id: &str, live: bool, usual: bool, mut choose: impl FnMut(&mut Space)) -> Vec<Change> {
    let state = lib.state();
    let mut next = (*state).clone();
    if live {
        Rc::make_mut(&mut next.made).insert(id.into());
    } else {
        Rc::make_mut(&mut next.made).remove(id);
    }
    if usual {
        next.theme = live.then(|| id.into());
    }
    for (i, space) in state.spaces.iter().enumerate() {
        let mut changed = (**space).clone();
        choose(&mut changed);
        let (from, to) = (state.theme_of(space), next.theme_of(&changed));
        if from != to || space.theme != changed.theme {
            wear(&mut changed, &from, &to);
            Rc::make_mut(&mut next.spaces)[i] = Rc::new(changed);
        }
    }
    values::diff(&state, &next)
}

impl Library {
    /// `theme.make { name, base (null: from nothing), values: { <what>: <value or steps> }, space?, wish?, chat? }`: a
    /// theme of one's own, worn in that space at once. `{ copy: <theme>, row?, name?, space? }`: one that starts as a theme
    /// is now, with its list; `row` is then taken out of the one it came from ("only here"). `{ theme, name, left? }`.
    pub(super) fn theme_make(&self, t: Arc<Table>, payload: &Value) -> Result<Performed, &'static str> {
        let text = |key: &str| payload.get(key).and_then(Value::as_str).filter(|s| !js::trim(s).is_empty());
        let now = self.clock();
        if listed(self).len() >= MADE_MAX {
            return Err("too many themes of your own: delete one first");
        }
        let copy = match text("copy") {
            Some(id) if !BUILTINS.contains(&id) && !is_live(self, id) => return Err("no such theme"),
            other => other,
        };
        let base = match (copy, text("base")) {
            (Some(id), _) => self.base_of(id),
            (None, Some(b)) if BUILTINS.contains(&b) || is_live(self, b) => self.base_of(b),
            (None, Some(_)) => return Err("no such theme"),
            (None, None) if BUILTINS.contains(&BLANK) => BLANK.into(),
            (None, None) => BUILTINS[0].into(),
        };
        let space = match text("space") {
            Some(s) => {
                let state = self.state();
                Some(state.spaces.iter().find(|x| &*x.id == s).ok_or("no such space")?.clone())
            }
            None => None,
        };
        let taken = |id: &str| self.item_time(MADE_THEMES, id).is_some();
        let id = std::iter::repeat_with(|| format!("made-{}", js::random_letters(8)))
            .find(|id| !taken(id))
            .expect("a free id");
        let given = text("name").map(|n| cut(n, NAME_MAX));
        let from_name = copy.and_then(|c| name(self, c).as_str().map(str::to_owned));
        let name = own_name(self, &given.or(from_name).unwrap_or_else(|| "My Theme".into()));
        let all = self.live(CHANGES);
        let how = How { name: None, ..How::of(payload) };
        let mut list = List::with_base(self, t.clone(), &id, base.clone(), &all, now);
        let mut row = how.row(&list.of, name.clone());
        row.insert("kind".into(), "made".into());
        let mut changes = Vec::new();
        let mut left = Vec::new();
        let mut taken_out = Value::Null;
        if let Some(copy) = copy {
            let from = List::open(self, t.clone(), copy, &all, now);
            let mut rows = from.rows.clone();
            let first = rows.first().map_or(now, |r| r.at) - 1.0;
            let ids: BTreeMap<_, _> = rows.iter().map(|r| (r.id.clone(), new_id())).collect();
            for r in &mut rows {
                r.id = ids[&r.id].clone();
                r.value.insert("of".into(), list.of.clone().into());
                // Put My Changes Back on a copy must refer to the copy's own parts.
                if r.is_turn() {
                    for key in ["turned", "back"] {
                        if let Some(parts) = r.value.get_mut(key).and_then(Value::as_array_mut) {
                            parts.retain_mut(|part| {
                                let Some((old, what)) = part.as_str().and_then(|s| s.split_once('/')) else {
                                    return false;
                                };
                                let Some(id) = ids.get(old) else { return false };
                                *part = format!("{id}/{what}").into();
                                true
                            });
                        }
                    }
                }
            }
            match rows.iter_mut().find(|r| r.is_made()) {
                Some(made) => drop(made.value.insert("name".into(), name.clone().into())),
                None => rows.insert(0, Row { id: new_id(), at: first, parts: Vec::new(), value: row }),
            }
            (list.rows, list.rest) = (rows, from.rest.clone());
            // (The side its sidebar is on, kept by theme.)
            let mut sides =
                self.item(SETTINGS, "sidebarSides").and_then(|v| v.as_object().cloned()).unwrap_or_default();
            if let Some(side) = sides.get(copy).cloned() {
                if sides.len() >= THEMES_MAX {
                    return Err("too many themes with a sidebar side of their own");
                }
                sides.insert(id.clone(), side);
                let value = Value::Object(sides);
                changes.push(Change::Set { collection: SETTINGS, id: "sidebarSides".into(), value });
            }
            if let Some(only) = text("row") {
                let mut from = from;
                let turned = from
                    .turn(&[only.to_owned()], None, false, "switch", String::new(), &how)
                    .ok_or("no such change to move")?;
                taken_out = turned.id.into();
                changes.extend(from.changes(self)?);
            }
        } else {
            let asked: Vec<Value> = values_asked(&t, &base, payload.get("values"));
            let (parts, out) = fitting(&t, &base, &asked);
            left = out;
            list.rows.push(Row { id: new_id(), at: now, parts, value: row });
        }
        changes.extend(list.changes(self)?);
        let mut value = json!({ "name": name, "base": base, "at": crate::protocol::number(now) });
        let o = value.as_object_mut().expect("an object");
        if let Some(wish) = how.wish {
            o.insert("wish".into(), cut(wish, WISH_MAX).into());
        }
        if let Some(space) = &space {
            o.insert("from".into(), space.theme.as_deref().map_or(Value::Null, Value::from));
            changes.extend(worn(self, &id, true, false, |s| {
                if s.id == space.id {
                    s.theme = Some(id.as_str().into());
                }
            }));
        }
        changes.push(Change::Set { collection: MADE_THEMES, id: id.clone(), value });
        hold(self, &t, &all, &mut changes);
        let mut result = json!({ "theme": id, "name": name, "base": base });
        if !left.is_empty() {
            result["left"] = left.into();
        }
        let mut undo = json!({ "made": id });
        if !taken_out.is_null() {
            undo["change"] = taken_out.clone();
            result["change"] = taken_out;
        }
        self.keep_undo(undo, "", payload, now);
        Ok(self.answered(result, changes))
    }

    /// `theme.delete { theme }`: marked as deleted, its spaces back to what they wore; `{ back: true }`: put back, and worn
    /// again where nothing else was chosen since; `{ forever: true }`: gone for good, its list too. `{ theme, spaces }`.
    pub(super) fn theme_delete(&self, payload: &Value) -> Result<Performed, &'static str> {
        let id = payload.get("theme").and_then(Value::as_str).unwrap_or("");
        let is = |key: &str| payload.get(key) == Some(&Value::Bool(true));
        let value = self.item(MADE_THEMES, id).ok_or("only a theme of your own can be deleted")?;
        let now = self.clock();
        if is("forever") {
            let mut changes = self.worn_no_more(id, &value);
            changes.extend(gone(self, &[id.to_owned()]));
            return Ok(self.answered(json!({ "theme": id }), changes));
        }
        if is("back") {
            if listed(self).len() >= MADE_MAX {
                return Err("too many themes of your own: delete one first");
            }
            let (changes, spaces) = put_back(self, id, value).ok_or("that theme isn't deleted")?;
            self.keep_undo(json!({ "made": id }), "", payload, now);
            return Ok(self.answered(json!({ "theme": id, "spaces": spaces }), changes));
        }
        if is_removed(&value) {
            return Ok(self.answered(json!({ "theme": id, "same": true }), Vec::new()));
        }
        let words = format!("Deleted “{}”", value.get("name").and_then(Value::as_str).unwrap_or("Theme"));
        let spaces = self.spaces_of(id);
        let changes = self.removed(id, value, now);
        self.keep_undo(json!({ "made": id, "back": true }), &words, payload, now);
        Ok(self.answered(json!({ "theme": id, "spaces": spaces }), changes))
    }

    /// A made theme marked as deleted, and its spaces given what they wore before.
    fn removed(&self, id: &str, mut value: Value, now: f64) -> Vec<Change> {
        let mut changes = self.worn_no_more(id, &value);
        let state = self.state();
        let spaces: Vec<&str> =
            state.spaces.iter().filter(|s| s.theme.as_deref() == Some(id)).map(|s| &*s.id).collect();
        if let Some(o) = value.as_object_mut() {
            o.insert("removed".into(), crate::protocol::number(now).unwrap_or(Value::Null));
            o.insert("spaces".into(), json!(spaces));
            if self.usual_theme() == id {
                o.insert("usual".into(), true.into());
            }
        }
        changes.push(Change::Set { collection: MADE_THEMES, id: id.into(), value });
        changes
    }

    fn worn_no_more(&self, id: &str, value: &Value) -> Vec<Change> {
        let before = before(self, id, value);
        let usual = self.usual_theme() == id;
        let mut out = worn(self, id, false, usual, |s| {
            if s.theme.as_deref() == Some(id) {
                s.theme = before.as_str().map(Into::into);
            }
        });
        if usual {
            out.push(Change::Deleted { collection: SETTINGS, id: "theme".into() });
        }
        out
    }
}

/// What a made theme's spaces wear without it: what its first one wore before, if that's still there.
fn before(lib: &Library, id: &str, value: &Value) -> Value {
    let from = value.get("from").and_then(Value::as_str).filter(|f| *f != id && theme_id_ok(f));
    from.filter(|f| !f.starts_with("made-") || is_live(lib, f)).map_or(Value::Null, Value::from)
}

/// A deleted theme put back, worn again in the spaces that had it and haven't chosen another since.
fn put_back(lib: &Library, id: &str, mut value: Value) -> Option<(Vec<Change>, Vec<Value>)> {
    if !is_removed(&value) {
        return None;
    }
    let before = before(lib, id, &value);
    let o = value.as_object_mut()?;
    o.shift_remove("removed");
    let had = o.shift_remove("spaces").and_then(|v| v.as_array().cloned()).unwrap_or_default();
    let usual = o.shift_remove("usual").is_some() && lib.item(SETTINGS, "theme").is_none();
    let mut spaces = Vec::new();
    let mut changes = worn(lib, id, true, usual, |s| {
        if had.iter().any(|x| x.as_str() == Some(&*s.id)) && s.theme.as_deref() == before.as_str() {
            s.theme = Some(id.into());
            spaces.push(json!({ "id": &*s.id, "name": &*s.name }));
        }
    });
    if usual {
        changes.push(Change::Set { collection: SETTINGS, id: "theme".into(), value: id.into() });
    }
    changes.push(Change::Set { collection: MADE_THEMES, id: id.into(), value });
    Some((changes, spaces))
}

/// The person's last change undone: a theme made deleted again, a deleted one put back.
pub(super) fn taken_back(lib: &Library, id: &str, own: &Value, now: f64) -> Option<Vec<Change>> {
    let value = lib.item(MADE_THEMES, id)?;
    if own.get("back").is_some() {
        // Another theme can have taken its place before the toast's Undo is pressed.
        if listed(lib).len() >= MADE_MAX {
            return None;
        }
        return put_back(lib, id, value).map(|(changes, _)| changes);
    }
    (!is_removed(&value)).then(|| lib.removed(id, value, now))
}

/// All there is of these themes, deleted for good. Their sides share one setting, so take them out together.
fn gone(lib: &Library, ids: &[String]) -> Vec<Change> {
    if ids.is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    for id in ids {
        out.push(Change::Deleted { collection: MADE_THEMES, id: id.clone() });
        if lib.item(THEME_SETTINGS, id).is_some() {
            out.push(Change::Deleted { collection: THEME_SETTINGS, id: id.clone() });
        }
    }
    for (id, v) in lib.live(CHANGES) {
        let theme = v.get("of").and_then(Value::as_str).and_then(|of| of.strip_prefix(THEME));
        if theme.is_some_and(|t| ids.iter().any(|id| id == t)) {
            out.push(Change::Deleted { collection: CHANGES, id });
        }
    }
    if let Some(Value::Object(mut sides)) = lib.item(SETTINGS, "sidebarSides") {
        let had = sides.len();
        sides.retain(|id, _| !ids.contains(id));
        if sides.len() < had {
            let id = "sidebarSides".to_owned();
            out.push(if sides.is_empty() {
                Change::Deleted { collection: SETTINGS, id }
            } else {
                Change::Set { collection: SETTINGS, id, value: sides.into() }
            });
        }
    }
    out
}

/// Those deleted two months ago, let go for good (as Margin opens).
pub(super) fn let_go(lib: &Library, now: f64) -> bool {
    let old = |v: &Value| v.get("removed").and_then(Value::as_f64).is_some_and(|r| now - r > DAYS_KEPT * 86_400_000.0);
    let ids: Vec<String> = lib.live(MADE_THEMES).into_iter().filter(|(_, v)| old(v)).map(|(id, _)| id).collect();
    !lib.commit(&gone(lib, &ids)).is_empty()
}

/// `values` as parts: a number for a field of choices is steps on from the theme's own, anything else its value.
fn values_asked(t: &Table, base: &str, values: Option<&Value>) -> Vec<Value> {
    let values = values.and_then(Value::as_object).into_iter().flatten();
    let part = |(what, v): (&String, &Value)| {
        let steps = v.is_number() && t.field(base, what).is_some_and(|f| f.kind == fields::Kind::Choice);
        json!({ "what": what, if steps { "by" } else { "to" }: v })
    };
    values.map(part).collect()
}

#[cfg(test)]
#[path = "made_themes_tests.rs"]
mod tests;
