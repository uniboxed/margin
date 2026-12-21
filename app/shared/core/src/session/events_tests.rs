//! The hosting engine's events (events.rs) through the session: what a host gone, parked or revealed means for the
//! session's state, and a profile's pane window given back (moved from the Mac's HostedSession.swift, 2026-11-30).

use super::requests_tests::{acts, kinds, named, pump, usual};
use super::*;

fn event(s: &Session, world: &World, kind: &str, host: &str) -> Vec<Command> {
    let out = s.input(&json!({ "type": "hostEvent", "kind": kind, "host": host }));
    pump(s, world, out, &mut usual)
}

#[test]
fn a_host_gone_its_items_have_no_page_its_profiles_windows_and_panes_go_and_hosting_is_settled() {
    let (s, world, _lib) = session();
    world.profiles.borrow_mut().push("p".into());
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "a"]] },
                "open": { "put": [["a", "safari:p", "p"], ["b", "safari:p#pane1", "p"], ["c", "app:com.x", null]] },
                "safariWindows": { "put": [["p", "main", 90], ["p", "pane1", 92]] },
                "safariTabs": { "put": [["a", 500], ["b", 600]] } }),
    );
    world.hosted.borrow_mut().push("safari:p#pane1".into());
    acts(&world);
    for kind in ["quitByUser", "windowClosed", "closed"] {
        assert!(events::KINDS.contains(&kind));
    }
    let seen = event(&s, &world, "closed", "safari:p");
    let st = |f: &dyn Fn(&state::State) -> bool| s.core().read(|x| f(x));
    assert!(st(&|x| !x.open.contains_key("a") && !x.safari_tabs.contains_key("a")), "its item: no page, no tab");
    assert!(st(&|x| !x.shown.contains_key(&1)), "nothing shown in its window");
    assert!(st(&|x| x.open.contains_key("c")), "another host's item kept");
    assert!(st(&|x| x.safari_windows.is_empty()), "its main window forgotten, its pane window closed with it");
    assert!(st(&|x| !x.open.contains_key("b") && !x.safari_tabs.contains_key("b")), "the pane's item: no page either");
    assert!(kinds(&seen).contains(&"engine close".to_string()), "the pane's host closed: {:?}", kinds(&seen));
    assert!(
        s.done().iter().any(|l| l == "Safari window of p's pane1: closed with its profile's main window"),
        "{:?}",
        s.done()
    );
    assert!(!named(&acts(&world), "changed").is_empty(), "drawn again");
}

#[test]
fn a_host_parked_with_nothing_in_its_place_keeps_its_items_page_none_shown() {
    let (s, world, _lib) = session();
    set(&s, json!({ "shown": { "put": [[1, "a"]] }, "open": { "put": [["a", "app:com.x", null]] } }));
    event(&s, &world, "unshown", "app:com.x");
    assert!(s.core().read(|x| !x.shown.contains_key(&1) && x.open.contains_key("a")));
}

#[test]
fn a_host_revealed_mid_show_takes_its_name_off_the_page_card_and_nothing_else() {
    let (s, world, _lib) = session();
    set(&s, json!({ "hostingWindow": { "put": [[1]] }, "showing": { "put": [["app:com.x", "a"]] } }));
    acts(&world);
    event(&s, &world, "revealed", "app:com.x");
    let a = acts(&world);
    assert_eq!(named(&a, "setShowing"), [json!(["setShowing", 1, null, null, "usual"])], "{a:?}");
    assert!(named(&a, "changed").is_empty(), "nothing else drawn");
    // Not being shown: nothing.
    event(&s, &world, "revealed", "app:com.y");
    assert!(named(&acts(&world), "setShowing").is_empty());
}

