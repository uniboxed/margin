//! One theme's list over the library: opened, brought into line with what's stored, changed, and written with its result in
//! one save; and what a page or Ask may ask of it (`theme.*`: the page's list is app/shared/ui/theme-edit/messages.ts,
//! compared by tests/ask-messages.test.ts), through the page's one door (session/ui.rs `ui_request`) or the library itself.
//!
//! **Brought into line** each time it's opened, and at every start ([`start`]). The list wins, but for what someone else
//! made of the theme's settings since: options changed before there was a list, or by an older Margin, become a row of
//! their own, so nothing looks different. A theme's mark (`mark-<theme>`: `{ of, kind: "mark", is }`) says what the list
//! last made its settings; settings that are something else, and newer, are someone else's.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use serde_json::{Map, Value, json};

use super::super::actions::Outcome;
use super::super::fields::{self, Table};
use super::super::js;
use super::super::object::{Library, Performed};
use super::super::state::theme_id_ok;
use super::super::values::Change;
use super::*;
use crate::data::themes::BUILTINS;
use crate::session::app_settings::{SETTINGS as APP_SETTINGS, THEME_SETTINGS};
use crate::session::window_source::{THEME_KEYS_MAX, THEMES_MAX, drawing_key, theme_value};

/// Who made a change, and what was said.
#[derive(Clone, Copy, Debug, Default)]
pub struct How<'a> {
    pub asked: bool,
    pub wish: Option<&'a str>,
    pub chat: Option<&'a str>,
    pub name: Option<&'a str>,
}

impl<'a> How<'a> {
    pub fn of(payload: &'a Value) -> How<'a> {
        let text = |key: &str| payload.get(key).and_then(Value::as_str).filter(|s| !js::trim(s).is_empty());
        How { asked: text("by") == Some("asked"), wish: text("wish"), chat: text("chat"), name: text("name") }
    }

    /// A row's own part of it.
    pub fn row(&self, of: &str, name: String) -> Map<String, Value> {
        let mut o = Map::new();
        o.insert("of".into(), of.into());
        o.insert("by".into(), if self.asked { "asked" } else { "hand" }.into());
        if let Some(wish) = self.wish {
            o.insert("wish".into(), cut(wish, WISH_MAX).into());
        }
        if let Some(chat) = self.chat {
            o.insert("chat".into(), cut(chat, 64).into());
        }
        o.insert("name".into(), name.into());
        o
    }
}

pub(in crate::library) fn new_id() -> String {
    format!("e-{}", js::random_letters(8))
}

/// A theme's list, open.
pub(in crate::library) struct List {
    pub t: Arc<Table>,
    pub of: String,
    pub theme: String,
    pub base: String,
    pub rows: Vec<Row>,
    /// The theme's settings that aren't the list's (its sidebar's width, an imported theme's own).
    pub rest: Map<String, Value>,
    /// The rows, the settings and the mark as they're stored.
    was: Vec<Row>,
    stored: Option<Map<String, Value>>,
    mark: Option<BTreeMap<String, Value>>,
    now: f64,
}

impl List {
    /// `theme`'s list among `all` the changes at `now`, in line with its settings.
    pub fn open(lib: &Library, t: Arc<Table>, theme: &str, all: &Map<String, Value>, now: f64) -> List {
        let base = lib.base_of(theme);
        List::with_base(lib, t, theme, base, all, now)
    }

    /// The same for one that isn't stored yet.
    pub fn with_base(
        lib: &Library,
        t: Arc<Table>,
        theme: &str,
        base: String,
        all: &Map<String, Value>,
        now: f64,
    ) -> List {
        let of = format!("{THEME}{theme}");
        let rows = rows_of(all, &of);
        let stored = lib.item(THEME_SETTINGS, theme).and_then(|v| v.as_object().cloned());
        let mark = all.get(&mark_id(theme)).filter(|v| is_mark(v)).map(|v| {
            let is = v.get("is").and_then(Value::as_object).into_iter().flatten();
            is.map(|(k, v)| (k.clone(), v.clone())).collect()
        });
        let mut list =
            List { of, theme: theme.into(), base, was: rows.clone(), rows, rest: Map::new(), stored, mark, now, t };
        list.settle(lib);
        list
    }

