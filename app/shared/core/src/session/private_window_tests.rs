//! A private Margin window (private_window.rs) through the re-entrant test adapter: nothing of it kept anywhere, what its page
//! may ask and nothing else, nothing of Margin's own put into it, its pages opened, steered and told by the browser's copy, and
//! what's left when that copy goes. Window 1 is a normal one, 2 the private one over it.

use std::collections::BTreeSet;

use super::private_tests::{Engine, URL, asked, cards, gone, opened, private_world, world};
use super::requests_tests::{acts, kinds, named, performed, pump, pump_holding, usual};
use super::*;
use crate::session::private::why;
use crate::session::private_window::MAY;

/// A page's window as the copy made it.
fn made(tab: i64) -> Value {
    json!({ "result": { "windowId": tab + 100, "tabId": tab, "left": 260, "top": 40, "width": 1244, "height": 933 } })
}

/// An engine over a copy that is let in.
fn let_in<'a>(s: &'a Session, world: &'a World) -> Engine<'a> {
    let mut e = Engine::new(s, world);
    e.allowed = json!({ "result": { "allowed": true } });
    e.page = made(41);
    e
}

/// `url` opened in the private window `w`: its row's id.
fn open(s: &Session, world: &World, w: i64, url: &str, tab: i64) -> String {
    let mut e = let_in(s, world);
    e.page = made(tab);
    let out = asked(s, w, "private.open", json!({ "url": url }));
    let id = out.reply.as_ref().and_then(|r| r["value"]["result"].as_str()).expect("a row at once").to_string();
    e.run(out);
    assert_eq!(s.core().shown_in(w).as_deref(), Some(id.as_str()), "{:?}", s.done());
    id
}

/// What the copy says of a page.
fn says(s: &Session, world: &World, m: Value) {
    said_by(s, world, "chrome", "p", m);
}

fn said_by(s: &Session, world: &World, browser: &str, copy: &str, m: Value) {
    let window = m["windowId"].as_i64();
    let out = s.copy_message(browser, copy, window, m.to_string().as_bytes());
    let_in(s, world).run(out);
}

fn page(id: &str, url: &str, title: &str) -> Value {
    json!({
        "type": "privatePage", "id": id, "windowId": 141, "tabId": 41, "url": url, "title": title, "icon": "", "loading": false,
        "audible": false, "muted": false, "back": true, "forward": false,
    })
}

fn state(s: &Session, lib: &TestLibrary, w: i64) -> Value {
    serde_json::from_str(&s.state_text(&lib.lib, "", Some(w))).unwrap()
}

fn rows(s: &Session, lib: &TestLibrary, w: i64) -> Vec<Value> {
    state(s, lib, w)["private"].as_array().cloned().unwrap_or_default()
}

fn input(s: &Session, world: &World, v: Value) -> Vec<Command> {
    let_in(s, world).run(s.input(&v))
}

fn closed(s: &Session, world: &World, w: i64, quitting: bool) -> Vec<Command> {
    world.windows.borrow_mut().retain(|o| *o != w);
    input(s, world, json!({ "type": "windowClosed", "window": w, "quitting": quitting }))
}

fn refused(out: &Out) -> bool {
    out.reply.as_ref().is_some_and(|r| r["value"]["code"] == json!("refused"))
}

fn steered(e: &Engine) -> Vec<Value> {
    e.pages.iter().filter(|(k, _)| k == "privateAct").map(|(_, p)| p.clone()).collect()
}

// ---- nothing of it is kept ----

#[test]
fn nothing_a_private_window_did_is_kept() {
    let (s, world, lib) = world("chrome");
    let kept = |world: &World| {
        let library = serde_json::to_string(&lib.lib.values()).unwrap();
        (
            library,
            world.settings.borrow().to_string(),
            s.core().last_closed.get(),
            s.core().links_waiting.borrow().len(),
        )
    };
    acts(&world);
    let before = kept(&world);
    let normal = s.state_text(&lib.lib, "", Some(1));
    opened(&s, &world, 2, Some(1));
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://second.example/x", 42);
    let three = open(&s, &world, 2, "https://third.example/y", 43);
    for (id, url, title) in [
        (&one, "https://secret.example/later", "Secret title"),
        (&two, "https://second.example/next", "Second title"),
        (&three, "https://third.example/", "Third title"),
    ] {
        says(&s, &world, page(id, url, title));
    }
    let mut e = let_in(&s, &world);
    e.run(asked(&s, 2, "navigateTab", json!({ "id": three, "query": "a search of mine" })));
    e.run(asked(&s, 2, "goBack", json!({})));
    e.run(asked(&s, 2, "copyUrl", json!({})));
    e.run(asked(&s, 2, "search", json!({ "query": "another of mine" })));
    e.run(asked(&s, 2, "private.show", json!({ "id": one })));
    e.run(asked(&s, 2, "private.close", json!({ "id": two })));
    gone(&s, &world, "private:chrome#2");
    // (Its copy's other words of it, of a kind every page has: none finds an item.)
    says(&s, &world, json!({ "type": "visit", "itemId": one, "tabId": 41, "url": URL, "title": "Secret title" }));
    says(
        &s,
        &world,
        json!({ "type": "hostIcon", "itemId": one, "tabId": 41, "url": URL, "icon": "data:image/png;base64,AA" }),
    );
    says(&s, &world, json!({ "type": "hostSound", "itemId": one, "tabId": 41, "audible": true, "muted": false }));
    assert_eq!(kept(&world), before, "while it's open");
    assert_eq!(s.state_text(&lib.lib, "", Some(1)), normal, "a normal window's page is told nothing");
    closed(&s, &world, 2, false);
    assert!(performed(&world).is_empty(), "no edit was ever asked of the library");
    assert_eq!(kept(&world), before, "and after");
    assert_eq!(s.state_text(&lib.lib, "", Some(1)), normal);
    assert!(s.core().privates().is_empty(), "nothing of it in memory either");
    assert!(s.core().private_wanted.borrow().is_none());
    // The log: which browser, which number, how long. Never a word of a page.
    let log = s.done().join("\n") + &world.lines.borrow().iter().map(|l| format!("{l:?}")).collect::<String>();
    assert!(log.contains("private:chrome#1"), "{log}");
    for word in
        ["secret", "Secret", "second.example", "Second", "third.example", "Third", "of mine", "of%20mine", "of+mine"]
    {
        assert!(!log.contains(word), "{word}: {log}");
    }
}

#[test]
fn opened_and_closed_it_leaves_no_space_no_resume_and_no_window_behind() {
    let (s, world, lib) = world("chrome");
    // (Its number was an earlier run's window's: nothing of that one is its.)
    lib.put("windows", "2", json!({ "spaceId": "sp" }));
    acts(&world);
    let before = serde_json::to_string(&lib.lib.values()).unwrap();
    // A link waiting for a window: not this one.
    s.core().links_waiting.borrow_mut().push("https://waits.example/".into());
    s.core().edit(Field::Resuming, |st| st.resumed = false);
    opened(&s, &world, 2, Some(1));
    assert_eq!(s.core().links_waiting.borrow().len(), 1);
    assert_eq!(s.core().space_of_window(2), None);
    assert!(!s.core().read(|st| st.resumed), "nothing shown again in it");
    let last = s.input(&json!({ "type": "lastItem", "window": 2 })).reply;
    assert_eq!(last, Some(Value::Null));
    closed(&s, &world, 2, false);
    assert_eq!(serde_json::to_string(&lib.lib.values()).unwrap(), before);
    assert!(performed(&world).is_empty());
    // The normal one closed with only a private one left: it's the last, and the next opens where it was.
    opened(&s, &world, 3, Some(1));
    closed(&s, &world, 1, false);
    assert_eq!(s.core().last_closed.get(), Some(1));
    assert!(performed(&world).is_empty(), "its space isn't forgotten");
    closed(&s, &world, 3, false);
    assert_eq!(s.core().last_closed.get(), Some(1), "a private one is nobody's last");
}

// ---- what its page draws ----

