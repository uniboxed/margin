// actions.rs against library.ts (LT:177-832): every perform step of the shared vectors (tests/fixtures/library: the TS
// tests' calls, the generated sequences, the edges, the throw survey) through the real actions, as JavaScriptCore
// answered them; then the few things the vectors can't show (the ids past the env's, the names refused, a request's
// numbers), and the cost of a perform (ignored: `cargo test --release -p margin-core perform_costs -- --ignored
// --nocapture`).

use std::collections::BTreeMap;
use std::time::Instant;

use serde_json::{Map, Value, json};

use super::*;
use crate::library::js::CodePointOrder;
use crate::library::state::state_of;
use crate::library::values::values_of;
use crate::library::vectors::{self, AsciiCollation, Engine};

fn lib(v: Value) -> LibState {
    state_of(v.as_object().unwrap(), &CodePointOrder)
}

fn env(now: f64, ids: &[&str]) -> Env {
    Env { now, ids: ids.iter().map(|x| x.to_string()).collect() }
}

fn run(s: &LibState, action: &str, payload: Value, ids: &[&str]) -> Outcome {
    perform(s, action, &payload, env(5000.0, ids), &CodePointOrder)
}

/// The library after `action`: its changes written, then read again.
fn after(s: &LibState, action: &str, payload: Value, ids: &[&str]) -> LibState {
    let out = run(s, action, payload, ids);
    let mut values = values_of(s, &Map::new());
    let changes: Vec<Value> = out.changes.iter().map(Change::to_json).collect();
    vectors::merge(&mut values, &changes);
    lib(Value::Object(values))
}

// ---- the shared vectors ----------------------------------------------------------------------------------------------

/// The core's actions as the vectors' engine: the values read (`stateOf`, the system's sorter's stand-in: ICU's root
/// on ASCII; margin-ffi's tests run the same steps through libicucore), the action
/// performed.
struct Core {
    compare: AsciiCollation,
    by: BTreeMap<String, usize>,
}

impl Engine for Core {
    fn perform(
        &mut self,
        values: &Map<String, Value>,
        action: &str,
        payload: &Value,
        env: &vectors::Env,
    ) -> Option<Value> {
        let s = state_of(values, &self.compare);
        let out = perform(&s, action, payload, Env { now: env.now, ids: env.ids.clone() }, &self.compare);
        *self.by.entry(action.to_owned()).or_default() += 1;
        Some(out.to_json())
    }
}

#[test]
fn every_perform_vector_answers_as_library_ts() {
    let mut engine = Core { compare: AsciiCollation::new(), by: BTreeMap::new() };
    let mut report = vectors::run(&mut engine);
    // (`vectors::KNOWN`: the steps answered otherwise for a reason decided; none since both copies cut a surrogate pair
    // whole.)
    let known = vectors::KNOWN;
    let (expected, rest): (Vec<String>, Vec<String>) =
        report.failures.drain(..).partition(|f| known.iter().any(|k| f.starts_with(k)));
    report.failures = rest;
    report.assert_ok();
    assert_eq!(expected.len(), known.len(), "the known cut step: {expected:?}");
    let checked = report.checked.get("perform").copied().unwrap_or(0);
    let skipped = report.skipped.get("perform").copied().unwrap_or(0);
    eprintln!("the actions' vectors: {checked} perform steps checked, {skipped} skipped; by action {:?}", engine.by);
    assert_eq!(skipped, 0, "every perform step checked");
    assert!(checked > 8700, "{checked} perform steps");
    let names: Vec<&str> = engine.by.keys().map(String::as_str).filter(|n| ACTION_NAMES.contains(n)).collect();
    assert_eq!(names.len(), ACTION_NAMES.len(), "every action has vectors: {:?}", engine.by.keys());
}

/// More generated sequences (a scratch harness's: tests/library-vectors' generator with other seeds, answered by
/// library.ts in Node and JavaScriptCore), from `MARGIN_LIBRARY_MORE_VECTORS` (a folder of case files). A `cut` step's
/// expected rewrite of a value with the value it has (the known no-op of a rename through an emoji, as the shared
/// vectors' one) is left out and counted.
#[test]
#[ignore]
fn more_generated_sequences() {
    let Ok(dir) = std::env::var("MARGIN_LIBRARY_MORE_VECTORS") else { return };
    let groups = vectors::groups_in(std::path::Path::new(&dir));
    let mut engine = Core { compare: AsciiCollation::new(), by: BTreeMap::new() };
    let (mut checked, mut urls, mut rewrites, mut failures) = (0, 0, 0, Vec::new());
    for g in &groups {
        for (ci, case) in g.cases.iter().enumerate() {
            let mut values = case.values.clone();
            for (si, step) in case.steps.iter().enumerate() {
                if let vectors::Kind::Perform { action, payload, env, expect } = &step.kind {
                    if let Some(got) = engine.perform(&values, action, payload, env) {
                        checked += 1;
                        urls += usize::from(step.url);
                        let mut want = expect.to_json();
                        if step.cut {
                            // (Against the values as perform reads them: `valuesOf(stateOf(values))`, LT:820.)
                            let normal = values_of(&state_of(&values, &engine.compare), &Map::new());
                            let changes = want["changes"].as_array_mut().unwrap();
                            let before = changes.len();
                            changes.retain(|c| {
                                let (col, id) = (c["collection"].as_str().unwrap(), c["id"].as_str().unwrap());
                                let had = normal.get(col).and_then(|l| l.get(id));
                                !matches!((had, c.get("value")), (Some(a), Some(b)) if vectors::differ(a, b).is_none())
                            });
                            rewrites += before - changes.len();
                        }
                        if let Some(why) = vectors::differ(&got, &want) {
                            failures.push(format!("{} › case {ci} › step {si} ({action}): {why}", g.file));
                        }
                    }
                }
                if let Some(changes) = step.changes() {
                    vectors::merge(&mut values, changes);
                }
            }
        }
    }
    eprintln!(
        "{checked} perform steps checked ({urls} of them url steps: the browsers' answers), {rewrites} no-op rewrites of a cut, {} differ {:?}",
        failures.len(),
        &failures[..failures.len().min(10)]
    );
    assert!(failures.is_empty());
}

// ---- what the vectors don't show ---------------------------------------------------------------------------------------

#[test]
fn the_names_taken_and_refused() {
    let mut sorted = ACTION_NAMES.to_vec();
    sorted.sort_by(|a, b| js::cmp16(a, b));
    sorted.dedup();
    assert_eq!(sorted, ACTION_NAMES, "sorted as JS sorts, each once");
    let s = lib(json!({ "spaces": { "a": { "order": 0 } } }));
    for name in ACTION_NAMES {
        let out = run(&s, name, json!({}), &[]);
        assert_ne!(out.error.as_deref(), Some("unsupported"), "{name}");
    }
    // (`Object.hasOwn(ACTIONS, action)`: the prototype's names and anything else aren't actions.)
    for name in ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "", "perform", "SetSpace"] {
        let out = run(&s, name, json!({}), &[]);
        assert_eq!((out.ok, out.error.as_deref()), (false, Some("unsupported")), "{name}");
        assert!(out.changes.is_empty() && out.requests.is_empty());
    }
}

#[test]
fn an_edited_address_goes_there_in_the_pages_own_tab() {
    let s = lib(json!({
        "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } },
        "pins": { "p-1": { "spaceId": "a", "url": "https://a.com/", "title": "A", "folderId": null, "pos": 0 } },
        "tabs": {
            "t-1": { "url": "https://a.com/", "title": "A", "icon": "https://a.com/i.png", "spaceId": "a", "order": 1, "pinnedBy": "p-1" },
            "t-2": { "url": "app://com.b", "spaceId": "a", "order": 2, "target": { "kind": "app", "bundleId": "com.b", "name": "B" } },
        },
    }));
    let go = |tab: &str, url: &str, title: &str| {
        run(&s, "navigateTab", json!({ "tabId": tab, "url": url, "title": title, "windowId": 1 }), &[])
    };
    let its = |out: &Outcome| {
        let c = out.changes.iter().find(|c| c.collection() == "tabs" && c.id() == "t-1").unwrap().to_json();
        let v = &c["value"];
        (v["url"].clone(), v["title"].clone(), v["icon"].clone(), v["pinnedBy"].clone())
    };
    // Another site: its row says where it's going at once, and the pin keeps its tab.
    let out = go("t-1", "https://b.com/x", "");
    assert_eq!(its(&out), (json!("https://b.com/x"), json!("https://b.com/x"), json!(""), json!("p-1")));
    assert!(!out.changes.iter().any(|c| c.collection() == "pins"), "the pin's own address left alone");
    assert_eq!(out.requests.len(), 1);
    let r = &out.requests[0];
    assert_eq!((&r["type"], &r["item"], &r["url"]), (&json!("navigateTab"), &json!("t-1"), &json!("https://b.com/x")));
    // A search's words as its title; the same site keeps its icon.
    let out = go("t-1", "https://a.com/find?q=cats", "cats");
    assert_eq!(
        its(&out),
        (json!("https://a.com/find?q=cats"), json!("cats"), json!("https://a.com/i.png"), json!("p-1"))
    );
    // The same address: a reload, nothing of its row changed.
    let out = go("t-1", "https://a.com/", "");
    assert_eq!((its(&out).1, out.requests.len()), (json!("A"), 1));
    // Never an app, nor an address that's no web page's.
    assert_eq!(go("t-2", "https://b.com/", "").error.as_deref(), Some("not a web page"));
    assert_eq!(go("t-1", "javascript:alert(1)", "").error.as_deref(), Some("no address"));
    assert_eq!(go("gone", "https://b.com/", "").error.as_deref(), Some("no such item"));
}