    fn settle(&mut self, lib: &Library) {
        let kept: BTreeMap<String, String> = self
            .rows
            .iter()
            .flat_map(|r| &r.parts)
            .map(|p| (self.t.key(&self.base, &p.what), p.what.clone()))
            .collect();
        let mut drawn = BTreeMap::new();
        for (k, v) in self.stored.iter().flatten() {
            match self.t.by_key(&self.base, k) {
                Some(f) => {
                    let v = f.value(v, &self.t.colors).unwrap_or_else(|| v.clone());
                    if !f.is_own(&v) {
                        drawn.insert(k.clone(), v);
                    }
                }
                None if kept.contains_key(k) => drop(drawn.insert(k.clone(), v.clone())),
                None => drop(self.rest.insert(k.clone(), v.clone())),
            }
        }
        if self.mark.as_ref().is_some_and(|m| same_look(m, &drawn)) {
            return;
        }
        let made = self.look();
        if same_look(&made, &drawn) {
            return;
        }
        let first = self.rows.is_empty() && self.mark.is_none();
        let set_at = lib.item_time(THEME_SETTINGS, &self.theme).unwrap_or(0.0);
        let listed_at = match &self.mark {
            Some(_) => lib.item_time(CHANGES, &mark_id(&self.theme)).unwrap_or(0.0),
            None => self.rows.iter().filter_map(|r| lib.item_time(CHANGES, &r.id)).fold(0.0, f64::max),
        };
        // (Not newer: a save cut short between the two files. The list's was written first.)
        if !first && set_at <= listed_at {
            return;
        }
        let mut parts = Vec::new();
        for k in made.keys().chain(drawn.keys().filter(|k| !made.contains_key(*k))) {
            if made.get(k).zip(drawn.get(k)).is_some_and(|(a, b)| same(a, b)) {
                continue;
            }
            let f = self.t.by_key(&self.base, k);
            let Some(what) = f.map(|f| f.id.clone()).or_else(|| kept.get(k).cloned()) else { continue };
            let Some(to) = drawn.get(k).cloned().or_else(|| f.map(|f| f.own.clone())) else { continue };
            parts.push(Part::to(&what, to));
        }
        if parts.is_empty() {
            return;
        }
        let name = if first { BEFORE.into() } else { name_of(&self.t, &self.base, &parts) };
        let mut value = How::default().row(&self.of, name);
        if first {
            value.insert("kind".into(), "start".into());
        }
        let at = if first { set_at } else { self.next_at() };
        self.rows.push(Row { id: new_id(), at, parts, value });
    }

    pub fn look(&self) -> BTreeMap<String, Value> {
        look(&self.t, &self.base, &self.rows)
    }

    /// After every row there is, whatever the clock says.
    pub fn next_at(&self) -> f64 {
        self.rows.iter().map(|r| r.at + 1.0).fold(self.now, f64::max)
    }

    /// One change: its row, a new one or the last one's gone on with; none: nothing would be different. Of `parts`, only
    /// those that make a difference are kept.
    pub fn edit(&mut self, parts: Vec<Part>, how: &How) -> Option<Row> {
        let (t, base) = (self.t.clone(), self.base.clone());
        let parts = single(&t, &base, parts);
        let before = self.look();
        let was = |p: &Part| {
            let own = || t.field(&base, &p.what).map(|f| f.own.clone());
            before.get(&t.key(&base, &p.what)).cloned().or_else(own)
        };
        let does = |p: &&Part| {
            let mut then = before.clone();
            put(&t, &base, p, &mut then);
            !same_look(&then, &before)
        };
        let mut kept: Vec<Part> = parts.iter().filter(does).cloned().collect();
        if kept.is_empty() {
            return None;
        }
        for p in &mut kept {
            p.was = was(p);
        }
        let at = self.next_at();
        if how.name.is_none()
            && let Some(last) = self.rows.last().filter(|r| goes_on(r, &parts, self.now, how))
        {
            let mut row = last.clone();
            row.parts.extend(kept);
            row.parts = single(&t, &base, row.parts);
            row.at = at;
            row.edit_at(self.now);
            row.value.insert("name".into(), name_of(&t, &base, &row.parts).into());
            self.rows.pop();
            // (Back where it began: no change at all.)
            let prior = self.look();
            self.rows.push(row.clone());
            if same_look(&self.look(), &prior) {
                self.rows.pop();
            }
            return Some(row);
        }
        kept.truncate(PARTS_MAX);
        let name = how.name.map_or_else(|| name_of(&t, &base, &kept), |n| cut(n, NAME_MAX));
        let mut row = Row { id: new_id(), at, parts: kept, value: how.row(&self.of, name) };
        row.edit_at(self.now);
        self.rows.push(row.clone());
        Some(row)
    }

    /// Rows, or some of their parts, switched off or on ([`super::turn`]), and the row that says so. None: nothing to
    /// switch.
    pub fn turn(
        &mut self,
        refs: &[String],
        whats: Option<&[String]>,
        on: bool,
        why: &str,
        name: String,
        how: &How,
    ) -> Option<Row> {
        let (off, back) = super::turn(&mut self.rows, refs, whats, on);
        if off.is_empty() && back.is_empty() {
            return None;
        }
        let mut value = how.row(&self.of, how.name.map_or(name, |n| cut(n, NAME_MAX)));
        value.insert("kind".into(), "turn".into());
        value.insert("why".into(), why.into());
        value.insert("turned".into(), json!(off));
        value.insert("back".into(), json!(back));
        let row = Row { id: new_id(), at: self.next_at(), parts: Vec::new(), value };
        self.rows.push(row.clone());
        Some(row)
    }

    /// The theme's settings as the list makes them now, with those that aren't its own.
    pub fn settings(&self) -> Map<String, Value> {
        let mut out = self.rest.clone();
        out.extend(self.look().into_iter().filter(|(k, v)| theme_value(k, v)));
        out
    }

