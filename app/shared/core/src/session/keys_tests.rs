//! Margin's keys while it hosts and a hosted app's own window keys (app_keys.rs) through the session (moved from the
//! Mac's ShellHostedGlue.swift, 2026-11-30).

use super::app_keys::{KeyWindow, page_command};
use super::requests_tests::space;
use super::*;
use crate::shortcuts::{AppCommand, AppKey};

fn run(s: &Session, name: &str, repeat: bool) -> Value {
    s.input(&json!({ "type": "runKey", "name": name, "repeat": repeat })).reply.unwrap_or(Value::Null)
}

fn app(s: &Session, key: AppKey, at: Value) -> Value {
    let i = AppKey::ALL.iter().position(|k| *k == key).unwrap_or(99);
    s.input(&json!({ "type": "appKey", "key": i, "at": at })).reply.unwrap_or(Value::Null)
}

#[test]
fn each_key_of_margins_is_its_pages_command() {
    let cmd = |c, r| page_command(c, r).map(|t| serde_json::from_str::<Value>(&t).unwrap_or_default());
    assert_eq!(cmd(AppCommand::NewWindow, false), None, "a new window: no page's");
    assert_eq!(cmd(AppCommand::NextTab, true), Some(json!({ "type": "command", "name": "next-tab", "repeat": true })));
    assert_eq!(
        cmd(AppCommand::PrevSpace, false),
        Some(json!({ "type": "command", "name": "prev-space", "repeat": false }))
    );
    assert_eq!(cmd(AppCommand::Palette, false), Some(json!({ "type": "command", "name": "palette" })));
    assert_eq!(cmd(AppCommand::ToggleSidebar, false), Some(json!({ "type": "command", "name": "toggle-sidebar" })));
    let space3 = AppCommand::parse("space-3").expect("space-3");
    assert_eq!(cmd(space3, false), Some(json!({ "type": "command", "name": "space-index", "index": 3 })));
    // (The bytes the Mac wrote: the page and the tests read them as they are.)
    assert_eq!(page_command(AppCommand::Palette, false).as_deref(), Some(r#"{"type":"command","name":"palette"}"#));
    assert_eq!(
        page_command(AppCommand::NextTab, true).as_deref(),
        Some(r#"{"type":"command","name":"next-tab","repeat":true}"#)
    );
    assert_eq!(page_command(space3, false).as_deref(), Some(r#"{"type":"command","name":"space-index","index":3}"#));
    let item9 = AppCommand::parse("item-9").expect("item-9");
    assert_eq!(cmd(item9, false), Some(json!({ "type": "command", "name": "item-index", "index": 9 })));
    let pane = AppCommand::parse("focus-pane-left").expect("focus-pane-left");
    assert_eq!(cmd(pane, false), Some(json!({ "type": "command", "name": "focus-pane-left" })));
}

#[test]
fn margins_keys_go_to_the_window_hosting_else_in_front_never_while_starting() {
    let (s, world, lib) = session();
    world.windows.borrow_mut().push(2);
    space(&lib, "home", 1);
    assert_eq!(run(&s, "palette", false)["window"], json!(1), "nothing hosting: the one in front");
    set(&s, json!({ "hostingWindow": { "put": [[2]] } }));
    let r = run(&s, "next-tab", false);
    assert_eq!(r["window"], json!(2));
    assert!(s.core().read(|x| x.cycled_at.contains_key(&2)), "the tab keys' picks a cycle's");
    assert_eq!(run(&s, "new-window", false), json!({ "newWindow": true, "window": 2 }), "from the window hosting");
    // (Another Margin window on the Space shown, the one hosting not: that one's, the person looking at it.)
    s.input(&json!({ "type": "presence", "front": "margin", "shown": [1] }));
    assert_eq!(run(&s, "palette", false)["window"], json!(1), "the window on the Space shown");
    assert_eq!(run(&s, "new-window", false), json!({ "newWindow": true, "window": 1 }));
    s.input(&json!({ "type": "presence", "front": "margin", "shown": [2] }));
    assert_eq!(run(&s, "palette", false)["window"], json!(2), "the one hosting, shown");
    assert_eq!(run(&s, "nonsense", false)["refused"], json!("no such key"));
    s.core().edit(Field::Start, |x| x.start.shown = true);
    assert_eq!(run(&s, "palette", false)["refused"], json!("the start screen is up"));
    assert_eq!(s.done().last().map(String::as_str), Some("palette: not now, the start screen is up"));
}

/// macOS's ⌘N: a small window over the one that hosts, that one's app live behind it.
#[test]
fn a_new_window_over_the_one_hosting_has_the_keys_and_leaves_that_one_as_it_is() {
    let (s, world, _lib) = session();
    *world.windows.borrow_mut() = vec![2, 1];
    world.new_windows.borrow_mut().push(2);
    s.input(&json!({ "type": "options", "options": { "readyAhead": true } }));
    set(&s, json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "a"]] } }));
    s.input(&json!({ "type": "presence", "front": "margin", "shown": [1, 2] }));
    let to = |s: &Session, k: &str| run(s, k, false)["window"].clone();
    assert_eq!((to(&s, "palette"), to(&s, "new-window")), (json!(2), json!(2)), "the new one's");
    let close = |s: &Session| app(s, AppKey::CloseTab, json!({ "kind": "hosted", "host": "app:com.a" }));
    assert_eq!(close(&s), json!({ "do": "closeTab", "window": 2 }), "⌘W too, the app behind it still the front one");
    // (Whatever window of that app has the keys: a second one, a card's, a private one. Those are behind.)
    for at in [
        json!({ "kind": "other", "number": 77 }),
        json!({ "kind": "hosted", "host": "app:com.a#card" }),
        json!({ "kind": "hosted", "host": "private:safari:1" }),
        json!({ "kind": "unread" }),
    ] {
        let does = |k: AppKey| app(&s, k, at.clone());
        assert_eq!(does(AppKey::CloseTab), json!({ "do": "closeTab", "window": 2 }), "{at}");
        assert_eq!(does(AppKey::CloseWindow), json!({ "do": "closeWindow", "window": 2 }), "{at}");
        assert_eq!(does(AppKey::Minimize), json!({ "do": "minimize", "window": 2 }), "{at}");
        assert_eq!(does(AppKey::FullScreen), json!({ "do": "fullPage", "window": 2 }), "{at}");
        assert_eq!(does(AppKey::CloseOthers), json!({ "done": "in a new window: nothing" }), "{at}");
    }
    // (In front with nothing to show: nothing is left for it.)
    let out = s.input(&json!({ "type": "windowFocused", "window": 2 }));
    assert!(!out.ready);
    assert_eq!((s.core().hosting(), s.core().shown_in(1).as_deref()), (Some(1), Some("a")));
    // (The other one picked again: its keys.)
    *world.windows.borrow_mut() = vec![1, 2];
    assert_eq!((to(&s, "palette"), close(&s)), (json!(1), json!({ "do": "closeTab", "window": 1 })));
    // (Grown, it's as any window: the one hosting is left for it.)
    *world.windows.borrow_mut() = vec![2, 1];
    world.new_windows.borrow_mut().clear();
    assert!(s.input(&json!({ "type": "windowFocused", "window": 2 })).ready);
}

