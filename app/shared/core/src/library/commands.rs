//! The command bar's commands (docs/ARC-COMMAND-BAR.md Part 2 §B "Commands", Part 3 step 5): Margin's own actions as
//! rows of the palette, as Arc's Type-Travel rows. The rules, one copy: which commands there are ([`CATALOGUE`]: each
//! one's title, aliases, icon and key), which of them a window can run now ([`commands`]: what's possible given the
//! library's state, the window's space and the item in front), what each one runs (the UI's own actions,
//! app/shared/ui/actions.ts, so every command goes the way a click goes: checked, then the core's request), and the
//! phrases a typed query is matched against (`words`: the title and each alias, a space's or folder's name in its
//! place, lower case).
//!
//! The page draws them (app/shared/ui: the view model's rows, the theme's look) and ranks them among its other rows
//! (extension/shared/search.ts `rankPalette` by the core's rule, ranking.rs, held to it by shared vectors);
//! it decides nothing of what's here. Its channel is the state a Margin window draws ([`text`]: `"commands"`, after
//! the library's `picks`), made each draw for the window the session draws (its open rows: the one in front is the
//! item the commands act on, by its row's number, as the page's actions name an open item).

use std::rc::Rc;

use serde_json::{Map, Value, json};

use super::js;
use super::model::favorites::{favorite_scope_of, favorite_url_ok, scope_of};
use super::model::{FAVORITES_CAP, has_favorite, order, pin_of_space, pos_of, splits};
use super::state::{Axis, Folder, Item, LibState, LibTarget, MAX_SPLIT_PANES, Space};
use crate::session::LiveRow;

/// One command of the catalogue: its id, its title and aliases (`{}`: the space's or folder's name, drawn as a
/// capsule in the title), its icon's name (a theme may draw its own by it; Margin's view draws a glyph), and the key
/// it has in Margin's shortcut settings (an `AppCommand` name, margin-core shortcuts.rs; `space-{}`: the space's
/// number, 1 to 9), if any.
#[derive(Debug)]
pub struct Spec {
    pub id: &'static str,
    pub title: &'static str,
    pub aliases: &'static [&'static str],
    pub icon: &'static str,
    pub key: Option<&'static str>,
}

const fn spec(
    id: &'static str,
    title: &'static str,
    aliases: &'static [&'static str],
    icon: &'static str,
    key: Option<&'static str>,
) -> Spec {
    Spec { id, title, aliases, icon, key }
}

