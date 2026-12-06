// picks.rs: the items the library's actions pick (a space's front, the one after a close, a split's partner), and the
// state's `picks` and `splitLimits` the page reads them from instead of guessing them.

use serde_json::{Value, json};

use super::*;
use crate::library::actions::{Env, perform};
use crate::library::js::CodePointOrder;
use crate::library::state::state_of;

fn lib(v: Value) -> LibState {
    state_of(v.as_object().unwrap(), &CodePointOrder)
}

fn id(k: Option<&Rc<Item>>) -> Option<&str> {
    k.map(|k| &*k.id)
}

/// Two spaces; in `a` two items used at the same time, the selected one with the later id (the tie the page's old copy
/// broke by the order it saw them), one used before, a split of two; one item in `b`.
fn tied() -> LibState {
    lib(json!({
        "spaces": { "a": { "name": "A", "order": 0 }, "b": { "name": "B", "order": 1 } },
        "tabs": {
            "t-a": { "url": "https://a/", "spaceId": "a", "lastUsed": 50, "selected": false },
            "t-b": { "url": "https://b/", "spaceId": "a", "lastUsed": 50, "selected": true },
            "t-c": { "url": "https://c/", "spaceId": "a", "lastUsed": 40 },
            "t-d": { "url": "https://d/", "spaceId": "a", "lastUsed": 10 },
            "t-e": { "url": "https://e/", "spaceId": "a", "lastUsed": 20 },
            "t-x": { "url": "https://x/", "spaceId": "b", "lastUsed": 99 },
        },
        "splits": { "sp-1": { "spaceId": "a", "panes": ["t-d", "t-e"], "ratios": [0.5, 0.5] } },
    }))
}

#[test]
fn the_items_picked() {
    let s = tied();
    let c = &CodePointOrder;
    assert_eq!(id(space_front(&s, "a", c)), Some("t-b"), "a tie of times: the selected one");
    assert_eq!(id(space_front(&s, "b", c)), Some("t-x"));
    assert_eq!(id(space_front(&s, "none", c)), None);
    let k = |x: &str| s.kept.get(x).unwrap().clone();
    assert_eq!(id(split_partner(&s, &k("t-b"), c)), Some("t-a"), "the front one's: the next used");
    assert_eq!(id(split_partner(&s, &k("t-c"), c)), Some("t-b"), "another's: the front one");
    assert_eq!(id(split_partner(&s, &k("t-x"), c)), None, "alone in its space: none");
    assert_eq!(id(after_close(&s, &k("t-b"), c)), Some("t-a"));
    assert_eq!(id(after_close(&s, &k("t-d"), c)), Some("t-e"), "a split's pane: its split's next pane");
    assert_eq!(id(after_close(&s, &k("t-e"), c)), Some("t-d"), "the last pane: the one before it");
    assert_eq!(split_next(&s, "t-c"), None, "no pane");
}

#[test]
fn a_use_until_written_never_changes_what_the_picks_choose() {
    // (Auto-archive's `usedAt`, session/archive.rs: `t-c`, `t-d` and `t-x` out of use after `t-b` was picked; the
    // picks read the last pick, `lastUsed`, never `usedUntil`.)
    let mut s = tied();
    for id in ["t-c", "t-d", "t-x"] {
        let out = perform(&s, "updateItem", &json!({ "tabId": id, "usedAt": 900 }), Env::default(), &CodePointOrder);
        assert!(out.ok);
        let mut all = crate::library::values::values_of(&s, &serde_json::Map::new());
        for c in &out.changes {
            let j = c.to_json();
            all.entry(c.collection()).or_insert_with(|| json!({}))[c.id()] = j["value"].clone();
        }
        s = state_of(&all, &CodePointOrder);
    }
    assert_eq!(s.kept.get("t-c").unwrap().used_until, Some(900.0));
    let c = &CodePointOrder;
    let k = |x: &str| s.kept.get(x).unwrap().clone();
    assert_eq!(id(space_front(&s, "a", c)), Some("t-b"));
    assert_eq!(id(split_partner(&s, &k("t-b"), c)), Some("t-a"), "the next picked, not the last out of use");
    assert_eq!(id(split_partner(&s, &k("t-c"), c)), Some("t-b"));
    assert_eq!(id(after_close(&s, &k("t-b"), c)), Some("t-a"));
    assert_eq!(id(after_close(&s, &k("t-a"), c)), Some("t-b"));
}

