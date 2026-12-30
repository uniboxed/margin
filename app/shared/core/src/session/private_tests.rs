//! A browser's private window as an item of Margin's (private.rs), through the re-entrant test adapter: its row at once, asked
//! of the copy or by the browser's own menu, never a normal window in its place, and nothing of it in the library, the
//! settings, the log or what's shown at the next start. In a private Margin window (2 here, over the normal one, 1) whose
//! browser's copy knows nothing of a page's own window: its whole one. (Pages of its own: private_window_tests.rs.)

use super::requests_tests::{acts, kinds, named, performed, pump, space, usual};
use super::*;
use crate::session::outside::SafariRun;
use crate::session::private::{self, SAME, why};

pub(super) const URL: &str = "https://secret.example/a?b=c";

/// A normal window (1) showing an app, in a space of `browser`'s.
pub(super) fn world(browser: &str) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    let own = ["chrome", "edge", "brave", "firefox"];
    let all: Vec<&str> = std::iter::once("safari").chain(own).collect();
    let options = json!({ "browsers": all, "itemWindows": own, "anyBrowserProfile": true, "privateWindows": true });
    assert_eq!(s.input(&json!({ "type": "options", "options": options })).error, None);
    space(&lib, "sp", 1);
    lib.put(
        "spaces",
        "sp",
        json!({ "name": "Home", "emoji": "", "color": "", "order": 0, "browser": browser, "profile": "p" }),
    );
    let page = json!({ "kind": "app", "bundleId": "com.n", "name": "N" });
    lib.put("tabs", "t-a", json!({ "spaceId": "sp", "target": page, "title": "A", "order": 1, "lastUsed": 1 }));
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "t-a"]] }, "open": { "put": [["t-a", "app:com.n", null]] } }),
    );
    world.hosted.borrow_mut().push("app:com.n".into());
    *world.shown.borrow_mut() = Some("app:com.n".into());
    world.profiles.borrow_mut().push("p".into());
    s.core().edit(Field::SafariWindows, |st| st.web_browsers.insert("p".into(), browser.into()));
    acts(&world);
    (s, world, lib)
}

/// The same with a private window (2) opened from it, in front.
pub(super) fn private_world(browser: &str) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = world(browser);
    opened(&s, &world, 2, Some(1));
    acts(&world);
    (s, world, lib)
}

/// A private window made and in front (its browser's copy asked whether it's let in: a copy that doesn't know).
pub(super) fn opened(s: &Session, world: &World, window: i64, from: Option<i64>) {
    world.windows.borrow_mut().insert(0, window);
    let out = s.input(&json!({ "type": "windowOpened", "window": window, "from": from, "private": true }));
    Engine::new(s, world).run(out);
}

/// What the page of a Margin window asks.
pub(super) fn asked(s: &Session, window: i64, kind: &str, payload: Value) -> Out {
    let mut p = object(payload);
    p.insert("windowId".into(), json!(window));
    s.input(&json!({ "type": "ui", "kind": kind, "payload": p }))
}

fn ui(s: &Session, kind: &str, payload: Value) -> Out {
    asked(s, 2, kind, payload)
}

/// What the engine does for one (the Mac's HostPrivate.swift): its browser's turn, the core's word on how it's asked, the
/// window that came hosted. `copy`: what the browser's copy says of a whole window; `page`: of a page's own; `came`: whether
/// a window did. Everything the core asked meanwhile (`asked`: the whole windows; `pages`: the rest of the private ones'), and
/// its answers to the engine.
pub(super) struct Engine<'a> {
    s: &'a Session,
    world: &'a World,
    pub copy: Value,
    pub page: Value,
    pub allowed: Value,
    pub came: bool,
    pub asked: Vec<Command>,
    pub pages: Vec<(String, Value)>,
    pub said: Vec<Value>,
}