/// Every command Margin has, in the order the Actions scope lists them. Titles as Arc's where Margin does the same
/// (its names for Margin's own: Quick Tab, Link Rules, Favorites); aliases from Arc's Type-Travel triggers
/// (docs/ARC-COMMAND-BAR.md appendix) where Margin has the command, and Margin's own words for it (its menus').
pub const CATALOGUE: &[Spec] = &[
    spec("focus-space", "Focus on {}", &["Switch to {}", "Go to {}", "Open {}", "{} Space"], "space", Some("space-{}")),
    spec("move-to-space", "Move to {}", &["Move Tab to {}", "Send to {}"], "move", None),
    spec(
        "move-to-space-switch",
        "Move to {} and Switch There",
        &["Move Tab to {} and Switch", "Move and Switch to {}"],
        "move",
        None,
    ),
    spec("pin", "Pin Tab", &["Pin", "Pin Current Tab", "Save"], "pin", Some("toggle-pin")),
    spec("unpin", "Unpin Tab", &["Unpin", "Unpin Current Tab"], "unpin", Some("toggle-pin")),
    spec("favorite", "Favorite Tab", &["Add to Favorites", "Favorite"], "star", None),
    spec("unfavorite", "Unfavorite Tab", &["Remove from Favorites", "Unfavorite"], "star-off", None),
    spec("pin-to-folder", "Pin to {}", &["Move to {}", "Add to {}", "Pin in {}"], "folder", None),
    spec("open-folder", "Open {}", &["Expand {}", "Show {}"], "folder-open", None),
    spec("new-folder", "Create New Folder", &["New Folder", "Add Folder", "Create Folder"], "folder-new", None),
    spec("collapse-folders", "Collapse All Folders", &["Close All Folders", "Clean up Folders"], "collapse", None),
    spec(
        "expand-folders",
        "Expand All Folders",
        &["Open Folders", "Open All Folders", "Reveal All Folders"],
        "expand",
        None,
    ),
    spec("rename-tab", "Rename Current Tab…", &["Rename Tab", "Rename"], "rename", None),
    spec("duplicate-tab", "Duplicate Current Tab", &["Duplicate Tab", "Duplicate", "Copy Tab"], "duplicate", None),
    spec("copy-url", "Copy URL", &["Copy Link", "Copy Address"], "copy", Some("copy-url")),
    spec("reload", "Reload Page", &["Reload", "Refresh", "Refresh Page"], "reload", None),
    spec("go-back", "Go Back", &["Back", "Previous Page"], "back", None),
    spec("go-forward", "Go Forward", &["Forward", "Next Page"], "forward", None),
    spec("reset-tab", "Reset Pinned Tab", &["Reset Tab", "Reset", "Back to Pinned Page"], "reset", None),
    spec("close-tab", "Close Tab", &["Close", "Archive Tab", "Close Current Tab", "Exit Tab"], "close", None),
    spec(
        "reopen-closed",
        "Restore Last Closed Tab",
        &["Reopen Closed Tab", "Reopen Tab", "Undo Close Tab"],
        "restore",
        Some("reopen-archived"),
    ),
    spec("clear-today", "Clear Unpinned Tabs", &["Close Unpinned Tabs", "Clear Tabs", "Clear Today"], "clear", None),
    spec(
        "add-split",
        "Add Split View",
        &["New Split View", "Split View", "Split", "Create Split View Pane", "Add Pane"],
        "split",
        Some("add-split"),
    ),
    spec(
        "flip-split",
        "Flip Split View",
        &["Rotate Split View", "Horizontal Split", "Vertical Split", "Change Split Direction"],
        "flip",
        None,
    ),
    spec("close-pane", "Close This Split Pane", &["Close Split View", "Close Pane"], "close-pane", None),
    spec(
        "separate-pane",
        "Separate Page from Split View",
        &["Separate from Split View", "Separate Tab", "Break Out of Split View"],
        "separate",
        None,
    ),
    spec("mute-all", "Mute All Tabs", &["Mute", "Mute Tabs", "Silence Tabs"], "mute", None),
    spec("unmute-all", "Unmute All Tabs", &["Unmute", "Unmute Tabs"], "unmute", None),
    spec(
        "toggle-sidebar",
        "Toggle Sidebar",
        &["Show Sidebar", "Hide Sidebar", "Sidebar"],
        "sidebar",
        Some("toggle-sidebar"),
    ),
    // (Its title and whether there's one to show are the page's: Hide Toolbar while it's shown in the theme drawn,
    // app/shared/ui/toolbar-shown.ts.)
    spec(
        "toggle-toolbar",
        "Show Toolbar",
        &["Hide Toolbar", "Toggle Toolbar", "Page Toolbar", "Toolbar", "Address Bar"],
        "toolbar",
        Some("toggle-toolbar"),
    ),
    spec(
        "full-page",
        "Full Page",
        &["Full Screen", "Enter Full Page", "Exit Full Page", "Enter Full Screen", "Exit Full Screen"],
        "window",
        None,
    ),
    spec("new-window", "New Window", &["Open New Window", "Window", "New Margin Window"], "window", Some("new-window")),
    spec("close-window", "Close Window", &["Close This Window", "Close Margin Window"], "close", None),
    spec(
        "quick-tab",
        "New Quick Tab",
        &["Quick Tab", "Quick Lookup", "Mini Window", "Floating Window"],
        "quick-tab",
        Some("little-arc"),
    ),
    spec(
        "private-window",
        "New Private Window",
        &["New Incognito Window", "Incognito", "InPrivate", "Private Browsing", "Secret"],
        "private-window",
        Some("new-private-window"),
    ),
    spec(
        "view-history",
        "View History",
        &["History", "Show History", "Recently Visited", "Browsing History"],
        "history",
        None,
    ),
    spec("recent-media", "Media History", &["Recent Media", "Videos", "Audio"], "easel", None),
    spec("recent-downloads", "Downloads", &["Download History", "Downloaded Files"], "folder", None),
    spec("boost-gallery", "Boost Gallery", &["Browse Boosts"], "boost", None),
    spec("site-boost", "Edit Site Boost", &["New Boost", "Site Controls"], "boost", None),
    spec("new-easel", "Create Easel", &["New Easel", "New Board", "New Canvas"], "easel", None),
    spec("easels", "View Easels", &["Boards", "My Easels"], "easel", None),
    spec("pip", "Picture in Picture", &["Floating Video", "Pop Out Video", "Video in a Corner"], "pip", None),
    spec("new-space", "New Space…", &["Create New Space", "Create Space", "Add Space"], "space-new", None),
    spec("library", "View Library", &["Library", "Media", "Downloads"], "library", None),
    spec("archive", "View Archive", &["Archive", "Archived Tabs", "Closed Tabs"], "archive", None),
    spec("settings", "Settings", &["Preferences", "Options", "Open Settings"], "settings", None),
    spec(
        "settings-appearance",
        "Appearance Settings",
        &["Appearance", "Theme Settings", "Sidebar Position", "Space Transition"],
        "appearance",
        None,
    ),
    spec(
        "import-browser",
        "Import from Another Browser",
        &["Bring", "Bookmarks", "Move", "Switch", "Migrate"],
        "browser",
        None,
    ),
    spec("set-up", "Set Up Margin", &["Setup", "Let pages open here"], "settings", None),
    spec("settings-themes", "Themes", &["Theme Store", "Change Theme", "Browse Themes", "Get Themes"], "themes", None),
    spec(
        "settings-tabs",
        "Tab Settings",
        &["Archive Settings", "Favorites Settings", "Memory", "Nested Tabs"],
        "tabs",
        None,
    ),
    spec(
        "settings-browsing",
        "Browser Settings",
        &[
            "Browsers",
            "Change Browser",
            "Choose Browser",
            "Open Pages In",
            "Set Up Margin",
            "Search Settings",
            "Search Engine",
            "Gestures",
            "Swipe",
            "Trackpad",
            "Default Browser",
            "History Settings",
            "Clear History",
            "Preview Links",
        ],
        "browsing",
        None,
    ),
    spec("link-rules", "Link Rules", &["Link Preferences", "Link Routing", "Open Links in Space"], "link", None),
    spec(
        "settings-apps",
        "Apps & Startup Settings",
        &["Apps", "Startup", "Dock Icon", "Quit Settings", "Ask Before Quitting"],
        "apps",
        None,
    ),
    spec(
        "settings-brief",
        "AI Settings",
        &["Smart Intelligence", "Brief", "Brief Settings", "AI Settings"],
        "brief",
        None,
    ),
    spec(
        "edit-shortcuts",
        "Edit Keyboard Shortcuts",
        &["Keyboard Shortcuts", "Shortcuts", "Keyboard", "Key Bindings"],
        "keyboard",
        None,
    ),
];

