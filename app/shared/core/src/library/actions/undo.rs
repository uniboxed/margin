//! Undo: the person's last changes of the library, each put back whole by one press (the toast's Undo, or ⌘Z while
//! Margin has the keys). Kept in memory while Margin runs, beside the library ([`crate::library::Library`]), never in
//! its set.
//!
//! - **What's kept** is what an action changed and nothing else: each record as it was before and as the action left it
//!   ([`Record`]). Putting it back touches only those: a record the action removed comes back, one it made goes, and of
//!   one it changed only the fields it changed, and only where they're still as it left them. So a title that came in,
//!   or a tab opened since, stays. How a split's panes lie is one field in this, a divider moved since a part of it.
//! - **Which actions**: the ones [`words`] knows, asked by the person: the session marks those with `undo` in the
//!   payload (session/ui.rs), so what Margin closes by itself (the auto-archive) is never offered. Any other action is
//!   kept too when the page gives it words of its own (`undo: { words, group? }`): several requests with the same
//!   `group` are one change, undone together.
//! - **What it says** (`words`): what the toast shows. Empty for a change whose result is in sight or has its own way
//!   back (a row dragged in its list; a space renamed; one page closed, ⇧⌘T's): no toast, ⌘Z all the same.
//! - **Closed pages** come back as rows that aren't open, in their places, and only the one that was in front is shown.
//!   A page brought back meanwhile (⇧⌘T, the Library) isn't brought back twice.
//! - **A tab the change made and that's been opened**, by it or since, stays, with its page: only one never opened goes.
//! - **A page that's a pin's or favorite's** doesn't come back when that one has been opened again since: it has its page.
//! - **A theme's or a setting's change** isn't one of the rules': it's kept as what its own list takes it back with
//!   (library/changes.rs `own_back`), so ⌘Z switches off the very row the list shows.

use super::*;
use crate::library::state::{Folder, state_of};

/// The library's own action (never one of the rules' [`ACTION_NAMES`]): `{ windowId, id?, group? }`, the last change
/// undone, or the one with that id (the toast's), or all of a group (what was asked for in one go: chat/turn.rs).
pub const UNDO: &str = "undo";
/// The actions a person asks for that are undone (what each says: [`words`]); the session marks them (session/ui.rs).
pub const TAKEN: &[&str] = &[
    "addFavorite",
    "addToSplit",
    "arrangeSplit",
    "breakOutSplit",
    "clearToday",
    "closeSplitPane",
    "closeTab",
    "createFolder",
    "createSplit",
    "deleteFolder",
    "deleteSpace",
    "moveFavorite",
    "moveFolder",
    "movePin",
    "moveTab",
    "moveTabToSpace",
    "moveToSpace",
    "nestFolder",
    "newTab",
    "orderSpaces",
    "pinFavorite",
    "pinTab",
    "removeArchive",
    "removeFavorite",
    "removeFromSplit",
    "renameFavorite",
    "renameFolder",
    "renamePin",
    "renameSpace",
    "renameTab",
    "setFolderIcon",
    "setSpaceProfile",
    "setSpaceTheme",
    "swapSplit",
    "toggleSplitAxis",
    "unpin",
];
/// The changes kept, at most.
const KEPT: usize = 30;
const WORDS_MAX: usize = 140;
const GROUP_MAX: usize = 64;

/// One record of the library's an action changed: its value before and after, none where it wasn't there.
struct Record {
    collection: &'static str,
    id: String,
    before: Option<Value>,
    after: Option<Value>,
}

impl Record {
    /// Try then Put Back can leave a new memory of another theme. There's nothing on screen to undo in that case.
    /// A real change still keeps both complete records, including all of the space's remembered backgrounds.
    fn taken_back(&self) -> bool {
        if self.collection == "spaces"
            && let (Some(Value::Object(a)), Some(Value::Object(b))) = (&self.before, &self.after)
        {
            return a.keys().chain(b.keys()).all(|k| k == "backgrounds" || same(a.get(k), b.get(k)));
        }
        same(self.before.as_ref(), self.after.as_ref())
    }
}

struct Entry {
    id: u64,
    window: Value,
    words: String,
    group: Option<String>,
    at: f64,
    /// The item that was in front in that window's space.
    front: Option<String>,
    records: Vec<Record>,
    /// A change of a theme or a setting: its own way back.
    own: Option<Value>,
}