impl<'a> Engine<'a> {
    pub fn new(s: &'a Session, world: &'a World) -> Self {
        let copy = json!({ "result": { "made": true } });
        let older = json!({ "error": "unknown request" });
        Engine {
            s,
            world,
            copy,
            page: older.clone(),
            allowed: older,
            came: true,
            asked: Vec::new(),
            pages: Vec::new(),
            said: Vec::new(),
        }
    }

    /// What the copy says of what it's asked about private windows (None: something else).
    fn of_copy(&mut self, c: &Command) -> Option<Value> {
        let Command::Ask { kind, payload, .. } = c else { return None };
        let said = match kind.as_str() {
            "hostPrivateWindow" => {
                self.asked.push(c.clone());
                return Some(self.copy.clone());
            }
            "privatePage" => self.page.clone(),
            "privateAccess" => self.allowed.clone(),
            "privateAct" => json!({ "result": { "done": true } }),
            "privatePages" => json!({ "result": { "ids": payload["keep"] } }),
            _ => return None,
        };
        self.pages.push((kind.clone(), Value::Object(payload.clone())));
        Some(said)
    }

    pub fn run(&mut self, first: Out) -> Vec<Command> {
        let (s, world) = (self.s, self.world);
        pump(s, world, first, &mut |c| self.answer(c))
    }

    pub fn answer(&mut self, c: &Command) -> Value {
        if let Some(said) = self.of_copy(c) {
            return said;
        }
        match c {
            Command::Engine { op, args } if op == "open" && args["target"]["kind"] == json!("private") => {
                let host = format!(
                    "private:{}#{}",
                    args["target"]["browser"].as_str().unwrap_or(""),
                    args["target"]["number"].as_i64().unwrap_or(0)
                );
                if self.world.hosted.borrow().contains(&host) {
                    return json!({ "shown": host, "placed": true });
                }
                let bounds = json!({ "x": 260.4, "y": 40.0, "width": 1244.0, "height": 933.0 });
                let said = self.flow("privateWindow", json!({ "host": host, "bounds": bounds }));
                if let Some(why) = said.get("why").and_then(Value::as_str) {
                    return json!({ "failed": why, "why": "said by its browser" });
                }
                if !self.came || said.is_null() || said["unknown"] == json!(true) {
                    return json!({ "failed": "private", "why": "no new window" });
                }
                self.world.hosted.borrow_mut().push(host.clone());
                json!({ "shown": host, "placed": true })
            }
            Command::Engine { op, args } if op == "show" => json!({ "shown": args["host"], "placed": true }),
            Command::Waker { op, args } if op == "ensureLinked" && args.contains_key("browser") => {
                json!({ "linked": true, "profile": "p" })
            }
            c => usual(c),
        }
    }

    /// A flow the engine asks of the core: its answer.
    fn flow(&mut self, flow: &str, args: Value) -> Value {
        // The engine command is under way. Release the queue as the Mac adapter does before its callback.
        // (Nothing else is on its way but what the shell is told about Margin in a browser's private windows.)
        let left = self.s.tick(0.0);
        let told = |c: &Command| matches!(c, Command::Waker { op, .. } if op == "privateAccess");
        assert!(left.start.iter().all(|(_, c)| told(c)), "{:?}", left.start);
        pump(self.s, self.world, left, &mut usual);
        let out = self.s.input(&json!({ "type": "call", "id": 77, "flow": flow, "args": args }));
        let mut reply = Value::Null;
        pump(self.s, self.world, out, &mut |c| match c {
            Command::Reply { value, .. } => {
                reply = value.clone();
                json!({})
            }
            c => self.of_copy(c).unwrap_or_else(|| usual(c)),
        });
        self.said.push(reply.clone());
        reply
    }
}

pub(super) fn cards(world: &World) -> Vec<Value> {
    named(&acts(world), "setFailed").into_iter().filter(|c| !c[2].is_null()).collect()
}

