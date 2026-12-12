//! Picture in picture (pip.rs) through the re-entrant test adapter: when it starts and ends, what the window's page is
//! told and given, what the copy is asked.

use super::requests_tests::{acts, kinds, named, pump};
use super::*;

/// Window 1 showing `v` (a video page) of `s-default` in its main window (the copy's 90), `w` another item there.
fn hosted() -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    for (id, url, title) in
        [("v", "https://www.video.example/watch?v=1", "A film"), ("w", "https://w.example/", "Other")]
    {
        lib.put(
            "tabs",
            id,
            json!({ "url": url, "title": title, "spaceId": "home", "target": { "kind": "web", "browser": "safari", "profile": null } }),
        );
    }
    lib.put("spaces", "home", json!({ "name": "Home", "profile": "" }));
    set(
        &s,
        json!({ "shown": { "put": [[1, "v"]] }, "open": { "put": [["v", "safari:s-default", "s-default"], ["w", "safari:s-default", "s-default"]] },
                "safariWindows": { "put": [["s-default", "main", 90]] }, "hostingWindow": { "put": [[1]] } }),
    );
    (s, world, lib)
}

fn message(s: &Session, msg: Value) -> Out {
    s.copy_message("safari", "s-default", Some(90), msg.to_string().as_bytes())
}

/// The copy's `media` push: `v` plays (a video, or sound only).
fn plays(s: &Session, video: bool) {
    message(
        s,
        json!({ "type": "media", "sources": [{ "tabId": 700, "itemId": "v", "playing": true, "video": video }] }),
    );
}

/// Window 1 shows `item` now (as a pick leaves it).
fn show(s: &Session, item: &str) -> Out {
    s.input(&json!({ "type": "state", "set": { "shown": { "put": [[1, item]] } } }))
}

fn pushes(acts: &[Value]) -> Vec<Value> {
    named(acts, "push").iter().filter_map(|a| serde_json::from_str(a[2].as_str()?).ok()).collect()
}

fn pips(acts: &[Value]) -> Vec<Value> {
    pushes(acts).into_iter().filter(|p| p["type"] == json!("pip")).collect()
}

fn asked(seen: &[Command]) -> Vec<Value> {
    seen.iter()
        .filter_map(|c| match c {
            Command::Ask { kind, payload, .. } if kind == "hostPip" => Some(Value::Object(payload.clone())),
            _ => None,
        })
        .collect()
}

/// Every request done; a start in the copy's tab 700 (its answer names the tab it ran it in).
fn ok(_: &Command) -> Value {
    json!({ "result": { "ok": true, "tabId": 700 } })
}

fn ui(s: &Session, kind: &str, payload: Value) -> Out {
    s.input(&json!({ "type": "ui", "kind": kind, "payload": payload }))
}

/// Started: `v` left window 1 while it played a video.
fn started(s: &Session, world: &World) -> Vec<Command> {
    plays(s, true);
    acts(world);
    let out = show(s, "w");
    pump(s, world, out, &mut ok)
}

#[test]
fn a_video_left_on_screen_starts_it_in_that_window_its_page_told_the_copy_asked() {
    let (s, world, _) = hosted();
    let seen = started(&s, &world);
    let a = acts(&world);
    let p = pips(&a);
    assert_eq!(p.len(), 1, "{a:?}");
    assert_eq!(named(&a, "push")[0][1], json!(1), "window 1's page");
    // (Its type first in the text: the Mac routes its pushes to its own panel by that, MarginWindowController.push.)
    assert!(named(&a, "push")[0][2].as_str().is_some_and(|t| t.starts_with(r#"{"type":"pip","#)));
    assert_eq!(
        p[0]["pip"],
        json!({ "id": s.number("v"), "title": "A film", "host": "video.example", "manual": false }),
        "the UI's number for its item, never its id or address"
    );
    assert_eq!(kinds(&seen), ["ask hostPip"]);
    assert_eq!(
        asked(&seen),
        [
            json!({ "itemId": "v", "command": "start", "fps": 30, "tabId": 700, "url": "https://www.video.example/watch?v=1" })
        ]
    );
    assert_eq!(s.core().pip_now().map(|p| (p.window, p.item)), Some((1, "v".to_string())));
}

#[test]
fn sound_alone_a_setting_off_or_an_item_closed_starts_none() {
    let (s, world, _) = hosted();
    plays(&s, false);
    let out = show(&s, "w");
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_none(), "sound only: no picture");

    let (s, world, _) = hosted();
    message(
        &s,
        json!({ "type": "media", "sources": [{ "tabId": 700, "itemId": "v", "playing": true, "video": true, "muted": true }] }),
    );
    let out = show(&s, "w");
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_none(), "muted: Safari pauses it as it's hidden");

    let (s, world, _) = hosted();
    *world.settings.borrow_mut() = json!({ "autoPip": false });
    plays(&s, true);
    let out = show(&s, "w");
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_none(), "the setting off");

    let (s, world, _) = hosted();
    plays(&s, true);
    let out = s.input(&json!({ "type": "state", "set": { "shown": { "put": [[1, "w"]] }, "open": { "del": ["v"] } } }));
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_none(), "closed, not left");
}

