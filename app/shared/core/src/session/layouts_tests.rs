//! Layouts, splits and the page area moving (layouts.rs, page_area.rs) through the re-entrant test adapter: a split
//! shown at its page's rects, no room before anything moves, a failed pane out of the split, `prepare`'s waits and
//! its other window parked, a drag's frames followed from a page in the core, one placing per burst, the retry after
//! a placing out of full screen. (The same flows are compared against the deleted Swift on generated sequences in
//! the step's harness; these pin the shapes.)

use super::requests_tests::{acts, item, kinds, named, pump, usual};
use super::*;
use crate::page::Page;

fn split_world(s: &Session, world: &World, lib: &TestLibrary) {
    world.profiles.borrow_mut().push("s-default".into());
    item(
        lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://a/", "title": "A" }),
    );
    item(lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" }, "title": "" }));
    item(lib, "a3", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" }, "title": "" }));
    lib.put("splits", "sp", json!({ "panes": ["w1", "a2", "a3"] }));
    // (The page lays the split out as the item in front asks: two panes side by side.)
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![
            ("w1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)),
            ("a2".into(), Rect::new(886.0, 8.0, 618.0, 933.0)),
            ("a3".into(), Rect::new(1500.0, 8.0, 4.0, 933.0)),
        ],
    ));
    // (The engine makes the profile's window as it lays it out: the copy's.)
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
}

/// The engine's layout: every host asked for shown, except those `failing` (with their words).
pub(super) fn laid_out<'a>(failing: &'a [(&'a str, &'a str)]) -> impl FnMut(&Command) -> Value + 'a {
    move |c| match c {
        Command::Engine { op, args } if op == "setLayout" => {
            let mut hosts = vec![args["main"].clone()];
            hosts.extend(json::array(args.get("extras")).into_iter().flatten().map(|e| e["target"].clone()));
            let results: Vec<Value> = hosts
                .iter()
                .map(|t| {
                    let id = if t["kind"] == json!("app") {
                        format!("app:{}", t["bundle"].as_str().unwrap_or(""))
                    } else {
                        let role = t["role"].as_str().unwrap_or("main");
                        let suffix = if role == "main" { String::new() } else { format!("#{role}") };
                        format!("safari:{}{suffix}", t["profile"].as_str().unwrap_or(""))
                    };
                    match failing.iter().find(|(h, _)| *h == id) {
                        Some((_, why)) => {
                            json!([id, { "failed": "place", "why": why }, format!("failed(place, {why:?})")])
                        }
                        None => json!([id, { "shown": id, "placed": true }, format!("shown({id}, placed: true)")]),
                    }
                })
                .collect();
            json!({ "results": results })
        }
        Command::Engine { op, .. } if op == "focusPages" => Value::Null,
        c => usual(c),
    }
}

#[test]
fn a_window_mode_panes_floor_told_to_its_page_with_the_minimums() {
    // (VoiceOver Utility, 2026-12-06: a fixed 857×553 in a pane of 665, cut and pinned to the pane's left.)
    let (s, world, lib) = session();
    split_world(&s, &world, &lib);
    world.floors.borrow_mut().insert("app:com.b".into(), Size::new(857.0, 553.0));
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "a2", "windowId": 1 } }),
    );
    pump(&s, &world, out, &mut laid_out(&[]));
    let a = acts(&world);
    assert_eq!(named(&a, "setPaneFloors"), [json!(["setPaneFloors", 1, [["a2", 857.0, 553.0]]])]);
    assert_eq!(
        named(&a, "setPaneMinimums"),
        [json!(["setPaneMinimums", 1, []])],
        "a window-mode pane: no minimum of a tile's"
    );
    // Its app's smallest size known better only later (it lays itself out after it answers: HostsMachine, 2026-12-24): told.
    world.floors.borrow_mut().insert("app:com.b".into(), Size::new(700.0, 0.0));
    let told = named(&acts(&world), "setPaneFloors").len();
    let out = s.input(&json!({ "type": "appMinimumsChanged" }));
    pump(&s, &world, out, &mut usual);
    assert_eq!(
        named(&acts(&world), "setPaneFloors")[told..],
        [json!(["setPaneFloors", 1, [["a2", 700.0, 0.0]]])],
        "the split shown laid out by it"
    );
}