#[test]
fn the_actions_pick_the_same() {
    let s = tied();
    let env = || Env { now: 5000.0, ids: vec!["q".into()] };
    let c = &CodePointOrder;
    let shown = perform(&s, "setSpace", &json!({ "windowId": 1, "spaceId": "a" }), env(), c);
    assert_eq!(shown.requests[0]["item"], "t-b");
    for (closed, next) in [("t-b", "t-a"), ("t-d", "t-e"), ("t-c", "t-b")] {
        let out = perform(&s, "closeTab", &json!({ "windowId": 1, "tabId": closed }), env(), c);
        assert_eq!(out.requests[0]["next"], next, "{closed} closed");
    }
    let added = perform(&s, "addToSplit", &json!({ "windowId": 1, "tabId": "t-c" }), env(), c);
    assert_eq!(added.requests[0]["panes"].as_array().map(|p| p.len()), Some(2), "a new split: {added:?}");
    assert_eq!(added.requests[0]["panes"][0]["item"], "t-b", "made with the front one");
}

#[test]
fn the_state_says_them() {
    let s = tied();
    let v: Value = serde_json::from_str(&format!("{{{}}}", text(&s, &CodePointOrder))).unwrap();
    assert_eq!(v["picks"]["spaces"], json!({ "a": "t-b", "b": "t-x" }));
    assert_eq!(
        v["picks"]["afterClose"],
        json!({ "t-a": "t-b", "t-b": "t-a", "t-c": "t-b", "t-d": "t-e", "t-e": "t-d" }),
        "t-x, alone: none"
    );
    assert_eq!(
        v["picks"]["splitWith"],
        json!({ "t-a": "t-b", "t-b": "t-a", "t-c": "t-b", "t-d": "t-b", "t-e": "t-b" })
    );
    assert_eq!(v["splitLimits"], json!({ "paneLeast": { "width": 220, "height": 220 }, "maxPanes": 16 }));
    assert_eq!(v["splitLimits"]["paneLeast"]["width"], PANE_LEAST.width, "the session's own least");
    assert_eq!(v["splitLimits"]["maxPanes"], MAX_SPLIT_PANES);
    let empty: Value = serde_json::from_str(&format!("{{{}}}", text(&LibState::default(), &CodePointOrder))).unwrap();
    assert_eq!(empty["picks"], json!({ "spaces": {}, "afterClose": {}, "splitWith": {} }));
}

/// A space with a Favorite's item and a pin's item used last, an unbound item at another pin's address, a new-tab page,
/// and its tab-list rows (`rows`, used before them all).
fn bound_first(rows: Value) -> LibState {
    let mut tabs = json!({
        "t-fav": { "url": "https://f/", "spaceId": "a", "lastUsed": 90, "favoriteId": "fav-1" },
        "t-pin": { "url": "https://p/", "spaceId": "a", "lastUsed": 80, "pinnedBy": "p-1" },
        "t-url": { "url": "https://q/#top", "spaceId": "a", "lastUsed": 70 },
        "t-new": { "url": "safari-web-extension://ABC/newtab/newtab.html", "spaceId": "a", "lastUsed": 60 },
        "t-x": { "url": "https://x/", "spaceId": "b", "lastUsed": 99 },
    });
    for (k, v) in rows.as_object().unwrap() {
        tabs[k] = v.clone();
    }
    lib(json!({
        "spaces": { "a": { "name": "A", "order": 0 }, "b": { "name": "B", "order": 1 } },
        "pins": {
            "p-1": { "spaceId": "a", "url": "https://p/", "title": "P" },
            "p-2": { "spaceId": "a", "url": "https://q", "title": "Q" },
        },
        "favorites": { "fav-1": { "url": "https://f/", "title": "F", "pos": 0 } },
        "tabs": tabs,
    }))
}