    /// What there is to write: the rows that changed, the theme's settings and the mark, for one save. Refused whole when
    /// the settings can't take it.
    pub fn changes(mut self, lib: &Library) -> Result<Vec<Change>, &'static str> {
        tidy(&self.t, &self.base, &mut self.rows, ROWS_MAX);
        let mut out = Vec::new();
        // Most edits touch just one row. Leave the others in their stored form.
        let mut was: BTreeMap<&str, &Row> = self.was.iter().map(|r| (r.id.as_str(), r)).collect();
        for r in &self.rows {
            if was.remove(r.id.as_str()) != Some(r) {
                out.push(Change::Set { collection: CHANGES, id: r.id.clone(), value: r.json() });
            }
        }
        for id in was.into_keys() {
            out.push(Change::Deleted { collection: CHANGES, id: id.into() });
        }
        let is = self.look();
        if is.keys().filter(|k| drawing_key(k)).count() > 12 {
            return Err("too many drawings on this theme");
        }
        let mut next = self.rest;
        next.extend(is.iter().filter(|(k, v)| theme_value(k, v)).map(|(k, v)| (k.clone(), v.clone())));
        let same_as = |m: &Map<String, Value>| {
            m.len() == next.len() && m.iter().all(|(k, v)| next.get(k).is_some_and(|x| same(v, x)))
        };
        // (One kept as its theme's own value is as if it weren't: left as it is.)
        let drawn_same = self.stored.as_ref().is_some_and(|s| {
            let own = |k: &String, v: &Value| self.t.by_key(&self.base, k).is_some_and(|f| f.is_own(v));
            same_as(&s.iter().filter(|(k, v)| !own(k, v)).map(|(k, v)| (k.clone(), v.clone())).collect())
        });
        if !(drawn_same || next.is_empty() && self.stored.is_none()) {
            let had = self.stored.as_ref().map_or(0, Map::len);
            if next.len() > THEME_KEYS_MAX.max(had) {
                return Err("too many of this theme's settings");
            }
            if self.stored.is_none()
                && (self.theme.chars().count() > 60 || lib.live(THEME_SETTINGS).len() >= THEMES_MAX)
            {
                return Err("too many themes");
            }
            let id = self.theme.clone();
            out.push(match next.is_empty() {
                true => Change::Deleted { collection: THEME_SETTINGS, id },
                false => Change::Set { collection: THEME_SETTINGS, id, value: Value::Object(next) },
            });
        }
        let id = mark_id(&self.theme);
        if self.rows.is_empty() && is.is_empty() {
            if self.mark.is_some() {
                out.push(Change::Deleted { collection: CHANGES, id });
            }
        } else if self.mark.as_ref().is_none_or(|m| !same_look(m, &is)) {
            let is: Map<String, Value> = is.into_iter().collect();
            out.push(Change::Set {
                collection: CHANGES,
                id,
                value: json!({ "of": self.of, "kind": "mark", "is": is }),
            });
        }
        Ok(out)
    }
}

fn mark_id(theme: &str) -> String {
    format!("mark-{theme}")
}

/// By hand, a moment later on the same controls. By asking, the next step of the same wish (talk and turn).
fn goes_on(last: &Row, parts: &[Part], now: f64, how: &How) -> bool {
    if !last.kind().is_empty()
        || last.value.contains_key("named")
        || last.parts.iter().any(|p| !p.on || p.what.starts_with("drawing."))
    {
        return false;
    }
    if how.asked {
        return last.text("by") == "asked"
            && how.chat.is_some_and(|id| id.contains(':') && last.text("chat") == id)
            && last.parts.len() + parts.iter().filter(|p| !last.parts.iter().any(|k| k.what == p.what)).count()
                <= PARTS_MAX;
    }
    last.by_hand()
        && last.recent(now)
        && last.parts.len() == parts.len()
        && last.parts.iter().all(|p| parts.iter().any(|x| x.what == p.what))
}

/// The changes past [`ALL_MAX`] in all: the themes with the most rows give up theirs, none of them looking different.
pub(in crate::library) fn hold(lib: &Library, t: &Table, all: &Map<String, Value>, out: &mut Vec<Change>) {
    if all.len() + out.len() <= ALL_MAX {
        return;
    }
    // A slider can pass here many times. Count borrowed rows first and only build lists if they really overflow.
    let mut after: BTreeMap<&str, &Value> = all.iter().map(|(id, v)| (id.as_str(), v)).collect();
    for c in out.iter().filter(|c| c.collection() == CHANGES) {
        match c {
            Change::Set { id, value, .. } => {
                after.insert(id, value);
            }
            Change::Deleted { id, .. } => {
                after.remove(id.as_str());
            }
        }
    }
    let theme_rows = after.iter().filter_map(|(&id, &v)| {
        let of = v.get("of")?.as_str()?;
        (of.starts_with(THEME) && !is_mark(v)).then_some((of, id, v))
    });
    let mut total =
        theme_rows.clone().filter(|(_, _, v)| v.get("kind").and_then(Value::as_str) != Some("turn")).count();
    if total <= ALL_MAX {
        return;
    }
    let mut by: BTreeMap<String, Vec<Row>> = BTreeMap::new();
    for (of, id, value) in theme_rows {
        if let Some(row) = Row::read(id, value) {
            by.entry(of.to_owned()).or_default().push(row);
        }
    }
    for rows in by.values_mut() {
        rows.sort_by(|a, b| a.at.total_cmp(&b.at).then_with(|| a.id.cmp(&b.id)));
    }
    while total > ALL_MAX {
        let Some((of, rows)) = by.iter_mut().max_by_key(|(_, r)| count(&r[..])) else { return };
        let (had, was) = (count(rows), rows.clone());
        // A new copy doesn't yet have a base in the library.
        let theme = &of[THEME.len()..];
        let made = out.iter().find(|c| c.collection() == crate::session::app_settings::MADE_THEMES && c.id() == theme);
        let base = match made {
            Some(Change::Set { value, .. }) => value["base"].as_str().unwrap_or(BUILTINS[0]).to_owned(),
            _ => lib.base_of(theme),
        };
        tidy(t, &base, rows, had.saturating_sub(total - ALL_MAX).max(1));
        if count(rows) == had {
            return;
        }
        total -= had - count(rows);
        for r in rows.iter().filter(|r| !was.contains(r)) {
            out.retain(|c| !(c.collection() == CHANGES && c.id() == r.id));
            out.push(Change::Set { collection: CHANGES, id: r.id.clone(), value: r.json() });
        }
        for w in was.iter().filter(|w| !rows.iter().any(|r| r.id == w.id)) {
            out.retain(|c| !(c.collection() == CHANGES && c.id() == w.id));
            if all.contains_key(&w.id) {
                out.push(Change::Deleted { collection: CHANGES, id: w.id.clone() });
            }
        }
    }
}

