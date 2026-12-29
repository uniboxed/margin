//! Zen's sidebar (`zen-sessions.jsonlz4`): spaces with their pinned tabs and folders, the essentials (favorites) and the
//! open tabs. Older versions kept it elsewhere: opening Zen once brings it here.

use std::collections::{HashMap, HashSet};

use serde_json::{Value, json as value};

use super::{Given, Take, Wanted, When, at, hex, lz4, text};
use crate::bring::plan::{LeftWhy, Maker, Plan, PlanSpace, Rows, clean, digest, emoji};
use crate::bring::{Why, marks};
use crate::library::js;
use crate::library::state::{Background, background_of};

const FILE: &str = "Profiles/*/zen-sessions.jsonlz4";
const COPY: &str = "Profiles/*/zen-sessions-backup/clean.jsonlz4";

pub(super) const WANTED: &[Wanted] = &[
    Wanted { path: FILE, take: Take::Bytes, when: When::Always },
    Wanted { path: COPY, take: Take::Bytes, when: When::Spare },
];

pub(super) fn read(app: &str, files: &[Given]) -> Result<Plan, Why> {
    let mut profiles: Vec<&str> = [FILE, COPY].iter().flat_map(|p| at(files, p)).map(|(p, _)| p).collect();
    profiles.sort_unstable();
    profiles.dedup();
    let mut maker = Maker::new();
    let mut plan = Plan::new(app);
    let mut why = None;
    let mut read = false;
    for profile in profiles {
        let mut whole = false;
        for pattern in [FILE, COPY] {
            let Some((_, f)) = at(files, pattern).into_iter().find(|(p, _)| *p == profile) else { continue };
            let session = lz4::unpack(&f.bytes)
                .and_then(|b| serde_json::from_slice::<Value>(&b).map_err(|_| Why::Broken))
                .and_then(|v| if v.get("spaces").is_some_and(Value::is_array) { Ok(v) } else { Err(Why::Unknown) });
            match session {
                Ok(v) => {
                    sidebar(&v, &mut plan, &mut maker);
                    whole = true;
                    break;
                }
                Err(e) => why = why.or(Some(e)),
            }
        }
        read |= whole;
        if !whole {
            maker.leave(LeftWhy::Unreadable, "");
        }
    }
    if read { Ok(maker.finish(plan)) } else { Err(why.unwrap_or(Why::WrongFolder)) }
}

fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key).and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

fn is(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool) == Some(true)
}

/// A space's pinned area: its tabs and folders by their place.
#[derive(Default)]
struct Area<'a> {
    top: Vec<Node<'a>>,
    under: HashMap<&'a str, Vec<Node<'a>>>,
}

#[derive(Clone, Copy)]
enum Node<'a> {
    Tab(&'a Value),
    Folder(&'a str),
}

fn sidebar<'a>(root: &'a Value, plan: &mut Plan, maker: &mut Maker) {
    let from = plan.spaces.len();
    let mut areas: Vec<Area<'a>> = Vec::new();
    let mut place: HashMap<&str, usize> = HashMap::new();
    for s in list(root, "spaces") {
        let key = text(s.get("uuid"));
        if key.is_empty() || place.contains_key(key) {
            maker.leave(LeftWhy::Unreadable, text(s.get("name")));
            continue;
        }
        let background = background(s.get("theme"));
        let name = clean(text(s.get("name")), 200);
        place.insert(key, areas.len());
        areas.push(Area::default());
        plan.spaces.push(PlanSpace {
            key: key.to_owned(),
            name: if name.is_empty() { format!("Space {}", areas.len()) } else { name },
            emoji: icon(text(s.get("icon"))).unwrap_or_default(),
            color: background.as_ref().and_then(|b| b.colors.first()).map(|c| c.to_string()),
            background: background.map(|b| b.value()),
            profile: None,
            rows: Vec::new(),
            other: Vec::new(),
        });
    }
    let folders: HashMap<&str, &Value> =
        list(root, "folders").iter().map(|f| (text(f.get("id")), f)).filter(|(id, _)| !id.is_empty()).collect();
    // A folder is where its first tab is (every folder has one, an empty one if need be).
    let mut placed: HashSet<&str> = HashSet::new();
    for tab in list(root, "tabs") {
        let empty = is(tab, "zenIsEmpty");
        if is(tab, "zenIsGlance") || !tab.is_object() {
            continue;
        }
        let space = text(tab.get("zenWorkspace"));
        let (url, title) = page(tab);
        let key = match text(tab.get("zenSyncId")) {
            "" => digest(&format!("{space}\n{url}")),
            id => id.to_owned(),
        };
        if is(tab, "zenEssential") {
            if !empty {
                plan.favorites.extend(maker.link(&key, url, title, label(tab)));
            }
            continue;
        }
        // (A tab of no space it lists: the first one's.)
        let Some(at) = place.get(space).copied().or((!areas.is_empty()).then_some(0)) else {
            maker.leave(LeftWhy::Unreadable, title);
            continue;
        };
        if !is(tab, "pinned") {
            if !empty {
                let used = js::finite(tab.get("lastAccessed"));
                let space = plan.spaces[from + at].key.clone();
                plan.archive.extend(maker.closed(&key, url, label(tab).unwrap_or(title), &space, used));
            }
            continue;
        }
        let area = &mut areas[at];
        let mut folder = folders.get_key_value(text(tab.get("groupId"))).map(|(id, _)| *id);
        if !empty {
            match folder {
                Some(f) => area.under.entry(f).or_default().push(Node::Tab(tab)),
                None => area.top.push(Node::Tab(tab)),
            }
        }
        // The folder at its place, and those it's in at theirs. (Each once; a circle is cut where it closes.)
        let mut above: HashSet<&str> = HashSet::new();
        while let Some(id) = folder.filter(|id| placed.insert(id)) {
            above.insert(id);
            let parent = folders.get_key_value(text(folders[id].get("parentId"))).map(|(id, _)| *id);
            folder = parent.filter(|p| !above.contains(p));
            match folder {
                Some(p) => area.under.entry(p).or_default().push(Node::Folder(id)),
                None => area.top.push(Node::Folder(id)),
            }
        }
    }
    for (i, area) in areas.into_iter().enumerate() {
        plan.spaces[from + i].rows = rows(&area, &folders, maker);
    }
}