/// Its window gone, as the engine says it.
pub(super) fn gone(s: &Session, world: &World, host: &str) -> Vec<Command> {
    world.hosted.borrow_mut().retain(|h| h != host);
    *world.shown.borrow_mut() = None;
    let out = s.input(&json!({ "type": "hostEvent", "kind": "windowClosed", "host": host }));
    Engine::new(s, world).run(out)
}

#[test]
fn no_ask_request_from_a_private_window_even_as_it_opens() {
    let (s, _world, _lib) = private_world("chrome");
    assert_eq!(asked(&s, 1, "ask.open", json!({})).reply.unwrap()["route"], "chat");
    let _ = ui(&s, "private.open", json!({ "url": URL }));
    for name in crate::chat::NAMES {
        let reply = ui(&s, name, json!({})).reply.unwrap();
        assert_eq!(reply["route"], "answer", "{name}");
        assert_eq!(reply["value"]["ok"], false);
    }
}

#[test]
fn a_private_window_has_its_row_at_once_and_is_asked_of_the_spaces_own_copy() {
    for (browser, app) in
        [("chrome", "com.google.Chrome"), ("edge", "com.microsoft.edgemac"), ("brave", "com.brave.Browser")]
    {
        let (s, world, lib) = private_world(browser);
        let out = ui(&s, "private.open", json!({ "url": URL }));
        assert_eq!(out.reply.clone().map(|r| r["value"]["ok"].clone()), Some(json!(true)));
        // (Before anything is asked of anyone: in front, its loader next.)
        assert_eq!(s.core().requested_in(2).as_deref(), Some("private-1"));
        let state: Value = serde_json::from_str(&s.state_text(&lib.lib, "", Some(2))).unwrap();
        // (A page on its way, a tab in its own place: nobody knows yet that the browser's whole window will come.)
        assert_eq!(
            state["private"],
            json!([{ "id": "private-1", "name": "secret.example", "browser": crate::browsers::name(browser), "app": app,
                     "spaceId": "private", "active": true, "private": true, "bare": false, "opening": true,
                     "loading": true, "url": URL }]),
            "{browser}"
        );
        let run = |v: &Value, id: &str| {
            let list = v["commands"]["list"].as_array().unwrap();
            list.iter().find(|c| c["id"] == json!(id)).map(|c| (c["on"].clone(), c["run"].clone())).unwrap()
        };
        assert_eq!(state["commands"]["row"], json!(1), "its tab's commands");
        assert_eq!(run(&state, "close-tab"), (json!(true), json!([["tab.close", 1]])));
        assert_eq!((run(&state, "copy-url").0, run(&state, "reload").0), (json!(true), json!(false)));
        assert_eq!(ui(&s, "copyUrl", json!({})).reply.unwrap()["pasteboard"], json!(URL));
        // (No normal window's page is told that there is one.)
        let normal = s.state_text(&lib.lib, "", Some(1));
        assert!(!normal.contains("private-1"), "{normal}");
        let mut e = Engine::new(&s, &world);
        let seen = e.run(out);
        assert!(kinds(&seen).iter().all(|k| !k.contains("newWindow") && k != "ask hostShow"), "{:?}", kinds(&seen));
        let [Command::Ask { profile, payload, .. }] = &e.asked[..] else { panic!("asked once: {:?}", e.asked) };
        assert_eq!(profile, "p");
        assert_eq!(
            Value::Object(payload.clone()),
            json!({ "url": URL, "left": 260.0, "top": 40.0, "width": 1244.0, "height": 933.0 })
        );
        assert_eq!(s.core().shown_in(2).as_deref(), Some("private-1"), "{:?}", s.done());
        assert_eq!(s.core().privates(), [("private-1".into(), format!("private:{browser}#1"), false)], "address gone");
        // The browser's whole window it is, now that it's there.
        let state: Value = serde_json::from_str(&s.state_text(&lib.lib, "", Some(2))).unwrap();
        assert_eq!(
            state["private"],
            json!([{ "id": "private-1", "name": "Private Window", "browser": crate::browsers::name(browser), "app": app,
                     "spaceId": "private", "active": true, "private": true, "bare": false }])
        );
        assert_eq!(run(&state, "close-tab").1, json!([["private.close", "private-1"]]));
        // Another one: its own window.
        let mut e = Engine::new(&s, &world);
        e.run(ui(&s, "private.open", json!({ "url": "https://b.example/" })));
        assert_eq!((e.asked.len(), s.core().privates().len()), (1, 2));
        assert_eq!(s.core().shown_in(2).as_deref(), Some("private-2"));
        // The first shown again: its window, never one more.
        let mut e = Engine::new(&s, &world);
        e.run(ui(&s, "private.show", json!({ "id": "private-1" })));
        assert_eq!((s.core().shown_in(2).as_deref(), e.asked.len()), (Some("private-1"), 0), "{:?}", s.done());
        e.run(ui(&s, "private.show", json!({ "id": "private-2" })));
        // Its window gone: its row with it, what was there before in front again.
        gone(&s, &world, &format!("private:{browser}#2"));
        assert_eq!(s.core().privates().len(), 1);
        assert_eq!(s.core().shown_in(2).as_deref(), Some("private-1"), "{:?}", s.done());
        // The last one gone: its Margin window stays, with nothing in it; the normal one's is its own.
        gone(&s, &world, &format!("private:{browser}#1"));
        assert_eq!((s.core().privates().len(), s.core().shown_in(2), s.core().requested_in(2)), (0, None, None));
        assert_eq!(world.windows.borrow()[..], [2, 1]);
        let closed: Value = serde_json::from_str(&s.state_text(&lib.lib, "", Some(2))).unwrap();
        assert!(closed.get("private").is_none());
    }
}