// The person's own open of an app Margin hosts, its window parked (Tirth, 2026-12-07; outside.rs `bring_forward`).
#[test]
fn the_persons_own_open_of_a_parked_app_shows_its_item_in_the_window_of_its_space_and_brings_that_window_in_front() {
    let (s, world, lib) = session();
    world.windows.borrow_mut().push(2);
    lib.put("windows", "1", json!({ "spaceId": "s1" }));
    lib.put("windows", "2", json!({ "spaceId": "s2" }));
    let x = json!({ "kind": "app", "bundleId": "com.x", "name": "X" });
    lib.put("tabs", "a", json!({ "spaceId": "s2", "lastUsed": 5, "title": "X", "target": x }));
    lib.put("tabs", "old", json!({ "spaceId": "s1", "lastUsed": 1, "title": "X", "target": x }));
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "b"]] },
                "open": { "put": [["a", "app:com.x", null], ["old", "app:com.x", null], ["b", "app:com.y", null]] } }),
    );
    acts(&world);
    assert!(events::KINDS.contains(&"broughtForward"));
    event(&s, &world, "broughtForward", "app:com.x");
    // (Its item used last, `a`, shown in the window showing its space, 2, not the hosting one; that window in front.)
    let a = acts(&world);
    assert_eq!(
        a.iter().filter(|a| a[0] == json!("perform")).cloned().collect::<Vec<_>>(),
        [json!(["perform", "activateTab", { "windowId": 2, "tabId": "a" }])],
        "{a:?}"
    );
    assert_eq!(named(&a, "frontWindow"), [json!(["frontWindow", 2])]);
    assert!(
        s.done()
            .iter()
            .any(|l| l
                == "Margin's window 2: a's app opened by the person, its window parked: Margin in front, showing it"),
        "{:?}",
        s.done()
    );
    // An app with no item open: nothing shown, nothing in front.
    event(&s, &world, "broughtForward", "app:com.z");
    let a = acts(&world);
    assert!(named(&a, "frontWindow").is_empty() && !a.iter().any(|a| a[0] == json!("perform")), "{a:?}");
}

#[test]
fn the_engines_other_events_are_its_own() {
    let (s, world, _lib) = session();
    set(&s, json!({ "shown": { "put": [[1, "a"]] }, "open": { "put": [["a", "app:com.x", null]] } }));
    acts(&world);
    for kind in ["opened", "shown", "failed", "promoted", "nonsense"] {
        event(&s, &world, kind, "app:com.x");
    }
    assert!(s.core().read(|x| x.shown.contains_key(&1)));
    assert!(named(&acts(&world), "changed").is_empty());
}

#[test]
fn a_pane_window_in_a_layout_again_is_kept_and_given_back_once_its_not() {
    let (s, world, _lib) = session();
    world.profiles.borrow_mut().push("p".into());
    let layout = json!({ "layouts": { "put": [[1, "a", null, [["b", "pane", [0, 0, 10, 10]]], "a", null]] } });
    set(
        &s,
        json!({ "open": { "put": [["b", "safari:p#pane1", "p"]] }, "safariWindows": { "put": [["p", "pane1", 92]] } }),
    );
    set(&s, layout);
    assert!(s.core().read(|x| !x.layouts.is_empty()), "the layout in place");
    let pane = ("p".to_string(), crate::hosted_browser::Role::Pane(1));
    let close = || {
        let out = s.input(&json!({ "type": "closePaneWindow", "profile": "p", "role": "pane1" }));
        pump(&s, &world, out, &mut usual)
    };
    close();
    assert!(s.core().read(|x| x.safari_windows.contains_key(&pane) && x.open.contains_key("b")), "in a layout: kept");
    s.core().set_layout_of(1, None);
    close();
    assert!(
        s.core().read(|x| !x.safari_windows.contains_key(&pane) && !x.open.contains_key("b")),
        "no longer: given back"
    );
    // Not a pane's role: refused, nothing closed.
    set(&s, json!({ "safariWindows": { "put": [["p", "main", 90]] } }));
    let n = s.done().len();
    let refused = s.input(&json!({ "type": "closePaneWindow", "profile": "p", "role": "main" }));
    pump(&s, &world, refused, &mut usual);
    assert!(s.core().read(|x| x.safari_windows.contains_key(&("p".into(), crate::hosted_browser::Role::Main))));
    assert!(s.done()[n..].iter().all(|l| !l.contains("closed")), "{:?}", &s.done()[n..]);
}

fn notice(s: &Session, kind: &str) -> Value {
    s.input(&json!({ "type": "notice", "kind": kind })).reply.unwrap_or(Value::Null)
}