#[test]
fn a_failure_changes_and_asks_nothing() {
    let s = lib(json!({
        "spaces": { "a": { "order": 0 } },
        "tabs": { "t-1": { "url": "https://a.com/", "spaceId": "gone", "order": 0 } },
    }));
    let out = run(&s, "createSpace", json!({ "windowId": 1, "name": 5 }), &["abcd"]);
    assert_eq!(out.error.as_deref(), Some(format!("failed: {}", spaces::CREATE_SPACE_NAME_THROWS).as_str()));
    assert!(out.changes.is_empty() && out.requests.is_empty() && out.result.is_null());
    // An item of a gone space archived with no space left: model.ts's throw (`state.spaces[0].id`).
    let none = lib(json!({ "tabs": { "t-1": { "url": "https://a.com/", "spaceId": "gone", "order": 0 } } }));
    for action in ["closeTab", "itemClosed"] {
        let out = run(&none, action, json!({ "tabId": "t-1" }), &["abcd"]);
        assert_eq!(out.error.as_deref(), Some(format!("failed: {}", kept::NO_FIRST_SPACE).as_str()), "{action}");
        assert!(out.requests.is_empty(), "{action}: the close not asked");
    }
    // With a space left it goes to that one's archive.
    let out = run(&s, "closeTab", json!({ "tabId": "t-1" }), &["abcd"]);
    assert!(out.ok);
    assert_eq!(out.requests.len(), 1);
    let entry = out.changes.iter().find(|c| c.collection() == "archive").unwrap().to_json();
    assert_eq!(entry["value"]["spaceId"], "a");
}

#[test]
fn ids_past_the_envs_are_the_cores_own() {
    let tabs: Map<String, Value> = (0..6)
        .map(|i| (format!("t-{i}"), json!({ "url": format!("https://a{i}.com/"), "spaceId": "a", "order": i })))
        .collect();
    let s = lib(json!({ "spaces": { "a": { "order": 0 } }, "tabs": tabs }));
    // Swift gives 4 a perform: a clear of 6 takes 2 more of its own (10 letters and digits), and a given one that isn't
    // 4–30 letters and digits is used up all the same.
    let out = run(&s, "clearToday", json!({}), &["one1", "x", "two2", "three3"]);
    let ids: Vec<String> =
        out.changes.iter().filter(|c| c.collection() == "archive").map(|c| c.id().to_owned()).collect();
    assert_eq!(ids.len(), 6);
    for given in ["a-one1", "a-two2", "a-three3"] {
        assert!(ids.iter().any(|x| x == given), "{given} in {ids:?}");
    }
    let own: Vec<&String> = ids.iter().filter(|x| !["a-one1", "a-two2", "a-three3"].contains(&x.as_str())).collect();
    assert_eq!(own.len(), 3);
    for x in &own {
        let letters = x.strip_prefix("a-").unwrap();
        assert!(letters.len() == 10 && letters.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()), "{x}");
    }
    assert_eq!(out.result.as_array().unwrap().len(), 6, "the items closed, in their ids' order");
}

#[test]
fn a_clear_closes_the_rows_the_list_shows_and_no_others() {
    let web =
        |url: &str, order: u32, used: u32| json!({ "url": url, "spaceId": "a", "order": order, "lastUsed": used });
    let with = |mut v: Value, key: &str, to: &str| {
        v[key] = json!(to);
        v
    };
    let s = lib(json!({
        "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } },
        "pins": { "p-1": { "spaceId": "a", "url": "https://pin.example/" }, "p-2": { "spaceId": "a", "url": "https://docs.example/" } },
        "favorites": { "fav-1": { "scope": "global", "url": "https://fav.example/" }, "fav-2": { "scope": "profile:x", "url": "https://other.example/" } },
        "tabs": {
            "t-pin": with(web("https://pin.example/deep", 1, 9), "pinnedBy", "p-1"),
            "t-fav": with(web("https://fav.example/", 2, 8), "favoriteId", "fav-1"),
            // (Drawn as the pin it's at, not as a row.)
            "t-docs": web("https://docs.example/#top", 3, 7),
            "t-1": web("https://one.example/", 4, 6),
            "t-2": web("https://two.example/", 5, 5),
            // (Another profile's favorite: this space doesn't show it.)
            "t-3": web("https://other.example/", 6, 4),
            // A split of a favorite's page and a tab: the favorite's stays, alone.
            "t-4": web("https://four.example/", 7, 10),
        },
        "splits": { "spv-1": { "spaceId": "a", "axis": "horizontal", "panes": ["t-4", "t-fav"], "ratios": [0.5, 0.5] },
                    "spv-2": { "spaceId": "a", "axis": "horizontal", "panes": ["t-1", "t-2"], "ratios": [0.5, 0.5] } },
    }));
    let out = run(&s, "clearToday", json!({ "windowId": 1 }), &[]);
    assert_eq!(out.result, json!(["t-1", "t-2", "t-3", "t-4"]));
    let gone =
        |c: &str| out.changes.iter().filter(|x| x.collection() == c && matches!(x, Change::Deleted { .. })).count();
    assert_eq!((gone("tabs"), gone("pins"), gone("favorites"), gone("splits")), (4, 0, 0, 2));
    let asked: Vec<(&str, Value, bool)> = out
        .requests
        .iter()
        .map(|r| (r["item"].as_str().unwrap(), r["next"].clone(), r.contains_key("whole") || r.contains_key("along")))
        .collect();
    assert_eq!(
        asked,
        [
            ("t-4", json!("t-fav"), false),
            ("t-1", json!("t-pin"), true),
            ("t-2", Value::Null, true),
            ("t-3", json!("t-pin"), false),
        ],
        "its own pane that stays, else the one used last of those that stay"
    );
    assert_eq!(picks::after_clear(&s, "a", &CodePointOrder).map(|k| k.id.to_string()), Some("t-pin".into()));
    let left = run(&s, "clearToday", json!({ "windowId": 1, "favoritesScope": "profile" }), &[]);
    assert_eq!(
        left.result,
        json!(["t-1", "t-2", "t-3", "t-4"]),
        "favorites each profile's: a pin's page stays all the same"
    );
}

#[test]
fn a_pin_or_a_folder_goes_to_another_space_with_its_pages() {
    let s = lib(json!({
        "spaces": { "a": { "order": 0 }, "b": { "order": 1 } }, "windows": { "1": { "spaceId": "a" } },
        "folders": { "f-1": { "spaceId": "a", "name": "One", "pos": 0 }, "f-2": { "spaceId": "a", "name": "Two", "parentId": "f-1", "pos": 0 },
                     "f-b": { "spaceId": "b", "name": "B", "pos": 0 } },
        "pins": {
            "p-1": { "spaceId": "a", "url": "https://one.example/", "customTitle": "Uno", "folderId": "f-1", "pos": 1 },
            "p-2": { "spaceId": "a", "url": "https://two.example/", "folderId": "f-2", "pos": 0 },
            "p-3": { "spaceId": "a", "url": "https://three.example/", "folderId": null, "pos": 1 },
            "p-b": { "spaceId": "b", "url": "https://two.example/", "folderId": null, "pos": 1 },
        },
        "tabs": {
            "t-1": { "url": "https://one.example/deep", "spaceId": "a", "order": 1, "pinnedBy": "p-1" },
            "t-2": { "url": "https://two.example/", "spaceId": "a", "order": 2, "pinnedBy": "p-2" },
            "t-3": { "url": "https://three.example/", "spaceId": "a", "order": 3 },
        },
    }));
    let of = |out: &Outcome, c: &str, id: &str| {
        out.changes.iter().find(|x| x.collection() == c && x.id() == id).map(|x| x.to_json()["value"].clone())
    };
    let pin = run(&s, "moveToSpace", json!({ "pinId": "p-1", "spaceId": "b" }), &[]);
    assert_eq!(pin.result, json!("p-1"));
    let moved = of(&pin, "pins", "p-1").unwrap();
    assert_eq!(
        (&moved["spaceId"], &moved["folderId"], &moved["pos"], &moved["customTitle"]),
        (&json!("b"), &Value::Null, &json!(2), &json!("Uno"))
    );
    let page = of(&pin, "tabs", "t-1").unwrap();
    assert_eq!((&page["spaceId"], &page["pinnedBy"]), (&json!("b"), &json!("p-1")), "its open page with it");
    // One at its address though never bound to it: the pin's all the same.
    let page = of(&run(&s, "moveToSpace", json!({ "pinId": "p-3", "spaceId": "b" }), &[]), "tabs", "t-3").unwrap();
    assert_eq!((&page["spaceId"], &page["pinnedBy"]), (&json!("b"), &json!("p-3")));
    // Pinned there already: refused. Its own space, one that's gone: nothing.
    let twice = run(&s, "moveToSpace", json!({ "pinId": "p-2", "spaceId": "b" }), &[]);
    assert!(twice.ok && twice.result.is_null() && twice.changes.is_empty());
    assert!(run(&s, "moveToSpace", json!({ "pinId": "p-1", "spaceId": "a" }), &[]).changes.is_empty());
    assert!(!run(&s, "moveToSpace", json!({ "pinId": "p-1", "spaceId": "x" }), &[]).ok);
    assert!(!run(&s, "moveToSpace", json!({ "folderId": "x", "spaceId": "b" }), &[]).ok);
    // A folder with the folder in it; the page pinned there already is left out, its tab a tab where it is.
    let folder = run(&s, "moveToSpace", json!({ "folderId": "f-1", "spaceId": "b" }), &[]);
    assert_eq!(folder.result, json!("f-1"));
    let (one, two) = (of(&folder, "folders", "f-1").unwrap(), of(&folder, "folders", "f-2").unwrap());
    assert_eq!(
        (&one["spaceId"], &one["pos"], &two["spaceId"], &two["parentId"]),
        (&json!("b"), &json!(2), &json!("b"), &json!("f-1"))
    );
    assert_eq!(of(&folder, "pins", "p-1").unwrap()["folderId"], json!("f-1"));
    assert_eq!(of(&folder, "pins", "p-2"), Some(Value::Null), "deleted");
    assert_eq!(of(&folder, "tabs", "t-1").unwrap()["spaceId"], json!("b"));
    let left = of(&folder, "tabs", "t-2").unwrap();
    assert_eq!((&left["spaceId"], left.get("pinnedBy")), (&json!("a"), None));
    // A selection of pins.
    let group = json!({ "windowId": 1, "sourceSpace": "a", "spaceId": "b", "selection": [{ "pinId": "p-3" }, { "pinId": "p-1", "tabId": "t-1" }] });
    let both = run(&s, "moveToSpace", group, &[]);
    assert!(both.ok, "{:?}", both.error);
    assert_eq!(
        (&of(&both, "pins", "p-3").unwrap()["pos"], &of(&both, "pins", "p-1").unwrap()["pos"]),
        (&json!(2), &json!(3))
    );
}

