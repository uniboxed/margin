//! The loading bar, the copies' messages, the UI's numbers, requests and rows (loading.rs, route.rs, ui.rs) through
//! the re-entrant test adapter, pinned as T/hosted-tests.swift reads them (the loading bar's numbers, the mini player's
//! window, the UI's requests' routes); the same are compared against the deleted Swift on generated sequences in the
//! step's harness.

use super::*;

fn acts(world: &World) -> Vec<Value> {
    std::mem::take(&mut *world.acts.borrow_mut())
}

fn named(acts: &[Value], name: &str) -> Vec<Value> {
    acts.iter().filter(|a| a[0] == json!(name)).cloned().collect()
}

fn item(lib: &TestLibrary, id: &str, v: Value) {
    lib.put("tabs", id, v);
}

fn message(s: &Session, profile: &str, window: Option<i64>, msg: Value) -> Out {
    s.copy_message("safari", profile, window, msg.to_string().as_bytes())
}

#[test]
fn the_loading_bar_by_the_uis_numbers_for_the_hosting_window_only() {
    let (s, world, _) = session();
    world.windows.borrow_mut().push(2);
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "a"]] },
                "open": { "put": [["a", "safari:s-default", "s-default"], ["b", "safari:s-default", "s-default"], ["x", "app:com.x", null]] },
                "safariWindows": { "put": [["s-default", "main", 90], ["s-default", "card", 91]] },
                "safariTabs": { "put": [["a", 500], ["b", 501]] }, "labels": { "put": [["app:com.x", "X"]] } }),
    );
    let na = s.number("a");
    // (Another window's, or a card's: not the main window's tabs.)
    message(&s, "s-default", Some(91), json!({ "type": "loading", "tabIds": [500] }));
    message(&s, "s-default", None, json!({ "type": "loading", "tabIds": [500] }));
    assert!(named(&acts(&world), "setLoadingTabs").is_empty());
    message(&s, "s-default", Some(90), json!({ "type": "loading", "tabIds": [501, 500, 500, 2.5, true] }));
    let nb = s.number("b");
    assert_eq!(named(&acts(&world), "setLoadingTabs"), [json!(["setLoadingTabs", 1, [na, nb]])]);
    message(&s, "s-default", Some(90), json!({ "type": "loading", "tabIds": [500, 501] }));
    assert!(acts(&world).is_empty(), "the same tabs: nothing again");
    // The engine's slow step for an app: its loader with its name and icon, its item's number on the bar.
    set(&s, json!({ "showing": { "put": [["app:com.x", "x"]] } }));
    s.loading(Some("app:com.x"));
    let nx = s.number("x");
    let a = acts(&world);
    assert_eq!(named(&a, "setLoading"), [json!(["setLoading", 1, "X", "com.x"])]);
    assert_eq!(named(&a, "setLoadingTabs"), [json!(["setLoadingTabs", 1, [na, nb, nx]])]);
    s.loading(None);
    let a = acts(&world);
    assert_eq!(named(&a, "setLoading"), [json!(["setLoading", 1, null, null])]);
    // A Safari host with no label: its logged form; its icon Safari's.
    s.loading(Some("safari:s-work"));
    assert_eq!(named(&acts(&world), "setLoading")[0][3], json!("com.apple.Safari"));
    s.loading(None);
    acts(&world);
    // Hosting moves: the window told before told none.
    set(&s, json!({ "hostingWindow": { "put": [[2]] } }));
    s.refresh_loading();
    assert_eq!(
        named(&acts(&world), "setLoadingTabs"),
        [json!(["setLoadingTabs", 1, []]), json!(["setLoadingTabs", 2, [na, nb]])]
    );
    // A card window's slow step: the card's own loader, nothing else; over, the same.
    s.loading(Some("safari:s-default#card"));
    s.loading(None);
    assert!(acts(&world).is_empty(), "the card's loader is its own");
    s.loading(None);
    assert_eq!(
        named(&acts(&world), "setLoading"),
        [json!(["setLoading", 2, null, null])],
        "then the page card's again"
    );
    assert!(world.reentries.get() > 0);
}

#[test]
fn a_panes_own_loader_kept_until_its_reveal_is_let_go() {
    let (s, world, lib) = session();
    item(&lib, "p", json!({ "title": "Pane page" }));
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "panesLaying": { "put": [[1, "safari:s-default#pane1", "p"], [1, "app:com.n", "n"]] },
                "revealHeld": { "put": [[1]] }, "labels": { "put": [["app:com.n", "Notes"]] } }),
    );
    s.loading(Some("safari:s-default#pane1"));
    let a = acts(&world);
    assert_eq!(named(&a, "setPaneLoading"), [json!(["setPaneLoading", 1, "p", "Pane page", "com.apple.Safari"])]);
    assert_eq!(named(&a, "setLoading"), [json!(["setLoading", 1, null, null])], "never the page area's loader");
    s.loading(None);
    assert!(named(&acts(&world), "setPaneLoading").is_empty(), "held while its reveal is");
    s.core().release_reveal(1);
    assert_eq!(named(&acts(&world), "setPaneLoading"), [json!(["setPaneLoading", 1, null, null, null])]);
    s.loading(Some("app:com.n"));
    assert_eq!(named(&acts(&world), "setPaneLoading"), [json!(["setPaneLoading", 1, "n", "Notes", "com.n"])]);
    // (Its slow step still under way: the reveal let go keeps it.)
    set(&s, json!({ "revealHeld": { "put": [[1]] } }));
    s.core().release_reveal(1);
    assert!(named(&acts(&world), "setPaneLoading").is_empty());
}

fn media(sources: Value) -> Value {
    json!({ "type": "media", "evil": "<script>", "sources": sources })
}

#[test]
fn toolbar_colour_is_only_for_the_named_hosted_tab() {
    let (s, world, lib) = session();
    item(&lib, "a", json!({ "url": "https://a.example/", "spaceId": "home" }));
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "open": { "put": [["a", "safari:s-default", "s-default"]] },
                "safariWindows": { "put": [["s-default", "main", 90]] }, "safariTabs": { "put": [["a", 500]] } }),
    );
    let tint = |tab: i64, color: Value| json!({"type":"toolbarTint", "tabId":tab, "itemId":"a", "url":"https://a.example/", "color":color});
    message(&s, "s-default", Some(90), tint(501, json!("#cc0033")));
    message(&s, "s-default", Some(90), tint(500, json!("#cc0033extra")));
    message(&s, "s-work", Some(90), tint(500, json!("#cc0033")));
    message(&s, "s-default", Some(91), tint(500, json!("#cc0033")));
    assert!(named(&acts(&world), "push").is_empty());
    for color in [json!("#cc0033"), Value::Null] {
        message(&s, "s-default", Some(90), tint(500, color.clone()));
        let pushed = named(&acts(&world), "push");
        assert_eq!(pushed.len(), 1);
        let page: Value = serde_json::from_str(pushed[0][2].as_str().unwrap_or("")).unwrap_or_default();
        assert_eq!(
            page,
            json!({"type":"toolbarTint","tabId":s.number("a"),"url":"https://a.example/","color":color.as_str().unwrap_or("")})
        );
    }
}

#[test]
fn a_cards_pages_colour_reaches_the_window_the_card_is_in() {
    let (s, world, _) = session();
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "safariWindows": { "put": [["s-default", "main", 90], ["s-default", "card", 91]] } }),
    );
    let said = json!({ "type": "peekColor", "url": "https://a.example/", "color": "#101214", "evil": 1 });
    message(&s, "s-default", Some(77), said.clone());
    assert!(named(&acts(&world), "push").is_empty(), "a window that isn't Margin's");
    message(&s, "s-default", Some(91), said);
    let pushed = named(&acts(&world), "push");
    assert_eq!(pushed.len(), 1);
    let page: Value = serde_json::from_str(pushed[0][2].as_str().unwrap_or("")).unwrap_or_default();
    assert_eq!(page, json!({ "type": "peekColor", "url": "https://a.example/", "color": "#101214" }));
}

#[test]
fn where_a_page_can_go_is_only_for_the_named_hosted_tab() {
    let (s, world, lib) = session();
    item(&lib, "a", json!({ "url": "https://a.example/", "spaceId": "home" }));
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "open": { "put": [["a", "safari:s-default", "s-default"]] },
                "safariWindows": { "put": [["s-default", "main", 90]] }, "safariTabs": { "put": [["a", 500]] } }),
    );
    let said = |tab: i64, url: &str| json!({"type":"pageHistory", "tabId":tab, "itemId":"a", "url":url, "back":true, "forward":false, "keys":["x"]});
    message(&s, "s-default", Some(90), said(501, "https://a.example/"));
    message(&s, "s-default", Some(90), said(500, "file:///a"));
    message(&s, "s-work", Some(90), said(500, "https://a.example/"));
    message(&s, "s-default", Some(91), said(500, "https://a.example/"));
    assert!(named(&acts(&world), "push").is_empty());
    message(&s, "s-default", Some(90), said(500, "https://a.example/"));
    let pushed = named(&acts(&world), "push");
    assert_eq!(pushed.len(), 1);
    let page: Value = serde_json::from_str(pushed[0][2].as_str().unwrap_or("")).unwrap_or_default();
    assert_eq!(
        page,
        json!({"type":"pageHistory","tabId":s.number("a"),"url":"https://a.example/","back":true,"forward":false})
    );
}