#[test]
fn the_engines_notices_go_to_the_window_hosting_or_being_prepared_or_in_front() {
    let (s, world, _lib) = session();
    world.windows.borrow_mut().push(2);
    // Nothing hosting or prepared: what it shows to none; another app's window and the notes to the one in front.
    for kind in ["hosted", "hostedTile", "hostedWindows", "minimum", "front", "drawn", "coverDrawn", "cover"] {
        assert_eq!(notice(&s, kind)["window"], Value::Null, "{kind}");
    }
    assert_eq!(notice(&s, "others")["window"], json!(1), "the one in front");
    set(&s, json!({ "preparingWindow": { "put": [[2]] } }));
    assert_eq!(notice(&s, "cover")["window"], json!(2), "a browser made ready out of sight: the window prepared");
    assert_eq!(notice(&s, "hosted")["window"], Value::Null, "what it shows: only the window hosting");
    assert_eq!(notice(&s, "coverDrawn")["window"], Value::Null, "a first open's cover: only the window hosting's");
    set(&s, json!({ "hostingWindow": { "put": [[1]] } }));
    for kind in ["hosted", "hostedTile", "hostedWindows", "minimum", "front", "drawn", "coverDrawn", "cover", "others"]
    {
        assert_eq!(notice(&s, kind)["window"], json!(1), "{kind}: the window hosting first");
    }
    assert_eq!(notice(&s, "nonsense")["window"], Value::Null);
    assert_eq!(notice(&s, "appAsking")["window"], Value::Null, "no such notice any more: a close reveals its window");
    // The minimum: the split's panes told again only while the window hosting shows a split.
    assert_eq!(notice(&s, "minimum")["refreshPanes"], json!(false));
    set(&s, json!({ "layouts": { "put": [[1, "a", null, [["b", "pane", [0, 0, 10, 10]]], "a", "sp"]] } }));
    assert_eq!(notice(&s, "minimum")["refreshPanes"], json!(true));
    assert_eq!(notice(&s, "hosted")["refreshPanes"], json!(false), "only the minimum's");
}

#[test]
fn a_hosted_apps_notes_named_as_margins_app_list_has_it_to_its_window() {
    let (s, world, _lib) = session();
    world.names.borrow_mut().insert("com.apple.Maps".into(), "Maps".into());
    set(&s, json!({ "hostingWindow": { "put": [[1]] } }));
    acts(&world);
    let note = |kind: &str, host: &str, route: Option<&str>| {
        let out = s.input(&json!({ "type": "hostNote", "kind": kind, "host": host, "route": route }));
        pump(&s, &world, out, &mut usual);
        named(&acts(&world), "push")
            .into_iter()
            .map(|p| (p[1].clone(), serde_json::from_str::<Value>(p[2].as_str().unwrap_or("")).unwrap_or_default()))
            .collect::<Vec<_>>()
    };
    assert_eq!(
        note("route-simpler", "app:com.apple.Maps", Some("window")),
        [(json!(1), json!({ "type": "hostNote", "kind": "route-simpler", "app": "Maps", "route": "window" }))]
    );
    assert_eq!(note("route-simpler", "safari:p", Some("covered"))[0].1["app"], json!("Safari"), "a web item's: Safari");
    assert_eq!(note("route-simpler", "app:com.x", None)[0].1["app"], json!("com.x"), "not in the list: its bundle id");
    assert!(note("app-asking", "app:com.apple.Maps", None).is_empty(), "gone: a close reveals its window instead");
    assert!(note("nonsense", "app:com.apple.Maps", None).is_empty(), "no such note: nothing said");
}

fn keys(s: &Session, host: Option<&str>, keys: Option<&[&str]>) -> Value {
    let out = s.input(&json!({ "type": "keysHeld", "host": host, "bundle": "com.apple.Music", "keys": keys }));
    out.reply.unwrap_or(Value::Null)
}