#[test]
fn its_state_is_its_own() {
    let (s, world, lib) = private_world("chrome");
    lib.put(
        "spaces",
        "sp",
        json!({ "name": "Home", "color": "#336699", "theme": "aero", "order": 0, "browser": "chrome", "profile": "p" }),
    );
    closed(&s, &world, 2, false);
    opened(&s, &world, 2, Some(1));
    let id = open(&s, &world, 2, URL, 41);
    says(&s, &world, page(&id, "https://www.example.org/x", ""));
    let tail =
        r#""settings":{"sidebarWidth":240},"madeThemes":[{"id":"m"}],"favicons":{"https://mine.example":{"icon":"i"}}"#;
    let text = s.state_text(&lib.lib, tail, Some(2));
    let v: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        v["spaces"],
        json!([{ "id": "private", "name": "Private", "emoji": "", "color": "#336699", "order": 0, "theme": "aero" }])
    );
    assert_eq!(v["openTabs"]["activeSpaceByWindow"], json!({ "2": "private" }));
    for empty in ["pins", "favorites", "folders", "splits", "archive"] {
        assert_eq!(v[empty], json!([]), "{empty}");
    }
    for nothing in ["learned", "undo", "addOns", "history"] {
        assert!(v.get(nothing).is_none(), "{nothing}");
    }
    assert_eq!((&v["settings"]["sidebarWidth"], &v["favicons"]), (&json!(240), &json!({})));
    assert_eq!(v["madeThemes"], json!([{ "id": "m" }]));
    assert_eq!(v["privateWindow"], json!({ "access": true, "browser": "Chrome", "notNow": false }));
    assert_eq!(
        v["private"],
        json!([{
            "id": id, "name": "example.org", "browser": "Chrome", "app": "com.google.Chrome", "spaceId": "private",
            "active": true, "private": true, "bare": true, "url": "https://www.example.org/x", "back": true, "forward": false,
        }]),
        "its address's host, with no title"
    );
    let ids: Vec<&str> = v["commands"]["list"].as_array().unwrap().iter().filter_map(|c| c["id"].as_str()).collect();
    assert_eq!(
        ids,
        [
            "new-tab",
            "private-window",
            "new-window",
            "close-tab",
            "reload",
            "go-back",
            "go-forward",
            "copy-url",
            "toggle-sidebar",
            "toggle-toolbar",
            "full-page"
        ]
    );
    // Of the library, of any other window: nothing.
    for word in ["t-a", "Home", "com.n", "mine.example", "\"sp\""] {
        assert!(!text.contains(word), "{word}: {text}");
    }
    // The same keys a normal window's has, but the ones it says nothing of.
    let normal = state(&s, &lib, 1);
    let more: Vec<&String> =
        v.as_object().unwrap().keys().filter(|k| !normal.as_object().unwrap().contains_key(*k)).collect();
    assert_eq!(more, ["privateWindow", "private", "settings", "madeThemes", "favicons"], "{:?}", normal);
}

#[test]
fn what_a_copy_says_of_a_page_is_taken_whole_and_only_as_it_may_be() {
    let (s, world, lib) = private_world("chrome");
    let id = open(&s, &world, 2, URL, 41);
    assert_eq!(rows(&s, &lib, 2)[0]["url"], json!(URL), "the address it was opened at, until the copy says more");
    let mut m = page(&id, "https://a.example/", "A title");
    m["icon"] = "data:image/png;base64,AA".into();
    (m["loading"], m["audible"], m["muted"]) = (true.into(), true.into(), true.into());
    says(&s, &world, m.clone());
    let row = rows(&s, &lib, 2).remove(0);
    assert_eq!((&row["name"], &row["title"], &row["icon"]), (&json!("A title"), &json!("A title"), &m["icon"]));
    assert_eq!((&row["loading"], &row["audible"], &row["muted"]), (&json!(true), &json!(true), &json!(true)));
    // The same said again: nothing drawn anew.
    acts(&world);
    says(&s, &world, m.clone());
    assert!(named(&acts(&world), "changed").is_empty());
    // Not an address of the web, not a picture: neither. Not known whether there's a page behind it: not said.
    m["url"] = "file:///Users/me/a.pdf".into();
    m["icon"] = "https://a.example/icon.png".into();
    m["back"] = Value::Null;
    says(&s, &world, m.clone());
    let row = rows(&s, &lib, 2).remove(0);
    assert!(row.get("url").is_none() && row.get("icon").is_none() && row.get("back").is_none(), "{row}");
    m["icon"] = format!("data:image/png;base64,{}", "A".repeat(70_000)).into();
    m["title"] = "é".repeat(3000).into();
    says(&s, &world, m);
    let row = rows(&s, &lib, 2).remove(0);
    assert!(row.get("icon").is_none());
    assert_eq!(row["title"].as_str().map(|t| t.chars().count()), Some(1024));
    // Another copy's word, another browser's, of a page that isn't there: none.
    let before = rows(&s, &lib, 2);
    said_by(&s, &world, "chrome", "q", page(&id, "https://no.example/", "No"));
    said_by(&s, &world, "edge", "p", page(&id, "https://no.example/", "No"));
    says(&s, &world, page("private-99", "https://no.example/", "No"));
    said_by(&s, &world, "chrome", "q", json!({ "type": "privateGone", "id": id }));
    assert_eq!(rows(&s, &lib, 2), before);
}

// ---- what its page may ask ----

/// Every name in quotes of a source that could be a request's.
fn names_in(source: &str) -> BTreeSet<String> {
    let mut out = BTreeSet::new();
    for line in source.lines() {
        for (i, part) in line.split(['"', '\'']).enumerate() {
            let like = part.len() < 40
                && part.starts_with(|c: char| c.is_ascii_lowercase())
                && part.chars().all(|c| c.is_ascii_alphanumeric() || c == '.');
            if i % 2 == 1 && like {
                out.insert(part.to_string());
            }
        }
    }
    out
}

#[test]
fn only_what_the_list_allows_is_answered_and_the_rest_is_refused() {
    let core = env!("CARGO_MANIFEST_DIR");
    let read = |p: &str| std::fs::read_to_string(format!("{core}/{p}")).unwrap_or_else(|e| panic!("{p}: {e}"));
    // Where requests are named: the core's, the Mac shell's, the page's own.
    let mut names = BTreeSet::new();
    for file in [
        "src/session/ui.rs",
        "src/session/bring.rs",
        "src/session/quick.rs",
        "src/chat/mod.rs",
        "src/library/changes.rs",
        "src/library/actions.rs",
        "../../platforms/macos/shell/MarginWindowController.swift",
        "../../platforms/macos/shell/HostedSession.swift",
        "../ui/runtime.ts",
    ] {
        names.extend(names_in(&read(file)));
    }
    for name in crate::chat::NAMES {
        names.insert(name.to_string());
    }
    for name in ["setSpace", "ask.open", "activateTab", "showSplit", "theme.import", "app.open", "updateThemeSettings"]
    {
        assert!(names.contains(name), "{name}: not found where it's named");
    }
    let (s, world, lib) = private_world("chrome");
    open(&s, &world, 2, URL, 41);
    performed(&world);
    let before = serde_json::to_string(&lib.lib.values()).unwrap();
    for name in &names {
        assert!(s.may(1, name), "{name}: a normal window's");
        assert_eq!(s.may(2, name), MAY.contains(&name.as_str()), "{name}");
        if MAY.contains(&name.as_str()) {
            continue;
        }
        let payload = json!({ "tabId": 1, "id": "private-1", "url": "https://a.example/", "spaceId": "sp", "patch": { "theme": "aero" } });
        let out = asked(&s, 2, name, payload);
        assert!(refused(&out), "{name}: {:?}", out.reply);
        assert!(out.start.is_empty() && !out.ready, "{name}");
    }
    assert!(performed(&world).is_empty(), "nothing of the library's asked by any of them");
    assert_eq!(serde_json::to_string(&lib.lib.values()).unwrap(), before);
    // The list, word for word: a name is put in it by hand, here too.
    assert_eq!(
        MAY,
        [
            "private.open",
            "private.show",
            "private.close",
            "private.act",
            "newTab",
            "search",
            "navigateTab",
            "goBack",
            "goForward",
            "reload",
            "stop",
            "copyUrl",
            "closeTab",
            "search.suggest",
            "where.opens",
            "private.dismiss",
            "private.outside",
            "failed.retry",
            "failed.fix",
            "browser.fix",
            "outside.take",
            "minimized.restore",
            "openLauncher",
            "private.allow",
            "private.notNow",
            "newWindow",
            "toggleFullscreen",
            "updateSettings",
            "updateThemeSettings",
        ]
    );
    // Closed: nothing at all, whatever comes late.
    closed(&s, &world, 2, false);
    assert!(refused(&asked(&s, 2, "private.open", json!({ "url": URL }))));
    assert!(s.is_private_window(2) && !s.may(2, "setSpace"));
}

#[test]
fn a_setting_but_its_sidebars_is_refused_and_so_is_another_windows_page() {
    let (s, world, _lib) = private_world("chrome");
    // (Its width by either name: kept by the one every theme reads.)
    for (patch, kept) in [
        (json!({ "sidebarPinnedOpen": true }), json!({ "sidebarPinnedOpen": true })),
        (json!({ "sharedSidebarWidth": 250.5 }), json!({ "sharedSidebarWidth": 250.5 })),
        (json!({ "sidebarWidth": 250.5 }), json!({ "sharedSidebarWidth": 250.5 })),
        (
            json!({ "sidebarPinnedOpen": false, "sidebarWidth": 1 }),
            json!({ "sidebarPinnedOpen": false, "sharedSidebarWidth": 1 }),
        ),
    ] {
        let r = asked(&s, 2, "updateSettings", json!({ "patch": patch })).reply.unwrap();
        assert_eq!(r, json!({ "route": "settings", "kind": "updateSettings", "payload": { "patch": kept } }));
    }
    for patch in [
        json!({}),
        json!(null),
        json!({ "theme": "aero" }),
        json!({ "sidebarWidth": 250, "theme": "aero" }),
        json!({ "sidebarWidth": "250" }),
        json!({ "sharedSidebarWidth": "250" }),
        json!({ "sidebarPinnedOpen": 1 }),
    ] {
        assert!(refused(&asked(&s, 2, "updateSettings", json!({ "patch": patch }))), "{patch}");
    }
    // Its toolbar, shown or hidden in the theme it has: nothing else of a theme's.
    for shown in ["shown", "hidden"] {
        let ask = json!({ "themeId": "luna", "patch": { "marginToolbar": shown } });
        let r = asked(&s, 2, "updateThemeSettings", ask.clone()).reply.unwrap();
        assert_eq!(r, json!({ "route": "settings", "kind": "updateThemeSettings", "payload": ask }));
    }
    for (theme, patch) in [
        (json!("luna"), json!({})),
        (json!("luna"), json!({ "marginToolbar": null })),
        (json!("luna"), json!({ "marginToolbar": "away" })),
        (json!("luna"), json!({ "marginAccent": "ice" })),
        (json!("luna"), json!({ "marginToolbar": "shown", "marginAccent": "ice" })),
        (json!(""), json!({ "marginToolbar": "shown" })),
        (json!(null), json!({ "marginToolbar": "shown" })),
    ] {
        let ask = json!({ "themeId": theme, "patch": patch });
        assert!(refused(&asked(&s, 2, "updateThemeSettings", ask.clone())), "{ask}");
    }
    // A page of another private window's: not by its id, nor from a normal window.
    let its = open(&s, &world, 2, URL, 41);
    opened(&s, &world, 3, Some(2));
    for w in [1, 3] {
        for kind in ["private.show", "private.close", "private.act"] {
            let r = asked(&s, w, kind, json!({ "id": its, "do": "close" })).reply.unwrap();
            assert_eq!(r["value"]["ok"], json!(false), "{w} {kind}: {r}");
        }
    }
    assert_eq!(s.core().privates().len(), 1);
    // Something done to a page that no page's toolbar does: refused.
    assert!(refused(&asked(&s, 2, "private.act", json!({ "id": its, "do": "screenshot" }))));
}