#[test]
fn the_rows_of_the_tab_list() {
    let s = bound_first(json!({
        "t-row": { "url": "https://r/", "spaceId": "a", "lastUsed": 10 },
        "t-stale": { "url": "https://p/", "spaceId": "a", "lastUsed": 5, "pinnedBy": "p-gone" },
        "t-other": { "url": "https://o/", "spaceId": "a", "lastUsed": 4 },
        "t-set": { "url": "safari-web-extension://ABC/newtab/newtab.html#settings", "spaceId": "a", "lastUsed": 3 },
    }));
    let row = |x: &str| is_tab_row(&s, s.kept.get(x).unwrap());
    assert!(!row("t-fav"), "a favorite's");
    assert!(!row("t-pin"), "a pin's");
    assert!(!row("t-url"), "at a pin's address (the sidebar shows it as the pin)");
    assert!(!row("t-new"), "a new-tab page");
    assert!(row("t-row") && row("t-other") && row("t-x"));
    assert!(row("t-stale"), "bound to a pin no longer there: a row, as the sidebar draws it");
    assert!(row("t-set"), "the launcher's Settings");
    for (url, placeholder) in [
        ("chrome://newtab/", true),
        ("CHROME://NEWTAB", true),
        ("chrome-extension://abc/newtab/newtab.html?x=1#launcher", true),
        ("safari-web-extension://ABC/newtab/newtab.html#settings", false),
        ("safari-web-extension://ABC/newtab/newtab.html#other", false),
        ("safari-web-extension://ABC/newtab/other.html", false),
        ("-extension://ABC/newtab/newtab.html", false),
        ("https://newtab/newtab.html", false),
    ] {
        assert_eq!(is_placeholder_page(url), placeholder, "{url}");
    }
}

#[test]
fn a_space_with_no_tab_left_shows_its_empty_page_not_a_pin_or_favorite() {
    let c = &CodePointOrder;
    // Two rows: the one closed first goes to the item used last, a Favorite's.
    let s = bound_first(json!({
        "t-one": { "url": "https://1/", "spaceId": "a", "lastUsed": 20 },
        "t-two": { "url": "https://2/", "spaceId": "a", "lastUsed": 10 },
    }));
    let k = |x: &str| s.kept.get(x).unwrap().clone();
    assert_eq!(id(after_close(&s, &k("t-one"), c)), Some("t-fav"), "a row left: the item used last");
    assert_eq!(id(after_close(&s, &k("t-fav"), c)), Some("t-pin"), "a favorite closed with rows left");
    // The last row: none, the space's empty page.
    let s = bound_first(json!({ "t-one": { "url": "https://1/", "spaceId": "a", "lastUsed": 20 } }));
    let k = |x: &str| s.kept.get(x).unwrap().clone();
    assert_eq!(id(after_close(&s, &k("t-one"), c)), None, "the last tab");
    assert_eq!(id(after_close(&s, &k("t-fav"), c)), Some("t-pin"), "a favorite closed, t-one still a row");
    let env = || Env { now: 5000.0, ids: vec!["q".into()] };
    let closed = perform(&s, "closeTab", &json!({ "windowId": 1, "tabId": "t-one" }), env(), c);
    assert_eq!(closed.requests[0]["next"], Value::Null, "{closed:?}");
    let unloaded = perform(&s, "unloadTab", &json!({ "windowId": 1, "tabId": "t-one" }), env(), c);
    assert_eq!(unloaded.requests[0]["next"], Value::Null, "{unloaded:?}");
    let v: Value = serde_json::from_str(&format!("{{{}}}", text(&s, c))).unwrap();
    assert_eq!(v["picks"]["afterClose"].get("t-one"), None, "the page draws none ahead");
    assert_eq!(v["picks"]["afterClose"]["t-fav"], "t-pin");
    // No row at all: closing a pin's item shows the empty page too.
    let s = bound_first(json!({}));
    assert_eq!(id(after_close(&s, s.kept.get("t-pin").unwrap(), c)), None);
    // A split's pane still goes to its split's next pane, rows or none.
    let mut v = json!({
        "spaces": { "a": { "name": "A", "order": 0 } },
        "favorites": { "fav-1": { "url": "https://f/", "title": "F", "pos": 0 } },
        "tabs": {
            "t-fav": { "url": "https://f/", "spaceId": "a", "lastUsed": 90, "favoriteId": "fav-1" },
            "t-l": { "url": "https://l/", "spaceId": "a", "lastUsed": 20 },
            "t-r": { "url": "https://r/", "spaceId": "a", "lastUsed": 10 },
        },
    });
    v["splits"] = json!({ "sp": { "spaceId": "a", "panes": ["t-l", "t-r"] } });
    let s = lib(v);
    assert_eq!(id(after_close(&s, s.kept.get("t-l").unwrap(), c)), Some("t-r"));
}