#[test]
fn a_split_shown_at_its_pages_rects_an_app_once_room_checked_first() {
    let (s, world, lib) = session();
    split_world(&s, &world, &lib);
    world.minimums.borrow_mut().insert("app:com.b".into(), Size::new(300.0, 200.0));
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "a2", "windowId": 1 } }),
    );
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    // (Its pane's window made under its own loader, its page given the keys and its toolbar let rest.)
    assert_eq!(kinds(&seen), ["engine setLayout", "ask hostShow"]);
    let Command::Engine { args, .. } = &seen[0] else { panic!() };
    assert_eq!(
        args["main"],
        json!({ "kind": "safari", "profile": "s-default", "role": "main" }),
        "the web pane is main"
    );
    assert_eq!(args["mainRect"], json!([260.0, 8.0, 618.0, 933.0]));
    assert_eq!(
        args["extras"],
        json!([{ "target": { "kind": "app", "bundle": "com.b" }, "role": "pane", "rect": [886.0, 8.0, 618.0, 933.0] }])
    );
    assert_eq!(args["focused"], json!("app:com.b"));
    assert_eq!((args["window"].clone(), args["space"].clone()), (json!(101), json!(7)));
    let l = s.core().layout_of(1).expect("a layout");
    assert_eq!((l.main.as_str(), l.focused.as_str(), l.split.as_deref()), ("w1", "a2", Some("sp")));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a2"));
    assert_eq!(
        s.done(),
        [
            "a2: picked in Margin's window 1: its split drawn at once, each pane its own loader until its window is in",
            "split sp: a3: com.b is in it already (an app is one pane)",
            "layout: 2 item(s) shown in Margin's window 1, a2 focused"
        ]
    );
    let a = acts(&world);
    assert_eq!(named(&a, "setPaneMinimums"), [json!(["setPaneMinimums", 1, [["a2", 300.0, 200.0]]])]);
    // (No window-mode pane: no floor, told all the same, before the minimums.)
    assert_eq!(named(&a, "setPaneFloors"), [json!(["setPaneFloors", 1, []])]);
    let at = |n: &str| a.iter().position(|v| v[0] == json!(n));
    assert!(at("setPaneFloors") < at("setPaneMinimums"), "the floors first: one layout with both");
    assert_eq!(named(&a, "setHosting"), [json!(["setHosting", 1, true])]);
    // (Its defers: the reveal let go, the panes laying cleared.)
    assert!(s.core().read(|st| st.panes_laying.is_empty() && st.reveal_held.is_empty()));
    assert!(s.core().panes.borrow().address_for.is_empty() && s.core().panes.borrow().address.is_empty());

    // No room: a pane past the page area, the newcomer out of the split before anything moves, the toast said.
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("w1".into(), Rect::new(949.0, 8.0, 574.0, 933.0)), ("a2".into(), Rect::new(260.0, 8.0, 681.0, 933.0))],
    ));
    lib.put("splits", "sp", json!({ "panes": ["w1", "a2"] }));
    s.core().set_layout_of(1, None);
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "w1".into()));
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "w1", "windowId": 1 } }),
    );
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    assert!(!kinds(&seen).contains(&"engine setLayout".to_string()), "{:?}", kinds(&seen));
    let a = acts(&world);
    // (Not auto-archive's writes of an item out of use: archive_tests.)
    let edits: Vec<Value> = named(&a, "perform").into_iter().filter(|e| e[2].get("usedAt").is_none()).collect();
    assert_eq!(edits.len(), 1, "removeFromSplit: {edits:?}");
    assert_eq!(edits[0][1], json!("removeFromSplit"));
    world.acts.borrow_mut().extend(a.into_iter().filter(|v| v[0] != json!("perform")));
    let line = "layout: split sp: no room in the page area 1244×933 (w1 949…1523×933 , a2 260…941×933 , each pane 220 at least): nothing moved";
    assert!(s.done().iter().any(|l| l == line), "{:?}", s.done());
    let a = acts(&world);
    assert_eq!(
        named(&a, "push").last(),
        Some(&json!(["push", 1, r#"{"type":"toast","text":"Not enough room for that pane in Split View"}"#]))
    );
}

#[test]
fn a_split_made_in_a_larger_window_stays_whole_where_its_panes_have_little_room() {
    let (s, world, lib) = session();
    split_world(&s, &world, &lib);
    lib.put("splits", "sp", json!({ "panes": ["w1", "a2"] }));
    let narrow = |x: f64| Rect::new(x, 8.0, 180.0, 933.0);
    *world.panes.borrow_mut() = Some(("sp".into(), vec![("w1".into(), narrow(260.0)), ("a2".into(), narrow(448.0))]));
    let show = |kind: &str| {
        s.input(
            &json!({ "type": "library", "request": { "type": kind, "splitId": "sp", "item": "w1", "windowId": 1 } }),
        )
    };
    // Opened from another item, then again as it is, then with one pane alone on screen (separated, and put back by ⌘Z,
    // which shows the item in front): each time laid out in what there is, never out of the library's split.
    for (kind, shown, afresh) in [("showSplit", "other", true), ("showSplit", "w1", false), ("activateTab", "w1", true)]
    {
        if afresh {
            s.core().set_layout_of(1, None);
        }
        s.core().edit(Field::Shown, |st| st.shown.insert(1, shown.into()));
        let seen = pump(&s, &world, show(kind), &mut laid_out(&[]));
        let laid = seen.iter().find_map(|c| match c {
            Command::Engine { op, args, .. } if op == "setLayout" => Some(args.clone()),
            _ => None,
        });
        assert_eq!(laid.expect("laid out")["extras"][0]["rect"], json!([448.0, 8.0, 180.0, 933.0]));
        let l = s.core().layout_of(1).expect("a layout");
        assert_eq!((l.extras.len(), l.split.as_deref()), (1, Some("sp")));
    }
    let a = acts(&world);
    let out: Vec<Value> = named(&a, "perform").into_iter().filter(|e| e[1] == json!("removeFromSplit")).collect();
    assert!(out.is_empty(), "{out:?}");
    assert!(!named(&a, "push").iter().any(|p| p.to_string().contains("Not enough room")), "nothing said");
}

#[test]
fn a_pane_that_didnt_come_leaves_the_split_the_one_with_the_keys_keeps_them() {
    let (s, world, lib) = session();
    split_world(&s, &world, &lib);
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "w1".into()));
    lib.put("splits", "sp", json!({ "panes": ["w1", "a2"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("w1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("a2".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "a2", "windowId": 1 } }),
    );
    let seen = pump(&s, &world, out, &mut laid_out(&[("app:com.b", "below its window's minimum")]));
    assert_eq!(
        named(&acts(&world), "perform"),
        [json!(["perform", "removeFromSplit", { "windowId": 1, "tabId": "a2", "focus": "w1" }])]
    );
    assert!(s.done().contains(&"layout: a2: not shown (failed(place, \"below its window's minimum\"))".to_string()));
    assert!(
        s.done().contains(
            &"split sp: a2: out of the split (no room for it: below its window's minimum); the rest laid out again"
                .to_string()
        )
    );
    assert_eq!(s.core().layout_of(1), None, "main alone: no layout kept");
    // (The split not shown. The library's removal shows the rest; the item picked is shown alone only once it's out of
    // the split. In this world the removal isn't applied (its items aren't the library's own), so it's still a pane:
    // never shown alone while it is, the page drawing the split's boxes for it. The Swift world's real library takes
    // it out: split-tests.swift.)
    assert!(!kinds(&seen).contains(&"engine open".to_string()), "{:?}", kinds(&seen));
    assert!(s.done().contains(&"a2: its split sp not shown: not shown alone either".to_string()), "{:?}", s.done());
}

#[test]
fn a_pane_whose_window_didnt_open_stays_in_the_split_its_box_says_so_tried_again_when_shown() {
    let (s, world, lib) = session();
    split_world(&s, &world, &lib);
    lib.put("splits", "sp", json!({ "panes": ["w1", "a2"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("w1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("a2".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    let show = || {
        s.input(&json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "a2", "windowId": 1 } }))
    };
    // (The real screen, 2026-11-29 03:35:41: a Safari pane at Margin's launch, no full-screen Space within 6 s.)
    let why = "no full-screen Space of its own within 6 s";
    let seen = pump(&s, &world, show(), &mut laid_out(&[("app:com.b", why)]));
    let a = acts(&world);
    assert!(named(&a, "perform").is_empty(), "never out of the split: {:?}", named(&a, "perform"));
    assert!(
        !named(&a, "push").iter().any(|p| p[2].as_str().is_some_and(|t| t.contains("toast"))),
        "no toast: its box says so"
    );
    assert_eq!(named(&a, "setPanesUnopened"), [json!(["setPanesUnopened", 1, ["a2"]])]);
    assert!(
        s.done().contains(&format!(
            "split sp: a2: kept in the split (it didn't open: {why}); its box says so, tried again when it's shown"
        )),
        "{:?}",
        s.done()
    );
    let l = s.core().layout_of(1).expect("the split still this window's layout");
    assert_eq!((l.main.as_str(), l.focused.as_str(), l.split.as_deref()), ("w1", "w1", Some("sp")));
    assert_eq!(l.main_rect, Some(Rect::new(260.0, 8.0, 618.0, 933.0)), "main at its pane's rect");
    assert!(l.extras.is_empty());
    assert_eq!(s.core().shown_in(1).as_deref(), Some("w1"), "the keys main's");
    assert!(named(&a, "setFailed").is_empty(), "its box says it, no card over the pane that's there");
    // (Shown as the split: never the item picked alone after it.)
    assert!(!kinds(&seen).contains(&"engine open".to_string()), "{:?}", kinds(&seen));
    // Shown again (its row, the box's Try again): tried again; it comes, the box no longer says so.
    let _ = pump(&s, &world, show(), &mut laid_out(&[]));
    assert_eq!(named(&acts(&world), "setPanesUnopened"), [json!(["setPanesUnopened", 1, []])]);
    let l = s.core().layout_of(1).expect("a layout");
    assert_eq!((l.extras.len(), l.split.as_deref()), (1, Some("sp")));
    // Failed again, then something else shown in the window alone: forgotten.
    let _ = pump(&s, &world, show(), &mut laid_out(&[("app:com.b", why)]));
    assert_eq!(named(&acts(&world), "setPanesUnopened"), [json!(["setPanesUnopened", 1, ["a2"]])]);
    s.core().set_layout_of(1, None);
    assert_eq!(named(&acts(&world), "setPanesUnopened"), [json!(["setPanesUnopened", 1, []])]);
    // No room still leaves: a pane below its window's minimum is out of the split (the test above).
}

#[test]
fn a_layout_given_up_for_the_item_picked_since_says_nothing_and_keeps_nothing() {
    // (Tirth, 2026-11-30: an app of a split waits to start while ⌥⌘ are held, host/keys.rs; another item picked meanwhile,
    // the engine gives its open up: never "couldn't open" in its box, no layout kept, that item's show lays out.)
    let (s, world, lib) = session();
    split_world(&s, &world, &lib);
    lib.put("splits", "sp", json!({ "panes": ["w1", "a2"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("w1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("a2".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    let show = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "a2", "windowId": 1 } }),
    );
    let mut asked = Value::Null;
    let mut laid = laid_out(&[]);
    let seen = pump(&s, &world, show, &mut |c: &Command| match c {
        Command::Engine { op, args } if op == "setLayout" => {
            asked = Value::Object(args.clone());
            let mut v = laid(c);
            for row in v["results"].as_array_mut().into_iter().flatten() {
                if row[0] == json!("app:com.b") {
                    row[1] = json!({ "failed": "superseded", "why": "another item was picked" });
                }
            }
            v
        }
        c => laid(c),
    });
    assert!(kinds(&seen).contains(&"engine setLayout".to_string()), "{:?}", kinds(&seen));
    assert_eq!((asked["sessionWindow"].clone(), asked["item"].clone()), (json!(1), json!("a2")), "{asked}");
    let a = acts(&world);
    assert!(
        named(&a, "setPanesUnopened").iter().all(|p| p[2] == json!([])),
        "never said unopened: {:?}",
        named(&a, "setPanesUnopened")
    );
    assert!(s.done().contains(&"layout: w1: given up for the item picked since".to_string()), "{:?}", s.done());
    assert_eq!(s.core().layout_of(1), None, "no layout kept");
    assert!(named(&a, "setFailed").is_empty(), "given up, not failed: no card");
}

#[test]
fn a_profiles_fourth_pane_not_laid_out_its_panes_in_their_roles() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    for i in 0..5 {
        item(
            &lib,
            &format!("w{i}"),
            json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": format!("https://{i}/") }),
        );
    }
    let extras: Vec<Value> = (1..5).map(|i| json!([format!("w{i}"), "pane", 900, 8, 300, 933])).collect();
    let out = s.input(&json!({ "type": "call", "id": 1, "flow": "applyLayout", "args": { "window": 1, "main": "w0", "mainRect": null, "extras": extras, "focused": null, "split": null } }));
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    let Some(Command::Engine { args, .. }) =
        seen.iter().find(|c| matches!(c, Command::Engine { op, .. } if op == "setLayout"))
    else {
        panic!("{:?}", kinds(&seen))
    };
    let roles: Vec<Value> =
        json::array(args.get("extras")).into_iter().flatten().map(|e| e["target"]["role"].clone()).collect();
    assert_eq!(roles, [json!("pane1"), json!("pane2"), json!("pane3")], "three at most");
    assert_eq!(s.done()[0], "layout: w4: a profile's fourth pane: not laid out (three at most)");
}

#[test]
fn prepare_parks_the_other_windows_item_and_waits_for_full_screen_and_the_page_area() {
    let (s, world, lib) = session();
    world.windows.borrow_mut().push(2);
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    s.core().set_hosting(Some(2));
    s.core().edit(Field::Shown, |st| st.shown.insert(2, "a1".into()));
    world.not_full_screen.borrow_mut().push(1);
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    // (An app's item: no picture asked, its card the app's name: elsewhere.rs, the core's.)
    let seen = pump(&s, &world, out, &mut usual);
    assert_eq!(kinds(&seen), ["engine parkShown", "engine open"]);
    let a = acts(&world);
    let order: Vec<String> = a.iter().map(|v| v[0].as_str().unwrap_or("").to_string()).collect();
    let at = |n: &str| order.iter().position(|o| o == n).unwrap_or(usize::MAX);
    assert!(at("setHosted") < at("setElsewhere") && at("toFullScreen") < at("setAppMinimums"), "{order:?}");
    assert_eq!(named(&a, "setHosting"), [json!(["setHosting", 2, false]), json!(["setHosting", 1, true])]);
    assert_eq!(named(&a, "setElsewhere"), [json!(["setElsewhere", 2, "A", "com.a", null])]);
    assert_eq!(s.core().hosting(), Some(1));
    // (The card's line first, the core's own now: it was the Swift's, not in `done`.)
    assert_eq!(
        s.done()[0],
        "Margin's window 2: its item a1 shown in another window now: its card, until it's in front again"
    );
    assert_eq!(s.done()[1], "Margin's window 1 not in full screen (it always is while hosting is on: test): asked");
    // No page area within its wait: nothing opened, said, its looks remeasured (3 s at 0.05: 62 looks).
    *world.placement.borrow_mut() = None;
    item(&lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" } }));
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a2", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut usual);
    // (Its card then, the one shown before put away for it: failed.rs.)
    assert_eq!(kinds(&seen), ["engine parkShown"]);
    let last: Vec<String> = s.done().into_iter().rev().take(2).collect();
    let card = "Margin's window 1: a2 couldn't be shown: its card (no reason known)";
    assert_eq!(last, [card, "Margin's window 1: no page area (test)"]);
    assert_eq!(named(&acts(&world), "remeasure").len(), 62, "each of the wait's 62 looks");
}

#[test]
fn an_os_that_hosts_in_a_windowed_window_never_asks_for_full_screen_or_waits_for_its_layout() {
    // (Windows: every Margin window hosts as it is, windowed or maximized; its theme's own window buttons stay.)
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "hostsWindowed": true } }));
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    world.not_full_screen.borrow_mut().push(1);
    *world.layout_mode.borrow_mut() = Some("windowed".into());
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut usual);
    assert_eq!(kinds(&seen), ["engine open"]);
    let a = acts(&world);
    assert!(named(&a, "toFullScreen").is_empty(), "never into full screen");
    assert!(s.done().iter().all(|l| !l.contains("full screen") && !l.contains("full-screen layout")), "{:?}", s.done());
    assert_eq!(named(&a, "setHosting"), [json!(["setHosting", 1, true])]);
    // (The Mac's, unchanged: not in full screen, it's asked for.)
    let (s, world, lib) = session();
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    world.not_full_screen.borrow_mut().push(1);
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    pump(&s, &world, out, &mut usual);
    assert_eq!(named(&acts(&world), "toFullScreen").len(), 1);
}

fn page_with_split() -> Page {
    let mut page = Page::default();
    page.set_hosting(true);
    page.set_full_screen(true);
    let report = br#"{"insets":{"left":260,"top":8,"right":8,"bottom":8},"radius":6,"container":{"width":1512,"height":949},"mode":"fullscreen","pageHosted":true,"split":"sp","panes":[{"id":"w1","rect":[260,8,618,933]},{"id":"a2","rect":[886,8,618,933]}]}"#;
    assert!(page.set_layout_bytes(report).taken);
    page
}

#[test]
fn a_drags_frames_followed_from_the_page_in_the_core_one_placing_per_burst_after() {
    let (s, world, _) = session();
    world.follows.set(true);
    s.core().set_hosting(Some(1));
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) });
        st.open.insert("a2".into(), OpenItem { host: "app:com.b".into(), profile: None });
    });
    s.core().set_layout_of(
        1,
        Some(Layout {
            main: "w1".into(),
            main_rect: None,
            extras: vec![Extra { item: "a2".into(), role: "pane".into(), rect: Rect::ZERO }],
            focused: "w1".into(),
            split: Some("sp".into()),
        }),
    );
    let page = page_with_split();
    let content = Rect::new(0.0, 0.0, 1512.0, 949.0);
    let display = Some(Rect::new(0.0, 0.0, 1512.0, 982.0));
    let frame = Frame::Page { page: &page, content, display, card: None };
    // (Not dragged: one placing per burst.)
    assert_eq!(s.page_rect(1, &frame), PageRect::Queued);
    assert_eq!(s.page_rect(1, &frame), PageRect::Nothing, "one per burst");
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true, "divider": true }));
    assert_eq!(s.drag(), (Some(1), true));
    assert_eq!(
        s.done().last().map(String::as_str),
        Some("a split's divider dragged in Margin's window 1: the hosted window follows it live")
    );
    acts(&world);
    // (Every frame: the page area and each pane's rect, the card's after them, nothing queued.)
    // (The window's card in place, at where the page draws it.)
    let mut c = Card::new("s-default", 1, "w1", None, "https://c/", None);
    c.ready = true;
    s.core().set_card("s-default", Some(c));
    let card = Some(Rect::new(400.0, 100.0, 600.0, 500.0));
    let framed = Frame::Page { page: &page, content, display, card };
    assert_eq!(s.page_rect(1, &framed), PageRect::Followed);
    assert_eq!(
        acts(&world),
        [json!([
            "follow",
            1244.0,
            [
                ["safari:s-default", 260.0, 8.0, 618.0, 933.0],
                ["app:com.b", 886.0, 8.0, 618.0, 933.0],
                ["safari:s-default#card", 400.0, 100.0, 600.0, 500.0]
            ]
        ])]
    );
    // (The queued placing's turn came during the drag: held, the drag's end places.)
    let out = s.tick(0.0);
    assert!(out.start.is_empty(), "{:?}", out.start);
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": false }));
    assert_eq!(s.drag(), (None, false));
    let a = acts(&world);
    assert_eq!(named(&a, "dragging"), [json!(["dragging", false])]);
    assert_eq!(named(&a, "followsPage"), [json!(["followsPage", 1, false])]);
    let out = s.tick(0.0);
    let started: Vec<Command> = out.start.iter().map(|(_, c)| c.clone()).collect();
    assert_eq!(kinds(&started), ["engine pageRectChanged"], "the drag's end places once");
}