/// A private Margin window's own row (session/private_window.rs), beside those of the catalogue it has: in no other window.
const NEW_TAB: Spec = spec("new-tab", "New Tab", &["Open New Tab", "New Page"], "tabs", Some("palette"));

/// A catalogue entry by its id.
pub fn spec_of(id: &str) -> Option<&'static Spec> {
    CATALOGUE.iter().find(|s| s.id == id)
}

/// Each Settings command's category (app/shared/ui/settings-form.ts `SETTINGS_CATEGORIES`: the page leaves out one it
/// doesn't draw on this platform, as its Settings does).
const SETTINGS_CATEGORIES: [(&str, &str); 7] = [
    ("settings-appearance", "appearance"),
    ("settings-tabs", "tabs"),
    ("settings-browsing", "browsing"),
    ("link-rules", "browsing"),
    ("settings-apps", "apps"),
    ("settings-brief", "brief"),
    ("edit-shortcuts", "keyboard"),
];

/// A part of a command's title: words, or a capsule (a space: its name, icon and colour; a folder: its name).
#[derive(Clone, Debug, PartialEq)]
pub enum Part {
    Text(String),
    Space { name: String, emoji: String, color: String },
    Folder { name: String },
}

/// One step a command runs: one of the UI's actions (app/shared/ui/actions.ts `ACTIONS`) with its argument, checked
/// and run as a click's is.
pub type Step = (&'static str, Value);

/// One command row: its id (the catalogue's, `:` and the space's or folder's id for one made per space or folder), its
/// catalogue entry, its title, the phrases a query matches, its key, whether it can run now, what it runs, and the
/// Settings category it opens.
#[derive(Clone, Debug, PartialEq)]
pub struct Command {
    pub id: String,
    pub spec: &'static str,
    pub title: Vec<Part>,
    pub words: Vec<String>,
    pub icon: &'static str,
    pub key: Option<String>,
    pub on: bool,
    pub run: Vec<Step>,
    pub category: Option<&'static str>,
    /// Whether it can run with favorites per profile, when that differs from `on` (with favorites everyone's): only
    /// Favorite Tab's ([`can_favorite`]).
    pub on_per_profile: Option<bool>,
    /// Whether it acts on the item in front ([`ON_FRONT`]): the page greys it while it draws another in front ahead of
    /// the core's word (a switch under way).
    pub front: bool,
    /// Whether it closes something ([`CLOSES`]).
    pub closes: bool,
}

/// The commands that close tabs or a window: in the bar only their words typed in full put one first (ranking.rs), so
/// two or three letters and Return never close anything.
pub const CLOSES: [&str; 4] = ["close-tab", "clear-today", "close-pane", "close-window"];

/// The commands that act on the window's item in front (its row's number, its pin, its favorite, its split).
pub const ON_FRONT: [&str; 19] = [
    "move-to-space",
    "move-to-space-switch",
    "pin",
    "unpin",
    "favorite",
    "unfavorite",
    "pin-to-folder",
    "rename-tab",
    "duplicate-tab",
    "copy-url",
    "reload",
    "go-back",
    "go-forward",
    "reset-tab",
    "close-tab",
    "add-split",
    "flip-split",
    "close-pane",
    "separate-pane",
];

/// The item the commands act on: the window's item in front, and its row's number (the page names an open item by
/// it).
#[derive(Clone, Copy, Debug)]
pub struct Front<'a> {
    pub item: &'a Item,
    pub row: i64,
}