#[test]
fn its_keys_and_buttons_steer_the_page_in_front_through_its_copy() {
    let (s, world, _lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    let mut e = let_in(&s, &world);
    for kind in ["goBack", "goForward", "reload", "stop"] {
        e.run(asked(&s, 2, kind, json!({})));
    }
    e.run(asked(&s, 2, "private.act", json!({ "id": one, "do": "mute" })));
    e.run(asked(&s, 2, "navigateTab", json!({ "id": two, "url": "https://c.example/" })));
    e.run(asked(&s, 2, "private.act", json!({ "id": two, "do": "navigate", "url": "https://d.example/" })));
    // (The menu's, by the window it's in.)
    e.run(s.input(&json!({ "type": "navigate", "kind": "reload", "window": 2 })));
    assert_eq!(
        steered(&e),
        [
            json!({ "id": two, "do": "back" }),
            json!({ "id": two, "do": "forward" }),
            json!({ "id": two, "do": "reload" }),
            json!({ "id": two, "do": "stop" }),
            json!({ "id": one, "do": "mute" }),
            json!({ "id": two, "do": "navigate", "url": "https://c.example/" }),
            json!({ "id": two, "do": "navigate", "url": "https://d.example/" }),
            json!({ "id": two, "do": "reload" }),
        ]
    );
    // An address no page of the web has: refused, never handed on.
    let r = asked(&s, 2, "navigateTab", json!({ "id": two, "url": "javascript:alert(1)" })).reply.unwrap();
    assert_eq!(r["value"]["ok"], json!(false));
    // Its address copied; its suggestions the homepage of what's typed at most, no engine asked.
    let r = asked(&s, 2, "copyUrl", json!({})).reply.unwrap();
    assert_eq!(r["pasteboard"], json!("https://b.example/"));
    let out = asked(&s, 2, "search.suggest", json!({ "query": "some words" }));
    assert!(out.start.is_empty() && !out.ready);
    let r = out.reply.unwrap();
    assert_eq!((&r["route"], &r["value"]["result"]["items"]), (&json!("suggest"), &json!([])));
    // Its pages' keys are Margin's own, the app's in front or not.
    use crate::session::app_keys::KeyWindow;
    use crate::shortcuts::AppKey;
    let its = KeyWindow::Hosted("private:chrome#2".into());
    assert_eq!(s.core().app_key(AppKey::CloseTab, &its), json!({ "do": "closeTab", "window": 2 }));
    assert_eq!(s.core().app_key(AppKey::CloseWindow, &its), json!({ "do": "closeWindow", "window": 2 }));
    // No splits, no peeks, no picture in picture.
    for kind in ["showSplit", "peek.open", "pip.open", "split.add"] {
        assert!(refused(&asked(&s, 2, kind, json!({ "tabId": 1 }))), "{kind}");
    }
    assert!(!s.core().pip_open(Some(2)));
}

// ---- what Margin does by itself goes to a normal window ----

#[test]
fn a_link_from_another_app_never_opens_in_it() {
    let (s, world, _lib) = private_world("chrome");
    open(&s, &world, 2, URL, 41);
    acts(&world);
    let link =
        |url: &str| json!({ "type": "call", "id": 7, "flow": "openLink", "args": { "url": url, "front": "margin" } });
    let way = |s: &Session, world: &World, url: &str| {
        let mut said = Value::Null;
        pump(s, world, s.input(&link(url)), &mut |c| match c {
            Command::Reply { value, .. } => {
                said = value.clone();
                json!({})
            }
            c => usual(c),
        });
        said["way"].clone()
    };
    assert_eq!(way(&s, &world, "https://link.example/"), json!("item"));
    let done = acts(&world);
    let new = named(&done, "newTab");
    assert_eq!((new.len(), &new[0][2]["windowId"]), (1, &json!(1)), "the normal one: {new:?}");
    assert!(named(&done, "frontWindow").contains(&json!(["frontWindow", 1])), "in front for it");
    assert_eq!(s.core().privates().len(), 1, "no page of the private one's");
    // The window it named, a private one: the same.
    let named_it = json!({ "url": "https://two.example/", "front": "margin", "window": 2 });
    pump(&s, &world, s.input(&json!({ "type": "call", "id": 8, "flow": "openLink", "args": named_it })), &mut usual);
    assert_eq!(named(&acts(&world), "newTab")[0][2]["windowId"], json!(1));
    // Only private ones open: as with none open. Kept until a normal one is.
    closed(&s, &world, 1, false);
    acts(&world);
    assert_eq!(way(&s, &world, "https://three.example/"), json!("kept"), "{:?}", s.done());
    assert_eq!(s.core().links_waiting.borrow().len(), 1);
    opened(&s, &world, 3, Some(2));
    assert_eq!(s.core().links_waiting.borrow().len(), 1, "another private one takes none of them");
    assert!(named(&acts(&world), "newTab").is_empty());
    world.windows.borrow_mut().insert(0, 4);
    input(&s, &world, json!({ "type": "windowOpened", "window": 4 }));
    assert_eq!(named(&acts(&world), "newTab")[0][2]["windowId"], json!(4));
}

#[test]
fn a_librarys_request_ask_a_quick_window_and_a_notice_go_to_a_normal_one() {
    let (s, world, lib) = private_world("chrome");
    open(&s, &world, 2, URL, 41);
    lib.put("tabs", "t-b", json!({ "spaceId": "sp", "target": { "kind": "app", "bundleId": "com.n", "name": "N" }, "title": "B", "order": 2 }));
    acts(&world);
    // (Ask's steps, a menu's: named that window, or none.)
    for window in [json!(2), Value::Null] {
        input(
            &s,
            &world,
            json!({ "type": "library", "request": { "type": "activateTab", "item": "t-b", "windowId": window } }),
        );
        assert_eq!(s.core().shown_in(1).as_deref(), Some("t-b"), "{window}");
        assert_eq!(s.core().shown_in(2), None, "left for the one that hosts, never with an item of the library's");
        assert_eq!(s.core().elsewhere_in(2).as_deref(), Some("private-1"));
    }
    // Margin's one question about links, and the mini player's sources.
    *world.settings.borrow_mut() = json!({ "defaultBrowser": false });
    let ask = json!({ "type": "call", "id": 4, "flow": "askDefaultBrowser", "args": {} });
    pump(&s, &world, s.input(&ask), &mut usual);
    let media =
        json!({ "type": "media", "sources": [{ "tabId": 1, "itemId": "t-b", "playing": true, "title": "Song" }] });
    pump(&s, &world, s.copy_message("chrome", "p", Some(9), media.to_string().as_bytes()), &mut usual);
    let pushed: Vec<Value> = acts(&world).into_iter().filter(|a| a[0] == json!("push")).collect();
    assert!(pushed.iter().any(|a| a[2].as_str().is_some_and(|t| t.contains("default-browser"))), "{pushed:?}");
    assert!(pushed.iter().all(|a| a[1] == json!(1)), "{pushed:?}");
    // An app picked by a step of Ask's.
    pump(
        &s,
        &world,
        s.input(&json!({ "type": "call", "id": 3, "flow": "openApp", "args": { "bundle": "com.m", "window": 2 } })),
        &mut usual,
    );
    let added = named(&performed(&world), "addItem");
    assert!(added.iter().all(|a| a[2]["windowId"] == json!(1)), "{added:?}");
    // A quick window's Open in Margin, and its bar.
    acts(&world);
    s.core().quick_windows.borrow_mut().push(crate::session::quick::Quick {
        id: "quick-1".into(),
        profile: "p".into(),
        space: None,
        url: "https://quick.example/".into(),
        title: "Q".into(),
        window: Some(9),
    });
    pump(&s, &world, asked(&s, 1, "quick.open", json!({ "quickId": "quick-1" })), &mut usual);
    let done = acts(&world);
    let bar: Vec<&Value> = done.iter().filter(|a| a[0] == json!("push")).collect();
    assert!(!bar.is_empty() && bar.iter().all(|a| a[1] == json!(1)), "{bar:?}");
    assert!(named(&done, "addItem").iter().all(|a| a[2]["windowId"] == json!(1)));
    // What's hosting drawn with no window said: no private page among the rows.
    let live = s.live_plan(None, &mut |_| true).map(|(w, r)| (w, r.into_iter().map(|r| r.item).collect::<Vec<_>>()));
    assert!(live.is_none_or(|(w, items)| w == 1 && items.iter().all(|i| !i.starts_with("private-"))));
}

#[test]
fn with_only_private_ones_open_nothing_of_the_librarys_is_shown() {
    let (s, world, lib) = private_world("chrome");
    closed(&s, &world, 1, false);
    let before = serde_json::to_string(&lib.lib.values()).unwrap();
    acts(&world);
    let seen = input(
        &s,
        &world,
        json!({ "type": "library", "request": { "type": "activateTab", "item": "t-a", "windowId": 2 } }),
    );
    assert!(seen.is_empty(), "{:?}", kinds(&seen));
    assert_eq!((s.core().shown_in(2), s.core().requested_in(2)), (None, None));
    for (flow, args) in [("askDefaultBrowser", json!({})), ("openLink", json!({ "url": "https://a.example/" }))] {
        input(&s, &world, json!({ "type": "call", "id": 4, "flow": flow, "args": args }));
    }
    assert!(named(&acts(&world), "push").is_empty());
    assert_eq!(serde_json::to_string(&lib.lib.values()).unwrap(), before);
}

#[test]
fn a_stray_window_is_a_normal_windows_row() {
    let stray = json!({ "type": "call", "id": 5, "flow": "strayWindow", "args": {
        "browser": "chrome", "bounds": { "x": 700.0, "y": 60.0, "width": 900.0, "height": 700.0 } } });
    let look = |s: &Session, world: &World| {
        let mut host = Value::Null;
        let mut e = let_in(s, world);
        pump(s, world, s.input(&stray), &mut |c| match c {
            Command::Ask { kind, .. } if kind == "hostWindows" => json!({ "result": { "windows": [] , "private": 1 } }),
            Command::Reply { value, .. } => {
                host = value.clone();
                if let Some(h) = value.as_str() {
                    world.hosted.borrow_mut().push(h.into());
                }
                json!({})
            }
            c => e.answer(c),
        });
        host
    };
    let (s, world, lib) = private_world("chrome");
    open(&s, &world, 2, URL, 41);
    acts(&world);
    assert_eq!(look(&s, &world), json!("private:chrome#2"));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("private-2"), "{:?}", s.done());
    assert!(named(&acts(&world), "frontWindow").contains(&json!(["frontWindow", 1])));
    assert_eq!(rows(&s, &lib, 1).len(), 1);
    assert_eq!(rows(&s, &lib, 2).len(), 1, "the private one has its own alone");
    // Only private ones open: left where it is.
    let (s, world, _lib) = private_world("chrome");
    closed(&s, &world, 1, false);
    assert_eq!(look(&s, &world), Value::Null);
    assert!(s.core().privates().is_empty());
}

