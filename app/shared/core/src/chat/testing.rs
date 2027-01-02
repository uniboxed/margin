//! An invented library, invented facts and a window for the chat's tests. Nobody's names, nobody's pages.

use std::cell::Cell;
use std::collections::BTreeSet;
use std::rc::Rc;

use serde_json::{Value, json};

use crate::data::library::LibraryStore;
use crate::data::store::DataStore;
use crate::json::Object;
use crate::library::actions::Env;
use crate::library::js::LocaleCompare;
use crate::library::vectors::AsciiCollation;
use crate::library::{Library, LibraryHost};
use crate::session::LiveRow;

use super::facts::Facts;
use super::world::{Theme, World};

pub const NOW: f64 = 1_798_600_000_000.0;
const HOUR: f64 = 3_600_000.0;

struct Host {
    now: Rc<Cell<f64>>,
    given: Cell<u32>,
}

impl LibraryHost for Host {
    fn env(&self) -> Env {
        self.given.set(self.given.get() + 1);
        Env { now: self.now.get(), ids: (0..4).map(|i| format!("n{}x{i}", self.given.get())).collect() }
    }
    fn now(&self) -> f64 {
        self.now.get()
    }
    fn changed(&self, _: &BTreeSet<String>) {}
}

/// A Margin with three spaces: Home, Work (in front, with a folder and pins) and Secret, whose words must never go out
/// when it's hidden.
pub struct Home {
    pub dir: tempfile::TempDir,
    pub library: Library,
    pub now: Rc<Cell<f64>>,
    pub facts: Facts,
    pub theme: Theme,
    pub live: Vec<LiveRow>,
    pub lists: Object,
}

pub fn object(v: Value) -> Object {
    v.as_object().cloned().unwrap_or_default()
}

impl Home {
    pub fn new() -> Home {
        let dir = tempfile::tempdir().unwrap();
        let now = Rc::new(Cell::new(NOW));
        let mut store = DataStore::new(dir.path()).flat();
        store.now = Box::new(|| 1.0);
        let host = Host { now: now.clone(), given: Cell::new(0) };
        let compare: Box<dyn LocaleCompare> = Box::new(AsciiCollation::new());
        let library = Library::new(LibraryStore::new(store), Box::new(host), compare);
        let row =
            |collection: &str, id: &str, value: Value| json!({ "collection": collection, "id": id, "value": value });
        let tab = |id: &str, space: &str, title: &str, url: &str, hours: f64| {
            row(
                "tabs",
                id,
                json!({ "spaceId": space, "title": title, "url": url, "lastUsed": NOW - hours * HOUR, "order": hours }),
            )
        };
        library.apply(
            &[
                row("spaces", "s-home", json!({ "name": "Home", "order": 0 })),
                row("spaces", "s-work", json!({ "name": "Work", "order": 1, "theme": "arcadia" })),
                row("spaces", "s-secret", json!({ "name": "Doctor", "order": 2 })),
                row("windows", "1", json!({ "spaceId": "s-work" })),
                row("folders", "f-clients", json!({ "spaceId": "s-work", "name": "Clients", "pos": 1 })),
                row("pins", "p-boat", json!({ "spaceId": "s-work", "title": "Boat trip", "url": "https://forum.example.net/boat", "pos": 0 })),
                row(
                    "pins",
                    "p-list",
                    json!({ "spaceId": "s-work", "title": "Release checklist", "url": "https://docs.example.com/list?id=77", "folderId": "f-clients", "pos": 0 }),
                ),
                row("favorites", "v-mail", json!({ "title": "Letters", "url": "https://mail.example.com/u/0/inbox", "pos": 0 })),
                tab("t-plan", "s-work", "Quarterly plan", "https://docs.example.com/d/9f3k2?token=abc123#h", 0.0),
                tab("t-pull", "s-work", "Pull request 12", "https://code.example.com/a/b/pull/12", 3.0),
                tab("t-ball", "s-work", "Lisbon to Porto by train", "https://trains.example.org/lisbon", 30.0),
                tab("t-letter", "s-work", "Inbox (3) mia.stone@example.com", "https://mail.example.com/u/0/", 50.0),
                tab("t-home", "s-home", "Bread, slowly", "https://bread.example.org/", 5.0),
                tab("t-secret", "s-secret", "Results of the scan", "https://clinic.example.org/results/8812", 1.0),
                row(
                    "archive",
                    "a-old",
                    json!({ "title": "Old recipe", "url": "https://bread.example.org/old", "spaceId": "s-home", "closedAt": NOW - 60.0 * HOUR }),
                ),
                row("airTraffic", "r-code", json!({ "pattern": "code.example.com", "spaceId": "s-work", "order": 0 })),
            ],
            1.0,
        );
        let live = |item: &str, number: i64, active: bool| LiveRow {
            item: item.into(),
            number,
            index: number,
            active,
            visible: active,
            audible: false,
            muted: false,
        };
        Home {
            dir,
            library,
            now,
            facts: facts(),
            theme: theme(),
            live: vec![live("t-plan", 1, true), live("t-pull", 2, false)],
            lists: Object::new(),
        }
    }