#[test]
fn nothing_of_it_is_kept_anywhere() {
    let (s, world, lib) = private_world("chrome");
    let library = || serde_json::to_string(&lib.lib.values()).unwrap();
    let settings = world.settings.borrow().to_string();
    let before = library();
    let mut e = Engine::new(&s, &world);
    e.run(ui(&s, "private.open", json!({ "url": URL })));
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-1"));
    assert_eq!(library(), before, "while it's open");
    assert!(performed(&world).is_empty(), "no edit asked of the library");
    // Each read of the library's own knows nothing of it.
    assert!(s.core().item_value("private-1").is_none() && s.core().library.item("tabs", "private-1").is_none());
    assert!(s.core().items_of_space(Some("sp")).iter().all(|(i, _)| !private::is_private(i)));
    assert_eq!(s.core().item_url("private-1"), None);
    let rows = s.live_plan(None, &mut |i| lib.lib.keeps(i)).map(|(_, r)| r).unwrap_or_default();
    assert!(rows.iter().all(|r| r.item != "private-1"), "no open tab of the library's: {rows:?}");
    // Margin's window as the next start would find it: the one shown last is the library's own.
    assert!(!library().contains("private"), "{}", library());
    // Its window's word of a page (a title, an address, a visit) finds no item to write to.
    let tab = json!({ "type": "hostTab", "itemId": "private-1", "tabId": 7, "url": URL, "title": "Secret" });
    pump(&s, &world, s.copy_message("chrome", "p", Some(9), tab.to_string().as_bytes()), &mut usual);
    assert_eq!(library(), before);
    gone(&s, &world, "private:chrome#1");
    let after = library();
    assert_eq!(after, before);
    assert!(!after.contains("private") && !after.contains("secret") && !after.contains("Secret"), "{after}");
    assert!(lib.collection("archive").is_empty(), "nothing for Reopen Closed Tab");
    assert_eq!(world.settings.borrow().to_string(), settings);
    // The log: its browser, its number, never the address nor a word of its page.
    let log = s.done().join("\n") + &world.lines.borrow().iter().map(|l| format!("{l:?}")).collect::<String>();
    assert!(log.contains("private:chrome#1"), "{log}");
    assert!(!log.contains("secret") && !log.contains("Secret") && !log.contains("b=c"), "{log}");
}