#[test]
fn its_item_back_on_screen_ends_it_the_page_told_the_copy_stopped() {
    let (s, world, _) = hosted();
    started(&s, &world);
    acts(&world);
    let out = show(&s, "v");
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(pips(&acts(&world)), [json!({ "type": "pip", "pip": null })]);
    assert_eq!(
        asked(&seen),
        [json!({ "itemId": "v", "command": "stop", "tabId": 700, "url": "https://www.video.example/watch?v=1" })],
        "stopped, its video left playing"
    );
    assert!(s.core().pip_now().is_none());
}

#[test]
fn its_item_in_a_splits_pane_is_on_screen_too() {
    let (s, world, _) = hosted();
    started(&s, &world);
    acts(&world);
    let out = s.input(&json!({ "type": "state", "set": { "layouts": { "put": [[1, "w", null, [["v", "pane", [0, 0, 10, 10]]], "w", null]] } } }));
    pump(&s, &world, out, &mut ok);
    assert!(s.core().pip_now().is_none(), "a pane is on screen");
}

#[test]
fn its_frames_go_to_its_windows_page_checked_only_its_own() {
    let (s, world, _) = hosted();
    started(&s, &world);
    acts(&world);
    let frame = json!({ "type": "pipFrame", "itemId": "v", "tabId": 700, "seq": 3, "key": true, "ts": 1200.4, "data": "AAAB+/9=",
                        "width": 960, "height": 540, "codec": "avc1.42e028", "extra": "<b>" });
    message(&s, frame.clone());
    let raw = acts(&world);
    assert!(
        named(&raw, "push")[0][2].as_str().is_some_and(|t| t.starts_with(r#"{"type":"pipFrame","#)),
        "its type first"
    );
    let p = pushes(&raw);
    assert_eq!(
        p,
        [
            json!({ "type": "pipFrame", "key": true, "ts": 1200.0, "seq": 3, "width": 960, "height": 540, "codec": "avc1.42e028", "data": "AAAB+/9=" })
        ]
    );
    // Another item's, another tab's, another profile's, not base64, another codec, too big a side: dropped.
    let mut bad = Vec::new();
    for (k, v) in [
        ("itemId", json!("w")),
        ("tabId", json!(701)),
        ("data", json!("<script>")),
        ("codec", json!("vp8")),
        ("width", json!(9000)),
    ] {
        let mut f = frame.clone();
        f[k] = v;
        bad.push(f);
    }
    for f in bad {
        message(&s, f);
    }
    s.copy_message("safari", "s-work", Some(90), frame.to_string().as_bytes());
    assert!(pushes(&acts(&world)).is_empty());
}

#[test]
fn its_pages_word_on_its_video_told_to_its_window_and_no_video_ends_it() {
    let (s, world, _) = hosted();
    started(&s, &world);
    acts(&world);
    let state = json!({ "type": "pipState", "itemId": "v", "tabId": 700, "playing": true, "ended": false, "muted": false,
                        "time": 12.5, "duration": 300, "aspect": 1.7777, "unavailable": null, "title": "Its page" });
    message(&s, state.clone());
    let p = pips(&acts(&world));
    assert_eq!(p.len(), 1);
    assert_eq!(
        (
            p[0]["pip"]["playing"].clone(),
            p[0]["pip"]["time"].clone(),
            p[0]["pip"]["duration"].clone(),
            p[0]["pip"]["title"].clone()
        ),
        (json!(true), json!(12.5), json!(300.0), json!("A film"))
    );
    message(&s, state.clone());
    assert!(pips(&acts(&world)).is_empty(), "the same said again: nothing");
    let mut gone = state;
    gone["unavailable"] = json!("gone");
    let out = message(&s, gone);
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(pips(&acts(&world)), [json!({ "type": "pip", "pip": null })]);
    assert_eq!(asked(&seen)[0]["command"], json!("stop"));
}

#[test]
fn its_buttons_its_close_pauses_and_back_to_tab_shows_its_item() {
    let (s, world, _) = hosted();
    started(&s, &world);
    acts(&world);
    let out = ui(&s, "pip.skip", json!({ "windowId": 1, "arg": -10 }));
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(
        asked(&seen),
        [
            json!({ "itemId": "v", "command": "skip", "tabId": 700, "arg": -10.0, "url": "https://www.video.example/watch?v=1" })
        ]
    );
    let out = ui(&s, "pip.size", json!({ "windowId": 1, "width": 880.4, "height": 495 }));
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(asked(&seen)[0]["arg"], json!({ "width": 880.0, "height": 495.0 }));
    let out = ui(&s, "pip.rate", json!({ "windowId": 1, "arg": 1.5 }));
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(asked(&seen)[0]["arg"], json!(1.5));
    let out = ui(&s, "pip.rate", json!({ "windowId": 1, "arg": 40 }));
    assert_eq!(out.reply.unwrap_or_default()["value"]["ok"], false);
    let out = ui(&s, "pip.seek", json!({ "windowId": 1 }));
    assert_eq!(out.reply.unwrap_or_default()["value"]["ok"], json!(false), "a seek with no time");
    let out = ui(&s, "pip.toggle", json!({ "windowId": 2 }));
    assert_eq!(out.reply.unwrap_or_default()["value"]["ok"], json!(false), "not its window");

    let out = ui(&s, "pip.back", json!({ "windowId": 1 }));
    pump(&s, &world, out, &mut |c| super::requests_tests::usual(c));
    assert!(
        acts(&world)
            .iter()
            .any(|a| a[0] == json!("perform") && a[1] == json!("activateTab") && a[2]["tabId"] == json!("v")),
        "its item shown in its window"
    );

    let (s, world, _) = hosted();
    started(&s, &world);
    acts(&world);
    let out = ui(&s, "pip.close", json!({ "windowId": 1 }));
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(asked(&seen).iter().map(|a| a["command"].clone()).collect::<Vec<_>>(), [json!("pause"), json!("stop")]);
    assert_eq!(pips(&acts(&world)), [json!({ "type": "pip", "pip": null })]);
}

#[test]
fn a_second_video_left_replaces_it_and_its_window_closed_ends_it() {
    let (s, world, lib) = hosted();
    lib.put(
        "tabs",
        "x",
        json!({ "url": "https://x.example/", "title": "Second", "spaceId": "home", "target": { "kind": "web", "browser": "safari", "profile": null } }),
    );
    set(&s, json!({ "open": { "put": [["x", "safari:s-default", "s-default"]] } }));
    started(&s, &world);
    message(
        &s,
        json!({ "type": "media", "sources": [{ "tabId": 700, "itemId": "v", "playing": true, "video": true },
                                             { "tabId": 701, "itemId": "x", "playing": true, "video": true }] }),
    );
    let out = show(&s, "x");
    pump(&s, &world, out, &mut ok);
    acts(&world);
    let out = show(&s, "w");
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(
        asked(&seen).iter().map(|a| (a["itemId"].clone(), a["command"].clone())).collect::<Vec<_>>(),
        [(json!("v"), json!("stop")), (json!("x"), json!("start"))]
    );
    assert_eq!(s.core().pip_now().map(|p| p.item), Some("x".to_string()));
    let out = s.input(&json!({ "type": "windowClosed", "window": 1 }));
    pump(&s, &world, out, &mut ok);
    assert!(s.core().pip_now().is_none());
}

#[test]
fn the_persons_word_opens_it_for_the_item_shown_and_again_ends_it() {
    let (s, world, _) = hosted();
    let out = ui(&s, "pip.open", json!({ "windowId": 1 }));
    assert_eq!(out.reply.unwrap_or_default()["value"]["ok"], json!(false), "nothing plays");
    assert_eq!(pushes(&acts(&world)).last().map(|p| p["type"].clone()), Some(json!("toast")));
    plays(&s, true);
    let out = ui(&s, "pip.open", json!({ "windowId": 1 }));
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(asked(&seen)[0]["command"], json!("start"));
    assert_eq!(s.core().pip_now().map(|p| p.manual), Some(true));
    // (Shown all along: it isn't "back on screen".)
    let out = ui(&s, "pip.open", json!({ "windowId": 1 }));
    pump(&s, &world, out, &mut ok);
    assert!(s.core().pip_now().is_none());
}

#[test]
fn its_page_not_starting_it_ends_it() {
    let (s, world, _) = hosted();
    plays(&s, true);
    let out = show(&s, "w");
    pump(&s, &world, out, &mut |_| json!({ "result": { "ok": false, "why": "no video" } }));
    assert!(s.core().pip_now().is_none());
    assert!(s.done().iter().any(|l| l.contains("didn't start it (no video)")), "{:?}", s.done());
}

/// The platform's facts: the app in front (`margin`, `hosted`, `app`, `panel`) and the Margin windows on a Space shown.
fn presence(s: &Session, front: &str, shown: &[i64]) -> Out {
    s.input(&json!({ "type": "presence", "front": front, "shown": shown }))
}

#[test]
fn leaving_margin_with_the_video_shown_starts_it_once_and_coming_back_ends_it() {
    let (s, world, _) = hosted();
    plays(&s, true);
    let out = presence(&s, "hosted", &[1]);
    let seen = pump(&s, &world, out, &mut ok);
    assert!(
        asked(&seen).is_empty() && s.core().pip_now().is_none(),
        "Safari, hosted, in front in Margin: still in Margin"
    );
    acts(&world);

    // Another app brought in front (⌘-Tab, a click on its window): started, in that window, once.
    let out = presence(&s, "app", &[1]);
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(
        asked(&seen),
        [
            json!({ "itemId": "v", "command": "start", "fps": 30, "tabId": 700, "url": "https://www.video.example/watch?v=1" })
        ]
    );
    assert_eq!(s.core().pip_now().map(|p| (p.window, p.item, p.manual)), Some((1, "v".to_string(), false)));
    assert_eq!(pips(&acts(&world)).len(), 1);
    assert!(s.done().iter().any(|l| l.contains("no longer seen")), "{:?}", s.done());
    // Its Space left too (the swipe after it), then the other app's own Space: nothing more.
    for (front, shown) in [("app", &[][..]), ("panel", &[][..]), ("hosted", &[][..])] {
        let out = presence(&s, front, shown);
        let seen = pump(&s, &world, out, &mut ok);
        assert!(asked(&seen).is_empty(), "{front} {shown:?}: no second start");
    }
    assert!(pips(&acts(&world)).is_empty());

    // Back: its Space shown again (the app in front still the other one until macOS activates Margin's): still away;
    // then Margin's hosted app in front: ended, its page told once.
    let out = presence(&s, "app", &[1]);
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_some(), "not seen until Margin's in front");
    let out = presence(&s, "hosted", &[1]);
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(
        asked(&seen),
        [json!({ "itemId": "v", "command": "stop", "tabId": 700, "url": "https://www.video.example/watch?v=1" })]
    );
    assert_eq!(pips(&acts(&world)), [json!({ "type": "pip", "pip": null })]);
    assert!(s.core().pip_now().is_none());
    assert!(s.done().iter().any(|l| l.contains("seen again (back in Margin)")), "{:?}", s.done());
}

#[test]
fn margins_space_left_or_margin_hidden_starts_it_a_panel_or_a_hosted_app_in_front_doesnt() {
    // A three-finger swipe to another desktop: its Space no longer shown, Margin's hosted app still the front one.
    let (s, world, _) = hosted();
    plays(&s, true);
    presence(&s, "hosted", &[1]);
    let out = presence(&s, "hosted", &[]);
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(asked(&seen)[0]["command"], json!("start"));

    // Margin itself in front, a launcher's panel over it (no Dock icon): still seen.
    let (s, world, _) = hosted();
    plays(&s, true);
    for front in ["margin", "panel", "hosted"] {
        let out = presence(&s, front, &[1]);
        let seen = pump(&s, &world, out, &mut ok);
        assert!(asked(&seen).is_empty() && s.core().pip_now().is_none(), "{front} in front: still seen");
    }

    // The setting off: never by leaving Margin either.
    let (s, world, _) = hosted();
    *world.settings.borrow_mut() = json!({ "autoPip": false });
    plays(&s, true);
    presence(&s, "hosted", &[1]);
    let out = presence(&s, "app", &[1]);
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_none());

    // Nothing playing: nothing.
    let (s, world, _) = hosted();
    let out = presence(&s, "app", &[]);
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty());

    // Facts it can't read: refused, nothing changed.
    let (s, _, _) = hosted();
    s.input(&json!({ "type": "presence", "front": "someone", "shown": [1] }));
    assert!(s.core().pip.borrow().presence.is_none());
}