#[test]
fn a_hosted_apps_window_keys_by_which_of_its_windows_has_them() {
    let (s, world, _lib) = session();
    set(&s, json!({ "hostingWindow": { "put": [[1]] } }));
    let hosted = |h: &str| json!({ "kind": "hosted", "host": h });
    assert_eq!(app(&s, AppKey::CloseTab, hosted("app:com.x")), json!({ "do": "closeTab", "window": 1 }));
    assert_eq!(
        app(&s, AppKey::CloseTab, json!({ "kind": "other", "number": 77 })),
        json!({ "do": "closeOther", "number": 77 })
    );
    assert_eq!(
        app(&s, AppKey::Minimize, json!({ "kind": "other", "number": 77 })),
        json!({ "do": "minimizeOther", "number": 77 })
    );
    // ⌘M over the page: Margin put away with it, never the page's window alone out of Margin.
    assert_eq!(app(&s, AppKey::Minimize, hosted("app:com.x")), json!({ "do": "minimize", "window": 1 }));
    // ⌃⌘F over the page: Margin's own full page and back, never the page's window full screen by itself; nothing over the
    // preview card or in a window of the app's outside.
    assert_eq!(app(&s, AppKey::FullScreen, hosted("app:com.x")), json!({ "do": "fullPage", "window": 1 }));
    for at in [hosted("safari:p#card"), json!({ "kind": "other", "number": 5 })] {
        assert!(app(&s, AppKey::FullScreen, at)["done"].is_string());
    }
    assert_eq!(
        app(&s, AppKey::Hide, hosted("app:com.x"))["done"],
        json!("in the window Margin hosts: nothing (it would take it out of Margin)")
    );
    assert_eq!(
        app(&s, AppKey::Hide, json!({ "kind": "other", "number": 5 }))["done"],
        json!("in its window 5: nothing (it would take it out of Margin)")
    );
    // ⇧⌘W: that Margin window closed, the only one too; nothing in a window of the app's outside.
    assert_eq!(app(&s, AppKey::CloseWindow, hosted("app:com.x")), json!({ "do": "closeWindow", "window": 1 }));
    let was = world.windows.borrow().clone();
    world.windows.borrow_mut().push(9);
    assert_eq!(app(&s, AppKey::CloseWindow, hosted("app:com.x")), json!({ "do": "closeWindow", "window": 1 }));
    assert!(app(&s, AppKey::CloseWindow, json!({ "kind": "other", "number": 5 }))["done"].is_string());
    *world.windows.borrow_mut() = was;
    assert_eq!(app(&s, AppKey::CloseTab, json!(null))["done"], json!("the window with its keys unread: nothing"));
    // The preview card's window has the keys: the card, never the item under it (no card open here: nothing).
    assert_eq!(
        app(&s, AppKey::CloseTab, hosted("safari:p#card"))["done"],
        json!("the card's window, no card open: nothing")
    );
    // No Margin window at all.
    world.windows.borrow_mut().clear();
    set(&s, json!({ "hostingWindow": { "del": [null] } }));
    assert_eq!(app(&s, AppKey::CloseTab, hosted("app:com.x"))["done"], json!("no Margin window: nothing"));
    assert!(app(&s, AppKey::Minimize, hosted("app:com.x"))["done"].is_string());
    assert!(app(&s, AppKey::FullScreen, hosted("app:com.x"))["done"].is_string());
    assert_eq!(
        KeyWindow::read(Some(&json!({ "kind": "hosted" }))),
        KeyWindow::Unread,
        "a hosted one with no id: unread"
    );
}