#[test]
fn an_error_is_said_and_a_normal_window_never_comes_in_its_place() {
    for (copy, came, said) in [
        (json!({ "result": { "why": "off" } }), true, why::OFF),
        (json!({ "result": { "why": "address" } }), true, why::ADDRESS),
        (json!({ "result": {} }), true, why::NONE),
        // (A copy that said nothing: never guess that one of the new windows is private.)
        (json!({ "error": "timed out" }), true, why::NONE),
        // (Made by the copy's word, and no window told apart from the others.)
        (json!({ "result": { "made": true } }), false, why::NONE),
        (json!({ "result": { "why": "failed" } }), true, why::NONE),
    ] {
        let (s, world, lib) = private_world("chrome");
        let mut e = Engine { copy: copy.clone(), came, ..Engine::new(&s, &world) };
        let seen = e.run(ui(&s, "private.open", json!({ "url": URL })));
        assert_eq!(
            cards(&world),
            [json!(["setFailed", 2, "Chrome", "com.google.Chrome", said])],
            "{copy}: {:?}",
            s.done()
        );
        assert_eq!(e.asked.len(), 1, "{copy}: asked once, nothing after it");
        let bad = |k: &String| k == "ask newWindow" || k == "ask hostShow" || k == "ask hostPrivateWindow";
        assert!(!kinds(&seen).iter().any(bad), "{:?}", kinds(&seen));
        assert_eq!(kinds(&seen).iter().filter(|k| *k == "engine open").count(), 1);
        assert_eq!(s.core().privates().len(), 1, "its row is there, its card in its place");
        let row: Value =
            serde_json::from_str::<Value>(&s.state_text(&lib.lib, "", Some(2))).unwrap()["private"][0].take();
        assert_eq!((&row["opening"], row.get("loading")), (&json!(true), None), "no window yet, and none on its way");
        // Try Again: asked anew, at the same address.
        e.copy = json!({ "result": { "made": true } });
        e.came = true;
        e.run(ui(&s, "failed.retry", json!({})));
        assert_eq!(e.asked.len(), 2);
        let Command::Ask { payload, .. } = &e.asked[1] else { panic!() };
        assert_eq!(payload.get("url"), Some(&json!(URL)));
        assert_eq!(s.core().shown_in(2).as_deref(), Some("private-1"), "{:?}", s.done());
        drop(lib);
    }
    // Its card's OK: the row goes, and its window has nothing in it.
    let (s, world, _lib) = private_world("chrome");
    let mut e = Engine { copy: json!({ "result": { "why": "off" } }), ..Engine::new(&s, &world) };
    e.run(ui(&s, "private.open", json!({ "url": URL })));
    pump(&s, &world, ui(&s, "private.dismiss", json!({})), &mut usual);
    assert_eq!((s.core().privates().len(), s.core().card_item(2)), (0, None));
    assert_eq!((s.core().shown_in(2), s.core().requested_in(2)), (None, None), "{:?}", s.done());
}

