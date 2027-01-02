//! Safari's windows found again after a copy's background started again (relearn.rs, issue #124): Safari gives every
//! window a new id then; Margin finds its windows by the pages it shows in them, never by a guess.

use std::collections::BTreeSet;

use super::relearn::{by_elimination, match_windows, window_not_found};
use super::requests_tests::{item, kinds, pump, usual};
use super::*;

fn urls(list: &[&str]) -> BTreeSet<String> {
    list.iter().map(|u| u.to_string()).collect()
}

#[test]
fn a_window_is_matched_only_to_the_one_holding_the_most_of_its_pages_and_never_shared() {
    let main = (Role::Main, urls(&["https://a", "https://b"]));
    let pane = (Role::Pane(1), urls(&["https://c"]));
    let windows =
        vec![(505, urls(&["https://a", "https://x"])), (508, urls(&["https://c"])), (511, urls(&["https://y"]))];
    let m = match_windows(&[main.clone(), pane.clone()], &windows);
    assert_eq!(m.get(&Role::Main), Some(&505));
    assert_eq!(m.get(&Role::Pane(1)), Some(&508));
    // Two windows holding as many of its pages: none (never guessed).
    let tie = vec![(505, urls(&["https://a"])), (506, urls(&["https://b"]))];
    assert!(match_windows(std::slice::from_ref(&main), &tie).is_empty());
    // More in one than the other: that one.
    let more = vec![(505, urls(&["https://a", "https://b"])), (506, urls(&["https://b"]))];
    assert_eq!(match_windows(std::slice::from_ref(&main), &more).get(&Role::Main), Some(&505));
    // None of its pages anywhere, or no pages of its own: none.
    assert!(match_windows(&[(Role::Main, urls(&["https://z"]))], &windows).is_empty());
    assert!(match_windows(&[(Role::Pane(2), BTreeSet::new())], &windows).is_empty());
    // Two of Margin's windows found in the same one: neither.
    let both = vec![(505, urls(&["https://a", "https://c"]))];
    assert!(match_windows(&[main, pane], &both).is_empty());
}

#[test]
fn the_errors_that_say_a_window_is_gone() {
    assert!(window_not_found("Invalid call to tabs.create(). Window not found."));
    assert!(window_not_found("No window with id: 90."));
    assert!(!window_not_found("overtaken"));
    assert!(!window_not_found("the link went down"));
}

/// Profile `p`'s main window (90) showing `a`, its pane1 (92) showing `b`, both made by Margin; its copy linked.
fn two_windows(s: &Session, world: &World, lib: &TestLibrary) {
    world.profiles.borrow_mut().push("p".into());
    let web = |u: &str| json!({ "target": { "kind": "web", "browser": "safari", "profile": "p" }, "url": u });
    item(lib, "a", web("https://a.example/one#top"));
    item(lib, "b", web("https://b.example/"));
    super::set(
        s,
        json!({ "open": { "put": [["a", "safari:p", "p"], ["b", "safari:p#pane1", "p"]] },
                "safariWindows": { "put": [["p", "main", 90], ["p", "pane1", 92]] },
                "made": { "put": [[90], [92]] } }),
    );
}

/// The copy's answer to `hostWindows`: its windows now (new ids) and their tabs' addresses.
fn listed(c: &Command) -> Option<Value> {
    match c {
        Command::Ask { kind, .. } if kind == "hostWindows" => Some(json!({ "result": { "windows": [
            { "windowId": 505, "urls": ["https://a.example/one", "about:blank"] },
            { "windowId": 508, "urls": ["https://b.example"] },
            { "windowId": 600, "urls": ["https://someone-elses.example/"] },
        ] } })),
        _ => None,
    }
}