#[test]
fn keys_held_told_to_the_window_the_open_is_for_else_hosting_else_told_last_else_in_front() {
    let (s, world, _lib) = session();
    world.windows.borrow_mut().push(2);
    world.names.borrow_mut().insert("com.apple.Music".into(), "Music".into());
    // An open under way for window 2: there, with the app's name.
    s.core().opening(&["app:com.apple.Music".to_string()], Some(2));
    let r = keys(&s, Some("app:com.apple.Music"), Some(&["⌥", "⌘"]));
    assert_eq!((r["window"].clone(), r["clear"].clone(), r["app"].clone()), (json!(2), Value::Null, json!("Music")));
    // Let go: nothing to tell, window 2 cleared.
    let r = keys(&s, Some("app:com.apple.Music"), None);
    assert_eq!((r["window"].clone(), r["clear"].clone()), (Value::Null, json!(2)));
    s.core().opening(&["app:com.apple.Music".to_string()], None);
    // No open known: the window hosting; then (nothing hosting) the one told last; else the one in front.
    set(&s, json!({ "hostingWindow": { "put": [[2]] } }));
    assert_eq!(keys(&s, None, Some(&["⌘"]))["window"], json!(2));
    set(&s, json!({ "hostingWindow": { "del": [null] } }));
    let r = keys(&s, None, Some(&["⌘"]));
    assert_eq!((r["window"].clone(), r["clear"].clone()), (json!(2), Value::Null), "the one told last, not cleared");
    keys(&s, None, None);
    assert_eq!(keys(&s, None, Some(&["⌘"]))["window"], json!(1), "the one in front");
    // Told for another window now: the one before cleared.
    set(&s, json!({ "hostingWindow": { "put": [[2]] } }));
    let r = keys(&s, None, Some(&["⌘"]));
    assert_eq!((r["window"].clone(), r["clear"].clone()), (json!(2), json!(1)));
}

#[test]
fn an_open_names_its_window_only_while_its_under_way() {
    let (s, world, lib) = session();
    super::requests_tests::item(
        &lib,
        "a1",
        json!({ "target": { "kind": "app", "bundleId": "com.x", "name": "X" }, "title": "X" }),
    );
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    let mut during = None;
    pump(&s, &world, out, &mut |c: &Command| {
        if matches!(c, Command::Engine { op, .. } if op == "open") {
            during = s.core().opening_in.borrow().get("app:com.x").copied();
        }
        usual(c)
    });
    assert_eq!(during, Some(1), "while the engine opens it");
    assert!(s.core().opening_in.borrow().is_empty(), "over: none");
}

#[test]
fn a_hosting_window_that_loses_its_page_area_parks_and_hosts_its_item_again_once_back() {
    let (s, world, lib) = session();
    super::requests_tests::item(
        &lib,
        "a",
        json!({ "target": { "kind": "app", "bundleId": "com.x", "name": "X" }, "title": "X" }),
    );
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "a"]] }, "open": { "put": [["a", "app:com.x", null]] } }),
    );
    *world.shown.borrow_mut() = Some("app:com.x".into());
    acts(&world);
    // Another window losing it: nothing.
    let other = s.input(&json!({ "type": "pageAreaGone", "window": 2 }));
    pump(&s, &world, other, &mut usual);
    assert_eq!(s.core().hosting(), Some(1));
    // Leaving: the one shown parked at once.
    let leaving = s.input(&json!({ "type": "pageAreaLeaving", "window": 1 }));
    assert!(kinds(&pump(&s, &world, leaving, &mut usual)).contains(&"engine parkShown".to_string()));
    // Gone: nothing shown or hosted in it, its item kept to show again, its page card and covers cleared.
    let gone = s.input(&json!({ "type": "pageAreaGone", "window": 1 }));
    pump(&s, &world, gone, &mut usual);
    assert_eq!(s.core().hosting(), None);
    assert!(s.core().read(|x| !x.shown.contains_key(&1) && x.resume.get(&1).map(String::as_str) == Some("a")));
    let a = acts(&world);
    for (name, want) in [
        ("setHosted", json!(["setHosted", 1, null])),
        ("clearCover", json!(["clearCover", 1])),
        ("setLoading", json!(["setLoading", 1, null, null])),
    ] {
        assert!(named(&a, name).contains(&want), "{name}: {:?}", named(&a, name));
    }
    assert!(named(&a, "setShowing").contains(&json!(["setShowing", 1, null, null, "usual"])));
    // Back: asked for again and shown, in the queue.
    *world.shown.borrow_mut() = None;
    let back = s.input(&json!({ "type": "pageAreaBack", "window": 1 }));
    let seen = pump(&s, &world, back, &mut usual);
    assert!(s.core().read(|x| x.resume.is_empty()));
    assert!(kinds(&seen).iter().any(|k| k == "engine open" || k == "engine show"), "{:?}", kinds(&seen));
    assert!(s.done().iter().any(|l| l == "Margin's window 1 back in full screen: a hosted again"));
    // Back again with nothing kept: nothing.
    let again = s.input(&json!({ "type": "pageAreaBack", "window": 1 }));
    assert!(pump(&s, &world, again, &mut usual).is_empty());
}