#[test]
fn a_placing_out_of_full_screen_shown_again_once_after_its_pause() {
    let (s, world, _) = session();
    s.core().set_hosting(Some(1));
    *world.shown.borrow_mut() = Some("app:com.b".into());
    world.hosted.borrow_mut().push("app:com.b".into());
    s.core().edit(Field::Labels, |st| st.labels.insert("app:com.b".into(), "B".into()));
    let out = s.input(&json!({ "type": "pageRect", "window": 1 }));
    assert!(out.ready);
    let w = world.clone();
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Engine { op, .. } if op == "pageRectChanged" => {
            *w.shown.borrow_mut() = None; // (it left full screen and didn't come back in)
            json!({ "placed": false })
        }
        Command::Engine { op, .. } if op == "show" => json!({ "failed": "full screen", "why": "it didn't" }),
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["engine pageRectChanged", "engine show"]);
    assert_eq!(
        s.done(),
        [
            "page area changed: 1244×933 (not fitted)",
            "app:com.b: not shown again after its placing failed (full screen: it didn't): hosted still, out of sight; its item is kept"
        ]
    );
    let a = acts(&world);
    assert_eq!(
        named(&a, "setShowing"),
        // (The last the hosting settled: nothing shown, its launcher.)
        [
            json!(["setShowing", 1, "B", "com.b", "usual"]),
            json!(["setShowing", 1, null, null, "usual"]),
            json!(["setShowing", 1, null, null, "usual"])
        ]
    );
    assert_eq!(named(&a, "clearCover").len(), 1, "the hosting settled once");
    assert_eq!(world.now.get(), 1.5, "after its pause");
}

#[test]
fn a_host_gone_out_of_every_layout_its_focus_back_to_main() {
    let (s, _, _) = session();
    let open = |i: &str, h: &str| (i.to_string(), OpenItem { host: h.into(), profile: None });
    s.core().edit(Field::Open, |st| st.open.extend([open("a", "app:a"), open("b", "app:b"), open("c", "app:c")]));
    let l = |main: &str, extras: &[&str], focused: &str| Layout {
        main: main.into(),
        main_rect: None,
        extras: extras.iter().map(|e| Extra { item: e.to_string(), role: "pane".into(), rect: Rect::ZERO }).collect(),
        focused: focused.into(),
        split: None,
    };
    s.core().set_layout_of(1, Some(l("a", &["b"], "b")));
    s.core().set_layout_of(2, Some(l("b", &["c"], "c")));
    s.core().set_layout_of(3, Some(l("c", &["b", "a"], "b")));
    s.input(&json!({ "type": "forgetInLayouts", "host": "app:b" }));
    // (Window 1's last other went: no layout; window 2's main went: none; window 3 keeps a, its focus back on main.)
    assert_eq!(s.core().read(|st| st.layouts.keys().copied().collect::<Vec<_>>()), [3]);
    let l3 = s.core().layout_of(3).expect("a layout");
    assert_eq!((l3.focused.as_str(), l3.extras.len(), l3.extras[0].item.as_str()), ("c", 1, "a"));
}

