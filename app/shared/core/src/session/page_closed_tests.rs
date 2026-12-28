//! A page that closes itself (page_closed.rs) through the re-entrant test adapter: a Safari tab by its copy's word, another
//! browser's own window by the engine's, never as that browser quits. (Ids as the library's own, `t-…`: its rules see no other.)

use super::requests_tests::{kinds, pump, space, usual};
use super::*;

/// Window 1 of space `sp`: `t-a`, `t-b` pages of `browser`, `t-b` opened from `t-a` and shown, `t-n` an app used in between.
fn world(browser: &str) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    let own = if browser == "safari" { json!([]) } else { json!([browser]) };
    let options = json!({ "browsers": ["safari", browser], "itemWindows": own, "anyBrowserProfile": true });
    s.input(&json!({ "type": "options", "options": options }));
    world.profiles.borrow_mut().push("p".into());
    space(&lib, "sp", 1);
    let page = json!({ "kind": "web", "browser": browser, "profile": "p" });
    let app = json!({ "kind": "app", "bundleId": "com.n", "name": "N" });
    for (id, target, used, opener) in [("t-a", &page, 1, None), ("t-n", &app, 5, None), ("t-b", &page, 9, Some("t-a"))]
    {
        let mut v = json!({ "spaceId": "sp", "target": target, "url": format!("https://{id}.example/"), "title": id, "order": used, "lastUsed": used });
        if let Some(o) = opener {
            v["openerId"] = json!(o);
        }
        lib.put("tabs", id, v);
    }
    let host = |i: &str| if browser == "safari" { "safari:p".to_string() } else { format!("{browser}:p@{i}") };
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "t-b"]] }, "safariTabs": { "put": [["t-a", 500], ["t-b", 501]] },
                "open": { "put": [["t-a", host("t-a"), "p"], ["t-b", host("t-b"), "p"]] } }),
    );
    if browser == "safari" {
        set(&s, json!({ "safariWindows": { "put": [["p", "main", 90]] } }));
        world.hosted.borrow_mut().push("safari:p".into());
    } else {
        s.core().edit(Field::SafariWindows, |st| {
            st.web_browsers.insert("p".into(), browser.into());
            st.item_windows.insert("t-a".into(), ("p".into(), 91));
            st.item_windows.insert("t-b".into(), ("p".into(), 92));
        });
        world.hosted.borrow_mut().extend([host("t-a"), host("t-b")]);
    }
    *world.shown.borrow_mut() = Some(host("t-b"));
    (s, world, lib)
}

fn archived(lib: &TestLibrary) -> Vec<String> {
    let mut urls: Vec<String> =
        lib.collection("archive").values().filter_map(|a| a["url"].as_str().map(str::to_string)).collect();
    urls.sort();
    urls
}

/// The engine's open of a page's own window, and the windows its copy has left.
fn answers(left: Option<Vec<i64>>) -> impl FnMut(&Command) -> Value {
    move |c| match c {
        Command::Ask { kind, .. } if kind == "hostWindows" => match &left {
            Some(w) => {
                json!({ "result": { "windows": w.iter().map(|id| json!({ "windowId": id, "urls": [] })).collect::<Vec<_>>() } })
            }
            None => json!({ "error": "not linked" }),
        },
        Command::Engine { op, args } if op == "open" && args["target"]["item"].is_string() => {
            let t = &args["target"];
            let text = |k: &str| t[k].as_str().unwrap_or("").to_string();
            json!({ "shown": format!("{}:{}@{}", text("kind"), text("profile"), text("item")), "placed": true })
        }
        Command::Engine { op, args } if op == "setLayout" => {
            let extras = args["extras"].as_array().into_iter().flatten().map(|e| &e["target"]);
            let id = |t: &Value| match t["kind"].as_str() {
                Some("app") => format!("app:{}", t["bundle"].as_str().unwrap_or("")),
                kind => format!(
                    "{}:{}@{}",
                    kind.unwrap_or(""),
                    t["profile"].as_str().unwrap_or(""),
                    t["item"].as_str().unwrap_or("")
                ),
            };
            let row = |t: &Value| json!([id(t), { "shown": id(t), "placed": true }, "shown"]);
            json!({ "results": std::iter::once(&args["main"]).chain(extras).map(row).collect::<Vec<_>>() })
        }
        c => usual(c),
    }
}