#[test]
fn a_favorite_or_pin_dropped_in_the_list_is_never_lost() {
    let app = json!({ "kind": "app", "bundleId": "com.example.music", "name": "Music" });
    let s = lib(json!({
        "spaces": { "a": { "order": 0 }, "b": { "order": 1 } }, "windows": { "1": { "spaceId": "a" } },
        "favorites": {
            "fav-shut": { "scope": "global", "url": "https://shut.example/", "title": "Shut", "customTitle": "Mine", "pos": 0 },
            "fav-open": { "scope": "global", "url": "app://com.example.music", "title": "Music", "pos": 1, "target": app },
        },
        "pins": { "p-1": { "spaceId": "a", "url": "https://pin.example/", "title": "Pin", "customTitle": "Named", "folderId": null, "pos": 0 } },
        "tabs": {
            "t-1": { "url": "https://one.example/", "spaceId": "a", "order": 4, "lastUsed": 5, "selected": true },
            "t-music": { "url": "app://com.example.music", "title": "Music", "spaceId": "b", "order": 1, "favoriteId": "fav-open", "target": app },
        },
    }));
    let of = |out: &Outcome, c: &str, id: &str| {
        out.changes.iter().find(|x| x.collection() == c && x.id() == id).map(|x| x.to_json()["value"].clone())
    };
    // Not open: a tab that isn't open, on top, with its name, never the one shown next by itself.
    let out = run(&s, "removeFavorite", json!({ "favoriteId": "fav-shut", "keep": true, "windowId": 1 }), &["shut"]);
    let tab = of(&out, "tabs", "t-shut").unwrap();
    assert_eq!(
        (&tab["customTitle"], &tab["order"], &tab["lastUsed"], &tab["spaceId"]),
        (&json!("Mine"), &json!(5), &json!(0), &json!("a"))
    );
    let out = run(&s, "unpin", json!({ "pinId": "p-1", "keep": true }), &["pinned"]);
    let tab = of(&out, "tabs", "t-pinned").unwrap();
    assert_eq!((&tab["url"], &tab["customTitle"]), (&json!("https://pin.example/"), &json!("Named")));
    // Open in another space: brought to this one's tabs.
    let out = run(&s, "removeFavorite", json!({ "favoriteId": "fav-open", "keep": true, "windowId": 1 }), &[]);
    let tab = of(&out, "tabs", "t-music").unwrap();
    assert_eq!((&tab["spaceId"], tab.get("favoriteId")), (&json!("a"), None));
    // Without `keep` (its menu's Remove): as before.
    assert_eq!(run(&s, "removeFavorite", json!({ "favoriteId": "fav-shut" }), &[]).changes.len(), 2);
    // On the pins: a pin there, its name, its app and its page with it.
    let out = run(&s, "pinFavorite", json!({ "favoriteId": "fav-open", "beforeId": "p-1", "windowId": 1 }), &["music"]);
    assert_eq!(out.result, json!("p-music"));
    let (pin, tab) = (of(&out, "pins", "p-music").unwrap(), of(&out, "tabs", "t-music").unwrap());
    assert_eq!(
        (&pin["pos"], &pin["target"]["kind"], &of(&out, "pins", "p-1").unwrap()["pos"]),
        (&json!(0), &json!("app"), &json!(1))
    );
    assert_eq!((&tab["spaceId"], &tab["pinnedBy"], tab.get("favoriteId")), (&json!("a"), &json!("p-music"), None));
    let out = run(&s, "pinFavorite", json!({ "favoriteId": "fav-shut", "windowId": 1 }), &["shut"]);
    assert_eq!(of(&out, "pins", "p-shut").unwrap()["customTitle"], json!("Mine"));
    // The space has a pin at its address: it stays a favorite.
    let mut again = values_of(&s, &Map::new());
    again["pins"]["p-1"]["url"] = json!("https://shut.example");
    let out = run(&lib(Value::Object(again)), "pinFavorite", json!({ "favoriteId": "fav-shut", "windowId": 1 }), &[]);
    assert!(out.ok && out.result.is_null() && out.changes.is_empty());
}

#[test]
fn a_requests_window_and_target_are_as_js_passes_them() {
    // A space's profile is kept as given (createSpace doesn't cut it; setSpaceProfile does, at 256): a new web item's
    // request names it whole, the item stores it cut (valuesOf's targetOf).
    let long: String = "p".repeat(300);
    let s = lib(json!({ "spaces": { "a": { "order": 0, "profile": long, "browser": "chrome" } } }));
    let out = run(&s, "newTab", json!({ "windowId": 7.0, "url": "https://a.com/" }), &["abcd"]);
    assert!(out.ok, "{:?}", out.error);
    let r = &out.requests[0];
    assert_eq!(r["windowId"].to_string(), "7", "a number through a double, written as JS writes it");
    assert_eq!(r["target"]["profile"].as_str().unwrap().len(), 300);
    assert_eq!(r["target"]["browser"], "chrome");
    let item = out.changes.iter().find(|c| c.collection() == "tabs").unwrap().to_json();
    assert_eq!(item["value"]["target"]["profile"].as_str().unwrap().len(), 256);
    // A window id that's no number nor string is passed on as it came, and isn't a window (`win`).
    let out = run(&s, "newTab", json!({ "windowId": [1, { "x": 2.5 }], "url": "https://b.com/" }), &["efgh"]);
    assert_eq!(out.requests[0]["windowId"], json!([1, { "x": 2.5 }]));
    assert!(out.changes.iter().all(|c| c.collection() != "windows"));
}

#[test]
fn a_failed_composite_asks_nothing() {
    // mediaControl's `focus` is activateTab (its request), `toggle` of an app item refused (none).
    let s = lib(json!({
        "spaces": { "a": { "order": 0 } },
        "tabs": {
            "t-1": { "url": "https://a.com/", "spaceId": "a", "order": 0 },
            "t-2": { "url": "app://com.apple.Notes", "spaceId": "a", "order": 1, "target": { "kind": "app", "bundleId": "com.apple.Notes" } },
        },
    }));
    let out = run(&s, "mediaControl", json!({ "tabId": "t-1", "command": "focus", "windowId": 1 }), &[]);
    assert_eq!(out.requests[0]["type"], "activateTab");
    assert_eq!(out.result, json!({ "shown": "t-1" }));
    let out = run(&s, "mediaControl", json!({ "tabId": "t-2", "command": "toggle" }), &[]);
    assert_eq!(out.error.as_deref(), Some("only a web item plays in the mini player"));
    assert!(out.requests.is_empty());
}