/// What a list writes, held to the limit of all lists together.
pub(in crate::library) fn written(
    lib: &Library,
    list: List,
    all: &Map<String, Value>,
) -> Result<Vec<Change>, &'static str> {
    let t = list.t.clone();
    let mut out = list.changes(lib)?;
    if out.iter().any(|c| c.collection() == CHANGES && !all.contains_key(c.id())) {
        hold(lib, &t, all, &mut out);
    }
    Ok(out)
}

/// A theme's options changed in Margin's window (`updateThemeSettings { themeId, patch }`), kept at `at` as a change by
/// hand (or an asked one, when it says so); what isn't the list's (the sidebar's width) as it always was. True: something
/// changed.
pub(crate) fn by_hand(
    lib: &Library,
    t: Arc<Table>,
    theme: &str,
    patch: &Map<String, Value>,
    payload: &Value,
    at: f64,
) -> bool {
    let all = lib.live(CHANGES);
    let mut list = List::open(lib, t.clone(), theme, &all, at);
    let (mut parts, mut besides) = (Vec::new(), Vec::new());
    for (k, v) in patch {
        if drawing_key(k) {
            continue;
        }
        match t.by_key(&list.base, k) {
            // (None of its values: refused, as one that isn't a setting is.)
            Some(f) => {
                let to = if v.is_null() { Some(f.own.clone()) } else { f.value(v, &t.colors) };
                parts.extend(to.map(|to| Part::to(&f.id, to)));
            }
            None => {
                let before = list.rest.get(k).cloned();
                if v.is_null() {
                    list.rest.remove(k);
                } else if theme_value(k, v) && (before.is_some() || list.settings().len() < THEME_KEYS_MAX) {
                    list.rest.insert(k.clone(), v.clone());
                }
                let after = list.rest.get(k).cloned();
                if before != after {
                    besides.push(json!({ "key": k, "before": before, "after": after }));
                }
            }
        }
    }
    let row = list.edit(parts, &How::of(payload));
    let Ok(changes) = written(lib, list, &all) else { return false };
    let entries: Vec<Value> = changes.iter().map(Change::to_json).collect();
    if entries.is_empty() || lib.apply(&entries, at).changed.is_empty() {
        return false;
    }
    if let Some(row) = row {
        let mut own = json!({ "row": row.id });
        if !besides.is_empty() {
            own["set"] = besides.into();
        }
        lib.keep_undo(own, "", payload, at);
    } else if !besides.is_empty() {
        lib.keep_undo(json!({ "theme": theme, "set": besides }), "", payload, at);
    }
    true
}

/// As Margin opens, once what can be changed is known: every theme's list and settings brought into line (a first start's
/// options become their rows), what's too old let go. True: something was written.
pub(crate) fn start(lib: &Library) -> bool {
    let Some(t) = fields::now() else { return false };
    let now = lib.clock();
    let removed = super::super::made_themes::let_go(lib, now);
    let all = lib.live(CHANGES);
    let listed = all.values().filter_map(|v| v.get("of")?.as_str()?.strip_prefix(THEME).map(str::to_owned));
    let themes: BTreeSet<String> = lib.live(THEME_SETTINGS).into_iter().map(|(id, _)| id).chain(listed).collect();
    let mut changes = super::settings::let_go(&all, now);
    for theme in themes {
        // (Refused: that theme stays as it is.)
        changes.extend(List::open(lib, t.clone(), &theme, &all, now).changes(lib).unwrap_or_default());
    }
    hold(lib, &t, &all, &mut changes);
    !lib.commit(&changes).is_empty() || removed
}