fn input(s: &Session, world: &World, v: Value, focused: bool) -> Vec<Command> {
    let out = s.input(&v);
    super::requests_tests::pump(s, world, out, &mut |c: &Command| match c {
        Command::Engine { op, .. } if op == "focus" => json!({ "focused": focused }),
        c => super::requests_tests::usual(c),
    })
}

fn engine_ops(seen: &[Command]) -> Vec<String> {
    seen.iter()
        .filter_map(|c| if let Command::Engine { op, .. } = c { Some(op.name().to_string()) } else { None })
        .collect()
}

#[test]
fn a_press_around_the_shown_app_gives_it_the_keys_and_one_in_another_pane_focuses_that_one() {
    let (s, world, _lib) = session();
    // Not hosting in that window, or nothing shown: nothing.
    assert!(
        engine_ops(&input(&s, &world, json!({ "type": "pagePressed", "window": 1, "at": [500, 300] }), true))
            .is_empty()
    );
    set(&s, json!({ "hostingWindow": { "put": [[1]] } }));
    *world.shown.borrow_mut() = Some("app:com.a".into());
    assert_eq!(
        engine_ops(&input(&s, &world, json!({ "type": "pagePressed", "window": 1, "at": [500, 300] }), true)),
        ["activateShown"]
    );
    assert_eq!(engine_ops(&input(&s, &world, json!({ "type": "fieldClosed", "window": 1 }), true)), ["activateShown"]);
    assert!(
        engine_ops(&input(&s, &world, json!({ "type": "fieldClosed", "window": 2 }), true)).is_empty(),
        "another window"
    );
    // A split: a press over the other pane's host focuses it, its item the window's shown.
    set(
        &s,
        json!({ "open": { "put": [["a", "app:com.a", null], ["b", "app:com.b", null]] }, "shown": { "put": [[1, "a"]] },
                "layouts": { "put": [[1, "a", null, [["b", "pane", [0, 0, 10, 10]]], "a", null]] } }),
    );
    let pressed = json!({ "type": "pagePressed", "window": 1, "at": [900, 300], "under": "app:com.b" });
    assert_eq!(engine_ops(&input(&s, &world, pressed.clone(), false)), ["focus"]);
    assert_eq!(
        s.core().read(|x| x.shown.get(&1).cloned()).as_deref(),
        Some("a"),
        "not focused by the engine: nothing changed"
    );
    assert_eq!(engine_ops(&input(&s, &world, pressed, true)), ["focus"]);
    assert_eq!(s.core().read(|x| x.shown.get(&1).cloned()).as_deref(), Some("b"));
    assert_eq!(s.core().layout_of(1).map(|l| l.focused).as_deref(), Some("b"));
    // Over the shown one's own: its keys, not a focus.
    let own = json!({ "type": "pagePressed", "window": 1, "at": [500, 300], "under": "app:com.a" });
    assert_eq!(engine_ops(&input(&s, &world, own, true)), ["activateShown"]);
}

#[test]
fn a_press_around_the_card_closes_it_and_nothing_without_one() {
    let (s, world, _lib) = session();
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "layouts": { "put": [[1, "a", null, [["c", "card", [0, 0, 10, 10]]], "a", null]] } }),
    );
    input(&s, &world, json!({ "type": "caughtPress", "window": 1 }), true);
    assert!(s.done().iter().any(|l| l == "Margin's window 1: a press on the page around the card"), "{:?}", s.done());
    let (s2, world2, _lib2) = session();
    set(&s2, json!({ "hostingWindow": { "put": [[1]] } }));
    input(&s2, &world2, json!({ "type": "caughtPress", "window": 1 }), true);
    assert!(s2.done().iter().all(|l| !l.contains("around the card")));
}