#[test]
fn what_three_breaks_showed() {
    // (Each checked against library.ts in Node: the vectors had no step of it.)
    let tabs: Map<String, Value> = (1..=16)
        .map(|i| (format!("t-{i}"), json!({ "url": format!("https://a{i}.com/"), "spaceId": "a", "order": i })))
        .collect();
    let s = lib(json!({ "spaces": { "a": { "order": 0 }, "b": { "order": 1 } }, "tabs": tabs }));
    // splitRefusal counts a pane given twice twice (`adding` isn't made unique against itself).
    let twice: Vec<String> = std::iter::once("t-1".to_owned()).chain((1..=16).map(|i| format!("t-{i}"))).collect();
    let out = run(&s, "createSplit", json!({ "panes": twice }), &["abcd"]);
    assert_eq!(out.error.as_deref(), Some("a split has 16 panes at most"));
    let out = run(&s, "createSplit", json!({ "panes": ["t-1", "t-2", "t-3", "t-4"] }), &["abcd"]);
    assert_eq!(out.result, json!({ "splitId": "spv-abcd" }));
    // moveTabToSpace moves the item a key finds (`String(p.tabId)`: `["t-1"]` is `t-1`).
    let out = run(&s, "moveTabToSpace", json!({ "tabId": ["t-1"], "spaceId": "b" }), &[]);
    assert_eq!(out.changes.len(), 1);
    assert_eq!(out.changes[0].to_json()["value"]["spaceId"], "b");
    // openMarginPage shows the page's item used last.
    let settings = json!({ "kind": "margin", "page": "settings" });
    let m = lib(json!({
        "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } },
        "tabs": {
            "t-old": { "url": "margin://settings", "spaceId": "a", "order": 0, "lastUsed": 10, "target": settings },
            "t-new": { "url": "margin://settings", "spaceId": "a", "order": 1, "lastUsed": 20, "target": settings },
        },
    }));
    let out = run(&m, "openMarginPage", json!({ "page": "settings", "windowId": 1 }), &["abcd"]);
    assert_eq!(out.result, json!({ "tabId": "t-new" }));
    assert_eq!(out.requests[0]["type"], "activateTab");
    // The theme store is a page of Margin's own as Settings is: a new item of it, titled Themes. No other page is.
    let out = run(&m, "openMarginPage", json!({ "page": "themes", "windowId": 1 }), &["abcd"]);
    assert_eq!(out.requests[0]["type"], "newTab");
    assert_eq!(out.requests[0]["url"], "margin://themes");
    assert_eq!(out.changes[0].to_json()["value"]["title"], "Themes");
    let out = run(&m, "openMarginPage", json!({ "page": "wallpapers", "windowId": 1 }), &["abcd"]);
    assert_eq!(out.error.as_deref(), Some("no such page"));
}

#[test]
fn a_pinned_tab_put_in_a_split_is_unpinned() {
    // (2026-12-20: a pinned tab put in a split is the split's, out of the pinned area; its folder stays.)
    let values = |splits: Value| {
        lib(json!({
            "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } }, "splits": splits,
            "folders": { "f-1": { "name": "Hello", "spaceId": "a", "open": true } },
            "pins": {
                "p-1": { "spaceId": "a", "url": "https://a.com/", "folderId": "f-1" },
                "p-3": { "spaceId": "a", "url": "https://c.com/" },
            },
            "tabs": {
                "t-1": { "url": "https://a.com/", "spaceId": "a", "order": 0, "lastUsed": 100, "pinnedBy": "p-1" },
                "t-2": { "url": "https://b.com/", "spaceId": "a", "order": 1, "lastUsed": 50 },
                "t-3": { "url": "https://c.com/", "spaceId": "a", "order": 2, "lastUsed": 20, "pinnedBy": "p-3" },
            },
        }))
    };
    let gone = |out: &Outcome, collection: &str, id: &str| {
        out.changes.iter().any(|c| {
            c.collection() == collection && c.to_json()["id"] == json!(id) && c.to_json()["deleted"] == json!(true)
        })
    };
    let tab = |out: &Outcome, id: &str| {
        out.changes
            .iter()
            .find(|c| c.collection() == "tabs" && c.to_json()["id"] == json!(id))
            .map(|c| c.to_json()["value"].clone())
    };
    // A tab dropped beside the pinned tab shown: a new split, the pin gone, its item unbound, its folder kept.
    let out = run(
        &values(json!({})),
        "addToSplit",
        json!({ "tabId": "t-2", "windowId": 1, "nextTo": "t-1", "axis": "horizontal", "at": 1 }),
        &["abcd"],
    );
    assert!(out.ok, "{:?}", out.error);
    assert!(gone(&out, "pins", "p-1"), "{:?}", out.to_json());
    assert!(tab(&out, "t-1").is_some_and(|v| v.get("pinnedBy").is_none_or(Value::is_null)), "{:?}", out.to_json());
    assert!(!gone(&out, "folders", "f-1") && !gone(&out, "pins", "p-3"), "{:?}", out.to_json());
    assert_eq!(
        out.requests.iter().map(|r| r["type"].as_str().unwrap_or("")).collect::<Vec<_>>(),
        ["unpin", "showSplit"]
    );
    // A pinned tab added to a split: out of the pinned area too.
    let split =
        json!({ "spv-x": { "panes": ["t-1", "t-2"], "spaceId": "a", "axis": "horizontal", "ratios": [0.5, 0.5] } });
    let out =
        run(&values(split), "addToSplit", json!({ "tabId": "t-3", "windowId": 1, "splitId": "spv-x" }), &["abcd"]);
    assert!(out.ok, "{:?}", out.error);
    assert!(gone(&out, "pins", "p-3") && gone(&out, "pins", "p-1"), "{:?}", out.to_json());
    // A split of two plain tabs: no pin touched.
    let plain = lib(json!({
        "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } },
        "pins": { "p-3": { "spaceId": "a", "url": "https://c.com/" } },
        "tabs": {
            "t-1": { "url": "https://a.com/", "spaceId": "a", "order": 0, "lastUsed": 100 },
            "t-2": { "url": "https://b.com/", "spaceId": "a", "order": 1, "lastUsed": 50 },
        },
    }));
    let out = run(&plain, "addToSplit", json!({ "tabId": "t-2", "windowId": 1, "nextTo": "t-1" }), &["abcd"]);
    assert!(out.ok && !out.changes.iter().any(|c| c.collection() == "pins"), "{:?}", out.to_json());
}