#[test]
fn a_copy_linked_again_with_new_window_ids_its_windows_found_again_by_their_pages() {
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    let seen = pump(&s, &world, out, &mut |c| listed(c).unwrap_or_else(|| usual(c)));
    assert!(kinds(&seen).contains(&"ask hostWindows".to_string()), "{:?}", kinds(&seen));
    let st = |f: &dyn Fn(&state::State) -> bool| s.core().read(|x| f(x));
    assert!(st(&|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&505)), "main found by its page");
    assert!(st(&|x| x.safari_windows.get(&("p".into(), Role::Pane(1))) == Some(&508)), "pane1 by its page");
    assert!(st(&|x| x.made.contains(&505) && x.made.contains(&508) && !x.made.contains(&90) && !x.made.contains(&92)));
    assert!(!st(&|x| x.made.contains(&600)), "the person's own window: never Margin's");
    assert_eq!(s.core().window_now("p", 90), 505);
    assert!(
        s.done().iter().any(|l| l
            == "Safari window of p's main: its id 90 gone (its copy started again), found again as 505 by its pages"),
        "{:?}",
        s.done()
    );
}

#[test]
fn what_played_before_a_copy_started_again_goes_and_what_its_pages_say_since_counts() {
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    let plays = |window: i64, tab: i64, item: &str, playing: bool| {
        let says = json!({ "type": "media", "sources": [{ "tabId": tab, "itemId": item, "playing": playing, "updatedAt": tab }] });
        s.copy_message("safari", "p", Some(window), says.to_string().as_bytes());
    };
    plays(90, 700, "a", true);
    plays(92, 701, "b", true);
    let kept = || {
        s.core().read(|x| x.media.iter().map(|((_, w), l)| (*w, l[0]["playing"] == json!(true))).collect::<Vec<_>>())
    };
    assert_eq!(kept(), [(90, true), (92, true)]);
    // Its background started again: `a`'s page says it's paused before Margin has found its window's new id; `b`'s
    // plays nothing any more, so nothing is said of it.
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    plays(505, 800, "a", false);
    plays(600, 900, "a", true);
    assert_eq!(kept(), [(90, true), (92, true)], "not yet");
    pump(&s, &world, out, &mut |c| listed(c).unwrap_or_else(|| usual(c)));
    assert_eq!(
        kept(),
        [(505, false)],
        "what its page said, under its window's new id; the person's own window: nothing"
    );
    assert!(s.core().playing.borrow().is_empty(), "nothing in use for playing");
    assert!(s.core().media_early.borrow().is_empty());
    plays(600, 900, "a", true);
    assert!(s.core().media_early.borrow().is_empty(), "nothing held once they're found");
}

#[test]
fn the_last_margins_windows_taken_back_are_as_if_made_here() {
    // (came_back.rs: a Safari window of two items, a pane's, and a Chrome item's own.)
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("p".into());
    let web = |b: &str, u: &str| json!({ "target": { "kind": "web", "browser": b, "profile": "p" }, "url": u });
    for i in ["a", "b", "c"] {
        item(&lib, i, web("safari", &format!("https://{i}.example/")));
    }
    let page = |host: &str, item: Value, role: &str, id: i64, items: Value| json!({ "host": host, "profile": "p", "item": item, "role": role, "windowId": id, "items": items });
    let out = s.input(&json!({ "type": "cameBack", "pages": [
        page("safari:p", Value::Null, "main", 90, json!(["a", "gone since", "b"])),
        page("safari:p#pane1", Value::Null, "pane1", 92, json!(["c"])),
        page("chrome:q@d", json!("d"), "main", 7, json!([])),
        { "host": "safari:p", "role": "nonsense", "windowId": 1, "items": [] },
    ] }));
    assert!(out.error.is_none(), "{:?}", out.error);
    s.core().read(|x| {
        assert_eq!(x.safari_windows.get(&("p".into(), Role::Main)), Some(&90));
        assert_eq!(x.safari_windows.get(&("p".into(), Role::Pane(1))), Some(&92));
        assert_eq!(x.item_windows.get("d"), Some(&("p".to_string(), 7)));
        assert_eq!(x.made.iter().copied().collect::<Vec<_>>(), [7, 90, 92]);
        let open: Vec<(&str, &str)> = x.open.iter().map(|(i, o)| (i.as_str(), o.host.as_str())).collect();
        assert_eq!(
            open,
            [("a", "safari:p"), ("b", "safari:p"), ("c", "safari:p#pane1")],
            "an item gone since: not open"
        );
    });
    // Its copy started again meanwhile, its windows with new ids: found by the pages open in them, as ever.
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostWindows" => json!({ "result": { "windows": [
            { "windowId": 505, "urls": ["https://b.example/", "https://a.example/"] },
            { "windowId": 508, "urls": ["https://c.example/"] }] } }),
        c => usual(c),
    });
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&505)));
}