#[test]
fn a_video_in_a_splits_pane_starts_it_as_margin_is_left_not_while_its_pane_shows() {
    let (s, world, _) = hosted();
    plays(&s, true);
    presence(&s, "hosted", &[1]);
    // The split: `w` focused, `v` in a pane beside it.
    let out = s.input(&json!({ "type": "state", "set": { "shown": { "put": [[1, "w"]] }, "layouts": { "put": [[1, "w", null, [["v", "pane", [0, 0, 10, 10]]], "w", null]] } } }));
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_none(), "its pane still shows it");
    let out = presence(&s, "app", &[1]);
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(asked(&seen)[0]["command"], json!("start"));
    assert_eq!(s.core().pip_now().map(|p| p.item), Some("v".to_string()));
    let out = presence(&s, "hosted", &[1]);
    pump(&s, &world, out, &mut ok);
    assert!(s.core().pip_now().is_none(), "its pane seen again");
}

#[test]
fn one_the_person_asked_for_stays_as_they_come_back_and_back_to_tab_brings_margin_in_front() {
    let (s, world, _) = hosted();
    plays(&s, true);
    presence(&s, "hosted", &[1]);
    let out = ui(&s, "pip.open", json!({ "windowId": 1 }));
    pump(&s, &world, out, &mut ok);
    assert_eq!(s.core().pip_now().map(|p| p.manual), Some(true));
    let out = presence(&s, "app", &[]);
    pump(&s, &world, out, &mut ok);
    let out = presence(&s, "hosted", &[1]);
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_some_and(|p| p.manual), "asked for there: it stays");

    // Started by leaving Margin: Back to Tab while away shows its item and brings Margin in front; seen: ended.
    let (s, world, _) = hosted();
    plays(&s, true);
    presence(&s, "hosted", &[1]);
    let out = presence(&s, "app", &[1]);
    pump(&s, &world, out, &mut ok);
    acts(&world);
    let out = ui(&s, "pip.back", json!({ "windowId": 1 }));
    pump(&s, &world, out, &mut |c| super::requests_tests::usual(c));
    let a = acts(&world);
    assert!(a.iter().any(|a| a[0] == json!("activateMargin")), "{a:?}");
    assert!(a.iter().any(|a| a[0] == json!("perform") && a[1] == json!("activateTab") && a[2]["tabId"] == json!("v")));
    let out = presence(&s, "margin", &[1]);
    pump(&s, &world, out, &mut ok);
    assert!(s.core().pip_now().is_none());

    // In Margin: Back to Tab doesn't activate it again.
    let (s, world, _) = hosted();
    presence(&s, "hosted", &[1]);
    started(&s, &world);
    acts(&world);
    let out = ui(&s, "pip.back", json!({ "windowId": 1 }));
    pump(&s, &world, out, &mut |c| super::requests_tests::usual(c));
    assert!(!acts(&world).iter().any(|a| a[0] == json!("activateMargin")));
}

