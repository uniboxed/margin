//! Links from other apps (links.rs, docs/LINK-ROUTING.md) through the session with the real library: a link no rule
//! matches opens where it was opened from, saying nothing; a rule's link opens in its space, said, Open Here Instead
//! moves it back; only http(s) is opened; Margin asks once to be the default browser.

use super::requests_tests::{acts, named, pump, space, usual};
use super::*;

fn open(s: &Session, world: &World, url: &str) {
    let out = s.input(&json!({ "type": "call", "flow": "openLink", "args": { "url": url, "window": null } }));
    pump(s, world, out, &mut usual);
}

fn notes(acts: &[Value]) -> Vec<Value> {
    named(acts, "push")
        .into_iter()
        .filter_map(|p| p[2].as_str().and_then(|t| serde_json::from_str::<Value>(t).ok()))
        .filter(|v| v["type"] == json!("hostNote"))
        .collect()
}

fn space_of(lib: &TestLibrary, url: &str) -> Option<String> {
    lib.lib
        .live("tabs")
        .into_iter()
        .find(|(_, v)| v["url"] == json!(url))
        .and_then(|(_, v)| v["spaceId"].as_str().map(str::to_string))
}

#[test]
fn a_link_no_rule_matches_opens_where_it_was_opened_from_saying_nothing() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    lib.put(
        "spaces",
        "work",
        json!({ "name": "Work", "emoji": "", "color": "", "order": 1, "browser": "safari", "profile": null }),
    );
    lib.put("airTraffic", "atc-1", json!({ "pattern": "github.com", "spaceId": "work", "order": 0 }));
    acts(&world);
    open(&s, &world, "https://news.example/story");
    assert_eq!(space_of(&lib, "https://news.example/story").as_deref(), Some("home"), "the window's own space");
    assert!(notes(&acts(&world)).is_empty(), "nothing said");
    assert!(s.done().iter().any(|l| l.contains("in the space it was opened from")), "{:?}", s.done());
}

#[test]
fn a_rules_link_opens_in_its_space_said_and_open_here_instead_moves_it_back() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    lib.put(
        "spaces",
        "work",
        json!({ "name": "Work", "emoji": "", "color": "", "order": 1, "browser": "safari", "profile": null }),
    );
    lib.put("airTraffic", "atc-1", json!({ "pattern": "github.com", "spaceId": "work", "order": 0 }));
    acts(&world);
    open(&s, &world, "https://github.com/uniboxed/margin");
    let url = "https://github.com/uniboxed/margin";
    assert_eq!(space_of(&lib, url).as_deref(), Some("work"), "the rule's space");
    assert_eq!(
        notes(&acts(&world)),
        [json!({ "type": "hostNote", "kind": "link-routed", "space": "Work", "rule": "github.com" })]
    );
    // Open Here Instead (the notice's button: the UI's `linkHere`).
    let reply = s.input(&json!({ "type": "ui", "kind": "linkHere", "payload": { "windowId": 1 } }));
    pump(&s, &world, reply, &mut usual);
    assert_eq!(space_of(&lib, url).as_deref(), Some("home"), "moved to the space it was opened from");
    assert!(s.done().iter().any(|l| l.contains("moved to home and shown there")), "{:?}", s.done());
    // Asked again: nothing left to move.
    let again = s.input(&json!({ "type": "ui", "kind": "linkHere", "payload": { "windowId": 1 } }));
    pump(&s, &world, again, &mut usual);
    assert_eq!(s.done().last().map(String::as_str), Some("link: Open Here Instead: no link to move"));
}

#[test]
fn only_http_links_are_opened_from_another_app() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    for refused in ["file:///etc/hosts", "javascript:alert(1)", "mailto:a@b.c"] {
        open(&s, &world, refused);
        assert!(lib.lib.live("tabs").is_empty(), "{refused}");
    }
    assert!(s.done().iter().all(|l| !l.contains("hosts") && !l.contains("alert")), "the address never logged");
}

fn window_opened(s: &Session, world: &World, window: i64) {
    world.windows.borrow_mut().insert(0, window);
    let out = s.input(&json!({ "type": "windowOpened", "window": window }));
    pump(s, world, out, &mut usual);
}

#[test]
fn links_with_no_margin_window_are_kept_and_opened_in_order_once_one_opens() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    world.windows.borrow_mut().clear();
    open(&s, &world, "https://a.example/one");
    open(&s, &world, "javascript:alert(1)");
    open(&s, &world, "https://a.example/two");
    assert!(lib.lib.live("tabs").is_empty(), "nothing opened with no window");
    assert_eq!(
        s.done().last().map(String::as_str),
        Some("link: no Margin window yet: kept until one is opened (2 kept)")
    );
    assert!(s.done().iter().all(|l| !l.contains("a.example")), "the address never logged");
    window_opened(&s, &world, 1);
    assert_eq!(space_of(&lib, "https://a.example/one").as_deref(), Some("home"));
    assert_eq!(space_of(&lib, "https://a.example/two").as_deref(), Some("home"));
    let made: Vec<_> = lib.lib.live("tabs").into_iter().map(|(_, v)| v["url"].clone()).collect();
    assert_eq!(made.len(), 2, "only the two http(s) links: {made:?}");
    assert!(
        s.done().iter().any(|l| l == "link: Margin's window 1 opened: 2 link(s) kept until now opened"),
        "{:?}",
        s.done()
    );
    // Kept once: another window opening opens nothing again.
    window_opened(&s, &world, 2);
    assert_eq!(lib.lib.live("tabs").len(), 2);
}

#[test]
fn at_most_twenty_links_are_kept_with_no_margin_window_more_refused_and_said() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    world.windows.borrow_mut().clear();
    for n in 0..links::LINKS_WAITING_MAX + 2 {
        open(&s, &world, &format!("https://a.example/{n}"));
    }
    assert_eq!(s.done().last().map(String::as_str), Some("link: no Margin window, 20 links kept already: refused"));
    window_opened(&s, &world, 1);
    assert_eq!(lib.lib.live("tabs").len(), links::LINKS_WAITING_MAX);
    assert_eq!(space_of(&lib, "https://a.example/21"), None, "the one over the limit");
}

#[test]
fn margin_asks_once_to_be_the_default_browser_while_it_isnt() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    let ask = || {
        let out = s.input(&json!({ "type": "call", "flow": "askDefaultBrowser", "args": { "window": null } }));
        pump(&s, &world, out, &mut usual);
        notes(&acts(&world))
    };
    assert!(ask().is_empty(), "the platform doesn't say");
    *world.settings.borrow_mut() = json!({ "defaultBrowser": true });
    assert!(ask().is_empty(), "the default already");
    *world.settings.borrow_mut() = json!({ "defaultBrowser": false, "defaultBrowserAsked": true });
    assert!(ask().is_empty(), "asked before");
    *world.settings.borrow_mut() = json!({ "defaultBrowser": false });
    assert_eq!(ask(), [json!({ "type": "hostNote", "kind": "default-browser" })]);
    assert!(ask().is_empty(), "once a start");
}

#[test]
fn the_question_comes_once_the_start_is_over() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    *world.settings.borrow_mut() = json!({ "defaultBrowser": false });
    acts(&world);
    s.core().preparation_over();
    assert_eq!(notes(&acts(&world)), [json!({ "type": "hostNote", "kind": "default-browser" })]);
    s.core().preparation_over();
    assert!(notes(&acts(&world)).is_empty(), "the start over once");
}