#[test]
fn a_private_pages_own_popup_stays_in_its_private_window() {
    let stray = json!({ "type": "call", "id": 5, "flow": "strayWindow", "args": {
        "browser": "chrome", "bounds": { "x": 700.0, "y": 60.0, "width": 900.0, "height": 700.0 } } });
    // (The copy counts the private windows: the one of the page here, and one more.)
    let look = |s: &Session, world: &World, count: i64| {
        let mut host = Value::Null;
        let mut e = let_in(s, world);
        pump(s, world, s.input(&stray), &mut |c| match c {
            Command::Ask { kind, .. } if kind == "hostWindows" => {
                json!({ "result": { "windows": [], "private": count } })
            }
            Command::Reply { value, .. } => {
                host = value.clone();
                if let Some(h) = value.as_str() {
                    world.hosted.borrow_mut().push(h.into());
                }
                json!({})
            }
            c => e.answer(c),
        });
        host
    };
    let (s, world, lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    let_in(&s, &world).run(asked(&s, 2, "private.show", json!({ "id": one })));
    acts(&world);
    assert_eq!(look(&s, &world, 3), json!("private:chrome#3"));
    let ids: Vec<Value> = rows(&s, &lib, 2).iter().map(|r| r["id"].clone()).collect();
    assert_eq!(ids, [json!(one), json!("private-3"), json!(two)], "right after the page in view");
    assert_eq!((s.core().shown_in(2).as_deref(), s.core().shown_in(1)), (Some("private-3"), None), "{:?}", s.done());
    assert!(named(&acts(&world), "frontWindow").is_empty(), "no other window comes in front");
    assert_eq!(rows(&s, &lib, 1).len(), 0);
    // In a normal window: that one's, whatever is private beside it.
    world.windows.borrow_mut().swap(0, 1);
    input(&s, &world, json!({ "type": "windowFocused", "window": 1 }));
    assert_eq!(look(&s, &world, 4), json!("private:chrome#4"));
    assert_eq!((rows(&s, &lib, 1).len(), rows(&s, &lib, 2).len()), (1, 3));
}

// ---- the keys that open windows ----

#[test]
fn a_new_private_window_and_a_new_window_from_one() {
    let (s, world, _lib) = world("chrome");
    let key = |name: &str| s.core().run_key(name, false);
    assert_eq!(key("new-private-window"), json!({ "newWindow": true, "private": true, "window": 1 }));
    opened(&s, &world, 2, Some(1));
    // Two in a row, and pressed in a private one: another each time, dressed as the one it's from.
    assert_eq!(key("new-private-window")["private"], json!(true));
    opened(&s, &world, 3, Some(2));
    assert_eq!(s.core().window_browser(3), ("chrome".into(), Some("p".into())), "the space the first came from");
    let r = asked(&s, 3, "private.open", json!({})).reply.unwrap();
    assert_eq!(r, json!({ "route": "newWindow", "private": true, "window": 3 }));
    // ⌘N there: a normal one, with the space of the normal window used last.
    assert_eq!(key("new-window")["private"], Value::Null);
    let r = asked(&s, 3, "newWindow", json!({})).reply.unwrap();
    assert_eq!(r, json!({ "route": "newWindow", "window": 1 }));
    acts(&world);
    world.windows.borrow_mut().insert(0, 4);
    input(&s, &world, json!({ "type": "windowOpened", "window": 4, "from": 3 }));
    let set = named(&performed(&world), "setSpace");
    assert_eq!(set.iter().map(|p| p[2].clone()).collect::<Vec<_>>(), [json!({ "windowId": 4, "spaceId": "sp" })]);
    assert!(!s.is_private_window(4));
    // A closed private one's number, a normal window's now: normal.
    closed(&s, &world, 3, false);
    world.windows.borrow_mut().insert(0, 3);
    input(&s, &world, json!({ "type": "windowOpened", "window": 3, "from": 4 }));
    assert!(!s.is_private_window(3) && s.may(3, "setSpace"));
    // Where the platform has none: today's own key, told to the page.
    s.input(&json!({ "type": "options", "options": { "privateWindows": false } }));
    assert_eq!(key("new-private-window")["newWindow"], Value::Null);
}

#[test]
fn opened_on_a_desktop_of_its_own_it_has_the_keys_and_each_window_keeps_what_it_shows() {
    let (s, world, _lib) = world("chrome");
    world.desks.borrow_mut().insert(2, 1);
    opened(&s, &world, 2, Some(1));
    input(&s, &world, json!({ "type": "windowFocused", "window": 2 }));
    assert_eq!((s.core().hosting(), s.core().key_window()), (None, Some(2)), "nothing in it yet");
    let push = s.core().run_key("palette", false);
    assert_eq!(push["window"], json!(2), "{push}");
    open(&s, &world, 2, URL, 41);
    assert_eq!((s.core().hosting(), s.core().key_window()), (Some(2), Some(2)));
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().elsewhere_in(1)), (Some("t-a"), None), "{:?}", s.done());
    // Back to the normal one, and to this one again: each as it was, nothing opened or put away.
    for (front, its) in [(1, "t-a"), (2, "private-1")] {
        world.windows.borrow_mut().swap(0, 1);
        let seen = input(&s, &world, json!({ "type": "windowFocused", "window": front }));
        assert_eq!(kinds(&seen).first().map(String::as_str), Some("engine turn"), "{:?}", kinds(&seen));
        assert!(!kinds(&seen).iter().any(|k| ["engine open", "engine show", "engine parkShown"].contains(&k.as_str())));
        assert_eq!((s.core().shown_in(front).as_deref(), s.core().hosting()), (Some(its), Some(front)));
        assert_eq!((s.core().elsewhere_in(1), s.core().elsewhere_in(2)), (None, None));
    }
}

