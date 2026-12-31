//! Cra's sidebar (`sidebar.json`): spaces with their favorites, pinned tabs and folders, and open tabs. It writes the
//! tree Arc has, in a shape of its own: every thing once in `items`, by its id, with the ids of what's in it.

use std::collections::{HashMap, HashSet};

use serde_json::{Value, json as value};

use super::{Given, ONLY, Take, Wanted, When, favorite, list, text, whole};
use crate::bring::plan::{LeftWhy, Link, Maker, Plan, PlanSpace, Profile, Rows, clean, emoji};
use crate::bring::{Why, marks};
use crate::chat::usage::iso;
use crate::library::state::{Background, background_of};

const FILE: &str = "sidebar.json";
/// The one before the last it saved.
const COPY: &str = "sidebar.json.bak";

pub(super) const WANTED: &[Wanted] = &[
    Wanted { path: FILE, take: Take::Bytes, when: When::Always },
    Wanted { path: COPY, take: Take::Bytes, when: When::Spare },
];

pub(super) fn read(app: &str, files: &[Given]) -> Result<Plan, Why> {
    let root = whole(files, FILE, &[COPY], |v| ["spaces", "items"].iter().all(|k| v[k].is_array()))?;
    let mut maker = Maker::new();
    let mut plan = Plan::new(app);
    let named = |id: &str| list(&root, "profiles").iter().find(|p| text(p.get("id")) == id);
    let order = list(&root, "spaceOrder");
    let place = |s: &Value| order.iter().position(|o| Some(o) == s.get("id")).unwrap_or(order.len());
    let mut spaces: Vec<&Value> = list(&root, "spaces").iter().filter(|s| !text(s.get("id")).is_empty()).collect();
    spaces.sort_by_key(|s| place(s));
    // (A window of its own has a space too, gone with the window: its tabs are open ones, no space.)
    let (own, windows): (Vec<&Value>, Vec<&Value>) =
        spaces.into_iter().partition(|s| text(s.get("standaloneWindowID")).is_empty());

    let mut sidebar = Sidebar::new(&root);
    for (i, s) in own.iter().enumerate() {
        let name = clean(text(s.get("title")), 200);
        let name = if name.is_empty() { format!("Space {}", i + 1) } else { name };
        if s.get("locked").and_then(Value::as_bool) == Some(true) {
            // The person locked it there: it stays there.
            maker.leave(LeftWhy::OnlyThere, &name);
            continue;
        }
        let id = text(s.get("id"));
        let mut rows = Rows::by_id();
        sidebar.walk(text(s.get("favoritesContainerID")), &mut maker, &mut Place::Favorites(&mut plan.favorites));
        sidebar.walk(text(s.get("pinnedContainerID")), &mut maker, &mut Place::Rows(&mut rows));
        sidebar.walk(text(s.get("todayContainerID")), &mut maker, &mut Place::Open(&mut plan, id));
        // Its folder among the files of the browser underneath, with the name the person gave it.
        let (profile, called) = match text(s.get("profileID")) {
            "" => (ONLY.to_owned(), text(root.get("defaultProfileName"))),
            p => (format!("Profile {p}"), named(p).map_or("", |p| text(p.get("name")))),
        };
        if !plan.profiles.iter().any(|p| p.key == profile) {
            let called = clean(called, 200);
            let called = if called.is_empty() { profile.clone() } else { called };
            plan.profiles.push(Profile { key: profile.clone(), name: called });
        }
        let background = background(s.get("theme"));
        plan.spaces.push(PlanSpace {
            key: id.to_owned(),
            name,
            emoji: emoji(text(s.get("emoji")))
                .or_else(|| marks::emoji_for(text(s.get("symbol"))).map(str::to_owned))
                .unwrap_or_default(),
            color: background.as_ref().and_then(|b| b.colors.first()).map(|c| c.to_string()),
            background: background.map(|b| b.value()),
            profile: Some(profile),
            rows: rows.finish(&mut maker),
            other: Vec::new(),
        });
    }
    // The favorites every space of a profile shares, if they do; and the one list there was at first.
    let shared = list(&root, "profileFavorites").iter().map(|f| text(f.get("containerID")));
    for list in shared.chain([text(root.get("favoritesContainerID"))]) {
        sidebar.walk(list, &mut maker, &mut Place::Favorites(&mut plan.favorites));
    }
    if let Some(first) = plan.spaces.first().map(|s| s.key.clone()) {
        for w in windows {
            for part in ["pinnedContainerID", "todayContainerID"] {
                sidebar.walk(text(w.get(part)), &mut maker, &mut Place::Open(&mut plan, &first));
            }
        }
    }
    Ok(maker.finish(plan))
}