#[test]
fn a_new_tab_behind_or_into_a_split() {
    // (The command bar's ⌘⏎ and ⌥⏎, docs/COMMAND-BAR.md §8: not library.ts's, so not in the vectors.)
    let s = lib(json!({
        "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } },
        "tabs": {
            "t-1": { "url": "https://a.com/", "spaceId": "a", "order": 0, "lastUsed": 100 },
            "t-2": { "url": "https://b.com/", "spaceId": "a", "order": 1, "lastUsed": 50 },
        },
    }));
    let made = |out: &Outcome, id: &str| {
        out.changes
            .iter()
            .find(|c| c.collection() == "tabs" && c.to_json()["id"] == json!(id))
            .map(|c| c.to_json()["value"].clone())
    };
    // Behind: kept, never shown (no request), never picked (no space's front, no split's partner), the window as it was.
    let out = run(&s, "newTab", json!({ "windowId": 1, "url": "https://c.com/", "background": true }), &["abcd"]);
    assert!(out.ok, "{:?}", out.error);
    let id = out.result["tabId"].as_str().unwrap().to_owned();
    assert!(out.requests.is_empty(), "{:?}", out.requests);
    let v = made(&out, &id).unwrap();
    assert_eq!((v["url"].clone(), v["spaceId"].clone()), (json!("https://c.com/"), json!("a")));
    assert!(v["lastUsed"].as_f64().unwrap_or(0.0) == 0.0 && v["selected"] != json!(true), "{v}");
    assert_eq!(
        out.changes.len(),
        1,
        "only the item: {:?}",
        out.changes.iter().map(|c| c.to_json()).collect::<Vec<_>>()
    );
    // (`true` only: anything else is a plain new tab.)
    let plain = run(&s, "newTab", json!({ "windowId": 1, "url": "https://c.com/", "background": 1 }), &["abcd"]);
    assert_eq!(plain.requests[0]["type"], "newTab");
    // Into a split: the new item split with the item in front (used last), shown as that split, focused; one change.
    let out = run(&s, "newTab", json!({ "windowId": 1, "url": "https://c.com/", "split": true }), &["abcd", "efgh"]);
    assert!(out.ok, "{:?}", out.error);
    let id = out.result["tabId"].as_str().unwrap().to_owned();
    assert!(out.result["splitId"].is_string(), "{}", out.result);
    assert_eq!(out.requests.len(), 1, "{:?}", out.requests);
    let r = &out.requests[0];
    assert_eq!((r["type"].clone(), r["item"].clone()), (json!("showSplit"), json!(id)));
    let panes: Vec<&str> = r["panes"].as_array().unwrap().iter().map(|p| p["item"].as_str().unwrap()).collect();
    assert_eq!(panes, ["t-1", id.as_str()]);
    assert_eq!(r["panes"][1]["url"], json!("https://c.com/"));
    // In a split already: a pane more, at its end.
    let split =
        json!({ "spv-x": { "panes": ["t-1", "t-2"], "spaceId": "a", "axis": "horizontal", "ratios": [0.5, 0.5] } });
    let with = lib(json!({
        "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } }, "splits": split,
        "tabs": {
            "t-1": { "url": "https://a.com/", "spaceId": "a", "order": 0, "lastUsed": 100 },
            "t-2": { "url": "https://b.com/", "spaceId": "a", "order": 1, "lastUsed": 50 },
        },
    }));
    let out = run(&with, "newTab", json!({ "windowId": 1, "url": "https://c.com/", "split": true }), &["abcd"]);
    assert!(out.ok, "{:?}", out.error);
    let id = out.result["tabId"].as_str().unwrap().to_owned();
    assert_eq!(out.result["splitId"], json!("spv-x"));
    let panes: Vec<&str> =
        out.requests[0]["panes"].as_array().unwrap().iter().map(|p| p["item"].as_str().unwrap()).collect();
    assert_eq!(panes, ["t-1", "t-2", id.as_str()]);
    // Refused as addToSplit refuses (no second item to split with): nothing made, nothing asked.
    let alone = lib(json!({ "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } }, "tabs": {} }));
    let out = run(&alone, "newTab", json!({ "windowId": 1, "url": "https://c.com/", "split": true }), &["abcd"]);
    assert!(!out.ok && out.changes.is_empty() && out.requests.is_empty(), "{:?}", out.to_json());
}

#[test]
fn update_items_used_at_keeps_a_web_items_use_until_apart_from_its_last_pick() {
    // (The core's auto-archive, session/archive.rs: an item out of use counted as used until then, kept across a
    // restart, in its own field: `lastUsed` stays the last pick, which the library's own picks read.)
    let s = lib(json!({
        "spaces": { "a": { "order": 0 } },
        "tabs": {
            "t-1": { "url": "https://a.com/", "title": "A", "spaceId": "a", "order": 0, "lastUsed": 100 },
            "t-2": { "url": "app://com.apple.Notes", "spaceId": "a", "order": 1, "lastUsed": 100,
                     "target": { "kind": "app", "bundleId": "com.apple.Notes" } },
        },
    }));
    let value =
        |out: &Outcome| out.changes.iter().find(|c| c.collection() == "tabs").map(|c| c.to_json()["value"].clone());
    // Never written when it isn't set (the vectors' rows as they were).
    let out = run(&s, "updateItem", json!({ "tabId": "t-1", "title": "B" }), &[]);
    assert!(value(&out).is_some_and(|v| v.get("usedUntil").is_none()));
    let out = run(&s, "updateItem", json!({ "tabId": "t-1", "usedAt": 250 }), &[]);
    assert!(out.ok);
    let v = value(&out).unwrap();
    assert_eq!((v["usedUntil"].clone(), v["lastUsed"].clone()), (json!(250), json!(100)), "the last pick kept");
    assert_eq!((v["title"].clone(), v["url"].clone()), (json!("A"), json!("https://a.com/")));
    // Read back, and only ever later; never a time that isn't one, never an app's.
    let later = state_of(
        &json!({ "tabs": { "t-1": v.clone() }, "spaces": { "a": { "order": 0 } } }).as_object().cloned().unwrap(),
        &CodePointOrder,
    );
    assert_eq!(later.kept.get("t-1").unwrap().used_until, Some(250.0));
    for at in [json!(200), json!(-1), json!("300"), json!(null), json!(0)] {
        let out = run(&later, "updateItem", json!({ "tabId": "t-1", "usedAt": at }), &[]);
        assert!(value(&out).is_none_or(|v| v["usedUntil"] == json!(250)), "{at}");
    }
    let out = run(&s, "updateItem", json!({ "tabId": "t-2", "usedAt": 250 }), &[]);
    assert!(value(&out).is_none_or(|v| v.get("usedUntil").is_none()));
}

// ---- the cost ----------------------------------------------------------------------------------------------------------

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

#[test]
#[ignore]
fn perform_costs() {
    let compare = AsciiCollation::new();
    for n in [50, 500, 2000] {
        let set = vectors::baseline(n);
        let s = state_of(&set, &compare);
        let ids =
            |k: usize| vec![format!("base{k}x0"), format!("base{k}x1"), format!("base{k}x2"), format!("base{k}x3")];
        let activate = |s: &LibState, k: usize| {
            let p = json!({ "windowId": 1, "tabId": format!("t-i{}", k % n) });
            perform(s, "activateTab", &p, Env { now: 5000.0 + k as f64, ids: ids(k) }, &compare)
        };
        for k in 0..5 {
            assert!(activate(&s, k).ok);
        }
        let cached = median(25, |k| {
            std::hint::black_box(activate(&s, k));
        });
        let read = median(25, |k| {
            let s = state_of(&set, &compare);
            std::hint::black_box(activate(&s, k));
        });
        let rename = median(25, |k| {
            let p = json!({ "tabId": format!("t-i{}", k % n), "title": format!("Renamed {k}") });
            std::hint::black_box(perform(&s, "renameTab", &p, Env { now: 6000.0, ids: ids(k) }, &compare));
        });
        let close = median(25, |k| {
            let p = json!({ "tabId": format!("t-i{}", k % n) });
            std::hint::black_box(perform(&s, "closeTab", &p, Env { now: 7000.0, ids: ids(k) }, &compare));
        });
        let state = median(25, |_| {
            std::hint::black_box(state_of(&set, &compare));
        });
        eprintln!(
            "{n} items (+200 archived, 2 KB icons): activateTab {cached:.3} ms on the kept state, {read:.3} ms with the state read; renameTab {rename:.3} ms, closeTab {close:.3} ms; the state read alone {state:.3} ms"
        );
    }
}

/// What parsing addresses costs (answer 11): the actions that match an address, each on a library of `n` items
/// in two spaces with 200 archived, 50 pins (`…/page/`: a trailing slash, so a match needs the parse), 12 favorites and
/// 99 link rules (the last the one that matches), parsed and with no URL (JSC's), and one `normalize_url`. Ignored:
/// `cargo test --release -p margin-core url_costs -- --ignored --nocapture`.
#[test]
#[ignore]
fn url_costs() {
    let compare = AsciiCollation::new();
    let web = json!({ "kind": "web", "browser": "safari", "profile": null });
    let addresses: Vec<String> = (0..7).map(|k| format!("https://Site{k}.example:443/page/#top")).collect();
    let t = Instant::now();
    for k in 0..100_000 {
        std::hint::black_box(js::normalize_url(std::hint::black_box(&addresses[k % 7])));
    }
    eprintln!("normalize_url of an address: {:.0} ns", t.elapsed().as_secs_f64() * 1e9 / 100_000.0);
    for n in [50, 500, 2000] {
        let map = |list: Vec<(String, Value)>| Value::Object(list.into_iter().collect());
        let values = json!({
            "spaces": { "a": { "name": "A", "order": 0 }, "b": { "name": "B", "order": 1 } },
            "windows": { "1": { "spaceId": "a" } },
            "tabs": map((0..n).map(|i| (format!("t-i{i}"), json!({ "url": format!("https://site{i}.example/page"), "title": "T", "icon": "", "spaceId": if i % 2 == 0 { "a" } else { "b" }, "order": i, "lastUsed": 1000 + i, "target": web }))).collect()),
            "archive": map((0..200).map(|i| (format!("a-{i}"), json!({ "url": format!("https://old{i}.example/"), "title": "O", "spaceId": "a", "icon": "", "closedAt": 500 + i, "target": web }))).collect()),
            "pins": map((0..50).map(|k| (format!("p-{k:02}"), json!({ "spaceId": "a", "url": format!("https://site{}.example/page/", 2 * k), "title": "P", "folderId": null, "pos": k, "target": web }))).collect()),
            "favorites": map((0..12).map(|k| (format!("fav-{k:02}"), json!({ "scope": "global", "url": format!("https://SITE{}.example/page", 2 * k + 1), "title": "F", "pos": k, "target": web }))).collect()),
            "airTraffic": map((0..99).map(|k| (format!("atc-{k:02}"), json!({ "pattern": if k == 98 { "site0.example/page".to_string() } else { format!("other{k}.example") }, "spaceId": "b", "order": k }))).collect()),
        });
        let s = state_of(values.as_object().unwrap(), &compare);
        let ids = |k: usize| vec![format!("url{k}x0"), format!("url{k}x1"), format!("url{k}x2"), format!("url{k}x3")];
        type Payload = Box<dyn Fn(usize) -> Value>;
        let calls: [(&str, Payload); 6] = [
            ("openPin", Box::new(|k| json!({ "windowId": 1, "pinId": format!("p-{:02}", k % 50) }))),
            ("openFavorite", Box::new(|k| json!({ "windowId": 1, "favoriteId": format!("fav-{:02}", k % 12) }))),
            ("addFavorite", Box::new(|_| json!({ "windowId": 1, "url": "https://site1.example/page/#x" }))),
            ("closeTab", Box::new(move |k| json!({ "tabId": format!("t-i{}", k % n) }))),
            ("routeUrl", Box::new(|_| json!({ "url": "https://site0.example/page" }))),
            ("newTab", Box::new(|_| json!({ "windowId": 1, "url": "https://site0.example/page" }))),
        ];
        let mut line = Vec::new();
        for (name, payload) in &calls {
            let go = |k: usize| perform(&s, name, &payload(k), Env { now: 9000.0 + k as f64, ids: ids(k) }, &compare);
            assert!(go(0).ok, "{name}");
            let parsed = median(41, |k| {
                std::hint::black_box(go(k));
            });
            line.push(format!("{name} {:.1} µs", parsed * 1000.0));
        }
        eprintln!("{n} items (+200 archived, 50 pins, 12 favorites, 99 rules): {}", line.join(", "));
    }
}

#[test]
fn a_browser_tried_and_left_brings_a_spaces_profile_back() {
    let space = |s: &LibState| s.spaces[0].clone();
    let to = |s: &LibState, p: Value| after(s, "setSpaceProfile", p, &[]);
    let s = lib(json!({ "spaces": { "a": { "order": 0, "browser": "safari", "profile": "work" } } }));
    // Settings › Browsers says the browser alone: Chrome's default at first, Safari's own profile kept.
    let chrome = to(&s, json!({ "spaceId": "a", "browser": "chrome" }));
    assert_eq!((&*space(&chrome).browser, space(&chrome).profile.as_deref()), ("chrome", None));
    // Written and read again: still there.
    let values = values_of(&chrome, &Map::new());
    assert_eq!(values["spaces"]["a"]["profiles"], json!({ "safari": "work" }));
    let back = to(&lib(Value::Object(values)), json!({ "spaceId": "a", "browser": "safari" }));
    assert_eq!((&*space(&back).browser, space(&back).profile.as_deref()), ("safari", Some("work")));
    assert!(space(&back).profiles.is_empty(), "back in use: not kept beside it");
    // Each browser's its own; the same browser again changes nothing; a profile said (null too) is taken.
    let two = to(&back, json!({ "spaceId": "a", "browser": "chrome", "profile": "Profile 2" }));
    let edge = to(&two, json!({ "spaceId": "a", "browser": "edge" }));
    assert_eq!(space(&to(&edge, json!({ "spaceId": "a", "browser": "chrome" }))).profile.as_deref(), Some("Profile 2"));
    assert_eq!(space(&to(&edge, json!({ "spaceId": "a", "browser": "safari" }))).profile.as_deref(), Some("work"));
    assert_eq!(space(&to(&two, json!({ "spaceId": "a", "browser": "chrome" }))).profile.as_deref(), Some("Profile 2"));
    assert_eq!(space(&to(&two, json!({ "spaceId": "a", "profile": null }))).profile, None);
}

#[test]
fn a_link_rule_taken_back_goes_where_it_was() {
    let rule = |p: &str, order: i32| json!({ "pattern": p, "spaceId": "a", "order": order });
    let s = lib(json!({ "spaces": { "a": { "order": 0 } },
        "airTraffic": { "atc-1": rule("a.test/work", 0), "atc-2": rule("a.test", 1), "atc-3": rule("b.test", 2) } }));
    let gone = after(&s, "removeAirTrafficRule", json!({ "ruleId": "atc-1" }), &[]);
    let undo = json!({ "pattern": "a.test/work", "spaceId": "a", "enabled": false, "at": 0 });
    let back = after(&gone, "addAirTrafficRule", undo, &["back"]);
    let list: Vec<_> = back.air_traffic.iter().map(|r| (&*r.pattern, r.enabled, r.order)).collect();
    assert_eq!(list, [("a.test/work", false, Some(0.0)), ("a.test", true, Some(1.0)), ("b.test", true, Some(2.0))]);
    // Past the end, or none said: the last.
    let last = after(&gone, "addAirTrafficRule", json!({ "pattern": "c.test", "spaceId": "a", "at": 40 }), &["c"]);
    assert_eq!(&*last.air_traffic[2].pattern, "c.test");
}

fn selection_library() -> LibState {
    lib(json!({
        "windows": { "1": { "spaceId": "a" }, "2": { "spaceId": "b" } },
        "spaces": { "a": { "order": 0 }, "b": { "order": 1 } },
        "folders": { "f-read": { "name": "Reading", "spaceId": "a", "open": true },
                     "f-work": { "name": "Work", "spaceId": "b" } },
        "pins": { "p-read": { "spaceId": "a", "url": "https://read.test/", "folderId": "f-read" },
                  "p-later": { "spaceId": "a", "url": "https://later.test/", "folderId": "f-read" } },
        "tabs": {
            "t-1": { "url": "https://a.test/", "spaceId": "a", "order": 1, "lastUsed": 90 },
            "t-2": { "url": "https://b.test/", "spaceId": "a", "order": 2, "lastUsed": 80 },
            "t-3": { "url": "https://c.test/", "spaceId": "a", "order": 3, "lastUsed": 70 },
            "t-4": { "url": "https://a.test/", "spaceId": "a", "order": 4, "lastUsed": 20 },
            "t-5": { "url": "https://read.test/", "spaceId": "a", "order": 5, "pinnedBy": "p-read" },
            "t-6": { "url": "https://work.test/", "spaceId": "b", "order": 8 },
        },
    }))
}

#[test]
fn selection_close_picks_one_survivor_and_keeps_pins() {
    let s = selection_library();
    let payload = json!({ "sourceSpace": "a", "windowId": 1, "selection": [
        { "pinId": "p-read", "tabId": "t-5" }, { "tabId": "t-2" }, { "tabId": "t-1" }
    ]});
    for action in ["closeTab", "unloadTab"] {
        let out = run(&s, action, payload.clone(), &["aaaa", "bbbb"]);
        assert!(out.ok, "{:?}", out.error);
        assert_eq!(out.requests.len(), 3);
        for (r, id) in out.requests.iter().zip(["t-5", "t-2", "t-1"]) {
            assert_eq!(r["item"], id);
            assert_eq!(r["next"], "t-3");
        }
        if action == "closeTab" {
            let count = |name| out.changes.iter().filter(|c| c.collection() == name).count();
            assert_eq!((count("archive"), count("tabs"), count("pins")), (2, 3, 0));
        } else {
            assert!(out.changes.is_empty());
        }
    }
}

#[test]
fn selection_rejects_stale_bindings_splits_and_destinations_atomically() {
    let s = selection_library();
    for (action, patch) in [
        ("closeTab", json!({ "windowId": 2 })),
        ("closeTab", json!({ "selection": [{ "tabId":"t-1" }, { "tabId":"gone" }] })),
        ("closeTab", json!({ "selection": [{ "tabId":"t-1" }, { "tabId":"t-6" }] })),
        ("closeTab", json!({ "selection": [{ "tabId":"t-1" }, { "tabId":"t-1" }] })),
        ("closeTab", json!({ "selection": [{ "pinId":"p-read", "tabId":"t-1" }] })),
        ("closeTab", json!({ "selection": [{ "pinId":"p-later" }, { "tabId":"t-2" }] })),
        ("closeTab", json!({ "selection": [] })),
        ("unpin", json!({ "selection": [{ "pinId":"p-read" }, { "tabId":"t-2" }] })),
        ("moveTabToSpace", json!({ "spaceId": "gone" })),
        ("moveTab", json!({ "nextTo": "t-1", "side": "before" })),
        ("pinTab", json!({ "folderId": "f-work" })),
        ("pinTab", json!({ "beforeId": "gone" })),
        ("createFolder", json!({ "selection": [{ "tabId":"t-1" }, { "tabId":"t-4" }] })),
        ("clearToday", json!({})),
    ] {
        let mut payload =
            json!({ "sourceSpace": "a", "windowId": 1, "selection": [{ "tabId":"t-1" }, { "tabId":"t-2" }] });
        payload.as_object_mut().unwrap().extend(patch.as_object().unwrap().clone());
        let out = run(&s, action, payload, &[]);
        assert!(!out.ok && out.changes.is_empty() && out.requests.is_empty(), "{action} {patch}");
    }
    let split = lib(json!({
        "spaces": { "a": { "order": 0 } },
        "tabs": { "t-1": { "url":"https://a/", "spaceId":"a" }, "t-2": { "url":"https://b/", "spaceId":"a" } },
        "splits": { "spv-a": { "panes":["t-1","t-2"], "spaceId":"a", "axis":"horizontal" } }
    }));
    assert!(!run(&split, "closeTab", json!({"sourceSpace":"a", "selection":[{"tabId":"t-1"}]}), &[]).ok);
    // Beside a split: above its one row, whichever of its panes is named.
    let split = lib(json!({
        "spaces": { "a": { "order": 0 } },
        "tabs": { "t-1": { "url":"https://a/", "spaceId":"a", "order": 1 }, "t-2": { "url":"https://b/", "spaceId":"a", "order": 5 },
                  "t-3": { "url":"https://c/", "spaceId":"a", "order": 2 }, "t-4": { "url":"https://d/", "spaceId":"a", "order": 3 } },
        "splits": { "spv-a": { "panes":["t-1","t-2"], "spaceId":"a", "axis":"horizontal" } }
    }));
    let group =
        json!({ "sourceSpace":"a", "selection":[{"tabId":"t-4"},{"tabId":"t-3"}], "nextTo":"t-1", "side":"before" });
    let out = run(&split, "moveTab", group, &[]);
    assert!(out.ok, "{:?}", out.error);
    let order =
        |id: &str| out.changes.iter().find(|c| c.id() == id).unwrap().to_json()["value"]["order"].as_f64().unwrap();
    assert!(order("t-4") > order("t-3") && order("t-3") > 5., "{:?}", out.changes);
}

#[test]
fn selection_groups_pins_and_loose_tabs_in_sidebar_order() {
    let s = selection_library();
    let group = json!({ "sourceSpace": "a", "windowId": 1, "selection": [
        { "pinId":"p-read", "tabId":"t-5" }, { "tabId":"t-3" }, { "tabId":"t-1" }
    ]});
    let out = run(&s, "createFolder", group, &["group", "first", "second"]);
    assert!(out.ok, "{:?}", out.error);
    let value = |id| out.changes.iter().find(|c| c.id() == id).unwrap().to_json()["value"].clone();
    assert_eq!(out.result, "f-group");
    for (i, id) in ["p-read", "p-first", "p-second"].iter().enumerate() {
        let pin = value(*id);
        assert_eq!(pin["folderId"], "f-group");
        assert_eq!(pin["pos"], i);
    }
    assert_eq!(value("t-3")["pinnedBy"], "p-first");
    assert_eq!(value("t-1")["pinnedBy"], "p-second");
    let loose = json!({ "sourceSpace":"a", "windowId": 1, "selection":[{"tabId":"t-2"},{"tabId":"t-1"}],
        "folderId":"f-read", "beforeId":"p-later" });
    let bound = run(&s, "pinTab", loose, &["first", "second"]);
    assert!(bound.ok, "{:?}", bound.error);
    let pin = |id| bound.changes.iter().find(|c| c.id() == id).unwrap().to_json()["value"].clone();
    assert_eq!(pin("p-first")["folderId"], "f-read");
    assert_eq!(pin("p-second")["pos"].as_i64(), pin("p-first")["pos"].as_i64().map(|n| n + 1));
    assert_eq!(pin("p-later")["pos"].as_i64(), pin("p-second")["pos"].as_i64().map(|n| n + 1));
}

#[test]
fn selection_preserves_display_order_for_moves_split_and_nested_folder() {
    let s = selection_library();
    let mut p = json!({ "sourceSpace": "a", "windowId": 1, "selection": [{ "tabId":"t-2" }, { "tabId":"t-1" }],
        "spaceId":"b", "nextTo":"t-3", "side":"before" });
    for action in ["moveTab", "moveTabToSpace"] {
        let out = run(&s, action, p.clone(), &[]);
        assert!(out.ok, "{:?}", out.error);
        let value = |id| {
            out.changes.iter().find(|c| c.collection() == "tabs" && c.id() == id).unwrap().to_json()["value"].clone()
        };
        assert!(value("t-2")["order"].as_f64() > value("t-1")["order"].as_f64());
        if action == "moveTab" {
            assert!(value("t-1")["order"].as_f64().unwrap() > 3.);
            assert!(value("t-2")["order"].as_f64().unwrap() < 4.);
        } else {
            assert_eq!(value("t-1")["spaceId"], "b");
            assert!(value("t-1")["order"].as_f64().unwrap() > 8.);
        }
    }
    p["spaceId"] = json!("a");
    let out = run(&s, "createSplit", p.clone(), &["xxxx"]);
    assert!(out.ok, "{:?}", out.error);
    assert_eq!(out.requests[0]["panes"][0]["item"], "t-2");
    assert_eq!(out.requests[0]["panes"][1]["item"], "t-1");
    p["selection"] = json!([{ "pinId": "p-later" }, { "pinId": "p-read", "tabId": "t-5" }]);
    let out = run(&s, "unpin", p.clone(), &[]);
    assert!(out.ok && out.requests.len() == 2);
    let out = run(&s, "createFolder", p, &["nest"]);
    assert_eq!(out.result, "f-nest");
    let value = |id| out.changes.iter().find(|c| c.id() == id).unwrap().to_json()["value"].clone();
    assert_eq!(value("f-nest")["parentId"], "f-read");
    assert_eq!(value("p-read")["folderId"], "f-nest");
    assert_eq!(value("p-later")["pos"], 0);
    assert_eq!(value("p-read")["pos"], 1);
}

#[test]
fn a_split_moves_as_the_one_row_it_is_and_separates_whole() {
    // t-2 | t-4 split: one row in t-4's place (the newest). The list: t-5, [t-4 t-2], t-3, t-1.
    let s = lib(json!({
        "spaces": { "a": { "order": 0 }, "b": { "order": 1 } }, "windows": { "1": { "spaceId": "a" } },
        "tabs": {
            "t-1": { "url": "https://a.com/", "spaceId": "a", "order": 1, "lastUsed": 1 },
            "t-2": { "url": "https://b.com/", "spaceId": "a", "order": 2, "lastUsed": 2 },
            "t-3": { "url": "https://c.com/", "spaceId": "a", "order": 3, "lastUsed": 3 },
            "t-4": { "url": "https://d.com/", "spaceId": "a", "order": 4, "lastUsed": 4 },
            "t-5": { "url": "https://e.com/", "spaceId": "a", "order": 5, "lastUsed": 5 },
            "t-6": { "url": "https://f.com/", "spaceId": "b", "order": 9, "lastUsed": 6 },
        },
        "splits": { "spv-x": { "panes": ["t-2", "t-4"], "spaceId": "a", "axis": "horizontal", "ratios": [0.7, 0.3] } },
    }));
    let order = |out: &Outcome, id: &str, was: f64| {
        let change = out.changes.iter().find(|c| c.collection() == "tabs" && c.id() == id);
        change.map_or(was, |c| c.to_json()["value"]["order"].as_f64().unwrap())
    };
    let list = |out: &Outcome| {
        let mut ids: Vec<_> = (1..=5).map(|n| (order(out, &format!("t-{n}"), f64::from(n)), n)).collect();
        ids.sort_by(|a, b| b.0.total_cmp(&a.0));
        ids.iter().map(|x| x.1).collect::<Vec<_>>()
    };
    let moved = |tab: &str, next: &str, side: &str| {
        let out = run(&s, "moveTab", json!({ "tabId": tab, "nextTo": next, "side": side, "windowId": 1 }), &[]);
        assert!(out.ok, "{:?}", out.error);
        out
    };
    // Its row dragged below t-1 (by either pane): both there, newest first, the split as it was.
    for by in ["t-2", "t-4"] {
        let out = moved(by, "t-1", "after");
        assert_eq!((list(&out), &out.result), (vec![5, 3, 1, 4, 2], &json!(true)));
        assert!(!out.changes.iter().any(|c| c.collection() == "splits"));
    }
    assert_eq!(list(&moved("t-2", "t-5", "before")), [4, 2, 5, 3, 1]);
    // Beside itself: nothing moves.
    assert_eq!(moved("t-2", "t-4", "after").result, json!(false));
    // A tab beside its row, whichever pane is named: beside the row's place.
    assert_eq!(list(&moved("t-1", "t-2", "before")), [5, 1, 4, 3, 2]);
    assert_eq!(list(&moved("t-1", "t-2", "after")), [5, 4, 1, 3, 2]);
    // To another space: the whole split, on top there, its panes in order.
    let out = run(&s, "moveTabToSpace", json!({ "tabId": "t-2", "spaceId": "b" }), &[]);
    assert!(out.ok, "{:?}", out.error);
    let value = |of: &str, id: &str| {
        out.changes.iter().find(|c| c.collection() == of && c.id() == id).unwrap().to_json()["value"].clone()
    };
    assert_eq!((&value("tabs", "t-2")["spaceId"], &value("tabs", "t-4")["spaceId"]), (&json!("b"), &json!("b")));
    assert_eq!(
        (&value("splits", "spv-x")["spaceId"], &value("splits", "spv-x")["panes"]),
        (&json!("b"), &json!(["t-2", "t-4"]))
    );
    assert!(order(&out, "t-4", 0.) > order(&out, "t-2", 0.) && order(&out, "t-2", 0.) > 9.);
    // Separate All Tabs: of three panes, none left in a split, the one pressed shown; Separate: the two others stay one.
    let three = lib(json!({
        "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } },
        "tabs": { "t-1": { "url": "https://a.com/", "spaceId": "a", "order": 1 }, "t-2": { "url": "https://b.com/", "spaceId": "a", "order": 2 },
                  "t-3": { "url": "https://c.com/", "spaceId": "a", "order": 3 } },
        "splits": { "spv-x": { "panes": ["t-1", "t-2", "t-3"], "spaceId": "a", "axis": "horizontal" } },
    }));
    for all in [true, false] {
        let out = run(&three, "breakOutSplit", json!({ "tabId": "t-2", "all": all, "windowId": 1 }), &[]);
        assert_eq!(
            (out.requests.len(), &out.requests[0]["type"], &out.requests[0]["item"]),
            (1, &json!("activateTab"), &json!("t-2"))
        );
        let split = out.changes.iter().find(|c| c.collection() == "splits").unwrap().to_json()["value"].clone();
        assert_eq!(split["panes"], if all { Value::Null } else { json!(["t-1", "t-3"]) }, "{split}");
    }
    // Close Split Pane (2027-01-02): the page out of the split, its tab kept, the rest shown; of two, the other one alone.
    // In a split the window doesn't show (`behind`) nothing is shown for it.
    let out = run(&three, "removeFromSplit", json!({ "tabId": "t-2", "windowId": 1 }), &[]);
    assert_eq!((&out.requests[0]["type"], &out.requests[0]["item"]), (&json!("showSplit"), &json!("t-3")));
    assert!(out.changes.iter().all(|c| c.collection() != "archive" && !matches!(c, Change::Deleted { .. })));
    let two = lib(json!({
        "spaces": { "a": { "order": 0 } }, "windows": { "1": { "spaceId": "a" } },
        "tabs": { "t-1": { "url": "https://a.com/", "spaceId": "a", "order": 1 }, "t-2": { "url": "https://b.com/", "spaceId": "a", "order": 2 } },
        "splits": { "spv-x": { "panes": ["t-1", "t-2"], "spaceId": "a", "axis": "horizontal" } },
    }));
    for behind in [false, true] {
        let out = run(&two, "removeFromSplit", json!({ "tabId": "t-2", "windowId": 1, "behind": behind }), &[]);
        let asked: Vec<_> = out.requests.iter().map(|r| (r["type"].clone(), r["item"].clone())).collect();
        assert_eq!(asked, if behind { vec![] } else { vec![(json!("activateTab"), json!("t-1"))] });
        let gone = |c: &str| out.changes.iter().any(|x| x.collection() == c && matches!(x, Change::Deleted { .. }));
        assert!(gone("splits") && !gone("tabs"), "the split gone, both tabs kept");
    }
}

/// Space `a` (window 1 shows it) with a pin open and one that isn't, a favorite that isn't open and three tabs, `t-one`
/// in front; space `b` empty.
fn dragged_library() -> LibState {
    lib(json!({
        "windows": { "1": { "spaceId": "a" } },
        "spaces": { "a": { "order": 0 }, "b": { "order": 1 } },
        "pins": { "p-open": { "spaceId": "a", "url": "https://open.test/", "pos": 0 },
                  "p-shut": { "spaceId": "a", "url": "https://shut.test/", "customTitle": "Mine", "pos": 1 } },
        "favorites": { "fav-x": { "scope": "global", "url": "https://fav.test/", "title": "Fav", "pos": 0 } },
        "tabs": {
            "t-one": { "url": "https://one.test/", "spaceId": "a", "order": 3, "lastUsed": 90, "selected": true },
            "t-two": { "url": "https://two.test/", "spaceId": "a", "order": 2, "lastUsed": 80 },
            "t-six": { "url": "https://six.test/", "spaceId": "a", "order": 1, "lastUsed": 0 },
            "t-pin": { "url": "https://open.test/", "spaceId": "a", "order": 0, "lastUsed": 10, "pinnedBy": "p-open" },
        },
    }))
}

/// A space's tabs that are no pin's, as its list shows them (newest first).
fn listed(s: &LibState, space: &str) -> Vec<String> {
    let mut rows: Vec<_> = s.kept.values().filter(|k| *k.space_id == *space && k.pinned_by.is_none()).collect();
    rows.sort_by(|a, b| b.order.total_cmp(&a.order));
    rows.iter().map(|k| k.id.to_string()).collect()
}

fn asked(out: &Outcome) -> Vec<(String, Value, Value)> {
    let of = |r: &Request| (r["type"].as_str().unwrap().to_owned(), r["spaceId"].clone(), r["item"].clone());
    out.requests.iter().map(of).collect()
}

#[test]
fn the_front_tab_moved_to_another_space_leaves_the_window_at_the_next_one() {
    let s = dragged_library();
    let to_b = |tab: &str| json!({ "windowId": 1, "tabId": tab, "spaceId": "b" });
    let next = [("setSpace".to_owned(), json!("a"), json!("t-two"))];
    assert_eq!(asked(&run(&s, "moveTabToSpace", to_b("t-one"), &[])), next);
    // Several with the front one, and a pin with them: pinned there, the tabs among its tabs.
    let rows = json!([{ "pinId": "p-shut" }, { "tabId": "t-one" }, { "tabId": "t-six" }]);
    let group = json!({ "windowId": 1, "sourceSpace": "a", "selection": rows, "spaceId": "b" });
    let out = run(&s, "moveTabToSpace", group.clone(), &[]);
    assert_eq!(asked(&out), next, "{:?}", out.error);
    let then = after(&s, "moveTabToSpace", group, &[]);
    assert_eq!(listed(&then, "b"), ["t-one", "t-six"]);
    assert_eq!(*then.pins.iter().find(|p| *p.id == *"p-shut").unwrap().space_id, *"b");
    // Another than the front one, or no window named (a link sent elsewhere): nothing shown.
    assert!(asked(&run(&s, "moveTabToSpace", to_b("t-two"), &[])).is_empty());
    assert!(asked(&run(&s, "moveTabToSpace", json!({ "tabId": "t-one", "spaceId": "b" }), &[])).is_empty());
    // The pin in front.
    let s = after(&s, "openPin", json!({ "windowId": 1, "pinId": "p-open" }), &[]);
    let out = run(&s, "moveToSpace", json!({ "windowId": 1, "pinId": "p-open", "spaceId": "b" }), &[]);
    assert_eq!(asked(&out), [("setSpace".into(), json!("a"), json!("t-one"))]);
}

#[test]
fn the_only_tab_moved_to_another_space_takes_the_window_along() {
    let s = lib(json!({
        "windows": { "1": { "spaceId": "a" } },
        "spaces": { "a": { "order": 0 }, "b": { "order": 1 } },
        "tabs": { "t-1": { "url": "https://one.test/", "spaceId": "a", "order": 3, "lastUsed": 90 } },
    }));
    let payload = json!({ "windowId": 1, "tabId": "t-1", "spaceId": "b" });
    let out = run(&s, "moveTabToSpace", payload.clone(), &[]);
    assert_eq!(asked(&out), [("activateTab".into(), json!("b"), json!("t-1"))]);
    assert_eq!(&**after(&s, "moveTabToSpace", payload, &[]).windows.get("1").unwrap(), "b");
}

#[test]
fn a_pin_or_favorite_dropped_between_two_tabs_lands_there() {
    let s = dragged_library();
    let at = json!({ "windowId": 1, "keep": true, "nextTo": "t-two", "side": "after" });
    let with = |more: Value| {
        let mut p = at.clone();
        p.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        p
    };
    for (action, row, tab) in [
        ("unpin", json!({ "pinId": "p-open" }), "t-pin"),
        ("unpin", json!({ "pinId": "p-shut" }), "t-fresh"),
        ("removeFavorite", json!({ "favoriteId": "fav-x" }), "t-fresh"),
    ] {
        let next = after(&s, action, with(row), &["fresh"]);
        assert_eq!(listed(&next, "a"), ["t-one", "t-two", tab, "t-six"], "{action} {tab}");
    }
    // Two pins, and a pin with a tab: together, in the order they had.
    for (rows, there) in [
        (
            json!([{ "pinId": "p-open", "tabId": "t-pin" }, { "pinId": "p-shut" }]),
            vec!["t-one", "t-two", "t-pin", "t-fresh", "t-six"],
        ),
        (json!([{ "pinId": "p-shut" }, { "tabId": "t-one" }]), vec!["t-two", "t-fresh", "t-one", "t-six"]),
    ] {
        let payload = with(json!({ "sourceSpace": "a", "selection": rows }));
        let out = run(&s, "unpin", payload.clone(), &["fresh"]);
        assert!(out.ok, "{:?}", out.error);
        assert_eq!(listed(&after(&s, "unpin", payload, &["fresh"]), "a"), there);
    }
}

#[test]
fn several_rows_dropped_on_the_favorites_are_favorites_in_their_order() {
    let s = dragged_library();
    let rows = json!([{ "pinId": "p-shut" }, { "tabId": "t-two" }, { "tabId": "t-one" }]);
    let payload = json!({ "windowId": 1, "sourceSpace": "a", "selection": rows, "beforeId": "fav-x" });
    let next = after(&s, "addFavorite", payload, &["first", "second", "third"]);
    let mut favorites: Vec<_> = next.favorites.iter().collect();
    favorites.sort_by(|a, b| a.pos.unwrap().total_cmp(&b.pos.unwrap()));
    let urls: Vec<&str> = favorites.iter().map(|f| &*f.url).collect();
    assert_eq!(urls, ["https://shut.test/", "https://two.test/", "https://one.test/", "https://fav.test/"]);
    assert!(next.pins.iter().all(|p| *p.id != *"p-shut"));
    // Every one there already: refused, so the page can say so.
    let again = json!({ "windowId": 1, "sourceSpace": "a", "selection": [{ "tabId": "t-two" }] });
    assert!(!run(&next, "addFavorite", again, &["last"]).ok);
}

#[test]
fn a_pin_or_favorite_in_a_split_is_the_same_open_or_not() {
    let s = dragged_library();
    let split = |p: Value| after(&s, "newTab", p, &["fresh", "split"]);
    for (pin, tab) in [("p-open", "t-pin"), ("p-shut", "t-fresh")] {
        let next = split(json!({ "windowId": 1, "split": true, "pinId": pin }));
        assert_eq!(next.splits[0].panes.iter().map(|p| &**p).collect::<Vec<_>>(), ["t-one", tab]);
        assert!(next.pins.iter().all(|p| *p.id != *pin), "{pin} left the pinned area");
        let k = next.kept.get(tab).unwrap();
        assert_eq!((k.pinned_by.as_deref(), k.custom_title.as_deref()), (None, (pin == "p-shut").then_some("Mine")));
    }
    // A favorite stays one, its page the split's. Dropped at a side of a pane: there.
    let next = split(json!({ "windowId": 1, "split": true, "favoriteId": "fav-x", "nextTo": "t-two", "at": 0 }));
    assert_eq!(next.splits[0].panes.iter().map(|p| &**p).collect::<Vec<_>>(), ["t-fresh", "t-two"]);
    assert_eq!(next.kept.get("t-fresh").unwrap().favorite_id.as_deref(), Some("fav-x"));
    assert_eq!(next.favorites.len(), 1);
}