/// The changes that can be undone, the last one last.
#[derive(Default)]
pub struct Undo {
    entries: Vec<Entry>,
    last: u64,
}

impl Undo {
    /// An action (its name, its payload) just done, before it's stored: kept when the person asked for it and it can be
    /// undone. `before`: a record as it's stored now.
    pub fn keep(
        &mut self,
        s: &LibState,
        (action, payload): (&str, &Value),
        out: &Outcome,
        before: &dyn Fn(&str, &str) -> Option<Value>,
        at: f64,
        compare: &dyn LocaleCompare,
    ) {
        let Some(asked) = payload.get("undo").and_then(Value::as_object) else { return };
        if out.changes.is_empty() {
            return;
        }
        let given = asked.get("words").and_then(Value::as_str).map(|w| js::slice16(js::trim(w), WORDS_MAX).to_owned());
        let Some(words) = given.or_else(|| words(s, action, payload, out)) else { return };
        let group = some_id(asked.get("group").and_then(Value::as_str)).map(|g| js::slice16(g, GROUP_MAX).to_owned());
        let window = asked.get("window").filter(|w| w.is_i64()).cloned().unwrap_or(Value::Null);
        let shown = window_space(s, window.as_i64().map(|w| w.to_string()).as_deref());
        let front =
            shown.and_then(|sp| kept::front_item_of(s.kept.values(), sp, None, compare)).map(|k| k.id.to_string());
        let records = out.changes.iter().map(|c| Record {
            collection: c.collection(),
            id: c.id().to_owned(),
            before: before(c.collection(), c.id()),
            after: match c {
                Change::Set { value, .. } => Some(value.clone()),
                Change::Deleted { .. } => None,
            },
        });
        if let Some(e) = self.entries.last_mut().filter(|e| group.is_some() && e.group == group) {
            for r in records {
                match e.records.iter_mut().find(|x| x.collection == r.collection && x.id == r.id) {
                    Some(had) => had.after = r.after,
                    None => e.records.push(r),
                }
            }
            e.at = at;
            // (Taken back meanwhile by the page itself, as Edit Theme Color's own ⌘Z does: nothing left of it to undo.)
            if e.records.iter().all(Record::taken_back) {
                self.entries.pop();
            }
            return;
        }
        let records = records.collect();
        self.push(Entry { id: 0, window, words, group, at, front, records, own: None });
    }

    /// A change of a theme or a setting, just done. One that goes on with the last (a dragged slider: the same row) is
    /// that one.
    pub fn keep_own(&mut self, own: Value, words: &str, window: Option<&Value>, at: f64) {
        self.entries.retain(|e| e.own.as_ref() != Some(&own));
        let window = window.filter(|w| w.is_i64()).cloned().unwrap_or(Value::Null);
        let words = words.to_owned();
        self.push(Entry { id: 0, window, words, group: None, at, front: None, records: Vec::new(), own: Some(own) });
    }

    fn push(&mut self, e: Entry) {
        self.last += 1;
        self.entries.push(Entry { id: self.last, ..e });
        if self.entries.len() > KEPT {
            self.entries.remove(0);
        }
    }

    /// What a window's state says of it (its key `undo`, no braces around): the last change, none: nothing to undo.
    pub fn text(&self) -> Option<String> {
        let e = self.entries.last()?;
        let at = crate::protocol::number(e.at).unwrap_or(Value::Null);
        Some(format!("\"undo\":{}", json!({ "id": e.id, "window": e.window, "words": e.words, "at": at })))
    }

    /// A group's changes made into one, where something else was changed between them: undone together, whatever came
    /// between them stays.
    fn join(&mut self, group: &str) {
        let is = |e: &Entry| e.group.as_deref() == Some(group);
        let Some(first) = self.entries.iter().position(is) else { return };
        let mut at = first + 1;
        while at < self.entries.len() {
            if !is(&self.entries[at]) {
                at += 1;
                continue;
            }
            let later = self.entries.remove(at);
            let e = &mut self.entries[first];
            for r in later.records {
                match e.records.iter_mut().find(|x| x.collection == r.collection && x.id == r.id) {
                    Some(had) => had.after = r.after,
                    None => e.records.push(r),
                }
            }
        }
    }