#[test]
fn safari_and_firefox_are_asked_by_their_own_menu() {
    for browser in ["safari", "firefox"] {
        let (s, world, _lib) = private_world(browser);
        world.safari_run.set(Some(SafariRun { pid: 20, hosting: true, hosted: false }));
        let mut e = Engine::new(&s, &world);
        let seen = e.run(ui(&s, "private.open", json!({ "url": URL })));
        assert_eq!(e.said, [json!({ "menu": true, "address": URL })], "{browser}: {:?}", s.done());
        assert!(e.asked.is_empty(), "no copy asked");
        assert_eq!(kinds(&seen).contains(&"waker setUp".to_string()), browser == "firefox");
        assert_eq!(s.core().shown_in(2).as_deref(), Some("private-1"), "{browser}: {:?}", s.done());
    }
    // Not set up: said, and its browser neither started nor asked.
    let (s, world, _lib) = private_world("firefox");
    let mut e = Engine::new(&s, &world);
    let seen = pump(&s, &world, ui(&s, "private.open", json!({ "url": URL })), &mut |c| match c {
        Command::Waker { op, .. } if op == "setUp" => json!({ "why": "missing" }),
        c => e.answer(c),
    });
    assert!(!kinds(&seen).contains(&"engine open".to_string()));
    assert_eq!(cards(&world), [json!(["setFailed", 2, "Firefox", "org.mozilla.firefox", why::SET_UP])]);
    // Safari the person's own, open outside Margin: asked, not done; Open in Safari presses that one's menu, no row left.
    let (s, world, _lib) = private_world("safari");
    world.safari_run.set(Some(SafariRun { pid: 20, hosting: false, hosted: false }));
    let mut e = Engine::new(&s, &world);
    let seen = e.run(ui(&s, "private.open", json!({ "url": URL })));
    assert!(!kinds(&seen).contains(&"engine open".to_string()));
    assert_eq!(cards(&world), [json!(["setFailed", 2, "Safari", "com.apple.Safari", why::OUTSIDE])]);
    let seen = pump(&s, &world, ui(&s, "private.outside", json!({})), &mut |c| match c {
        Command::Waker { op, .. } if op == "privateOutside" => json!({ "made": true }),
        c => e.answer(c),
    });
    let told = seen.iter().any(
        |c| matches!(c, Command::Waker { op, args } if op == "privateOutside" && args["browser"] == json!("safari")),
    );
    assert!(told, "{:?}", kinds(&seen));
    assert!(s.core().privates().is_empty());
}

#[test]
fn a_copy_that_may_make_none_leaves_it_to_its_browsers_menu() {
    // (An extension not let into private windows, in a browser that then makes none for it: Firefox's word.)
    let (s, world, _lib) = private_world("chrome");
    let mut e = Engine { copy: json!({ "result": { "why": "notAllowed" } }), ..Engine::new(&s, &world) };
    e.run(ui(&s, "private.open", json!({ "url": URL })));
    assert_eq!(e.said, [json!({ "menu": true, "address": URL })]);
    assert_eq!(e.asked.len(), 1);
    assert!(cards(&world).is_empty(), "{:?}", s.done());
    assert_eq!(s.core().shown_in(2).as_deref(), Some("private-1"));
    assert_eq!(s.core().private_access.borrow().get(&("chrome".into(), "p".into())), Some(&false));
}

#[test]
fn the_configured_browser_needs_setup_again() {
    for facts in [
        json!({ "id": "edge", "installed": false }),
        json!({ "id": "edge", "extension": "off" }),
        json!({ "id": "edge", "hostFile": "missing" }),
    ] {
        let (s, world, _lib) = private_world("chrome");
        *world.settings.borrow_mut() = json!({ "privateBrowser": "edge", "browserSetup": { "browsers": [facts] } });
        let mut e = Engine::new(&s, &world);
        let seen = e.run(ui(&s, "private.open", json!({ "url": URL })));
        assert!(!kinds(&seen).contains(&"engine open".to_string()));
        assert_eq!(cards(&world).first().map(|c| &c[4]), Some(&json!(why::SET_UP)));
        assert!(e.asked.is_empty());
    }
}

#[test]
fn safari_needs_no_extension_for_a_private_window() {
    for facts in
        [json!({ "id": "safari", "extension": "off" }), json!({ "id": "safari", "extension": "on", "sites": false })]
    {
        let (s, world, _lib) = private_world("safari");
        *world.settings.borrow_mut() = json!({ "browserSetup": { "browsers": [facts] } });
        world.safari_run.set(Some(SafariRun { pid: 20, hosting: true, hosted: false }));
        let mut e = Engine::new(&s, &world);
        let seen = e.run(ui(&s, "private.open", json!({ "url": URL })));
        assert!(kinds(&seen).contains(&"engine open".to_string()), "{:?}", kinds(&seen));
        assert!(cards(&world).is_empty(), "{:?}", cards(&world));
    }
}

