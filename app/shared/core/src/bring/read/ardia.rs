//! Ardia's sidebar (`session.json`): its profiles are the spaces, each with its tiles (favorites), pinned tabs, pinned
//! folders and open tabs. The windows hold them: a pin is in every window its profile is shown in, and is one all the same.

use std::collections::{HashMap, HashSet};

use serde_json::{Value, json as value};

use super::{Given, ONLY, Take, Wanted, When, favorite, hex, list, text, whole};
use crate::bring::plan::{Maker, Plan, PlanSpace, Profile, Row, Rows, clean, emoji};
use crate::bring::{Why, marks};
use crate::library::js;
use crate::library::state::{Background, background_of};

const FILE: &str = "session.json";
/// Written when the first can't be, and one a day.
const LAST: &str = "session-recovery.json";
const COPIES: &str = "session-backup-*.json";

pub(super) const WANTED: &[Wanted] = &[
    Wanted { path: FILE, take: Take::Bytes, when: When::Always },
    Wanted { path: LAST, take: Take::Bytes, when: When::Spare },
    Wanted { path: COPIES, take: Take::Bytes, when: When::Spare },
];

/// The colours a profile without a theme of its own goes by.
const COLORS: [(&str, &str); 9] = [
    ("plum", "#c07a98"),
    ("blue", "#4691c3"),
    ("purple", "#7873af"),
    ("pink", "#d37b8b"),
    ("red", "#c1575c"),
    ("orange", "#d87249"),
    ("yellow", "#e3ac38"),
    ("green", "#3eb489"),
    ("neutral", "#8e8e93"),
];

pub(super) fn read(app: &str, files: &[Given]) -> Result<Plan, Why> {
    let file = whole(files, FILE, &[LAST, COPIES], |v| {
        let v = session(v);
        v.get("profiles").is_some_and(Value::is_object) && v.get("tabs").is_some_and(|t| t.is_array() || t.is_object())
    })?;
    let root = session(&file);
    let mut maker = Maker::new();
    let mut plan = Plan::new(app);

    let known: HashMap<&str, &Value> =
        root["profiles"].as_object().into_iter().flatten().map(|(id, p)| (id.as_str(), p)).collect();
    let mut seen = HashSet::new();
    let ids = list(root, "profileOrder").iter().filter_map(Value::as_str);
    let ids = ids.chain(root["profiles"].as_object().into_iter().flat_map(|p| p.keys().map(String::as_str)));
    let ids: Vec<&str> = ids.filter(|id| known.contains_key(id) && seen.insert(*id)).collect();

    let mut areas: HashMap<&str, Area> = ids.iter().map(|id| (*id, Area::default())).collect();
    for (id, window) in windows(root) {
        let groups = Groups::new(
            rows(root, "groups")
                .into_iter()
                .filter(|g| text(g.get("windowId")) == id && g.get("pinned").and_then(Value::as_bool) == Some(true)),
        );
        let own: Vec<&Value> = rows(root, "tabs").into_iter().filter(|t| text(t.get("windowId")) == id).collect();
        let by_id: HashMap<&str, &Value> = own.iter().map(|t| (text(t.get("id")), *t)).collect();
        // (In the window's order; one it doesn't list comes last.)
        let listed = list(window, "tabIds").iter().filter_map(|t| by_id.get(t.as_str()?).copied());
        let mut seen = HashSet::new();
        for tab in listed.chain(own.iter().copied()) {
            let (id, profile) = (text(tab.get("id")), text(tab.get("profileId")));
            if let Some(area) = areas.get_mut(profile).filter(|_| seen.insert(id)) {
                area.put(tab, groups.of.get(id).copied(), &groups, profile, &mut plan, &mut maker);
            }
        }
        areas.values_mut().for_each(|a| a.again = true);
    }
    // The pins of a profile no window shows.
    for (id, parked) in root["parkedPins"].as_object().into_iter().flatten() {
        let Some(area) = areas.get_mut(id.as_str()) else { continue };
        let groups = Groups::new(rows(parked, "groups").into_iter());
        for tab in rows(parked, "tabs") {
            let folder = groups.all.get_key_value(text(tab.get("groupId"))).map(|(id, _)| *id);
            area.put(tab, folder, &groups, id, &mut plan, &mut maker);
        }
    }

    for (i, id) in ids.iter().enumerate() {
        let p = known[id];
        let background = background(p);
        let name = clean(text(p.get("name")), 200);
        let name = if name.is_empty() { format!("Space {}", i + 1) } else { name };
        // (Its folder among the files of the browser underneath.)
        let folder = match text(p.get("dataId")) {
            _ if *id == "default" => ONLY.to_owned(),
            "" => format!("Profile {id}"),
            data => format!("Profile {data}"),
        };
        plan.profiles.push(Profile { key: folder.clone(), name: name.clone() });
        plan.spaces.push(PlanSpace {
            key: (*id).to_owned(),
            name,
            emoji: icon(p.get("icon")).unwrap_or_default(),
            color: background.as_ref().and_then(|b| b.colors.first()).map(|c| c.to_string()),
            background: background.map(|b| b.value()),
            profile: Some(folder),
            rows: areas.remove(id).map(|a| a.rows(&mut maker)).unwrap_or_default(),
            other: Vec::new(),
        });
    }
    Ok(maker.finish(plan))
}