/// What the platform says of Margin's window there.
#[derive(Clone, Copy, Debug)]
pub struct Platform {
    /// It can open another one (New Window, the Mac's ⌘N).
    pub new_windows: bool,
    /// Always over the display, so what its third button and the command bar bring is the page alone (the Mac); else
    /// the window in full screen, called that (Windows).
    pub page_alone: bool,
    /// It opens browsers' private windows inside Margin (the Mac: session/private.rs).
    pub private_windows: bool,
}
impl Default for Platform {
    fn default() -> Self {
        Platform { new_windows: true, page_alone: true, private_windows: true }
    }
}

/// What a window's commands are made of: the window, the item in front (none: the commands on an item can't run),
/// the open rows (their sound: Mute All, Unmute All), and what the platform can.
#[derive(Clone, Copy, Debug)]
pub struct Window<'a> {
    pub id: Option<i64>,
    pub front: Option<Front<'a>>,
    pub rows: &'a [(&'a LiveRow, &'a Item)],
    pub platform: Platform,
}

/// The space a window shows (state/model.ts `activeSpaceId`): its own when the state has it, else the first.
pub fn window_space(s: &LibState, window: Option<i64>) -> Option<&Rc<Space>> {
    let own = window.and_then(|w| s.windows.get(&w.to_string()));
    own.and_then(|id| s.spaces.iter().find(|sp| sp.id == *id)).or_else(|| s.spaces.first())
}

/// The window's front item from its open rows: the first one in front.
pub fn front_of<'a>(rows: &'a [(&'a LiveRow, &'a Item)]) -> Option<Front<'a>> {
    rows.iter().find(|(r, _)| r.active).map(|(r, k)| Front { item: k, row: r.number })
}

/// A title or alias with the capsule's name in its place, as one phrase to match, lower case and its spaces single.
fn phrase(text: &str, name: Option<&str>) -> String {
    let filled = match name {
        Some(n) => text.replace("{}", n),
        None => text.replace("{}", ""),
    };
    filled.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// A title as parts: the words before the capsule, the capsule, the words after it.
fn title_parts(title: &str, capsule: Option<Part>) -> Vec<Part> {
    let Some(capsule) = capsule else { return vec![Part::Text(title.to_owned())] };
    let (before, after) = title.split_once("{}").unwrap_or((title, ""));
    let mut parts = Vec::with_capacity(3);
    if !before.trim().is_empty() {
        parts.push(Part::Text(before.trim().to_owned()));
    }
    parts.push(capsule);
    if !after.trim().is_empty() {
        parts.push(Part::Text(after.trim().to_owned()));
    }
    parts
}

fn space_part(sp: &Space) -> Part {
    Part::Space { name: sp.name.to_string(), emoji: sp.emoji.to_string(), color: sp.color.to_string() }
}

fn folder_part(f: &Folder) -> Part {
    Part::Folder { name: f.name.to_string() }
}

/// What makes one command row of a catalogue entry.
struct Make<'a> {
    spec: &'static Spec,
    /// The id of the space or folder it's made for, and its capsule.
    of: Option<(&'a str, Part)>,
    /// A title of its own (Flip Split View's direction; a pinned item's Move to <folder>), else the catalogue's.
    title: Option<&'static str>,
    key: Option<String>,
    on: bool,
    run: Vec<Step>,
}

fn make(m: Make<'_>) -> Command {
    let (of_id, capsule) = match m.of {
        Some((id, part)) => (Some(id), Some(part)),
        None => (None, None),
    };
    let name = capsule.as_ref().map(|p| match p {
        Part::Space { name, .. } | Part::Folder { name } => name.clone(),
        Part::Text(t) => t.clone(),
    });
    let title = m.title.unwrap_or(m.spec.title);
    let mut words = vec![phrase(title, name.as_deref())];
    for alias in std::iter::once(&m.spec.title).chain(m.spec.aliases) {
        let p = phrase(alias, name.as_deref());
        if !words.contains(&p) {
            words.push(p);
        }
    }
    Command {
        id: match of_id {
            Some(id) => format!("{}:{id}", m.spec.id),
            None => m.spec.id.to_owned(),
        },
        spec: m.spec.id,
        title: title_parts(title, capsule),
        words,
        icon: m.spec.icon,
        key: m.key,
        on: m.on,
        run: if m.on { m.run } else { Vec::new() },
        category: SETTINGS_CATEGORIES.iter().find(|(id, _)| *id == m.spec.id).map(|(_, c)| *c),
        on_per_profile: None,
        front: ON_FRONT.contains(&m.spec.id),
        closes: CLOSES.contains(&m.spec.id),
    }
}

fn entry(id: &str) -> &'static Spec {
    spec_of(id).expect("a catalogue entry")
}