    pub fn world(&self) -> World<'_> {
        World {
            library: &self.library,
            facts: &self.facts,
            window: 1,
            live: self.live.clone(),
            now: self.now.get(),
            theme: self.theme.clone(),
            language: Some("English".into()),
            lists: self.lists.clone(),
        }
    }

    /// More tabs in the space in front: `t-more0` …
    pub fn more_tabs(&self, n: usize) {
        let rows: Vec<Value> = (0..n)
            .map(|i| {
                let value = json!({ "spaceId": "s-work", "title": format!("Page {i}"), "url": format!("https://more.example.org/{i}"), "lastUsed": NOW - 100.0 * HOUR });
                json!({ "collection": "tabs", "id": format!("t-more{i}"), "value": value })
            })
            .collect();
        self.library.apply(&rows, 2.0);
    }
}

pub fn facts() -> Facts {
    let v = json!({
        "v": 1,
        "same": [["archive", "closed", "disappear"]],
        "lines": [
            { "kind": "setting", "id": "archiveAfterHours", "name": "Archive unused tabs", "place": "Settings › Tabs", "words": ["disappear", "gone"],
              "text": "Tabs nobody used go to the archive.", "form": "choice", "default": 12,
              "values": [{ "id": "12", "name": "After 12 hours", "value": 12 }, { "id": "24", "name": "After 24 hours", "value": 24 }, { "id": "0", "name": "Never", "value": 0 }] },
            { "kind": "setting", "id": "keepHistory", "name": "Keep history", "place": "Settings › Privacy", "form": "toggle", "default": true },
            { "kind": "setting", "id": "errorReports", "name": "Send error reports", "place": "Settings › Apps & Startup", "form": "toggle", "default": false },
            { "kind": "setting", "id": "defaultBrowser", "name": "Open links with Margin", "place": "Settings › Browsers", "form": "toggle", "default": false },
            { "kind": "setting", "id": "sidebarPinnedOpen", "name": "Keep the sidebar open", "place": "Settings › Sidebar", "form": "toggle", "default": true },
            { "kind": "key", "id": "copyUrl", "name": "Copy the address", "keys": "⇧⌘C" },
            { "kind": "key", "id": "ask", "name": "Ask", "keys": "⇧⌘A" },
            { "kind": "command", "id": "new-tab", "name": "New Tab…", "words": ["open"] },
            { "kind": "theme", "id": "arcadia", "name": "Arcadia" },
            { "kind": "theme", "id": "luna", "name": "Luna" },
            { "kind": "field", "id": "text", "form": "steps", "values": ["small", "normal", "large"], "text": "larger" },
            { "kind": "field", "id": "rows", "form": "steps", "values": ["compact", "normal", "roomy"], "text": "higher" },
            { "kind": "field", "id": "warmth", "form": "steps", "text": "warmer" },
            { "kind": "field", "id": "accent", "form": "color", "text": "the color of buttons" },
            { "kind": "field", "id": "font", "form": "choice", "values": ["own", "system", "rounded", "serif", "mono"] },
            { "kind": "field", "id": "corners", "form": "steps", "text": "rounder" },
            { "kind": "field", "id": "pattern", "form": "choice", "values": ["none", "dots", "grid"] },
            { "kind": "thing", "id": "archive", "name": "The archive", "text": "Closed tabs are kept here for thirty days." },
            { "kind": "missing", "id": "sync", "name": "Sync between Macs", "text": "Margin doesn't do that." }
        ]
    });
    let mut facts = Facts::from_json(&object(v));
    facts.add_ons = true;
    facts
}

pub fn theme() -> Theme {
    Theme::from_json(Some(&json!({
        "id": "arcadia", "name": "Arcadia", "fields": { "rows": "normal", "text": "normal", "font": "own" },
        "changes": [
            { "id": "row-2", "name": "Bigger rows", "parts": ["rows"], "by": "asked", "at": NOW - HOUR, "on": true },
            { "id": "row-1", "name": "Blue accent", "parts": ["accent"], "by": "hand", "at": NOW - 5.0 * HOUR, "on": true }
        ]
    })))
}