#[test]
fn a_copy_linked_again_with_the_same_ids_or_no_windows_of_margins_changes_nothing() {
    // Its ids still there (a link that dropped, its background running on): nothing changed.
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostWindows" => json!({ "result": { "windows": [
            { "windowId": 90, "urls": ["https://a.example/one"] }, { "windowId": 92, "urls": ["https://b.example/"] }] } }),
        c => usual(c),
    });
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&90)));
    assert!(!s.done().iter().any(|l| l.contains("gone")), "{:?}", s.done());
    // No window of Margin's for that profile: nothing asked.
    let (s2, world2, _lib2) = session();
    world2.profiles.borrow_mut().push("q".into());
    let out = s2.input(&json!({ "type": "linked", "profile": "q", "browser": "safari" }));
    let seen = kinds(&pump(&s2, &world2, out, &mut usual));
    assert!(!seen.contains(&"ask hostWindows".to_string()), "{seen:?}");
}

#[test]
fn a_window_not_found_by_its_pages_is_left_as_it_was_and_said() {
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s, &world, out, &mut |c| match c {
        // (b's page in two windows: which is pane1's can't be told.)
        Command::Ask { kind, .. } if kind == "hostWindows" => json!({ "result": { "windows": [
            { "windowId": 505, "urls": ["https://a.example/one"] },
            { "windowId": 508, "urls": ["https://b.example/"] }, { "windowId": 509, "urls": ["https://b.example/"] }] } }),
        c => usual(c),
    });
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&505)), "main found");
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Pane(1))) == Some(&92)), "pane1 left as it was");
    assert!(
        s.done().iter().any(|l| l == "Safari window of p's pane1: its id 92 gone (its copy started again), not found among its copy's windows: left as it was"),
        "{:?}",
        s.done()
    );
    // The copy not answering: nothing changed, said.
    let (s2, world2, lib2) = session();
    two_windows(&s2, &world2, &lib2);
    let out = s2.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s2, &world2, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostWindows" => {
            json!({ "error": "not a request Margin's UI makes: hostWindows" })
        }
        c => usual(c),
    });
    assert!(s2.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&90)));
    assert!(s2.done().iter().any(|l| l.starts_with("Safari windows of p: not listed by its copy")), "{:?}", s2.done());
}

#[test]
fn a_show_refused_for_a_window_gone_finds_its_window_and_shows_its_tab_there() {
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    world.hosted.borrow_mut().push(HostTarget::Safari("p".into(), Role::Main).id());
    let mut shows: Vec<Value> = Vec::new();
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| {
        if let Some(v) = listed(c) {
            return v;
        }
        match c {
            Command::Ask { kind, payload, .. } if kind == "hostShow" => {
                shows.push(payload.get("windowId").cloned().unwrap_or_default());
                if payload.get("windowId") == Some(&json!(90)) {
                    json!({ "error": "Invalid call to tabs.create(). Window not found." })
                } else {
                    json!({ "result": { "tabId": 7, "created": false } })
                }
            }
            c => usual(c),
        }
    });
    assert_eq!(shows, [json!(90), json!(505)], "asked again once, in the window found: {:?}", kinds(&seen));
    assert_eq!(s.core().read(|x| x.safari_tabs.get("a").copied()), Some(7), "shown");
    assert!(
        s.done().iter().any(|l| l == "a: its window's id gone, found again: its tab asked for there"),
        "{:?}",
        s.done()
    );
    assert!(!s.done().iter().any(|l| l.starts_with("a: its tab wasn't shown")), "{:?}", s.done());
}

