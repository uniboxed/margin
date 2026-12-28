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
    assert_eq!(empty["picks"], json!({ "spaces": {}, "afterClear": {}, "afterClose": {}, "splitWith": {} }));
}

#[test]
fn a_whole_split_closes_every_pane_and_shows_the_space_s_item_used_last_but_them() {
    let c = &CodePointOrder;
    let env = || Env { now: 5000.0, ids: vec!["q1".into(), "q2".into(), "q3".into(), "q4".into()] };
    let values = |rows: Value| {
        let mut tabs = json!({
            "t-l": { "url": "https://l/", "spaceId": "a", "lastUsed": 30 },
            "t-r": { "url": "https://r/", "spaceId": "a", "lastUsed": 20 },
            "t-fav": { "url": "https://f/", "spaceId": "a", "lastUsed": 90, "favoriteId": "fav-1" },
        });
        for (k, v) in rows.as_object().unwrap() {
            tabs[k] = v.clone();
        }
        lib(json!({
            "spaces": { "a": { "name": "A", "order": 0 } },
            "favorites": { "fav-1": { "url": "https://f/", "title": "F", "pos": 0 } },
            "tabs": tabs,
            "splits": { "sp": { "spaceId": "a", "panes": ["t-l", "t-r"] } },
        }))
    };
    // Another tab left: the item used last but the panes (a Favorite's, as after any close).
    let s = values(json!({ "t-o": { "url": "https://o/", "spaceId": "a", "lastUsed": 10 } }));
    let out = perform(&s, "closeTab", &json!({ "windowId": 1, "tabId": "t-r", "split": true }), env(), c);
    assert!(out.ok, "{out:?}");
    let asked: Vec<(&str, &Value, Option<&Value>, Option<&Value>)> = out
        .requests
        .iter()
        .map(|r| (r["item"].as_str().unwrap(), &r["next"], r.get("whole"), r.get("along")))
        .collect();
    assert_eq!(
        asked,
        [("t-r", &json!("t-fav"), Some(&json!(true)), None), ("t-l", &Value::Null, None, Some(&json!("t-r"))),],
        "the pane in front first"
    );
    let deleted = |id: &str| out.changes.iter().any(|ch| ch.id() == id && ch.to_json().get("deleted").is_some());
    assert!(deleted("t-l") && deleted("t-r") && deleted("sp"), "both panes and the split gone: {:?}", out.changes);
    // The split the space's last tab: its Favorite (or pin) used last, as after any close.
    let s = values(json!({}));
    let out = perform(&s, "closeTab", &json!({ "windowId": 1, "tabId": "t-l", "split": true }), env(), c);
    assert_eq!((out.requests.len(), &out.requests[0]["next"]), (2, &json!("t-fav")), "{out:?}");
    // Nothing else in the space: none, its empty page.
    let alone = lib(json!({
        "spaces": { "a": { "name": "A", "order": 0 } },
        "tabs": {
            "t-l": { "url": "https://l/", "spaceId": "a", "lastUsed": 30 },
            "t-r": { "url": "https://r/", "spaceId": "a", "lastUsed": 20 },
        },
        "splits": { "sp": { "spaceId": "a", "panes": ["t-l", "t-r"] } },
    }));
    let out = perform(&alone, "closeTab", &json!({ "windowId": 1, "tabId": "t-l", "split": true }), env(), c);
    assert_eq!((out.requests.len(), &out.requests[0]["next"]), (2, &Value::Null), "{out:?}");
    // Without `split`: the pane alone, its split's next pane shown (the sidebar's pane close, closeSplitPane).
    let out = perform(&s, "closeTab", &json!({ "windowId": 1, "tabId": "t-l" }), env(), c);
    assert_eq!((out.requests.len(), &out.requests[0]["next"]), (1, &json!("t-r")));
    // Not a pane: as any close.
    let out = perform(&s, "closeTab", &json!({ "windowId": 1, "tabId": "t-fav", "split": true }), env(), c);
    assert_eq!(out.requests.len(), 1);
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
            let item =
                json!({ "url": format!("https://{i}/"), "spaceId": space, "lastUsed": used, "selected": selected });
            tabs.insert(format!("t-{}{i}", next(20)), item);
        }
        let ids: Vec<String> = tabs.keys().cloned().collect();
        let splits = if ids.len() >= 3 {
            json!({ "sp": { "spaceId": "a", "panes": [ids[0], ids[1], ids[2]] } })
        } else {
            json!({})
        };
        let s = lib(
            json!({ "spaces": { "a": { "name": "A", "order": 0 }, "b": { "name": "B", "order": 1 } }, "tabs": tabs, "splits": splits }),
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