    /// The last change undone (or the one the payload's `id` or `group` names), on the library as it is now (`s`, its
    /// `values`): one with nothing left to put back is passed over. `own` takes back a theme or setting through
    /// its list. The result is null when nothing was undone.
    pub fn perform(
        &mut self,
        s: &LibState,
        values: &Map<String, Value>,
        payload: &Value,
        now: f64,
        compare: &dyn LocaleCompare,
        own: &dyn Fn(&Value) -> Option<Vec<Change>>,
    ) -> Outcome {
        let empty = Map::new();
        let p = payload.as_object().unwrap_or(&empty);
        let mut cx = Cx { p, now, ids: Ids::new(Vec::new()), requests: Vec::new(), compare };
        if let Some(group) = p.get("group").and_then(Value::as_str) {
            self.join(group);
        }
        let named = match p.get("group").and_then(Value::as_str) {
            Some(group) => Some(self.entries.iter().find(|e| e.group.as_deref() == Some(group)).map(|e| e.id)),
            None => p.get("id").filter(|v| !v.is_null()).map(Value::as_u64),
        };
        loop {
            let at = match named {
                Some(id) => self.entries.iter().position(|e| Some(e.id) == id),
                None => self.entries.len().checked_sub(1),
            };
            let Some(at) = at else { break };
            let e = self.entries.remove(at);
            // An add-on is outside LibState. Restore it whole, only if it is still exactly what was saved.
            // Mixing fields across revisions could join one version’s code to another version’s permissions.
            let collection = crate::library::add_ons::COLLECTION;
            let mut changes = Vec::new();
            for r in &e.records {
                if r.collection != collection || values.get(collection).and_then(|v| v.get(&r.id)) != r.after.as_ref() {
                    continue;
                }
                let id = r.id.clone();
                changes.push(match &r.before {
                    Some(value) => Change::Set { collection, id, value: value.clone() },
                    None => Change::Deleted { collection, id },
                });
            }
            // A named Undo can reach past a later change. Never restore two shortcuts for one key
            // or a twenty-fifth add-on. Check the whole group, including removals, before changing it.
            if !changes.is_empty() {
                let mut keys: Vec<_> = values
                    .get(collection)
                    .and_then(Value::as_object)
                    .into_iter()
                    .flat_map(|rows| rows.iter())
                    .filter(|(id, _)| !changes.iter().any(|c| c.id() == *id))
                    .map(|(_, row)| row["key"].as_str())
                    .collect();
                keys.extend(changes.iter().filter_map(|c| match c {
                    Change::Set { value, .. } => Some(value["key"].as_str()),
                    Change::Deleted { .. } => None,
                }));
                let mut taken = std::collections::HashSet::new();
                let full = keys.len() > crate::library::add_ons::LIMIT;
                if full || keys.iter().flatten().any(|k| !taken.insert(k)) {
                    self.entries.insert(at, e);
                    return Outcome::failed(
                        if full { "Remove an add-on first." } else { "Another add-on uses that shortcut." }.into(),
                    );
                }
            }
            let mut next = put_back(s, &e, values, &cx);
            let mut besides = e.own.as_ref().and_then(own);
            // The default lives beside the migration mark, outside the model's ordinary collections.
            for r in &e.records {
                if r.collection == "imports"
                    && r.id == "webPages"
                    && values.get("imports").and_then(|v| v.get("webPages")) == r.after.as_ref()
                {
                    let back = match &r.before {
                        Some(v) => Change::Set { collection: "imports", id: r.id.clone(), value: v.clone() },
                        None => Change::Deleted { collection: "imports", id: r.id.clone() },
                    };
                    besides.get_or_insert_with(Vec::new).push(back);
                }
            }
            if changes.is_empty() && next.is_none() && besides.is_none() && named.is_none() {
                continue;
            }
            if let (Some(after), Some(front)) = (&next, front_again(s, &e, &cx))
                && let Some(k) = after.kept.get(front).cloned()
            {
                cx.push(item_request("activateTab", cx.window_id(), &k));
                next = Some(used(after, front, cx.win().as_deref(), now));
            }
            if let Some(after) = next {
                changes.extend(diff(s, &after));
            }
            changes.extend(besides.into_iter().flatten());
            let result = if changes.is_empty() { Value::Null } else { json!({ "id": e.id }) };
            return Outcome { ok: true, result, error: None, changes, requests: cx.requests };
        }
        Outcome { ok: true, result: Value::Null, error: None, changes: Vec::new(), requests: Vec::new() }
    }
}