#[test]
fn a_show_refused_again_after_the_look_isnt_asked_a_third_time() {
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    world.hosted.borrow_mut().push(HostTarget::Safari("p".into(), Role::Main).id());
    let mut shows = 0;
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a", "windowId": 1 } }));
    pump(&s, &world, out, &mut |c| {
        if let Some(v) = listed(c) {
            return v;
        }
        match c {
            Command::Ask { kind, .. } if kind == "hostShow" => {
                shows += 1;
                json!({ "error": "Invalid call to tabs.create(). Window not found." })
            }
            c => usual(c),
        }
    });
    assert_eq!(shows, 2, "once, then once more in the window found: never a loop");
    assert!(s.done().iter().any(|l| l.starts_with("a: its tab wasn't shown (Invalid call")), "{:?}", s.done());
}

#[test]
fn a_split_whose_windows_ids_went_stale_finds_them_by_their_pages_and_shows_both_panes() {
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    lib.put("splits", "sp", json!({ "panes": ["a", "b"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("a".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("b".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    world.hosted.borrow_mut().extend(["safari:p".to_string(), "safari:p#pane1".to_string()]);
    let mut shows: Vec<Value> = Vec::new();
    let mut laid = super::layouts_tests::laid_out(&[]);
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "a", "windowId": 1 } }),
    );
    let seen = pump(&s, &world, out, &mut |c: &Command| {
        if let Some(v) = listed(c) {
            return v;
        }
        match c {
            Command::Ask { kind, payload, .. } if kind == "hostShow" => {
                let w = payload.get("windowId").cloned().unwrap_or_default();
                shows.push(w.clone());
                if w == json!(90) || w == json!(92) {
                    json!({ "error": "Invalid call to tabs.create(). Window not found." })
                } else {
                    json!({ "result": { "tabId": 7, "created": false } })
                }
            }
            c => laid(c),
        }
    });
    // (The first refused finds both windows: the next pane's show asks its new id at once.)
    assert_eq!(shows, [json!(90), json!(505), json!(508)], "{:?}", kinds(&seen));
    let l = s.core().layout_of(1).expect("the split laid out");
    assert_eq!((l.main.as_str(), l.split.as_deref(), l.extras.len()), ("a", Some("sp"), 1), "both panes shown");
    assert!(
        s.done().iter().any(|l| l == "layout: a: its window's id gone, found again: its tab asked for there"),
        "{:?}",
        s.done()
    );
}

/// The copy's tags lost with its background (memory only, every tab with a new id): once its windows are looked for,
/// each of Margin's windows said with its items and the one it shows (`hostTags`), each tab id it answers kept, and the
/// page the item shown went to meanwhile taken as its visit (its row and address follow it: the real screen,
/// 2026-12-19, a click on a page as its copy started again left the row on the page before).
#[test]
fn a_copy_linked_again_tags_its_items_tabs_again_and_a_page_gone_to_meanwhile_is_taken() {
    let (s, world, lib) = session();
    // (In a space, as a row is; the library's ids.)
    lib.put("spaces", "sp", json!({ "name": "Home", "emoji": "", "color": "", "order": 0 }));
    two_windows(&s, &world, &lib);
    let web = json!({ "kind": "web", "browser": "safari", "profile": "p" });
    item(&lib, "t-a", json!({ "url": "https://t.example/a", "title": "T", "spaceId": "sp", "target": web }));
    super::set(&s, json!({ "open": { "put": [["t-a", "safari:p", "p"]] }, "shown": { "put": [[1, "t-a"]] } }));
    let mut asked: Vec<Value> = Vec::new();
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    let seen = pump(&s, &world, out, &mut |c| {
        if let Some(v) = listed(c) {
            return v;
        }
        match c {
            Command::Ask { kind, payload, .. } if kind == "hostTags" => {
                asked.push(Value::Object(payload.clone()));
                json!({ "result": { "tags": [
                    { "itemId": "t-a", "tabId": 41, "url": "https://walmart.example/", "title": "Walmart", "status": "complete" },
                    { "itemId": "a", "tabId": 40, "url": "https://elsewhere.example/", "title": "E", "status": "complete" },
                    { "itemId": "b", "tabId": 42, "url": "https://b.example/", "title": "B", "status": "complete" },
                    { "itemId": "someone-elses", "tabId": 43, "url": "https://x.example/", "title": "X", "status": "complete" },
                ] } })
            }
            c => usual(c),
        }
    });
    let k = kinds(&seen);
    let at = |name: &str| k.iter().position(|x| x == name);
    assert!(at("ask hostWindows") < at("ask hostTags") && at("ask hostTags").is_some(), "after its windows: {k:?}");
    let windows = asked[0]["windows"].as_array().cloned().unwrap_or_default();
    let main = windows.iter().find(|w| w["windowId"] == json!(505)).expect("main, by its new id");
    assert_eq!(main["role"], json!("main"));
    assert_eq!(main["front"], json!("t-a"), "the item it shows");
    assert_eq!(
        main["items"],
        json!([{ "itemId": "a", "url": "https://a.example/one#top", "pinned": false },
               { "itemId": "t-a", "url": "https://t.example/a", "pinned": false }])
    );
    let pane = windows.iter().find(|w| w["windowId"] == json!(508)).expect("pane1");
    assert_eq!((pane["role"].clone(), pane["front"].clone()), (json!("pane"), Value::Null), "none shown there");
    let tabs = |i: &str| s.core().read(|x| x.safari_tabs.get(i).copied());
    // (b's too, before its pane's window, which no split needs, is let go: its item closed with it.)
    assert_eq!((tabs("t-a"), tabs("a"), tabs("someone-elses")), (Some(41), Some(40), None));
    assert!(s.done().iter().any(|l| l == "Safari tabs of p: 3 tagged again by its copy"), "{:?}", s.done());
    let field = |i: &str, k: &str| lib.lib.item("tabs", i).and_then(|v| v.get(k).cloned());
    assert_eq!(
        (field("t-a", "url"), field("t-a", "title")),
        (Some(json!("https://walmart.example/")), Some(json!("Walmart")))
    );
    assert!(
        s.done().iter().any(|l| l == "Safari tab of t-a: went to another page while its copy started again: taken")
    );
    // (An item not shown: its page never taken from its tag, whatever it says.)
    assert!(!s.done().iter().any(|l| l.starts_with("Safari tab of a:")), "{:?}", s.done());
    assert_eq!(field("a", "url"), Some(json!("https://a.example/one#top")));
}

#[test]
fn a_page_still_loading_or_the_same_page_is_never_taken_and_a_copy_without_hosttags_changes_nothing() {
    for (status, url) in [("loading", "https://walmart.example/"), ("complete", "https://a.example/one")] {
        let (s, world, lib) = session();
        two_windows(&s, &world, &lib);
        super::set(&s, json!({ "shown": { "put": [[1, "a"]] } }));
        let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
        pump(&s, &world, out, &mut |c| {
            if let Some(v) = listed(c) {
                return v;
            }
            match c {
                Command::Ask { kind, .. } if kind == "hostTags" => json!({ "result": { "tags": [
                    { "itemId": "a", "tabId": 41, "url": url, "title": "T", "status": status }] } }),
                c => usual(c),
            }
        });
        assert_eq!(s.core().read(|x| x.safari_tabs.get("a").copied()), Some(41), "{status}");
        assert_eq!(
            lib.lib.item("tabs", "a").and_then(|v| v.get("url").cloned()),
            Some(json!("https://a.example/one#top"))
        );
        assert!(!s.done().iter().any(|l| l.contains("went to another page")), "{status}");
    }
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s, &world, out, &mut |c| {
        if let Some(v) = listed(c) {
            return v;
        }
        match c {
            Command::Ask { kind, .. } if kind == "hostTags" => {
                json!({ "error": "not a request Margin's UI makes: hostTags" })
            }
            c => usual(c),
        }
    });
    assert!(s.done().iter().any(|l| l.starts_with("Safari tabs of p: not tagged again by its copy")), "{:?}", s.done());
    assert!(s.core().read(|x| x.safari_tabs.is_empty()));
}

#[test]
fn the_last_stale_window_is_the_last_window_left_only_when_both_are_one_and_its_role_may_be() {
    let wants = vec![(Role::Main, urls(&["https://google.example"])), (Role::Pane(1), urls(&["https://c"]))];
    let windows = vec![(505, urls(&["https://about.google.example"])), (508, urls(&["https://c"]))];
    let picks = match_windows(&wants, &windows);
    assert_eq!(picks.get(&Role::Main), None, "its page gone to another: not by its pages");
    let all: BTreeSet<Role> = [Role::Main, Role::Pane(1)].into();
    assert_eq!(by_elimination(&wants, &windows, &picks, &all), Some((Role::Main, 505)));
    // Its role not allowed (the copy's list not whole, or its window not hosted): none.
    assert_eq!(by_elimination(&wants, &windows, &picks, &BTreeSet::new()), None);
    // Two windows left, or two roles: none.
    let more = [windows.clone(), vec![(600, urls(&["https://x"]))]].concat();
    assert_eq!(by_elimination(&wants, &more, &picks, &all), None);
    let two = vec![(Role::Main, urls(&["https://g"])), (Role::Pane(2), urls(&["https://h"]))];
    assert_eq!(by_elimination(&two, &windows, &BTreeMap::new(), &all), None);
}

/// Profile `p`'s split as the real screen had it (2026-12-20): its main window (90) showing `a`, whose page went to
/// another while its copy started again, and pane1 (92) showing `b`; both hosted by the engine.
fn split_whose_main_page_moved(s: &Session, world: &World, lib: &TestLibrary) {
    two_windows(s, world, lib);
    world.hosted.borrow_mut().extend(["safari:p".to_string(), "safari:p#pane1".to_string()]);
}

fn moved_page_listed(extra: bool) -> impl FnMut(&Command) -> Option<Value> {
    move |c| match c {
        Command::Ask { kind, .. } if kind == "hostWindows" => {
            let mut windows = vec![
                json!({ "windowId": 505, "urls": ["https://about.google.example/"] }),
                json!({ "windowId": 508, "urls": ["https://b.example"] }),
            ];
            if extra {
                windows.push(json!({ "windowId": 600, "urls": ["https://someone-elses.example/"] }));
            }
            Some(json!({ "result": { "windows": windows } }))
        }
        _ => None,
    }
}

#[test]
fn a_main_window_whose_page_moved_is_found_by_elimination_when_every_window_of_its_copy_is_margins() {
    let (s, world, lib) = session();
    split_whose_main_page_moved(&s, &world, &lib);
    let mut listed = moved_page_listed(false);
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s, &world, out, &mut |c| listed(c).unwrap_or_else(|| usual(c)));
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&505)), "{:?}", s.done());
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Pane(1))) == Some(&508)));
    assert_eq!(s.core().window_now("p", 90), 505);
    assert!(!s.core().window_lost("p", 90));
    assert!(
        s.done().iter().any(|l| l
            == "Safari window of p's main: its id 90 gone (its copy started again), found again as 505 by elimination (every other window of its copy's Margin's)"),
        "{:?}",
        s.done()
    );
}