/// A shown host taken apart from Margin's Space by macOS (the Mac's HostEngine `dissolvedTo`, a divider's drag, the real
/// Mac 2026-12-20): the item its hosting window shows, shown again at once, so its windows are taken back in. Nothing
/// for a host of no open item, or with nothing shown.
#[test]
fn a_host_taken_apart_from_margins_space_has_its_item_shown_again() {
    let (s, world, lib) = session();
    super::requests_tests::item(
        &lib,
        "a",
        json!({ "target": { "kind": "app", "bundleId": "com.x", "name": "X" }, "title": "X" }),
    );
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "a"]] }, "open": { "put": [["a", "app:com.x", null]] } }),
    );
    acts(&world);
    // A host no open item has: nothing.
    let stray = s.input(&json!({ "type": "hostEvent", "kind": "dissolved", "host": "app:com.y" }));
    assert!(pump(&s, &world, stray, &mut usual).is_empty());
    // Its own: shown again, in the queue; its item still shown.
    let out = s.input(&json!({ "type": "hostEvent", "kind": "dissolved", "host": "app:com.x" }));
    let seen = pump(&s, &world, out, &mut usual);
    assert!(kinds(&seen).iter().any(|k| k == "engine open" || k == "engine show"), "{:?}", kinds(&seen));
    assert!(
        s.done().iter().any(|l| l == "Margin's window 1: app:com.x taken apart from its Space by macOS: a shown again")
    );
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a"));
    // Nothing shown in the hosting window: nothing.
    set(&s, json!({ "shown": { "del": [1] } }));
    acts(&world);
    let none = s.input(&json!({ "type": "hostEvent", "kind": "dissolved", "host": "app:com.x" }));
    assert!(pump(&s, &world, none, &mut usual).is_empty());
}

#[test]
fn a_first_run_with_no_space_makes_personal_and_the_first_page_drawn_opens_its_editor_once() {
    let (s, world, lib) = session();
    assert!(s.core().spaces().is_empty());
    let out = s.input(&json!({ "type": "firstRun" }));
    pump(&s, &world, out, &mut usual);
    let spaces = s.core().spaces();
    assert_eq!(spaces.len(), 1);
    let (id, v) = &spaces[0];
    assert_eq!(
        (v["name"].clone(), v["emoji"].clone(), v["color"].clone()),
        (json!("Personal"), json!("🏠"), json!("#6c5ce7"))
    );
    acts(&world);
    for _ in 0..2 {
        let out = s.input(&json!({ "type": "pageDrawn", "window": 1 }));
        pump(&s, &world, out, &mut usual);
    }
    let pushed = named(&acts(&world), "push");
    assert_eq!(pushed.len(), 1, "once: {pushed:?}");
    let msg: Value = serde_json::from_str(pushed[0][2].as_str().unwrap_or("")).unwrap_or_default();
    assert_eq!(msg, json!({ "type": "command", "name": "edit-space", "spaceId": id }));
    // A library with a space: nothing made.
    let (s2, world2, lib2) = session();
    super::requests_tests::space(&lib2, "home", 1);
    let out = s2.input(&json!({ "type": "firstRun" }));
    pump(&s2, &world2, out, &mut usual);
    assert_eq!(s2.core().spaces().len(), 1);
    let _ = lib;
}