/// The library with `e`'s records put back; none when none of them is to be.
fn put_back(s: &LibState, e: &Entry, values: &Map<String, Value>, cx: &Cx) -> Option<LibState> {
    let mut values = values.clone();
    let here = |values: &Map<String, Value>, c: &str, id: &str| values.get(c).and_then(|l| l.get(id)).cloned();
    let text = |v: &Value, key: &str| v.get(key).and_then(Value::as_str).unwrap_or("").to_owned();
    // The pages archived then and out of the archive now: opened again since.
    let mut opened: Vec<String> = e
        .records
        .iter()
        .filter(|r| r.collection == "archive" && r.before.is_none() && here(&values, "archive", &r.id).is_none())
        .filter_map(|r| r.after.as_ref().map(|a| text(a, "url")))
        .collect();
    let mut returned: Vec<(&'static str, &str)> = Vec::new();
    let mut any = false;
    for r in &e.records {
        if r.collection == crate::library::add_ons::COLLECTION {
            continue;
        }
        let now = here(&values, r.collection, &r.id);
        let back = match (&r.before, &r.after, now) {
            (None, Some(after), Some(now))
                if r.collection == "tabs"
                    && (after.get("lastUsed").and_then(Value::as_f64) > Some(0.0)
                        || !same(now.get("lastUsed"), after.get("lastUsed"))) =>
            {
                Some(bound_again(e, after, now))
            }
            (None, _, Some(_)) => None,
            (Some(before), None, None) => {
                if r.collection == "tabs" {
                    if open_again(&values, before) {
                        continue;
                    }
                    let url = text(before, "url");
                    if let Some(i) = opened.iter().position(|u| *u == url) {
                        opened.remove(i);
                        continue;
                    }
                }
                returned.push((r.collection, &r.id));
                Some(before.clone())
            }
            (Some(before), Some(after), Some(now)) => {
                let split = r.collection == "splits" && laid(Some(before)) != laid(Some(after));
                let left = if split && lie(after) == lie(&now) { dividers_as(after, &now) } else { now.clone() };
                let back = unchanged_back(before, after, &left);
                if back == now {
                    continue;
                }
                Some(back)
            }
            _ => continue,
        };
        any = true;
        let list = values.entry(r.collection).or_insert_with(|| Value::Object(Map::new()));
        let Some(list) = list.as_object_mut() else { continue };
        match back {
            Some(v) => {
                list.insert(r.id.clone(), v);
                list.sort_keys();
            }
            None => {
                list.shift_remove(&r.id);
            }
        }
    }
    if !any {
        return None;
    }
    let mut next = state_of(&values, cx.compare);
    // (What came back, checked against what's there now: a space gone since, an address pinned again since.)
    let home: Option<Str> = window_space(&next, cx.win().as_deref()).map(Str::from);
    let came = |c: &str, id: &str| returned.iter().any(|(rc, rid)| *rc == c && *rid == id);
    if let Some(home) = home {
        let lost = |id: &Str| !has_space(&next, id);
        let items: Vec<Rc<Item>> =
            next.kept.values().filter(|k| came("tabs", &k.id) && lost(&k.space_id)).cloned().collect();
        let pins = next.pins.iter().map(|p| match came("pins", &p.id) && lost(&p.space_id) {
            true => Rc::new(Pin { space_id: home.clone(), folder_id: None, ..(**p).clone() }),
            false => p.clone(),
        });
        let folders = next.folders.iter().map(|f| match came("folders", &f.id) && lost(&f.space_id) {
            true => Rc::new(Folder { space_id: home.clone(), parent_id: None, ..(**f).clone() }),
            false => f.clone(),
        });
        let (pins, folders) = (Rc::new(pins.collect()), Rc::new(folders.collect()));
        (next.pins, next.folders) = (pins, folders);
        for k in items {
            let k = Rc::new(Item { space_id: home.clone(), ..(*k).clone() });
            Rc::make_mut(&mut next.kept).insert(k.id.clone(), k);
        }
    }
    let twice_pinned = |p: &Pin| {
        came("pins", &p.id)
            && s.pins.iter().any(|x| x.space_id == p.space_id && js::normalize_url(&x.url) == js::normalize_url(&p.url))
    };
    if next.pins.iter().any(|p| twice_pinned(p)) {
        next.pins = Rc::new(next.pins.iter().filter(|p| !twice_pinned(p)).cloned().collect());
    }
    let twice_favorite = |f: &Favorite| {
        came("favorites", &f.id)
            && s.favorites.iter().any(|x| {
                favorites::scope_of(x) == favorites::scope_of(f)
                    && js::normalize_url(&x.url) == js::normalize_url(&f.url)
            })
    };
    if next.favorites.iter().any(|f| twice_favorite(f)) {
        next.favorites = Rc::new(next.favorites.iter().filter(|f| !twice_favorite(f)).cloned().collect());
    }
    Some(splits::settle_splits(&super::super::model::settle_bindings(&next)))
}

/// The pin or favorite this page was the open one of has another now.
fn open_again(values: &Map<String, Value>, tab: &Value) -> bool {
    let own = |k: &Value, key: &str| {
        let id = tab.get(key).filter(|v| v.as_str().is_some_and(|id| !id.is_empty()));
        id.is_some() && k.get(key) == id && k.get("spaceId") == tab.get("spaceId")
    };
    let tabs = values.get("tabs").and_then(Value::as_object);
    tabs.is_some_and(|l| l.values().any(|k| own(k, "pinnedBy") || own(k, "favoriteId")))
}

/// A tab the action made (a pin or favorite that wasn't open, dropped on the tabs) and opened since, `now`: it stays, or
/// its page would be on screen with no row. It's the open page of the pin or favorite that comes back.
fn bound_again(e: &Entry, after: &Value, mut now: Value) -> Value {
    let url = |v: &Value| js::normalize_url(v.get("url").and_then(Value::as_str).unwrap_or("")).into_owned();
    let of = |r: &&Record| r.after.is_none() && r.before.as_ref().is_some_and(|b| url(b) == url(after));
    let back = |c: &str| e.records.iter().find(|r| r.collection == c && of(r)).map(|r| json!(r.id));
    let (pin, favorite) = (back("pins"), back("favorites"));
    if let Some(tab) = now.as_object_mut()
        && !tab.contains_key("pinnedBy")
        && !tab.contains_key("favoriteId")
    {
        match (pin, favorite) {
            (Some(id), _) => drop(tab.insert("pinnedBy".into(), id)),
            (_, Some(id)) => drop(tab.insert("favoriteId".into(), id)),
            _ => {}
        }
    }
    now
}

/// A record as it is now with what the action changed in it put back: each field it changed that's still as it left it.
fn unchanged_back(before: &Value, after: &Value, now: &Value) -> Value {
    let (Some(b), Some(a), Some(n)) = (before.as_object(), after.as_object(), now.as_object()) else {
        return if same(Some(now), Some(after)) { before.clone() } else { now.clone() };
    };
    let mut out = n.clone();
    for key in b.keys().chain(a.keys().filter(|k| !b.contains_key(*k))) {
        if same(b.get(key), a.get(key)) || !same(n.get(key), a.get(key)) {
            continue;
        }
        match b.get(key) {
            Some(v) => out.insert(key.clone(), v.clone()),
            None => out.shift_remove(key),
        };
    }
    Value::Object(out)
}

/// How a split's panes are laid out in a record: their order, which way they run, their tree, each one's share.
const LAID: [&str; 4] = ["panes", "axis", "tree", "ratios"];

fn laid(split: Option<&Value>) -> [Option<&Value>; 4] {
    LAID.map(|k| split.and_then(|v| v.get(k)))
}

/// The same with no shares: what only a divider moved leaves as it is.
fn lie(split: &Value) -> [Option<Value>; 3] {
    fn bare(v: &Value) -> Value {
        match v {
            Value::Array(l) => l.iter().map(bare).collect(),
            Value::Object(o) => {
                Value::Object(o.iter().filter(|(k, _)| *k != "ratios").map(|(k, v)| (k.clone(), bare(v))).collect())
            }
            v => v.clone(),
        }
    }
    ["panes", "axis", "tree"].map(|k| split.get(k).map(bare))
}

/// A split as it is now, its dividers where the action left them. (One dragged since is part of the arrangement that's
/// taken back, and no change of its own to undo: its shares alone kept the whole arrangement.)
fn dividers_as(after: &Value, now: &Value) -> Value {
    let mut out = now.clone();
    if let (Some(o), Some(a)) = (out.as_object_mut(), after.as_object()) {
        for k in ["tree", "ratios"] {
            match a.get(k) {
                Some(v) => drop(o.insert(k.into(), v.clone())),
                None => drop(o.shift_remove(k)),
            }
        }
    }
    out
}

/// The same value, a number whichever way it's written (`5`, `5.0`).
fn same(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (Some(Value::Number(a)), Some(Value::Number(b))) => a.as_f64() == b.as_f64(),
        _ => a == b,
    }
}