#[test]
fn the_outside_browsers_menu_refused() {
    let (s, world, _lib) = private_world("safari");
    world.safari_run.set(Some(SafariRun { pid: 20, hosting: false, hosted: false }));
    let mut e = Engine::new(&s, &world);
    e.run(ui(&s, "private.open", json!({ "url": URL })));
    cards(&world);
    pump(&s, &world, ui(&s, "private.outside", json!({})), &mut |c| match c {
        Command::Waker { op, .. } if op == "privateOutside" => json!({ "why": "off" }),
        c => e.answer(c),
    });
    assert_eq!(cards(&world), [json!(["setFailed", 2, "Safari", "com.apple.Safari", why::LIMITED])]);
}

#[test]
fn which_browser_one_opens_in() {
    let (s, world, lib) = world("edge");
    let of = |space: Option<&str>| s.core().private_browser(space);
    assert_eq!(of(Some("sp")), ("edge".into(), Some("p".into())), "the space's, with its profile");
    assert_eq!(of(None).0, crate::browsers::DEFAULT);
    *world.settings.borrow_mut() = json!({ "browserSetup": { "chosen": "brave" } });
    assert_eq!(of(None), ("brave".into(), None));
    assert_eq!(of(Some("sp")), ("edge".into(), Some("p".into())));
    for (setting, browser, profile) in [
        (json!(SAME), "edge", Some("p")),
        (json!(""), "edge", Some("p")),
        (json!("netscape"), "edge", Some("p")),
        (json!("edge"), "edge", Some("p")),
        (json!("firefox"), "firefox", None),
    ] {
        *world.settings.borrow_mut() = json!({ "privateBrowser": setting });
        assert_eq!(of(Some("sp")), (browser.into(), profile.map(str::to_string)), "{setting}");
    }
    drop(lib);
}

#[test]
fn an_address_no_private_window_opens_is_refused_and_words_are_searched_for() {
    let (s, world, _lib) = private_world("chrome");
    for url in ["javascript:alert(1)", "file:///etc/passwd", "app://com.apple.Notes", "chrome://settings"] {
        let out = ui(&s, "private.open", json!({ "url": url }));
        assert_eq!(out.reply.map(|r| r["value"]["ok"].clone()), Some(json!(false)), "{url}");
    }
    assert!(s.core().privates().is_empty());
    let mut e = Engine::new(&s, &world);
    e.run(ui(&s, "private.open", json!({ "query": "  two words " })));
    let Command::Ask { payload, .. } = &e.asked[0] else { panic!() };
    let url = payload["url"].as_str().unwrap();
    assert!(url.starts_with("https://") && url.contains("two") && url.contains("words"), "{url}");
    // Where the platform has none (Windows, until it does): nothing.
    s.input(&json!({ "type": "options", "options": { "privateWindows": false } }));
    let out = asked(&s, 1, "private.open", json!({}));
    assert_eq!(out.reply.map(|r| r["value"]["ok"].clone()), Some(json!(false)));
}

#[test]
fn closed_by_its_windows_own_close_its_row_there_until_the_window_is_gone() {
    let (s, world, lib) = private_world("chrome");
    let mut e = Engine::new(&s, &world);
    e.run(ui(&s, "private.open", json!({ "url": URL })));
    for (kind, payload) in [("private.close", json!({ "id": "private-1" })), ("closeTab", json!({}))] {
        let seen = e.run(ui(&s, kind, payload));
        assert_eq!(kinds(&seen), ["engine close"], "{kind}");
        let Command::Engine { args, .. } = &seen[0] else { panic!() };
        assert_eq!(args["host"], json!("private:chrome#1"));
        assert_eq!(s.core().privates().len(), 1, "{kind}: a page in it may ask first");
    }
    // The space it came from deleted: it stays, its window's own.
    lib.delete("spaces", "sp");
    crate::library::RequestSink::changed(s.core().as_ref(), &["spaces".into()].into());
    assert!(!kinds(&e.run(s.tick(0.0))).contains(&"engine close".to_string()));
}