/// Where a list's tabs go.
enum Place<'a> {
    Rows(&'a mut Rows),
    /// The Archive, as tabs of this space.
    Open(&'a mut Plan, &'a str),
    Favorites(&'a mut Vec<Link>),
}

enum Step<'a> {
    Item(&'a str),
    Close,
}

struct Sidebar<'a> {
    items: HashMap<&'a str, &'a Value>,
    /// Taken already: each comes once, whatever a broken file says.
    seen: HashSet<&'a str>,
}

impl<'a> Sidebar<'a> {
    fn new(root: &'a Value) -> Sidebar<'a> {
        let items = list(root, "items").iter().map(|i| (text(i.get("id")), i)).filter(|(id, _)| !id.is_empty());
        Sidebar { items: items.collect(), seen: HashSet::new() }
    }

    /// What's in a thing, the last first.
    fn inside(&self, id: &str) -> Vec<Step<'a>> {
        let children = self.items.get(id).map_or(&[][..], |i| list(i, "children"));
        children.iter().rev().filter_map(Value::as_str).map(Step::Item).collect()
    }

    /// Everything in a list. (A stack of its own: a file can nest deeper than a thread's.)
    fn walk(&mut self, container: &str, maker: &mut Maker, into: &mut Place) {
        let Some((&container, _)) = self.items.get_key_value(container) else { return };
        if !self.seen.insert(container) {
            return;
        }
        let mut todo = self.inside(container);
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
            let data = &item["data"];
            if let Some(tab) = data.pointer("/tab/_0") {
                open(id, tab, own, maker, into);
            } else if data.get("folder").is_some() {
                if let Place::Rows(rows) = into {
                    rows.open(id, own.unwrap_or_default(), icon(item));
                    todo.push(Step::Close);
                }
                todo.extend(self.inside(id));
            } else if data.get("split").is_some() {
                // (Its panes one under the other: Margin's splits hold open tabs.)
                todo.extend(self.inside(id));
            } else {
                maker.leave(LeftWhy::Unreadable, own.unwrap_or_default());
            }
        }
    }
}

fn open(id: &str, tab: &Value, own: Option<&str>, maker: &mut Maker, into: &mut Place) {
    let (url, home) = (text(tab.get("url")), text(tab.get("savedURL")));
    let pinned = !matches!(into, Place::Open(..)) && !home.is_empty();
    let address = if pinned { home } else { url };
    if address.is_empty() || address == "about:blank" {
        return;
    }
    // (A pin that strayed: the title of the page it was pinned at, if it's known.)
    let first = Some(text(tab.get("homeTitle"))).filter(|t| pinned && home != url && !t.is_empty());
    let title = first.unwrap_or(text(tab.get("savedTitle")));
    match into {
        Place::Rows(rows) => rows.link(maker.link(id, address, title, own)),
        Place::Favorites(list) => favorite(maker.link(id, address, title, own), list, maker),
        Place::Open(plan, space) => {
            let at = iso(text(tab.get("timeLastActiveAt")));
            let title = own.filter(|t| !t.is_empty()).unwrap_or(title);
            plan.archive.extend(maker.closed(id, address, title, space, at));
        }
    }
}

/// A folder's icon as an emoji: one, or a drawing's name.
fn icon(item: &Value) -> Option<String> {
    let drawing = |k: &str| marks::emoji_for(text(item.get(k))).map(str::to_owned);
    emoji(text(item.get("folderEmoji"))).or_else(|| drawing("folderSymbol")).or_else(|| drawing("folderSystemSymbol"))
}

/// A space's colours as Margin's background (its light half, when it has two).
fn background(theme: Option<&Value>) -> Option<Background> {
    let theme = theme?;
    let colors = list(theme, "colors");
    if colors.is_empty() {
        return None;
    }
    // (Its spelling is Arc's.)
    let wheel = if text(theme.get("wheel")).starts_with("compl") { "complementary" } else { "analogous" };
    background_of(Some(&value!({
        "colors": colors, "wheel": wheel, "intensity": theme.get("intensity"), "amount": theme.get("noise"),
        "texture": theme.get("overlay"), "appearance": theme.get("appearance"),
    })))
}