/// Its frame from the copy's tab `tab`.
fn frame(tab: i64) -> Value {
    json!({ "type": "pipFrame", "itemId": "v", "tabId": tab, "seq": 1, "key": true, "ts": 0, "data": "AAAB",
            "width": 960, "height": 540, "codec": "avc1.42e028" })
}

fn frames_passed(acts: &[Value]) -> usize {
    pushes(acts).iter().filter(|p| p["type"] == json!("pipFrame")).count()
}

#[test]
fn the_start_asks_with_the_items_address_and_learns_the_tab_its_copy_answers() {
    // (The copy's tags gone since its `media` push named 700: it found the item's tab by its address, 812.)
    let (s, world, _) = hosted();
    plays(&s, true);
    let out = show(&s, "w");
    let seen = pump(&s, &world, out, &mut |_| json!({ "result": { "ok": true, "tabId": 812 } }));
    assert_eq!(asked(&seen)[0]["url"], json!("https://www.video.example/watch?v=1"), "its address, to find it by");
    acts(&world);
    message(&s, frame(812));
    assert_eq!(frames_passed(&acts(&world)), 1, "its frames from the tab its copy answered");
    message(&s, frame(700));
    assert_eq!(frames_passed(&acts(&world)), 0, "the hint's tab, not the one it runs in: dropped");
    let out = ui(&s, "pip.toggle", json!({ "windowId": 1 }));
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(asked(&seen)[0]["tabId"], json!(812));
}