#[test]
fn a_window_nobody_asked_for_has_a_row_by_its_browsers_name_unless_a_copy_lists_it() {
    let (s, world, lib) = world("chrome");
    let at = json!({ "x": 100.0, "y": 60.0, "width": 900.0, "height": 700.0 });
    let stray = |listed: Value| {
        let out = s.input(
            &json!({ "type": "call", "id": 5, "flow": "strayWindow", "args": { "browser": "chrome", "bounds": at } }),
        );
        let mut host = Value::Null;
        pump(&s, &world, out, &mut |c| match c {
            Command::Ask { kind, .. } if kind == "hostWindows" => listed.clone(),
            Command::Reply { value, .. } => {
                host = value.clone();
                if let Some(h) = value.as_str() {
                    world.hosted.borrow_mut().push(h.to_string());
                }
                json!({})
            }
            Command::Engine { op, args } if op == "show" || op == "open" => {
                let id = args.get("host").and_then(Value::as_str).map(str::to_string);
                let t = args.get("target").unwrap_or(&Value::Null);
                let id =
                    id.unwrap_or_else(|| format!("private:{}#{}", t["browser"].as_str().unwrap_or(""), t["number"]));
                json!({ "shown": id, "placed": true })
            }
            c => usual(c),
        });
        host
    };
    let its = |left: i64| json!({ "result": { "windows": [{ "windowId": 4, "urls": [], "left": left, "top": 61, "width": 900, "height": 699 }] } });
    assert_eq!(stray(its(101)), Value::Null, "a page's popup: its copy lists it");
    assert_eq!(stray(json!({ "result": { "windows": [{ "windowId": 4, "urls": [] }] } })), Value::Null, "no positions");
    assert_eq!(stray(json!({ "error": "timed out" })), Value::Null, "not said: not known, left alone");
    assert!(s.core().privates().is_empty());
    assert_eq!(stray(its(400)), json!("private:chrome#1"));
    let state: Value = serde_json::from_str(&s.state_text(&lib.lib, "", Some(1))).unwrap();
    assert_eq!(state["private"][0]["name"], json!("Chrome Window"));
    assert_eq!(
        state["private"][0]["private"],
        json!(false),
        "Margin can't tell that it's private, so it never says so"
    );
    assert_eq!(s.core().shown_in(1).as_deref(), Some("private-1"), "{:?}", s.done());
    // Its row's Close Tab: its window's own close, never the item before it. Its space deleted: closed the same way.
    let mut e = Engine::new(&s, &world);
    assert_eq!(kinds(&e.run(asked(&s, 1, "closeTab", json!({})))), ["engine close"]);
    assert!(lib.item("tabs", "t-a").is_some());
    lib.delete("spaces", "sp");
    crate::library::RequestSink::changed(s.core().as_ref(), &["spaces".into()].into());
    assert!(kinds(&e.run(s.tick(0.0))).contains(&"engine close".to_string()));
}

#[test]
fn a_private_windows_own_keys_are_its_browsers() {
    use crate::session::app_keys::KeyWindow;
    use crate::shortcuts::AppKey;
    let (s, _world, _lib) = world("chrome");
    let its = KeyWindow::Hosted("private:chrome#1".into());
    let page = KeyWindow::Hosted("chrome:p@t-b".into());
    for key in [AppKey::CloseTab, AppKey::CloseWindow, AppKey::CloseOthers] {
        assert!(s.core().app_key(key, &its).get("done").is_some(), "{key:?}");
    }
    assert_eq!(s.core().app_key(AppKey::CloseTab, &page), json!({ "do": "closeTab", "window": 1 }));
    assert_eq!(s.core().app_key(AppKey::Minimize, &its), json!({ "do": "minimize", "window": 1 }));
    assert_eq!(s.core().app_key(AppKey::FullScreen, &its), json!({ "do": "fullPage", "window": 1 }));
}