#[test]
fn a_theme_switch_gives_safari_a_head_start_then_follows_each_width_in_both_directions() {
    let (s, world, _) = session();
    world.follows.set(true);
    s.core().set_hosting(Some(1));
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    let keep = json!({ "width": 1262, "height": 941 });
    // Start under the old card before it moves. Each step grows toward the target, never past it.
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true, "keep": keep }));
    assert_eq!(s.drag(), (Some(1), true));
    assert_eq!(named(&acts(&world), "follow"), [json!(["follow", 1250.0, []])]);
    let step = |width: f64, expected: f64| {
        world.placement.borrow_mut().as_mut().unwrap().page.width = width;
        assert_eq!(s.page_rect(1, &Frame::Ports), PageRect::Followed);
        assert_eq!(named(&acts(&world), "follow"), [json!(["follow", expected, []])]);
    };
    step(1250.0, 1254.0);
    step(1256.0, 1258.0);
    step(1262.0, 1262.0);
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": false }));
    acts(&world);
    // A switch back while the previous placement is queued. Height grows while width shrinks.
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true, "keep": keep }));
    acts(&world);
    step(1258.0, 1258.0);
    step(1252.0, 1252.0);
    step(1244.0, 1244.0);
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": false }));
    acts(&world);
    // (No size kept, a drag of the sidebar's edge: nothing until its first frame.)
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true }));
    assert!(named(&acts(&world), "follow").is_empty());
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": false }));
    acts(&world);
    // (Under a covered route's band: its strip isn't known here, its first frame as before.)
    world.pane_band.set(Some(36.0));
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true, "keep": keep }));
    assert!(named(&acts(&world), "follow").is_empty());
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": false }));
    world.pane_band.set(None);
    acts(&world);
    // Other apps retain their original fixed-size motion.
    *world.shown.borrow_mut() = Some("app:com.a".into());
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true, "keep": keep }));
    assert_eq!(named(&acts(&world), "follow"), [json!(["follow", 1262.0, []])]);
    step(1252.0, 1262.0);
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": false }));
    acts(&world);
    // (Not followed live (the engine says so): held, nothing sent.)
    world.follows.set(false);
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true, "keep": keep }));
    assert!(named(&acts(&world), "follow").is_empty());
}

#[test]
fn a_drags_frame_only_the_layouts_panes_followed_a_panes_rect_kept_over_the_cards() {
    let (s, world, _) = session();
    world.follows.set(true);
    s.core().set_hosting(Some(1));
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    // (The card's window is a pane's host here too: the pane's rect is the one kept.)
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) });
        st.open
            .insert("a2".into(), OpenItem { host: "safari:s-default#card".into(), profile: Some("s-default".into()) });
        st.open.insert("x9".into(), OpenItem { host: "app:com.x".into(), profile: None });
    });
    s.core().set_layout_of(
        1,
        Some(Layout {
            main: "w1".into(),
            main_rect: None,
            extras: vec![Extra { item: "a2".into(), role: "pane".into(), rect: Rect::ZERO }],
            focused: "w1".into(),
            split: Some("sp".into()),
        }),
    );
    let mut c = Card::new("s-default", 1, "w1", None, "https://c/", None);
    c.ready = true;
    s.core().set_card("s-default", Some(c));
    let mut page = Page::default();
    page.set_hosting(true);
    page.set_full_screen(true);
    // (Its page lays out a third pane the layout hasn't: x9's, not followed.)
    let report = br#"{"insets":{"left":260,"top":8,"right":8,"bottom":8},"radius":6,"container":{"width":1512,"height":949},"mode":"fullscreen","pageHosted":true,"split":"sp","panes":[{"id":"w1","rect":[260,8,400,933]},{"id":"a2","rect":[668,8,400,933]},{"id":"x9","rect":[1076,8,428,933]}]}"#;
    assert!(page.set_layout_bytes(report).taken);
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true, "divider": true }));
    acts(&world);
    let content = Rect::new(0.0, 0.0, 1512.0, 949.0);
    let card = Some(Rect::new(400.0, 100.0, 600.0, 500.0));
    let frame = Frame::Page { page: &page, content, display: None, card };
    assert_eq!(s.page_rect(1, &frame), PageRect::Followed);
    assert_eq!(
        acts(&world),
        [json!([
            "follow",
            1244.0,
            [["safari:s-default", 260.0, 8.0, 400.0, 933.0], ["safari:s-default#card", 668.0, 8.0, 400.0, 933.0]]
        ])]
    );
}

#[test]
fn a_new_panes_loader_its_own_while_the_engine_lays_it_out_held_till_its_page_has_the_keys() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    item(&lib, "w1", json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://a/" }));
    item(&lib, "w2", json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://b/" }));
    lib.put("splits", "sp", json!({ "panes": ["w1", "w2"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("w1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("w2".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    s.core().edit(Field::SafariWindows, |st| {
        st.safari_windows.insert(("s-default".into(), Role::Main), 90);
        st.safari_windows.insert(("s-default".into(), Role::Pane(1)), 93);
    });
    // (Main's window shown already; the pane's window made by this layout.)
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    world.hosted.borrow_mut().push("safari:s-default".into());
    let during = std::cell::RefCell::new(None);
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "w2", "windowId": 1 } }),
    );
    let mut answer = laid_out(&[]);
    let seen = pump(&s, &world, out, &mut |c| {
        if matches!(c, Command::Engine { op, .. } if op == "setLayout") {
            *during.borrow_mut() =
                Some(s.core().read(|st| (st.panes_laying.get(&1).cloned(), st.reveal_held.contains(&1))));
        }
        answer(c)
    });
    let (laying, held) = during.borrow().clone().expect("laid out");
    // (Only the pane coming in: main isn't, this split not shown there before.)
    assert_eq!(
        laying.map(|m| m.into_iter().collect::<Vec<_>>()),
        Some(vec![("safari:s-default#pane1".to_string(), "w2".to_string())])
    );
    assert!(held, "its loader kept until its page has the keys");
    assert!(kinds(&seen).contains(&"engine focusPages".to_string()));
    assert!(s.core().read(|st| st.panes_laying.is_empty() && st.reveal_held.is_empty()), "both let go after");
}

/// A split of a Safari page (main: the profile's main window) and an app, as the page lays it out.
fn two_pane_split(s: &Session, world: &World, lib: &TestLibrary) {
    split_world(s, world, lib);
    lib.put("splits", "sp", json!({ "panes": ["w1", "a2"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("w1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("a2".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
}

/// Its app's pane picked (the split shown, the app focused).
fn show_a2(s: &Session) -> Out {
    s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "a2", "windowId": 1 } }),
    )
}

#[test]
fn a_splits_main_window_gone_while_its_tab_was_asked_for_laid_out_again_both_panes_shown() {
    // (2026-12-01 00:12:21.596: the split restored at launch, its main window gone while its tab was asked for, the
    // copy answering "Window not found"; the split never shown, its pane's item shown alone in a new main window under
    // the split's boxes, the session "one item".)
    let (s, world, lib) = session();
    two_pane_split(&s, &world, &lib);
    world.hosted.borrow_mut().push("app:com.b".into());
    let mut layouts = 0;
    let mut shows = 0;
    let mut laid = laid_out(&[]);
    let seen = pump(&s, &world, show_a2(&s), &mut |c: &Command| match c {
        Command::Engine { op, .. } if op == "setLayout" => {
            layouts += 1;
            world.hosted.borrow_mut().push("safari:s-default".into());
            laid(c)
        }
        Command::Ask { kind, .. } if kind == "hostShow" => {
            shows += 1;
            if shows == 1 {
                // (Its window gone as its tab was asked for: the engine's event says so, its host no longer hosted.)
                world.hosted.borrow_mut().retain(|h| h != "safari:s-default");
                return json!({ "error": "Invalid call to tabs.create(). Window not found." });
            }
            laid(c)
        }
        c => laid(c),
    });
    assert_eq!(layouts, 2, "laid out again once: {:?}", kinds(&seen));
    assert!(
        s.done().contains(
            &"split sp: w1: its window went while the split was laid out: laid out again, its window opened again"
                .to_string()
        ),
        "{:?}",
        s.done()
    );
    let l = s.core().layout_of(1).expect("the split this window's layout");
    assert_eq!((l.main.as_str(), l.split.as_deref(), l.extras.len()), ("w1", Some("sp"), 1), "both panes shown");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a2"), "the pane picked focused");
    assert!(!kinds(&seen).contains(&"engine open".to_string()), "never a pane alone: {:?}", kinds(&seen));
}

#[test]
fn a_splits_main_whose_window_didnt_open_kept_in_its_box_the_next_pane_main_never_a_pane_alone() {
    let (s, world, lib) = session();
    two_pane_split(&s, &world, &lib);
    // (Safari's window for main didn't open: the engine fails main, and with it the rest of that layout.)
    let mut layouts: Vec<Value> = Vec::new();
    let mut laid = laid_out(&[("safari:s-default", "Safari's extension wasn't asked for a window (no link)")]);
    let seen = pump(&s, &world, show_a2(&s), &mut |c: &Command| match c {
        Command::Engine { op, args } if op == "setLayout" => {
            layouts.push(args["main"].clone());
            laid(c)
        }
        c => laid(c),
    });
    assert_eq!(
        layouts,
        [
            json!({ "kind": "safari", "profile": "s-default", "role": "main" }),
            json!({ "kind": "app", "bundle": "com.b" })
        ],
        "not asked again (its window didn't go: it never opened); the app laid out as main"
    );
    let a = acts(&world);
    assert_eq!(named(&a, "setPanesUnopened").last(), Some(&json!(["setPanesUnopened", 1, ["w1"]])), "its box says so");
    assert!(named(&a, "perform").is_empty(), "never out of the split: {:?}", named(&a, "perform"));
    let l = s.core().layout_of(1).expect("the split still this window's layout");
    assert_eq!((l.main.as_str(), l.split.as_deref()), ("a2", Some("sp")));
    assert_eq!(l.main_rect, Some(Rect::new(886.0, 8.0, 618.0, 933.0)), "the app at its own pane's rect");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a2"));
    assert!(!kinds(&seen).contains(&"engine open".to_string()), "never a pane alone: {:?}", kinds(&seen));
    // Its box's Try Again (the split shown again for it): the app kept as main, w1 asked as a pane.
    let mut again: Vec<Value> = Vec::new();
    let mut laid = laid_out(&[]);
    let retry = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "w1", "windowId": 1 } }),
    );
    pump(&s, &world, retry, &mut |c: &Command| match c {
        Command::Engine { op, args } if op == "setLayout" => {
            again.push(args.clone().into());
            laid(c)
        }
        c => laid(c),
    });
    assert_eq!(again.len(), 1);
    assert_eq!(again[0]["main"], json!({ "kind": "app", "bundle": "com.b" }));
    let l = s.core().layout_of(1).expect("a layout");
    assert_eq!((l.split.as_deref(), l.extras.len()), (Some("sp"), 1), "both shown");
    assert_eq!(named(&acts(&world), "setPanesUnopened").last(), Some(&json!(["setPanesUnopened", 1, []])));
}