#[test]
fn a_copy_started_again_its_pages_frames_from_a_new_tab_taken_and_its_buttons_go_there() {
    let (s, world, _) = hosted();
    started(&s, &world);
    acts(&world);
    message(&s, frame(700));
    assert_eq!(frames_passed(&acts(&world)), 1);
    // The same link: another tab's frames are another page's.
    message(&s, frame(9001));
    assert_eq!(frames_passed(&acts(&world)), 0);
    // Its copy's background started again (a new epoch): every tab has a new id; its page goes on sending.
    world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
    message(&s, frame(9001));
    assert_eq!(frames_passed(&acts(&world)), 1, "its page's frames, from its tab's new id");
    assert!(s.done().iter().any(|l| l.contains("its page's tab now 9001")), "{:?}", s.done());
    message(&s, frame(700));
    assert_eq!(frames_passed(&acts(&world)), 0, "the old id: another tab now");
    let out = ui(&s, "pip.pause", json!({ "windowId": 1 }));
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(asked(&seen)[0]["tabId"], json!(9001));
    let out = show(&s, "v");
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(
        asked(&seen),
        [json!({ "itemId": "v", "command": "stop", "tabId": 9001, "url": "https://www.video.example/watch?v=1" })]
    );
}

#[test]
fn frames_for_none_running_tell_that_page_to_stop_once() {
    let (s, world, _) = hosted();
    let out = message(&s, frame(700));
    let seen = pump(&s, &world, out, &mut ok);
    assert_eq!(
        asked(&seen),
        [json!({ "itemId": "v", "command": "stop", "tabId": 700, "url": "https://www.video.example/watch?v=1" })]
    );
    assert_eq!(frames_passed(&acts(&world)), 0);
    let out = message(&s, frame(700));
    assert!(asked(&pump(&s, &world, out, &mut ok)).is_empty(), "once");
    // Ended: its page told to stop with it; its frames still on their way aren't a stray's.
    let (s, world, _) = hosted();
    started(&s, &world);
    let out = show(&s, "v");
    assert_eq!(asked(&pump(&s, &world, out, &mut ok)).len(), 1);
    let out = message(&s, frame(700));
    assert!(asked(&pump(&s, &world, out, &mut ok)).is_empty());
}