#[test]
fn asked_for_in_a_normal_window_it_opens_in_the_private_one_used_last_or_a_new_one() {
    let (s, world, lib) = world("chrome");
    // None open: a new one, the address held in memory until it's there.
    let out = asked(&s, 1, "private.open", json!({ "url": URL }));
    assert_eq!(out.reply, Some(json!({ "route": "newWindow", "private": true, "window": 1, "opens": true })));
    assert!(s.core().privates().is_empty() && !out.ready);
    world.windows.borrow_mut().insert(0, 2);
    let mut e = let_in(&s, &world);
    e.run(s.input(&json!({ "type": "windowOpened", "window": 2, "from": 1, "private": true })));
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-1"), "{:?}", s.done());
    assert_eq!(e.pages.iter().find(|(k, _)| k == "privatePage").map(|(_, p)| p["url"].clone()), Some(json!(URL)));
    // Two open: the one used last, in front.
    opened(&s, &world, 3, Some(1));
    input(&s, &world, json!({ "type": "windowFocused", "window": 2 }));
    input(&s, &world, json!({ "type": "windowFocused", "window": 1 }));
    acts(&world);
    let mut e = let_in(&s, &world);
    e.page = made(42);
    let out = asked(&s, 1, "private.open", json!({ "url": "https://b.example/" }));
    assert_eq!(out.reply, Some(json!({ "route": "answer", "value": { "ok": true, "result": "private-2" } })));
    e.run(out);
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-2"));
    let did = acts(&world);
    assert_eq!(named(&did, "frontWindow"), [json!(["frontWindow", 2])]);
    assert_eq!(did.iter().find(|a| a[0] == "frontWindow" || a[0] == "changed"), Some(&json!(["frontWindow", 2])));
    // Its getting in front said late, while that page is on its way: not the one it showed before.
    world.windows.borrow_mut().swap(0, 1);
    input(&s, &world, json!({ "type": "windowFocused", "window": 1 }));
    input(&s, &world, json!({ "type": "library", "request": { "type": "activateTab", "item": "t-a", "windowId": 1 } }));
    assert_eq!(s.core().elsewhere_in(2).as_deref(), Some("private-2"));
    let mut e = let_in(&s, &world);
    e.page = made(44);
    let out = asked(&s, 1, "private.open", json!({ "url": "https://d.example/" }));
    let late = s.input(&json!({ "type": "windowFocused", "window": 2 }));
    e.run(out);
    e.run(late);
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-3"), "{:?}", s.done());
    e.run(asked(&s, 2, "private.close", json!({ "id": "private-3" })));
    gone(&s, &world, "private:chrome#3");
    // By its space's browser, as ever: never the one of the window it opens in.
    let edge = json!({ "name": "Work", "color": "", "order": 1, "browser": "edge", "profile": "p" });
    lib.put("spaces", "sp2", edge);
    lib.put("windows", "1", json!({ "spaceId": "sp2" }));
    let mut e = let_in(&s, &world);
    e.page = made(43);
    e.run(asked(&s, 1, "private.open", json!({ "url": "https://c.example/" })));
    assert_eq!(
        rows(&s, &lib, 2).iter().map(|r| r["browser"].clone()).collect::<Vec<_>>(),
        ["Chrome", "Chrome", "Edge"]
    );
    assert_eq!(state(&s, &lib, 2)["privateWindow"]["browser"], json!("Edge"), "the one in front's");
    // One held that no window came for, and a window opened from another: not its.
    let (s, world, _lib) = self::world("chrome");
    asked(&s, 1, "private.open", json!({ "url": URL }));
    world.now.set(world.now.get() + 6.0);
    opened(&s, &world, 2, Some(1));
    assert!(s.core().privates().is_empty(), "too late");
    asked(&s, 1, "private.open", json!({ "query": "  " }));
    assert!(s.core().privates().is_empty());
}

// ---- whether Margin is let in ----

#[test]
fn not_let_in_the_browsers_own_window_comes_as_one_row_and_its_line_says_how() {
    let (s, world, lib) = world("chrome");
    let look = |lib: &TestLibrary| state(&s, lib, 2)["privateWindow"].clone();
    let mut e = Engine::new(&s, &world);
    e.allowed = json!({ "result": { "allowed": false } });
    e.page = json!({ "result": { "why": "notAllowed" } });
    world.windows.borrow_mut().insert(0, 2);
    // (Asked as its window opens, before its first page: its page can say it at once.)
    let out = s.input(&json!({ "type": "windowOpened", "window": 2, "from": 1, "private": true }));
    assert_eq!(look(&lib), json!({ "access": null, "browser": "Chrome", "notNow": false }), "not known yet");
    e.run(out);
    assert_eq!(e.pages, [("privateAccess".to_string(), json!({}))]);
    assert_eq!(look(&lib)["access"], json!(false));
    for n in 1..=2 {
        e.run(asked(&s, 2, "private.open", json!({ "url": URL })));
        assert_eq!(e.asked.len(), n, "its whole window");
        assert_eq!(e.pages.iter().filter(|(k, _)| k == "privatePage").count(), n, "asked again right before each");
    }
    assert_eq!(e.said.last(), Some(&json!({ "made": true })));
    let row = &rows(&s, &lib, 2)[0];
    assert_eq!((&row["bare"], &row["name"]), (&json!(false), &json!("Private Window")));
    assert!(row.get("url").is_none(), "nothing of its pages is known");
    // It has no page of its own to steer: a new address is a window of its own.
    let count = s.core().privates().len();
    e.run(asked(&s, 2, "navigateTab", json!({ "query": "words" })));
    assert_eq!(s.core().privates().len(), count + 1);
    e.run(asked(&s, 2, "reload", json!({})));
    assert!(steered(&e).is_empty());
    // Its line's button: that browser's switch. Not Now: never again, a setting's word.
    let r = asked(&s, 2, "private.allow", json!({})).reply.unwrap();
    assert_eq!(r, json!({ "route": "answer", "browser": "chrome", "value": { "ok": true, "result": null } }));
    let r = asked(&s, 2, "private.notNow", json!({})).reply.unwrap();
    assert_eq!(
        r,
        json!({ "route": "settings", "kind": "updateSettings", "payload": { "patch": { "privateLookAsked": true } } })
    );
    assert_eq!(look(&lib)["notNow"], json!(true));
    // Let in since: the next is a page of its own.
    e.page = made(41);
    e.run(asked(&s, 2, "private.open", json!({ "url": URL })));
    assert_eq!(look(&lib)["access"], json!(true));
    assert_eq!(rows(&s, &lib, 2).last().map(|r| r["bare"].clone()), Some(json!(true)));
}

#[test]
fn the_word_is_a_copys_not_a_browsers() {
    let (s, world, lib) = private_world("chrome");
    world.profiles.borrow_mut().push("q".into());
    let access = |b: &str, c: &str| s.core().private_access.borrow().get(&(b.into(), c.into())).copied();
    input(&s, &world, json!({ "type": "linked", "browser": "chrome", "profile": "p", "privateAccess": false }));
    input(&s, &world, json!({ "type": "linked", "browser": "chrome", "profile": "q", "privateAccess": true }));
    assert_eq!((access("chrome", "p"), access("chrome", "q")), (Some(false), Some(true)));
    assert_eq!(state(&s, &lib, 2)["privateWindow"]["access"], json!(false), "its own profile's");
    // A hello that doesn't say it: asked, while there's a private window for it to matter to.
    let mut e = let_in(&s, &world);
    e.run(s.input(&json!({ "type": "linked", "browser": "chrome", "profile": "p" })));
    assert_eq!(e.pages[0].0, "privateAccess");
    assert_eq!(access("chrome", "p"), Some(true));
    let (s, world, _lib) = world_and_link();
    let mut e = let_in(&s, &world);
    e.run(s.input(&json!({ "type": "linked", "browser": "chrome", "profile": "p" })));
    assert_eq!(
        e.pages,
        [("privateAccess".to_string(), json!({})), ("privatePages".to_string(), json!({ "keep": [] }))],
        "with none open too: Settings says it"
    );
}

#[test]
fn the_shell_is_told_each_browsers_word_as_it_changes() {
    let (s, world, _lib) = world("chrome");
    world.profiles.borrow_mut().push("q".into());
    let linked = |copy: &str, said: Option<bool>| {
        let seen =
            input(&s, &world, json!({ "type": "linked", "browser": "chrome", "profile": copy, "privateAccess": said }));
        let told = seen.into_iter().filter_map(|c| match c {
            Command::Waker { op, args } if op == "privateAccess" => Some(Value::Object(args)),
            _ => None,
        });
        told.collect::<Vec<_>>()
    };
    let says = |allowed: bool| vec![json!({ "browser": "chrome", "allowed": allowed })];
    assert_eq!(linked("p", Some(false)), says(false));
    assert!(linked("p", Some(false)).is_empty(), "the same again");
    // One profile's copy let in is enough: the line would tell them to do what they've done.
    assert_eq!(linked("q", Some(true)), says(true));
    // (Its hello didn't say it: asked, `let_in` says yes.)
    assert_eq!(linked("p", None), says(true));
    assert_eq!(linked("q", Some(false)), says(true));
    assert_eq!(linked("p", Some(false)), says(false), "taken away again");
}

fn world_and_link() -> (Session, Rc<World>, Rc<TestLibrary>) {
    world("chrome")
}

