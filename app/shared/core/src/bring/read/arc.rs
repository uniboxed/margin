//! Arc's sidebar (`StorableSidebar.json`): spaces with their pinned tabs and folders, favorites, open tabs, and its link
//! rules (`StorableLinkRouting.json`). Its lists alternate an id and an object (or a label and an id): they're read by what
//! a thing is, never by its place.

use std::collections::{HashMap, HashSet};

use serde_json::{Map, Value, json as value};

use super::{Given, Take, Wanted, When, at, hex, json, text};
use crate::bring::plan::{LeftWhy, Link, Maker, Plan, PlanRule, PlanSpace, Profile, Rows, clean, emoji};
use crate::bring::{Why, marks};
use crate::library::js;
use crate::library::model::links::normalize_pattern;
use crate::library::state::{Background, background_of};

const SIDEBAR: &str = "StorableSidebar.json";
const COPIES: &str = "StorableSidebar.*.json";
const RULES: &str = "StorableLinkRouting.json";
const NAMES: &str = "User Data/Local State";

pub(super) const WANTED: &[Wanted] = &[
    Wanted { path: SIDEBAR, take: Take::Bytes, when: When::Always },
    Wanted { path: RULES, take: Take::Bytes, when: When::Always },
    Wanted { path: NAMES, take: Take::Bytes, when: When::Always },
    Wanted { path: COPIES, take: Take::Bytes, when: When::Spare },
];

/// Arc counts seconds from 2001.
const FROM_2001: f64 = 978_307_200.0;

pub(super) fn read(app: &str, files: &[Given]) -> Result<Plan, Why> {
    // The file, else the newest of its dated copies that reads.
    let mut sidebars: Vec<&Given> = at(files, SIDEBAR).into_iter().map(|(_, f)| f).collect();
    let mut copies: Vec<&Given> = at(files, COPIES).into_iter().map(|(_, f)| f).collect();
    copies.sort_by(|a, b| b.at.total_cmp(&a.at).then_with(|| b.path.cmp(&a.path)));
    sidebars.extend(copies);
    let mut why = Why::WrongFolder;
    let mut root = Value::Null;
    for f in sidebars {
        let read = json(f).and_then(|v| if window(&v).is_some() { Ok(v) } else { Err(Why::Unknown) });
        match read {
            Ok(v) => {
                root = v;
                break;
            }
            // (What the file itself said counts, not its copies.)
            Err(e) if why == Why::WrongFolder => why = e,
            Err(_) => {}
        }
    }
    let window = window(&root).ok_or(why)?;

    let mut maker = Maker::new();
    let mut plan = Plan::new(app);
    let mut sidebar = Sidebar::new(window);
    for (i, (id, space)) in pairs(window.get("spaces")).into_iter().enumerate() {
        let info = space.get("customInfo");
        let background = background(info);
        let mut rows = Rows::by_id();
        let (pinned, open) = containers(space);
        for c in pinned {
            sidebar.walk(&c, &mut maker, &mut Place::Rows(&mut rows));
        }
        for c in open {
            sidebar.walk(&c, &mut maker, &mut Place::Open(&mut plan, id));
        }
        let profile = profile(space.get("profile"));
        if !plan.profiles.iter().any(|p| p.key == profile) {
            plan.profiles.push(Profile { key: profile.clone(), name: profile.clone() });
        }
        let name = clean(text(space.get("title")), 200);
        plan.spaces.push(PlanSpace {
            key: id.to_owned(),
            name: if name.is_empty() { format!("Space {}", i + 1) } else { name },
            emoji: icon(info).unwrap_or_default(),
            color: background.as_ref().and_then(|b| b.colors.first()).map(|c| c.to_string()),
            background: background.map(|b| b.value()),
            profile: Some(profile),
            rows: rows.finish(&mut maker),
            other: Vec::new(),
        });
    }
    // The favorites, a list for each profile.
    for (_, c) in labelled(window.get("topAppsContainerIDs")) {
        sidebar.walk(&c, &mut maker, &mut Place::Favorites(&mut plan.favorites));
    }
    if let Some((_, f)) = at(files, RULES).first() {
        match json(f) {
            Ok(v) => rules(&v, &mut plan, &mut maker),
            Err(_) => maker.leave(LeftWhy::Unreadable, ""),
        }
    }
    let names = at(files, NAMES).first().and_then(|(_, f)| json(f).ok()).unwrap_or_default();
    for p in &mut plan.profiles {
        let name = clean(text(names.pointer("/profile/info_cache").and_then(|c| c.get(&p.key)?.get("name"))), 200);
        if !name.is_empty() {
            p.name = name;
        }
    }
    Ok(maker.finish(plan))
}