#[test]
fn a_gesture_in_a_page_is_told_to_the_window_that_shows_it_only() {
    let (s, world, lib) = session();
    world.windows.borrow_mut().push(2);
    for id in ["a", "b"] {
        item(&lib, id, json!({ "url": "https://a.example/", "spaceId": "home" }));
    }
    set(
        &s,
        json!({ "hostingWindow": { "put": [[2]] }, "shown": { "put": [[2, "a"]] },
                "open": { "put": [["a", "safari:s-default", "s-default"], ["b", "safari:s-default#pane1", "s-default"]] },
                "safariWindows": { "put": [["s-default", "main", 90], ["s-default", "pane1", 92]] },
                "safariTabs": { "put": [["a", 500], ["b", 600]] } }),
    );
    let swipe = |window: i64, tab: i64| {
        let g = json!({ "type": "gesture", "tabId": tab, "kind": "swipe", "state": "pulling", "progress": 0.4, "direction": 1 });
        message(&s, "s-default", Some(window), g);
        named(&acts(&world), "push")
    };
    let said = swipe(90, 500);
    assert_eq!(said.len(), 1);
    assert_eq!(said[0][1], json!(2), "the window showing it, not the one in front");
    let page: Value = serde_json::from_str(said[0][2].as_str().unwrap_or("")).unwrap_or_default();
    let want = json!({ "type": "gesture", "tabId": s.number("a"), "kind": "swipe", "state": "pulling", "progress": 0.4, "direction": 1 });
    assert_eq!(page, want);
    // Another page of the profile's, shown nowhere; a tab that's no item's; the person's own window: nothing.
    assert!(swipe(92, 600).is_empty() && swipe(90, 700).is_empty() && swipe(95, 500).is_empty());
    // In a split its other pane's too.
    let pane = json!({ "layouts": { "put": [[2, "a", null, [["b", "pane", [0, 0, 10, 10]]], "a", "sp"]] } });
    set(&s, pane);
    acts(&world);
    assert_eq!(swipe(92, 600).len(), 1);
}

/// A page speaks as it starts: before its show's answer has had its turn, or before its window is found again. Its newest
/// word is given once its tab is known, another tab's never.
#[test]
fn a_pages_early_word_waits_for_its_tab() {
    let (s, world, lib) = session();
    item(&lib, "a", json!({ "url": "https://a.example/", "spaceId": "home" }));
    set(&s, json!({ "hostingWindow": { "put": [[1]] }, "open": { "put": [["a", "safari:s-default", "s-default"]] } }));
    let ends = |tab: i64, back: bool| json!({"type":"pageHistory", "tabId":tab, "itemId":"a", "url":"https://a.example/", "back":back, "forward":false});
    let tint = json!({"type":"toolbarTint", "tabId":500, "itemId":"a", "url":"https://a.example/", "color":"#222222"});
    message(&s, "s-default", Some(90), ends(500, false));
    message(&s, "s-default", Some(90), ends(500, true));
    message(&s, "s-default", Some(90), tint);
    assert!(named(&acts(&world), "push").is_empty());
    set(&s, json!({ "safariWindows": { "put": [["s-default", "main", 90]] } }));
    s.core().tab_known("a", 500);
    let said = |a: &[Value]| -> Vec<Value> {
        named(a, "push").iter().map(|p| serde_json::from_str(p[2].as_str().unwrap_or("")).unwrap_or_default()).collect()
    };
    let got = said(&acts(&world));
    assert_eq!(got.len(), 2);
    assert_eq!((&got[0]["type"], &got[0]["back"]), (&json!("pageHistory"), &json!(true)));
    assert_eq!(got[1]["color"], json!("#222222"));
    // Given once; a word of a tab that isn't the item's any more: dropped.
    let before = named(&acts(&world), "push").len();
    s.core().tab_known("a", 500);
    message(&s, "s-default", Some(90), ends(700, true));
    s.core().tab_known("a", 501);
    s.core().tab_known("a", 700);
    assert!(named(&acts(&world), "push").len() <= before);
}

#[test]
fn the_mini_players_window_and_its_standing_push_taken_back() {
    let (s, world, lib) = session();
    world.windows.borrow_mut().push(2);
    item(&lib, "a", json!({ "url": "https://a.example/", "spaceId": "work" }));
    item(&lib, "b", json!({ "url": "https://b.example/", "spaceId": "home" }));
    lib.put("windows", "2", json!({ "spaceId": "work" }));
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "open": { "put": [["a", "safari:s-default", "s-default"], ["b", "safari:s-default", "s-default"]] },
                "safariWindows": { "put": [["s-default", "main", 90], ["s-default", "pane1", 92]] }, "safariTabs": { "put": [["b", 600]] } }),
    );
    // Its item's space shown in window 2: there, its tab by the UI's number, only the fields passed on.
    message(&s, "s-default", Some(92), media(json!([{ "tabId": 500, "itemId": "a", "playing": true }])));
    let a = acts(&world);
    let pushed = named(&a, "push");
    assert_eq!(pushed.len(), 1);
    assert_eq!(pushed[0][1], json!(2));
    let page: Value = serde_json::from_str(pushed[0][2].as_str().unwrap_or("")).unwrap_or_default();
    assert_eq!(page["type"], json!("media"));
    assert_eq!(page["sources"][0]["tabId"], json!(s.number("a")));
    assert!(page.get("evil").is_none());
    assert_eq!(s.core().read(|st| st.safari_tabs.get("a").copied()), Some(500), "the tab kept as its item's");
    // Another item's, its space shown nowhere: the hosting window's; window 2 given the empty one first.
    message(&s, "s-default", Some(90), media(json!([{ "tabId": 600, "playing": true }])));
    let pushed = named(&acts(&world), "push");
    assert_eq!(pushed.iter().map(|p| p[1].clone()).collect::<Vec<_>>(), [json!(2), json!(1)]);
    assert_eq!(
        serde_json::from_str::<Value>(pushed[0][2].as_str().unwrap_or("")).unwrap_or_default()["sources"],
        json!([])
    );
    // By its address, without its fragment and its last slash; another profile's window, a card push, a state push.
    message(
        &s,
        "s-default",
        Some(90),
        media(json!([{ "tabId": 777, "url": "https://b.example#t=3", "playing": true }])),
    );
    assert_eq!(named(&acts(&world), "push").len(), 1);
    assert_eq!(s.core().read(|st| st.safari_tabs.get("b").copied()), Some(777));
    message(&s, "s-work", Some(90), media(json!([])));
    message(&s, "s-default", Some(90), json!({ "type": "state" }));
    s.copy_message("chrome", "s-default", Some(90), br#"{"type":"media"}"#);
    assert!(named(&acts(&world), "push").is_empty());
    // (The card's pushes: card.rs's own, no Swift hop: a cancel and a key with no card do nothing.)
    message(&s, "s-default", Some(90), json!({ "type": "peekCancel", "id": "x" }));
    message(&s, "s-default", Some(90), json!({ "type": "cardKey", "key": "Escape" }));
    assert!(named(&acts(&world), "swift").is_empty());
    let out = s.copy_message("safari", "s-default", Some(90), b"[1]");
    assert!(out.log.first().is_some_and(|l| l.warn), "not an object: said once");
    // A window closed: its standing push forgotten (no empty one sent to it again).
    s.input(&json!({ "type": "loadingForget", "window": 1, "standing": true }));
    message(&s, "s-default", Some(90), media(json!([])));
    assert_eq!(named(&acts(&world), "push").iter().map(|p| p[1].clone()).collect::<Vec<_>>(), [json!(2)]);
}

/// Window 1 hosting `a` and `b`, pages of `browser` with a window each (91, 92), `a` in front.
fn own_windows(browser: &str) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["safari", browser], "itemWindows": [browser] } }));
    let (a, b) = (format!("{browser}:p-1@a"), format!("{browser}:p-1@b"));
    for (id, url) in [("a", "https://a.example/"), ("b", "https://b.example/")] {
        item(&lib, id, json!({ "url": url, "spaceId": "home", "target": { "kind": "web", "browser": browser } }));
    }
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "a"]] },
                "open": { "put": [["a", a, "p-1"], ["b", b, "p-1"]] }, "safariTabs": { "put": [["a", 500]] } }),
    );
    s.core().edit(Field::SafariWindows, |st| {
        st.web_browsers.insert("p-1".into(), browser.into());
        st.item_windows.insert("a".into(), ("p-1".into(), 91));
        st.item_windows.insert("b".into(), ("p-1".into(), 92));
    });
    acts(&world);
    (s, world, lib)
}

const OWN: [&str; 4] = ["chrome", "edge", "brave", "firefox"];

#[test]
fn a_page_loading_in_a_window_of_its_own_lights_its_row() {
    for browser in OWN {
        let (s, world, _) = own_windows(browser);
        let says = |window: i64, tabs: Value| {
            let msg = json!({ "type": "loading", "tabIds": tabs });
            s.copy_message(browser, "p-1", Some(window), msg.to_string().as_bytes());
            named(&acts(&world), "setLoadingTabs").into_iter().map(|l| l[2].clone()).collect::<Vec<_>>()
        };
        let (a, b) = (s.number("a"), s.number("b"));
        assert_eq!(says(91, json!([500])), [json!([a])], "{browser}");
        // (Opened behind, its tab not known yet: its window says so. Each window's word is that window's only.)
        assert_eq!(says(92, json!([600])), [json!([a, b])], "{browser}");
        assert_eq!(says(91, json!([])), [json!([b])], "{browser}");
        assert!(says(95, json!([700])).is_empty(), "the person's own window: no row's");
        assert_eq!(says(92, json!([])), [json!([])], "{browser}");
        // Its window gone while it loads: nothing loads there any more.
        assert_eq!(says(91, json!([500])), [json!([a])], "{browser}");
        s.input(&json!({ "type": "hostEvent", "kind": "quitByUser", "host": format!("{browser}:p-1@a") }));
        assert!(s.core().read(|st| !st.copy_loading.contains_key(&("p-1".to_string(), 91))));
        assert!(s.core().read(|st| !st.item_windows.contains_key("a")), "its window's id: another's in the next run");
    }
}