/// A command with no capsule.
fn plain(id: &str, on: bool, run: Vec<Step>) -> Command {
    let spec = entry(id);
    make(Make { spec, of: None, title: None, key: spec.key.map(str::to_owned), on, run })
}

/// The item's pin in its own space, if it's pinned.
fn pin_of<'k>(s: &LibState, k: &'k Item) -> Option<&'k str> {
    k.pinned_by.as_deref().filter(|p| pin_of_space(s, p, &k.space_id))
}

/// The item's favorite, if it's one.
fn favorite_of<'s>(s: &LibState, k: &'s Item) -> Option<&'s str> {
    k.favorite_id.as_deref().filter(|f| has_favorite(s, f))
}

/// Whether the item is one of Margin's own pages (Settings): no pin, favorite, move, split or copy for it.
fn is_margin_page(k: &Item) -> bool {
    matches!(k.target, LibTarget::Margin { .. })
}

fn is_web(k: &Item) -> bool {
    matches!(k.target, LibTarget::Web { .. })
}

/// Whether a scope of favorites can take the address (PR `favoriteScopeOf`'s scope: not full, none at the address).
fn scope_takes(s: &LibState, scope: &str, url: &str) -> bool {
    let key = js::normalize_url(url);
    let mut n = 0;
    for f in s.favorites.iter().filter(|f| scope_of(f) == scope) {
        if js::normalize_url(&f.url) == key {
            return false;
        }
        n += 1;
    }
    n < FAVORITES_CAP
}

/// Whether the item can become a favorite, with favorites everyone's (`.0`) and per profile (`.1`): an address a
/// favorite can have, and room for it with no favorite at that address in the scope it would join (PR
/// `favoriteScopeOf`: everyone's, or its space's profile's). Which applies is the favorites setting's, which the
/// library's state doesn't hold: the state says both (`on`, `onPerProfile`), the page reads the one its setting names.
fn can_favorite(s: &LibState, k: &Item) -> (bool, bool) {
    let ok = favorite_url_ok(&k.url, Some(&k.target));
    let takes = |per_profile: bool| ok && scope_takes(s, &favorite_scope_of(s, Some(&k.space_id), per_profile), &k.url);
    (takes(false), takes(true))
}

/// The folders of a space, in their places.
fn folders_in<'s>(s: &'s LibState, space_id: &str) -> Vec<&'s Rc<Folder>> {
    let mut list: Vec<(usize, &Rc<Folder>)> =
        s.folders.iter().enumerate().filter(|(_, f)| *f.space_id == *space_id).collect();
    list.sort_by(|a, b| js::num_cmp(pos_of(a.1.pos, a.0), pos_of(b.1.pos, b.0)));
    list.into_iter().map(|(_, f)| f).collect()
}