#[test]
fn a_main_window_whose_page_moved_is_never_guessed_beside_another_window_or_one_the_engine_lost() {
    // A window of the copy's that isn't Margin's: which is main's can't be told.
    let (s, world, lib) = session();
    split_whose_main_page_moved(&s, &world, &lib);
    let mut listed = moved_page_listed(true);
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s, &world, out, &mut |c| listed(c).unwrap_or_else(|| usual(c)));
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&90)));
    assert!(s.core().window_lost("p", 90), "kept as lost");
    // The engine no longer hosting main's window (closed meanwhile): the window left may be another's.
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    world.hosted.borrow_mut().push("safari:p#pane1".to_string());
    let mut listed = moved_page_listed(false);
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s, &world, out, &mut |c| listed(c).unwrap_or_else(|| usual(c)));
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&90)), "{:?}", s.done());
}

#[test]
fn a_window_found_by_neither_its_pages_nor_elimination_is_found_by_its_place_only_where_the_engine_says() {
    // (The real Mac, 2026-12-20 17:40:41: a split's pane whose page was in another window of that Safari too, found by
    // no page and not by elimination (a window of the copy's not Margin's), its pane "Couldn't open" at every show.)
    let (s, world, lib) = session();
    split_whose_main_page_moved(&s, &world, &lib);
    world.places.borrow_mut().insert("safari:p".into(), 600);
    let mut listed = moved_page_listed(true);
    let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
    pump(&s, &world, out, &mut |c| listed(c).unwrap_or_else(|| usual(c)));
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&600)), "{:?}", s.done());
    assert!(s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Pane(1))) == Some(&508)), "its pages' still");
    assert_eq!(s.core().window_now("p", 90), 600);
    assert!(!s.core().window_lost("p", 90));
    assert!(
        s.done().iter().any(|l| l
            == "Safari window of p's main: its id 90 gone (its copy started again), found again as 600 by its place (where the window it hosts is)"),
        "{:?}",
        s.done()
    );
    // The place naming a window another role was found in, or none the copy lists: never taken.
    for at in [508, 777] {
        let (s, world, lib) = session();
        split_whose_main_page_moved(&s, &world, &lib);
        world.places.borrow_mut().insert("safari:p".into(), at);
        let mut listed = moved_page_listed(true);
        let out = s.input(&json!({ "type": "linked", "profile": "p", "browser": "safari" }));
        pump(&s, &world, out, &mut |c| listed(c).unwrap_or_else(|| usual(c)));
        assert!(
            s.core().read(|x| x.safari_windows.get(&("p".into(), Role::Main)) == Some(&90)),
            "{at}: {:?}",
            s.done()
        );
        assert!(s.core().window_lost("p", 90));
    }
}