/// What the last change by the person is taken back with ([`Library::keep_undo`]'s own); none: nothing of it is left to
/// take back.
pub(in crate::library) fn own_back(lib: &Library, own: &Value, now: f64) -> Option<Vec<Change>> {
    let text = |key: &str| own.get(key).and_then(Value::as_str);
    let some = |c: Vec<Change>| (!c.is_empty()).then_some(c);
    if let Some(refs) = texts(own.get("settings")) {
        let on = own.get("on") == Some(&Value::Bool(true));
        return some(super::settings::turn(lib, &lib.live(CHANGES), &refs, None, on).0);
    }
    if let Some(id) = text("row") {
        let on = own.get("on") == Some(&Value::Bool(true));
        let t = fields::now()?;
        let all = lib.live(CHANGES);
        let of = all.get(id)?.get("of")?.as_str()?;
        let Some(theme) = of.strip_prefix(THEME) else {
            return some(super::settings::turn(lib, &all, &[id.to_owned()], None, on).0);
        };
        let mut list = List::open(lib, t, theme, &all, now);
        let (off, back) = super::turn(&mut list.rows, &[id.to_owned()], None, on);
        if let Some(set) = own.get("set").and_then(Value::as_array) {
            put_back(&mut list.rest, set);
        } else if off.is_empty() && back.is_empty() {
            return None;
        }
        return written(lib, list, &all).ok().and_then(some);
    }
    if let Some(id) = text("made") {
        let mut out = super::super::made_themes::taken_back(lib, id, own, now)?;
        // (The row that went over to it, back where it was.)
        let row = own.get("change").and_then(|row| own_back(lib, &json!({ "row": row }), now));
        out.extend(row.into_iter().flatten());
        return Some(out);
    }
    if let Some((id, was, now)) = text("named").zip(own.get("was")).zip(own.get("now")).map(|((a, b), c)| (a, b, c)) {
        let collection = if own.get("theme").is_some() { crate::session::app_settings::MADE_THEMES } else { CHANGES };
        let mut value = lib.item(collection, id)?;
        let o = value.as_object_mut().filter(|o| o.get("name") == Some(now))?;
        o.insert("name".into(), was.clone());
        return Some(vec![Change::Set { collection, id: id.into(), value }]);
    }
    // Settings with no row (the sidebar's width): each still as it was left.
    let set = own.get("set")?.as_array()?;
    if let Some(theme) = text("theme") {
        let mut stored = lib.item(THEME_SETTINGS, theme).and_then(|v| v.as_object().cloned()).unwrap_or_default();
        if !put_back(&mut stored, set) {
            return None;
        }
        let id = theme.to_owned();
        return Some(vec![if stored.is_empty() {
            Change::Deleted { collection: THEME_SETTINGS, id }
        } else {
            Change::Set { collection: THEME_SETTINGS, id, value: stored.into() }
        }]);
    }
    let mut out = Vec::new();
    for s in set {
        let key = s.get("key")?.as_str()?;
        let (before, after) = (s.get("before").unwrap_or(&Value::Null), s.get("after").unwrap_or(&Value::Null));
        if !same(&lib.item(APP_SETTINGS, key).unwrap_or(Value::Null), after) {
            continue;
        }
        if key == "theme" {
            out.extend(crate::session::app_settings::spaces_in(lib, Some(before)));
        }
        out.push(if before.is_null() {
            Change::Deleted { collection: APP_SETTINGS, id: key.into() }
        } else {
            Change::Set { collection: APP_SETTINGS, id: key.into(), value: before.clone() }
        });
    }
    some(out)
}

/// The part of a theme's patch outside its list (the width, for instance), where nothing changed since.
fn put_back(stored: &mut Map<String, Value>, set: &[Value]) -> bool {
    let mut changed = false;
    for s in set {
        let Some(key) = s.get("key").and_then(Value::as_str) else { continue };
        if !same(stored.get(key).unwrap_or(&Value::Null), &s["after"]) {
            continue;
        }
        if s["before"].is_null() {
            stored.remove(key);
        } else {
            stored.insert(key.into(), s["before"].clone());
        }
        changed = true;
    }
    changed
}

// ---- asked ----------------------------------------------------------------------------------------------------------

fn texts(v: Option<&Value>) -> Option<Vec<String>> {
    v?.as_array().map(|l| l.iter().filter_map(Value::as_str).map(str::to_owned).collect())
}

fn refused(why: &str) -> Performed {
    let error = Some(why.to_owned());
    Performed {
        outcome: Outcome { ok: false, result: Value::Null, error, changes: Vec::new(), requests: Vec::new() },
        changed: BTreeSet::new(),
    }
}

impl Library {
    /// One of [`super::NAMES`] done. Without the table of what can be changed there's no list yet: refused.
    pub(in crate::library) fn theme(&self, action: &str, payload: &Value) -> Performed {
        let Some(t) = fields::now() else { return refused("the themes' fields aren't read yet") };
        let done = match action {
            "theme.changes" if payload.get("of").and_then(Value::as_str) == Some(SETTINGS) => {
                Ok(self.answered(json!({ "changes": super::settings::told(&self.live(CHANGES)) }), Vec::new()))
            }
            "theme.changes" => self.theme_changes(t, payload),
            "theme.look" => self.theme_look(t, payload),
            "theme.change" => self.theme_change(t, payload),
            "theme.turn" => self.theme_turn(t, payload),
            "theme.back" => self.theme_back(t, payload),
            "theme.name" => self.theme_name(payload),
            "theme.make" => self.theme_make(t, payload),
            "theme.delete" => self.delete(t, payload),
            _ => Err("no such request"),
        };
        done.unwrap_or_else(refused)
    }

    pub(in crate::library) fn answered(&self, result: Value, changes: Vec<Change>) -> Performed {
        self.carry_out(Outcome { ok: true, result, error: None, changes, requests: Vec::new() })
    }