/// The commands a window can see now, in the catalogue's order: each space's and folder's own (only those that can
/// run: no Focus on the space shown, no Move to the item's own space), and every other command, greyed (`on` false,
/// nothing to run) where it can't run now (no item in front, nothing to restore, no folder to collapse…).
pub fn commands(s: &LibState, w: Window<'_>) -> Vec<Command> {
    let shown = window_space(s, w.id);
    let k = w.front.map(|f| f.item);
    let row = w.front.map(|f| Value::from(f.row));
    let pin = k.and_then(|k| pin_of(s, k));
    let favorite = k.and_then(|k| favorite_of(s, k));
    // (An item that can be moved, pinned or split: one of the person's own pages or apps, not Margin's.)
    let own = k.filter(|k| !is_margin_page(k));
    let split = k.and_then(|k| splits::split_for_item(s, &k.id));
    let mut out: Vec<Command> = Vec::with_capacity(CATALOGUE.len() + 3 * s.spaces.len() + 2 * s.folders.len());

    // Spaces: focus another; the item in front moved to another (and switched to it).
    for (i, sp) in s.spaces.iter().enumerate() {
        if shown.is_some_and(|x| x.id == sp.id) {
            continue;
        }
        let key = (i < 9).then(|| format!("space-{}", i + 1));
        out.push(make(Make {
            spec: entry("focus-space"),
            of: Some((&sp.id, space_part(sp))),
            title: None,
            key,
            on: true,
            run: vec![("space.switch", Value::from(&*sp.id))],
        }));
    }
    if let (Some(k), Some(row)) = (own.filter(|_| pin.is_none() && favorite.is_none()), &row) {
        for (id, then_switch) in [("move-to-space", false), ("move-to-space-switch", true)] {
            for sp in s.spaces.iter().filter(|sp| sp.id != k.space_id) {
                let mut run = vec![("tab.moveToSpace", json!({ "tab": row, "space": &*sp.id }))];
                if then_switch {
                    run.push(("space.switch", Value::from(&*sp.id)));
                }
                out.push(make(Make {
                    spec: entry(id),
                    of: Some((&sp.id, space_part(sp))),
                    title: None,
                    key: None,
                    on: true,
                    run,
                }));
            }
        }
    }

    // Pin and favorite: the one that applies (Unpin for a pinned item, Unfavorite for a favorite), greyed with nothing
    // in front.
    match (k, pin) {
        (Some(_), Some(p)) => out.push(plain("unpin", true, vec![("tab.unpin", Value::from(p))])),
        _ => {
            let pinnable =
                own.is_some_and(|k| favorite.is_none() && order::pin_for_url(s, &k.url, Some(&k.space_id)).is_none());
            out.push(plain("pin", pinnable, row.iter().map(|r| ("tab.pin", r.clone())).collect()));
        }
    }
    match (k, favorite) {
        (Some(_), Some(f)) => out.push(plain("unfavorite", true, vec![("favorite.remove", Value::from(f))])),
        _ => {
            let (global, per_profile) = own.map_or((false, false), |k| can_favorite(s, k));
            let run = match (pin, &row) {
                (Some(p), _) => vec![("favorite.addPin", Value::from(p))],
                (None, Some(r)) => vec![("favorite.add", r.clone())],
                (None, None) => Vec::new(),
            };
            let mut c = plain("favorite", global || per_profile, run);
            c.on = global;
            if per_profile != global {
                c.on_per_profile = Some(per_profile);
            }
            out.push(c);
        }
    }

    // Folders of the item's space: pinned into one (a pinned item moved to one), but the one it's in.
    if let (Some(k), Some(row)) = (own.filter(|_| favorite.is_none()), &row) {
        let in_folder = pin.and_then(|p| s.pins.iter().find(|x| *x.id == *p)).and_then(|p| p.folder_id.clone());
        let pinnable = pin.is_some() || order::pin_for_url(s, &k.url, Some(&k.space_id)).is_none();
        for f in folders_in(s, &k.space_id) {
            if !pinnable || in_folder.as_deref() == Some(&*f.id) {
                continue;
            }
            let (title, run) = match pin {
                Some(p) => (Some("Move to {}"), ("pin.move", json!({ "pin": p, "folder": &*f.id, "before": null }))),
                None => (None, ("tab.pinAt", json!({ "tab": row, "folder": &*f.id, "before": null }))),
            };
            out.push(make(Make {
                spec: entry("pin-to-folder"),
                of: Some((&f.id, folder_part(f))),
                title,
                key: None,
                on: true,
                run: vec![run],
            }));
        }
    }
    // The shown space's folders: a closed one opened; a new one; all collapsed or expanded.
    let folders = shown.map(|sp| folders_in(s, &sp.id)).unwrap_or_default();
    for f in folders.iter().filter(|f| !f.open) {
        out.push(make(Make {
            spec: entry("open-folder"),
            of: Some((&f.id, folder_part(f))),
            title: None,
            key: None,
            on: true,
            run: vec![("folder.toggle", Value::from(&*f.id))],
        }));
    }
    out.push(plain("new-folder", shown.is_some(), vec![("folder.new", Value::Null)]));
    let toggle = |open: bool| -> Vec<Step> {
        folders.iter().filter(|f| f.open == open).map(|f| ("folder.toggle", Value::from(&*f.id))).collect()
    };
    let (collapse, expand) = (toggle(true), toggle(false));
    out.push(plain("collapse-folders", !collapse.is_empty(), collapse));
    out.push(plain("expand-folders", !expand.is_empty(), expand));

    // The item in front.
    let rename: Vec<Step> = match (k, pin, favorite, &row) {
        (Some(_), Some(p), _, _) => vec![("pin.rename", Value::from(p))],
        (Some(_), None, Some(f), _) => vec![("favorite.rename", Value::from(f))],
        (Some(_), None, None, Some(r)) => vec![("tab.rename", r.clone())],
        _ => Vec::new(),
    };
    out.push(plain("rename-tab", !rename.is_empty(), rename));
    let web = k.filter(|k| is_web(k));
    let on_row = |action: &'static str, when: bool| -> (bool, Vec<Step>) {
        match (&row, when) {
            (Some(r), true) => (true, vec![(action, r.clone())]),
            _ => (false, Vec::new()),
        }
    };
    let (on, run) = on_row("tab.duplicate", web.is_some());
    out.push(plain("duplicate-tab", on, run));
    let (on, run) = on_row("tab.copyUrl", web.is_some_and(|k| js::is_http(&k.url)));
    out.push(plain("copy-url", on, run));
    // Its page's: loaded again, back, forward; a pin or favorite that went elsewhere, back at its own page.
    for (id, action) in [("reload", "nav.reload"), ("go-back", "nav.back"), ("go-forward", "nav.forward")] {
        out.push(plain(id, web.is_some(), vec![(action, Value::Null)]));
    }
    let away = |url: &str| k.is_some_and(|k| js::normalize_url(&k.url) != js::normalize_url(url));
    let (title, reset) = match (pin, favorite) {
        (Some(p), _) => {
            let gone = s.pins.iter().any(|x| *x.id == *p && away(&x.url));
            (None, gone.then(|| ("pin.reset", Value::from(p))))
        }
        (None, Some(f)) => {
            let gone = s.favorites.iter().any(|x| *x.id == *f && away(&x.url));
            (Some("Reset Favorite"), gone.then(|| ("favorite.reset", Value::from(f))))
        }
        (None, None) => (None, None),
    };
    out.push(make(Make {
        spec: entry("reset-tab"),
        of: None,
        title,
        key: None,
        on: reset.is_some(),
        run: reset.into_iter().collect(),
    }));
    let (on, run) = on_row("tab.close", k.is_some());
    out.push(plain("close-tab", on, run));
    out.push(plain("reopen-closed", !s.archive.is_empty(), vec![("archive.restoreLast", Value::Null)]));
    let listed = shown.is_some_and(|sp| !super::actions::loose_items(s, &sp.id, false).is_empty());
    out.push(plain("clear-today", listed, vec![("today.clear", Value::Null)]));

    // Split View: a pane added (a new split with the item in front, or another pane of its split); its split's axis
    // flipped, the pane closed or separated.
    let room = split.is_none_or(|g| g.panes.len() < MAX_SPLIT_PANES);
    out.push(plain("add-split", own.is_some() && room, vec![("split.new", Value::Null)]));
    let flip_title = match split.map(|g| g.axis) {
        Some(Axis::Vertical) => Some("Flip Split View to Side by Side"),
        Some(_) => Some("Flip Split View to Stacked"),
        None => None,
    };
    let spec = entry("flip-split");
    out.push(make(Make {
        spec,
        of: None,
        title: flip_title,
        key: None,
        on: split.is_some(),
        run: split.map(|g| vec![("split.toggleAxis", Value::from(&*g.id))]).unwrap_or_default(),
    }));
    let (on, run) = on_row("split.closePane", split.is_some());
    out.push(plain("close-pane", on, run));
    let (on, run) = on_row("split.breakOut", split.is_some());
    out.push(plain("separate-pane", on, run));

    // Sound: every open item that plays, muted; every muted one, not (the hosting toggles each: `muteTab`).
    let rows_where = |f: &dyn Fn(&LiveRow) -> bool| -> Vec<Step> {
        w.rows.iter().filter(|(r, k)| is_web(k) && f(r)).map(|(r, _)| ("tab.mute", Value::from(r.number))).collect()
    };
    let mute = rows_where(&|r| r.audible && !r.muted);
    let unmute = rows_where(&|r| r.muted);
    out.push(plain("mute-all", !mute.is_empty(), mute));
    out.push(plain("unmute-all", !unmute.is_empty(), unmute));

    // Margin's window, sidebar, spaces, Library and Settings.
    out.push(plain("toggle-sidebar", true, vec![("sidebar.toggle", Value::Null)]));
    out.push(plain("toggle-toolbar", true, vec![("toolbar.toggle", Value::Null)]));
    out.push(make(Make {
        spec: entry("full-page"),
        of: None,
        title: (!w.platform.page_alone).then_some("Full Screen"),
        key: None,
        on: true,
        run: vec![("window.fullscreen", Value::Null)],
    }));
    out.push(plain("new-window", w.platform.new_windows, vec![("window.new", Value::Null)]));
    out.push(plain("close-window", w.platform.new_windows, vec![("window.close", Value::Null)]));
    out.push(plain("view-history", true, vec![("activity.history", Value::Null)]));
    out.push(plain("recent-media", true, vec![("activity.media", Value::Null)]));
    out.push(plain("recent-downloads", true, vec![("activity.downloads", Value::Null)]));
    out.push(plain("boost-gallery", true, vec![("boost.gallery", Value::Null)]));
    out.push(plain("site-boost", true, vec![("boost.open", Value::Null)]));
    out.push(plain("new-easel", true, vec![("easel.new", Value::Null)]));
    out.push(plain("easels", true, vec![("easel.open", Value::Null)]));
    out.push(plain("quick-tab", true, vec![("quickTab.open", Value::Null)]));
    out.push(plain("private-window", w.platform.private_windows, vec![("private.new", Value::Null)]));
    // Picture in picture for the web page in front (session/pip.rs: started if a video plays there, else a toast).
    out.push(plain("pip", web.is_some(), vec![("pip.open", Value::Null)]));
    out.push(plain("new-space", true, vec![("newSpace.open", Value::Null)]));
    out.push(plain("library", true, vec![("library.open", Value::Null)]));
    out.push(plain("archive", true, vec![("library.section", Value::from("archive")), ("library.open", Value::Null)]));
    out.push(plain("settings", true, vec![("settings.open", Value::Null)]));
    // (The theme store, a page of Margin's own; its id from when it was a category of Settings: what's learned of it holds.)
    out.push(plain("import-browser", true, vec![("import.open", Value::Null)]));
    out.push(plain("set-up", true, vec![("setup.open", Value::Null)]));
    out.push(plain("settings-themes", true, vec![("themes.open", Value::Null)]));
    for (id, category) in SETTINGS_CATEGORIES {
        out.push(plain(id, true, vec![("settings.category", Value::from(category)), ("settings.open", Value::Null)]));
    }
    out
}