/// The item shown again once `e` is undone: the one in front when it was done, if that closed it, moved it to another
/// space, or changed the split that's on screen now. None: what's shown stays.
fn front_again<'e>(s: &LibState, e: &'e Entry, cx: &Cx) -> Option<&'e str> {
    let front = e.front.as_deref()?;
    let closed = |r: &&Record| r.collection == "tabs" && r.id == front && r.before.is_some() && r.after.is_none();
    if e.records.iter().any(|r| closed(&r)) {
        return (!s.kept.contains_key(front)).then_some(front);
    }
    let space = |v: &'e Option<Value>| v.as_ref().and_then(|v| v.get("spaceId"));
    let left = |r: &&Record| r.collection == "tabs" && r.id == front && r.before.is_some();
    if e.records.iter().find(left).is_some_and(|r| space(&r.before) != space(&r.after)) {
        return Some(front);
    }
    let shown = window_space(s, cx.win().as_deref()).and_then(|sp| front_of(s, sp, None, cx))?;
    let holds = |v: &Option<Value>| {
        let panes = v.as_ref().and_then(|v| v.get("panes")).and_then(Value::as_array);
        panes.is_some_and(|l| l.iter().any(|p| p.as_str() == Some(&*shown.id)))
    };
    // (Its panes, their order or how they lie: laid out anew only when its item is shown.)
    let changed = |r: &'e Record| {
        r.collection == "splits"
            && laid(r.before.as_ref()) != laid(r.after.as_ref())
            && (holds(&r.before) || holds(&r.after))
    };
    e.records.iter().any(changed).then_some(front)
}

