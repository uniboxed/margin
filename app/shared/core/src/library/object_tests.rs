// The library object (L:89-286) and library.js's entry (LT:939): every kind of the shared vectors through the entry,
// the object's perform as Library.swift's (the store, the observers, the requests kept and handed to the sink in its
// order), re-entered on every call out (as the session's tests do), the import once over a data object's sets, and
// the cost of a perform through the object (ignored: `cargo test --release -p margin-core object_costs -- --ignored
// --nocapture`).

use std::cell::{Cell, RefCell};
use std::collections::BTreeSet;
use std::rc::{Rc, Weak};
use std::time::Instant;

use serde_json::{Value, json};

use super::*;
use crate::data::library::LibraryStore;
use crate::data::store::{DataProfile, DataStore, Stored};
use crate::data::testing::temp;
use crate::library::vectors::{self, AsciiCollation};

// ---- every kind of the vectors through the entry ------------------------------------------------------------------

#[test]
fn every_vector_through_library_js_entry() {
    let checked = vectors::run_entry(&AsciiCollation::new());
    eprintln!("library.js's entry: checked {checked:?}");
}

#[test]
fn the_entry_answers_as_library_js() {
    let c = AsciiCollation::new();
    let v = |name: &str, args: &str| serde_json::from_str::<Value>(&call(name, args, &c)).unwrap();
    assert_eq!(v("nope", "[]"), json!({ "error": "no function nope" }));
    assert!(v("perform", "[").get("error").is_some(), "not JSON: an error");
    assert_eq!(v("actions", "[]")["value"].as_array().map(Vec::len), Some(64));
    assert_eq!(
        v("perform", r#"[{}, "nothing", {}, {"now": 1}]"#),
        json!({ "value": { "ok": false, "error": "unsupported", "changes": [], "requests": [] } }),
        "a failure has no result, as LT's"
    );
    let made = v("perform", r#"[{}, "createSpace", {"name": "A"}, {"now": 1, "ids": ["abcd"]}]"#);
    assert_eq!(made["value"]["result"], json!({ "spaceId": "sp-abcd" }));
    assert_eq!(v("perform", r#"[{}, "createSpace", {"name": "A"}]"#)["value"]["ok"], json!(true), "no env: now 0");
    assert_eq!(v("snapshot", "[null]")["value"]["library"], json!({ "v": 1, "imported": false }));
    let imported = v("importValues", r#"[{}, [], [], {"now": 3}]"#);
    assert_eq!(imported["value"]["changes"][0]["value"]["at"], json!(3));
    assert_eq!(imported["value"]["counts"], json!({ "spaces": 0, "pins": 0, "folders": 0, "tabs": 0, "archive": 0 }));
}

// ---- the object -------------------------------------------------------------------------------------------------

/// What happened, in order: `env`, `now`, `changed …`, `request …`, and what a call back in read.
#[derive(Default)]
struct Seen(RefCell<Vec<String>>);

impl Seen {
    fn push(&self, s: impl Into<String>) {
        self.0.borrow_mut().push(s.into());
    }
    fn take(&self) -> Vec<String> {
        std::mem::take(&mut *self.0.borrow_mut())
    }
}

/// The host: the env from a counter (4 ids an action, Swift's count), a fixed clock, the observers recorded; and on
/// every call out, the library re-entered (`reenter`: every read, and once a nested perform from an observer).
struct Host {
    seen: Rc<Seen>,
    library: RefCell<Weak<Library>>,
    next: Cell<u32>,
    reenter: bool,
    nested: Cell<bool>,
}

impl Host {
    fn new(seen: Rc<Seen>, reenter: bool) -> Host {
        Host { seen, library: RefCell::new(Weak::new()), next: Cell::new(0), reenter, nested: Cell::new(false) }
    }

    fn back_in(&self, at: &str) {
        if !self.reenter {
            return;
        }
        let Some(lib) = self.library.borrow().upgrade() else { return };
        // Every read, while the edit is under way: a borrow held across this call out would panic here.
        let _ = lib.snapshot();
        let _ = lib.state_text(None, "");
        let _ = lib.keeps("t-x");
        let _ = lib.space_theme(1);
        let _ = lib.state();
        let _ = lib.item("tabs", "t-x");
        let _ = lib.live("spaces");
        let _ = lib.values();
        let _ = lib.is_imported();
        let _ = lib.requests();
        let _ = lib.take_log();
        self.seen.push(format!("{at}: read back in"));
    }
}

struct HostRef(Rc<Host>);

impl LibraryHost for HostRef {
    fn env(&self) -> actions::Env {
        self.0.seen.push("env");
        self.0.back_in("env");
        let n = self.0.next.get() + 1;
        self.0.next.set(n);
        actions::Env { now: 1000.0 + f64::from(n), ids: (0..4).map(|i| format!("id{n}x{i}")).collect() }
    }
    fn now(&self) -> f64 {
        self.0.seen.push("now");
        self.0.back_in("now");
        2000.0
    }
    fn changed(&self, collections: &BTreeSet<String>) {
        self.0.seen.push(format!("changed {}", collections.iter().cloned().collect::<Vec<_>>().join(",")));
        self.0.back_in("changed");
        // Once: an observer that edits (a perform inside a perform's observer), the same object.
        if self.0.reenter && !self.0.nested.replace(true) {
            let lib = self.0.library.borrow().upgrade();
            if let Some(lib) = lib {
                let space = lib.state().spaces.first().map(|s| s.id.to_string()).unwrap_or_default();
                let out = lib.perform("renameSpace", &json!({ "spaceId": space, "name": "Renamed inside" }));
                self.0.seen.push(format!("nested perform ok {}", out.outcome.ok));
            }
        }
    }
}

/// The session's stand-in as the sink: each request recorded, and the library read back in (as the session's
/// `library_request` reads it: the item's address).
struct Sink {
    seen: Rc<Seen>,
    host: Rc<Host>,
}

impl RequestSink for Sink {
    fn request(&self, r: &actions::Request) {
        self.seen.push(format!("request {}", r.get("type").and_then(Value::as_str).unwrap_or("?")));
        self.host.back_in("request");
    }
}

fn library(root: &std::path::Path, reenter: bool) -> (Rc<Library>, Rc<Seen>, Rc<Host>) {
    let seen = Rc::new(Seen::default());
    let host = Rc::new(Host::new(seen.clone(), reenter));
    let mut store = DataStore::new(root).flat();
    store.now = Box::new(|| 1.0);
    let lib = Rc::new(Library::new(
        LibraryStore::new(store),
        Box::new(HostRef(host.clone())),
        Box::new(AsciiCollation::new()),
    ));
    *host.library.borrow_mut() = Rc::downgrade(&lib);
    (lib, seen, host)
}

#[test]
fn a_windows_space_theme_and_state() {
    // MarginWindowController `spaceTheme`'s cases (margin-window-tests.swift, until commit 7): the window's space's
    // own, a space with none, a window with no space of its own or one gone (the first space's), no spaces.
    let dir = temp();
    let (lib, _, _) = library(dir.path(), false);
    assert_eq!(lib.space_theme(1), None, "no spaces: none");
    let space = |id: &str, order: u32, theme: Option<&str>| {
        let mut v = json!({ "name": id, "order": order });
        if let Some(t) = theme {
            v["theme"] = json!(t);
        }
        json!({ "collection": "spaces", "id": id, "value": v })
    };
    let window = |w: &str, s: &str| json!({ "collection": "windows", "id": w, "value": { "spaceId": s } });
    lib.apply(
        &[
            space("a", 0, Some("pixel")),
            space("b", 1, None),
            space("c", 2, Some("material")),
            window("1", "c"),
            window("2", "b"),
            window("3", "gone"),
        ],
        1.0,
    );
    assert_eq!(lib.space_theme(1).as_deref(), Some("material"), "the window's space's own");
    assert_eq!(lib.space_theme(2), None, "a space with none: none (the profile's)");
    assert_eq!(lib.space_theme(9).as_deref(), Some("pixel"), "a window with no space of its own: the first space's");
    assert_eq!(lib.space_theme(3).as_deref(), Some("pixel"), "its space gone: the first space's");
    lib.apply(
        &[json!({ "collection": "spaces", "id": "a", "value": { "name": "a", "order": 0, "theme": "x".repeat(60) } })],
        2.0,
    );
    assert_eq!(lib.space_theme(9), None, "a theme that isn't a theme's id (too long): none");
    lib.apply(&[json!({ "collection": "spaces", "id": "a", "value": { "name": "a", "order": 0, "theme": 3 } })], 3.0);
    assert_eq!(lib.space_theme(9), None, "not a string: none");

    // A space's appearance (M2.9 step 3): its background's light or dark, the space found as its theme is; none for
    // automatic, an odd one, no background, no spaces.
    assert_eq!(lib.space_appearance(1), None, "no background: the system's");
    let bg = |id: &str, order: u32, appearance: serde_json::Value| json!({ "collection": "spaces", "id": id, "value": { "name": id, "order": order, "background": { "colors": ["#123456"], "appearance": appearance } } });
    lib.apply(&[bg("a", 0, json!("dark")), bg("b", 1, json!("auto")), bg("c", 2, json!("light"))], 4.0);
    assert_eq!(lib.space_appearance(1), Some("light"), "the window's space's own");
    assert_eq!(lib.space_appearance(2), None, "automatic: the system's");
    assert_eq!(lib.space_appearance(9), Some("dark"), "a window with no space of its own: the first space's");
    assert_eq!(lib.space_appearance(3), Some("dark"), "its space gone: the first space's");
    lib.apply(&[bg("c", 2, json!("Dark"))], 5.0);
    assert_eq!(lib.space_appearance(1), None, "an odd one: read as automatic");
    // (A light or dark alone, no colour or picture: Edit Theme Color's Light or Dark before a colour is picked.)
    let alone = |appearance: &str| json!({ "collection": "spaces", "id": "c", "value": { "name": "c", "order": 2, "background": { "colors": [], "appearance": appearance } } });
    lib.apply(&[alone("dark")], 5.5);
    assert_eq!(lib.space_appearance(1), Some("dark"), "a dark alone: dark, no colour needed");
    lib.apply(&[alone("auto")], 5.7);
    assert_eq!(lib.space_appearance(1), None, "automatic alone: none, the system's");
    lib.apply(&[space("c", 2, None)], 6.0);
    assert_eq!(lib.space_appearance(1), None, "its background gone: the system's");
    // One's theme given a light or dark in the theme store: its, unless the space has one of its own.
    let theme = |id: &str, scheme: &str| json!({ "collection": "themeSettings", "id": id, "value": { "marginScheme": scheme } });
    lib.apply(&[space("c", 2, Some("luna")), theme("luna", "dark"), theme("arcadia", "light")], 7.0);
    assert_eq!(lib.space_appearance(1), Some("dark"), "its theme's");
    lib.apply(&[space("c", 2, None)], 8.0);
    assert_eq!(lib.space_appearance(1), Some("light"), "no theme of its own: Arcadia's");
    lib.apply(&[json!({ "collection": "settings", "id": "theme", "value": "luna" })], 9.0);
    assert_eq!(lib.space_appearance(1), Some("dark"), "the profile's theme's");
    lib.apply(&[bg("c", 2, json!("light"))], 10.0);
    assert_eq!(lib.space_appearance(1), Some("light"), "its own light first");
    lib.apply(&[space("c", 2, Some("luna")), theme("luna", "bright"), theme("mine", "dark")], 11.0);
    assert_eq!(lib.space_appearance(1), None, "an odd one: none");
    lib.apply(&[space("c", 2, Some("mine"))], 12.0);
    assert_eq!(lib.space_appearance(1), None, "not one of Margin's own themes: none");
    // One made here, drawn with a built-in one: its own light or dark, not that one's.
    let made = |id: &str, base: &str| json!({ "collection": "madeThemes", "id": id, "value": { "name": "Rainy Evening", "base": base } });
    lib.set_themes([]);
    let rain = "made-rain";
    lib.apply(&[made(rain, "luna"), theme("luna", "light"), theme(rain, "dark"), space("c", 2, Some(rain))], 13.0);
    assert_eq!(lib.space_theme(1).as_deref(), Some(rain));
    assert_eq!(lib.space_appearance(1), Some("dark"), "its own, kept under its own name");
    lib.apply(&[made("made-old", "gone"), theme("mine", "dark")], 14.0);
    let base = |id: &str| lib.base_of(id);
    assert_eq!(
        [base(rain), base("made-old"), base("made-none"), base("mine")],
        ["luna", "arcadia", "made-none", "mine"]
    );

    // The state with no session's open items: the kept snapshot, then the items the actions would pick and the split's
    // limits, the command bar's commands, then the tail, before its last brace.
    let text = lib.snapshot().text.clone();
    let picks = crate::library::picks::text(&lib.state(), lib.compare());
    assert!(picks.starts_with("\"picks\":{\"spaces\":{") && picks.contains("\"splitLimits\":"), "{picks}");
    let commands = crate::library::commands::text(&lib.state(), None, &[]);
    assert!(commands.starts_with("\"commands\":{\"item\":null,"), "{commands}");
    assert_eq!(lib.state_text(None, ""), format!("{},{picks},{commands}}}", &text[..text.len() - 1]));
    assert_eq!(
        lib.state_text(None, r#""settings":{}"#),
        format!("{},{picks},{commands},\"settings\":{{}}}}", &text[..text.len() - 1])
    );
    assert!(!lib.keeps("t-a"));
    lib.apply(&[json!({ "collection": "tabs", "id": "t-a", "value": { "url": "https://a/", "spaceId": "a" } })], 4.0);
    assert!(lib.keeps("t-a") && !lib.keeps("t-b"), "kept: an item the snapshot has as a tab");
}

/// A sink that hears the collections an edit changed too (the session's: a split or a page gone checks its pane
/// windows, session/events.rs `pane_check_soon`).
struct ChangeSink {
    seen: Rc<Seen>,
}

impl RequestSink for ChangeSink {
    fn request(&self, r: &actions::Request) {
        self.seen.push(format!("request {}", r.get("type").and_then(Value::as_str).unwrap_or("?")));
    }
    fn changed(&self, collections: &BTreeSet<String>) {
        self.seen.push(format!("sink changed {}", collections.iter().cloned().collect::<Vec<_>>().join(",")));
    }
}

#[test]
fn an_edit_tells_the_sink_what_it_changed_after_the_observers_and_before_its_requests_nothing_when_nothing_changed() {
    let dir = temp();
    let (lib, seen, _host) = library(dir.path(), false);
    let sink: Rc<dyn RequestSink> = Rc::new(ChangeSink { seen: seen.clone() });
    lib.set_sink(Some(Rc::downgrade(&sink)));
    assert!(lib.perform("createSpace", &json!({ "windowId": 1, "name": "Work" })).outcome.ok);
    assert_eq!(seen.take(), ["env", "now", "changed spaces,windows", "sink changed spaces,windows"]);
    // A perform that changes nothing (a space renamed to its own name): neither told.
    let again = lib.perform("renameSpace", &json!({ "spaceId": "sp-id1x0", "name": "Work" }));
    assert!(again.changed.is_empty(), "{again:?}");
    assert!(!seen.take().iter().any(|l| l.contains("changed")), "nothing changed: no word");
}

#[test]
fn a_perform_as_library_swift_makes_it() {
    let dir = temp();
    let (lib, seen, host) = library(dir.path(), false);
    let sink: Rc<dyn RequestSink> = Rc::new(Sink { seen: seen.clone(), host: host.clone() });
    lib.set_sink(Some(Rc::downgrade(&sink)));

    let made = lib.perform("createSpace", &json!({ "windowId": 1, "name": " Work " }));
    assert!(made.outcome.ok, "{made:?}");
    assert_eq!(made.outcome.result, json!({ "spaceId": "sp-id1x0" }), "the env's ids first");
    assert_eq!(made.changed, BTreeSet::from(["spaces".to_string(), "windows".to_string()]));
    // The env, then the store's time, then the observers (createSpace asks nothing).
    assert_eq!(seen.take(), ["env", "now", "changed spaces,windows"]);
    assert_eq!(lib.live("spaces")["sp-id1x0"]["name"], json!("Work"));
    assert_eq!(
        DataStore::new(dir.path())
            .flat()
            .load(&crate::data::library::key())
            .map(|s| s.set.item("spaces", "sp-id1x0").map(|i| i.updated_at)),
        Some(Some(2000.0)),
        "stored at the host's now"
    );

    // The state is read once per revision: the same until something is stored.
    let a = lib.state();
    assert!(Rc::ptr_eq(&a, &lib.state()));
    assert!(Rc::ptr_eq(&lib.snapshot(), &lib.snapshot()));
    assert_eq!(
        lib.snapshot().text,
        *snapshot::snapshot(&lib.values(), &AsciiCollation::new()),
        "the kept snapshot is the values' snapshot"
    );

    // A refusal: nothing stored, no observer, no request.
    let refused = lib.perform("renameSpace", &json!({ "spaceId": "none", "name": "X" }));
    assert!(!refused.outcome.ok && refused.changed.is_empty());
    assert_eq!(seen.take(), ["env"]);
    assert!(Rc::ptr_eq(&a, &lib.state()), "nothing stored: the same state");

    // The env, the store's time, the observers, then the requests: L:205-225's order.
    let space = "sp-id1x0";
    lib.perform("setSpace", &json!({ "windowId": 2, "spaceId": space }));
    assert_eq!(seen.take(), ["env", "now", "changed windows", "request setSpace"]);
    // An edit that changes nothing stored tells no one but still hands on its requests.
    lib.perform("setSpace", &json!({ "windowId": 1, "spaceId": space }));
    assert_eq!(seen.take(), ["env", "request setSpace"]);

    // An item, its request, and the last 100 requests kept.
    let added = lib.perform("addItem", &json!({ "windowId": 1, "spaceId": space, "url": "https://a.example/" }));
    let item = added.outcome.result["tabId"].as_str().unwrap().to_owned();
    assert_eq!(lib.item("tabs", &item).map(|v| v["url"].clone()), Some(json!("https://a.example/")));
    seen.take();
    for _ in 0..120 {
        lib.perform("activateTab", &json!({ "windowId": 1, "tabId": item }));
    }
    let kept = lib.requests();
    assert_eq!(kept.len(), REQUESTS_KEPT);
    assert_eq!(kept.last().and_then(|r| r.get("type")), Some(&json!("activateTab")));
    assert!(kept.iter().all(|r| r.get("type") == Some(&json!("activateTab"))), "the oldest dropped");

    // No sink (gone): the requests are only the answer's.
    seen.take();
    drop(sink);
    let out = lib.perform("activateTab", &json!({ "windowId": 1, "tabId": item }));
    assert_eq!(out.outcome.requests.len(), 1);
    assert!(!seen.take().iter().any(|s| s.starts_with("request")));
    assert_eq!(
        out.to_json(),
        json!({ "ok": true, "result": { "shown": item }, "changed": ["tabs"], "requests": [out.outcome.requests[0].clone()] })
    );
}

#[test]
fn re_entered_on_every_call_out() {
    let dir = temp();
    let (lib, seen, host) = library(dir.path(), true);
    let sink: Rc<dyn RequestSink> = Rc::new(Sink { seen: seen.clone(), host: host.clone() });
    lib.set_sink(Some(Rc::downgrade(&sink)));
    let made = lib.perform("createSpace", &json!({ "windowId": 1, "name": "A" }));
    assert!(made.outcome.ok);
    let space = made.outcome.result["spaceId"].as_str().unwrap().to_owned();
    let seen_now = seen.take();
    assert_eq!(
        seen_now,
        [
            "env",
            "env: read back in",
            "now",
            "now: read back in",
            "changed spaces,windows",
            "changed: read back in",
            // The nested perform, whole, inside the outer one's observer.
            "env",
            "env: read back in",
            "now",
            "now: read back in",
            "changed spaces",
            "changed: read back in",
            "nested perform ok true",
        ]
    );
    // A request handled while the library is read back in.
    lib.perform("setSpace", &json!({ "windowId": 2, "spaceId": space }));
    assert_eq!(
        seen.take(),
        [
            "env",
            "env: read back in",
            "now",
            "now: read back in",
            "changed windows",
            "changed: read back in",
            "request setSpace",
            "request: read back in",
        ]
    );
    assert_eq!(lib.live("spaces")[&space]["name"], json!("Renamed inside"), "the nested edit stored");
    assert_eq!(lib.state().spaces[0].name.as_ref(), "Renamed inside", "and the state read again after it");
    // Every action of the vectors' first cases, re-entered each time, never a borrow held.
    let groups = vectors::groups_named("recorded-library");
    let mut performed = 0;
    for case in groups.iter().flat_map(|g| &g.cases).take(10) {
        for step in &case.steps {
            if let vectors::Kind::Perform { action, payload, .. } = &step.kind {
                lib.perform(action, payload);
                performed += 1;
            }
        }
    }
    assert!(performed > 10, "{performed}");
}

// ---- the import once ----------------------------------------------------------------------------------------------

fn space(name: &str, order: f64) -> Value {
    json!({ "name": name, "emoji": "", "color": "", "order": order })
}

#[test]
fn the_import_once_over_the_data_sets() {
    // Library.swift's importChecks (T/library-tests.swift:126-174): two Safari profiles, both with a `personal` space
    // and the same tab id, browser.json's order.
    let dir = temp();
    let root = dir.path();
    let mut store = DataStore::new(root);
    let tab = |url: &str, space: &str| json!({ "url": url, "title": "", "icon": "", "spaceId": space, "order": 1, "lastUsed": 1, "selected": false });
    let put = |store: &mut DataStore, profile: &str, values: Value| {
        let set = vectors::data_set(values.as_object().unwrap());
        store.save(&DataProfile::new("safari", profile), Stored::new(set, 0.0), None).expect("saved");
    };
    put(
        &mut store,
        "s-default",
        json!({
            "spaces": { "personal": space("Personal", 0.0), "work": space("Work", 1.0) },
            "pins": { "p-1": { "spaceId": "work", "url": "https://mail.example/", "title": "Mail", "folderId": null, "pos": 0 } },
            "tabs": { "t-same": tab("https://a.example/", "personal") },
            "settings": { "s": { "theme": "arcadia" } },
        }),
    );
    put(
        &mut store,
        "s-OTHER",
        json!({ "spaces": { "personal": space("Home", 0.0) }, "tabs": { "t-same": tab("https://b.example/", "personal") } }),
    );
    // A Chrome profile's set: after Safari's (Safari first, then the browsers by name).
    let chrome =
        vectors::data_set(json!({ "spaces": { "c1": space("C", 1.0), "c2": space("D", 0.0) } }).as_object().unwrap());
    store.save(&DataProfile::new("chrome", "Default"), Stored::new(chrome, 0.0), None).expect("saved");
    let browser = root.join("safari").join("browser.json");
    std::fs::write(
        &browser,
        json!({ "format": 1, "browser": "safari", "order": [["s-default", "personal"], ["s-OTHER", "personal"], ["s-default", "work"]],
                "profiles": { "s-default": { "name": "Default", "firstSeen": 1 }, "s-OTHER": { "name": "Other", "firstSeen": 2 } }, "savedAt": 1 })
        .to_string(),
    )
    .expect("written");
    let files = |root: &std::path::Path| -> Vec<(String, Vec<u8>)> {
        let mut out = Vec::new();
        let mut stack = vec![root.to_path_buf()];
        while let Some(d) = stack.pop() {
            for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
                let p = e.path();
                if p.is_dir() {
                    stack.push(p);
                } else if !p.starts_with(root.join("app")) {
                    out.push((p.to_string_lossy().into_owned(), std::fs::read(&p).unwrap_or_default()));
                }
            }
        }
        out.sort();
        out
    };
    let before = files(root);
    let mut data = DataStore::new(root);
    let (sets, order) = import::sources(&mut data);
    assert_eq!(
        sets.iter().map(|s| format!("{}:{}", s.browser, s.profile)).collect::<Vec<_>>(),
        ["safari:s-OTHER", "safari:s-default", "chrome:Default"],
        "Safari's first, each browser's in the data's order"
    );
    assert_eq!(
        order,
        [
            ("safari", "s-default", "personal"),
            ("safari", "s-OTHER", "personal"),
            ("safari", "s-default", "work"),
            ("chrome", "Default", "c2"),
            ("chrome", "Default", "c1"),
        ]
        .map(|(b, p, s)| (b.to_string(), p.to_string(), s.to_string()))
    );
    assert!(sets.iter().all(|s| s.values.get("settings").is_none()), "the five collections only");

    let (lib, seen, _host) = library(&root.join("app"), false);
    let counts = lib.import_once(&sets, &order).expect("runs once");
    assert_eq!(counts, Counts { spaces: 5, pins: 1, folders: 0, tabs: 2, archive: 0 });
    assert_eq!(seen.take(), ["now", "now", "changed imports,pins,spaces,tabs"]);
    assert_eq!(
        lib.take_log().iter().map(|n| n.text.clone()).collect::<Vec<_>>(),
        ["library: imported 3 profile set(s): archive 0, folders 0, pins 1, spaces 5, tabs 2"],
        "L:274's line"
    );
    let state = lib.state();
    assert_eq!(
        state.spaces.iter().map(|s| s.id.to_string()).collect::<Vec<_>>(),
        [
            "safari:s-default:personal",
            "safari:s-OTHER:personal",
            "safari:s-default:work",
            "chrome:Default:c2",
            "chrome:Default:c1"
        ],
        "the person's order"
    );
    assert_eq!(state.spaces[1].profile.as_deref(), Some("s-OTHER"));
    assert_eq!(state.kept.len(), 2, "the same tab id in two profiles: two items");
    assert_eq!(lib.live("pins")["safari:s-default:p-1"]["spaceId"], json!("safari:s-default:work"));
    assert!(lib.live("settings").is_empty());
    assert_eq!(lib.live("imports")["done"]["sets"], json!(["safari:s-OTHER", "safari:s-default", "chrome:Default"]));
    assert!(lib.is_imported());
    assert_eq!(lib.import_once(&sets, &order), None, "never twice");
    let (again, _, _) = library(&root.join("app"), false);
    assert!(again.is_imported() && again.import_once(&sets, &order).is_none(), "nor after a relaunch");
    assert_eq!(files(root), before, "the profiles' files as they were");

    // Nothing to import: the marker alone.
    let bare = temp();
    let mut none = DataStore::new(bare.path());
    let (sets, order) = import::sources(&mut none);
    assert!(sets.is_empty() && order.is_empty());
    let (lib, _, _) = library(&bare.path().join("app"), false);
    assert_eq!(lib.import_once(&sets, &order), Some(Counts::default()));
    assert!(lib.is_imported() && lib.state().spaces.is_empty());
}

/// The extension's own set as a fresh install makes it (tests/fixtures/extension-default-set.json, written by
/// tests/import-set.test.ts from model.ts's `defaultState` through data-set.ts: the copy's `importSet` answer).
fn extension_default() -> serde_json::Map<String, Value> {
    let path =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../tests/fixtures/extension-default-set.json");
    let v: Value = serde_json::from_str(&std::fs::read_to_string(path).expect("the fixture")).expect("JSON");
    v["values"].as_object().cloned().expect("its values")
}

#[test]
fn a_copys_set_imported_once_by_its_own_marker_the_first_imports_sets_counted_its_untouched_defaults_marked() {
    let dir = temp();
    let (lib, seen, _) = library(dir.path(), false);
    let set = |profile: &str, values: Value| ImportSet {
        browser: "edge".into(),
        profile: profile.into(),
        values: values.as_object().cloned().unwrap(),
    };
    let space = |name: &str| json!({ "name": name, "emoji": "", "color": "", "order": 0 });
    // The first import (an overlay-era set on disk): its sets are imported, by its own marker (`imports.done.sets`).
    lib.import_once(&[set("p-old", json!({ "spaces": { "w": space("Work") } }))], &[]).expect("runs");
    assert!(lib.set_imported("edge", "p-old") && !lib.set_imported("edge", "p-new"));
    assert_eq!(
        lib.import_set(&set("p-old", json!({ "spaces": { "x": space("X") } }))),
        None,
        "imported then: never again"
    );
    // A copy linked since: its set imported, its own marker; `imports.done` as it was.
    let done = lib.item("imports", "done");
    seen.take();
    let counts = lib.import_set(&set("p-new", json!({ "spaces": { "h": space("Home") }, "pins": {}, "folders": {} })));
    assert_eq!(counts, Some(Counts { spaces: 1, ..Counts::default() }));
    assert!(lib.set_imported("edge", "p-new"));
    assert_eq!(lib.item("imports", "done"), done, "the first import's marker untouched");
    assert!(lib.state().spaces.iter().any(|s| &*s.id == "edge:p-new:h"));
    assert_eq!(
        lib.take_log().last().map(|n| n.text.clone()).as_deref(),
        Some("library: imported edge:p-new: archive 0, folders 0, pins 0, spaces 1, tabs 0")
    );
    assert_eq!(lib.import_set(&set("p-new", json!({ "spaces": { "h": space("Home") } }))), None, "never twice");
    // The extension's untouched defaults (a fresh profile: its default space, nothing the person made; the tabs it
    // tracked of the person's own windows don't count): nothing imported, marked all the same.
    let spaces_before = lib.state().spaces.len();
    let mut fresh = extension_default();
    fresh.insert("tabs".into(), json!({ "t-1": { "url": "https://own.example/", "spaceId": "personal", "order": 0 } }));
    assert!(super::import::untouched(&fresh), "the extension's real default set");
    assert_eq!(
        lib.import_set(&ImportSet { browser: "chrome".into(), profile: "p-fresh".into(), values: fresh }),
        Some(Counts::default())
    );
    assert_eq!(lib.state().spaces.len(), spaces_before, "no empty default space added");
    assert!(lib.set_imported("chrome", "p-fresh"));
    assert_eq!(
        lib.take_log().last().map(|n| n.text.clone()).as_deref(),
        Some("library: chrome:p-fresh: nothing of the person's")
    );
    // Touched: its default space renamed, or a pin, or a folder, or another space: the person's.
    for (what, change) in [
        (
            "renamed",
            json!({ "spaces": { "personal": { "name": "Home", "emoji": "🏠", "color": "#6c5ce7", "order": 0 } } }),
        ),
        ("a pin", json!({ "pins": { "p1": { "spaceId": "personal", "url": "https://p.example/" } } })),
        ("a folder", json!({ "folders": { "f1": { "spaceId": "personal", "name": "F" } } })),
        (
            "another space",
            json!({ "spaces": { "personal": extension_default()["spaces"]["personal"].clone(), "w": space("W") } }),
        ),
    ] {
        let mut v = extension_default();
        for (k, x) in change.as_object().unwrap() {
            v.insert(k.clone(), x.clone());
        }
        assert!(!super::import::untouched(&v), "{what}");
    }
}

#[test]
fn a_copy_whose_browser_margin_knows_by_name_now_keeps_its_spaces_and_items_as_that_browsers() {
    // Brave's copies said `chrome` until Margin knew Brave: a set imported under that name, and what the person did since.
    let dir = temp();
    let (lib, _, _) = library(dir.path(), false);
    let set = |profile: &str, space: &str| ImportSet {
        browser: "chrome".into(),
        profile: profile.into(),
        values: json!({
            "spaces": { "w": { "name": space, "emoji": "", "color": "", "order": 0 } },
            "pins": { "p": { "spaceId": "w", "url": "https://pin.example/" } },
            "tabs": { "t-1": { "url": "https://tab.example/", "spaceId": "w", "order": 0 } }
        })
        .as_object()
        .cloned()
        .unwrap(),
    };
    lib.import_set(&set("p-brave", "Brave's")).expect("imported");
    lib.import_set(&set("p-chrome", "Chrome's")).expect("imported");
    let count = |browser: &str, profile: &str| {
        let text = Value::Object(lib.values()).to_string();
        text.matches(&format!("\"browser\":\"{browser}\",\"profile\":\"{profile}\"")).count()
    };
    let (spaces, items) = (lib.state().spaces.len(), lib.state().kept.len());
    let (of_brave, of_chrome) = (count("chrome", "p-brave"), count("chrome", "p-chrome"));
    assert!(of_brave >= 4, "its space, its pin's and tab's targets, its tab's import note: {of_brave}");

    // Its copy says `brave` now: everything of that profile is Brave's, Chrome's own left as it was.
    assert_eq!(lib.copy_browser("brave", "p-brave"), Some(3), "the space, the pin, the tab");
    assert_eq!((count("chrome", "p-brave"), count("brave", "p-brave")), (0, of_brave));
    assert_eq!((count("chrome", "p-chrome"), count("brave", "p-chrome")), (of_chrome, 0));
    assert_eq!((lib.state().spaces.len(), lib.state().kept.len()), (spaces, items), "nothing added, nothing gone");
    let space = lib.state().spaces.iter().find(|s| &*s.name == "Brave's").cloned().expect("its space");
    assert_eq!((&*space.browser, space.profile.as_deref()), ("brave", Some("p-brave")));
    // Imported under both names: this Margin never asks for the set again, nor would the last one.
    assert!(lib.set_imported("brave", "p-brave") && lib.set_imported("chrome", "p-brave"));
    assert_eq!(lib.copy_browser("brave", "p-brave"), None, "once");
    // Never for a copy never seen, a browser Margin doesn't know, or Safari (its profiles aren't the copy's own ids).
    for (browser, profile) in [("brave", "p-new"), ("vivaldi", "p-chrome"), ("safari", "p-chrome")] {
        assert_eq!(lib.copy_browser(browser, profile), None, "{browser} {profile}");
    }
}

// ---- cost -------------------------------------------------------------------------------------------------------------

fn median(runs: usize, mut f: impl FnMut(usize)) -> f64 {
    let mut times: Vec<f64> = (0..runs)
        .map(|k| {
            let t = Instant::now();
            f(k);
            t.elapsed().as_secs_f64() * 1000.0
        })
        .collect();
    times.sort_by(f64::total_cmp);
    times[times.len() / 2]
}

/// Commit 0's baseline library through the object: a click's perform (the state kept; the store's apply and the
/// observers in it) and a snapshot after an edit (the state read and the text made again), at 50, 500 and 2,000 items.
#[test]
#[ignore]
fn object_costs() {
    struct Quiet(Cell<u32>);
    impl LibraryHost for Quiet {
        fn env(&self) -> actions::Env {
            let n = self.0.get() + 1;
            self.0.set(n);
            actions::Env { now: 5000.0 + f64::from(n), ids: (0..4).map(|i| format!("base{n}x{i}")).collect() }
        }
        fn now(&self) -> f64 {
            6000.0
        }
        fn changed(&self, _: &BTreeSet<String>) {}
    }
    for n in [50, 500, 2000] {
        let dir = temp();
        let mut store = DataStore::new(dir.path()).flat();
        let set = vectors::baseline(n);
        store.save(&crate::data::library::key(), Stored::new(set, 0.0), None).expect("saved");
        // (Opened as the app opens it: written in the background.)
        let store = DataStore::background(dir.path(), || {}).flat();
        let lib =
            Library::new(LibraryStore::new(store), Box::new(Quiet(Cell::new(0))), Box::new(AsciiCollation::new()));
        let _ = lib.state();
        let perform = median(25, |k| {
            std::hint::black_box(
                lib.perform("activateTab", &json!({ "windowId": 1, "tabId": format!("t-i{}", k % n) })),
            );
        });
        let snapshot = median(25, |k| {
            lib.perform("renameTab", &json!({ "tabId": format!("t-i{}", k % n), "title": format!("R {k}") }));
            std::hint::black_box(lib.snapshot());
        });
        let kept = median(25, |_| {
            std::hint::black_box(lib.snapshot());
        });
        eprintln!(
            "{n} items: a perform through the object {perform:.3} ms; an edit and the snapshot made again {snapshot:.3} ms; the kept snapshot {kept:.4} ms"
        );
    }
}

// ---- the cleanup of spaces' pictures at launch (M2.9 step 7) -----------------------------------------------------

/// Two picture files beside a library (`pictures/`): `a` named by a space, `b` by none.
fn with_pictures(root: &std::path::Path) -> (crate::data::backgrounds::BackgroundStore, String, String) {
    let pictures = crate::data::backgrounds::BackgroundStore::new(root.join("pictures"));
    let (a, b) = ("a".repeat(64), "b".repeat(64));
    std::fs::create_dir_all(pictures.root()).unwrap();
    for id in [&a, &b] {
        std::fs::write(pictures.root().join(format!("{id}.png")), b"a picture's bytes").unwrap();
    }
    (pictures, a, b)
}

#[test]
fn the_pictures_no_space_names_are_removed_by_the_cores_reading() {
    let dir = temp();
    let (lib, _, _) = library(&dir.path().join("library"), false);
    let made = lib.perform("createSpace", &json!({ "name": "A" }));
    let id = made.outcome.result["spaceId"].as_str().unwrap().to_string();
    let (pictures, a, b) = with_pictures(dir.path());
    let background = json!({ "colors": [], "image": { "id": a, "fit": "cover", "focus": [0.5, 0.5] } });
    assert!(lib.perform("renameSpace", &json!({ "spaceId": id, "background": background })).outcome.ok);
    // (A second space whose stored picture id isn't one: the core's reading drops it, so it names nothing.)
    lib.perform("createSpace", &json!({ "name": "B" }));
    assert_eq!(lib.prune_pictures(&pictures).unwrap(), PicturesPruned::Removed(1));
    assert_eq!(pictures.ids(), vec![a.clone()], "the one a space names kept, the other gone");
    assert!(pictures.path(&b).is_none());
}

#[test]
fn a_picture_of_a_theme_the_space_has_left_is_kept_and_back_with_it_after_a_restart() {
    let dir = temp();
    let root = dir.path().join("library");
    let (lib, _, _) = library(&root, false);
    let made = lib.perform("createSpace", &json!({ "name": "A", "color": "#ff8800", "theme": "luna" }));
    let id = made.outcome.result["spaceId"].as_str().unwrap().to_string();
    let (pictures, a, b) = with_pictures(dir.path());
    let background = json!({ "colors": ["#ff8800", "#0044ff"], "wheel": "complementary", "intensity": 0.7, "texture": "denim",
        "amount": 0.35, "appearance": "dark", "image": { "id": a, "fit": "tile", "focus": [0.25, 0.75] } });
    let ask = |lib: &Library, action: &str, payload: Value| assert!(lib.perform(action, &payload).outcome.ok);
    ask(&lib, "renameSpace", json!({ "spaceId": id, "background": background }));
    ask(&lib, "setSpaceTheme", json!({ "spaceId": id, "theme": "dots" }));
    assert_eq!(lib.state().spaces[0].background, None, "a theme it never had: the theme's own ground");
    assert_eq!(&*lib.state().spaces[0].color, "#ff8800", "its color stays");
    assert_eq!(lib.prune_pictures(&pictures).unwrap(), PicturesPruned::Removed(1));
    assert_eq!(pictures.ids(), vec![a.clone()], "the picture of the theme it left kept, one nothing names gone");
    assert!(pictures.path(&b).is_none());
    lib.flush();
    drop(lib);
    // An older app opens the library. It only counts the current background at cleanup.
    std::fs::remove_file(pictures.path(&a).unwrap().0).unwrap();
    let (lib, _, _) = library(&root, false);
    assert_eq!(lib.prune_pictures(&pictures).unwrap(), PicturesPruned::Removed(0));
    assert!(pictures.path(&a).is_some(), "a remembered picture must survive the old cleanup");
    ask(&lib, "setSpaceTheme", json!({ "spaceId": id, "theme": "luna" }));
    let its = lib.state().spaces[0].background.as_ref().map(|b| b.value());
    assert_eq!(its, Some(background), "colors, wheel, intensity, texture, light or dark, picture: as it was");
    // (The window's own light or dark is that background's again.)
    assert_eq!(lib.space_appearance(1), Some("dark"));
    // The page isn't sent what's remembered: nothing draws it.
    assert!(!lib.snapshot().text.contains("backgrounds"));
}

#[test]
fn a_theme_made_here_and_what_it_was_made_of_keep_their_own_backgrounds() {
    let dir = temp();
    let (lib, _, _) = library(dir.path(), false);
    lib.set_themes([]);
    let rain = "made-rain";
    lib.apply(&[json!({ "collection": "madeThemes", "id": rain, "value": { "name": "Rain", "base": "luna" } })], 1.0);
    let made = lib.perform("createSpace", &json!({ "name": "A", "theme": rain }));
    let id = &made.outcome.result["spaceId"];
    let wear = |theme: &str| lib.perform("setSpaceTheme", &json!({ "spaceId": id, "theme": theme }));
    let paint =
        |color: &str| lib.perform("renameSpace", &json!({ "spaceId": id, "background": { "colors": [color] } }));
    let first = || lib.state().spaces[0].background.as_ref().map(|b| b.colors[0].to_string());
    paint("#1188cc");
    wear("luna");
    assert_eq!(first(), None);
    paint("#ff8800");
    wear("arcadia");
    assert_eq!(first(), None);
    wear(rain);
    assert_eq!(first().as_deref(), Some("#1188cc"));
    lib.set_themes(["another"]);
    assert_eq!(first().as_deref(), Some("#1188cc"), "still worn when an imported theme comes in");
    wear("luna");
    assert_eq!(first().as_deref(), Some("#ff8800"));
}

#[test]
fn the_themes_people_added_are_told_and_a_space_naming_one_that_isn_t_there_keeps_its_background() {
    let dir = temp();
    let (lib, seen, _) = library(dir.path(), false);
    let made = lib.perform("createSpace", &json!({ "name": "A", "color": "#ff8800", "theme": "mine" }));
    let id = made.outcome.result["spaceId"].as_str().unwrap().to_string();
    let orange = json!({ "colors": ["#ff8800"] });
    lib.perform("renameSpace", &json!({ "spaceId": id, "background": orange }));
    let theme = || lib.state().theme_of(&lib.state().spaces[0]).to_string();
    let has = || lib.state().spaces[0].background.is_some();
    assert_eq!(theme(), "mine", "not said yet: each one named is taken to be there");
    let rev = lib.stored_rev();
    lib.set_themes(["other"]);
    assert_eq!(
        (theme().as_str(), has(), lib.stored_rev()),
        ("arcadia", true, rev),
        "as it starts: read anew, nothing written"
    );
    lib.perform("renameSpace", &json!({ "spaceId": id, "name": "B", "color": "#ff8800", "theme": null }));
    assert!(has(), "renamed: its background stays");
    lib.perform("setSpaceTheme", &json!({ "spaceId": id, "theme": "other" }));
    assert!(!has());
    // Removed: the space has what it had in the one it goes back to.
    seen.take();
    lib.set_themes([]);
    assert_eq!(seen.take(), ["now", "changed spaces"], "the other windows are told too");
    assert_eq!((theme().as_str(), has()), ("arcadia", true));
    lib.set_themes(["other"]);
    assert_eq!((theme().as_str(), has()), ("other", false), "there again: as any other theme it's given");
}

#[test]
fn a_library_that_didnt_load_removes_no_picture() {
    // A later format's set (a newer Margin's): the store leaves it alone, so the library shows no spaces of it.
    let dir = temp();
    let root = dir.path().join("library");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("set.json"), r#"{"format": 999, "rev": "r1"}"#).unwrap();
    let (lib, _, _) = library(&root, false);
    let (pictures, a, b) = with_pictures(dir.path());
    assert!(matches!(lib.prune_pictures(&pictures).unwrap(), PicturesPruned::LeftAlone(_)));
    assert_eq!(pictures.ids(), vec![a, b], "every picture kept");

    // No set at all yet: nothing to say which pictures are named, so none removed.
    let dir = temp();
    let (lib, _, _) = library(&dir.path().join("library"), false);
    let (pictures, a, b) = with_pictures(dir.path());
    assert!(matches!(lib.prune_pictures(&pictures).unwrap(), PicturesPruned::LeftAlone(_)));
    assert_eq!(pictures.ids(), vec![a, b]);
}

#[test]
fn a_library_whose_spaces_couldnt_be_read_removes_no_picture() {
    let dir = temp();
    let root = dir.path().join("library");
    {
        let (lib, _, _) = library(&root, false);
        lib.perform("createSpace", &json!({ "name": "A" }));
    }
    // The spaces' file and its backup both unreadable: the store skips them, the set has no spaces.
    let items = root.join("items");
    let spaces = std::fs::read_dir(&items)
        .unwrap()
        .flatten()
        .map(|e| e.path())
        .find(|p| std::fs::read_to_string(p).is_ok_and(|t| t.contains("\"spaces\"")))
        .expect("the spaces' file");
    std::fs::write(&spaces, "not JSON").unwrap();
    let _ = std::fs::remove_file(spaces.with_extension("json.bak"));
    let (lib, _, _) = library(&root, false);
    assert!(lib.state().spaces.is_empty(), "the spaces aren't read");
    let (pictures, a, b) = with_pictures(dir.path());
    assert!(matches!(lib.prune_pictures(&pictures).unwrap(), PicturesPruned::LeftAlone(_)));
    assert_eq!(pictures.ids(), vec![a, b], "every picture kept");
}

#[test]
fn easels_are_local_revision_checked_and_survive_a_restart() {
    let dir = temp();
    let (lib, _, _) = library(dir.path(), false);
    let board = json!({"id":"board-01", "revision":0, "title":"Ideas", "cards":[
        {"kind":"ink","x":1,"y":5,"color":2,"points":[0,0,10,12]},
        {"kind":"note","x":32,"y":8,"color":0,"text":"hello"}]});
    let mut broken = board.clone();
    broken["cards"][0]["points"] = json!([0, 1, 2]);
    assert_eq!(lib.perform("easel.save", &broken).outcome.result["error"], "invalid");
    broken["cards"][0] = json!({"kind":"image","x":1,"y":0,"color":0,"src":"https://example.org/x","w":48,"h":72});
    assert_eq!(lib.perform("easel.save", &broken).outcome.result["error"], "invalid");
    assert_eq!(lib.perform("easel.save", &board).outcome.result["revision"], 1);
    drop(lib);
    let (lib, _, _) = library(dir.path(), false);
    let list = lib.perform("easel.list", &json!({})).outcome.result;
    assert_eq!(list[0]["count"], 2);
    assert!(list[0].get("cards").is_none());
    assert_eq!(lib.perform("easel.read", &board).outcome.result["cards"], board["cards"]);
    assert_eq!(lib.perform("easel.save", &board).outcome.result["error"], "conflict");
    assert_eq!(lib.perform("easel.delete", &board).outcome.result["error"], "conflict");
    assert_eq!(lib.perform("easel.delete", &list[0]).outcome.result["revision"], 2);
    assert_eq!(lib.perform("easel.list", &json!({})).outcome.result, json!([]));
    assert_eq!(lib.perform("easel.save", &board).outcome.result["error"], "conflict");
}

// ---- undo (actions/undo.rs) ---------------------------------------------------------------------------------------

/// A space `a` (window 1 shows it) with an open pin, a pin that isn't open in a folder, a favorite that isn't open, a
/// split of two, a tab and an app; a space `b`.
fn full() -> (tempfile::TempDir, Rc<Library>) {
    let dir = temp();
    let (lib, _, _) = library(dir.path(), false);
    let web = json!({ "kind": "web", "browser": "safari", "profile": null });
    let tab = |url: &str, order: u32, used: u32| json!({ "url": url, "title": url, "icon": "", "spaceId": "a", "order": order, "lastUsed": used, "selected": used == 9, "target": web });
    let mut mail = tab("https://mail.example/inbox/5", 1, 5);
    mail["pinnedBy"] = json!("p-mail");
    let put = |c: &str, id: &str, value: Value| json!({ "collection": c, "id": id, "value": value });
    lib.apply(
        &[
            put("spaces", "a", json!({ "name": "Home", "order": 0 })),
            put("spaces", "b", json!({ "name": "Work", "order": 1 })),
            put("windows", "1", json!({ "spaceId": "a" })),
            put("folders", "f-read", json!({ "spaceId": "a", "name": "Read", "open": true, "pos": 1 })),
            put("pins", "p-mail", json!({ "spaceId": "a", "url": "https://mail.example/", "title": "Mail", "folderId": null, "pos": 0, "target": web })),
            put("pins", "p-book", json!({ "spaceId": "a", "url": "https://book.example/", "title": "Book", "customTitle": "My book", "folderId": "f-read", "pos": 0, "target": web })),
            put("favorites", "fav-cal", json!({ "scope": "global", "url": "https://cal.example/", "title": "Calendar", "customTitle": "Days", "pos": 0, "target": web })),
            put("tabs", "t-mail", mail),
            put("tabs", "t-one", tab("https://one.example/", 2, 9)),
            put("tabs", "t-two", tab("https://two.example/", 3, 7)),
            put("tabs", "t-three", tab("https://three.example/", 4, 6)),
            put("tabs", "t-app", json!({ "url": "app://com.example.notes", "title": "Notes", "icon": "", "spaceId": "a", "order": 5, "lastUsed": 1, "selected": false, "target": { "kind": "app", "bundleId": "com.example.notes", "name": "Notes" } })),
            put("splits", "spv-1", json!({ "spaceId": "a", "axis": "horizontal", "panes": ["t-one", "t-two"], "ratios": [0.7, 0.3] })),
        ],
        1.0,
    );
    (dir, lib)
}

fn by_person(lib: &Library, action: &str, mut payload: Value) -> Performed {
    payload["undo"] = json!({ "window": 1 });
    let out = lib.perform(action, &payload);
    assert!(out.outcome.ok, "{action}: {out:?}");
    out
}

fn offered(lib: &Library) -> Option<Value> {
    let state: Value = serde_json::from_str(&lib.state_text(None, "")).unwrap();
    state.get("undo").cloned()
}

fn undo(lib: &Library) -> Performed {
    let out = lib.perform("undo", &json!({ "windowId": 1 }));
    assert!(out.outcome.ok, "{out:?}");
    out
}

fn kinds(out: &Performed) -> Vec<(String, Value, Value)> {
    let of = |r: &Request| {
        (r["type"].as_str().unwrap().to_owned(), r["item"].clone(), r.get("next").cloned().unwrap_or(Value::Null))
    };
    out.outcome.requests.iter().map(of).collect()
}

#[test]
fn a_clear_undone_as_one_with_its_split_its_app_and_its_order() {
    let (_dir, lib) = full();
    let was = lib.values();
    let cleared = by_person(&lib, "clearToday", json!({ "windowId": 1 }));
    assert_eq!(lib.live("tabs").keys().collect::<Vec<_>>(), ["t-mail"], "the pin's page stays, open as it was");
    assert_eq!(lib.live("archive").len(), 3, "the pages are in the archive, the app isn't");
    // The one in front first, its split whole, and the pin's page shown after them.
    assert_eq!(
        kinds(&cleared),
        [
            ("closeTab".into(), json!("t-one"), json!("t-mail")),
            ("closeTab".into(), json!("t-app"), json!("t-mail")),
            ("closeTab".into(), json!("t-three"), json!("t-mail")),
            ("closeTab".into(), json!("t-two"), Value::Null),
        ]
    );
    assert_eq!(cleared.outcome.requests[0]["whole"], json!(true));
    assert_eq!(cleared.outcome.requests[3]["along"], json!("t-one"));
    assert_eq!(cleared.outcome.requests[1]["target"]["bundleId"], json!("com.example.notes"), "each says what it is");
    let said = offered(&lib).unwrap();
    assert_eq!((&said["words"], &said["window"], &said["id"]), (&json!("Closed 4 Tabs"), &json!(1), &json!(1)));

    // A title that came in since stays; everything else is as it was, and the page that was in front is shown.
    lib.perform("updateItem", &json!({ "tabId": "t-mail", "title": "Inbox (3)" }));
    let back = undo(&lib);
    assert_eq!(kinds(&back), [("activateTab".into(), json!("t-one"), Value::Null)]);
    let now = lib.values();
    for c in ["pins", "folders", "favorites", "splits", "archive", "windows"] {
        assert_eq!(vectors::differ(&now[c], was.get(c).unwrap_or(&json!({}))), None, "{c}");
    }
    assert_eq!(now["tabs"]["t-mail"]["title"], json!("Inbox (3)"));
    for id in ["t-one", "t-two", "t-three", "t-app"] {
        assert_eq!(now["tabs"][id]["order"].as_f64(), was["tabs"][id]["order"].as_f64(), "{id}");
    }
    assert_eq!(offered(&lib), None, "nothing more to undo");
    assert_eq!(undo(&lib).outcome.result, Value::Null);
}

#[test]
fn a_page_opened_again_since_isnt_brought_back_twice() {
    let (_dir, lib) = full();
    by_person(&lib, "clearToday", json!({ "windowId": 1 }));
    let again = lib.perform("restoreLastArchive", &json!({ "windowId": 1 }));
    let url = lib.item("tabs", again.outcome.result["tabId"].as_str().unwrap()).unwrap()["url"].clone();
    undo(&lib);
    let same = lib.live("tabs").values().filter(|t| t["url"] == url).count();
    assert_eq!((same, lib.live("tabs").len()), (1, 5));
}

#[test]
fn what_isnt_open_comes_back_with_its_name_and_its_place() {
    let (_dir, lib) = full();
    let mut was = lib.values();
    for (action, payload, words) in [
        ("unpin", json!({ "pinId": "p-book" }), "Unpinned Tab"),
        ("unpin", json!({ "pinId": "p-mail" }), "Unpinned Tab"),
        ("removeFavorite", json!({ "favoriteId": "fav-cal" }), "Removed Favorite"),
        ("deleteFolder", json!({ "folderId": "f-read" }), "Deleted Folder"),
        ("deleteSpace", json!({ "spaceId": "a" }), "Deleted “Home”"),
        ("moveTabToSpace", json!({ "tabId": "t-three", "spaceId": "b" }), "Moved to Work"),
        ("moveToSpace", json!({ "folderId": "f-read", "spaceId": "b" }), "Moved to Work"),
        ("closeTab", json!({ "tabId": "t-app" }), "Closed Notes"),
        ("closeTab", json!({ "tabId": "t-three" }), ""),
        ("moveTab", json!({ "tabId": "t-three", "nextTo": "t-app", "side": "before" }), ""),
    ] {
        by_person(&lib, action, payload.clone());
        assert_eq!(offered(&lib).unwrap()["words"], json!(words), "{action} {payload}");
        assert!(vectors::differ(&Value::Object(lib.values()), &Value::Object(was.clone())).is_some());
        let back = undo(&lib);
        let mut now = lib.values();
        // (The space deleted was the one shown: its tab in front is shown again, so it counts as used now, and from here on.)
        if action == "deleteSpace" {
            assert_eq!(kinds(&back), [("activateTab".into(), json!("t-one"), Value::Null)]);
            was["tabs"]["t-one"]["lastUsed"] = json!(2000);
        }
        let kept = |v: &mut Map<String, Value>| v.retain(|_, c| c.as_object().is_some_and(|c| !c.is_empty()));
        kept(&mut now);
        // (Each written once by the rules has every key: the ones the test left out are read as their defaults.)
        let read = |v: &Map<String, Value>| {
            let s = state::state_of(v, &AsciiCollation::new());
            Value::Object(crate::library::values::values_of(&s, &Map::new()))
        };
        assert_eq!(vectors::differ(&read(&now), &read(&was)), None, "{action} {payload}");
    }
}

#[test]
fn a_split_taken_apart_or_arranged_is_as_it_was_again_and_shown() {
    let (_dir, lib) = full();
    let was = lib.item("splits", "spv-1").unwrap();
    for (action, payload) in [
        ("breakOutSplit", json!({ "windowId": 1, "tabId": "t-one" })),
        ("breakOutSplit", json!({ "windowId": 1, "tabId": "t-two", "all": true })),
        ("removeFromSplit", json!({ "windowId": 1, "tabId": "t-two" })),
        ("swapSplit", json!({ "windowId": 1, "splitId": "spv-1" })),
        ("toggleSplitAxis", json!({ "windowId": 1, "splitId": "spv-1" })),
        ("arrangeSplit", json!({ "windowId": 1, "splitId": "spv-1", "preset": "rows" })),
    ] {
        by_person(&lib, action, payload.clone());
        assert_eq!(offered(&lib).unwrap()["words"], json!(""), "{action}: in sight, no toast");
        assert_ne!(lib.item("splits", "spv-1"), Some(was.clone()), "{action} {payload}");
        // (Shown again too: the page lays its panes out only then.)
        assert_eq!(kinds(&undo(&lib)), [("activateTab".into(), json!("t-one"), Value::Null)], "{action} {payload}");
        let now = lib.item("splits", "spv-1").unwrap();
        for key in ["panes", "axis", "ratios", "spaceId"] {
            assert_eq!(now[key], was[key], "{action} {payload}: {key}");
        }
    }
}

#[test]
fn an_arrangement_whose_divider_was_moved_since_is_taken_back_whole() {
    let (_dir, lib) = full();
    by_person(&lib, "addToSplit", json!({ "windowId": 1, "splitId": "spv-1", "tabId": "t-three" }));
    lib.perform("resizeSplit", &json!({ "windowId": 1, "splitId": "spv-1", "ratios": [0.5, 0.3, 0.2] }));
    let split = || lib.item("splits", "spv-1").unwrap();
    let was = split();
    let laid = |s: &Value| ["panes", "axis", "tree", "ratios"].map(|k| s.get(k).cloned());
    for (action, payload) in [
        ("arrangeSplit", json!({ "preset": "grid" })),
        ("arrangeSplit", json!({ "preset": "main", "main": "t-one" })),
        ("arrangeSplit", json!({ "preset": "rows" })),
        ("arrangeSplit", json!({ "preset": "columns" })),
        ("toggleSplitAxis", json!({})),
        ("swapSplit", json!({ "a": 0, "b": 2 })),
        ("removeFromSplit", json!({ "tabId": "t-three" })),
    ] {
        by_person(&lib, "renameTab", json!({ "tabId": "t-app", "title": action }));
        let mut p = payload.clone();
        (p["windowId"], p["splitId"]) = (json!(1), json!("spv-1"));
        by_person(&lib, action, p);
        let arranged = split();
        let kids = arranged.get("tree").map_or(arranged["panes"].clone(), |t| t["kids"].clone());
        let moved: Vec<f64> = (0..kids.as_array().unwrap().len()).map(|i| if i == 0 { 0.8 } else { 0.2 }).collect();
        lib.perform("resizeSplit", &json!({ "windowId": 1, "splitId": "spv-1", "ratios": moved }));
        assert_ne!(split()["ratios"], arranged["ratios"], "{action} {payload}: a divider moved");
        let out = undo(&lib);
        assert_eq!(laid(&split()), laid(&was), "{action} {payload}");
        assert_eq!(out.outcome.requests.len(), 1, "{action} {payload}: shown again");
        assert_eq!(offered(&lib).unwrap()["words"], json!(""));
        assert_eq!(lib.item("tabs", "t-app").unwrap()["customTitle"], json!(action), "the change before it stays");
    }
    // A change that isn't of its arrangement leaves a divider moved since where it is.
    by_person(&lib, "moveTabToSpace", json!({ "tabId": "t-one", "spaceId": "b" }));
    lib.perform("resizeSplit", &json!({ "windowId": 1, "splitId": "spv-1", "ratios": [0.2, 0.2, 0.6] }));
    let moved = split()["ratios"].clone();
    assert_eq!((split()["spaceId"].clone(), moved != was["ratios"]), (json!("b"), true));
    undo(&lib);
    assert_eq!((split()["spaceId"].clone(), split()["ratios"].clone()), (json!("a"), moved));
}

#[test]
fn archived_tabs_deleted_come_back_in_their_places() {
    let (_dir, lib) = full();
    lib.perform("clearToday", &json!({ "windowId": 1 }));
    let was = lib.live("archive");
    let one = was.keys().next().unwrap().clone();
    by_person(&lib, "removeArchive", json!({ "archiveId": one }));
    assert_eq!((lib.live("archive").len(), &offered(&lib).unwrap()["words"]), (2, &json!("Deleted Archived Tab")));
    undo(&lib);
    assert_eq!(vectors::differ(&Value::Object(lib.live("archive")), &Value::Object(was.clone())), None);
    by_person(&lib, "removeArchive", json!({ "all": true }));
    assert_eq!((lib.live("archive").len(), &offered(&lib).unwrap()["words"]), (0, &json!("Deleted 3 Archived Tabs")));
    undo(&lib);
    assert_eq!(vectors::differ(&Value::Object(lib.live("archive")), &Value::Object(was)), None);
}

#[test]
fn a_drop_on_the_tabs_undone_after_the_tab_was_opened_keeps_it_as_the_pins_open_page() {
    for (action, dropped, bound) in [
        ("unpin", json!({ "windowId": 1, "pinId": "p-book", "keep": true }), ("pins", "p-book", "pinnedBy")),
        (
            "removeFavorite",
            json!({ "windowId": 1, "favoriteId": "fav-cal", "keep": true }),
            ("favorites", "fav-cal", "favoriteId"),
        ),
    ] {
        let (_dir, lib) = full();
        let was: Vec<String> = lib.live("tabs").keys().cloned().collect();
        let new = |lib: &Library| lib.live("tabs").keys().find(|k| !was.contains(k)).cloned();
        by_person(&lib, action, dropped.clone());
        let tab = new(&lib).expect("a tab that isn't open");
        assert!(!lib.live(bound.0).contains_key(bound.1));
        // Opened, and its page went on: undone, the row it came from is back, and that page is its.
        assert!(lib.perform("activateTab", &json!({ "windowId": 1, "tabId": tab })).outcome.ok);
        assert!(lib.perform("updateItem", &json!({ "tabId": tab, "url": "https://elsewhere.example/" })).outcome.ok);
        undo(&lib);
        assert!(lib.live(bound.0).contains_key(bound.1), "{action}");
        assert_eq!(lib.item("tabs", &tab).unwrap()[bound.2], json!(bound.1), "{action}");
        // Never opened: gone with the drop.
        let (_dir, lib) = full();
        by_person(&lib, action, dropped);
        undo(&lib);
        assert!(lib.live(bound.0).contains_key(bound.1) && new(&lib).is_none(), "{action}");
    }
}

#[test]
fn several_pins_dropped_on_the_tabs_stay_as_tabs_in_their_order() {
    let (_dir, lib) = full();
    lib.perform("closeTab", &json!({ "tabId": "t-mail" }));
    let both = json!([{ "pinId": "p-mail" }, { "pinId": "p-book" }]);
    by_person(&lib, "unpin", json!({ "windowId": 1, "sourceSpace": "a", "selection": both, "keep": true }));
    assert!(lib.live("pins").is_empty());
    let tabs = lib.live("tabs");
    let mut of: Vec<_> = tabs.values().filter(|t| t["lastUsed"] == json!(0)).collect();
    of.sort_by(|a, b| b["order"].as_f64().unwrap().total_cmp(&a["order"].as_f64().unwrap()));
    let said: Vec<_> = of.iter().map(|t| (t["url"].as_str().unwrap(), t.get("customTitle").cloned())).collect();
    assert_eq!(said, [("https://mail.example/", None), ("https://book.example/", Some(json!("My book")))]);
    undo(&lib);
    assert_eq!(lib.live("pins").len(), 2);
}

#[test]
fn a_pin_made_again_since_stays_the_only_one_at_its_address() {
    let (_dir, lib) = full();
    by_person(&lib, "unpin", json!({ "pinId": "p-mail" }));
    lib.perform("pinTab", &json!({ "tabId": "t-one" }));
    lib.perform("updateItem", &json!({ "tabId": "t-three", "url": "https://mail.example/" }));
    let made = lib.perform("pinTab", &json!({ "tabId": "t-three" }));
    assert!(made.outcome.result.is_string());
    undo(&lib);
    let at = lib.live("pins").values().filter(|p| p["url"] == "https://mail.example/").count();
    assert_eq!(at, 1);
}

#[test]
fn only_what_the_person_asked_for_is_offered_and_a_group_is_one_change() {
    let (_dir, lib) = full();
    assert!(lib.perform("closeTab", &json!({ "tabId": "t-three" })).outcome.ok);
    assert_eq!(offered(&lib), None, "Margin's own close (the auto-archive's): never offered");
    let was = lib.live("spaces");
    for id in ["a", "b"] {
        let mark = json!({ "window": 1, "words": "Colors used in every space", "group": "g" });
        assert!(lib.perform("renameSpace", &json!({ "spaceId": id, "color": "#123456", "undo": mark })).outcome.ok);
    }
    assert_eq!(offered(&lib).unwrap()["words"], json!("Colors used in every space"));
    undo(&lib);
    assert_eq!(offered(&lib), None, "both at once");
    for id in ["a", "b"] {
        assert_eq!(lib.live("spaces")[id]["color"].as_str().unwrap_or(""), was[id]["color"].as_str().unwrap_or(""));
    }
    // By its id, a newer change left alone; one that's gone: nothing.
    by_person(&lib, "unpin", json!({ "pinId": "p-book" }));
    let id = offered(&lib).unwrap()["id"].clone();
    by_person(&lib, "moveTab", json!({ "tabId": "t-app", "nextTo": "t-one", "side": "after" }));
    assert_eq!(lib.perform("undo", &json!({ "windowId": 1, "id": id })).outcome.result, json!({ "id": id }));
    assert!(lib.live("pins").contains_key("p-book"));
    assert_eq!(lib.perform("undo", &json!({ "windowId": 1, "id": id })).outcome.result, Value::Null);
    assert_eq!(offered(&lib).unwrap()["words"], json!(""), "the newer one still there");
}

#[test]
fn a_space_goes_back_to_the_name_icon_colors_theme_and_profile_it_had() {
    let (_dir, lib) = full();
    // Start with a saved icon so removing it really changes the space.
    assert!(lib.perform("renameSpace", &json!({ "spaceId": "a", "emoji": "🏠", "color": "#789abc" })).outcome.ok);
    let was = lib.live("spaces");
    let background = json!({ "colors": ["#112233"], "wheel": "analogous", "intensity": 0.5, "texture": "none", "amount": 0.5, "appearance": "auto" });
    for (action, change) in [
        ("renameSpace", json!({ "name": "Renamed" })),
        ("renameSpace", json!({ "name": "Renamed", "emoji": "🌴", "color": "#123456", "theme": "metro" })),
        ("renameSpace", json!({ "emoji": null })),
        ("renameSpace", json!({ "background": background, "color": "#112233" })),
        ("setSpaceTheme", json!({ "theme": "dos" })),
        ("setSpaceProfile", json!({ "profile": "work", "browser": "safari" })),
    ] {
        let mut p = change.clone();
        p["windowId"] = json!(1);
        p["spaceId"] = json!("a");
        by_person(&lib, action, p);
        assert_ne!(lib.live("spaces"), was, "{action} {change}");
        assert_eq!(offered(&lib).unwrap()["words"], json!(""), "in sight: no toast");
        undo(&lib);
        assert_eq!(lib.live("spaces"), was, "{action} {change}");
        assert_eq!(offered(&lib), None);
    }
}

#[test]
fn a_theme_tried_then_put_back_leaves_no_undo_for_the_remembered_look() {
    let (_dir, lib) = full();
    let paint =
        json!({ "spaceId": "a", "color": "#ddee11", "background": { "colors": ["#ddee11"] }, "undo": { "window": 1 } });
    assert!(lib.perform("renameSpace", &paint).outcome.ok);
    let prior = offered(&lib).unwrap();
    for theme in [json!("luna"), Value::Null] {
        let p = json!({ "spaceId": "a", "theme": theme, "undo": { "window": 1, "group": "try" } });
        assert!(lib.perform("setSpaceTheme", &p).outcome.ok);
    }
    assert_eq!(offered(&lib).unwrap(), prior);
    assert_eq!(lib.live("spaces")["a"]["backgrounds"][0]["theme"], "luna");
    undo(&lib);
    assert!(lib.live("spaces")["a"].get("background").is_none());
}

#[test]
fn a_group_the_page_took_back_itself_leaves_nothing_to_undo() {
    let (_dir, lib) = full();
    let color = |color: Value, background: Value, group: &str| {
        let p = json!({ "spaceId": "a", "color": color, "background": background, "undo": { "window": 1, "group": group } });
        assert!(lib.perform("renameSpace", &p).outcome.ok);
    };
    let bg = |c: &str| json!({ "colors": [c], "wheel": "analogous", "intensity": 0.5, "texture": "none", "amount": 0.5, "appearance": "auto" });
    color(json!("#111111"), bg("#111111"), "one");
    let first = offered(&lib).unwrap()["id"].clone();
    let one = lib.live("spaces");
    color(json!("#222222"), bg("#222222"), "two");
    color(json!("#111111"), bg("#111111"), "two");
    assert_eq!(offered(&lib).unwrap()["id"], first, "the second is gone, the first is the last one again");
    color(json!("#333333"), bg("#333333"), "one");
    assert_eq!(offered(&lib).unwrap()["id"], first, "and goes on");
    assert_ne!(lib.live("spaces"), one);
    undo(&lib);
    assert_eq!(offered(&lib), None);
    assert!(lib.live("spaces")["a"].get("background").is_none());
}

#[test]
fn a_rule_for_links_taken_out_comes_back_where_it_was() {
    let (_dir, lib) = full();
    for pattern in ["one.example", "two.example", "three.example"] {
        let rule = json!({ "pattern": pattern, "spaceId": "b", "at": 1 });
        assert!(lib.perform("addAirTrafficRule", &rule).outcome.ok);
    }
    let was = lib.live("airTraffic");
    let id = was.iter().find(|(_, r)| r["pattern"] == "two.example").unwrap().0.clone();
    let mark = json!({ "window": 1, "words": "Removed Rule for two.example" });
    assert!(lib.perform("removeAirTrafficRule", &json!({ "ruleId": id, "undo": mark })).outcome.ok);
    assert_eq!((lib.live("airTraffic").len(), &offered(&lib).unwrap()["words"]), (was.len() - 1, &mark["words"]));
    undo(&lib);
    assert_eq!(lib.live("airTraffic"), was, "the rule and its place among the others");
}

#[test]
fn a_group_is_undone_by_its_name_and_what_came_between_stays() {
    let (_dir, lib) = full();
    let color = |id: &str, to: &str, group: &str| {
        let mark = json!({ "window": 1, "words": "Done in the chat", "group": group });
        assert!(lib.perform("renameSpace", &json!({ "spaceId": id, "color": to, "undo": mark })).outcome.ok);
    };
    color("a", "#111111", "c-abcd-2");
    by_person(&lib, "closeTab", json!({ "windowId": 1, "tabId": "t-three" }));
    color("b", "#222222", "c-abcd-2");
    color("a", "#333333", "c-abcd-2");
    color("b", "#444444", "c-abcd-4");
    let group = |g: &str| lib.perform("undo", &json!({ "windowId": 1, "group": g })).outcome.result;
    assert_ne!(group("c-abcd-2"), Value::Null);
    let now = lib.live("spaces");
    assert_eq!(now["a"]["color"], json!(""), "none, as before the first of them");
    assert_eq!(now["b"]["color"], json!("#444444"), "changed again since: the newer one stays");
    assert!(!lib.live("tabs").contains_key("t-three"), "the person's own close isn't part of it");
    assert_eq!(group("c-abcd-2"), Value::Null, "once");
    assert_eq!(group("c-none-1"), Value::Null);
    undo(&lib);
    undo(&lib);
    assert!(lib.live("tabs").contains_key("t-three"));
}

#[test]
fn a_split_undone_shows_what_was_in_front_before_it() {
    let (_dir, lib) = full();
    by_person(&lib, "activateTab", json!({ "windowId": 1, "tabId": "t-three" }));
    by_person(&lib, "addToSplit", json!({ "windowId": 1, "tabId": "t-mail" }));
    assert_eq!(offered(&lib).unwrap()["words"], json!("Moved out of Pinned"));
    let back = undo(&lib);
    assert_eq!(kinds(&back), [("activateTab".into(), json!("t-three"), Value::Null)]);
    assert!(lib.live("pins").contains_key("p-mail"));
    assert_eq!(lib.item("tabs", "t-mail").unwrap()["pinnedBy"], json!("p-mail"));
    assert_eq!(lib.live("splits").len(), 1, "the split there was before");
}

#[test]
fn a_pin_that_was_not_open_put_in_a_split_comes_back_with_its_page() {
    let (_dir, lib) = full();
    by_person(&lib, "activateTab", json!({ "windowId": 1, "tabId": "t-three" }));
    let out = by_person(&lib, "newTab", json!({ "windowId": 1, "split": true, "pinId": "p-book" }));
    let tab = out.outcome.result["tabId"].as_str().unwrap().to_owned();
    assert!(!lib.live("pins").contains_key("p-book"));
    assert_eq!(offered(&lib).unwrap()["words"], json!("Moved out of Pinned"));
    let back = undo(&lib);
    assert_eq!(kinds(&back), [("activateTab".into(), json!("t-three"), Value::Null)]);
    assert!(lib.live("pins").contains_key("p-book"));
    assert_eq!(lib.item("tabs", &tab).unwrap()["pinnedBy"], json!("p-book"), "its page, open, is the pin's");
    // A favorite stays one: nothing to say, undone all the same. Any other new tab isn't undone.
    let id = offered(&lib).map(|u| u["id"].clone());
    by_person(&lib, "newTab", json!({ "windowId": 1, "url": "https://new.example/" }));
    assert_eq!(offered(&lib).map(|u| u["id"].clone()), id);
    by_person(&lib, "newTab", json!({ "windowId": 1, "split": true, "favoriteId": "fav-cal" }));
    assert_eq!(offered(&lib).unwrap()["words"], json!(""));
    undo(&lib);
    assert!(lib.live("splits").values().all(|s| s["panes"].as_array().unwrap().len() == 2));
}

#[test]
fn a_pins_page_closed_and_opened_again_is_not_brought_back_twice() {
    let (_dir, lib) = full();
    by_person(&lib, "closeTab", json!({ "windowId": 1, "tabId": "t-mail" }));
    let web = json!({ "kind": "web", "browser": "safari", "profile": null });
    let again =
        json!({ "spaceId": "a", "url": "https://mail.example/", "title": "Mail", "target": web, "pinnedBy": "p-mail" });
    assert!(lib.perform("addItem", &again).outcome.ok);
    let was = lib.live("tabs").len();
    undo(&lib);
    assert_eq!(lib.live("tabs").len(), was);
}

#[test]
fn a_front_tab_moved_away_is_in_front_again_once_undone() {
    let (_dir, lib) = full();
    by_person(&lib, "activateTab", json!({ "windowId": 1, "tabId": "t-three" }));
    by_person(&lib, "moveTabToSpace", json!({ "windowId": 1, "tabId": "t-three", "spaceId": "b" }));
    let back = undo(&lib);
    assert_eq!(kinds(&back), [("activateTab".into(), json!("t-three"), Value::Null)]);
    assert_eq!(lib.item("tabs", "t-three").unwrap()["spaceId"], json!("a"));
}

#[test]
fn choosing_a_browser_preserves_existing_spaces_and_undo_includes_the_default() {
    let (_dir, lib) = full();
    lib.perform("setSpaceProfile", &json!({"spaceId":"a","browser":"safari","profile":"personal"}));
    lib.perform("setSpaceProfile", &json!({"spaceId":"b","browser":"edge","profile":"work"}));
    let tabs = lib.live("tabs");
    let migrate = || lib.perform("browser.remember", &json!({"browser":"safari"}));
    assert!(migrate().outcome.ok);
    let was = lib.live("spaces");
    assert_eq!(was["b"]["ownBrowser"], true);
    assert_eq!(was["b"]["profile"], "work");
    assert_eq!(was["a"]["profile"], "personal");
    let change = lib.perform("browser.choose", &json!({"browser":"chrome","profile":"two","undo":{"words":"Changed"}}));
    assert_eq!(change.outcome.result["moved"], 1);
    assert_eq!(lib.live("spaces")["b"], was["b"]);
    assert_eq!(lib.live("spaces")["a"]["profile"], "two");
    assert_eq!(lib.live("tabs"), tabs);
    assert!(migrate().changed.is_empty());
    assert_eq!(lib.live("imports")["webPages"]["browser"], "chrome");
    lib.perform("setSpace", &json!({"spaceId":"b","windowId":1}));
    let made = lib.perform("createSpace", &json!({"name":"New","windowId":1}));
    let new = made.outcome.result["spaceId"].as_str().unwrap();
    assert_eq!(lib.live("spaces")[new]["browser"], "chrome");
    assert_eq!(lib.live("spaces")[new]["profile"], "two");
    undo(&lib);
    assert_eq!(lib.live("imports")["webPages"]["browser"], "safari");
    assert_eq!(lib.live("spaces")["a"], was["a"]);
    assert_eq!(lib.live("spaces")["b"], was["b"]);
    assert_eq!(lib.live("tabs"), tabs);
}

#[test]
fn moving_saved_browser_destinations_keeps_bound_pages_and_undo_restores_every_target() {
    let (_dir, lib) = full();
    let tabs = lib.live("tabs");
    let pins = lib.live("pins");
    let favorites = lib.live("favorites");
    let done = lib
        .perform("browser.move", &json!({"from":"safari","browser":"chrome","profile":"p2","undo":{"words":"Move"}}));
    assert_eq!(done.outcome.result, json!({"moved":2,"left":1}));
    assert_eq!(lib.live("pins")["p-mail"], pins["p-mail"]);
    assert_eq!(lib.live("pins")["p-book"]["target"]["profile"], "p2");
    assert_eq!(lib.live("favorites")["fav-cal"]["target"]["browser"], "chrome");
    assert_eq!(lib.live("tabs"), tabs);
    undo(&lib);
    assert_eq!(lib.live("pins"), pins);
    assert_eq!(lib.live("favorites"), favorites);
    assert_eq!(lib.live("tabs"), tabs);
}

#[test]
fn add_ons_kept_across_restarts_checked_and_undone_as_one() {
    let dir = temp();
    let (lib, _, _) = library(dir.path(), false);
    let save = |patch: Value| lib.perform("addOn.save", &json!({"patch":patch})).outcome;
    let step = json!({"do":"page","what":"reload"});
    for bad in [
        json!({"kind":"steps","name":"A","steps":[]}),
        json!({"kind":"steps","name":"A","steps":vec![step.clone();9]}),
        json!({"kind":"steps","name":"A","steps":[{"do":"add_on"}]}),
        json!({"kind":"steps","name":"A","steps":[{"do":"page","what":"other"}]}),
        json!({"kind":"steps","name":"A","steps":[{"do":"open","what":["t8"]}]}),
        json!({"kind":"steps","name":"A","steps":[{"do":"open","what":[{"target":"Tab","id":"t-1"},"t1"]}]}),
        json!({"kind":"ask","name":"A","request":" ".repeat(4)}),
        json!({"kind":"ask","name":"A","request":"a".repeat(2001)}),
        json!({"kind":"ask","name":"A","request":"hello","icon":"remote"}),
        json!({"kind":"ask","name":"A","request":"hello","when":"always"}),
        json!({"kind":"ask","name":"a".repeat(41),"request":"hello"}),
    ] {
        assert!(!save(bad.clone()).ok, "{bad}");
    }
    let choices = lib.perform("addOn.choices", &json!({})).outcome.result;
    for what in choices["page"].as_array().unwrap() {
        assert!(crate::chat::steps::step("page").unwrap().line.contains(what.as_str().unwrap()));
    }
    let created = save(json!({"kind":"steps","name":"Start","steps":[step],"key":"r"})).result;
    assert_eq!(created["key"], "R");
    assert!(created.get("steps").is_none());
    drop(lib);
    let (lib, _, _) = library(dir.path(), false);
    let read = || lib.perform("addOn.read", &created).outcome.result;
    assert_eq!(read()["steps"][0], step);
    let put = |row: &Value, patch: Value| {
        lib.perform("addOn.save", &json!({
        "id":row["id"], "revision":row["revision"], "patch":patch, "undo":{"words":"Changed Start", "group":"one"}
    })).outcome
    };
    let changed = put(&created, json!({"kind":"ask","request":"Translate this page"})).result;
    assert_eq!(changed["id"], created["id"]);
    assert_eq!(read()["name"], "Start");
    assert!(read().get("steps").is_none());
    assert!(!put(&created, json!({"on":false})).ok);
    let off = put(&changed, json!({"on":false})).result;
    assert_eq!(off["on"], false);
    let state = lib.state_text(None, "");
    assert!(state.contains("addOns") && !state.contains("Translate this page"));
    let mut remove = off;
    remove["undo"] = json!({"words":"Removed Start"});
    assert!(lib.perform("addOn.remove", &remove).outcome.ok);
    assert!(!lib.state_text(None, "").contains("addOns"));
    lib.perform("undo", &json!({}));
    assert_eq!(read()["on"], false);
    lib.perform("undo", &json!({"group":"one"}));
    assert_eq!(read()["steps"][0], step);
    for n in 1..crate::library::add_ons::LIMIT {
        assert!(
            lib.perform("addOn.save", &json!({"patch":{"kind":"ask","name":format!("A{n}"),"request":"Hi"}}))
                .outcome
                .ok
        );
    }
    assert!(!lib.perform("addOn.save", &json!({"patch":{"kind":"ask","name":"Too many","request":"Hi"}})).outcome.ok);
}

#[test]
fn add_ons_undo_never_gives_one_shortcut_to_two_add_ons() {
    let dir = temp();
    let (lib, _, _) = library(dir.path(), false);
    let make = |name: &str| {
        lib.perform(
            "addOn.save",
            &json!({"patch":{
                "name":name,"kind":"ask","request":"Translate this","key":"t"
            }}),
        )
        .outcome
        .result
    };
    let mut first = make("English");
    first["undo"] = json!({"group":"old","words":"Removed English"});
    assert!(lib.perform("addOn.remove", &first).outcome.ok);
    let other = make("French");
    assert!(!lib.perform("undo", &json!({"group":"old"})).outcome.ok);
    assert_eq!(lib.live("addOns").len(), 1);
    assert!(lib.perform("addOn.remove", &other).outcome.ok);
    assert!(lib.perform("undo", &json!({"group":"old"})).outcome.ok);
    assert_eq!(crate::library::add_ons::list(&lib)[0]["name"], "English");
}