#[test]
fn safaris_copy_is_asked_as_the_others_and_its_menu_only_where_it_gives_none() {
    use crate::session::outside::SafariRun;
    let run = SafariRun { pid: 20, hosting: true, hosted: false };
    let (s, world, lib) = world("safari");
    world.safari_run.set(Some(run));
    opened(&s, &world, 2, Some(1));
    let mut e = let_in(&s, &world);
    e.run(asked(&s, 2, "private.open", json!({ "url": URL })));
    let place = json!({ "left": 260.0, "top": 40.0, "width": 1244.0, "height": 933.0 });
    assert_eq!(e.said, [json!({ "bare": true, "window": place })]);
    assert_eq!(rows(&s, &lib, 2)[0]["bare"], json!(true));
    // Let in, and Safari gave no private window: its own menu, which says why if there's one. Not asked again.
    let (s, world, _lib) = self::world("safari");
    world.safari_run.set(Some(run));
    opened(&s, &world, 2, Some(1));
    let mut e = let_in(&s, &world);
    e.page = json!({ "result": { "why": "off" } });
    for _ in 0..2 {
        e.run(asked(&s, 2, "private.open", json!({ "url": URL })));
        assert_eq!(e.said.last(), Some(&json!({ "menu": true, "address": URL })));
    }
    assert_eq!(e.pages.iter().filter(|(k, _)| k == "privatePage").count(), 1);
    // No copy linked: the menu, nobody asked.
    let (s, world, _lib) = self::world("safari");
    world.safari_run.set(Some(run));
    world.profiles.borrow_mut().clear();
    opened(&s, &world, 2, Some(1));
    let mut e = let_in(&s, &world);
    e.run(asked(&s, 2, "private.open", json!({ "url": URL })));
    assert_eq!((e.said.last(), e.pages.len()), (Some(&json!({ "menu": true, "address": URL })), 0));
}

/// The waits' own clock: a private page asked of `browser`, whose copy links `after` s on (None: never). What the engine is
/// told, and when.
fn just_started(browser: &str, extension: &str, after: Option<f64>) -> (Value, f64, usize) {
    use crate::session::outside::SafariRun;
    let (s, world, _lib) = world(browser);
    world.safari_run.set(Some(SafariRun { pid: 20, hosting: true, hosted: false }));
    world.profiles.borrow_mut().clear();
    let facts = json!({ "id": browser, "installed": true, "extension": extension });
    *world.settings.borrow_mut() = json!({ "browserSetup": { "browsers": [facts] } });
    opened(&s, &world, 2, Some(1));
    let out = asked(&s, 2, "private.open", json!({ "url": URL }));
    let (_, held) = pump_holding(&s, &world, out, 0, &mut unsaid);
    assert_eq!(held.len(), 1, "the engine's open");
    let from = world.now.get();
    let bounds = json!({ "x": 260.0, "y": 40.0, "width": 1244.0, "height": 933.0 });
    let args = json!({ "host": s.core().privates()[0].1, "bounds": bounds });
    let mut out = s.input(&json!({ "type": "call", "id": 9, "flow": "privateWindow", "args": args }));
    let (mut e, mut linked) = (let_in(&s, &world), false);
    loop {
        let (seen, _) = pump_holding(&s, &world, out, 1, &mut |c| match c {
            Command::Engine { op, .. } if op == "open" => None,
            c => Some(e.answer(c)),
        });
        if let (Some(said), _) = told(&seen) {
            let pages = e.pages.iter().filter(|(k, _)| k == "privatePage").count();
            return (said, world.now.get() - from, pages);
        }
        assert!(world.now.get() < from + 60.0, "{:?}", s.done());
        out = s.tick(0.0);
        if after.is_some_and(|a| !linked && world.now.get() >= from + a) {
            linked = true;
            world.profiles.borrow_mut().push("p".into());
            out = s.input(&json!({ "type": "linked", "browser": browser, "profile": "p", "privateAccess": true }));
        }
    }
}

#[test]
fn a_browser_only_just_started_has_its_copy_waited_for() {
    for browser in ["safari", "firefox"] {
        // Its copy links some seconds after the browser came: a page of its own, as in the others.
        let (said, waited, pages) = just_started(browser, "on", Some(4.0));
        assert_eq!((&said["bare"], said.get("menu"), pages), (&json!(true), None, 1), "{browser}: {said}");
        assert!((4.0..5.0).contains(&waited), "{browser}: {waited}");
        // It never does: its browser's own menu after a while.
        let (said, waited, pages) = just_started(browser, "on", None);
        assert_eq!((said, pages), (json!({ "menu": true, "address": URL }), 0), "{browser}");
        assert!((8.0..12.0).contains(&waited), "{browser}: {waited}");
        // Margin's extension isn't known to be on there: none is expected, and the menu at once.
        let (said, waited, _) = just_started(browser, if browser == "safari" { "off" } else { "unknown" }, None);
        assert_eq!(said["menu"], json!(true));
        assert!(waited < 0.5, "{browser}: {waited}");
    }
}

