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
    assert_eq!(run(&s, "new-window", false), json!({ "newWindow": true }));
    assert_eq!(run(&s, "nonsense", false)["refused"], json!("no such key"));
    s.core().edit(Field::Start, |x| x.start.shown = true);
    assert_eq!(run(&s, "palette", false)["refused"], json!("the start screen is up"));
    assert_eq!(s.done().last().map(String::as_str), Some("palette: not now, the start screen is up"));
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
    assert_eq!(
        app(&s, AppKey::Minimize, hosted("app:com.x"))["done"],
        json!("in the window Margin hosts: nothing (it would take it out of Margin)")
    );
    assert_eq!(
        app(&s, AppKey::Hide, json!({ "kind": "other", "number": 5 }))["done"],
        json!("in its window 5: nothing (it would take it out of Margin)")
    );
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
    assert_eq!(
        KeyWindow::read(Some(&json!({ "kind": "hosted" }))),
        KeyWindow::Unread,
        "a hosted one with no id: unread"
    );
}