fn goes(s: &Session, world: &World, kind: &str, host: &str, left: Option<Vec<i64>>) -> Vec<Command> {
    world.hosted.borrow_mut().retain(|h| h != host);
    // (A split's others stay, one of them the one shown: HostEngine `gone`.)
    let others = s.core().layout_of(1).map(|l| l.items().filter_map(|i| s.core().host_of(i)).collect::<Vec<_>>());
    *world.shown.borrow_mut() = others.unwrap_or_default().into_iter().find(|h| h != host);
    let out = s.input(&json!({ "type": "hostEvent", "kind": kind, "host": host }));
    pump(s, world, out, &mut answers(left))
}

#[test]
fn a_safari_page_that_closes_itself_takes_its_row_with_it_and_its_opener_is_back() {
    let (s, world, lib) = world("safari");
    let closed = |window: i64, tab: i64, item: &str| {
        let m = json!({ "type": "hostTabClosed", "itemId": item, "tabId": tab });
        let out = s.copy_message("safari", "p", Some(window), m.to_string().as_bytes());
        pump(&s, &world, out, &mut usual)
    };
    // The person's own window, a tab that isn't the item's any more, no item of Margin's: nothing.
    assert!(closed(95, 501, "t-b").is_empty() && closed(90, 777, "t-b").is_empty() && closed(90, 501, "x").is_empty());
    assert!(lib.item("tabs", "t-b").is_some());
    let seen = closed(90, 501, "t-b");
    assert!(kinds(&seen).contains(&"ask hostShow".to_string()), "{:?}", kinds(&seen));
    // (Its opener, though the app was used since.)
    assert_eq!(s.core().shown_in(1).as_deref(), Some("t-a"), "{:?}", s.done());
    assert!(lib.item("tabs", "t-b").is_none());
    assert_eq!(archived(&lib), ["https://t-b.example/"], "opened again from there");
    // One not shown: its row alone.
    let (s2, w2, lib2) = self::world("safari");
    set(&s2, json!({ "shown": { "put": [[1, "t-a"]] } }));
    let m = json!({ "type": "hostTabClosed", "itemId": "t-b", "tabId": 501 }).to_string();
    pump(&s2, &w2, s2.copy_message("safari", "p", Some(90), m.as_bytes()), &mut usual);
    assert_eq!((s2.core().shown_in(1).as_deref(), lib2.item("tabs", "t-b").is_none()), (Some("t-a"), true));
}

#[test]
fn a_page_with_a_window_of_its_own_closes_its_row_once_its_copy_says_only_that_window_went() {
    for browser in ["chrome", "edge", "brave", "firefox"] {
        let (s, world, lib) = world(browser);
        let seen = goes(&s, &world, "windowClosed", &format!("{browser}:p@t-b"), Some(vec![91]));
        assert_eq!(kinds(&seen).first().map(String::as_str), Some("ask hostWindows"), "{browser}");
        assert_eq!(s.core().shown_in(1).as_deref(), Some("t-a"), "{browser}: {:?}", s.done());
        assert!(lib.item("tabs", "t-b").is_none() && lib.item("tabs", "t-a").is_some(), "{browser}");
        assert_eq!(archived(&lib), ["https://t-b.example/"], "{browser}");
        // (Never the launcher in between: Margin's window hosts all the while.)
        let off = |a: &Value| a[0] == json!("setHosting") && a[2] == json!(false);
        assert!(!world.acts.borrow().iter().any(off), "{browser}");
    }
    // Its last window: asked once more, a second on, whether the browser is still there.
    let (s, world, lib) = world("chrome");
    set(&s, json!({ "open": { "del": ["t-a"] } }));
    let seen = goes(&s, &world, "windowClosed", "chrome:p@t-b", Some(vec![]));
    let asked = kinds(&seen).iter().filter(|k| *k == "ask hostWindows").count();
    assert_eq!((asked, lib.item("tabs", "t-b").is_none()), (2, true));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("t-n"), "no opener open: what's next after any close");
}

#[test]
fn a_browser_that_quits_or_a_window_still_there_keeps_the_row() {
    // Its windows go one by one before it does: its copy says nothing more. Its window there after all. The app's own word.
    for (kind, left) in
        [("windowClosed", None), ("windowClosed", Some(vec![91, 92])), ("quitByUser", None), ("closed", None)]
    {
        let (s, world, lib) = world("chrome");
        goes(&s, &world, kind, "chrome:p@t-b", left.clone());
        assert!(lib.item("tabs", "t-b").is_some() && archived(&lib).is_empty(), "{kind} {left:?}");
        assert_eq!((s.core().open_item("t-b"), s.core().requested_in(1)), (None, None), "{kind} {left:?}");
        assert_eq!(s.core().hosting(), None, "{kind} {left:?}: the empty page");
    }
    // Picked again meanwhile, or another: left to that.
    let (s, world, lib) = world("chrome");
    world.hosted.borrow_mut().retain(|h| h != "chrome:p@t-b");
    let out = s.input(&json!({ "type": "hostEvent", "kind": "windowClosed", "host": "chrome:p@t-b" }));
    s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "t-n", "windowId": 1 } }));
    pump(&s, &world, out, &mut answers(Some(vec![91])));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("t-n"));
    assert!(lib.item("tabs", "t-b").is_none(), "its row goes all the same");
}