    /// The theme asked about: the one named, or the one worn in the space that window shows.
    fn asked_theme(&self, payload: &Value) -> Result<String, &'static str> {
        let id = match payload.get("theme").filter(|v| !v.is_null()) {
            Some(v) => v.as_str().filter(|id| theme_id_ok(id)).ok_or("no such theme")?.to_owned(),
            None => {
                let window = payload.get("windowId").and_then(Value::as_i64).unwrap_or(0);
                self.space_theme(window).map_or_else(|| self.usual_theme(), |t| t.to_string())
            }
        };
        if id.starts_with("made-") && !super::super::made_themes::is_live(self, &id) {
            return Err("no such theme");
        }
        Ok(id)
    }

    /// The theme of a space without one of its own.
    pub(in crate::library) fn usual_theme(&self) -> String {
        let chosen = self.item(APP_SETTINGS, "theme").and_then(|v| v.as_str().map(str::to_owned));
        chosen.unwrap_or_else(|| BUILTINS[0].into())
    }

    /// The spaces that wear a theme: a change to it shows in all of them.
    pub(in crate::library) fn spaces_of(&self, theme: &str) -> Vec<Value> {
        let (state, usual) = (self.state(), self.usual_theme());
        let wears = |s: &&std::rc::Rc<super::super::state::Space>| s.theme.as_deref().unwrap_or(&usual) == theme;
        state.spaces.iter().filter(wears).map(|s| json!({ "id": &*s.id, "name": &*s.name })).collect()
    }

    fn open(&self, t: Arc<Table>, theme: &str) -> (List, Map<String, Value>) {
        let all = self.live(CHANGES);
        (List::open(self, t, theme, &all, self.clock()), all)
    }

    fn theme_changes(&self, t: Arc<Table>, payload: &Value) -> Result<Performed, &'static str> {
        let theme = self.asked_theme(payload)?;
        let (list, all) = self.open(t.clone(), &theme);
        let base = list.base.clone();
        let hidden = payload.get("windowId").and_then(Value::as_i64).is_some_and(|w| self.has_background(w));
        let look = list.look();
        let fields: Map<String, Value> = t
            .of(&base)
            .values()
            .map(|f| (f.id.clone(), look.get(&f.key).cloned().unwrap_or_else(|| f.own.clone())))
            .collect();
        let told = |i: usize, r: &Row| {
            let part = |p: &Part| {
                let mut o = p.json();
                let o_ = o.as_object_mut().expect("an object");
                match t.field(&base, &p.what) {
                    Some(f) => {
                        o_.insert("name".into(), f.say(p.to.as_ref(), p.by).into());
                        if hidden && p.on && f.covered.as_deref() == Some("background") {
                            o_.insert("behind".into(), "background".into());
                        }
                    }
                    None if drawing_key(&t.key(&base, &p.what)) => {
                        // The list and the model get the person's summary, never the code as a label.
                        o_.insert("name".into(), r.name().into());
                        o_.insert("to".into(), true.into());
                        o_.remove("was");
                    }
                    None => drop(o_.insert("gone".into(), true.into())),
                }
                if let Some(c) = covered_by(&list.rows, i, &p.what).filter(|_| p.on) {
                    o_.insert("covered".into(), json!({ "row": c.id, "name": c.name() }));
                }
                o
            };
            let parts: Vec<Value> = r.parts.iter().map(part).collect();
            let mut o = told_row(r);
            o.insert("on".into(), r.is_on().into());
            if r.is_made() {
                o.insert("fixed".into(), true.into());
            }
            // (Its row says so when nothing of it is seen: all that's on lies under the same later one, or is gone.)
            let on: Vec<&Value> = parts.iter().filter(|p| p["on"] == true).collect();
            if let Some(c) = on.first().and_then(|p| p.get("covered"))
                && on.iter().all(|p| p.get("covered") == Some(c))
            {
                o.insert("covered".into(), c.clone());
            }
            if !on.is_empty() && on.iter().all(|p| p.get("gone").is_some()) {
                o.insert("gone".into(), true.into());
            }
            o.insert("parts".into(), Value::Array(parts));
            Value::Object(o)
        };
        let rows = list.rows.iter().enumerate().rev();
        let changes: Vec<Value> = rows.clone().filter(|(_, r)| !r.is_turn()).map(|(i, r)| told(i, r)).collect();
        let turns: Vec<Value> = rows
            .filter(|(_, r)| r.is_turn() && shown_turn(&list.rows, r))
            .map(|(_, r)| {
                let mut o = told_row(r);
                o.insert("why".into(), r.value.get("why").cloned().unwrap_or(Value::Null));
                o.insert("back".into(), still_off(&list.rows, r).into());
                Value::Object(o)
            })
            .collect();
        // (Nothing on but a made theme's own look: as it came.)
        let original = !list.rows.iter().any(|r| !r.is_turn() && !r.is_made() && r.is_on());
        let result = json!({
            "id": theme,
            "name": super::super::made_themes::name(self, &theme),
            "base": base,
            "fields": fields,
            "changes": changes,
            "turns": turns,
            "original": original,
            "spaces": self.spaces_of(&theme),
        });
        // (What bringing it into line made, a first row say, is written now: the row told is the row there is.)
        let changes = written(self, list, &all)?;
        Ok(self.answered(result, changes))
    }

    /// What a theme's settings would be with rows switched (`without`, `only`, or `rows` and `on` as `theme.turn` has
    /// them): a look ahead, nothing written.
    fn theme_look(&self, t: Arc<Table>, payload: &Value) -> Result<Performed, &'static str> {
        let theme = self.asked_theme(payload)?;
        let (mut list, _) = self.open(t, &theme);
        let whats = texts(payload.get("parts"));
        if let Some(only) = texts(payload.get("only")) {
            let all = newer_than(&list.rows, None).unwrap_or_default();
            super::turn(&mut list.rows, &all, None, false);
            super::turn(&mut list.rows, &only, whats.as_deref(), true);
        } else if let Some(without) = texts(payload.get("without")) {
            super::turn(&mut list.rows, &without, whats.as_deref(), false);
        } else if let Some(rows) = texts(payload.get("rows")) {
            super::turn(&mut list.rows, &rows, whats.as_deref(), payload.get("on") == Some(&Value::Bool(true)));
        } else if let Some(to) = payload.get("to").and_then(Value::as_str) {
            let newer = newer_than(&list.rows, (to != "original").then_some(to)).ok_or("no such change")?;
            super::turn(&mut list.rows, &newer, None, false);
        }
        Ok(self.answered(json!({ "theme": theme, "values": list.settings() }), Vec::new()))
    }

    fn theme_change(&self, t: Arc<Table>, payload: &Value) -> Result<Performed, &'static str> {
        let theme = self.asked_theme(payload)?;
        let given = payload.get("parts").and_then(Value::as_array).ok_or("nothing to change")?;
        let (mut list, all) = self.open(t.clone(), &theme);
        // The page checked this against this theme in both lights. A distinct field per drawing makes
        // switches independent, including two edits in the same turn. Only the core supplies the field id.
        let how = How::of(payload);
        let (parts, left) = if let [one] = given.as_slice()
            && one["what"] == "drawing"
        {
            let text = one["to"].as_str().ok_or("missing drawing")?;
            let number = format!("{:013}", list.next_at() as u64);
            if !how.asked
                || how.name.is_none()
                || how.wish.is_none()
                || !BUILTINS.contains(&list.base.as_str())
                || !theme_value(&format!("marginDrawing{number}"), &one["to"])
                || !serde_json::from_str::<Value>(text).is_ok_and(|v| {
                    // (Parts taken out are a whole change by themselves.)
                    let gone = v["remove"].as_array().is_some_and(|a| !a.is_empty() && a.iter().all(Value::is_string));
                    v["part"].is_string() && (gone || v["css"].is_string() || v["html"].is_string())
                })
            {
                return Err("invalid theme drawing");
            }
            (vec![Part::to(&format!("drawing.{number}"), text.into())], Vec::new())
        } else {
            fitting(&t, &list.base, given)
        };
        if parts.is_empty() {
            return Err("this theme has none of that");
        }
        let row = list.edit(parts, &how);
        let changes = written(self, list, &all)?;
        let mut result = change_told(row.as_ref());
        result.insert("theme".into(), theme.clone().into());
        result.insert("spaces".into(), self.spaces_of(&theme).into());
        if !left.is_empty() {
            result.insert("left".into(), left.into());
        }
        Ok(self.changed(result, changes, row.map(|r| json!({ "row": r.id })), payload))
    }

    /// The answer to a change, with its undo kept.
    fn changed(
        &self,
        result: Map<String, Value>,
        changes: Vec<Change>,
        own: Option<Value>,
        payload: &Value,
    ) -> Performed {
        if let Some(own) = own {
            self.keep_undo(own, "", payload, self.clock());
        }
        self.answered(Value::Object(result), changes)
    }

    fn theme_turn(&self, t: Arc<Table>, payload: &Value) -> Result<Performed, &'static str> {
        let rows = texts(payload.get("rows")).filter(|r| !r.is_empty()).ok_or("no such change")?;
        let on = payload.get("on") == Some(&Value::Bool(true));
        let whats = texts(payload.get("parts"));
        let all = self.live(CHANGES);
        let row = |r: &String| all.get(r.split('/').next().unwrap_or(r));
        let of = rows.iter().find_map(|r| row(r)?.get("of")?.as_str()).ok_or("no such change")?;
        let Some(theme) = of.strip_prefix(THEME).map(str::to_owned) else {
            let (changes, turned) = super::settings::turn(self, &all, &rows, whats.as_deref(), on);
            let own = (!turned.is_empty()).then(|| json!({ "settings": turned, "on": !on }));
            let mut result = Map::new();
            let id = turned.first().and_then(|r| r.split_once('/')).map(|(id, _)| id);
            result.insert("change".into(), json!(id));
            if turned.is_empty() {
                result.insert("same".into(), true.into());
            }
            return Ok(self.changed(result, changes, own, payload));
        };
        let mut list = List::open(self, t, &theme, &all, self.clock());
        let names: Vec<String> = list
            .rows
            .iter()
            .filter(|r| rows.iter().any(|x| x.split('/').next() == Some(r.id.as_str())))
            .map(|r| r.name().to_owned())
            .collect();
        let before = list.look();
        let turned = list.turn(&rows, whats.as_deref(), on, "switch", said_together(&names), &How::of(payload));
        self.turned(list, turned, &before, &theme, payload, &all)
    }

    fn theme_back(&self, t: Arc<Table>, payload: &Value) -> Result<Performed, &'static str> {
        let theme = self.asked_theme(payload)?;
        let to = payload.get("to").and_then(Value::as_str).ok_or("no such change")?;
        let (mut list, all) = self.open(t, &theme);
        let here = (to != "original").then_some(to);
        let newer = newer_than(&list.rows, here).ok_or("no such change")?;
        let (why, name) = match here.and_then(|id| list.rows.iter().find(|r| r.id == id)) {
            Some(r) => ("back", cut(&format!("Back to {}", r.name()), NAME_MAX)),
            None => ("original", "Original".into()),
        };
        let before = list.look();
        let turned = list.turn(&newer, None, false, why, name, &How::of(payload));
        self.turned(list, turned, &before, &theme, payload, &all)
    }

    fn turned(
        &self,
        list: List,
        row: Option<Row>,
        before: &BTreeMap<String, Value>,
        theme: &str,
        payload: &Value,
        all: &Map<String, Value>,
    ) -> Result<Performed, &'static str> {
        let mut result = change_told(row.as_ref());
        if let Some(row) = &row {
            result.insert("off".into(), row.refs("turned").len().into());
            result.insert("on".into(), row.refs("back").len().into());
            // (Switched, and nothing looks different: what covers it still does.)
            if same_look(before, &list.look()) {
                result.insert("same".into(), true.into());
            }
        }
        result.insert("theme".into(), theme.into());
        let changes = written(self, list, all)?;
        Ok(self.changed(result, changes, row.map(|r| json!({ "row": r.id })), payload))
    }

    /// Delete All Changes is separate from deleting a theme. Keep the made look and anything outside the list.
    fn delete(&self, t: Arc<Table>, payload: &Value) -> Result<Performed, &'static str> {
        let flags = ["back", "changes", "forever"].into_iter().filter_map(|key| payload.get(key));
        if payload.get("theme").and_then(Value::as_str).is_none()
            || flags.clone().any(|v| !v.is_boolean())
            || flags.filter(|v| **v == true).count() > 1
        {
            return Err("choose what to delete");
        }
        if payload.get("changes") != Some(&Value::Bool(true)) {
            return self.theme_delete(payload);
        }
        let theme = self.asked_theme(payload)?;
        let (mut list, all) = self.open(t, &theme);
        list.rows.retain(Row::is_made);
        let changes = written(self, list, &all)?;
        Ok(self.answered(json!({ "theme": theme }), changes))
    }

    fn theme_name(&self, payload: &Value) -> Result<Performed, &'static str> {
        let name = cut(payload.get("name").and_then(Value::as_str).unwrap_or(""), NAME_MAX);
        if name.is_empty() {
            return Err("a name is missing");
        }
        let (collection, id) = match payload.get("row").and_then(Value::as_str) {
            Some(row) => (CHANGES, row.to_owned()),
            None => (crate::session::app_settings::MADE_THEMES, self.asked_theme(payload)?),
        };
        let mut value =
            self.item(collection, &id).filter(|v| !is_mark(v)).ok_or("only your own themes have a name to change")?;
        let o = value.as_object_mut().ok_or("no such change")?;
        let was = o.insert("name".into(), name.clone().into()).unwrap_or(Value::Null);
        if was == Value::String(name.clone()) {
            return Ok(self.answered(json!({ "name": name, "same": true }), Vec::new()));
        }
        let mut own = json!({ "named": id, "was": was, "now": name });
        let mut changes = Vec::new();
        if collection == CHANGES {
            // (By the person: it stays, whatever the row goes on to be.)
            o.insert("named".into(), true.into());
        } else {
            own["theme"] = true.into();
        }
        changes.push(Change::Set { collection, id, value });
        let mut result = Map::new();
        result.insert("name".into(), name.into());
        Ok(self.changed(result, changes, Some(own), payload))
    }
}