/// What an action's undo is offered with; none: an action that isn't undone, or that took nothing away.
fn words(s: &LibState, action: &str, payload: &Value, out: &Outcome) -> Option<String> {
    let gone = |c: &str| -> Vec<&str> {
        let of = |x: &Change| x.collection() == c && matches!(x, Change::Deleted { .. });
        out.changes.iter().filter(|x| of(x)).map(Change::id).collect()
    };
    let space = |key: &str| {
        let id = payload.get(key).and_then(Value::as_str)?;
        space_of(s, id).map(|sp| sp.name.to_string()).filter(|n| !n.is_empty())
    };
    let quiet = Some(String::new());
    if !TAKEN.contains(&action) {
        return None;
    }
    match action {
        "closeTab" | "closeSplitPane" => match gone("tabs")[..] {
            [] => None,
            // (A page has ⇧⌘T too. An app hasn't.)
            [one] => match s.kept.get(one).map(|k| &k.target) {
                Some(LibTarget::App { name, .. }) => Some(format!("Closed {name}")),
                _ => quiet,
            },
            ref many => Some(format!("Closed {} Tabs", many.len())),
        },
        "clearToday" => match gone("tabs").len() {
            0 => None,
            1 => Some("Closed 1 Tab".into()),
            n => Some(format!("Closed {n} Tabs")),
        },
        "unpin" => match gone("pins").len() {
            0 => None,
            1 => Some("Unpinned Tab".into()),
            n => Some(format!("Unpinned {n} Tabs")),
        },
        "removeArchive" => match gone("archive").len() {
            0 => None,
            1 => Some("Deleted Archived Tab".into()),
            n => Some(format!("Deleted {n} Archived Tabs")),
        },
        "removeFavorite" => Some("Removed Favorite".into()),
        "deleteFolder" => Some("Deleted Folder".into()),
        "deleteSpace" => Some(space("spaceId").map_or_else(|| "Deleted Space".into(), |n| format!("Deleted “{n}”"))),
        "moveTabToSpace" | "moveToSpace" => space("spaceId").map(|n| format!("Moved to {n}")).or(quiet),
        // (A pinned page put in a split leaves the pinned area: the one part of it that isn't on screen.)
        "addToSplit" | "createSplit" | "newTab" if !gone("pins").is_empty() => Some("Moved out of Pinned".into()),
        // (A favorite's page put in a split. Any other new tab is closed, not undone.)
        "newTab" if payload.get("split") != Some(&Value::Bool(true)) || payload.get("favoriteId").is_none() => None,
        _ => quiet,
    }
}