#[test]
fn a_pane_window_unused_for_fifteen_minutes_is_given_back_not_before() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("p".into());
    // (A split of the library still needs it: kept for its 15 minutes, not given back at once.)
    let web = json!({ "target": { "kind": "web", "browser": "safari", "profile": "p" }, "url": "https://x/" });
    super::requests_tests::item(&lib, "a", web.clone());
    super::requests_tests::item(&lib, "b", web);
    lib.put("splits", "sp", json!({ "panes": ["a", "b"] }));
    set(
        &s,
        json!({ "open": { "put": [["b", "safari:p#pane1", "p"]] }, "safariWindows": { "put": [["p", "pane1", 92], ["p", "main", 90]] } }),
    );
    set(&s, json!({ "layouts": { "put": [[1, "a", null, [["b", "pane", [0, 0, 10, 10]]], "a", null]] } }));
    let pane = ("p".to_string(), crate::hosted_browser::Role::Pane(1));
    let sweep = |at: f64| {
        world.now.set(at);
        let out = s.input(&json!({ "type": "sweepPaneWindows" }));
        pump(&s, &world, out, &mut usual)
    };
    // In a layout: never timed.
    sweep(10.0);
    sweep(10_000.0);
    assert!(s.core().pane_idle_since.borrow().is_empty());
    assert!(s.core().read(|x| x.safari_windows.contains_key(&pane)));
    // Out of it: timed from the first poll that finds it so; 15 minutes on, given back (not a second before).
    s.core().set_layout_of(1, None);
    sweep(20_000.0);
    sweep(20_899.0);
    assert!(s.core().read(|x| x.safari_windows.contains_key(&pane)), "not yet");
    // In a layout again in between: starts over.
    set(&s, json!({ "layouts": { "put": [[1, "a", null, [["b", "pane", [0, 0, 10, 10]]], "a", null]] } }));
    sweep(20_899.5);
    s.core().set_layout_of(1, None);
    sweep(20_900.0);
    sweep(21_799.0);
    assert!(s.core().read(|x| x.safari_windows.contains_key(&pane)), "started over");
    let n = s.done().len();
    sweep(21_800.0);
    assert!(s.core().read(|x| !x.safari_windows.contains_key(&pane) && !x.open.contains_key("b")), "given back");
    assert!(
        s.done()[n..].iter().any(|l| l.contains("Safari window of p's pane1 unused for 15 minutes: closed")),
        "{:?}",
        &s.done()[n..]
    );
    // The main window is never a pane's: kept; the one gone is forgotten.
    assert!(s.core().read(|x| x.safari_windows.contains_key(&("p".into(), crate::hosted_browser::Role::Main))));
    assert!(s.core().pane_idle_since.borrow().is_empty());
}

/// A Safari page of profile `p` in the library, and a split of `panes`.
fn web(lib: &TestLibrary, id: &str, p: &str) {
    super::requests_tests::item(
        lib,
        id,
        json!({ "target": { "kind": "web", "browser": "safari", "profile": p }, "url": format!("https://{id}/") }),
    );
}

/// Whatever is queued run (the `edited` input does nothing of its own: the session's tasks run after it).
fn settle(s: &Session, world: &World) -> Vec<Command> {
    let out = s.input(&json!({ "type": "edited" }));
    pump(s, world, out, &mut usual)
}

fn has_window(s: &Session, p: &str, n: u8) -> bool {
    s.core().read(|x| x.safari_windows.contains_key(&(p.to_string(), crate::hosted_browser::Role::Pane(n))))
}