fn part_json(p: &Part) -> Value {
    match p {
        Part::Text(t) => json!({ "text": t }),
        Part::Space { name, emoji, color } => json!({ "space": { "name": name, "emoji": emoji, "color": color } }),
        Part::Folder { name } => json!({ "folder": { "name": name } }),
    }
}

/// One command as the page reads it.
pub fn command_json(c: &Command) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), c.id.clone().into());
    o.insert("command".into(), c.spec.into());
    o.insert("title".into(), c.title.iter().map(part_json).collect());
    o.insert("words".into(), c.words.clone().into());
    o.insert("icon".into(), c.icon.into());
    o.insert("key".into(), c.key.clone().map_or(Value::Null, Value::from));
    o.insert("on".into(), c.on.into());
    o.insert("run".into(), c.run.iter().map(|(a, arg)| json!([a, arg])).collect());
    if let Some(per_profile) = c.on_per_profile {
        o.insert("onPerProfile".into(), per_profile.into());
    }
    if c.front {
        o.insert("front".into(), true.into());
    }
    if c.closes {
        o.insert("closes".into(), true.into());
    }
    if let Some(cat) = c.category {
        o.insert("category".into(), cat.into());
    }
    Value::Object(o)
}

/// What a Margin window's state says of them (its key `commands`, no braces around): the item they act on (`item`,
/// its row `row`; null: none in front) and the rows ([`commands`], each [`command_json`]), on a platform that can open
/// another Margin window (the Mac's).
pub fn text(s: &LibState, window: Option<i64>, rows: &[(&LiveRow, &Item)]) -> String {
    text_for(s, window, rows, Platform::default())
}