/// The session itself: a copy has it inside.
fn session(v: &Value) -> &Value {
    v.get("session").filter(|_| v.get("backupAt").is_some()).unwrap_or(v)
}

/// Its rows: a list, or a table by their ids.
fn rows<'a>(v: &'a Value, key: &str) -> Vec<&'a Value> {
    match v.get(key) {
        Some(Value::Array(l)) => l.iter().collect(),
        Some(Value::Object(o)) => o.values().collect(),
        _ => Vec::new(),
    }
}

/// The windows, the one in front first. (None that's private: its tabs were to leave no trace.)
fn windows(root: &Value) -> Vec<(&str, &Value)> {
    let front = text(root.get("focusedWindowId"));
    let order = list(root, "windowOrder");
    let place = |id: &str| order.iter().position(|o| o.as_str() == Some(id)).unwrap_or(order.len());
    let mut all: Vec<(&str, &Value)> = rows(root, "windows")
        .into_iter()
        .filter(|w| w.get("incognito").and_then(Value::as_bool) != Some(true))
        .map(|w| (text(w.get("id")), w))
        .collect();
    all.sort_by_key(|(id, _)| (*id != front, place(id)));
    all
}

/// A window's pinned folders. A folder's list has the tabs of the folders in it too: a tab is in the innermost.
struct Groups<'a> {
    all: HashMap<&'a str, &'a Value>,
    of: HashMap<&'a str, &'a str>,
}