#[test]
fn margin_placing_a_hosted_window_its_space_leaving_for_a_moment_starts_none() {
    let placing = |s: &Session, front: &str, shown: &[i64], preparing: bool| {
        s.input(&json!({ "type": "presence", "front": front, "shown": shown, "preparing": preparing }))
    };
    let (s, world, _) = hosted();
    plays(&s, true);
    placing(&s, "hosted", &[1], false);
    // (2026-12-05, a launch: a Safari profile woken, its new window put in full screen: Margin's Space off screen
    // 53 ms, Safari in front.)
    for (front, shown, preparing) in [("hosted", &[][..], true), ("margin", &[][..], true), ("hosted", &[1][..], false)]
    {
        let out = placing(&s, front, shown, preparing);
        let seen = pump(&s, &world, out, &mut ok);
        assert!(asked(&seen).is_empty() && s.core().pip_now().is_none(), "{front} {shown:?} {preparing}: Margin's own");
    }
    // The person leaving while Margin places one: another app in front is theirs at once; a Space left, as it ends.
    let out = placing(&s, "app", &[], true);
    assert_eq!(asked(&pump(&s, &world, out, &mut ok))[0]["command"], json!("start"));
    let (s, world, _) = hosted();
    plays(&s, true);
    placing(&s, "hosted", &[1], false);
    let out = placing(&s, "hosted", &[], true);
    assert!(asked(&pump(&s, &world, out, &mut ok)).is_empty());
    let out = placing(&s, "hosted", &[], false);
    assert_eq!(asked(&pump(&s, &world, out, &mut ok))[0]["command"], json!("start"), "still away once it's placed");
}