/// The main window's sidebar: what comes after the `global` label. (Its other windows are small ones without spaces.)
fn window(root: &Value) -> Option<&Map<String, Value>> {
    let all = root.pointer("/sidebar/containers")?.as_array()?;
    let label = all.iter().position(|v| v.get("global").is_some())?;
    let window = all.get(label + 1)?.as_object()?;
    (window.get("spaces")?.is_array() && window.get("items")?.is_array()).then_some(window)
}

/// A list of ids and objects, as pairs. (An object that says its own id goes without the one before it.)
fn pairs(list: Option<&Value>) -> Vec<(&str, &Map<String, Value>)> {
    let mut out = Vec::new();
    let mut before: Option<&str> = None;
    for v in list.and_then(Value::as_array).into_iter().flatten() {
        match v {
            Value::String(id) => before = Some(id),
            Value::Object(o) => {
                if let Some(id) = before.take().or_else(|| o.get("id")?.as_str()).filter(|id| !id.is_empty()) {
                    out.push((id, o));
                }
            }
            _ => before = None,
        }
    }
    out
}

/// A list of labels and ids, as pairs: a label is a word, or an object with the word as its key.
fn labelled(list: Option<&Value>) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let mut label: Option<String> = None;
    for v in list.and_then(Value::as_array).into_iter().flatten() {
        match (v, label.take()) {
            (Value::String(id), Some(l)) => out.push((l, id.clone())),
            (Value::String(l), None) => label = Some(l.clone()),
            (Value::Object(o), _) => label = o.keys().next().cloned(),
            _ => {}
        }
    }
    out
}

/// A space's containers: of its pinned tabs, and of its open ones.
fn containers(space: &Map<String, Value>) -> (Vec<String>, Vec<String>) {
    let mut all = labelled(space.get("containerIDs"));
    all.extend(labelled(space.get("newContainerIDs")));
    let of = |word: &str| all.iter().filter(|(l, _)| l == word).map(|(_, id)| id.clone()).collect();
    (of("pinned"), of("unpinned"))
}

/// The folder's name of a space's profile.
fn profile(v: Option<&Value>) -> String {
    let name = clean(text(v.and_then(|v| v.pointer("/custom/_0/directoryBasename"))), 200);
    if name.is_empty() { super::ONLY.to_owned() } else { name }
}

/// Where a container's tabs go.
enum Place<'a> {
    Rows(&'a mut Rows),
    /// The Archive, as tabs of this space.
    Open(&'a mut Plan, &'a str),
    Favorites(&'a mut Vec<Link>),
}

struct Sidebar<'a> {
    items: HashMap<&'a str, &'a Map<String, Value>>,
    /// The children of an item that doesn't list them, by who says it's their parent.
    children: HashMap<&'a str, Vec<&'a str>>,
    /// Taken already: each comes once, whatever a broken file says.
    seen: HashSet<&'a str>,
}

enum Step<'a> {
    Item(&'a str),
    Close,
}

impl<'a> Sidebar<'a> {
    fn new(window: &'a Map<String, Value>) -> Sidebar<'a> {
        let list = pairs(window.get("items"));
        let mut children: HashMap<&str, Vec<&str>> = HashMap::new();
        for (id, item) in &list {
            if let Some(parent) = item.get("parentID").and_then(Value::as_str) {
                children.entry(parent).or_default().push(id);
            }
        }
        Sidebar { items: list.into_iter().collect(), children, seen: HashSet::new() }
    }

    fn children_of(&self, id: &str) -> Vec<&'a str> {
        let listed = self.items.get(id).and_then(|i| i.get("childrenIds")).and_then(Value::as_array);
        match listed {
            Some(l) => l.iter().filter_map(Value::as_str).collect(),
            None => self.children.get(id).cloned().unwrap_or_default(),
        }
    }

    /// Everything under a container. (A stack of its own: a file can nest deeper than a thread's.)
    fn walk(&mut self, container: &str, maker: &mut Maker, into: &mut Place) {
        let Some((&container, _)) = self.items.get_key_value(container) else { return };
        if !self.seen.insert(container) {
            return;
        }
        let steps = |ids: Vec<&'a str>| ids.into_iter().rev().map(Step::Item);
        let mut todo: Vec<Step> = steps(self.children_of(container)).collect();
        while let Some(step) = todo.pop() {
            let id = match step {
                Step::Item(id) => id,
                Step::Close => {
                    if let Place::Rows(rows) = into {
                        rows.close();
                    }
                    continue;
                }
            };
            let Some(item) = self.items.get(id).copied() else {
                maker.leave(LeftWhy::Unreadable, "");
                continue;
            };
            if !self.seen.insert(id) {
                continue;
            }
            let own = item.get("title").and_then(Value::as_str);
            let Some(data) = item.get("data").and_then(Value::as_object) else {
                maker.leave(LeftWhy::Unreadable, own.unwrap_or_default());
                continue;
            };
            if let Some(tab) = data.get("tab") {
                let (url, title) = (text(tab.get("savedURL")), text(tab.get("savedTitle")));
                match into {
                    Place::Rows(rows) => rows.link(maker.link(id, url, title, own)),
                    Place::Favorites(list) => list.extend(maker.link(id, url, title, own)),
                    Place::Open(plan, space) => {
                        let at = js::finite(tab.get("timeLastActiveAt")).or(js::finite(item.get("createdAt")));
                        let at = at.map(|s| (s + FROM_2001) * 1000.0);
                        plan.archive.extend(maker.closed(id, url, own.unwrap_or(title), space, at));
                    }
                }
            } else if let Some(list) = data.get("list") {
                if let Place::Rows(rows) = into {
                    let icon = icon(item.get("customInfo")).or_else(|| icon(list.get("customInfo")));
                    rows.open(id, own.unwrap_or_default(), icon);
                    todo.push(Step::Close);
                }
                todo.extend(steps(self.children_of(id)));
            } else if data.contains_key("splitView") || data.contains_key("itemContainer") {
                // (Its panes one under the other: Margin's splits hold open tabs.)
                todo.extend(steps(self.children_of(id)));
            } else {
                maker.leave(LeftWhy::OnlyThere, own.unwrap_or_default());
            }
        }
    }
}