impl<'a> Groups<'a> {
    fn new(groups: impl Iterator<Item = &'a Value>) -> Groups<'a> {
        let list: Vec<&Value> = groups.filter(|g| !text(g.get("id")).is_empty()).collect();
        let all: HashMap<&str, &Value> = list.iter().map(|g| (text(g.get("id")), *g)).collect();
        let mut out = Groups { all, of: HashMap::new() };
        let mut deep: HashMap<&str, usize> = HashMap::new();
        for g in list {
            let id = text(g.get("id"));
            let depth = out.up(id).len();
            for tab in super::list(g, "tabIds").iter().filter_map(Value::as_str) {
                if deep.get(tab).is_none_or(|d| depth > *d) {
                    deep.insert(tab, depth);
                    out.of.insert(tab, id);
                }
            }
        }
        out
    }

    /// A folder and those it's in, itself first. (A circle is cut where it closes.)
    fn up(&self, id: &'a str) -> Vec<&'a str> {
        let mut out: Vec<&str> = Vec::new();
        let mut next = self.all.get_key_value(id).map(|(id, _)| *id);
        while let Some(id) = next.filter(|id| !out.contains(id) && out.len() < 64) {
            out.push(id);
            next = self.all.get_key_value(text(self.all[id].get("parentId"))).map(|(id, _)| *id);
        }
        out
    }

    /// What a folder is told by in every window.
    fn key(&self, id: &'a str) -> &'a str {
        Some(text(self.all[id].get("pinKey"))).filter(|k| !k.is_empty()).unwrap_or(id)
    }
}

#[derive(Clone, Copy)]
enum Node<'a> {
    /// With its key.
    Tab(&'a str, &'a Value),
    Folder(&'a str),
}

/// A profile's pinned area: its tabs and folders by their place, a folder where its first tab is.
#[derive(Default)]
struct Area<'a> {
    top: Vec<Node<'a>>,
    under: HashMap<&'a str, Vec<Node<'a>>>,
    folders: HashMap<&'a str, &'a Value>,
    keys: HashSet<&'a str>,
    /// The folder and address of each pin: what a pin goes by in another window when it has no key of its own.
    pins: HashSet<(&'a str, &'a str)>,
    /// A window was read already.
    again: bool,
}

impl<'a> Area<'a> {
    fn put(
        &mut self,
        tab: &'a Value,
        folder: Option<&'a str>,
        groups: &Groups<'a>,
        profile: &str,
        plan: &mut Plan,
        maker: &mut Maker,
    ) {
        let id = Some(text(tab.get("pinKey"))).filter(|k| !k.is_empty()).unwrap_or(text(tab.get("id")));
        let how = text(tab.get("pin").and_then(|p| p.get("as")));
        let tile = how == "tile";
        if !tile && how != "row" && folder.is_none() {
            let url = text(tab.get("url"));
            if !blank(url) {
                let title = name(tab).unwrap_or(text(tab.get("title")));
                let at = js::finite(tab.get("lastActiveAt"));
                plan.archive.extend(maker.closed(id, url, title, profile, at));
            }
            return;
        }
        let (url, title) = page(tab);
        let within = folder.map_or("", |f| text(groups.all[f].get("name")));
        let known = self.again && self.pins.contains(&(within, url));
        if blank(url) || known || !self.keys.insert(id) {
            return;
        }
        self.pins.insert((within, url));
        if tile {
            return favorite(maker.link(id, url, title, name(tab)), &mut plan.favorites, maker);
        }
        let mut node = Node::Tab(id, tab);
        for f in folder.map(|f| groups.up(f)).unwrap_or_default() {
            let key = groups.key(f);
            self.under.entry(key).or_default().push(node);
            if self.folders.insert(key, groups.all[f]).is_some() {
                return;
            }
            node = Node::Folder(key);
        }
        self.top.push(node);
    }

    fn rows(self, maker: &mut Maker) -> Vec<Row> {
        let mut rows = Rows::by_id();
        let mut todo: Vec<Option<Node>> = self.top.iter().rev().map(|n| Some(*n)).collect();
        while let Some(step) = todo.pop() {
            match step {
                None => rows.close(),
                Some(Node::Tab(key, tab)) => {
                    let (url, title) = page(tab);
                    rows.link(maker.link(key, url, title, name(tab)));
                }
                Some(Node::Folder(key)) => {
                    let f = self.folders[key];
                    rows.open(key, text(f.get("name")), icon(f.get("icon")));
                    todo.push(None);
                    todo.extend(self.under.get(key).into_iter().flatten().rev().map(|n| Some(*n)));
                }
            }
        }
        rows.finish(maker)
    }
}

/// A pin's address and title: where it was pinned, else the page it's on.
fn page(tab: &Value) -> (&str, &str) {
    let pinned = Some(text(tab.get("pinnedUrl"))).filter(|u| !u.is_empty());
    (pinned.unwrap_or(text(tab.get("url"))), text(tab.get("title")))
}

/// The name the person gave a tab.
fn name(tab: &Value) -> Option<&str> {
    tab.get("customTitle").and_then(Value::as_str).filter(|t| !t.trim().is_empty())
}

/// A tab with no page in it.
fn blank(url: &str) -> bool {
    url.is_empty() || url == "about:blank" || url.trim_end_matches('/').ends_with("://newtab")
}

/// An icon as an emoji: it's one, or a drawing's name.
fn icon(v: Option<&Value>) -> Option<String> {
    let said = text(v);
    emoji(said).or_else(|| marks::emoji_for(said.strip_prefix("symbol:")?).map(str::to_owned))
}

/// A profile's colours as a space's background.
fn background(profile: &Value) -> Option<Background> {
    let theme = profile.get("theme").filter(|t| t.is_object());
    let of = |k: &str| theme.and_then(|t| t.get(k));
    let stop = |s: &Value| {
        let part = |k: &str| js::finite(s.get("color")?.get(k));
        Some(hex([part("r")?, part("g")?, part("b")?]))
    };
    let mut colors: Vec<String> =
        of("stops").and_then(Value::as_array).into_iter().flatten().filter_map(stop).take(3).collect();
    if colors.is_empty() {
        let named = text(profile.get("color"));
        colors.extend(COLORS.iter().find(|(name, _)| *name == named).map(|(_, c)| (*c).to_owned()));
    }
    if colors.is_empty() {
        return None;
    }
    background_of(Some(&value!({
        "colors": colors, "intensity": of("intensity"), "amount": of("grain"), "texture": of("texture"),
        "appearance": of("mode"),
    })))
}