#[test]
fn a_copy_window_found_again_its_word_from_before_replaced() {
    // Its copy started again: its window 90 found again as 95 (relearn.rs); the word on 90's videos from before is
    // replaced by 95's (here: nothing plays now), never kept beside it.
    let (s, world, _) = hosted();
    plays(&s, true);
    set(&s, json!({ "safariWindows": { "put": [["s-default", "main", 95]] } }));
    s.core().window_renames.borrow_mut().insert(("s-default".into(), 90), 95);
    s.copy_message("safari", "s-default", Some(95), json!({ "type": "media", "sources": [] }).to_string().as_bytes());
    acts(&world);
    let out = show(&s, "w");
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).is_empty() && s.core().pip_now().is_none(), "no video plays: none started");
}

#[test]
fn a_start_while_its_copy_isnt_linked_is_asked_again_once_it_links_again() {
    // (Its background starting again, slow under load: "its page didn't start it (not linked)", 2026-12-05.)
    let (s, world, _) = hosted();
    plays(&s, true);
    let out = show(&s, "w");
    let seen = pump(&s, &world, out, &mut |_| json!({ "result": null, "error": "not linked" }));
    assert_eq!(asked(&seen).len(), 1);
    assert_eq!(s.core().pip_now().map(|p| p.item), Some("v".to_string()), "kept: its title shown meanwhile");
    assert!(s.done().iter().any(|l| l.contains("asked again once it is")), "{:?}", s.done());
    world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
    let out = s.input(&json!({ "type": "linked", "profile": "s-default", "browser": "safari" }));
    let seen = pump(&s, &world, out, &mut ok);
    let again: Vec<Value> = asked(&seen).into_iter().filter(|a| a["command"] == json!("start")).collect();
    assert_eq!(again.len(), 1, "{seen:?}");
    assert_eq!(again[0]["url"], json!("https://www.video.example/watch?v=1"));
    assert!(s.core().pip_now().is_some());

    // Back on screen before it links: not asked again.
    let (s, world, _) = hosted();
    plays(&s, true);
    let out = show(&s, "w");
    pump(&s, &world, out, &mut |_| json!({ "result": null, "error": "not linked" }));
    let out = show(&s, "v");
    pump(&s, &world, out, &mut ok);
    world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
    let out = s.input(&json!({ "type": "linked", "profile": "s-default", "browser": "safari" }));
    let seen = pump(&s, &world, out, &mut ok);
    assert!(asked(&seen).iter().all(|a| a["command"] != json!("start")), "{seen:?}");
}