#[test]
fn the_mini_player_has_what_every_window_plays_the_playing_ones_first() {
    for browser in OWN {
        let (s, world, _) = own_windows(browser);
        let (a, b) = (s.number("a"), s.number("b"));
        let source = |tab: i64, item: &str, playing: bool, at: i64| json!({ "tabId": tab, "itemId": item, "playing": playing, "video": true, "updatedAt": at });
        let says = |window: i64, sources: Value| {
            s.copy_message(browser, "p-1", Some(window), media(sources).to_string().as_bytes());
            told(&world)
        };
        assert_eq!(says(91, json!([source(500, "a", true, 10)])), [vec![(a, true)]], "{browser}");
        // Another page's, paused: the one playing stays in the player.
        assert_eq!(says(92, json!([source(600, "b", false, 20)])), [vec![(a, true), (b, false)]], "{browser}");
        assert_eq!(says(92, json!([source(600, "b", true, 30)])), [vec![(b, true), (a, true)]], "the newest first");
        assert_eq!(says(92, json!([])), [vec![(a, true)]], "{browser}: only its own goes");
        // Picture in picture is Safari's so far: none started by itself for these.
        assert!(s.core().pip.borrow().videos.is_empty(), "{browser}");
        // Its window made anew with the browser's toolbar: heard before Margin knows its id, once each.
        assert_eq!(says(97, json!([source(500, "a", true, 40)])), [vec![(a, true)]], "{browser}");
        assert_eq!(says(91, json!([])), [vec![(a, true)]], "{browser}");
        // The person's own window, no item's tab in it, though at an item's address: nothing.
        let theirs = json!([{ "tabId": 900, "itemId": null, "url": "https://b.example/", "playing": true }]);
        assert!(says(98, theirs).is_empty(), "{browser}");
        // Its page's window gone: the player empty.
        s.core().edit(Field::SafariWindows, |st| st.item_windows.insert("a".into(), ("p-1".into(), 97)));
        s.input(&json!({ "type": "hostEvent", "kind": "quitByUser", "host": format!("{browser}:p-1@a") }));
        assert_eq!(told(&world), [Vec::<(i64, bool)>::new()], "{browser}");
    }
}

/// The mini player's sources pushed since: each push's, by the UI's numbers.
fn told(world: &World) -> Vec<Vec<(i64, bool)>> {
    let of = |p: &Value| -> Option<Vec<(i64, bool)>> {
        let page: Value = serde_json::from_str(p[2].as_str()?).ok()?;
        let list = (page["type"] == json!("media")).then(|| page["sources"].as_array().cloned())??;
        Some(list.iter().map(|m| (m["tabId"].as_i64().unwrap_or(0), m["playing"] == json!(true))).collect())
    };
    named(&acts(world), "push").iter().filter_map(of).collect()
}

#[test]
fn margins_page_feature_settings_told_to_a_copy_at_its_link_and_to_every_copy_linked_when_they_change() {
    let (s, world, _) = session();
    *world.profiles.borrow_mut() = vec!["s-default".into(), "s-work".into()];
    *world.settings.borrow_mut() =
        json!({ "blockGestures": true, "theme": "arcadia", "neverSleepSites": ["a.example"] });
    let said = |out: Out| {
        // (One command handed out a turn: the session's next turns until none is left.)
        let mut a = asks(&out);
        for _ in 0..5 {
            a.extend(asks(&s.tick(0.0)));
        }
        a.into_iter().filter(|a| a.2 == "pageSettings").map(|a| (a.1, a.3)).collect::<Vec<_>>()
    };
    // At a copy's link: Margin's own, only the ones its pages read.
    let page = json!({ "blockGestures": true, "neverSleepSites": ["a.example"] });
    let out = s.input(&json!({ "type": "linked", "profile": "s-default", "browser": "safari" }));
    assert_eq!(said(out), [("s-default".to_string(), page.clone())]);
    // A change to another setting: nothing; to one of them: every copy linked told.
    *world.settings.borrow_mut() = json!({ "blockGestures": true, "theme": "noir", "neverSleepSites": ["a.example"] });
    assert!(said(s.input(&json!({ "type": "settingsChanged" }))).is_empty());
    *world.settings.borrow_mut() = json!({ "blockGestures": false, "swipeNavigation": true, "newTabHint": false });
    let mut told = said(s.input(&json!({ "type": "settingsChanged" })));
    told.sort_by(|a, b| a.0.cmp(&b.0));
    let want = json!({ "blockGestures": false, "swipeNavigation": true, "newTabHint": false });
    assert_eq!(told, [("s-default".to_string(), want.clone()), ("s-work".to_string(), want)]);
}