/// The engine keeps the copy's id it was told of each window; asked by one from before its copy started again, the
/// copy is asked by the one it has now (the real screen, 2026-12-20: a pane's front asked by 266, three renames old).
#[test]
fn the_engines_asks_by_a_windows_old_id_go_to_its_id_now() {
    let (s, world, lib) = session();
    two_windows(&s, &world, &lib);
    s.core().window_renames.borrow_mut().insert(("p".into(), 92), 374);
    s.core().window_renames.borrow_mut().insert(("p".into(), 374), 483);
    let mut asked: Vec<(String, Value)> = Vec::new();
    for (n, flow) in [(5, "safariFocus"), (6, "safariFullScreen"), (7, "closeWindow"), (8, "safariPageLayout")] {
        let out = s.input(
            &json!({ "type": "call", "id": n, "flow": flow, "args": { "profile": "p", "windowId": 92, "on": false } }),
        );
        pump(&s, &world, out, &mut |c| {
            if let Command::Ask { kind, payload, .. } = c {
                asked.push((kind.clone(), payload.get("windowId").cloned().unwrap_or_default()));
            }
            usual(c)
        });
    }
    assert_eq!(
        asked.iter().map(|(k, w)| format!("{k} {w}")).collect::<Vec<_>>(),
        ["hostFocusWindow 483", "setWindowState 483", "closeWindow 483", "hostPageLayout 483"]
    );
    assert!(s.done().iter().any(|l| l == "Safari window 483 brought in front by its copy: done"), "{:?}", s.done());
    assert!(
        s.done().iter().any(|l| l == "Safari window 92 of p: asked by its id from before its copy started again: 483"),
        "{:?}",
        s.done()
    );
}