/// A row as a page is told it: all but its parts.
pub(super) fn told_row(r: &Row) -> Map<String, Value> {
    let mut o = Map::new();
    o.insert("id".into(), r.id.clone().into());
    o.insert("at".into(), crate::protocol::number(r.at).unwrap_or(Value::Null));
    for key in ["name", "by", "wish", "chat", "kind", "named"] {
        if let Some(v) = r.value.get(key) {
            o.insert(key.into(), v.clone());
        }
    }
    o
}

/// `{ change, name }`, or that nothing is different.
fn change_told(row: Option<&Row>) -> Map<String, Value> {
    let mut o = Map::new();
    o.insert("change".into(), row.map_or(Value::Null, |r| r.id.clone().into()));
    match row {
        Some(r) => o.insert("name".into(), r.name().into()),
        None => o.insert("same".into(), true.into()),
    };
    o
}

/// The parts asked for that this theme has, with a value it knows, and the things that were left out.
pub(in crate::library) fn fitting(t: &Table, base: &str, given: &[Value]) -> (Vec<Part>, Vec<String>) {
    let (mut parts, mut left) = (Vec::new(), Vec::new());
    for v in given {
        let fits = Part::read(v).and_then(|p| {
            let f = t.field(base, &p.what)?;
            match &p.to {
                Some(to) => Some(Part::to(&p.what, f.value(to, &t.colors)?)),
                None => (f.kind != fields::Kind::Color).then(|| Part::by(&p.what, p.by)),
            }
        });
        match (fits, v.get("what").and_then(Value::as_str)) {
            (Some(p), _) => parts.push(p),
            (None, Some(what)) => left.push(cut(what, 64)),
            (None, None) => {}
        }
    }
    (parts, left)
}