#[test]
fn closed_while_its_copy_is_waited_for_nothing_is_asked_of_its_browser() {
    let (s, world, _lib) = world("safari");
    world.safari_run.set(Some(crate::session::outside::SafariRun { pid: 20, hosting: true, hosted: false }));
    world.profiles.borrow_mut().clear();
    *world.settings.borrow_mut() = json!({ "browserSetup": { "browsers": [{ "id": "safari", "extension": "on" }] } });
    opened(&s, &world, 2, Some(1));
    pump_holding(&s, &world, asked(&s, 2, "private.open", json!({ "url": URL })), 0, &mut unsaid);
    let bounds = json!({ "x": 260.0, "y": 40.0, "width": 1244.0, "height": 933.0 });
    let args = json!({ "host": "private:safari#1", "bounds": bounds });
    let out = s.input(&json!({ "type": "call", "id": 9, "flow": "privateWindow", "args": args }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut unsaid);
    assert_eq!(told(&seen).0, None, "waited for");
    let (seen, _) =
        pump_holding(&s, &world, asked(&s, 2, "private.close", json!({ "id": "private-1" })), 0, &mut unsaid);
    assert_eq!(told(&seen).0, Some(Value::Null), "no longer wanted: neither its menu nor a page");
}

// ---- its copy goes ----

#[test]
fn its_copy_gone_its_pages_words_are_dropped_at_once_and_its_card_closes_it() {
    let (s, world, lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    says(&s, &world, page(&one, URL, "Secret"));
    says(&s, &world, page(&two, "https://b.example/", "Second"));
    acts(&world);
    world.profiles.borrow_mut().clear();
    // At once, before anything else runs.
    let out = s.input(&json!({ "type": "linked", "profile": "p" }));
    let text = s.state_text(&lib.lib, "", Some(2));
    assert!(
        !text.contains("Secret")
            && !text.contains("secret.example")
            && !text.contains("b.example")
            && !text.contains("Second"),
        "{text}"
    );
    assert!(rows(&s, &lib, 2).iter().all(|r| r["lost"] == json!(true) && r["name"] == json!("Private Window")));
    assert!(cards(&world).is_empty(), "a browser starts its extensions again as it likes: a while first");
    let mut e = let_in(&s, &world);
    e.run(out);
    assert_eq!(cards(&world), [json!(["setFailed", 2, "Chrome", "com.google.Chrome", why::LOST])]);
    // Nothing's asked of it, nothing shown of it. Its card's Close: its window's own close.
    e.run(asked(&s, 2, "reload", json!({})));
    assert!(steered(&e).is_empty());
    let seen = e.run(asked(&s, 2, "private.dismiss", json!({})));
    let close = Command::Engine { op: EngineOp::Close, args: object(json!({ "host": "private:chrome#2" })) };
    assert!(seen.contains(&close), "{seen:?}");
    gone(&s, &world, "private:chrome#2");
    assert_eq!(s.core().privates().len(), 1);
    assert_eq!(s.core().front_in(2).as_deref(), Some(one.as_str()), "the other one's card now");
    assert_eq!(cards(&world).len(), 1);
}

#[test]
fn back_with_its_pages_it_says_them_again_and_the_rest_are_closed() {
    let (s, world, lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    let gone_down = |s: &Session, world: &World| {
        world.profiles.borrow_mut().clear();
        input(s, world, json!({ "type": "linked", "profile": "p" }));
        world.profiles.borrow_mut().push("p".into());
    };
    gone_down(&s, &world);
    assert_eq!(s.core().card_item(2).as_deref(), Some(two.as_str()), "{:?}", s.done());
    let mut e = let_in(&s, &world);
    e.run(s.input(&json!({ "type": "linked", "browser": "chrome", "profile": "p", "privateAccess": true })));
    assert_eq!(e.pages, [("privatePages".to_string(), json!({ "keep": [one, two] }))]);
    assert_eq!((s.core().card_item(2), s.core().shown_in(2).as_deref()), (None, Some(two.as_str())), "{:?}", s.done());
    says(&s, &world, page(&one, URL, "Again"));
    let r = rows(&s, &lib, 2);
    assert_eq!((&r[0]["title"], r[0].get("lost"), r[1].get("lost")), (&json!("Again"), None, None));
    // One it no longer has: lost, with its card.
    gone_down(&s, &world);
    let mut e = let_in(&s, &world);
    let first = one.clone();
    let out = s.input(&json!({ "type": "linked", "browser": "chrome", "profile": "p", "privateAccess": true }));
    pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "privatePages" => json!({ "result": { "ids": [first] } }),
        c => e.answer(c),
    });
    assert_eq!(rows(&s, &lib, 2)[1]["lost"], json!(true));
    assert_eq!(rows(&s, &lib, 2)[0].get("lost"), None);
    // Its leave taken away while its pages are open: the same, and it's back once it's given again.
    input(&s, &world, json!({ "type": "linked", "browser": "chrome", "profile": "p", "privateAccess": false }));
    assert!(rows(&s, &lib, 2).iter().all(|r| r["lost"] == json!(true) && r.get("title").is_none()));
    says(&s, &world, page(&one, URL, "Not let in"));
    assert!(rows(&s, &lib, 2)[0].get("title").is_none(), "nothing's taken of it while it isn't let in");
    input(&s, &world, json!({ "type": "linked", "browser": "chrome", "profile": "p", "privateAccess": true }));
    says(&s, &world, page(&one, URL, "Let in"));
    assert_eq!(rows(&s, &lib, 2)[0]["title"], json!("Let in"));
}

// ---- late, twice, closed meanwhile ----

/// A page asked for in window 2, the engine at it and its copy too: neither says anything yet. Its id, and the copy's ask.
fn on_its_way(s: &Session, world: &World) -> (String, u64) {
    let out = asked(s, 2, "private.open", json!({ "url": URL }));
    let id = out.reply.as_ref().and_then(|r| r["value"]["result"].as_str()).unwrap().to_string();
    let (_, held) = pump_holding(s, world, out, 0, &mut unsaid);
    assert_eq!(held.len(), 1, "the engine's open");
    let host = s.core().privates()[0].1.clone();
    let bounds = json!({ "x": 260.0, "y": 40.0, "width": 1244.0, "height": 933.0 });
    let args = json!({ "host": host, "bounds": bounds });
    let out = s.input(&json!({ "type": "call", "id": 9, "flow": "privateWindow", "args": args }));
    let (_, held) = pump_holding(s, world, out, 0, &mut unsaid);
    let [(ask, Command::Ask { kind, payload, .. })] = &held[..] else { panic!("asked of the copy: {held:?}") };
    assert_eq!((kind.as_str(), &payload["id"]), ("privatePage", &json!(id)));
    (id, *ask)
}

/// The engine and the copy at work: what they were asked, not answered.
fn unsaid(c: &Command) -> Option<Value> {
    match c {
        Command::Engine { op, .. } if op == "open" => None,
        Command::Ask { kind, .. } if kind == "privatePage" => None,
        c => Some(usual(c)),
    }
}

/// What the core told the engine's ask, and what it asked of the copy about the page.
fn told(seen: &[Command]) -> (Option<Value>, Vec<Value>) {
    let reply = seen.iter().find_map(|c| match c {
        Command::Reply { value, .. } => Some(value.clone()),
        _ => None,
    });
    let acts = seen.iter().filter_map(|c| match c {
        Command::Ask { kind, payload, .. } if kind == "privateAct" => Some(Value::Object(payload.clone())),
        _ => None,
    });
    (reply, acts.collect())
}

#[test]
fn closed_while_its_page_is_on_its_way_that_page_is_closed_as_it_comes() {
    for whole_window in [false, true] {
        let (s, world, _lib) = private_world("chrome");
        let (id, ask) = on_its_way(&s, &world);
        let out = if whole_window {
            world.windows.borrow_mut().retain(|w| *w != 2);
            s.input(&json!({ "type": "windowClosed", "window": 2, "quitting": false }))
        } else {
            asked(&s, 2, "private.close", json!({ "id": id }))
        };
        assert!(s.core().privates().is_empty(), "its row at once");
        let (seen, _) = pump_holding(&s, &world, out, 0, &mut unsaid);
        let (reply, acts) = told(&seen);
        assert_eq!(reply.map(|t| t["unknown"].clone()), Some(json!(true)), "the platform finds it and closes it");
        assert_eq!(acts, [json!({ "id": id, "do": "close" })]);
        // Its answer after all, and once more: no task waits for it.
        for _ in 0..2 {
            let (seen, _) = pump_holding(&s, &world, s.answer(ask, made(41)), 0, &mut unsaid);
            assert!(seen.is_empty(), "{:?}", kinds(&seen));
        }
        assert!(s.core().privates().is_empty());
    }
}

#[test]
fn an_answer_that_comes_with_the_close_leaves_nothing_open() {
    // (Both in one turn: the page's window made and said, and its row closed, before the core looked at either.)
    let (s, world, lib) = private_world("chrome");
    let (id, ask) = on_its_way(&s, &world);
    let answered = s.answer(ask, made(41));
    let closed = asked(&s, 2, "private.close", json!({ "id": id }));
    let mut seen = Vec::new();
    for out in [answered, closed] {
        seen.extend(pump_holding(&s, &world, out, 0, &mut unsaid).0);
    }
    let (reply, _) = told(&seen);
    assert!(reply.is_some());
    assert!(s.core().privates().is_empty() && state(&s, &lib, 2).get("private").is_none());
}

#[test]
fn an_answer_that_never_comes_is_given_up_and_its_page_closed() {
    let (s, world, _lib) = private_world("chrome");
    let (id, ask) = on_its_way(&s, &world);
    let from = world.now.get();
    let (mut out, mut seen) = (s.tick(0.0), Vec::new());
    while told(&seen).0.is_none() && world.now.get() < from + 60.0 {
        seen.extend(pump_holding(&s, &world, out, 1, &mut unsaid).0);
        out = s.tick(0.0);
    }
    let (reply, acts) = told(&seen);
    assert_eq!(reply.map(|t| t["unknown"].clone()), Some(json!(true)));
    assert_eq!(acts, [json!({ "id": id, "do": "close" })]);
    let waited = world.now.get() - from;
    assert!((10.0..15.0).contains(&waited), "{waited}");
    assert!(pump_holding(&s, &world, s.answer(ask, made(41)), 0, &mut unsaid).0.is_empty());
    assert!(!s.core().private(&id).unwrap().bare);
}

#[test]
fn what_went_wrong_is_its_card_and_try_again_asks_anew() {
    // Made perhaps, by the copy's own word.
    let (s, world, _lib) = private_world("chrome");
    let mut e = let_in(&s, &world);
    e.page = json!({ "result": { "unknown": true } });
    e.run(asked(&s, 2, "private.open", json!({ "url": URL })));
    assert_eq!((&e.said[0]["bare"], &e.said[0]["unknown"]), (&json!(true), &json!(true)));
    assert_eq!(cards(&world), [json!(["setFailed", 2, "Chrome", "com.google.Chrome", why::NONE])]);
    assert!(e.asked.is_empty(), "never a whole window in its place");
    // Try Again: asked anew, at the same address.
    e.page = made(41);
    e.run(asked(&s, 2, "failed.retry", json!({})));
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-1"), "{:?}", s.done());
    let last = e.pages.iter().rev().find(|(k, _)| k == "privatePage").unwrap();
    assert_eq!(last.1["url"], json!(URL));
    // The other reasons: their cards, as a whole window's.
    for (why, card) in [("off", why::OFF), ("address", why::ADDRESS), ("failed", why::NONE), ("else", why::NONE)] {
        let (s, world, _lib) = private_world("chrome");
        let mut e = let_in(&s, &world);
        e.page = json!({ "result": { "why": why } });
        e.run(asked(&s, 2, "private.open", json!({ "url": URL })));
        assert_eq!(cards(&world).last().map(|c| c[4].clone()), Some(json!(card)), "{why}");
        assert!(e.asked.is_empty(), "{why}: no other window");
    }
    // Made by its word, and not found on the screen: its card, and its copy closes it.
    let (s, world, _lib) = private_world("chrome");
    let mut e = let_in(&s, &world);
    e.came = false;
    e.run(asked(&s, 2, "private.open", json!({ "url": URL })));
    assert_eq!(cards(&world).len(), 1);
    assert_eq!(steered(&e), [json!({ "id": "private-1", "do": "close" })]);
}

// ---- pages that open pages, close, refuse to ----

#[test]
fn a_page_it_opens_is_a_row_after_it_moved_into_a_window_of_its_own() {
    let (s, world, lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    let from = |id: &str| json!({ "type": "privateOpened", "from": id, "tabId": 77, "url": "https://child.example/" });
    // From one that isn't in view: left as its browser's.
    says(&s, &world, from(&one));
    assert_eq!(s.core().privates().len(), 2);
    let mut e = let_in(&s, &world);
    e.run(asked(&s, 2, "private.show", json!({ "id": one })));
    e.page = made(77);
    let out = s.copy_message("chrome", "p", None, from(&one).to_string().as_bytes());
    // (Said twice: one row.)
    let again = s.copy_message("chrome", "p", None, from(&one).to_string().as_bytes());
    e.run(out);
    e.run(again);
    let ids: Vec<Value> = rows(&s, &lib, 2).iter().map(|r| r["id"].clone()).collect();
    assert_eq!(ids, [json!(one), json!("private-3"), json!(two)], "right after it");
    let its: Vec<&(String, Value)> = e.pages.iter().filter(|(k, _)| k == "privatePage").collect();
    assert_eq!(its.len(), 1);
    assert_eq!(
        (&its[0].1["tabId"], its[0].1.get("url")),
        (&json!(77), None),
        "that tab, never a new page at its address"
    );
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-3"), "{:?}", s.done());
    // Its tab gone before it could be moved: said, and tried again at its address.
    let mut e = let_in(&s, &world);
    e.page = json!({ "result": { "why": "failed" } });
    let more = json!({ "type": "privateOpened", "from": "private-3", "tabId": 78, "url": "https://child.example/2" });
    e.run(s.copy_message("chrome", "p", None, more.to_string().as_bytes()));
    assert_eq!(cards(&world).last().map(|c| c[4].clone()), Some(json!(why::NONE)));
    e.page = made(79);
    e.run(asked(&s, 2, "failed.retry", json!({})));
    let last = e.pages.iter().rev().find(|(k, _)| k == "privatePage").unwrap();
    assert_eq!((last.1.get("tabId"), &last.1["url"]), (None, &json!("https://child.example/2")));
}

// (Safari never says which page opened a tab: a link there is told of before it opens.)
#[test]
fn a_link_it_says_it_opens_is_a_new_page_at_that_address_one_behind_only_a_row() {
    let (s, world, lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    let link = |id: &str, more: Value| {
        let mut m = json!({ "type": "privateOpened", "from": id, "url": "https://child.example/" });
        m.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        m
    };
    let mut e = let_in(&s, &world);
    e.page = made(43);
    e.run(s.copy_message(
        "chrome",
        "p",
        None,
        link(&two, json!({ "url": "javascript:alert(1)" })).to_string().as_bytes(),
    ));
    assert_eq!(s.core().privates().len(), 2, "a web address alone");
    e.run(s.copy_message("chrome", "p", None, link(&two, json!({})).to_string().as_bytes()));
    let its: Vec<Value> = e.pages.iter().filter(|(k, _)| k == "privatePage").map(|(_, p)| p.clone()).collect();
    assert_eq!((its.len(), &its[0]["url"], its[0].get("tabId")), (1, &json!("https://child.example/"), None));
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-3"), "{:?}", s.done());
    // Behind (⌘ held): the page in view stays so, its row there and no window asked for; picked, it opens.
    let mut e = let_in(&s, &world);
    e.page = made(44);
    let behind = link("private-3", json!({ "url": "https://behind.example/", "behind": true }));
    e.run(s.copy_message("chrome", "p", None, behind.to_string().as_bytes()));
    assert!(e.pages.is_empty(), "{:?}", e.pages);
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-3"));
    let row = rows(&s, &lib, 2)[3].clone();
    assert_eq!((&row["id"], &row["name"], row.get("loading")), (&json!("private-4"), &json!("behind.example"), None));
    assert_eq!(rows(&s, &lib, 2)[0]["id"], json!(one));
    e.run(asked(&s, 2, "private.show", json!({ "id": "private-4" })));
    let last = e.pages.iter().rev().find(|(k, _)| k == "privatePage").unwrap();
    assert_eq!(last.1["url"], json!("https://behind.example/"));
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-4"), "{:?}", s.done());
}

#[test]
fn its_last_page_closed_the_window_stays_with_nothing_in_it() {
    let (s, world, lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    // ⌘W: the one in front, its row there until its window is gone.
    let mut e = let_in(&s, &world);
    assert_eq!(kinds(&e.run(asked(&s, 2, "closeTab", json!({})))), ["engine close"]);
    assert_eq!(s.core().privates().len(), 2);
    gone(&s, &world, "private:chrome#2");
    assert_eq!(s.core().shown_in(2).as_deref(), Some(one.as_str()), "{:?}", s.done());
    // Its tab gone by its copy's word: the same, its window closed if it's there still.
    let out = s.copy_message("chrome", "p", None, json!({ "type": "privateGone", "id": one }).to_string().as_bytes());
    let mut e = let_in(&s, &world);
    assert!(kinds(&e.run(out)).contains(&"engine close".to_string()));
    gone(&s, &world, "private:chrome#1");
    assert!(s.core().privates().is_empty());
    assert_eq!((s.core().shown_in(2), s.core().requested_in(2), s.core().card_item(2)), (None, None, None));
    assert!(s.is_private_window(2) && world.windows.borrow().contains(&2));
    assert!(state(&s, &lib, 2).get("private").is_none());
    assert_eq!(s.core().shown_in(1), None, "nothing's picked in the normal one for it");
    // Another opens in it as the first did.
    open(&s, &world, 2, URL, 43);
    let _ = two;
}

#[test]
fn a_page_that_asks_before_it_closes_comes_in_front_and_the_window_stays() {
    let (s, world, _lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    // (The window's close: each of its pages asked to close; the first asks "Leave page?" and stays.)
    let mut e = let_in(&s, &world);
    e.run(asked(&s, 2, "private.close", json!({ "id": one })));
    e.run(asked(&s, 2, "private.close", json!({ "id": two })));
    gone(&s, &world, "private:chrome#2");
    e.run(asked(&s, 2, "private.show", json!({ "id": one })));
    assert_eq!(s.core().shown_in(2).as_deref(), Some(one.as_str()));
    assert!(s.core().private(&one).is_some_and(|p| !p.closing), "one that stays is a page like any");
    // The same of one whose copy is gone: shown to be answered, its card not over it.
    world.profiles.borrow_mut().clear();
    input(&s, &world, json!({ "type": "linked", "profile": "p" }));
    assert_eq!(s.core().card_item(2).as_deref(), Some(one.as_str()));
    e.run(asked(&s, 2, "private.close", json!({ "id": one })));
    e.run(asked(&s, 2, "private.show", json!({ "id": one })));
    assert_eq!((s.core().card_item(2), s.core().shown_in(2).as_deref()), (None, Some(one.as_str())), "{:?}", s.done());
}

#[test]
fn its_browser_quitting_takes_its_pages_and_margins_quit_asks_nothing_more() {
    let (s, world, _lib) = private_world("chrome");
    open(&s, &world, 2, URL, 41);
    open(&s, &world, 2, "https://b.example/", 42);
    acts(&world);
    let hosts: Vec<String> = world.hosted.borrow().iter().filter(|h| h.starts_with("private:")).cloned().collect();
    world.hosted.borrow_mut().retain(|h| !h.starts_with("private:"));
    *world.shown.borrow_mut() = None;
    let outs: Vec<Out> =
        hosts.iter().map(|h| s.input(&json!({ "type": "hostEvent", "kind": "quitByUser", "host": h }))).collect();
    let mut e = let_in(&s, &world);
    let mut seen = Vec::new();
    for out in outs {
        seen.extend(e.run(out));
    }
    assert!(s.core().privates().is_empty(), "{:?}", s.done());
    assert!(!kinds(&seen).contains(&"engine open".to_string()), "never opened again by itself");
    assert_eq!((s.core().shown_in(2), s.core().requested_in(2)), (None, None));
    // Margin quits with one open: its window closes with nothing asked of anyone for it, nothing written.
    open(&s, &world, 2, URL, 43);
    acts(&world);
    input(&s, &world, json!({ "type": "quitting" }));
    let seen = closed(&s, &world, 2, true);
    assert!(!kinds(&seen).iter().any(|k| k == "engine open" || k.starts_with("ask ")), "{:?}", kinds(&seen));
    assert!(s.core().privates().is_empty() && performed(&world).is_empty());
    assert_eq!(s.core().last_closed.get(), None);
}

#[test]
fn a_page_whose_window_went_by_itself_is_followed_no_more() {
    // (Its tab moved into a window of the person's: gone from the screen, not from its browser.)
    let (s, world, _lib) = private_world("chrome");
    let one = open(&s, &world, 2, URL, 41);
    let two = open(&s, &world, 2, "https://b.example/", 42);
    let acts_of = |seen: &[Command]| told(seen).1;
    let seen = gone(&s, &world, "private:chrome#1");
    assert_eq!(acts_of(&seen), [json!({ "id": one, "do": "forget" })], "told to forget it, never to close it");
    // One Margin closed: its copy sees that one go.
    let mut e = let_in(&s, &world);
    e.run(asked(&s, 2, "private.close", json!({ "id": two })));
    assert!(acts_of(&gone(&s, &world, "private:chrome#2")).is_empty());
}

#[test]
fn a_cards_settings_open_in_a_normal_window_or_a_new_one() {
    let (s, world, _lib) = private_world("chrome");
    acts(&world);
    let out = asked(&s, 2, "openLauncher", json!({ "settings": true }));
    assert_eq!(out.reply.as_ref().unwrap()["route"], json!("none"));
    assert_eq!(named(&acts(&world), "frontWindow"), [json!(["frontWindow", 1])], "the normal one there is");
    closed(&s, &world, 1, false);
    let r = asked(&s, 2, "openLauncher", json!({ "settings": true })).reply.unwrap();
    assert_eq!(r, json!({ "route": "newWindow", "window": null, "settings": true }), "a new one, for its settings");
}

#[test]
fn closed_the_window_closes_every_page_of_its_own_and_no_others() {
    let (s, world, _lib) = private_world("chrome");
    open(&s, &world, 2, URL, 41);
    opened(&s, &world, 3, Some(2));
    let other = open(&s, &world, 3, "https://b.example/", 42);
    let seen = closed(&s, &world, 2, false);
    let hosts: Vec<Value> = seen
        .iter()
        .filter_map(|c| match c {
            Command::Engine { op, args } if *op == EngineOp::Close => Some(args["host"].clone()),
            _ => None,
        })
        .collect();
    assert_eq!(hosts, [json!("private:chrome#1")]);
    assert_eq!(s.core().privates().iter().map(|p| p.0.clone()).collect::<Vec<_>>(), [other]);
    assert_eq!(s.core().shown_in(3).as_deref(), Some("private-2"));
}