/// A space's or folder's icon as an emoji.
fn icon(info: Option<&Value>) -> Option<String> {
    let icon = info?.get("iconType")?;
    if let Some(e) = icon.get("emoji_v2").and_then(Value::as_str).and_then(emoji) {
        return Some(e);
    }
    let number = icon.get("emoji").and_then(Value::as_u64).and_then(|n| char::from_u32(u32::try_from(n).ok()?));
    number
        .and_then(|c| emoji(&c.to_string()))
        .or_else(|| marks::emoji_for(icon.get("icon")?.as_str()?).map(str::to_owned))
}

/// A word that's a text, or an object with the word as its key.
fn word(v: Option<&Value>) -> &str {
    match v {
        Some(Value::String(s)) => s,
        Some(Value::Object(o)) => o.keys().next().map_or("", String::as_str),
        _ => "",
    }
}

fn color(v: &Value) -> Option<String> {
    let part = |k: &str| js::finite(v.get(k));
    Some(hex([part("red")?, part("green")?, part("blue")?]))
}

/// A space's colours as Margin's background (docs/SPACE-BACKGROUNDS.md, step 8).
fn background(info: Option<&Value>) -> Option<Background> {
    let single = info?.pointer("/windowTheme/background/single/_0")?;
    let style = single.pointer("/style/color/_0").and_then(Value::as_object);
    let paint = style.and_then(|s| s.values().next()).and_then(|v| v.get("_0"));
    let one = paint.and_then(|p| p.get("color").or(Some(p))).and_then(color);
    let many = paint.and_then(|p| p.get("baseColors")).and_then(Value::as_array);
    let colors: Vec<String> = match many {
        Some(list) => list.iter().filter_map(color).take(3).collect(),
        None => one.into_iter().collect(),
    };
    let how = paint.and_then(|p| p.get("modifiers"));
    let of = |k: &str| how.and_then(|m| m.get(k));
    background_of(Some(&value!({
        "colors": colors,
        // (Arc's own spelling.)
        "wheel": if word(paint.and_then(|p| p.get("wheel"))).starts_with("compl") { "complementary" } else { "analogous" },
        "intensity": of("intensityFactor"),
        "amount": of("noiseFactor"),
        "texture": word(of("overlay")),
        "appearance": word(single.get("contentOverBackgroundAppearance")),
    })))
}

/// Its link rules: those that go by a part of the address, when that part is a site or a path.
fn rules(root: &Value, plan: &mut Plan, maker: &mut Maker) {
    for (id, rule) in pairs(root.get("rules")) {
        let space = text(rule.get("destination").and_then(|d| d.pointer("/space/_0")));
        let from = rule.get("sourceComponents").and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
        let said: Vec<&str> = from
            .iter()
            .filter_map(|c| {
                let m = c.pointer("/componentType/urlMatch")?;
                m.get("_0").filter(|how| word(Some(how)) == "contains")?;
                m.get("_1")?.as_str()
            })
            .collect();
        let patterns: Vec<String> =
            said.iter().filter_map(|t| normalize_pattern(t).map(std::borrow::Cow::into_owned)).collect();
        // (One that also goes by the app the link is from can't be said here.)
        if patterns.is_empty() || patterns.len() < from.len() || !plan.spaces.iter().any(|s| s.key == space) {
            maker.leave(LeftWhy::Rules, said.first().copied().unwrap_or_default());
            continue;
        }
        for (i, pattern) in patterns.into_iter().enumerate() {
            let key = if i == 0 { id.to_owned() } else { format!("{id}:{i}") };
            plan.rules.push(PlanRule { key, pattern, space: space.to_owned() });
        }
    }
}