#[test]
fn a_splits_app_that_quits_leaves_its_pane_unopened_and_the_other_in_front() {
    // (The whole layout went with its main one, or with the last other: the pane left stayed at its old place when the
    // sidebar was dragged then, no row was lit, and the page drew no split round it.)
    let gone = |host: &str, left: &str, item: &str, stays: &str| {
        let (s, world, lib) = session();
        two_pane_split(&s, &world, &lib);
        pump(&s, &world, show_a2(&s), &mut laid_out(&[]));
        assert_eq!(s.core().shown_in(1).as_deref(), Some("a2"));
        *world.shown.borrow_mut() = Some(left.into());
        let out = s.input(&json!({ "type": "hostEvent", "kind": "quitByUser", "host": host }));
        pump(&s, &world, out, &mut laid_out(&[]));
        let l = s.core().layout_of(1).expect("the split still this window's layout");
        assert_eq!((l.split.as_deref(), l.main.as_str(), l.focused.as_str()), (Some("sp"), stays, stays));
        assert!(l.extras.is_empty() && l.main_rect.is_some(), "the pane left at its own rect: {l:?}");
        assert_eq!(s.core().shown_in(1).as_deref(), Some(stays), "the one left in front");
        let a = acts(&world);
        assert_eq!(
            named(&a, "setPanesUnopened").last(),
            Some(&json!(["setPanesUnopened", 1, [item]])),
            "its box says so"
        );
        (s, world)
    };
    let (s, world) = gone("app:com.b", "safari:s-default", "a2", "w1");
    // (Try Again in its box, or its row picked: both shown.)
    pump(&s, &world, show_a2(&s), &mut laid_out(&[]));
    let l = s.core().layout_of(1).expect("a layout");
    assert_eq!((l.split.as_deref(), l.extras.len()), (Some("sp"), 1), "both shown again");
    assert_eq!(named(&acts(&world), "setPanesUnopened").last(), Some(&json!(["setPanesUnopened", 1, []])));
    gone("safari:s-default", "app:com.b", "w1", "a2");
}

#[test]
fn a_splits_main_that_didnt_open_picked_itself_the_rest_laid_out_all_the_same() {
    // (2026-12-24 05:39, Margin's start: the split seen last, its main picked and that app open outside Margin. Laid out
    // again with the other pane as main, the first was taken for an item picked since: "nothing moved", the other's window
    // over a page that said nothing was shown.)
    let (s, world, lib) = session();
    two_pane_split(&s, &world, &lib);
    let show = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "w1", "windowId": 1 } }),
    );
    let seen = pump(&s, &world, show, &mut laid_out(&[("safari:s-default", "open outside Margin")]));
    assert!(!s.done().iter().any(|l| l.contains("picked since")), "{:?}", s.done());
    let l = s.core().layout_of(1).expect("the split this window's layout");
    assert_eq!((l.main.as_str(), l.focused.as_str(), l.split.as_deref()), ("a2", "a2", Some("sp")));
    assert_eq!(l.main_rect, Some(Rect::new(886.0, 8.0, 618.0, 933.0)), "at its own pane's rect");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a2"));
    assert_eq!(named(&acts(&world), "setPanesUnopened").last(), Some(&json!(["setPanesUnopened", 1, ["w1"]])));
    assert!(!kinds(&seen).contains(&"engine open".to_string()), "{:?}", kinds(&seen));
}

#[test]
fn a_split_none_of_whose_panes_opened_ends_never_a_pane_alone() {
    let (s, world, lib) = session();
    two_pane_split(&s, &world, &lib);
    let why = "no full-screen Space of its own within 6 s";
    let mut layouts = 0;
    let failing = [("safari:s-default", why), ("app:com.b", why)];
    let mut laid = laid_out(&failing);
    let seen = pump(&s, &world, show_a2(&s), &mut |c: &Command| match c {
        Command::Engine { op, .. } if op == "setLayout" => {
            layouts += 1;
            laid(c)
        }
        c => laid(c),
    });
    assert_eq!(layouts, 2, "each pane tried as main once");
    assert!(s.done().contains(&"split sp: no pane's window opened: not shown".to_string()), "{:?}", s.done());
    assert!(s.done().contains(&"a2: its split sp not shown: not shown alone either".to_string()), "{:?}", s.done());
    assert_eq!(s.core().layout_of(1), None);
    assert!(!kinds(&seen).contains(&"engine open".to_string()), "never a pane alone: {:?}", kinds(&seen));
}

// ---- Chrome's and Edge's panes: each its item's own window (feat/core-chromium-splits) ----

/// Two Edge items `w1`, `w2` in split `sp`, with windows of their own (popups), laid out side by side (or stacked).
fn edge_split_world(stacked: bool) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["edge"], "itemWindows": ["edge"], "itemWindowType": "popup" } }));
    world.profiles.borrow_mut().push("p-e1".into());
    for (i, url) in [("w1", "https://a/"), ("w2", "https://b/")] {
        item(
            &lib,
            i,
            json!({ "target": { "kind": "web", "browser": "edge", "profile": "p-e1" }, "url": url, "title": i }),
        );
    }
    lib.put("splits", "sp", json!({ "panes": ["w1", "w2"] }));
    let rects = if stacked {
        vec![("w1".into(), Rect::new(260.0, 8.0, 1244.0, 460.0)), ("w2".into(), Rect::new(260.0, 476.0, 1244.0, 465.0))]
    } else {
        vec![("w1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("w2".into(), Rect::new(886.0, 8.0, 618.0, 933.0))]
    };
    *world.panes.borrow_mut() = Some(("sp".into(), rects));
    (s, world, lib)
}

/// The engine's layout of Chrome's and Edge's items: each host its item's window (`<browser>:<profile>@<item>`), made by
/// its copy (its window `90 + n`) and shown.
fn item_layout(s: &Session) -> impl FnMut(&Command) -> Value + '_ {
    let core = s.core();
    move |c| match c {
        Command::Engine { op, args } if op == "setLayout" => {
            let mut hosts = vec![args["main"].clone()];
            hosts.extend(json::array(args.get("extras")).into_iter().flatten().map(|e| e["target"].clone()));
            let results: Vec<Value> = hosts
                .iter()
                .map(|t| {
                    let item = t["item"].as_str().unwrap_or("").to_string();
                    let id =
                        format!("{}:{}@{item}", t["kind"].as_str().unwrap_or(""), t["profile"].as_str().unwrap_or(""));
                    let n: i64 = item.trim_start_matches('w').parse().unwrap_or(0);
                    core.edit(Field::SafariWindows, |st| {
                        st.item_windows.entry(item.clone()).or_insert(("p-e1".into(), 90 + n));
                    });
                    json!([id, { "shown": id, "placed": true }, format!("shown({id}, placed: true)")])
                })
                .collect();
            json!({ "results": results })
        }
        Command::Engine { op, .. } if op == "focusPages" => Value::Null,
        c => usual(c),
    }
}

fn show_split(s: &Session, world: &World, item: &str, answer: &mut dyn FnMut(&Command) -> Value) -> Vec<Command> {
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": item, "windowId": 1 } }),
    );
    pump(s, world, out, answer)
}