/// [`text`] on a platform that says otherwise.
pub fn text_for(s: &LibState, window: Option<i64>, rows: &[(&LiveRow, &Item)], platform: Platform) -> String {
    let front = front_of(rows);
    let list: Vec<Value> = commands(s, Window { id: window, front, rows, platform }).iter().map(command_json).collect();
    let body = json!({
        "item": front.map(|f| &*f.item.id),
        "row": front.map(|f| f.row),
        "list": list,
    });
    format!("\"commands\":{body}")
}

/// A private Margin window's page in front (session/private_window.rs): one Margin draws and steers, by its number (its
/// page's row for it), one still on its way there, or its browser's own whole window, by its id.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PrivateFront<'a> {
    Page(u64),
    Opening(u64),
    Whole(&'a str),
}

/// A private Margin window's commands: the few that have a place there. Nothing of the library is read for them.
pub fn private_text(front: Option<PrivateFront<'_>>, platform: Platform) -> String {
    let page = match front {
        Some(PrivateFront::Page(n) | PrivateFront::Opening(n)) => Some(n),
        _ => None,
    };
    let steers = matches!(front, Some(PrivateFront::Page(_)));
    let of_page = |id: &str, action: &'static str| plain(id, steers, vec![(action, Value::Null)]);
    let close = match front {
        Some(PrivateFront::Page(n) | PrivateFront::Opening(n)) => vec![("tab.close", Value::from(n))],
        Some(PrivateFront::Whole(id)) => vec![("private.close", Value::from(id))],
        None => Vec::new(),
    };
    let list = [
        make(Make {
            spec: &NEW_TAB,
            of: None,
            title: None,
            key: NEW_TAB.key.map(str::to_owned),
            on: true,
            run: vec![("tab.new", Value::Null)],
        }),
        plain("private-window", platform.private_windows, vec![("private.new", Value::Null)]),
        plain("new-window", platform.new_windows, vec![("window.new", Value::Null)]),
        plain("close-tab", !close.is_empty(), close),
        of_page("reload", "nav.reload"),
        of_page("go-back", "nav.back"),
        of_page("go-forward", "nav.forward"),
        plain("copy-url", page.is_some(), page.iter().map(|n| ("tab.copyUrl", Value::from(*n))).collect()),
        plain("toggle-sidebar", true, vec![("sidebar.toggle", Value::Null)]),
        plain("toggle-toolbar", true, vec![("toolbar.toggle", Value::Null)]),
        make(Make {
            spec: entry("full-page"),
            of: None,
            title: (!platform.page_alone).then_some("Full Screen"),
            key: None,
            on: true,
            run: vec![("window.fullscreen", Value::Null)],
        }),
    ];
    let list: Vec<Value> = list.iter().map(command_json).collect();
    format!("\"commands\":{}", json!({ "item": null, "row": page, "list": list }))
}

#[cfg(test)]
#[path = "commands_tests.rs"]
mod tests;