#[test]
fn a_pane_window_no_split_needs_is_given_back_at_once_one_a_split_still_needs_waits_its_fifteen_minutes() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("p".into());
    for id in ["a", "b", "c"] {
        web(&lib, id, "p");
    }
    // Split 2 (three pages: main, pane1, pane2) shown in window 1; split 1 (two pages: main, pane1) in the library.
    lib.put("splits", "s1", json!({ "panes": ["a", "b"] }));
    lib.put("splits", "s2", json!({ "panes": ["a", "b", "c"] }));
    set(
        &s,
        json!({ "open": { "put": [["a", "safari:p", "p"], ["b", "safari:p#pane1", "p"], ["c", "safari:p#pane2", "p"]] },
                "safariWindows": { "put": [["p", "main", 90], ["p", "pane1", 92], ["p", "pane2", 93]] } }),
    );
    set(
        &s,
        json!({ "layouts": { "put": [[1, "a", null, [["b", "pane", [0, 0, 10, 10]], ["c", "pane", [10, 0, 10, 10]]], "a", "s2"]] } }),
    );
    world.now.set(100.0);
    // Split 2 broken up in the library while it's still shown: nothing closed (in use).
    lib.delete("splits", "s2");
    crate::library::RequestSink::changed(&**s.core(), &["splits".to_string()].into());
    settle(&s, &world);
    assert!(has_window(&s, "p", 1) && has_window(&s, "p", 2), "still laid out: kept");
    // Its layout gone (a page shown alone in its place): pane2, which no split needs now, given back at once; pane1,
    // which split 1 still needs, kept and timed for its 15 minutes.
    let n = s.done().len();
    s.core().set_layout_of(1, None);
    let seen = settle(&s, &world);
    assert!(!has_window(&s, "p", 2), "pane2 given back at once");
    assert!(s.core().read(|x| !x.open.contains_key("c")), "its page with it");
    assert_eq!(kinds(&seen), ["ask closeWindow"], "its copy asked to close it");
    assert!(has_window(&s, "p", 1), "pane1 kept: split 1 needs it");
    let pane1 = ("p".to_string(), crate::hosted_browser::Role::Pane(1));
    assert_eq!(s.core().pane_idle_since.borrow().get(&pane1), Some(&100.0), "pane1 timed");
    assert!(
        s.done()[n..].iter().any(|l| l == "Safari window of p's pane2: no split needs it any more: closed"),
        "{:?}",
        &s.done()[n..]
    );
    assert!(!s.done()[n..].iter().any(|l| l.contains("pane1")), "nothing said of pane1");
    // Split 1 closed too: pane1 given back at once, not 15 minutes on.
    lib.delete("splits", "s1");
    crate::library::RequestSink::changed(&**s.core(), &["splits".to_string()].into());
    settle(&s, &world);
    assert!(!has_window(&s, "p", 1), "pane1 given back at once");
    assert!(s.core().pane_idle_since.borrow().is_empty(), "nothing timed");
    // The main window is never a pane's: kept.
    assert!(s.core().read(|x| x.safari_windows.contains_key(&("p".into(), crate::hosted_browser::Role::Main))));
}

#[test]
fn what_a_split_needs_counts_its_safari_pages_per_profile_only() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().extend(["p".to_string(), "q".to_string()]);
    web(&lib, "a", "p");
    web(&lib, "b", "p");
    web(&lib, "d", "q");
    super::requests_tests::item(&lib, "e", json!({ "target": { "kind": "web", "browser": "chrome", "profile": "p" } }));
    super::requests_tests::item(&lib, "f", json!({ "target": { "kind": "app", "bundleId": "com.x", "name": "X" } }));
    let pane = |p: &str, n: u8| (p.to_string(), crate::hosted_browser::Role::Pane(n));
    let needed = |panes: &[&str]| {
        lib.put("splits", "s", json!({ "panes": panes }));
        s.core().panes_needed()
    };
    assert!(needed(&["a", "d"]).is_empty(), "one page of each profile: each in its main window");
    assert!(needed(&["a", "e", "f"]).is_empty(), "Chrome's page and an app need no Safari pane");
    assert_eq!(needed(&["a", "b", "d"]), [pane("p", 1)].into(), "two of p's: p's pane1");
    assert_eq!(needed(&["a", "b", "a", "b", "a"]).len(), 3, "at most three panes (pane1…pane3)");
    assert!(needed(&["a"]).is_empty(), "a split of one page is no split");
    // A page of a profile Margin can't open counts for the default profile too (where it would open instead).
    world.unopenable.borrow_mut().push("q".into());
    web(&lib, "g", "q");
    web(&lib, "h", "s-default");
    let n = needed(&["d", "g", "h"]);
    assert!(n.contains(&pane("q", 1)) && n.contains(&pane("s-default", 1)), "{n:?}");
    // A page with no profile of its own (the linked copies decide): for the default profile and each profile Margin has
    // a Safari window of too (a copy's relink can change where it resolves).
    super::requests_tests::item(
        &lib,
        "n1",
        json!({ "target": { "kind": "web", "browser": "safari" }, "url": "https://n1/" }),
    );
    super::requests_tests::item(
        &lib,
        "n2",
        json!({ "target": { "kind": "web", "browser": "safari" }, "url": "https://n2/" }),
    );
    set(&s, json!({ "safariWindows": { "put": [["p", "main", 90]] } }));
    let n = needed(&["n1", "n2"]);
    assert!(n.contains(&pane("s-default", 1)) && n.contains(&pane("p", 1)), "{n:?}");
    // Several splits: the most any one needs.
    lib.put("splits", "t", json!({ "panes": ["a", "b"] }));
    assert!(needed(&["d", "a"]).contains(&pane("p", 1)), "split t needs p's pane1");
}