#[test]
fn an_edge_split_lays_out_each_pane_as_its_items_own_window_a_switch_window_moves_alone() {
    let (s, world, _lib) = edge_split_world(false);
    let mut engine = item_layout(&s);
    let seen = show_split(&s, &world, "w2", &mut engine);
    let Some(Command::Engine { args, .. }) =
        seen.iter().find(|c| matches!(c, Command::Engine { op, .. } if op == "setLayout"))
    else {
        panic!("{:?}", kinds(&seen))
    };
    assert_eq!(args["main"], json!({ "kind": "edge", "profile": "p-e1", "role": "main", "item": "w1" }));
    assert_eq!(
        args["extras"],
        json!([{ "target": { "kind": "edge", "profile": "p-e1", "role": "main", "item": "w2" }, "role": "pane", "rect": [886.0, 8.0, 618.0, 933.0] }])
    );
    assert_eq!(args["focused"], json!("edge:p-e1@w2"));
    let shows: Vec<i64> = seen
        .iter()
        .filter_map(|c| match c {
            Command::Ask { kind, payload, .. } if kind == "hostShow" => payload["windowId"].as_i64(),
            _ => None,
        })
        .collect();
    assert_eq!(shows, [91, 92], "each item shown once in its own window: {:?}", kinds(&seen));
    assert_eq!(s.core().open_item("w1").map(|o| o.host), Some("edge:p-e1@w1".into()));
    assert_eq!(s.core().open_item("w2").map(|o| o.host), Some("edge:p-e1@w2".into()));
    let l = s.core().layout_of(1).expect("a layout");
    assert_eq!((l.split.as_deref(), l.focused.as_str()), (Some("sp"), "w2"));
    // Shown again, its windows hosted: window moves alone, nothing asked of the copy (#43).
    world.hosted.borrow_mut().extend(["edge:p-e1@w1".to_string(), "edge:p-e1@w2".to_string()]);
    s.core().set_layout_of(1, None);
    let seen = show_split(&s, &world, "w1", &mut engine);
    assert!(kinds(&seen).contains(&"engine setLayout".to_string()), "{:?}", kinds(&seen));
    assert!(!kinds(&seen).contains(&"ask hostShow".to_string()), "never a tab switched: {:?}", kinds(&seen));
}

// Stacked Chrome or Edge panes: refused until the page draws Chromium's band between them (MacPro: no build ever shows
// a pane's band), before anything moves; the item alone instead.
#[test]
fn a_stacked_edge_split_is_refused_before_anything_moves() {
    let (s, world, _lib) = edge_split_world(true);
    let mut engine = item_layout(&s);
    let seen = show_split(&s, &world, "w1", &mut engine);
    assert!(!kinds(&seen).contains(&"engine setLayout".to_string()), "{:?}", kinds(&seen));
    assert!(s.done().iter().any(|l| l.contains("stacked")), "{:?}", s.done());
}

/// The stacked split's panes with `gap` between them (the upper pane 460 tall from 8).
fn stacked_rects(gap: f64) -> PaneLayout {
    let y = 8.0 + 460.0 + gap;
    (
        "sp".into(),
        vec![
            ("w1".into(), Rect::new(260.0, 8.0, 1244.0, 460.0)),
            ("w2".into(), Rect::new(260.0, y, 1244.0, 941.0 - y)),
        ],
    )
}

// The page draws Chromium's band above a stacked Chrome or Edge pane (`hostBand`, the band Margin's window knows): a gap
// at least that band lays the split out, the lower pane's window at its pane (its band in the gap, under Margin's window).
#[test]
fn a_stacked_edge_split_is_laid_out_once_its_page_draws_the_band_between_them() {
    let (s, world, _lib) = edge_split_world(true);
    world.pane_band.set(Some(70.0));
    *world.panes.borrow_mut() = Some(stacked_rects(70.0));
    let mut engine = item_layout(&s);
    let seen = show_split(&s, &world, "w1", &mut engine);
    let Some(Command::Engine { args, .. }) =
        seen.iter().find(|c| matches!(c, Command::Engine { op, .. } if op == "setLayout"))
    else {
        panic!("{:?} {:?}", kinds(&seen), s.done())
    };
    assert_eq!(args["extras"][0]["rect"], json!([260.0, 538.0, 1244.0, 403.0]));
}

// A gap short of the band (the page not yet told it, or a theme's): the page asked to lay out again until it draws it,
// within the page's wait; drawn, laid out.
#[test]
fn a_stacked_edge_splits_short_gap_waits_for_its_page_to_draw_the_band() {
    let (s, world, _lib) = edge_split_world(true);
    world.pane_band.set(Some(70.0));
    *world.relayout.borrow_mut() = Some(stacked_rects(70.0));
    let mut engine = item_layout(&s);
    let seen = show_split(&s, &world, "w1", &mut engine);
    assert!(kinds(&seen).contains(&"engine setLayout".to_string()), "{:?} {:?}", kinds(&seen), s.done());
    assert!(!named(&acts(&world), "remeasure").is_empty());
}

// Never drawn within the wait (or no band known): refused before anything moves, said with the gap and the band.
#[test]
fn a_stacked_edge_split_whose_page_never_draws_the_band_is_refused() {
    let (s, world, _lib) = edge_split_world(true);
    world.pane_band.set(Some(70.0));
    let mut engine = item_layout(&s);
    let seen = show_split(&s, &world, "w1", &mut engine);
    assert!(!kinds(&seen).contains(&"engine setLayout".to_string()), "{:?}", kinds(&seen));
    assert!(
        s.done().iter().any(|l| l.contains("stacked") && l.contains("gap 8") && l.contains("band 70")),
        "{:?}",
        s.done()
    );
}

// The Mac's: nothing measures the band (`Options::item_band` says it: its popups' title bar).
#[test]
fn a_stacked_split_is_laid_out_in_a_gap_that_holds_the_platforms_own_band() {
    let (s, world, _lib) = edge_split_world(true);
    s.input(&json!({ "type": "options", "options": { "itemBand": 33 } }));
    *world.panes.borrow_mut() = Some(stacked_rects(33.0));
    let mut engine = item_layout(&s);
    let seen = show_split(&s, &world, "w1", &mut engine);
    assert!(kinds(&seen).contains(&"engine setLayout".to_string()), "{:?} {:?}", kinds(&seen), s.done());
    // Short of it: refused, as with a band the page draws.
    let (s, world, _lib) = edge_split_world(true);
    s.input(&json!({ "type": "options", "options": { "itemBand": 33 } }));
    let mut engine = item_layout(&s);
    let seen = show_split(&s, &world, "w1", &mut engine);
    assert!(!kinds(&seen).contains(&"engine setLayout".to_string()), "{:?}", kinds(&seen));
    assert!(s.done().iter().any(|l| l.contains("gap 8") && l.contains("band 33")), "{:?}", s.done());
}

/// `edge_split_world`, its items naming no profile, where any does (the Mac: Settings picks the browser, not its profile).
fn any_profile_world(linked: &[&str]) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = edge_split_world(false);
    s.input(&json!({ "type": "options", "options": { "anyBrowserProfile": true } }));
    for (i, url) in [("w1", "https://a/"), ("w2", "https://b/")] {
        item(
            &lib,
            i,
            json!({ "target": { "kind": "web", "browser": "edge", "profile": null }, "url": url, "title": i }),
        );
    }
    *world.profiles.borrow_mut() = linked.iter().map(|p| p.to_string()).collect();
    (s, world, lib)
}

/// `show_split` with the waker's `ensureLinked` answered (`links`: the profile its browser's start links, if any): what
/// was asked of the waker, and everything seen.
fn show_split_linking(s: &Session, world: &Rc<World>, item: &str, links: Option<&str>) -> (Vec<Value>, Vec<Command>) {
    let mut asked = Vec::new();
    let mut engine = item_layout(s);
    let seen = show_split(s, world, item, &mut |c| match c {
        Command::Waker { op, args, .. } if op == "ensureLinked" => {
            asked.push(Value::Object(args.clone()));
            let Some(p) = links else { return json!({ "linked": false, "why": "start" }) };
            world.profiles.borrow_mut().push(p.into());
            json!({ "linked": true, "profile": p })
        }
        c => engine(c),
    });
    (asked, seen)
}

fn layout_args(seen: &[Command]) -> Option<&json::Object> {
    seen.iter().find_map(|c| match c {
        Command::Engine { op, args, .. } if op == "setLayout" => Some(args),
        _ => None,
    })
}

#[test]
fn a_split_whose_pages_name_no_profile_is_laid_out_in_its_browsers_first_copy() {
    let (s, world, _lib) = any_profile_world(&["p-e2", "p-e1"]);
    let list = s.core().cover_list(1, "w1").expect("a split's panes");
    assert_eq!(list.iter().map(|p| (p.item.as_str(), p.hold)).collect::<Vec<_>>(), [("w1", true), ("w2", true)]);
    let (asked, seen) = show_split_linking(&s, &world, "w2", None);
    assert!(asked.is_empty(), "linked already: nothing asked: {asked:?}");
    let args = layout_args(&seen).unwrap_or_else(|| panic!("{:?} {:?}", kinds(&seen), s.done()));
    assert_eq!(args["main"], json!({ "kind": "edge", "profile": "p-e1", "role": "main", "item": "w1" }));
    assert_eq!(args["extras"][0]["target"], json!({ "kind": "edge", "profile": "p-e1", "role": "main", "item": "w2" }));
    assert_eq!(args["focused"], json!("edge:p-e1@w2"));
    assert_eq!(s.core().layout_of(1).and_then(|l| l.split).as_deref(), Some("sp"));
}

