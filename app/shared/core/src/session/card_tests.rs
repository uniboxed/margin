//! The preview card and Quick Tab (card.rs) through the re-entrant test adapter: what each flow says to Margin's
//! windows, asks of the copies, the library and the engine's layout (layouts.rs's), in order. (The same flows are
//! compared against the deleted Swift on generated vectors in the step's harness; these pin the shapes.)

use super::requests_tests::{acts, kinds, named, pump, pump_holding};
use super::*;
use crate::session::card::{CARD_COVER_WAIT, CARD_GROW_WAIT, card_item, web_host};

const RECT: Rect = Rect { x: 360.0, y: 150.0, width: 1044.0, height: 700.0 };

/// Window 1 hosting a web item `b1` of `s-default` in its main window (the copy's 90).
fn hosted() -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    lib.put(
        "tabs",
        "b1",
        json!({ "url": "https://b.example/", "spaceId": "home", "target": { "kind": "web", "browser": "safari", "profile": null } }),
    );
    lib.put("spaces", "home", json!({ "name": "Home", "profile": "" }));
    set(
        &s,
        json!({ "shown": { "put": [[1, "b1"]] }, "open": { "put": [["b1", "safari:s-default", "s-default"]] },
                "safariWindows": { "put": [["s-default", "main", 90], ["s-default", "card", 91]] }, "hostingWindow": { "put": [[1]] } }),
    );
    // (Its main window and its card window hosted already: their tabs shown first, out of sight, then the layout.)
    world.hosted.borrow_mut().extend(["safari:s-default".to_string(), "safari:s-default#card".to_string()]);
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    world.card_rects.borrow_mut().insert(1, RECT);
    world.pages.borrow_mut().insert(1, Rect::new(260.0, 41.0, 1244.0, 933.0));
    // (The engine shows the window Margin's window hosts: hosting settled after a flow keeps it, as in the app.)
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    (s, world, lib)
}

fn peek(s: &Session, kind: &str, args: Value) -> Out {
    let mut input = json!({ "type": "peek", "kind": kind });
    if let (Some(i), Some(a)) = (input.as_object_mut(), args.as_object()) {
        i.extend(a.clone());
    }
    s.input(&input)
}

fn later() -> f64 {
    1_800_000_000.0 * 1000.0 + 5000.0
}

fn pushes(acts: &[Value]) -> Vec<Value> {
    named(acts, "push").iter().filter_map(|a| serde_json::from_str(a[2].as_str()?).ok()).collect()
}

/// The usual answers, and the engine's layout: every host it's asked for shown.
fn laid_out(_: &Session) -> impl FnMut(&Command) -> Value + '_ {
    move |c| match c {
        Command::Engine { op, args } if op == "setLayout" => {
            let mut hosts = vec![args["main"].clone()];
            hosts.extend(json::array(args.get("extras")).into_iter().flatten().map(|e| e["target"].clone()));
            let results: Vec<Value> = hosts
                .iter()
                .map(|t| {
                    let role = t["role"].as_str().unwrap_or("main");
                    let suffix = if role == "main" { String::new() } else { format!("#{role}") };
                    let id = format!("safari:{}{suffix}", t["profile"].as_str().unwrap_or(""));
                    json!([id, { "shown": id, "placed": true }, format!("shown({id}, placed: true)")])
                })
                .collect();
            json!({ "results": results })
        }
        Command::Ask { kind, .. } if kind == "hostPromotePeek" => json!({ "result": { "ok": true } }),
        c => super::requests_tests::usual(c),
    }
}