#[test]
fn a_pane_that_closes_itself_leaves_its_split_only() {
    let (s, world, lib) = world("chrome");
    lib.put("splits", "sp1", json!({ "spaceId": "sp", "panes": ["t-a", "t-b", "t-n"], "ratios": [0.4, 0.3, 0.3] }));
    set(&s, json!({ "open": { "put": [["t-n", "app:com.n", null]] } }));
    let pane = |i: &str| json!([i, "pane", [0, 0, 10, 10]]);
    set(&s, json!({ "layouts": { "put": [[1, "t-a", null, [pane("t-b"), pane("t-n")], "t-b", "sp1"]] } }));
    // (Its page lays out the two left.)
    let boxes = [("t-a", 260.0), ("t-n", 886.0)].map(|(i, x)| (i.to_string(), Rect::new(x, 8.0, 618.0, 933.0)));
    *world.panes.borrow_mut() = Some(("sp1".into(), boxes.to_vec()));
    let seen = goes(&s, &world, "windowClosed", "chrome:p@t-b", Some(vec![91]));
    assert!(lib.item("tabs", "t-b").is_none(), "{:?}", s.done());
    assert_eq!(lib.item("splits", "sp1").map(|g| g["panes"].clone()), Some(json!(["t-a", "t-n"])));
    assert!(
        kinds(&seen).contains(&"engine setLayout".to_string()),
        "laid out again: {:?} {:?}",
        kinds(&seen),
        s.done()
    );
    let now = s.core().layout_of(1).map(|l| (l.split.clone(), l.items().map(str::to_string).collect::<Vec<_>>()));
    assert_eq!(now, Some((Some("sp1".into()), vec!["t-a".into(), "t-n".into()])));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("t-a"));
}

#[test]
fn a_pdf_a_site_made_is_a_row_in_safari_until_its_tab_goes() {
    let (s, world, lib) = world("safari");
    let opened = json!({ "type": "hostTabOpened", "openerItemId": "t-b", "tabId": 600, "url": "blob:https://b.example/1", "active": true, "windowType": "normal" });
    let mut adopts = |c: &Command| match c {
        Command::Ask { kind, .. } if kind == "hostAdoptTab" => json!({ "result": { "ok": true } }),
        Command::Ask { kind, .. } if kind == "hostShow" => json!({ "result": { "tabId": 600, "created": false } }),
        c => usual(c),
    };
    let seen = pump(&s, &world, s.copy_message("safari", "p", Some(90), opened.to_string().as_bytes()), &mut adopts);
    let made = |lib: &TestLibrary| {
        lib.collection("tabs").into_iter().find(|(i, _)| !["t-a", "t-b", "t-n"].contains(&i.as_str()))
    };
    let Some((id, v)) = made(&lib) else { panic!("a row: {:?}", kinds(&seen)) };
    assert_eq!((&v["title"], &v["url"]), (&json!("Document"), &json!("about:blank")));
    assert_eq!(s.core().shown_in(1).as_deref(), Some(id.as_str()), "under its own row, not its opener's");
    // Its name once it has one.
    let named = json!({ "type": "visit", "itemId": id, "tabId": 600, "url": "", "title": "Invoice 12", "load": false });
    s.copy_message("safari", "p", Some(90), named.to_string().as_bytes());
    assert_eq!(lib.item("tabs", &id).map(|v| v["title"].clone()), Some(json!("Invoice 12")));
    // Margin quitting: gone with its tab, never opened again; nothing in the archive.
    s.input(&json!({ "type": "quitting" }));
    assert!(made(&lib).is_none() && archived(&lib).is_empty());
    // Elsewhere such an address stays the browser's.
    let (s, world, lib) = self::world("chrome");
    pump(&s, &world, s.copy_message("chrome", "p", Some(92), opened.to_string().as_bytes()), &mut usual);
    assert!(made(&lib).is_none());
}