#[test]
fn a_pages_own_windows_profile_is_kept_while_its_copy_is_linked() {
    let (s, world, _lib) = any_profile_world(&["p-e1", "p-e2"]);
    s.core().edit(Field::SafariWindows, |st| {
        st.item_windows.insert("w1".into(), ("p-e2".into(), 91));
    });
    let now = |i: &str| s.core().browser_profile_now(i, "edge", None);
    assert_eq!(now("w1").as_deref(), Some("p-e2"), "its window's");
    assert_eq!(now("w2").as_deref(), Some("p-e1"), "none yet: the first copy linked");
    world.profiles.borrow_mut().retain(|p| p != "p-e2");
    assert_eq!(now("w1").as_deref(), Some("p-e1"), "its copy gone");
    s.input(&json!({ "type": "options", "options": { "anyBrowserProfile": false } }));
    assert_eq!(now("w2"), None, "Windows: a page names its profile");
}

#[test]
fn a_splits_browser_is_started_once_before_its_panes_are_laid_out() {
    let (s, world, _lib) = any_profile_world(&[]);
    // (Its loaders at once, while its browser starts: each pane a window to open, its browser's icon.)
    let list = s.core().cover_list(1, "w1").expect("a split's panes");
    let edge = Some("com.microsoft.edgemac".to_string());
    assert_eq!(
        list.iter().map(|p| (p.item.as_str(), p.app.clone(), p.hold)).collect::<Vec<_>>(),
        [("w1", edge.clone(), true), ("w2", edge, true)]
    );
    let (asked, seen) = show_split_linking(&s, &world, "w1", Some("p-e9"));
    assert_eq!(asked, [json!({ "profile": "", "browser": "edge" })], "once for both panes");
    let args = layout_args(&seen).unwrap_or_else(|| panic!("{:?} {:?}", kinds(&seen), s.done()));
    assert_eq!(args["main"]["profile"], "p-e9");
    assert_eq!(args["extras"][0]["target"]["profile"], "p-e9");
}