#[test]
fn a_pages_click_answered_at_once_then_the_card_laid_out_at_its_rect_the_page_told() {
    let (s, world, _) = hosted();
    let msg = json!({ "id": "peek-1", "url": "https://docs.example.org/guide", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    assert!(out.ready && out.start.is_empty(), "the answer and the placing after the caller's code");
    let a = acts(&world);
    assert_eq!(
        pushes(&a),
        [json!({ "type": "peek", "peek": { "url": "https://docs.example.org/guide", "title": "docs.example.org",
                                            "loading": true, "spaceId": "home" } })]
    );
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    // (The layout's: the two tabs in front first, out of sight, main's then the card's new page, then the engine.)
    assert_eq!(
        kinds(&seen),
        ["ask peekAnswer", "ask hostShow", "ask hostShow", "engine setLayout"],
        "answered before anything else is asked"
    );
    let Command::Ask { payload, .. } = &seen[0] else { panic!() };
    assert_eq!(Value::Object(payload.clone()), json!({ "id": "peek-1", "ok": true }));
    let Command::Ask { payload, .. } = &seen[2] else { panic!() };
    assert_eq!(
        Value::Object(payload.clone()),
        json!({ "windowId": 91, "itemId": "peek-card", "url": "https://docs.example.org/guide", "role": "card", "fresh": true })
    );
    let Command::Engine { args, .. } = &seen[3] else { panic!() };
    assert_eq!(
        (args["main"].clone(), args["mainRect"].clone(), args["focused"].clone(), args["extras"].clone()),
        (
            json!({ "kind": "safari", "profile": "s-default", "role": "main" }),
            Value::Null,
            json!("safari:s-default#card"),
            json!([{ "target": { "kind": "safari", "profile": "s-default", "role": "card" }, "role": "card", "rect": [360.0, 150.0, 1044.0, 700.0] }])
        )
    );
    let c = s.core().card("s-default").expect("a card");
    assert!(c.open && c.ready && !c.fresh && c.rect == Some(RECT) && c.click.as_deref() == Some("peek-1"));
    assert_eq!(pushes(&acts(&world))[0]["peek"]["loading"], json!(false), "in place");
    assert_eq!(
        s.done(),
        [
            "Preview asked by a page: shown",
            "Preview: a card in Margin's window 1 over b1",
            "layout: 2 item(s) shown in Margin's window 1, card:s-default focused"
        ],
        "the page's <m-preview-page>: no default rect said"
    );
    assert_eq!(
        s.input(&json!({ "type": "state", "get": ["cards"] })).reply.unwrap()["cards"][0][0],
        json!("s-default")
    );

    // The card window opened at the card's page (hosting.rs `request_window`), never the new-tab page.
    assert_eq!(s.core().card_url("s-default").as_deref(), Some("https://docs.example.org/guide"));
}

// The engine couldn't show the card (its window not placed: the real Mac 2026-12-18 23:43, three links clicked and lost,
// the screen left on Safari's): its page opened as a new tab of its space instead, shown in the window, never dropped.
#[test]
fn a_card_the_engine_couldnt_show_opens_its_page_as_a_tab_of_its_space() {
    let (s, world, lib) = hosted();
    let msg = json!({ "id": "peek-1", "url": "https://docs.example.org/guide", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    let mut failing = |c: &Command| match c {
        Command::Engine { op, args } if op == "setLayout" => {
            let mut rows = vec![json!(["safari:s-default", { "shown": "safari:s-default", "placed": true }, "shown"])];
            if json::array(args.get("extras")).is_some_and(|e| !e.is_empty()) {
                rows.push(json!(["safari:s-default#card", { "failed": "windowMode", "why": "Could not safely place this app in Margin." }, "failed"]));
            }
            json!({ "results": rows })
        }
        c => super::requests_tests::usual(c),
    };
    pump(&s, &world, out, &mut failing);
    let done = s.done();
    let item = done
        .iter()
        .find_map(|l| l.strip_prefix("Preview: its page opened as item ")?.strip_suffix(" instead").map(str::to_string))
        .unwrap_or_else(|| panic!("its page an item: {done:?}"));
    let made = lib.lib.item("tabs", &item).expect("the library's");
    assert_eq!(
        (made["url"].clone(), made["spaceId"].clone()),
        (json!("https://docs.example.org/guide"), json!("home"))
    );
    assert!(s.core().card("s-default").is_none(), "no card left");
    assert!(
        done.contains(&"Preview: the card wasn't shown (refused or failed: see the layout's line)".to_string()),
        "{done:?}"
    );
    assert!(done.contains(&format!("{item}: shown in Safari window 90")), "shown in main's window: {done:?}");
    assert!(!pushes(&acts(&world)).iter().any(|p| p["type"] == json!("toast")), "no toast: it opened");
}

#[test]
fn refusals_said_in_the_swifts_words_and_answered_no() {
    let (s, world, _) = hosted();
    let cases = [
        (json!({ "id": "a", "url": "javascript:x", "notAfter": later() }), Some(90), "not a web address"),
        (json!({ "id": "b", "url": "https://x/", "notAfter": 1.0 }), Some(90), "too late: the page opened it"),
        (json!({ "id": "c", "url": "https://x/", "notAfter": later() }), None, "no window"),
        (json!({ "id": "d", "url": "https://x/", "notAfter": later() }), Some(7), "not a window Margin hosts"),
    ];
    for (msg, window, _) in &cases {
        let out = peek(&s, "open", json!({ "profile": "s-default", "window": window, "msg": msg }));
        pump(&s, &world, out, &mut laid_out(&s));
    }
    let said: Vec<String> =
        cases.iter().map(|(_, _, why)| format!("Preview asked by a page: refused ({why})")).collect();
    assert_eq!(s.done(), said);
    assert!(s.core().card("s-default").is_none());
    // (No id or time: not a click; an id past 80 is never answered.)
    peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": { "url": "https://x/" } }));
    assert_eq!(
        s.done().last().map(String::as_str),
        Some("Preview: a push that isn't a page's click (no id or time): left")
    );
    let long = "x".repeat(81);
    let out = peek(
        &s,
        "open",
        json!({ "profile": "s-default", "window": 7, "msg": { "id": long, "url": "https://x/", "notAfter": later() } }),
    );
    assert!(pump(&s, &world, out, &mut laid_out(&s)).is_empty());
}

#[test]
fn closed_the_page_told_first_then_the_rest_laid_out_again_and_its_tab_closed() {
    let (s, world, _) = hosted();
    let msg = json!({ "id": "p", "url": "https://docs.example.org/", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    acts(&world);
    let out = peek(&s, "closeForKey", json!({ "window": 1 }));
    assert_eq!(out.reply, Some(json!(true)));
    assert_eq!(
        pushes(&acts(&world)),
        [json!({ "type": "peek", "peek": null, "into": true })],
        "into its link (if it has one)"
    );
    assert!(s.core().card("s-default").is_none());
    let t0 = world.now.get();
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert_eq!(kinds(&seen), ["ask hostShow", "engine setLayout", "ask hostCardClose"]);
    // (Its window out of sight once the layout's over: the page told, its card held over it may close into its link.)
    assert_eq!(pushes(&acts(&world)), [json!({ "type": "peek", "gone": true })]);
    assert!((world.now.get() - t0 - CARD_COVER_WAIT).abs() < 1e-9, "after the page had its moment to cover it");
    let Command::Engine { args, .. } = &seen[1] else { panic!() };
    assert_eq!((args["extras"].clone(), args["focused"].clone()), (json!([]), json!("safari:s-default")));
    assert!(s.core().layout_of(1).is_none(), "main alone again: no layout kept");
    assert!(s.done().iter().any(|l| l == "Preview: the card closed (⌘W)"), "{:?}", s.done());
    assert_eq!(
        peek(&s, "closeForKey", json!({ "window": 1 })).reply,
        Some(json!(false)),
        "nothing there: the item's own ⌘W"
    );
}

#[test]
fn hidden_with_its_opener_and_shown_again_on_its_return() {
    let (s, world, _) = hosted();
    let msg = json!({ "id": "p", "url": "https://docs.example.org/", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    s.core().card_leaving(1, Some("a1"));
    let c = s.core().card("s-default").unwrap();
    assert!(!c.open && !c.ready && c.hidden_by.as_deref() == Some("a1"));
    s.core().card_returning(1, "a1");
    assert!(!s.core().card("s-default").unwrap().open, "another item: not its opener");
    s.core().card_returning(1, "b1");
    assert!(s.core().card("s-default").unwrap().open);
    let out = s.tick(0.0);
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert_eq!(kinds(&seen), ["ask hostShow", "ask hostShow", "engine setLayout"]);
    assert!(s.core().card("s-default").unwrap().ready);
    // (The opener picked while it was hidden by it: it stays hidden.)
    s.core().card_leaving(1, Some("b1"));
    s.core().card_returning(1, "b1");
    assert!(!s.core().card("s-default").unwrap().open);
}

#[test]
fn quick_tab_with_nothing_hosted_the_spaces_new_tab_made_now() {
    let (s, world, lib) = hosted();
    set(&s, json!({ "hostingWindow": { "del": [null] } }));
    peek(&s, "quickTab", json!({ "window": 1, "space": "home" }));
    assert_eq!(
        s.input(&json!({ "type": "state", "get": ["littleArcs"] })).reply.unwrap()["littleArcs"],
        json!([[1, "home"]])
    );
    peek(&s, "quickTabGo", json!({ "window": 1, "url": "https://quick.example/", "space": "home" }));
    let a = acts(&world);
    assert_eq!(
        named(&a, "perform"),
        [json!(["perform", "newTab", { "windowId": 1, "url": "https://quick.example/", "spaceId": "home" }])]
    );
    let made =
        lib.lib.live("tabs").into_iter().find(|(_, v)| v["url"] == json!("https://quick.example/")).map(|(id, _)| id);
    assert!(made.as_deref().is_some_and(|m| m.starts_with("t-")), "the library's new tab: {made:?}");
    assert_eq!(s.core().requested_in(1), made, "its request reached the session inside the edit");
    assert!(s.core().read(|st| st.little_arcs.is_empty()));
}

#[test]
fn split_the_preview_beside_its_opener_in_one_edit() {
    let (s, world, lib) = hosted();
    // The hosting fixture's "b1" is a stand-in. Use a durable tab id accepted by the library.
    lib.put("tabs", "t-b1", lib.lib.item("tabs", "b1").unwrap());
    lib.delete("tabs", "b1");
    set(&s, json!({"shown":{"put":[[1,"t-b1"]]},"open":{"put":[["t-b1","safari:s-default","s-default"]]}}));
    assert!(!s.core().split_card(Some(1)));
    let msg = json!({ "id": "p", "url": "https://docs.example.org/", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    let ask = || s.core().ui_request("peek.split", object(json!({"windowId":1})))["value"]["result"].clone();
    lib.delete("spaces", "home");
    assert_eq!(ask(), false);
    assert!(s.core().open_card_in(1).is_some());
    assert_eq!(lib.lib.live("tabs").len(), 1);
    lib.put("spaces", "home", json!({ "name": "Home", "profile": "" }));
    assert_eq!(ask(), true, "{:?}", s.done());
    assert!(
        s.core().card("s-default").is_none(),
        "gone for good, not hidden for its opener's next pick: {:?}",
        s.done()
    );
    let groups = lib.lib.live("splits");
    let panes = groups.values().next().unwrap()["panes"].as_array().unwrap();
    assert_eq!(panes[0], "t-b1");
    let tab = lib.lib.item("tabs", panes[1].as_str().unwrap()).unwrap();
    assert_eq!(tab["url"], "https://docs.example.org/");
    assert_eq!(tab["target"]["profile"], "s-default");
    assert_eq!(ask(), false);
}

#[test]
fn expand_refused_the_card_closed_instead_and_made_its_tab_moved_then_shown() {
    let (s, world, lib) = hosted();
    let msg = json!({ "id": "p", "url": "https://docs.example.org/", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    // (The card's space gone from the library: its edit refused.)
    lib.delete("spaces", "home");
    peek(&s, "expand", json!({ "window": 1, "space": "nope" }));
    assert_eq!(s.done().last().map(String::as_str), Some("Preview: the card closed (Expand failed)"), "{:?}", s.done());
    let a = acts(&world);
    let Some(edit) = named(&a, "perform").first().cloned() else { panic!("{a:?}") };
    assert_eq!(edit[2]["spaceId"], json!("home"), "a space the library hasn't: the card's");
    assert_eq!(edit[2]["target"], json!({ "kind": "web", "browser": "safari", "profile": "s-default" }));
    let out = s.tick(0.0);
    pump(&s, &world, out, &mut laid_out(&s));

    lib.put("spaces", "home", json!({ "name": "Home", "profile": "" }));
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    let out = peek(&s, "expand", json!({ "window": 1 }));
    let e1 = s.core().requested_in(1).expect("its item in front");
    assert!(e1.starts_with("t-") && lib.lib.item("tabs", &e1).is_some(), "the library's: {e1}");
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert_eq!(kinds(&seen)[0], "ask hostPromotePeek");
    let Command::Ask { payload, .. } = &seen[0] else { panic!() };
    assert_eq!(Value::Object(payload.clone()), json!({ "fromItemId": "peek-card", "toWindowId": 90, "toItemId": e1 }));
    assert_eq!(s.done().iter().filter(|l| **l == format!("Preview: expanded into item {e1}")).count(), 1);

    // A space the library has, named: it, before the card's own.
    lib.put("spaces", "work", json!({ "name": "Work" }));
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    acts(&world);
    peek(&s, "expand", json!({ "window": 1, "space": "work" }));
    assert_eq!(named(&acts(&world), "perform")[0][2]["spaceId"], json!("work"));
}

#[test]
fn a_profiles_main_window_gone_its_card_window_closed_and_idle_ones_after_fifteen_minutes() {
    let (s, world, _) = hosted();
    let msg = json!({ "id": "p", "url": "https://docs.example.org/", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    world.hosted.borrow_mut().push("safari:s-default#card".into());
    let out = peek(&s, "hostGone", json!({ "host": "safari:s-default" }));
    assert!(s.core().card("s-default").is_none());
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert_eq!(
        seen,
        [Command::Engine { op: "close".into(), args: object(json!({ "host": "safari:s-default#card" })) }]
    );

    // Used, closed, then fifteen minutes on: its window closed by the engine.
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    peek(&s, "close", json!({ "window": 1, "why": "test", "tellPage": false }));
    let out = s.tick(0.0);
    pump(&s, &world, out, &mut laid_out(&s));
    world.now.set(world.now.get() + 60.0);
    assert!(peek(&s, "idle", json!({})).start.is_empty() && !s.core().read(|st| st.card_used_at.is_empty()));
    // (Swift's `>=`: just under fifteen minutes kept, fifteen to the second closed.)
    let used = s.core().read(|st| st.card_used_at["s-default"]);
    world.now.set(used + 899.999);
    assert!(peek(&s, "idle", json!({})).start.is_empty() && !s.core().read(|st| st.card_used_at.is_empty()));
    world.now.set(used + 900.0);
    let out = peek(&s, "idle", json!({}));
    assert_eq!(s.done().last().map(String::as_str), Some("Preview: the card window unused for 15 minutes: closed"));
    assert_eq!(kinds(&pump(&s, &world, out, &mut laid_out(&s))), ["engine close"]);
}

#[test]
fn the_pages_rect_moved_more_than_a_point_the_card_laid_out_again() {
    let (s, world, _) = hosted();
    let msg = json!({ "id": "p", "url": "https://docs.example.org/", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut laid_out(&s));
    for (dx, again) in [(0.5, false), (1.0, false), (-1.0, false), (1.5, true)] {
        world.card_rects.borrow_mut().insert(1, Rect { x: RECT.x + dx, ..RECT });
        let out = peek(&s, "rect", json!({ "window": 1 }));
        assert_eq!(out.ready, again, "{dx}");
        pump(&s, &world, out, &mut laid_out(&s));
    }
    // (A negative size: compared as CGRect, standardized.)
    world.card_rects.borrow_mut().insert(1, Rect::new(RECT.x + RECT.width + 1.5, RECT.y, -RECT.width, RECT.height));
    assert!(!peek(&s, "rect", json!({ "window": 1 })).ready, "the same rect, laid out the other way");
}

#[test]
fn a_window_laid_out_with_several_never_only_switches_tabs_and_a_show_clears_its_layout() {
    let (s, world, lib) = hosted();
    lib.put("tabs", "b1", json!({ "url": "https://b.example/", "spaceId": "home", "target": { "kind": "web", "browser": "safari", "profile": "s-default" } }));
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    world.hosted.borrow_mut().push("safari:s-default".into());
    let show = |s: &Session| {
        s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "b1", "windowId": 1 } }))
    };
    let out = show(&s);
    assert_eq!(kinds(&pump(&s, &world, out, &mut laid_out(&s))), ["ask hostShow"], "alone: a tab switch");
    let card = Layout {
        main: "b1".into(),
        main_rect: None,
        extras: vec![state::Extra { item: "card:s-default".into(), role: "card".into(), rect: RECT }],
        focused: "card:s-default".into(),
        split: None,
    };
    s.core().edit(Field::Layouts, |st| st.layouts.insert(1, card));
    let out = show(&s);
    assert_eq!(
        kinds(&pump(&s, &world, out, &mut laid_out(&s))),
        ["ask hostShow", "engine open"],
        "laid out with a card: shown again, alone"
    );
    assert!(s.core().layout_of(1).is_none(), "its layout cleared");
}

#[test]
fn bad_card_inputs_refused_once_a_kind() {
    let (s, _, _) = hosted();
    assert!(peek(&s, "nope", json!({})).error.is_some());
    assert!(!s.pinned_or_favorite("b1"));
}

// ---- Chrome's and Edge's card (task 2 C: items each in a popup of their own, the card a popup of its own) ----

/// Window 1 hosting Edge item `w1` of profile `p-e1` in its own popup (the copy's 91), the profile's card popup 95.
fn edge_hosted() -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["edge"], "itemWindows": ["edge"], "itemWindowType": "popup" } }));
    world.profiles.borrow_mut().push("p-e1".into());
    lib.put(
        "tabs",
        "w1",
        json!({ "url": "https://b.example/", "spaceId": "home", "target": { "kind": "web", "browser": "edge", "profile": "p-e1" } }),
    );
    lib.put("spaces", "home", json!({ "name": "Home", "profile": "p-e1", "browser": "edge" }));
    set(
        &s,
        json!({ "shown": { "put": [[1, "w1"]] }, "open": { "put": [["w1", "edge:p-e1@w1", "p-e1"]] },
                "safariWindows": { "put": [["p-e1", "card", 95]] }, "hostingWindow": { "put": [[1]] } }),
    );
    s.core().edit(Field::SafariWindows, |st| {
        st.web_browsers.insert("p-e1".into(), "edge".into());
        st.item_windows.insert("w1".into(), ("p-e1".into(), 91));
    });
    world.hosted.borrow_mut().extend(["edge:p-e1@w1".to_string(), "edge:p-e1#card".to_string()]);
    *world.shown.borrow_mut() = Some("edge:p-e1@w1".into());
    world.card_rects.borrow_mut().insert(1, RECT);
    world.pages.borrow_mut().insert(1, Rect::new(260.0, 41.0, 1244.0, 933.0));
    (s, world, lib)
}

/// Edge's engine: every host of a layout shown (`<kind>:<profile>@<item>`, or `#<role>`), a host renamed (taken as
/// hosted under its new id), an open shown; the copy's in-place promote answered `in_place`, its retag `retag`.
fn edge_laid_out<'a>(world: &'a World, in_place: bool, retag: bool) -> impl FnMut(&Command) -> Value + 'a {
    let id = |t: &Value| {
        let s = |k: &str| t[k].as_str().unwrap_or("").to_string();
        match t["item"].as_str().filter(|i| !i.is_empty()) {
            Some(i) => format!("{}:{}@{i}", s("kind"), s("profile")),
            None if s("role") == "main" || s("role").is_empty() => format!("{}:{}", s("kind"), s("profile")),
            None => format!("{}:{}#{}", s("kind"), s("profile"), s("role")),
        }
    };
    move |c| match c {
        Command::Engine { op, args } if op == "setLayout" => {
            let mut hosts = vec![args["main"].clone()];
            hosts.extend(json::array(args.get("extras")).into_iter().flatten().map(|e| e["target"].clone()));
            let results: Vec<Value> = hosts
                .iter()
                .map(|t| json!([id(t), { "shown": id(t), "placed": true }, format!("shown({}, placed: true)", id(t))]))
                .collect();
            json!({ "results": results })
        }
        Command::Engine { op, args } if op == "rename" => {
            let to = args["to"].as_str().unwrap_or("").to_string();
            world.hosted.borrow_mut().retain(|h| Some(h.as_str()) != args["from"].as_str());
            world.hosted.borrow_mut().push(to);
            json!({ "renamed": true })
        }
        Command::Engine { op, args } if op == "open" => {
            json!({ "shown": id(&args["target"]), "placed": true })
        }
        Command::Ask { kind, payload, .. } if kind == "hostPromotePeek" => {
            let ok = if payload.contains_key("inPlace") { in_place } else { retag };
            json!({ "result": { "ok": ok } })
        }
        c => super::requests_tests::usual(c),
    }
}

fn edge_click(s: &Session, window: i64) -> Out {
    let msg =
        json!({ "type": "peekOpen", "id": "peek-1", "url": "https://docs.example.org/guide", "notAfter": later() });
    s.copy_message("edge", "p-e1", Some(window), msg.to_string().as_bytes())
}

// A page's click in an Edge item's own popup: answered at once, the card laid out over the item in the profile's card
// popup (`edge:p-e1#card`), its page shown there as the card's.
#[test]
fn an_edge_items_click_opens_the_card_in_the_profiles_card_popup() {
    let (s, world, _) = edge_hosted();
    let out = edge_click(&s, 91);
    let seen = pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
    assert_eq!(kinds(&seen), ["ask peekAnswer", "ask hostShow", "engine setLayout"], "{:?}", s.done());
    let Command::Ask { payload, .. } = &seen[1] else { panic!() };
    assert_eq!(
        Value::Object(payload.clone()),
        json!({ "windowId": 95, "itemId": "peek-card", "url": "https://docs.example.org/guide", "role": "card", "fresh": true })
    );
    let Command::Engine { args, .. } = &seen[2] else { panic!() };
    assert_eq!(
        (args["main"].clone(), args["focused"].clone(), args["extras"][0]["target"].clone()),
        (
            json!({ "kind": "edge", "profile": "p-e1", "role": "main", "item": "w1" }),
            json!("edge:p-e1#card"),
            json!({ "kind": "edge", "profile": "p-e1", "role": "card" })
        )
    );
    assert!(s.core().card("p-e1").is_some_and(|c| c.open && c.ready && c.opener == "w1"));
    // (Its page's word from its popup: its bar follows; from another window, or a browser not hosted here: left.)
    let page = json!({ "type": "cardPage", "url": "https://docs.example.org/two", "title": "Two" });
    s.copy_message("edge", "p-e1", Some(95), page.to_string().as_bytes());
    assert_eq!(s.core().card("p-e1").map(|c| c.title), Some("Two".into()));
    let other = json!({ "type": "cardPage", "url": "https://docs.example.org/x", "title": "X" });
    s.copy_message("edge", "p-e1", Some(91), other.to_string().as_bytes());
    s.copy_message("chrome", "p-e1", Some(95), other.to_string().as_bytes());
    assert_eq!(s.core().card("p-e1").map(|c| c.title), Some("Two".into()));
}

// A click from a window Margin doesn't draw (the person's own Edge window): refused, the page opens the link itself.
#[test]
fn an_edge_click_outside_margins_windows_is_refused() {
    let (s, world, _) = edge_hosted();
    let out = edge_click(&s, 7);
    pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
    assert_eq!(s.done(), ["Preview asked by a page: refused (not a window Margin hosts)"]);
    assert!(s.core().card("p-e1").is_none());
}

// Its popup's band taller than the theme's bar (52 points): refused, said, the toast; at most that: shown.
#[test]
fn an_edge_card_whose_band_is_taller_than_the_bar_is_refused() {
    let (s, world, _) = edge_hosted();
    world.pane_band.set(Some(60.0));
    let out = edge_click(&s, 91);
    let seen = pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
    assert!(!kinds(&seen).contains(&"engine setLayout".to_string()), "{:?}", kinds(&seen));
    assert!(
        s.done().iter().any(|l| l.contains("top band (60 points) is taller than the card's bar")),
        "{:?}",
        s.done()
    );
    assert!(pushes(&acts(&world)).iter().any(|p| p["text"] == json!("Not enough room for that card")));
    assert!(s.core().card("p-e1").is_none());
    world.pane_band.set(Some(52.0));
    let out = edge_click(&s, 91);
    let seen = pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
    assert!(kinds(&seen).contains(&"engine setLayout".to_string()));
}

// Expand: the card's popup becomes the new item's own (its tab retagged by its copy in place, its host renamed),
// nothing moved; the item shown there.
#[test]
fn an_edge_cards_expand_makes_its_popup_the_new_items_own() {
    let (s, world, lib) = edge_hosted();
    let out = edge_click(&s, 91);
    pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
    let out = peek(&s, "expand", json!({ "window": 1 }));
    let item = s.core().requested_in(1).expect("its item in front");
    assert_eq!(
        lib.lib.item("tabs", &item).unwrap()["target"],
        json!({ "kind": "web", "browser": "edge", "profile": "p-e1" })
    );
    let seen = pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
    assert_eq!(kinds(&seen)[..2], ["ask hostPromotePeek", "engine rename"], "{:?}", kinds(&seen));
    let Command::Ask { payload, .. } = &seen[0] else { panic!() };
    assert_eq!(Value::Object(payload.clone()), json!({ "fromItemId": "peek-card", "toItemId": item, "inPlace": true }));
    let Command::Engine { args, .. } = &seen[1] else { panic!() };
    assert_eq!(Value::Object(args.clone()), json!({ "from": "edge:p-e1#card", "to": format!("edge:p-e1@{item}") }));
    assert_eq!(s.core().read(|st| st.item_windows.get(&item).cloned()), Some(("p-e1".to_string(), 95)));
    assert_eq!(s.core().safari_window("p-e1", Role::Card), None, "never the card's again");
    assert_eq!(s.core().open_item(&item).map(|o| o.host), Some(format!("edge:p-e1@{item}")));
    assert!(s.done().iter().any(|l| *l == format!("Preview: the card's window is item {item}'s own now")));
}

// Not taken in place: its tab the item's where it is (its own popup made around it as it's shown); not even that: the
// card closed, the item opened at its address.
#[test]
fn an_edge_cards_expand_falls_back_to_a_popup_around_its_tab_then_its_address() {
    let (s, world, _) = edge_hosted();
    let out = edge_click(&s, 91);
    pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
    let out = peek(&s, "expand", json!({ "window": 1 }));
    let item = s.core().requested_in(1).unwrap();
    // (The item's own popup, 96, made by its copy as the engine opens it.)
    let mut answers = edge_laid_out(&world, false, true);
    let seen = pump(&s, &world, out, &mut |c| {
        if matches!(c, Command::Engine { op, .. } if op == "open") {
            s.core().edit(Field::SafariWindows, |st| st.item_windows.insert(item.clone(), ("p-e1".into(), 96)));
        }
        answers(c)
    });
    assert_eq!((s.core().shown_in(1).as_ref(), s.core().card_item(1)), (Some(&item), None), "{:?}", s.done());
    let promotes: Vec<Value> = seen
        .iter()
        .filter_map(|c| match c {
            Command::Ask { kind, payload, .. } if kind == "hostPromotePeek" => Some(Value::Object(payload.clone())),
            _ => None,
        })
        .collect();
    assert_eq!(
        promotes,
        [
            json!({ "fromItemId": "peek-card", "toItemId": item, "inPlace": true }),
            json!({ "fromItemId": "peek-card", "toItemId": item })
        ]
    );
    assert!(
        !kinds(&seen).contains(&"engine rename".to_string())
            && !kinds(&seen).contains(&"ask hostCardClose".to_string())
    );
    assert_eq!(s.core().safari_window("p-e1", Role::Card), Some(95), "still the card's");

    let out = edge_click(&s, 96);
    pump(&s, &world, out, &mut edge_laid_out(&world, false, false));
    let out = peek(&s, "expand", json!({ "window": 1 }));
    let seen = pump(&s, &world, out, &mut edge_laid_out(&world, false, false));
    assert!(kinds(&seen).contains(&"ask hostCardClose".to_string()), "{:?}", kinds(&seen));
}

// The card's popup asked for (Windows: requestWindow, role card): a popup at the card's page, its tab the card's;
// kept as the profile's card window, never an item's (nor counted in their cap).
#[test]
fn an_edge_card_window_is_asked_as_a_popup_and_kept_as_the_cards() {
    let (s, world, _) = edge_hosted();
    let out = edge_click(&s, 91);
    pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.remove(&("p-e1".to_string(), Role::Card)));
    let asked: RefCell<Vec<Object>> = RefCell::new(Vec::new());
    let call =
        json!({ "type": "call", "id": 5, "flow": "requestWindow", "args": { "profile": "p-e1", "role": "card" } });
    pump(&s, &world, s.input(&call), &mut |c| match c {
        Command::Ask { kind, payload, .. } if kind == "newWindow" => {
            asked.borrow_mut().push(payload.clone());
            json!({ "result": { "windowId": 97, "type": "popup", "title": "Guide" } })
        }
        c => super::requests_tests::usual(c),
    });
    let p = asked.borrow()[0].clone();
    assert_eq!(
        (p.get("windowType"), p.get("itemId"), p.get("url")),
        (Some(&json!("popup")), Some(&json!("peek-card")), Some(&json!("https://docs.example.org/guide")))
    );
    assert_eq!(s.core().safari_window("p-e1", Role::Card), Some(97));
    assert!(s.core().read(|st| st.item_windows.values().all(|(_, w)| *w != 97)));
}

// ---- web_host: Foundation's `URL(string:)?.host` on macOS 27.2 (2026-11-23) ----

#[test]
fn a_web_addresss_host_as_foundation_says_it() {
    let os = || Some("xn--os".to_string());
    for (s, host) in [
        ("https://docs.example.org/guide", Some("docs.example.org")),
        ("http://x.example/a?b#c", Some("x.example")),
        ("https://A.Example:8080/p", Some("A.Example")),
        ("http://a%41b/", Some("aAb")),
        ("http://u:p@h.example/", Some("h.example")),
        ("https://[::1]:80/", Some("::1")),
        ("http://[::1%25en0]/", Some("::1%en0")),
        ("http://a%FF/", None),
        ("http://a%20b/", Some("a b")),
        ("http:", None),
        ("https://", None),
        ("http://a/b c", Some("a")),
        ("HTTP://A", Some("A")),
        ("http://@/", Some("")),
        ("http://u@a@b/", Some("b")),
        ("http://[v1.a]/", Some("v1.a")),
        ("http://a?b", Some("a")),
        ("http://:80/", Some("")),
        ("http://a:/", Some("a")),
        ("http://a.b%2Ec/", Some("a.b.c")),
        ("http://%C3%A9.example/", Some("é.example")),
        ("http://[::FFFF:1.2.3.4]/", Some("::FFFF:1.2.3.4")),
        ("http://é.example/", Some("xn--os")),
    ] {
        assert_eq!(web_host(s, os).as_deref(), host, "{s}");
    }
    assert_eq!(card_item("p"), "card:p");
}

// ---- a link from another app while Margin is in front (links.rs `open_link_from`; Tirth, 2026-12-05) ----

fn outside_link(s: &Session, world: &World, url: &str, front: &str) -> Vec<Command> {
    let args = json!({ "url": url, "window": null, "front": front, "area": { "x": 0, "y": 33, "width": 1512, "height": 949 } });
    let out = s.input(&json!({ "type": "call", "id": 7, "flow": "openLink", "args": args }));
    pump(s, world, out, &mut laid_out(s))
}

fn way(seen: &[Command]) -> Value {
    seen.iter()
        .find_map(|c| match c {
            Command::Reply { to: 7, value } => Some(value["way"].clone()),
            _ => None,
        })
        .unwrap_or(Value::Null)
}

#[test]
fn an_outside_link_with_margin_in_front_opens_in_the_card_over_what_it_shows() {
    let (s, world, lib) = hosted();
    let seen = outside_link(&s, &world, "https://docs.example.org/from-mail", "margin");
    assert_eq!(way(&seen), json!("card"));
    let c = s.core().card("s-default").expect("a card");
    assert!(c.open && c.ready, "laid out over its opener");
    assert_eq!(
        (c.opener.as_str(), c.space.as_deref(), c.url.as_str()),
        ("b1", Some("home"), "https://docs.example.org/from-mail")
    );
    assert!(
        lib.lib.live("tabs").iter().all(|(_, v)| v["url"] != json!("https://docs.example.org/from-mail")),
        "no item made"
    );
    assert!(!kinds(&seen).contains(&"ask hostQuickWindow".to_string()), "no quick window");
    assert!(s.done().iter().any(|l| l == "link: Margin in front: shown in a card over b1"), "{:?}", s.done());
}

#[test]
fn an_outside_link_a_rule_sends_elsewhere_opens_in_the_card_its_expand_into_the_rules_space() {
    let (s, world, lib) = hosted();
    lib.put("spaces", "work", json!({ "name": "Work", "profile": "" }));
    lib.put("airTraffic", "atc-1", json!({ "pattern": "github.com", "spaceId": "work", "order": 0 }));
    let seen = outside_link(&s, &world, "https://github.com/uniboxed/margin", "margin");
    assert_eq!(way(&seen), json!("card"));
    assert_eq!(s.core().card("s-default").and_then(|c| c.space).as_deref(), Some("work"));
}

// A space of another browser's with no profile named, as one is until the person picks it: the browser's first linked copy,
// never Safari (it was started for one, 2026-12-27); that browser not linked: an item, which starts it.
#[test]
fn an_outside_link_in_a_space_of_another_browsers_opens_there_never_in_safari() {
    for (linked, named) in [(true, Value::Null), (true, json!("p-e1")), (false, Value::Null)] {
        let (s, world, lib) = edge_hosted();
        s.input(&json!({ "type": "options", "options": { "anyBrowserProfile": true } }));
        s.core().edit(Field::SafariWindows, |st| st.web_browsers.clear());
        lib.put("spaces", "home", json!({ "name": "Home", "profile": named, "browser": "edge" }));
        if !linked {
            world.profiles.borrow_mut().clear();
        }
        let args = json!({ "url": "https://docs.example.org/from-mail", "window": null, "front": "margin" });
        let out = s.input(&json!({ "type": "call", "id": 7, "flow": "openLink", "args": args }));
        let seen = pump(&s, &world, out, &mut edge_laid_out(&world, true, true));
        assert_eq!(way(&seen), json!(if linked { "card" } else { "item" }), "{:?}", s.done());
        assert!(s.core().card("s-default").is_none() && s.core().card("default").is_none(), "Safari left alone");
        assert_eq!(s.core().card("p-e1").is_some_and(|c| c.open), linked);

        // Quick Tab's choice, the same.
        let (s, world, lib) = edge_hosted();
        s.input(&json!({ "type": "options", "options": { "anyBrowserProfile": true } }));
        lib.put("spaces", "home", json!({ "name": "Home", "profile": named, "browser": "edge" }));
        if !linked {
            world.profiles.borrow_mut().clear();
        }
        s.core().little_arc_go(Some(1), "https://docs.example.org/quick", Some("home"));
        assert_eq!(s.core().card("p-e1").is_some_and(|c| c.open), linked);
        assert!(s.core().card("s-default").is_none() && s.core().card("default").is_none());
    }
}

#[test]
fn an_outside_link_from_elsewhere_with_no_quick_window_possible_is_an_item_as_before() {
    let (s, world, lib) = hosted();
    // (No area: a platform that makes no quick windows.)
    let out = s.input(&json!({ "type": "call", "id": 7, "flow": "openLink",
        "args": { "url": "https://docs.example.org/x", "window": null, "front": "elsewhere" } }));
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert_eq!(way(&seen), json!("item"));
    assert!(s.core().card("s-default").is_none(), "no card");
    assert!(lib.lib.live("tabs").iter().any(|(_, v)| v["url"] == json!("https://docs.example.org/x")));
}

// ---- out of the clicked link (docs/PEEK-SPLIT.md §2 "Open") ----

/// A click's push with where its link is: in main's window, its viewport the page area (1244 × 933 at 260, 41).
fn click_from(id: &str) -> Value {
    json!({ "id": id, "url": "https://docs.example.org/guide", "notAfter": later(),
            "from": { "rect": [100, 200, 160, 24], "view": [1244, 933] } })
}

fn grown(s: &Session) -> Out {
    s.input(&json!({ "type": "ui", "kind": "peek.grown", "payload": { "windowId": 1 } }))
}

fn engine_asked(seen: &[Command]) -> bool {
    kinds(seen).iter().any(|k| k == "engine setLayout")
}

#[test]
fn a_card_out_of_its_link_put_in_place_only_once_the_page_says_it_grew() {
    let (s, world, _) = hosted();
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": click_from("g-1") }));
    assert_eq!(
        pushes(&acts(&world)),
        [json!({ "type": "peek", "peek": { "url": "https://docs.example.org/guide", "title": "docs.example.org",
                                            "loading": true, "spaceId": "home", "from": [100.0, 200.0, 160.0, 24.0],
                                            "growing": true } })],
        "where it grows from, in the page area's points, and that the app waits for its grow"
    );
    // (Its tab shown in its window out of sight meanwhile, the page loading; its window not put in place.)
    let t0 = world.now.get();
    let (seen, held) = pump_holding(&s, &world, out, 5, &mut |c| Some(laid_out(&s)(c)));
    assert!(held.is_empty());
    assert_eq!(kinds(&seen), ["ask peekAnswer", "ask hostShow", "ask hostShow"], "no layout while it grows");
    assert!(world.now.get() - t0 < CARD_GROW_WAIT);
    let c = s.core().card("s-default").expect("a card");
    assert!(c.growing && !c.ready && c.from == Some(Rect::new(100.0, 200.0, 160.0, 24.0)));

    let out = grown(&s);
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert_eq!(kinds(&seen), ["engine setLayout"], "put in place once it grew");
    let c = s.core().card("s-default").expect("a card");
    assert!(!c.growing && c.ready && c.rect == Some(RECT));
    let last = pushes(&acts(&world)).last().cloned().unwrap();
    assert_eq!(last["peek"]["loading"], json!(false), "in place");
    assert_eq!(last["peek"]["from"], json!([100.0, 200.0, 160.0, 24.0]), "kept for its close");
    assert_eq!(last["peek"].get("growing"), None);
    assert!(s.done().iter().any(|l| l == "Preview: the card grew out of its link in Margin's window 1"));
}

#[test]
fn a_page_that_never_says_it_grew_has_its_card_put_in_place_after_the_wait() {
    let (s, world, _) = hosted();
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": click_from("g-2") }));
    let t0 = world.now.get();
    let mut at = None;
    let seen = pump(&s, &world, out, &mut |c| {
        if matches!(c, Command::Engine { op, .. } if op == "setLayout") {
            at = Some(world.now.get());
        }
        laid_out(&s)(c)
    });
    assert!(engine_asked(&seen));
    assert!(at.is_some_and(|t| t - t0 >= CARD_GROW_WAIT - 1e-9), "{at:?} from {t0}");
    assert!(s.core().card("s-default").is_some_and(|c| c.ready && !c.growing));
    assert!(s.done().iter().any(|l| l.starts_with("Preview: the page didn't say the card grew within")));
}

#[test]
fn a_card_closed_while_it_grows_is_never_put_in_place() {
    let (s, world, _) = hosted();
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": click_from("g-3") }));
    let (seen, _) = pump_holding(&s, &world, out, 5, &mut |c| Some(laid_out(&s)(c)));
    assert!(!engine_asked(&seen));
    let out = peek(&s, "close", json!({ "window": 1, "why": "Esc", "tellPage": true }));
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert!(!engine_asked(&seen), "{:?}", kinds(&seen));
    assert!(kinds(&seen).iter().any(|k| k == "ask hostCardClose"), "{:?}", kinds(&seen));
    assert!(s.core().card("s-default").is_none());
    assert!(s.done().iter().any(|l| l == "layout: card:s-default: the card closed while it grew: not laid out"));
}

#[test]
fn no_grow_without_a_link_nor_over_a_card_shown_there() {
    // (No box, or one that isn't: opened as before, nothing waited for.)
    let (s, world, _) = hosted();
    let msg = json!({ "id": "g-4", "url": "https://docs.example.org/", "notAfter": later(), "from": { "rect": [1, 2], "view": [3, 4] } });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    let first = pushes(&acts(&world))[0]["peek"].clone();
    assert_eq!((first.get("from"), first.get("growing")), (None, None));
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert!(engine_asked(&seen));

    // (A click in the card's own page: its page replaced in place, no grow; it still closes into its first link.)
    let (s, world, _) = hosted();
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": click_from("g-5") }));
    let out = {
        let (_, _) = pump_holding(&s, &world, out, 5, &mut |c| Some(laid_out(&s)(c)));
        grown(&s)
    };
    pump(&s, &world, out, &mut laid_out(&s));
    let inner = json!({ "id": "g-6", "url": "https://docs.example.org/next", "notAfter": later(),
                        "from": { "rect": [5, 5, 50, 10], "view": [1044, 700] } });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 91, "msg": inner }));
    let last = pushes(&acts(&world)).last().cloned().unwrap();
    assert_eq!(last["peek"]["url"], json!("https://docs.example.org/next"));
    assert_eq!(last["peek"]["from"], json!([100.0, 200.0, 160.0, 24.0]), "its first link's box kept");
    assert_eq!(last["peek"].get("growing"), None);
    let seen = pump(&s, &world, out, &mut laid_out(&s));
    assert!(engine_asked(&seen));
}