/// Every item's picks as the state says them are what the actions' own functions answer (the state's are made a space
/// at a time), over states with ties of times and of the selected one.
#[test]
fn the_state_agrees_with_the_functions() {
    let c = &CodePointOrder;
    let mut seed: u64 = 7;
    let mut next = |n: u64| {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        (seed >> 33) % n
    };
    for _ in 0..200 {
        let mut tabs = serde_json::Map::new();
        let count = 1 + next(9);
        for i in 0..count {
            let space = ["a", "b"][next(2) as usize];
            let (used, selected) = (next(3), next(3) == 0);
            let mut item =
                json!({ "url": format!("https://{}/", next(6)), "spaceId": space, "lastUsed": used, "selected": selected });
            match next(5) {
                0 => item["pinnedBy"] = json!("p-1"),
                1 => item["favoriteId"] = json!("fav-1"),
                _ => {}
            }
            tabs.insert(format!("t-{}{i}", next(20)), item);
        }
        let ids: Vec<String> = tabs.keys().cloned().collect();
        let splits = if ids.len() >= 3 {
            json!({ "sp": { "spaceId": "a", "panes": [ids[0], ids[1], ids[2]] } })
        } else {
            json!({})
        };
        let s = lib(
            json!({ "spaces": { "a": { "name": "A", "order": 0 }, "b": { "name": "B", "order": 1 } }, "tabs": tabs, "splits": splits,
                "pins": { "p-1": { "spaceId": "a", "url": "https://0/", "title": "P" } },
                "favorites": { "fav-1": { "url": "https://1/", "title": "F", "pos": 0 } } }),
        );
        let v: Value = serde_json::from_str(&format!("{{{}}}", text(&s, c))).unwrap();
        for sp in ["a", "b"] {
            assert_eq!(v["picks"]["spaces"].get(sp).and_then(Value::as_str), id(space_front(&s, sp, c)));
        }
        for k in s.kept.values() {
            assert_eq!(
                v["picks"]["afterClose"].get(&*k.id).and_then(Value::as_str),
                id(after_close(&s, k, c)),
                "{s:?}"
            );
            assert_eq!(
                v["picks"]["splitWith"].get(&*k.id).and_then(Value::as_str),
                id(split_partner(&s, k, c)),
                "{s:?}"
            );
        }
    }
}

/// What the picks cost a revision (once per edit of the library, kept with its snapshot): ignored, `cargo test --release
/// -p margin-core picks_cost -- --ignored --nocapture`.
#[test]
#[ignore]
fn picks_cost() {
    let mut tabs = serde_json::Map::new();
    let spaces: serde_json::Map<String, Value> =
        (0..10).map(|i| (format!("s{i}"), json!({ "name": format!("S{i}"), "order": i }))).collect();
    for i in 0..1000 {
        let item =
            json!({ "url": format!("https://{i}.example/"), "spaceId": format!("s{}", i % 10), "lastUsed": i % 37 });
        tabs.insert(format!("t-{i:04}"), item);
    }
    let s = lib(json!({ "spaces": spaces, "tabs": tabs }));
    let runs = 200;
    let at = std::time::Instant::now();
    let mut len = 0;
    for _ in 0..runs {
        len = text(&s, &CodePointOrder).len();
    }
    eprintln!("picks of 1000 items in 10 spaces: {:?} each, {len} bytes", at.elapsed() / runs);
}