/// Its main window's id gone and not found again (another window of the copy's beside it): a new tab's show there is
/// refused, so the main window is given up as a closed one and a new one made for it, the tab shown there; never left
/// with nothing shown (the real screen, 2026-12-20: every new tab refused for hours, `Window not found`).
#[test]
fn a_show_refused_in_a_main_window_lost_for_good_makes_a_new_one_and_shows_its_tab_there() {
    let (s, world, lib) = session();
    split_whose_main_page_moved(&s, &world, &lib);
    let mut listed = moved_page_listed(true);
    let mut shows: Vec<Value> = Vec::new();
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| {
        if let Some(v) = listed(c) {
            return v;
        }
        match c {
            Command::Ask { kind, payload, .. } if kind == "hostShow" => {
                let w = payload.get("windowId").cloned().unwrap_or_default();
                shows.push(w.clone());
                if w == json!(700) {
                    json!({ "result": { "tabId": 7, "created": true } })
                } else {
                    json!({ "error": "Invalid call to tabs.create(). Window not found." })
                }
            }
            Command::Engine { op, args } if op == "close" => {
                let host = args["host"].as_str().unwrap_or("").to_string();
                world.hosted.borrow_mut().retain(|h| *h != host);
                json!({})
            }
            // (The engine's open of a host it doesn't have asks for its window: `requestWindow`, made as 700.)
            Command::Engine { op, args } if op == "open" && args["target"]["kind"] == json!("safari") => {
                super::set(&s, json!({ "safariWindows": { "put": [["p", "main", 700]] } }));
                world.hosted.borrow_mut().push("safari:p".into());
                usual(c)
            }
            c => usual(c),
        }
    });
    let k = kinds(&seen);
    assert_eq!(shows, [json!(90), json!(700)], "{k:?}");
    let at = |name: &str| k.iter().position(|x| x == name);
    assert!(at("engine close") < k.iter().rposition(|x| x == "engine open"), "closed, then made again: {k:?}");
    assert_eq!(s.core().read(|x| x.safari_tabs.get("a").copied()), Some(7), "shown");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a"));
    assert!(
        s.done().iter().any(|l| l
            == "Safari window of p's main: its id 90 gone and not found again among its copy's windows: given up, a new one made for a"),
        "{:?}",
        s.done()
    );
    assert!(!s.core().window_lost("p", 90));
}