#[test]
fn a_library_change_that_isnt_a_splits_or_a_pages_checks_nothing() {
    let (s, world, _lib) = session();
    world.profiles.borrow_mut().push("p".into());
    set(&s, json!({ "safariWindows": { "put": [["p", "main", 90], ["p", "pane1", 92]] } }));
    crate::library::RequestSink::changed(&**s.core(), &["spaces".to_string()].into());
    settle(&s, &world);
    assert!(has_window(&s, "p", 1), "a space's change: not checked");
    crate::library::RequestSink::changed(&**s.core(), &["tabs".to_string()].into());
    settle(&s, &world);
    assert!(!has_window(&s, "p", 1), "a page's change: checked, and no split needs it");
}

#[test]
fn a_main_window_gone_its_pane_kept_when_its_split_is_laid_out_again_before_the_close_runs() {
    // (2026-12-01 00:12:09.380: "closed with its profile's main window" said while the split's show was under way; the
    // close runs in the queue after it, and keeps a pane window the split laid out again uses.)
    let (s, world, _lib) = session();
    world.profiles.borrow_mut().push("p".into());
    set(
        &s,
        json!({ "open": { "put": [["a", "safari:p", "p"], ["b", "safari:p#pane1", "p"]] },
                "safariWindows": { "put": [["p", "main", 90], ["p", "pane1", 92]] } }),
    );
    world.hosted.borrow_mut().push("safari:p#pane1".into());
    let out = s.input(&json!({ "type": "hostEvent", "kind": "windowClosed", "host": "safari:p" }));
    // (The split laid out again around a new main window before the queued close runs.)
    s.core().set_layout_of(
        1,
        Some(state::Layout {
            main: "a".into(),
            main_rect: None,
            extras: vec![state::Extra { item: "b".into(), role: "pane".into(), rect: crate::geometry::Rect::ZERO }],
            focused: "b".into(),
            split: Some("sp".into()),
        }),
    );
    let seen = pump(&s, &world, out, &mut usual);
    assert!(!kinds(&seen).contains(&"engine close".to_string()), "{:?}", kinds(&seen));
    assert!(s.core().read(|x| x.safari_windows.contains_key(&("p".into(), Role::Pane(1)))), "its window kept");
    assert!(
        s.done()
            .iter()
            .any(|l| l == "Safari window of p's pane1: kept, its profile's main window gone (its split shown again)"),
        "{:?}",
        s.done()
    );
    assert!(!s.done().iter().any(|l| l.contains("closed with its profile's main window")), "{:?}", s.done());
}

#[test]
fn a_profile_with_a_window_margin_hosts_links_again_by_itself() {
    let (s, world, _lib) = session();
    assert!(!s.relink_expected("p"), "no window of Margin's");
    set(&s, json!({ "safariWindows": { "put": [["p", "pane1", 92]] } }));
    assert!(!s.relink_expected("p"), "its window not hosted (gone)");
    world.hosted.borrow_mut().push("safari:p#pane1".into());
    assert!(s.relink_expected("p") && !s.relink_expected("q"));
}