fn rows(area: &Area, folders: &HashMap<&str, &Value>, maker: &mut Maker) -> Vec<crate::bring::plan::Row> {
    let mut rows = Rows::by_id();
    let mut todo: Vec<Option<Node>> = area.top.iter().rev().map(|n| Some(*n)).collect();
    while let Some(step) = todo.pop() {
        match step {
            None => rows.close(),
            Some(Node::Tab(tab)) => {
                let (url, title) = page(tab);
                let key = match text(tab.get("zenSyncId")) {
                    "" => digest(&format!("{}\n{url}", text(tab.get("zenWorkspace")))),
                    id => id.to_owned(),
                };
                rows.link(maker.link(&key, url, title, label(tab)));
            }
            Some(Node::Folder(id)) => {
                let f = folders[id];
                // A split's tabs sit next to each other in its enclosing folder.
                if !is(f, "splitViewGroup") {
                    rows.open(id, text(f.get("name")), icon(text(f.get("userIcon"))));
                    todo.push(None);
                }
                todo.extend(area.under.get(id).into_iter().flatten().rev().map(|n| Some(*n)));
            }
        }
    }
    rows.finish(maker)
}

fn label(tab: &Value) -> Option<&str> {
    tab.get("zenStaticLabel")?.as_str().filter(|label| !label.trim().is_empty())
}

/// A tab's address and title: where it was pinned, else the page it's on.
fn page(tab: &Value) -> (&str, &str) {
    let entries = list(tab, "entries");
    let at = tab.get("index").and_then(Value::as_u64).and_then(|i| usize::try_from(i).ok()?.checked_sub(1));
    let pinned = tab.pointer("/_zenPinnedInitialState/entry").filter(|e| !text(e.get("url")).is_empty());
    let entry = pinned.or_else(|| at.and_then(|i| entries.get(i)).or(entries.last()));
    entry.map_or(("", ""), |e| (text(e.get("url")), text(e.get("title"))))
}

/// An icon as an emoji: it's one, or the address of a drawing.
fn icon(said: &str) -> Option<String> {
    emoji(said).or_else(|| {
        let name = said.rsplit_once('/')?.1;
        marks::emoji_for(name.split('.').next()?).map(str::to_owned)
    })
}

/// A space's colours as Margin's background.
fn background(theme: Option<&Value>) -> Option<Background> {
    let theme = theme?;
    let mut colors: Vec<(bool, String)> = list(theme, "gradientColors")
        .iter()
        .filter_map(|c| {
            let rgb = c.get("c")?;
            let part = |i: usize| js::finite(rgb.get(i)).map(|n| n / 255.0);
            let color = match rgb.as_str() {
                Some(s) if s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit()) => {
                    s.to_owned()
                }
                _ => hex([part(0)?, part(1)?, part(2)?]),
            };
            Some((!is(c, "isPrimary"), color))
        })
        .collect();
    colors.sort_by_key(|(second, _)| *second);
    let colors: Vec<String> = colors.into_iter().map(|(_, c)| c).take(3).collect();
    if colors.is_empty() {
        return None;
    }
    let (intensity, amount) = (theme.get("opacity"), theme.get("texture"));
    background_of(Some(&value!({ "colors": colors, "intensity": intensity, "amount": amount })))
}