#[test]
fn a_navigation_key_the_person_assigned_in_a_hosted_window_does_what_margins_own_key_does() {
    let (s, world, _) = session();
    set(
        &s,
        json!({ "safariWindows": { "put": [["s-default", "main", 90]] }, "open": { "put": [["e", "edge:p-e@e", "p-e"]] },
                "hostingWindow": { "put": [[1]] } }),
    );
    s.core().edit(Field::SafariWindows, |st| {
        st.web_browsers.insert("p-e".into(), "edge".into());
        st.item_windows.insert("e".into(), ("p-e".into(), 95));
    });
    acts(&world);
    let command = |browser: &str, profile: &str, window: i64, name: &str| {
        let m = json!({ "type": "appCommand", "name": name });
        s.copy_message(browser, profile, Some(window), m.to_string().as_bytes());
        named(&acts(&world), "push")
    };
    // From Edge's item's own window, Safari's main: Margin's page told the key, as `runKey` tells it; a tab key's
    // picks are a cycle's.
    let pushed = command("edge", "p-e", 95, "next-tab");
    assert_eq!(pushed, [json!(["push", 1, r#"{"type":"command","name":"next-tab","repeat":false}"#])]);
    assert!(s.core().read(|st| st.cycled_at.contains_key(&1)));
    assert_eq!(command("safari", "s-default", 90, "prev-space").len(), 1);
    // The person's own window, another profile's, a name that isn't a key of Margin's, New Window: nothing.
    assert!(command("edge", "p-e", 55, "next-tab").is_empty());
    assert!(command("edge", "p-other", 95, "next-tab").is_empty());
    assert!(command("edge", "p-e", 95, "reload-everything").is_empty());
    assert!(command("edge", "p-e", 95, "new-window").is_empty());
}

#[test]
fn a_copy_linked_its_set_asked_once_and_imported_none_asked_again_at_the_next_link() {
    let (s, _world, lib) = session();
    // (The link said, then the session's next turns (one command handed out a turn): the sets it asked for.)
    let linked = |browser: Option<&str>, profile: &str| {
        let mut m = json!({ "type": "linked", "profile": profile });
        if let Some(b) = browser {
            m["browser"] = json!(b);
        }
        let mut a = asks(&s.input(&m));
        for _ in 0..5 {
            a.extend(asks(&s.tick(0.0)));
        }
        a.retain(|a| a.2 == "importSet");
        a
    };
    let work = json!({ "values": { "spaces": { "w": { "name": "Work", "emoji": "", "color": "", "order": 0 } } } });
    // No browser said (the Mac's link until its hello says one): nothing asked.
    assert!(linked(None, "p-e").is_empty());
    // Asked once; no answer (an error): nothing imported, no marker; asked again at the next link.
    let a = linked(Some("edge"), "p-e");
    assert_eq!((a.len(), a[0].1.as_str(), a[0].2.as_str()), (1, "p-e", "importSet"));
    s.answer(a[0].0, json!({ "result": null, "error": "not linked" }));
    assert!(!lib.lib.set_imported("edge", "p-e"));
    let a = linked(Some("edge"), "p-e");
    assert_eq!(a.len(), 1, "asked again");
    s.answer(a[0].0, json!({ "result": work, "error": null }));
    s.tick(0.0);
    assert!(lib.lib.set_imported("edge", "p-e"));
    assert!(lib.lib.state().spaces.iter().any(|sp| &*sp.id == "edge:p-e:w"), "its space in the library");
    // Imported: never asked again; a set the first import took: never asked.
    assert!(linked(Some("edge"), "p-e").is_empty());
    lib.put("imports", "done", json!({ "at": 1, "sets": ["chrome:p-c"] }));
    assert!(linked(Some("chrome"), "p-c").is_empty());
    // A copy imported as Chrome's that says Brave now: its space Brave's, its set not asked for again.
    lib.put("spaces", "chrome:p-c:h", json!({ "name": "Home", "order": 5, "browser": "chrome", "profile": "p-c" }));
    assert!(linked(Some("brave"), "p-c").is_empty());
    assert!(lib.lib.state().spaces.iter().any(|sp| &*sp.id == "chrome:p-c:h" && &*sp.browser == "brave"));
    // A browser that isn't one: nothing asked.
    assert!(linked(Some("vivaldi"), "p-f").is_empty());
}

#[test]
fn a_hosted_pages_icon_as_its_copy_says_it_into_the_librarys_site_icons() {
    let (s, world, lib) = session();
    set(
        &s,
        json!({ "safariWindows": { "put": [["s-default", "main", 90]] }, "open": { "put": [["e", "edge:p-e@e", "p-e"]] } }),
    );
    s.core().edit(Field::SafariWindows, |st| {
        st.web_browsers.insert("p-e".into(), "edge".into());
        st.item_windows.insert("e".into(), ("p-e".into(), 95));
    });
    let png = {
        let mut bytes = vec![0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
        bytes.resize(40, 7);
        format!("data:image/png;base64,{}", base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes))
    };
    let icon = |browser: &str, profile: &str, window: i64, origin: &str, data: &str| {
        let m = json!({ "type": "hostIcon", "origin": origin, "data": data, "href": format!("{origin}/favicon.ico") });
        s.copy_message(browser, profile, Some(window), m.to_string().as_bytes())
    };
    let icons = || lib.lib.live("siteIcons");
    // Not taken: the person's own window (55), another profile's, an origin that isn't one, bytes that aren't an image.
    icon("safari", "s-default", 55, "https://a.test", &png);
    icon("safari", "s-work", 90, "https://a.test", &png);
    icon("safari", "s-default", 90, "javascript:alert(1)", &png);
    icon("safari", "s-default", 90, "https://a.test", "data:image/png;base64,PGh0bWw+");
    assert!(icons().is_empty());
    acts(&world);
    // Taken: Safari's main window, Edge's item's own; the windows draw again.
    icon("safari", "s-default", 90, "https://a.test", &png);
    icon("edge", "p-e", 95, "https://e.test", &png);
    let kept = icons();
    assert_eq!(kept.keys().cloned().collect::<Vec<_>>(), ["https://a.test", "https://e.test"]);
    assert_eq!(kept["https://a.test"]["data"], json!(png));
    assert_eq!(kept["https://a.test"]["href"], json!("https://a.test/favicon.ico"));
    let told = acts(&world).iter().filter(|a| *a == &json!(["libraryChanged", ["siteIcons"]])).count();
    assert_eq!(told, 2, "its observers told each time: the windows draw it");
    // A page can't say one.
    assert_eq!(
        ui(&s, "siteIconSeen", json!({ "origin": "https://evil.test", "data": png })),
        json!({ "route": "answer", "value": { "ok": false, "error": "not the page's" } })
    );
}

#[test]
fn an_items_sound_as_its_copy_says_it_drawn_again_only_on_change() {
    let (s, world, _) = session();
    set(
        &s,
        json!({ "open": { "put": [["a", "safari:s-default", "s-default"], ["e", "edge:p-e@e", "p-e"], ["n", "app:com.n", null]] } }),
    );
    // (The copy says each hosted item's sound itself: hosted.ts `hostSound`, any browser; not its own state's mirror.)
    let sound = |browser: &str, profile: &str, v: Value| {
        let mut m = json!({ "type": "hostSound" });
        for (k, x) in v.as_object().cloned().unwrap_or_default() {
            m[k] = x;
        }
        s.copy_message(browser, profile, Some(90), m.to_string().as_bytes())
    };
    let audio = |item: &str| s.core().read(|st| st.safari_audio.get(item).copied());
    sound("safari", "s-default", json!({ "itemId": "a", "audible": true, "muted": true }));
    assert_eq!(acts(&world), [json!(["changed"])]);
    assert_eq!(audio("a"), Some((true, true)));
    // The same again; another profile's word for it; an item not open, an app's, none named, not an object's fields.
    sound("safari", "s-default", json!({ "itemId": "a", "audible": true, "muted": true }));
    sound("safari", "s-work", json!({ "itemId": "a", "audible": false, "muted": false }));
    sound("safari", "s-default", json!({ "itemId": "z", "audible": true }));
    sound("safari", "s-default", json!({ "itemId": "n", "audible": true }));
    sound("safari", "s-default", json!({ "audible": true }));
    sound("safari", "s-default", json!({ "itemId": 5, "audible": true }));
    assert!(acts(&world).is_empty());
    assert_eq!((audio("z"), audio("n")), (None, None));
    // Edge's item, from Edge's copy (Windows' items windows): the same.
    sound("edge", "p-e", json!({ "itemId": "e", "audible": true, "muted": false }));
    assert_eq!((acts(&world), audio("e")), (vec![json!(["changed"])], Some((true, false))));
    // Quiet and not muted: nothing kept of it.
    sound("safari", "s-default", json!({ "itemId": "a", "audible": false, "muted": false }));
    assert_eq!(acts(&world), [json!(["changed"])]);
    assert_eq!(audio("a"), None);
    assert_eq!(s.drawn_windows("safari", "s-default"), Vec::<i64>::new());
    set(
        &s,
        json!({ "safariWindows": { "put": [["s-default", "main", 90], ["s-default", "card", 91], ["s-work", "main", 93]] } }),
    );
    assert_eq!(s.drawn_windows("safari", "s-default"), [90, 91]);
    assert!(s.drawn_windows("chrome", "s-default").is_empty(), "a Safari profile's windows: never Chrome's");
    // Chrome's and Edge's (Windows): a profile's main window and its items' own windows, sorted.
    s.core().edit(Field::SafariWindows, |st| {
        st.web_browsers.insert("p-e1".into(), "edge".into());
        st.safari_windows.insert(("p-e1".into(), Role::Main), 95);
        st.item_windows.insert("w2".into(), ("p-e1".into(), 97));
        st.item_windows.insert("w1".into(), ("p-e1".into(), 96));
        st.item_windows.insert("x".into(), ("p-other".into(), 98));
    });
    assert_eq!(s.drawn_windows("edge", "p-e1"), [95, 96, 97]);
    assert!(s.drawn_windows("chrome", "p-e1").is_empty(), "another browser's profile");
}

fn ui(s: &Session, kind: &str, payload: Value) -> Value {
    s.input(&json!({ "type": "ui", "kind": kind, "payload": payload })).reply.unwrap_or_default()
}

#[test]
fn add_ons_route_the_real_window_and_keep_the_group_without_an_extra_toast() {
    let (s, _, _) = session();
    let saved = ui(&s, "addOn.save", json!({"windowId":1,"undo":{"words":"Added Work","group":"g"}}));
    assert_eq!(saved["action"], "addOn.save");
    assert_eq!(saved["payload"]["undo"], json!({"window":1,"words":"Added Work","group":"g"}));
    let run = ui(&s, "addOn.run", json!({"windowId":1,"live":[{"item":"invented"}]}));
    assert_eq!(run["action"], "addOn.run");
    assert!(run["payload"]["live"].as_array().unwrap().iter().all(|a| a["item"] != "invented"));
    let close =
        ui(&s, "closeTab", json!({"windowId":1,"tabId":"a","undo":{"words":"Closed a tab","group":"g","quiet":true}}));
    assert_eq!(close["payload"]["undo"], json!({"window":1,"words":"","group":"g"}));
}

#[test]
fn the_uis_requests_routed() {
    let (s, world, _) = session();
    set(&s, json!({ "shown": { "put": [[1, "a"]] }, "open": { "put": [["a", "app:com.a", null]] } }));
    let n = s.number("a");
    let selection = json!({ "windowId": 1, "sourceSpace": "one", "selection": [{"tabId":"b"}, {"tabId":"c"}] });
    let mut marked = selection.clone();
    marked["undo"] = json!({ "window": 1 });
    assert_eq!(ui(&s, "closeTab", selection)["payload"], marked, "leave the foreground item alone");
    let r = ui(&s, "closeTab", json!({ "windowId": 1, "tabId": n, "nextTo": n, "hint": "x" }));
    assert_eq!(
        r,
        json!({ "route": "perform", "action": "closeTab", "payload": { "windowId": 1, "tabId": "a", "nextTo": "a", "undo": { "window": 1 } } }),
        "the person's own: marked, so it can be undone"
    );
    // An edit that isn't undone: no mark, but with words of the page's own (one of its own that spans requests).
    assert_eq!(ui(&s, "openPin", json!({ "pinId": "p" }))["payload"].get("undo"), None);
    let own = json!({ "words": "Colors used in every space", "group": "g1", "window": 9, "more": 1 });
    assert_eq!(
        ui(&s, "renameSpace", json!({ "windowId": 2, "spaceId": "x", "undo": own }))["payload"]["undo"],
        json!({ "window": 2, "words": "Colors used in every space", "group": "g1" }),
        "its window the one that asked, whatever the page says"
    );
    assert_eq!(
        ui(&s, "setSpaceTheme", json!({ "windowId": 2, "spaceId": "x", "theme": "dos" }))["payload"]["undo"],
        json!({ "window": 2 }),
        "a space's theme, name and colors: ⌘Z without a toast"
    );
    assert_eq!(
        ui(&s, "pinTab", json!({ "tabId": 99 }))["payload"]["tabId"],
        json!(99),
        "a number never given: as it came"
    );
    assert_eq!(ui(&s, "updateSettings", json!({ "x": 1 }))["route"], json!("settings"));
    // A theme imported or linked: the shell's, for the window that asked (docs/THEME-STORE.md §1), never the library's.
    for name in [
        "theme.import",
        "theme.link",
        "theme.save",
        "theme.remove",
        "theme.unlink",
        "theme.store.open",
        "theme.store.try",
        "theme.store.report",
        "theme.share",
        "theme.export",
    ] {
        assert_eq!(
            ui(&s, name, json!({ "windowId": 3, "id": "mine" })),
            json!({ "route": "theme", "name": name, "payload": { "windowId": 3, "id": "mine" }, "window": 3 }),
            "{name}"
        );
    }
    assert_eq!(ui(&s, "theme.other", json!({}))["route"], json!("perform"), "only those");
    // Settings › Brief: the shell's, for the window that asked (docs/BRIEF.md §5).
    for name in [
        "brief.activity",
        "brief.page",
        "brief.open",
        "brief.morning",
        "brief.calendar",
        "brief.digest",
        "brief.source",
        "brief.preview",
        "brief.ai.open",
        "brief.ai.set",
        "brief.ai.ask",
        "brief.ai.forget",
        "brief.ai.test",
    ] {
        assert_eq!(
            ui(&s, name, json!({ "windowId": 3, "tier": "small" })),
            json!({ "route": "brief", "name": name, "payload": { "windowId": 3, "tier": "small" }, "window": 3 }),
            "{name}"
        );
    }
    assert_eq!(ui(&s, "brief.other", json!({}))["route"], json!("perform"), "only those");
    // Ask and the AIs go to the chat in the window that asked.
    for name in crate::chat::NAMES {
        assert_eq!(
            ui(&s, name, json!({ "windowId": 3, "text": "x" })),
            json!({ "route": "chat", "event": { "page": name, "text": "x" }, "window": 3 }),
            "{name}"
        );
    }
    // A theme's list of changes (library/changes.rs): the library object's, in the window that asked.
    for name in crate::library::changes::NAMES {
        assert_eq!(
            ui(&s, name, json!({ "windowId": 3, "theme": "arcadia" })),
            json!({ "route": "perform", "action": name, "payload": { "windowId": 3, "theme": "arcadia" } }),
            "{name}"
        );
    }
    assert_eq!((crate::chat::NAMES.len(), crate::library::changes::NAMES.len()), (17, 8));
    for name in ["ask.other", "ai.key", "theme.turned"] {
        assert_eq!(ui(&s, name, json!({}))["route"], json!("perform"), "{name}: only those");
    }
    // The command bar's New Window: the platform's, a Margin window of its own as ⌘N makes it; a pick learned and
    // Settings' clear: the library object's (library/learned.rs), as they came.
    assert_eq!(
        ui(&s, "newWindow", json!({ "windowId": 3, "fromWindowId": 3 })),
        json!({ "route": "newWindow", "window": 3 })
    );
    assert_eq!(
        ui(&s, "palettePicked", json!({ "query": "gi", "key": "pin:p" })),
        json!({ "route": "perform", "action": "palettePicked", "payload": { "query": "gi", "key": "pin:p" } })
    );
    assert_eq!(ui(&s, "paletteForget", json!({}))["action"], json!("paletteForget"));
    assert_eq!(
        ui(&s, "copyUrl", json!({ "url": "https://a/" })),
        json!({ "route": "answer", "value": { "ok": true, "result": true }, "pasteboard": "https://a/" })
    );
    assert_eq!(ui(&s, "copyUrl", json!({ "url": "" })).get("pasteboard"), None);
    assert_eq!(
        ui(&s, "app.open", json!({ "bundleId": "not one" }))["value"],
        json!({ "ok": false, "error": "not a bundle id" })
    );
    // (An engine an older Margin stored: never read; none named by macOS: Google's.)
    *world.settings.borrow_mut() =
        json!({ "favoritesScope": "profile", "safariSearch": { "template": "https://d.example/?q=%s" } });
    let r = ui(&s, "search", json!({ "windowId": 1, "query": " \u{3000}a b\n" }));
    assert_eq!(
        r,
        json!({ "route": "perform", "action": "newTab", "payload": { "windowId": 1, "url": "https://www.google.com/search?client=safari&rls=en&q=a%20b&ie=UTF-8&oe=UTF-8", "title": "a b", "undo": { "window": 1 } } })
    );
    assert_eq!(ui(&s, "search", json!({ "query": " " })), json!({ "route": "none" }));
    // The command bar's ⌘⏎ and ⌥⏎ (Arc's): the search behind, or into a split, as the library's newTab takes them;
    // anything but true said nothing.
    let r = ui(&s, "search", json!({ "windowId": 1, "query": "a", "background": true, "split": "yes" }));
    assert_eq!(r["payload"]["background"], json!(true));
    assert_eq!(r["payload"].get("split"), None);
    let r = ui(&s, "search", json!({ "windowId": 1, "query": "a", "split": true }));
    assert_eq!((r["payload"]["split"].clone(), r["payload"].get("background")), (json!(true), None));
    // The page's address edited (⌘L): an address as it is, a search as the engine's address with its words as the title.
    let r = ui(&s, "navigateTab", json!({ "windowId": 1, "tabId": n, "url": "https://b/" }));
    assert_eq!(
        r,
        json!({ "route": "perform", "action": "navigateTab", "payload": { "windowId": 1, "tabId": "a", "url": "https://b/" } })
    );
    let r = ui(&s, "navigateTab", json!({ "windowId": 1, "tabId": n, "query": " cats " }));
    assert_eq!(r["payload"]["title"], json!("cats"));
    assert_eq!(
        r["payload"]["url"],
        json!("https://www.google.com/search?client=safari&rls=en&q=cats&ie=UTF-8&oe=UTF-8")
    );
    assert_eq!(r["payload"].get("query"), None);
    let r = ui(&s, "addFavorite", json!({ "windowId": 1, "tabId": n, "scope": "profile:evil", "favoritesScope": "x" }));
    let marked = json!({ "windowId": 1, "tabId": "a", "favoritesScope": "profile", "undo": { "window": 1 } });
    assert_eq!(r["payload"], marked);
    // Clear's too: which favorites the sidebar shows, whose pages it leaves open.
    let r = ui(&s, "clearToday", json!({ "windowId": 1, "favoritesScope": "x" }));
    assert_eq!(r["payload"], json!({ "windowId": 1, "favoritesScope": "profile", "undo": { "window": 1 } }));
    *world.settings.borrow_mut() = Value::Null;
    assert_eq!(ui(&s, "addFavorite", json!({}))["payload"]["favoritesScope"], json!("global"));
    assert_eq!(
        ui(&s, "sidebarScroll", json!({})),
        json!({ "route": "answer", "value": { "ok": true, "result": null } })
    );
    acts(&world);
    // ⌘W: the card's first (card.rs's: none here), else the item shown there.
    assert_eq!(ui(&s, "closeTab", json!({ "windowId": 1 }))["payload"]["tabId"], json!("a"));
    assert_eq!(ui(&s, "closeTab", json!({ "windowId": 2 })), json!({ "route": "none" }));
    assert_eq!(ui(&s, "closeTab", json!({ "windowId": 1 }))["payload"].get("split"), None, "no split shown");
    // A split shown: one row of the tab list, closed whole.
    let split = Layout {
        main: "a".into(),
        main_rect: None,
        extras: vec![state::Extra { item: "b".into(), role: "pane".into(), rect: Rect::ZERO }],
        focused: "a".into(),
        split: Some("sp".into()),
    };
    s.core().edit(Field::Layouts, |st| st.layouts.insert(1, split));
    assert_eq!(
        ui(&s, "closeTab", json!({ "windowId": 1 }))["payload"],
        json!({ "windowId": 1, "tabId": "a", "split": true, "undo": { "window": 1 } })
    );
    s.core().edit(Field::Layouts, |st| st.layouts.remove(&1));
    assert_eq!(ui(&s, "peek.close", json!({ "windowId": 1 }))["value"], json!({ "ok": true, "result": true }));
    assert_eq!(
        ui(&s, "peek.go", json!({ "windowId": 1, "query": " " }))["value"],
        json!({ "ok": false, "error": "no address" })
    );
    // (An address that isn't one: the loading card the page drew for it goes, and it says so.)
    acts(&world);
    ui(&s, "peek.go", json!({ "windowId": 1, "url": "https://exa mple.com" }));
    let said: Vec<Value> =
        named(&acts(&world), "push").iter().filter_map(|a| serde_json::from_str(a[2].as_str()?).ok()).collect();
    assert_eq!(said[0]["peek"], Value::Null);
    assert_eq!((said[0]["type"].clone(), said[1]["type"].clone()), (json!("peek"), json!("toast")));
    // The launcher and the start screen's choices: the core's own flows (start.rs), no Swift asked.
    ui(&s, "openLauncher", json!({ "windowId": 1, "settings": 1 }));
    ui(&s, "startup.retry", json!({}));
    assert!(named(&acts(&world), "swift").is_empty());
    s.tick(0.0);
    let settings: Vec<Value> = acts(&world).into_iter().filter(|a| a[0] == json!("perform")).collect();
    assert_eq!(settings, [json!(["perform", "openMarginPage", { "windowId": 1, "page": "settings" }])]);
    s.tick(0.0);
    // The history's in the queue (navigate), an app's open at once (its flow's first part in the call).
    set(&s, json!({ "open": { "put": [["a", "safari:p", "p"]] } }));
    let out = s.input(&json!({ "type": "ui", "kind": "goBack", "payload": { "windowId": 1 } }));
    assert!(out.ready && out.start.is_empty());
    s.tick(0.0);
    let out = s.input(&json!({ "type": "ui", "kind": "app.open", "payload": { "bundleId": "com.b", "windowId": 1 } }));
    let next = s.tick(0.0);
    assert!(
        !out.start.is_empty() || !next.start.is_empty() || s.done().iter().any(|l| l.starts_with("com.b")),
        "openApp run: {:?}",
        s.done()
    );
}

#[test]
fn the_rows_the_ui_draws_numbered_in_order_of_first_use() {
    let (s, world, _) = session();
    set(
        &s,
        json!({ "hostingWindow": { "put": [[2]] }, "shown": { "put": [[2, "c"]] }, "requested": { "put": [[2, "b"]] },
                "open": { "put": [["c", "app:com.c", null], ["a", "safari:p", "p"]] }, "marginOpen": { "put": [["m"]] },
                "safariAudio": { "put": [["a", true, false]] }, "safariMuted": { "put": [["c"]] } }),
    );
    let layout = json!({ "layouts": { "put": [[2, "c", null, [["b", "pane", [0, 0, 10, 10]], ["z", "pane", [0, 0, 10, 10]]], "c", null]] } });
    set(&s, layout);
    let _ = &world;
    let (w, rows) = s.live_plan(None, &mut |i| i != "m").unwrap_or_default();
    assert_eq!(w, 2);
    let got: Vec<(String, i64, i64, bool, bool, bool, bool)> =
        rows.iter().map(|r| (r.item.clone(), r.number, r.index, r.active, r.visible, r.audible, r.muted)).collect();
    assert_eq!(
        got,
        [
            ("a".into(), 1, 0, false, false, true, false),
            ("b".into(), 2, 1, true, false, false, false),
            ("c".into(), 3, 2, false, true, false, true),
        ]
    );
    assert_eq!((s.open_row("a"), s.open_row("b"), s.open_row("m")), (Some(1), None, None));
    assert_eq!(s.item_of_tab(3).as_deref(), Some("c"));
    // Nothing open: nothing asked, nothing numbered.
    let (s, world, _) = session();
    assert_eq!(s.live_plan(None, &mut |_| panic!("not asked")), None);
    assert!(acts(&world).is_empty());
}

// Two Margin windows, the item of the one behind on its card: its page was told nothing was in front, so its split was laid
// out only 3 s after it was in use again, and not shown (the real Mac, 2026-12-25).
#[test]
fn each_margin_window_draws_its_own_item_in_front() {
    let (s, _world, _) = session();
    set(
        &s,
        json!({ "hostingWindow": { "put": [[2]] }, "shown": { "put": [[2, "c"]] }, "elsewhere": { "put": [[1, "a"]] },
                "open": { "put": [["a", "app:com.a", null], ["c", "app:com.c", null]] } }),
    );
    let front = |of: Option<i64>| {
        let (w, rows) = s.live_plan(of, &mut |_| true).unwrap_or_default();
        (w, rows.into_iter().filter(|r| r.active).map(|r| r.item).collect::<Vec<_>>())
    };
    assert_eq!(front(Some(1)), (1, vec!["a".to_string()]), "its card's, kept in front");
    assert_eq!(front(Some(2)), (2, vec!["c".to_string()]));
    assert_eq!(front(Some(3)), (3, vec![]), "one with nothing of its own");
    assert_eq!(front(None), (2, vec!["c".to_string()]), "the one hosting");
    // In front again: asked for there, and still the other's till it's left.
    set(&s, json!({ "requested": { "put": [[1, "a"]] } }));
    assert_eq!((front(Some(1)).1, front(Some(2)).1), (vec!["a".to_string()], vec!["c".to_string()]));
}

#[test]
fn what_a_window_draws_is_the_librarys_snapshot_with_the_open_items_as_tabs() {
    // The library's items (`t-` ids, as the rules keep them), three open, one not kept (Margin's own page `m`).
    let (s, _, lib) = session();
    for (id, space) in [("t-a", "home"), ("t-b", "home"), ("t-c", "work"), ("t-d", "home")] {
        lib.put(
            "tabs",
            id,
            json!({ "url": format!("https://{id}.example/"), "title": id, "spaceId": space, "order": 1 }),
        );
    }
    let text = lib.lib.snapshot().text.clone();
    let picks = crate::library::picks::text(&lib.lib.state(), lib.lib.compare());
    // This session opens regular windows. Only a host that opted into private windows offers that command.
    let platform = crate::library::commands::Platform { private_windows: false, ..Default::default() };
    let commands = crate::library::commands::text_for(&lib.lib.state(), None, &[], platform);
    assert_eq!(
        s.state_text(&lib.lib, "", None),
        format!("{},{picks},{commands}}}", &text[..text.len() - 1]),
        "nothing open: the snapshot as it is, the items the actions would pick and the command bar's commands after it"
    );
    set(
        &s,
        json!({ "hostingWindow": { "put": [[2]] }, "shown": { "put": [[2, "t-c"]] }, "requested": { "put": [[2, "t-b"]] },
                "open": { "put": [["t-c", "app:com.c", null], ["t-a", "safari:p", "p"]] }, "marginOpen": { "put": [["m"]] },
                "safariAudio": { "put": [["t-a", true, false]] } }),
    );
    // (An edit first: this draw is the first to make the new revision's snapshot.)
    lib.put("tabs", "t-e", json!({ "url": "https://t-e.example/", "title": "t-e", "spaceId": "home", "order": 2 }));
    let drawn: Value =
        serde_json::from_str(&s.state_text(&lib.lib, r#""settings":{"a":1},"favicons":{}"#, None)).unwrap();
    let open = &drawn["openTabs"];
    let numbers: Vec<i64> = ["t-a", "t-b", "t-c"].iter().map(|i| s.number(i)).collect();
    assert_eq!(open["tabs"].as_object().map(|t| t.len()), Some(3), "{open}");
    let tab = |n: i64| &open["tabs"][n.to_string()];
    assert_eq!(tab(numbers[0])["audible"], json!(true));
    assert_eq!((tab(numbers[1])["active"].clone(), tab(numbers[1])["mid"].clone()), (json!(true), json!("t-b")));
    assert_eq!(
        (tab(numbers[2])["windowId"].clone(), open["tabSpace"][numbers[2].to_string()].clone()),
        (json!(2), json!("work"))
    );
    assert_eq!(
        open["keptTabs"].as_object().map(|k| k.keys().cloned().collect::<Vec<_>>()),
        Some(vec!["t-d".to_string(), "t-e".to_string()])
    );
    assert_eq!((drawn["settings"].clone(), drawn["favicons"].clone()), (json!({ "a": 1 }), json!({})));
    // The items the library's actions would pick (library/picks.rs), every item's, open or kept: the page draws a
    // close, a space's switch and a split's add with them, never its own guess.
    assert_eq!(drawn["picks"]["afterClose"]["t-b"], json!("t-a"), "{}", drawn["picks"]);
    assert_eq!(drawn["picks"]["splitWith"].as_object().map(|o| o.len()), Some(4), "t-c alone in its space: none");
    assert_eq!(drawn["splitLimits"]["paneLeast"]["width"], json!(220));
    // The command bar's commands for the window drawn (library/commands.rs): its item in front, by its row's number.
    assert_eq!(
        (drawn["commands"]["item"].clone(), drawn["commands"]["row"].clone()),
        (json!("t-b"), json!(numbers[1]))
    );
    let close = drawn["commands"]["list"].as_array().and_then(|l| l.iter().find(|c| c["id"] == "close-tab")).cloned();
    assert_eq!(close.map(|c| c["run"].clone()), Some(json!([["tab.close", numbers[1]]])));
    let mute = drawn["commands"]["list"].as_array().and_then(|l| l.iter().find(|c| c["id"] == "mute-all")).cloned();
    assert_eq!(mute.map(|c| c["run"].clone()), Some(json!([["tab.mute", numbers[0]]])), "the open row that plays");
}

#[test]
fn the_palettes_engine_and_suggestions() {
    let (s, world, _) = session();
    let engine = |id: Value, name: Value| {
        s.input(&json!({ "type": "searchEngine", "identifier": id, "name": name })).reply.unwrap_or_default()
    };
    // No engine named yet: no suggestions, the search to Google's (an engine an older Margin stored: never read).
    *world.settings.borrow_mut() = json!({ "safariSearch": { "template": "https://d.example/?q=%s" } });
    assert_eq!(
        ui(&s, "search.suggest", json!({ "windowId": 1, "query": "we" })),
        json!({ "route": "suggest", "value": { "ok": true, "result": { "engine": null, "on": true, "items": [] } } })
    );
    assert_eq!(
        ui(&s, "search", json!({ "windowId": 1, "query": "a" }))["payload"]["url"],
        json!("https://www.google.com/search?client=safari&rls=en&q=a&ie=UTF-8&oe=UTF-8")
    );
    // macOS names DuckDuckGo: the search and the suggestions its.
    assert_eq!(
        engine(json!("com.duckduckgo"), json!("DuckDuckGo")),
        json!({ "engine": { "id": "duckduckgo", "name": "DuckDuckGo" } })
    );
    assert_eq!(
        ui(&s, "search", json!({ "windowId": 1, "query": "a b" }))["payload"]["url"],
        json!("https://duckduckgo.com/?q=a%20b&t=osx&ia=web")
    );
    assert_eq!(
        ui(&s, "peek.go", json!({ "windowId": 1, "query": "x" }))["value"]["ok"],
        json!(true),
        "the card's search too"
    );
    let r = ui(&s, "search.suggest", json!({ "windowId": 1, "query": "we" }));
    assert_eq!(r["value"]["result"]["engine"], json!({ "id": "duckduckgo", "name": "DuckDuckGo" }));
    let fetch = r["fetch"].clone();
    assert_eq!(fetch["url"], json!("https://duckduckgo.com/ac/?q=we&type=list"));
    assert_eq!(fetch["window"], json!(1));
    // Typed on meanwhile: held, asked once it answers.
    assert_eq!(ui(&s, "search.suggest", json!({ "windowId": 1, "query": "wea" })).get("fetch"), None);
    let answer = |seq: &Value, status: i64, body: &str| {
        s.input(&json!({ "type": "suggestAnswer", "window": 1, "seq": seq, "status": status, "body": body }))
            .reply
            .unwrap_or_default()
    };
    let out = answer(&fetch["seq"], 200, r#"["we",["web","weather"]]"#);
    assert_eq!(
        out["push"],
        json!({ "type": "suggestions", "query": "we", "items": ["web", "weather"], "engine": { "id": "duckduckgo", "name": "DuckDuckGo" } })
    );
    assert_eq!(out["fetch"]["url"], json!("https://duckduckgo.com/ac/?q=wea&type=list"));
    assert_eq!(answer(&out["fetch"]["seq"], 0, ""), json!({}), "failed: nothing shown");
    // Known: in the answer itself.
    let r = ui(&s, "search.suggest", json!({ "windowId": 1, "query": "we" }));
    assert_eq!(r["value"]["result"]["items"], json!(["web", "weather"]));
    assert_eq!(r.get("fetch"), None);
    // Off in the settings: none asked.
    *world.settings.borrow_mut() = json!({ "searchSuggestions": false });
    let r = ui(&s, "search.suggest", json!({ "windowId": 1, "query": "other" }));
    assert_eq!((r["value"]["result"]["on"].clone(), r.get("fetch")), (json!(false), None));
    // The local index still answers with both history and online suggestions off.
    *world.settings.borrow_mut() = json!({ "searchSuggestions": false, "keepHistory": false });
    let local = ui(&s, "search.suggest", json!({ "windowId": 1, "query": " Jupyter " }));
    assert_eq!(local["value"]["result"]["website"], "jupyter.org");
    assert_eq!(local.get("fetch"), None);
    // "Search with" in the settings: that one, for searches, suggestions and the name shown, whatever macOS names.
    *world.settings.borrow_mut() = json!({ "searchWith": "brave" });
    let r = ui(&s, "search.suggest", json!({ "windowId": 1, "query": "we" }));
    assert_eq!(r["value"]["result"]["engine"], json!({ "id": "brave", "name": "Brave Search" }));
    assert_eq!(r["fetch"]["url"], json!("https://search.brave.com/api/suggest?q=we"), "nothing kept of the last's");
    assert_eq!(
        ui(&s, "search", json!({ "windowId": 1, "query": "a b" }))["payload"]["url"],
        json!("https://search.brave.com/search?q=a%20b")
    );
    assert_eq!(engine(json!("com.bing.www"), json!("Bing"))["engine"]["id"], json!("brave"));
    // (One not known: as with none.)
    *world.settings.borrow_mut() = json!({ "searchWith": "gone" });
    assert_eq!(engine(json!("com.duckduckgo"), Value::Null)["engine"]["id"], json!("duckduckgo"));
    // An engine not Safari's: none, and the search back to Google's.
    assert_eq!(engine(json!("com.baidu.www"), json!("Baidu")), json!({ "engine": null }));
    *world.settings.borrow_mut() = Value::Null;
    assert!(
        ui(&s, "search", json!({ "windowId": 1, "query": "a" }))["payload"]["url"]
            .as_str()
            .unwrap()
            .starts_with("https://www.google.com/search?client=safari")
    );
    assert_eq!(ui(&s, "search.suggest", json!({ "query": "a" })), json!({ "route": "none" }), "no window");
}

/// The platform's word (`newWindows`, Windows' `false`: one Margin window yet) reaches the command bar's New Window in
/// what a window draws: greyed there; the Mac's default runs it.
#[test]
fn new_window_greyed_where_the_platform_has_one_margin_window() {
    let (s, _, lib) = session();
    let new_window = |s: &Session| {
        let v: Value = serde_json::from_str(&s.state_text(&lib.lib, "", None)).unwrap();
        v["commands"]["list"].as_array().unwrap().iter().find(|c| c["id"] == "new-window").map(|c| c["on"].clone())
    };
    assert_eq!(new_window(&s), Some(json!(true)), "the Mac's: ⌘N's window");
    let full_page = |s: &Session| {
        let v: Value = serde_json::from_str(&s.state_text(&lib.lib, "", None)).unwrap();
        v["commands"]["list"].as_array().unwrap().iter().find(|c| c["id"] == "full-page").map(|c| c["title"].clone())
    };
    let mac = full_page(&s);
    s.input(&json!({ "type": "options", "options": { "newWindows": false, "pageAlone": false } }));
    assert_eq!(new_window(&s), Some(json!(false)));
    assert_ne!(full_page(&s), mac, "a window that can be in full screen: Full Screen, no Full Page");
}

/// A hosted item's row follows its page, as in Arc: the page's title and address (each `visit`, history kept or not), the
/// person's own name for it (`customTitle`, its rename) kept over them; never from the person's own window. Chrome's and
/// Edge's: the item the copy names, of that copy's profile, even before its show is answered (its page can load first).
#[test]
fn a_hosted_items_row_follows_its_pages_title_unless_the_person_renamed_it() {
    let (s, world, lib) = session();
    let web = json!({ "kind": "web", "browser": "safari", "profile": "s-default" });
    lib.put("spaces", "sp", json!({ "name": "Home", "emoji": "", "color": "", "order": 0 }));
    item(
        &lib,
        "t-a",
        json!({ "url": "https://a.example/", "title": "https://a.example/", "spaceId": "sp", "target": web }),
    );
    item(
        &lib,
        "t-r",
        json!({ "url": "https://r.example/", "title": "R", "customTitle": "Mine", "spaceId": "sp", "target": web }),
    );
    set(
        &s,
        json!({ "open": { "put": [["t-a", "safari:s-default", "s-default"], ["t-r", "safari:s-default", "s-default"]] },
                "safariWindows": { "put": [["s-default", "main", 90]] } }),
    );
    let visit = |window: i64, v: Value| {
        let mut m = json!({ "type": "visit", "load": true });
        for (k, x) in v.as_object().cloned().unwrap_or_default() {
            m[k] = x;
        }
        message(&s, "s-default", Some(window), m);
    };
    let field = |id: &str, k: &str| lib.lib.item("tabs", id).and_then(|v| v.get(k).cloned());
    // Its page loaded: the row's title and address the page's; then its title as it comes.
    visit(90, json!({ "itemId": "t-a", "tabId": 1, "url": "https://a.example/next", "title": "Next" }));
    assert_eq!(
        (field("t-a", "title"), field("t-a", "url")),
        (Some(json!("Next")), Some(json!("https://a.example/next")))
    );
    visit(
        90,
        json!({ "itemId": "t-a", "tabId": 1, "url": "https://a.example/next", "title": "Next — A", "load": false }),
    );
    assert_eq!(field("t-a", "title"), Some(json!("Next — A")));
    // Renamed: its page's title kept under the person's own name, which the row shows.
    visit(90, json!({ "itemId": "t-r", "tabId": 2, "url": "https://r.example/", "title": "R's page" }));
    assert_eq!((field("t-r", "title"), field("t-r", "customTitle")), (Some(json!("R's page")), Some(json!("Mine"))));
    // History off: the row follows all the same.
    *world.settings.borrow_mut() = json!({ "keepHistory": false });
    visit(90, json!({ "itemId": "t-a", "tabId": 1, "url": "https://a.example/next", "title": "Later", "load": false }));
    assert_eq!(field("t-a", "title"), Some(json!("Later")));
    // Loaded before its show was answered (the first page after a start): once its tab is known, its load and the title that
    // came after; another tab's never.
    item(
        &lib,
        "t-f",
        json!({ "url": "https://f.example", "title": "https://f.example", "spaceId": "sp", "target": web }),
    );
    let first = |tab: i64, title: &str, load: bool| {
        visit(90, json!({ "itemId": "t-f", "tabId": tab, "url": "https://f.example/", "title": title, "load": load }));
    };
    first(3, "", true);
    first(3, "F", false);
    assert_eq!(field("t-f", "title"), Some(json!("https://f.example")));
    *world.settings.borrow_mut() = Value::Null;
    let before = lib.lib.history_counts().0;
    set(&s, json!({ "open": { "put": [["t-f", "safari:s-default", "s-default"]] } }));
    s.core().tab_known("t-f", 3);
    assert_eq!(field("t-f", "title"), Some(json!("F")));
    assert_eq!(lib.lib.history_counts().0, before + 1);
    set(&s, json!({ "open": { "del": ["t-f"] } }));
    first(4, "Another tab's", true);
    set(&s, json!({ "open": { "put": [["t-f", "safari:s-default", "s-default"]] } }));
    s.core().tab_known("t-f", 5);
    assert_eq!(field("t-f", "title"), Some(json!("F")));
    // The person's own window: nothing.
    visit(55, json!({ "itemId": "t-a", "tabId": 1, "url": "https://a.example/other", "title": "Theirs" }));
    assert_eq!(field("t-a", "title"), Some(json!("Later")));
    // Edge's item, its page loaded before its show was answered (not open yet): its row the page's all the same; never
    // from another profile's copy, nor another browser's of the same profile name.
    *world.settings.borrow_mut() = Value::Null;
    let edge = json!({ "kind": "web", "browser": "edge", "profile": "p-e" });
    item(
        &lib,
        "t-e",
        json!({ "url": "https://e.example/", "title": "https://e.example/", "spaceId": "sp", "target": edge }),
    );
    let from = |browser: &str, profile: &str, title: &str| {
        let m = json!({ "type": "visit", "load": true, "itemId": "t-e", "tabId": 7, "url": "https://e.example/", "title": title });
        s.copy_message(browser, profile, Some(12), m.to_string().as_bytes());
    };
    from("edge", "p-other", "Other's");
    from("chrome", "p-e", "Chrome's");
    assert_eq!(field("t-e", "title"), Some(json!("https://e.example/")));
    from("edge", "p-e", "E's page");
    assert_eq!(field("t-e", "title"), Some(json!("E's page")));
    // Naming no profile (what Margin gives one of its own making): the copy's it opens in, its browser's first linked.
    let bare = json!({ "kind": "web", "browser": "edge" });
    item(&lib, "t-e", json!({ "url": "https://e.example/", "title": "e.example", "spaceId": "sp", "target": bare }));
    *world.profiles.borrow_mut() = vec!["p-e".into(), "p-other".into()];
    from("edge", "p-e", "Not where a profile has to be named");
    assert_eq!(field("t-e", "title"), Some(json!("e.example")));
    s.input(&json!({ "type": "options", "options": { "anyBrowserProfile": true } }));
    from("edge", "p-other", "Other's");
    from("chrome", "p-e", "Chrome's");
    assert_eq!(field("t-e", "title"), Some(json!("e.example")));
    from("edge", "p-e", "E's page");
    assert_eq!(field("t-e", "title"), Some(json!("E's page")));
}

/// A download link pressed in a hosted page is said to the window the page is in (the platform's downloads: it's from
/// Margin, and the first one offers to show them), history kept or not; never one of the person's own window.
#[test]
fn a_download_link_pressed_in_a_hosted_page_is_said() {
    let (s, world, lib) = session();
    let web = json!({ "kind": "web", "browser": "safari", "profile": "s-default" });
    lib.put("spaces", "sp", json!({ "name": "Home", "emoji": "", "color": "", "order": 0 }));
    item(&lib, "t-a", json!({ "url": "https://a.example/", "title": "A", "spaceId": "sp", "target": web }));
    set(
        &s,
        json!({ "open": { "put": [["t-a", "safari:s-default", "s-default"]] }, "hostingWindow": { "put": [[1]] },
                "safariWindows": { "put": [["s-default", "main", 90]] }, "safariTabs": { "put": [["t-a", 501]] } }),
    );
    *world.settings.borrow_mut() = json!({ "keepHistory": false });
    let press = |window: i64, kind: &str| {
        let m = json!({ "type": "visit", "itemId": "t-a", "tabId": 501, "url": "https://a.example/", "activity": kind, "load": false });
        message(&s, "s-default", Some(window), m);
        named(&acts(&world), "push")
    };
    assert_eq!(press(55, "download"), Vec::<Value>::new(), "the person's own window");
    assert_eq!(press(90, "audio"), Vec::<Value>::new());
    assert_eq!(press(90, "download"), [json!(["push", 1, r#"{"type":"downloadAsked"}"#])]);
}

/// Margin's history (library/history.rs, visits.rs): a copy's `visit` push recorded only for an item open in Margin
/// of that copy's profile (its tag, else its tab), in a window Margin hosts for it, a web item, at an address that's
/// recorded, with "Keep history" on; its title filled in; the page's search, ✕ and clear are the library object's,
/// and a page can't record a visit itself.
#[test]
fn a_page_loaded_in_a_hosted_tab_is_margins_history() {
    let (s, world, lib) = session();
    let web = json!({ "kind": "web", "browser": "safari", "profile": "s-default" });
    lib.put("spaces", "sp", json!({ "name": "Home", "emoji": "", "color": "", "order": 0 }));
    item(&lib, "t-a", json!({ "url": "https://a.example/", "title": "A", "spaceId": "sp", "target": web }));
    item(&lib, "t-b", json!({ "url": "https://b.example/", "title": "B", "spaceId": "sp", "target": web }));
    item(
        &lib,
        "n1",
        json!({ "url": "", "title": "Notes", "spaceId": "sp", "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "Notes" } }),
    );
    set(
        &s,
        json!({ "open": { "put": [["t-a", "safari:s-default", "s-default"], ["n1", "app:com.apple.Notes", null]] },
                "safariWindows": { "put": [["s-default", "main", 90]] }, "safariTabs": { "put": [["t-a", 501]] } }),
    );
    let counts = || lib.lib.history_counts();
    let visit = |profile: &str, window: Option<i64>, v: Value| {
        let mut m = json!({ "type": "visit", "tabId": 501, "url": "https://docs.example/guide", "title": "Guide", "load": true });
        for (k, x) in v.as_object().cloned().unwrap_or_default() {
            m[k] = x;
        }
        message(&s, profile, window, m);
    };
    // Not recorded: an item not open in Margin (t-b), nor of that profile; a window Margin doesn't host (the person's
    // own); an app's item; an address that isn't a web page; no item at all (the person's own tab).
    visit("s-default", Some(90), json!({ "itemId": "t-b", "tabId": 777 }));
    visit("s-work", Some(90), json!({ "itemId": "t-a" }));
    visit("s-default", Some(55), json!({ "itemId": "t-a" }));
    visit("s-default", Some(90), json!({ "itemId": "n1", "tabId": 9 }));
    visit("s-default", Some(90), json!({ "itemId": "t-a", "url": "about:blank" }));
    visit("s-default", Some(90), json!({ "itemId": "t-a", "url": "data:text/html,x" }));
    visit("s-default", Some(90), json!({ "tabId": 999 }));
    assert_eq!(counts(), (0, 0));
    // Recorded: its tag; its tab when the copy lost its tags (Safari starting again).
    visit("s-default", Some(90), json!({ "itemId": "t-a" }));
    assert_eq!(counts(), (1, 1));
    visit("s-default", Some(90), json!({ "url": "https://docs.example/api" }));
    assert_eq!(counts(), (2, 2));
    // A title for it; the search finds it by it.
    visit(
        "s-default",
        Some(90),
        json!({ "itemId": "t-a", "url": "https://docs.example/api", "title": "API reference", "load": false }),
    );
    // (Its item gone on to another page: the item follows its page, and the bar leaves out the pages it offers as
    // items, so the history's row is the only one of that page.)
    visit("s-default", Some(90), json!({ "itemId": "t-a", "url": "https://elsewhere.example/", "title": "Elsewhere" }));
    let found = ui(&s, "history.search", json!({ "query": "api ref", "windowId": 1 }));
    assert_eq!(found["route"], json!("perform"));
    let answer = lib.lib.perform("history.search", &json!({ "query": "api ref" }));
    let rows = answer.outcome.result["rows"].as_array().cloned().unwrap_or_default();
    assert_eq!(rows.len(), 1);
    assert_eq!(
        (rows[0]["url"].as_str(), rows[0]["title"].as_str()),
        (Some("https://docs.example/api"), Some("API reference"))
    );
    // An item's own page (t-a's, kept as the library has it) is its tab's row, never the history's.
    visit("s-default", Some(90), json!({ "itemId": "t-a", "url": "https://a.example" }));
    let a = lib.lib.perform("history.search", &json!({ "query": "a.example" }));
    assert_eq!(a.outcome.result["rows"], json!([]), "the bar's own row instead");
    // "Keep history" off: nothing more.
    *world.settings.borrow_mut() = json!({ "keepHistory": false });
    visit("s-default", Some(90), json!({ "itemId": "t-a", "url": "https://c.example/" }));
    assert_eq!(counts(), (4, 4));
    // …and no history rows: the search answers nothing while it's off (the store kept until cleared).
    assert_eq!(
        ui(&s, "history.search", json!({ "query": "api", "windowId": 1 })),
        json!({ "route": "answer", "value": { "ok": true, "result": { "query": "api", "rows": [], "off": true } } })
    );
    *world.settings.borrow_mut() = json!({});
    assert_eq!(
        ui(&s, "history.search", json!({ "query": "api", "windowId": 1 }))["route"],
        json!("perform"),
        "on again: searched"
    );
    *world.settings.borrow_mut() = json!({ "keepHistory": false });
    // A page can't say a visit; its ✕ and Settings' clear go to the library object.
    assert_eq!(
        ui(&s, "historyVisit", json!({ "url": "https://evil.example/", "load": true })),
        json!({ "route": "answer", "value": { "ok": false, "error": "not the page's" } })
    );
    assert_eq!(ui(&s, "historyDelete", json!({ "url": "https://docs.example/api" }))["action"], json!("historyDelete"));
    assert_eq!(ui(&s, "historyClear", json!({ "range": "all" }))["action"], json!("historyClear"));
    let gone = lib.lib.perform("historyDelete", &json!({ "url": "https://docs.example/api" }));
    assert_eq!(gone.outcome.result, json!({ "removed": 1 }));
    let bad = lib.lib.perform("historyClear", &json!({ "range": "today", "since": 1.0e15 }));
    assert_eq!(bad.outcome.error.as_deref(), Some("not today's start"));
    let all = lib.lib.perform("historyClear", &json!({ "range": "all" }));
    assert_eq!((all.outcome.ok, all.outcome.result.clone()), (true, json!({ "removed": 3 })));
    assert_eq!(counts(), (0, 0));
    // Never in the library's set (only the item's own page is: it follows its page), nor a window's state; the log
    // says counts only.
    assert!(lib.lib.values().keys().all(|c| !c.contains("history")));
    let state = s.state_text(&lib.lib, "", None);
    assert!(!state.contains("docs.example") && !state.contains("API reference"));
    let log: Vec<String> = lib.lib.take_log().into_iter().map(|n| n.text).collect();
    assert!(log.iter().all(|l| !l.contains("example") && !l.contains("Guide")), "{log:?}");
}