/// The same refusal while the copy still answers nothing of its windows: nothing known lost, nothing made again.
#[test]
fn a_show_refused_with_its_copys_windows_unknown_makes_no_window() {
    let (s, world, lib) = session();
    split_whose_main_page_moved(&s, &world, &lib);
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostWindows" => json!({ "error": "no answer" }),
        Command::Ask { kind, .. } if kind == "hostShow" => {
            json!({ "error": "Invalid call to tabs.create(). Window not found." })
        }
        c => usual(c),
    });
    assert!(!kinds(&seen).contains(&"engine close".to_string()), "{:?}", kinds(&seen));
    assert!(s.done().iter().any(|l| l.starts_with("a: its tab wasn't shown (Invalid call")), "{:?}", s.done());
}

/// The same in a split: its lost main window given up, a new one made as the split is laid out, both its pages there.
#[test]
fn a_split_shown_with_its_main_window_lost_for_good_makes_a_new_one() {
    let (s, world, lib) = session();
    split_whose_main_page_moved(&s, &world, &lib);
    let (mut listed, mut laid) = (moved_page_listed(true), super::layouts_tests::laid_out(&[]));
    let mut shows: Vec<Value> = Vec::new();
    let extras = json!([["b", "pane", 900, 8, 300, 933]]);
    let out = s.input(&json!({ "type": "call", "id": 1, "flow": "applyLayout", "args": { "window": 1, "main": "a", "mainRect": null, "extras": extras, "focused": null, "split": null } }));
    let seen = pump(&s, &world, out, &mut |c| {
        if let Some(v) = listed(c) {
            return v;
        }
        match c {
            Command::Ask { kind, payload, .. } if kind == "hostShow" => {
                let w = payload.get("windowId").cloned().unwrap_or_default();
                shows.push(w.clone());
                if w == json!(90) {
                    json!({ "error": "Invalid call to tabs.create(). Window not found." })
                } else {
                    json!({ "result": { "tabId": 7, "created": true } })
                }
            }
            Command::Engine { op, args } if op == "close" => {
                let host = args["host"].as_str().unwrap_or("").to_string();
                world.hosted.borrow_mut().retain(|h| *h != host);
                json!({})
            }
            Command::Engine { op, .. } if op == "setLayout" => {
                super::set(&s, json!({ "safariWindows": { "put": [["p", "main", 700]] } }));
                world.hosted.borrow_mut().push("safari:p".into());
                laid(c)
            }
            c => laid(c),
        }
    });
    let k = kinds(&seen);
    assert!(k.iter().position(|x| x == "engine close") < k.iter().position(|x| x == "engine setLayout"), "{k:?}");
    assert!(
        shows.contains(&json!(90)) && shows.contains(&json!(700)) && shows.contains(&json!(508)),
        "{shows:?} {k:?}"
    );
    assert_eq!(s.core().layout_of(1).map(|l| l.main), Some("a".into()), "{:?}", s.done());
    assert_eq!(s.core().read(|x| x.safari_tabs.get("a").copied()), Some(7));
    assert!(!s.core().window_lost("p", 90));
}