#[test]
fn a_split_whose_browser_cant_be_linked_says_so_once_and_keeps_what_else_it_has() {
    // Nothing else in it: not shown, the person told once.
    let (s, world, _lib) = any_profile_world(&[]);
    let (asked, seen) = show_split_linking(&s, &world, "w1", None);
    assert_eq!(asked.len(), 1);
    assert!(layout_args(&seen).is_none(), "{:?}", kinds(&seen));
    let said = |s: &Session, what: &str| s.done().iter().filter(|l| l.contains(what)).count();
    assert_eq!(said(&s, "not linked nor started"), 1, "{:?}", s.done());
    // An app beside them: laid out alone, the page's pane kept in the split unopened.
    let (s, world, lib) = any_profile_world(&[]);
    item(&lib, "w3", json!({ "target": { "kind": "app", "bundleId": "com.x", "name": "X" }, "title": "X" }));
    lib.put("splits", "sp", json!({ "panes": ["w2", "w3"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("w2".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("w3".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    let mut asked = 0;
    let seen = show_split(&s, &world, "w3", &mut |c| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => {
            asked += 1;
            json!({ "linked": false, "why": "start" })
        }
        Command::Engine { op, .. } if op == "setLayout" => {
            json!({ "results": [["app:com.x", { "shown": "app:com.x", "placed": true }, "shown"]] })
        }
        c => usual(c),
    });
    assert_eq!(asked, 1);
    let args = layout_args(&seen).unwrap_or_else(|| panic!("{:?} {:?}", kinds(&seen), s.done()));
    assert_eq!(args["main"]["kind"], "app");
    assert_eq!(args["extras"], json!([]));
    let boxes = named(&acts(&world), "setPanesUnopened");
    assert_eq!(boxes.last(), Some(&json!(["setPanesUnopened", 1, ["w2"]])), "{boxes:?}");
}

// A split of Chrome's or Edge's items covered pane by pane (`PickHold::Panes`, where Margin's window draws panes): each
// pane its item's own window, held until it's there; the picks' hosts named as the layout names them.
#[test]
fn an_edge_splits_panes_covered_each_its_items_window() {
    let (s, world, _lib) = edge_split_world(false);
    let list = s.core().cover_list(1, "w1").expect("a split's panes");
    assert_eq!(list.iter().map(|p| (p.item.as_str(), p.hold)).collect::<Vec<_>>(), [("w1", true), ("w2", true)]);
    world.hosted.borrow_mut().push("edge:p-e1@w2".into());
    let list = s.core().cover_list(1, "w1").expect("a split's panes");
    assert_eq!(list.iter().map(|p| (p.item.as_str(), p.hold)).collect::<Vec<_>>(), [("w1", true), ("w2", false)]);
}

/// Two Safari pages of one profile in a split, the dropped one first (a row dropped on the page's left or top edge,
/// docs/FLEX-SPLIT.md step 2: `[d, v]`), `v` the page shown alone in its profile's main window before.
fn dropped_left_world(s: &Session, world: &World, lib: &TestLibrary) {
    world.profiles.borrow_mut().push("s-default".into());
    for (i, url) in [("v", "https://v/"), ("d", "https://d/")] {
        item(
            lib,
            i,
            json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": url, "title": i }),
        );
    }
    lib.put("splits", "sp", json!({ "panes": ["d", "v"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("d".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("v".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
    world.hosted.borrow_mut().push("safari:s-default".into());
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "v".into()));
}

// A row dropped beside the page seen, on its left (fix/split-drop-smooth, 2026-12-20): the page seen keeps its window
// (its profile's main), only the dropped one's window is made (`#pane1`); never the dropped one made main and the page
// seen moved into a new window under a loader. The cover, the pick's hosts and the layout name the windows alike.
#[test]
fn a_row_dropped_beside_the_page_seen_keeps_that_page_in_its_window_the_new_pane_alone_opened() {
    let (s, world, lib) = session();
    dropped_left_world(&s, &world, &lib);
    let core = s.core();
    assert!(core.split_of_item("d").is_some(), "the split");
    let both = ["d".to_string(), "v".to_string()];
    assert_eq!(core.split_main(1, "sp", &both, &both).as_deref(), Some("v"), "the page seen: main");
    // (Another window, nothing of the split shown there: its first web pane, as before.)
    assert_eq!(core.split_main(2, "sp", &both, &both).as_deref(), Some("d"));
    assert_eq!(core.split_main(1, "sp", &both, &both[..1]).as_deref(), Some("d"), "the page seen not a web pane of it");
    let list = core.cover_list(1, "d").expect("a split's panes");
    assert_eq!(
        list.iter().map(|p| (p.item.as_str(), p.hold, p.stays)).collect::<Vec<_>>(),
        [("d", true, false), ("v", false, true)],
        "listed in the split's order: the new pane's window (#pane1) to make, held; the page seen in its main window, kept seen"
    );
    let facts = core.pick_facts(1, "d", false);
    assert!(facts.split_shows && !facts.all_hosted, "{facts:?}");
    assert_eq!(super::screen::pick_hold(&facts), super::screen::PickHold::Panes);
    // (Its pane window there already: every window the pick needs hosted.)
    world.hosted.borrow_mut().push("safari:s-default#pane1".into());
    assert!(core.pick_facts(1, "d", false).all_hosted);
    world.hosted.borrow_mut().retain(|h| h != "safari:s-default#pane1");
    // Shown: the layout's main is the page seen, the dropped one its pane.
    let mut laid = laid_out(&[]);
    let mut mains: Vec<String> = Vec::new();
    let seen = show_split(&s, &world, "d", &mut |c: &Command| {
        if let Command::Engine { op, args } = c
            && op == "setLayout"
        {
            mains.push(args["main"]["role"].as_str().unwrap_or("main").to_string());
            // (The engine makes the pane's window as it lays it out: the copy's.)
            core.edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Pane(1)), 91));
        }
        laid(c)
    });
    let l = core.layout_of(1).unwrap_or_else(|| panic!("laid out: {:?} {:?}", kinds(&seen), s.done()));
    assert_eq!((l.main.as_str(), l.split.as_deref()), ("v", Some("sp")), "{:?}", s.done());
    assert_eq!(
        l.extras.iter().map(|e| e.item.as_str()).collect::<Vec<_>>(),
        ["d"],
        "{l:?} {:?} {:?}",
        kinds(&seen),
        s.done()
    );
    assert_eq!(mains, ["main"], "the page seen's window as main: {mains:?}");
}

// A split grown by a pane dropped on its left (Tirth, 2026-12-20: "it loaded all split tabs for some reason, when the
// other 2 should've just resized"): the panes it had keep their windows (main, `#pane1`), the new one gets the next
// (`#pane2`), never `#pane1` with the page that was there moved into a new window; the cover keeps both seen, each
// with its host named, and holds only the new pane.
#[test]
fn a_split_grown_keeps_each_pane_in_its_window_and_seen_only_the_new_one_loads() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    for (i, url) in [("a", "https://a/"), ("b", "https://b/"), ("c", "https://c/")] {
        item(
            &lib,
            i,
            json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": url, "title": i }),
        );
    }
    // (c dropped on the split's left: the library's split is [c, a, b].)
    lib.put("splits", "sp", json!({ "panes": ["c", "a", "b"] }));
    let core = s.core();
    core.edit(Field::Layouts, |st| {
        st.layouts.insert(
            1,
            Layout {
                main: "a".into(),
                main_rect: None,
                extras: vec![Extra { item: "b".into(), role: "pane".into(), rect: Rect::ZERO }],
                focused: "b".into(),
                split: Some("sp".into()),
            },
        )
    });
    world.hosted.borrow_mut().extend(["safari:s-default".to_string(), "safari:s-default#pane1".to_string()]);
    core.edit(Field::Shown, |st| st.shown.insert(1, "b".into()));
    let all = ["c".to_string(), "a".to_string(), "b".to_string()];
    assert_eq!(core.split_laid_order(1, "sp", &all, "a"), ["a", "b", "c"], "the panes it had first, as they were");
    // (Another window, or another split laid out there: the split's order, as before.)
    assert_eq!(core.split_laid_order(2, "sp", &all, "a"), ["a", "c", "b"]);
    assert_eq!(core.split_laid_order(1, "other", &all, "a"), ["a", "c", "b"]);
    let list = core.cover_list(1, "c").expect("a split's panes");
    assert_eq!(
        list.iter().map(|p| (p.item.as_str(), p.hold, p.stays, p.host.as_deref())).collect::<Vec<_>>(),
        [
            ("c", true, false, None),
            ("a", false, true, Some("safari:s-default")),
            ("b", false, true, Some("safari:s-default#pane1")),
        ],
        "c's window (#pane2) to make, held; a and b kept seen in their windows"
    );
}

// The split laid out there already keeps its main whatever is shown (`split_main`'s first rule).
#[test]
fn a_splits_main_is_the_one_laid_out_there_already() {
    let (s, world, lib) = session();
    dropped_left_world(&s, &world, &lib);
    let core = s.core();
    let both = ["d".to_string(), "v".to_string()];
    let mut laid = laid_out(&[]);
    show_split(&s, &world, "d", &mut laid);
    assert_eq!(core.layout_of(1).map(|l| l.main), Some("v".to_string()));
    core.edit(Field::Shown, |st| st.shown.insert(1, "d".into()));
    assert_eq!(core.split_main(1, "sp", &both, &both).as_deref(), Some("v"), "laid out so already: kept");
}

// A placing queued behind a split's layout (its page laid out again as the layout ended) that would send what the
// layout just placed moves nothing: skipped, once, never the windows placed again after the hold for nothing
// (fix/split-drop-smooth, 2026-12-20). Rects changed: placed. A later change back to them: placed (one placing skipped).
#[test]
fn a_placing_queued_behind_a_splits_layout_that_sends_the_same_is_skipped_once() {
    let (s, world, lib) = session();
    dropped_left_world(&s, &world, &lib);
    let core = s.core();
    show_split(&s, &world, "d", &mut laid_out(&[]));
    assert_eq!(core.layout_of(1).and_then(|l| l.split), Some("sp".to_string()));
    core.set_hosting(Some(1));
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    let placings = |s: &Session| {
        let out = s.input(&json!({ "type": "pageRect", "window": 1 }));
        let seen = pump(s, &world, out, &mut |c| match c {
            Command::Engine { op, .. } if op == "pageRectChanged" => json!({ "placed": true }),
            c => usual(c),
        });
        kinds(&seen).iter().filter(|k| *k == "engine pageRectChanged").count()
    };
    assert_eq!(placings(&s), 0, "as just placed: {:?}", s.done());
    assert!(s.done().iter().any(|l| l == "page area changed: as just placed: not placed again"), "{:?}", s.done());
    assert_eq!(placings(&s), 1, "once only: the next placing goes");
    // (Just placed by that placing, the same again: skipped too; then its panes laid out elsewhere: placed.)
    assert_eq!(placings(&s), 0);
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("d".into(), Rect::new(260.0, 8.0, 500.0, 933.0)), ("v".into(), Rect::new(768.0, 8.0, 736.0, 933.0))],
    ));
    assert_eq!(placings(&s), 1, "other rects: placed");
}

#[test]
fn releasing_back_at_the_original_split_after_a_live_move_still_places() {
    let (s, world, lib) = session();
    dropped_left_world(&s, &world, &lib);
    show_split(&s, &world, "d", &mut laid_out(&[]));
    s.core().set_hosting(Some(1));
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    world.follows.set(true);
    let initial = world.panes.borrow().clone();
    s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": true, "divider": true }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("d".into(), Rect::new(260.0, 8.0, 500.0, 933.0)), ("v".into(), Rect::new(768.0, 8.0, 736.0, 933.0))],
    ));
    assert_eq!(s.page_rect(1, &Frame::Ports), PageRect::Followed);
    *world.panes.borrow_mut() = initial;
    assert_eq!(s.page_rect(1, &Frame::Ports), PageRect::Followed);
    let out = s.input(&json!({ "type": "sidebarResizing", "window": 1, "on": false }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Engine { op, .. } if op == "pageRectChanged" => json!({ "placed": true }),
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["engine pageRectChanged"]);
}

// The page removes Safari's 52 pt band while setLayout is still opening windows. A first
// show can get that measurement before the engine has any shown window to notify.
#[test]
fn a_split_remeasured_while_its_windows_open_uses_the_new_rects_once() {
    for queued in [false, true] {
        let (s, world, lib) = session();
        dropped_left_world(&s, &world, &lib);
        let core = s.core();
        *world.panes.borrow_mut() = Some((
            "sp".into(),
            vec![
                ("d".into(), Rect::new(260.0, 8.0, 1244.0, 440.0)),
                ("v".into(), Rect::new(260.0, 500.0, 1244.0, 441.0)),
            ],
        ));
        let mut engine = laid_out(&[]);
        let mut placed = Vec::new();
        let seen = show_split(&s, &world, "d", &mut |c| {
            if let Command::Engine { op, args } = c {
                if op == "setLayout" {
                    assert_eq!(args["mainRect"], json!([260.0, 500.0, 1244.0, 441.0]));
                    *world.panes.borrow_mut() = Some((
                        "sp".into(),
                        vec![
                            ("d".into(), Rect::new(260.0, 8.0, 1244.0, 462.0)),
                            ("v".into(), Rect::new(260.0, 478.0, 1244.0, 463.0)),
                        ],
                    ));
                    core.edit(Field::SafariWindows, |st| {
                        st.safari_windows.insert(("s-default".into(), Role::Pane(1)), 91)
                    });
                    if queued {
                        *world.shown.borrow_mut() = Some("safari:s-default".into());
                    }
                    core.page_rect_changed(1, &super::page_area::Frame::Ports);
                    *world.shown.borrow_mut() = Some("safari:s-default".into());
                } else if op == "pageRectChanged" {
                    placed.push(args["rects"].clone());
                    return json!({ "placed": true });
                }
            }
            engine(c)
        });
        assert_eq!(
            placed,
            [json!([
                ["safari:s-default#pane1", 260.0, 8.0, 1244.0, 462.0],
                ["safari:s-default", 260.0, 478.0, 1244.0, 463.0]
            ])],
            "queued {queued}, {:?} {:?}",
            kinds(&seen),
            s.done()
        );
    }
}

// (It stayed at the place it was asked for: under a sidebar shown again meanwhile, or beside bare ground.)
#[test]
fn a_page_area_changed_as_an_app_comes_in_is_placed_after_it() {
    for comes in [true, false] {
        let (s, world, lib) = session();
        lib.put("spaces", "sp", json!({ "name": "Home", "profile": "" }));
        let out = s.input(&json!({ "type": "call", "flow": "openApp", "args": { "bundle": "com.c", "window": 1 } }));
        let seen = pump(&s, &world, out, &mut |c| match c {
            Command::Engine { op, .. } if op == "open" => {
                assert!(world.shown.borrow().is_none(), "nothing shown yet");
                world.placement.borrow_mut().as_mut().expect("a placement").page = Rect::new(8.0, 8.0, 1496.0, 933.0);
                s.core().page_rect_changed(1, &super::page_area::Frame::Ports);
                if !comes {
                    return json!({ "failed": "launch", "why": "couldn't be started" });
                }
                *world.shown.borrow_mut() = Some("app:com.c".into());
                usual(c)
            }
            Command::Engine { op, args } if op == "pageRectChanged" => {
                assert_eq!(args["placement"]["page"], json!([8.0, 8.0, 1496.0, 933.0]));
                json!({ "placed": true })
            }
            c => usual(c),
        });
        let placed = kinds(&seen).iter().filter(|k| *k == "engine pageRectChanged").count();
        assert_eq!(placed, usize::from(comes), "comes {comes}: {:?} {:?}", kinds(&seen), s.done());
    }
}