#[test]
fn hidden_with_its_opener_it_comes_back_as_a_card_does_not_out_of_its_link() {
    let (s, world, _) = hosted();
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": click_from("g-7") }));
    let (_, _) = pump_holding(&s, &world, out, 5, &mut |c| Some(laid_out(&s)(c)));
    let out = grown(&s);
    pump(&s, &world, out, &mut laid_out(&s));
    s.core().card_leaving(1, Some("b2"));
    let c = s.core().card("s-default").expect("kept");
    assert!(!c.open && c.from.is_none() && !c.growing);
}

/// `hosted`, its page in a split with an app, `a2`.
fn hosted_beside() -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = hosted();
    let app = json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" }, "title": "", "spaceId": "home" });
    lib.put("tabs", "a2", app);
    lib.put("splits", "sp", json!({ "panes": ["b1", "a2"] }));
    *world.panes.borrow_mut() = Some((
        "sp".into(),
        vec![("b1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("a2".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    (s, world, lib)
}

#[test]
fn hidden_with_its_split_it_comes_back_over_it_with_either_pane_picked() {
    for pick in ["b1", "a2"] {
        let (s, world, _) = hosted_beside();
        let show = || {
            let request = json!({ "type": "showSplit", "splitId": "sp", "item": pick, "windowId": 1 });
            s.input(&json!({ "type": "library", "request": request }))
        };
        let mut answers = super::layouts_tests::laid_out(&[]);
        pump(&s, &world, show(), &mut answers);
        let msg = json!({ "id": "g-9", "url": "https://docs.example.org/guide", "notAfter": later() });
        let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
        pump(&s, &world, out, &mut answers);
        assert_eq!(s.core().card("s-default").map(|c| (c.open, c.opener)), Some((true, "b1".into())));
        // (Another item in front, then the split again: the card came back over a page alone only.)
        s.core().card_leaving(1, Some("x"));
        assert!(!s.core().card("s-default").expect("kept").open);
        s.core().edit(Field::Shown, |st| st.shown.insert(1, "x".into()));
        pump(&s, &world, show(), &mut answers);
        assert!(s.core().card("s-default").expect("kept").open, "back over the split, {pick} picked: {:?}", s.done());
    }
}

// (It came straight back over both panes, with the keys, at every pick of the other one.)
#[test]
fn over_a_split_in_front_the_other_pane_picked_puts_it_away_and_its_own_brings_it_back() {
    let (s, world, _) = hosted_beside();
    let pick = |item: &str| {
        let request = json!({ "type": "showSplit", "splitId": "sp", "item": item, "windowId": 1 });
        pump(
            &s,
            &world,
            s.input(&json!({ "type": "library", "request": request })),
            &mut super::layouts_tests::laid_out(&[]),
        );
        (s.core().card("s-default").map(|c| c.open), s.core().shown_in(1))
    };
    pick("b1");
    let msg = json!({ "id": "g-9", "url": "https://docs.example.org/guide", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut super::layouts_tests::laid_out(&[]));
    assert_eq!(s.core().card("s-default").map(|c| c.open), Some(true));
    assert_eq!(pick("a2"), (Some(false), Some("a2".into())), "the other pane: away");
    assert_eq!(pick("a2"), (Some(false), Some("a2".into())), "... and stays away");
    assert_eq!(pick("b1"), (Some(true), Some("b1".into())), "its opener again: back over it");
    assert_eq!(pick("b1"), (Some(false), Some("b1".into())), "its opener picked with it up: away");
}

// (Panes swapped, side by side or stacked, from a row's menu: the card went for good unless its own page was the one in use.)
#[test]
fn over_a_split_arranged_anew_it_comes_back_whichever_pane_is_in_use() {
    for used in ["b1", "a2"] {
        let (s, world, _) = hosted_beside();
        let mut answers = super::layouts_tests::laid_out(&[]);
        let mut show = |item: Option<&str>| {
            let mut request = json!({ "type": "showSplit", "splitId": "sp", "windowId": 1 });
            if let Some(item) = item {
                request["item"] = json!(item);
            }
            pump(&s, &world, s.input(&json!({ "type": "library", "request": request })), &mut answers);
            (s.core().card("s-default").map(|c| c.open), s.core().shown_in(1))
        };
        show(Some("b1"));
        let msg = json!({ "id": "g-9", "url": "https://docs.example.org/guide", "notAfter": later() });
        let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
        pump(&s, &world, out, &mut super::layouts_tests::laid_out(&[]));
        s.core().card_leaving(1, Some("x"));
        s.core().edit(Field::Shown, |st| st.shown.insert(1, "x".into()));
        assert_eq!(
            show(Some(used)),
            (Some(true), Some(used.into())),
            "{used}: the split in front again, the card with it"
        );
        assert_eq!(show(None), (Some(true), Some(used.into())), "{used}: its panes swapped: the card over it still");
        // (Twice, the second before the first is laid out: the pane moved by its keys.)
        let edit = json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "windowId": 1 } });
        let first = s.input(&edit);
        s.input(&edit);
        pump(&s, &world, first, &mut answers);
        assert_eq!(s.core().card("s-default").map(|c| c.open), Some(true), "{used}: twice in a row: over it still");
    }
}

#[test]
fn over_a_split_that_loses_another_pane_it_comes_back() {
    let (s, world, lib) = hosted_beside();
    let app = json!({ "target": { "kind": "app", "bundleId": "com.c", "name": "C" }, "title": "", "spaceId": "home" });
    lib.put("tabs", "c3", app);
    lib.put("splits", "sp", json!({ "panes": ["b1", "a2", "c3"] }));
    let panes = |names: &[&str]| {
        let boxes = names.iter().enumerate();
        let boxes =
            boxes.map(|(i, n)| (n.to_string(), Rect::new(260.0 + 412.0 * i as f64, 8.0, 404.0, 933.0))).collect();
        *world.panes.borrow_mut() = Some(("sp".into(), boxes));
    };
    panes(&["b1", "a2", "c3"]);
    let mut answers = super::layouts_tests::laid_out(&[]);
    let show =
        json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sp", "item": "b1", "windowId": 1 } });
    pump(&s, &world, s.input(&show), &mut answers);
    let msg = json!({ "id": "g-9", "url": "https://docs.example.org/guide", "notAfter": later() });
    let out = peek(&s, "open", json!({ "profile": "s-default", "window": 90, "msg": msg }));
    pump(&s, &world, out, &mut answers);
    // (The pane in use isn't the card's opener.)
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "a2".into()));
    assert_eq!(s.core().layouts_with("c3"), [1], "all three laid out: {:?}", s.done());
    assert_eq!(s.core().card("s-default").map(|c| (c.open, c.opener)), Some((true, "b1".into())));
    lib.put("splits", "sp", json!({ "panes": ["b1", "a2"] }));
    panes(&["b1", "a2"]);
    let close =
        json!({ "type": "library", "request": { "type": "closeTab", "item": "c3", "next": null, "windowId": 1 } });
    pump(&s, &world, s.input(&close), &mut answers);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a2"), "the pane in use stays so");
    assert_eq!(s.core().card("s-default").map(|c| c.open), Some(true), "the card over the split still: {:?}", s.done());
}
