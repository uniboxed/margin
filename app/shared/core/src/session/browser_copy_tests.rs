//! A page of a browser with a window per item (Chrome, Edge, Brave, Firefox) shown last at Margin's start, and its
//! browser's copy waited for (start.rs, hosting.rs `browser_copy`, outside.rs) through the re-entrant test adapter.

use super::requests_tests::{acts, kinds, named, pump_holding, usual};
use super::*;

const ALL: [(&str, &str, &str); 4] = [
    ("chrome", "Chrome", "com.google.Chrome"),
    ("edge", "Edge", "com.microsoft.edgemac"),
    ("brave", "Brave", "com.brave.Browser"),
    ("firefox", "Firefox", "org.mozilla.firefox"),
];

fn page(browser: &str) -> Value {
    json!({ "kind": "web", "browser": browser, "profile": null })
}

fn app(bundle: &str, name: &str) -> Value {
    json!({ "kind": "app", "bundleId": bundle, "name": name })
}

/// The Mac's session: every browser hosted, each page its own window, any profile of its browser's; one space, window 1
/// showing it, its item `c` a page of `browser` selected and used last, `n` an app.
fn world(browser: &str) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    let own: Vec<&str> = ALL.iter().map(|b| b.0).collect();
    let all: Vec<&str> = std::iter::once("safari").chain(own.iter().copied()).collect();
    let options = json!({ "browsers": all, "itemWindows": own, "itemWindowType": "popup", "anyBrowserProfile": true });
    assert_eq!(s.input(&json!({ "type": "options", "options": options })).error, None);
    lib.put("spaces", "s1", json!({ "name": "Home", "order": 0 }));
    lib.put("windows", "1", json!({ "spaceId": "s1" }));
    let c = json!({ "spaceId": "s1", "selected": true, "lastUsed": 5, "title": "Last page", "url": "https://a/", "target": page(browser) });
    lib.put("tabs", "c", c);
    lib.put(
        "tabs",
        "n",
        json!({ "spaceId": "s1", "lastUsed": 4, "title": "", "target": app("com.apple.Notes", "Notes") }),
    );
    (s, world, lib)
}

/// The engine and the copies as they answer: an open of a page's makes its window (its item's, as the engine's ask of the
/// copy does), and shows it.
fn opens(s: &Session, c: &Command) -> Value {
    match c {
        Command::Engine { op, args } if op == "open" && args["target"]["kind"] != json!("app") => {
            let t = &args["target"];
            let text = |k: &str| t[k].as_str().unwrap_or("").to_string();
            let (kind, p, item) = (text("kind"), text("profile"), text("item"));
            s.core().edit(Field::SafariWindows, |st| st.item_windows.insert(item.clone(), (p.clone(), 90)));
            json!({ "shown": format!("{kind}:{p}@{item}"), "placed": true })
        }
        c => usual(c),
    }
}

/// Each part of a layout shown, as the engine answers one where nothing's in the way: `c` in its own window, `n` the app.
fn lays_out(s: &Session, args: &Object) -> Value {
    let extras = args["extras"].as_array().into_iter().flatten().map(|e| &e["target"]);
    let id = |t: &Value| match t["kind"].as_str() {
        Some("app") => "app:com.apple.Notes",
        _ => {
            s.core().edit(Field::SafariWindows, |st| st.item_windows.insert("c".into(), ("p-1".into(), 90)));
            "chrome:p-1@c"
        }
    };
    let row = |id: &str| json!([id, { "shown": id, "placed": true }, "shown"]);
    let rows: Vec<Value> = std::iter::once(&args["main"]).chain(extras).map(|t| row(id(t))).collect();
    json!({ "results": rows })
}

fn starts(
    s: &Session,
    world: &World,
    answer: &mut dyn FnMut(&Command) -> Option<Value>,
) -> (Vec<Command>, Vec<(u64, Command)>) {
    let out = s.input(&json!({ "type": "windowOpened", "window": 1 }));
    pump_holding(s, world, out, 10, answer)
}

fn pick(s: &Session, item: &str, w: i64) -> Out {
    s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": item, "windowId": w } }))
}

/// Window 1 hosting what's shown in it: not told since that it hosts nothing, no card drawn over it.
fn kept(s: &Session, world: &World) {
    let a = acts(world);
    let off: Vec<Value> = named(&a, "setHosting").into_iter().filter(|h| h[2] == json!(false)).collect();
    assert_eq!((off, named(&a, "setElsewhere")), (Vec::new(), Vec::new()), "{:?}", s.done());
    assert_eq!((s.core().elsewhere_in(1), s.core().card_item(1)), (None, None));
}

#[test]
fn the_page_shown_last_comes_back_whatever_its_browser() {
    for (browser, _, bundle) in ALL {
        let (s, world, _) = world(browser);
        let out = s.input(&json!({ "type": "windowOpened", "window": 1 }));
        // (Its loader from the window's first frame, by its title and its browser's icon; no start screen, no wait for
        // Safari's preparation, which it doesn't need.)
        assert_eq!(named(&acts(&world), "setShowing"), [json!(["setShowing", 1, "Last page", bundle, "slow"])]);
        assert!(!s.start_screen() && !s.core().read(|st| st.start.waiting), "{browser}");
        let mut asked = Vec::new();
        let (seen, _) = pump_holding(&s, &world, out, 10, &mut |c| match c {
            Command::Waker { op, args } if op == "ensureLinked" => {
                asked.push(Value::Object(args.clone()));
                Some(json!({ "linked": true, "profile": "p-1" }))
            }
            c => Some(opens(&s, c)),
        });
        assert_eq!(asked, [json!({ "profile": "", "browser": browser })], "its browser started, no other");
        assert_eq!(kinds(&seen), ["waker ensureLinked", "engine open", "ask hostShow"], "{browser}");
        assert_eq!(s.core().shown_in(1).as_deref(), Some("c"), "{browser}: {:?}", s.done());
        assert_eq!((s.core().resuming(), s.core().requested_in(1)), (None, None));
        assert_eq!(named(&acts(&world), "setShowing").last(), Some(&json!(["setShowing", 1, null, null, "usual"])));
    }
    // One this platform doesn't host, or Margin doesn't know: the launcher, nothing asked.
    for (hosted, browser) in [(vec!["safari"], "chrome"), (vec!["safari", "chrome"], "vivaldi")] {
        let (s, world, _) = world(browser);
        s.input(&json!({ "type": "options", "options": { "browsers": hosted } }));
        let (seen, _) = starts(&s, &world, &mut |c| Some(usual(c)));
        assert!(seen.is_empty() && named(&acts(&world), "setShowing").is_empty(), "{browser}: {seen:?}");
    }
}

// Which of a browser's profiles is the platform's word (`first_profile`: the one it kept), and none while it waits for it.
#[test]
fn a_page_that_names_no_profile_opens_in_the_one_the_platform_kept() {
    let (s, world, _) = world("chrome");
    world.profiles.borrow_mut().extend(["p-1".into(), "p-2".into()]);
    *world.first_profile.borrow_mut() = Some(Some("p-2".into()));
    let now = |s: &Session| s.core().browser_profile_now("c", "chrome", None);
    assert_eq!(now(&s).as_deref(), Some("p-2"), "not the smallest id");
    starts(&s, &world, &mut |c| Some(opens(&s, c)));
    assert_eq!(s.core().open_item("c").and_then(|o| o.profile).as_deref(), Some("p-2"), "{:?}", s.done());
    *world.first_profile.borrow_mut() = Some(None);
    assert_eq!(s.core().browser_profile_now("n2", "chrome", None), None, "waited for: not known yet");
}

#[test]
fn its_browser_not_started_its_card_says_why() {
    let (s, world, _) = world("brave");
    let (seen, _) = starts(&s, &world, &mut |c| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => Some(json!({ "linked": false, "why": "start" })),
        c => Some(opens(&s, c)),
    });
    assert_eq!(kinds(&seen), ["waker ensureLinked"]);
    let a = acts(&world);
    assert_eq!(named(&a, "setFailed"), [json!(["setFailed", 1, "Last page", "com.brave.Browser", "start"])]);
    assert!(named(&a, "push").is_empty(), "no notice beside it: {a:?}");
    assert_eq!((s.core().shown_in(1), s.core().hosting(), s.core().resuming()), (None, None, None));
}

// The wait for a browser's copy (up to half a minute) holds nothing else up: at a start, and at any pick.
#[test]
fn another_item_picked_while_its_browser_starts_is_shown_at_once() {
    let (s, world, _) = world("chrome");
    let mut held = |c: &Command| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => None,
        c => Some(opens(&s, c)),
    };
    let (_, waits) = starts(&s, &world, &mut held);
    assert_eq!(waits.len(), 1, "its browser starting");
    acts(&world);
    let (seen, _) = pump_holding(&s, &world, pick(&s, "n", 1), 10, &mut held);
    assert_eq!(kinds(&seen), ["engine open"], "the app, not held up");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
    assert_eq!((s.core().resuming(), s.core().hosting()), (None, Some(1)));
    // (Left as that show put it: its window hosting, no card over it. The page given up in turn, once the app was shown and
    // nothing asked for any more, took both for its own card: an empty page with the app's row in front.)
    kept(&s, &world);
    assert!(
        s.done().iter().any(|l| l.starts_with("chrome: its start for a page no longer waited for")),
        "{:?}",
        s.done()
    );
    // (Its copy links after all, or never: nothing more of that page, nothing said.)
    let out = s.answer(waits[0].0, json!({ "linked": false, "why": "start" }));
    let (seen, _) = pump_holding(&s, &world, out, 10, &mut held);
    assert!(seen.is_empty() && named(&acts(&world), "setFailed").is_empty(), "{seen:?}");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
}

#[test]
fn another_item_picked_while_a_splits_browser_starts_is_left_as_it_is() {
    let (s, world, lib) = world("firefox");
    lib.put("splits", "sp", json!({ "panes": ["c", "n"] }));
    lib.put("tabs", "m", json!({ "spaceId": "s1", "title": "", "target": app("com.apple.Maps", "Maps") }));
    let mut held = |c: &Command| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => None,
        c => Some(opens(&s, c)),
    };
    let (_, waits) = starts(&s, &world, &mut held);
    assert_eq!(waits.len(), 1, "its browser starting");
    acts(&world);
    let (seen, _) = pump_holding(&s, &world, pick(&s, "m", 1), 10, &mut held);
    assert_eq!(kinds(&seen), ["engine open"], "{:?}", s.done());
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().hosting()), (Some("m"), Some(1)), "{:?}", s.done());
    kept(&s, &world);
}

// The window left for another while a browser starts, and in front again before that wait's turn came round: waited for on.
#[test]
fn a_window_left_and_come_back_to_goes_on_waiting_for_its_browser() {
    for ahead in [true, false] {
        let (s, world, lib) = world("chrome");
        s.input(&json!({ "type": "options", "options": { "readyAhead": ahead } }));
        lib.put("windows", "2", json!({ "spaceId": "s1" }));
        let app_opens = Cell::new(false);
        let mut held = |c: &Command| match c {
            Command::Waker { op, .. } if op == "ensureLinked" => None,
            Command::Engine { op, .. } if op == "open" && !app_opens.get() => None,
            c => Some(opens(&s, c)),
        };
        let (_, first) = starts(&s, &world, &mut held);
        *world.windows.borrow_mut() = vec![2, 1];
        let (_, app) = pump_holding(&s, &world, pick(&s, "n", 2), 10, &mut held);
        assert_eq!(app.len(), 1, "the app opening in the other window, the queue's turn its own");
        *world.windows.borrow_mut() = vec![1, 2];
        app_opens.set(true);
        let shown = opens(&s, &app[0].1);
        let (_, again) = pump_holding(&s, &world, s.answer(app[0].0, shown), 10, &mut held);
        // (`readyAhead`: given up at the other window's pick, so asked for once more; else the first ask still stands.)
        assert_eq!((again.len(), s.core().elsewhere_in(1)), (usize::from(ahead), None), "{:?}", s.done());
        let ask = again.first().unwrap_or(&first[0]).0;
        pump_holding(&s, &world, s.answer(ask, json!({ "linked": true, "profile": "p-1" })), 10, &mut held);
        let now = (s.core().shown_in(1), s.core().hosting(), s.core().elsewhere_in(1));
        assert_eq!(now, (Some("c".into()), Some(1), None), "ahead {ahead}: {:?}", s.done());
    }
}

#[test]
fn the_newer_picks_loader_is_left_when_the_page_shown_last_is_given_up() {
    let (s, world, lib) = world("chrome");
    lib.put(
        "tabs",
        "d",
        json!({ "spaceId": "s1", "lastUsed": 3, "title": "Other", "url": "https://b/", "target": page("chrome") }),
    );
    let mut held = |c: &Command| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => None,
        c => Some(opens(&s, c)),
    };
    let (_, waits) = starts(&s, &world, &mut held);
    acts(&world);
    let (_, more) = pump_holding(&s, &world, pick(&s, "d", 1), 10, &mut held);
    assert_eq!(
        (waits.len(), more.len()),
        (1, 1),
        "each asks for its copy; the browser is started once by the platform"
    );
    let shows: Vec<Value> = named(&acts(&world), "setShowing").into_iter().map(|s| s[2].clone()).collect();
    assert_eq!(shows, [json!("Other")], "its own, never a frame without one");
    assert_eq!((s.core().requested_in(1).as_deref(), s.core().hosting()), (Some("d"), Some(1)));
    let out = s.answer(more[0].0, json!({ "linked": true, "profile": "p-1" }));
    pump_holding(&s, &world, out, 10, &mut held);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("d"));
    assert_eq!(named(&acts(&world), "setShowing").last(), Some(&json!(["setShowing", 1, null, null, "usual"])));
}

#[test]
fn a_page_closed_or_its_window_gone_while_its_browser_starts_is_never_opened() {
    for gone in ["page", "window", "quit"] {
        let (s, world, lib) = world("edge");
        let mut held = |c: &Command| match c {
            Command::Waker { op, .. } if op == "ensureLinked" => None,
            c => Some(opens(&s, c)),
        };
        let (_, waits) = starts(&s, &world, &mut held);
        match gone {
            "page" => lib.delete("tabs", "c"),
            "window" => world.windows.borrow_mut().clear(),
            _ => {
                s.input(&json!({ "type": "quitting" }));
            }
        }
        let out = s.answer(waits[0].0, json!({ "linked": true, "profile": "p-1" }));
        let (seen, _) = pump_holding(&s, &world, out, 10, &mut held);
        assert!(!kinds(&seen).contains(&"engine open".to_string()), "{gone}: {seen:?}");
        assert_eq!(s.core().shown_in(1), None, "{gone}");
        assert_eq!(s.core().resuming(), None, "{gone}");
    }
}

#[test]
fn a_pick_in_another_window_goes_on_while_a_browser_starts() {
    for ahead in [true, false] {
        let (s, world, lib) = world("firefox");
        s.input(&json!({ "type": "options", "options": { "readyAhead": ahead } }));
        lib.put("windows", "2", json!({ "spaceId": "s1" }));
        let starting = Cell::new(true);
        let mut held = |c: &Command| match c {
            Command::Waker { op, .. } if op == "ensureLinked" && starting.get() => None,
            Command::Waker { op, .. } if op == "ensureLinked" => Some(json!({ "linked": true, "profile": "p-1" })),
            c => Some(opens(&s, c)),
        };
        let (_, waits) = starts(&s, &world, &mut held);
        // Another window in front, an app picked in it: shown there, not held up.
        *world.windows.borrow_mut() = vec![2, 1];
        let (seen, _) = pump_holding(&s, &world, pick(&s, "n", 2), 10, &mut held);
        assert_eq!(kinds(&seen).last().map(String::as_str), Some("engine open"), "ahead {ahead}: {seen:?}");
        assert_eq!((s.core().shown_in(2).as_deref(), s.core().hosting()), (Some("n"), Some(2)));
        // Its browser there now: never put over the window in use. Its card until its own window is in front again.
        starting.set(false);
        let out = s.answer(waits[0].0, json!({ "linked": true, "profile": "p-1" }));
        let (seen, _) = pump_holding(&s, &world, out, 10, &mut held);
        assert!(seen.is_empty(), "ahead {ahead}: {seen:?}");
        assert_eq!((s.core().elsewhere_in(1).as_deref(), s.core().hosting()), (Some("c"), Some(2)), "{:?}", s.done());
        *world.windows.borrow_mut() = vec![1, 2];
        let out = s.input(&json!({ "type": "windowFocused", "window": 1 }));
        pump_holding(&s, &world, out, 10, &mut held);
        assert_eq!((s.core().shown_in(1).as_deref(), s.core().elsewhere_in(1)), (Some("c"), None), "ahead {ahead}");
    }
}

// ---- the person's own browser, open outside Margin ----

#[test]
fn its_browser_open_outside_margin_gets_its_card_and_the_page_comes_once_it_quit() {
    // Linked already (Margin is in it): the engine's open finds it. Not linked: the platform says so.
    for linked in [true, false] {
        let (s, world, _) = world("chrome");
        let outside = Cell::new(true);
        if linked {
            world.profiles.borrow_mut().push("p-1".into());
        }
        let mut answer = |c: &Command| match c {
            Command::Waker { op, .. } if op == "ensureLinked" && outside.get() => {
                Some(json!({ "linked": false, "why": "outside" }))
            }
            Command::Waker { op, .. } if op == "ensureLinked" => Some(json!({ "linked": true, "profile": "p-1" })),
            Command::Engine { op, .. } if op == "open" && outside.get() => {
                Some(json!({ "failed": "outside", "why": "com.google.Chrome is already open outside Margin" }))
            }
            c => Some(opens(&s, c)),
        };
        starts(&s, &world, &mut answer);
        let a = acts(&world);
        // (By the browser's name, never the page's: "Last page is open outside Margin".)
        assert_eq!(
            named(&a, "setOutside"),
            [json!(["setOutside", 1, "Chrome", "com.google.Chrome", null])],
            "linked {linked}"
        );
        assert!(named(&a, "push").is_empty(), "the card alone, no notice beside it: {a:?}");
        assert_eq!(s.core().card_item(1).as_deref(), Some("c"), "its row the one in front");
        assert_eq!((s.core().resuming(), s.core().hosting()), (None, None));
        // Another browser gone: nothing. That one: the page, its card gone.
        let (seen, _) = pump_holding(
            &s,
            &world,
            s.input(&json!({ "type": "ui", "kind": "outside.gone", "payload": { "browser": "edge" } })),
            10,
            &mut answer,
        );
        assert!(seen.is_empty());
        outside.set(false);
        world.profiles.borrow_mut().clear();
        let gone = s.input(&json!({ "type": "ui", "kind": "outside.gone", "payload": { "browser": "chrome" } }));
        pump_holding(&s, &world, gone, 10, &mut answer);
        assert_eq!(s.core().shown_in(1).as_deref(), Some("c"), "linked {linked}: {:?}", s.done());
        assert_eq!(named(&acts(&world), "setOutside").last(), Some(&json!(["setOutside", 1, null, null, null])));
    }
}

#[test]
fn a_page_picked_over_an_app_its_browser_outside_parks_the_app_for_its_card() {
    let (s, world, _) = world("brave");
    let mut answer = |c: &Command| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => Some(json!({ "linked": false, "why": "outside" })),
        c => Some(opens(&s, c)),
    };
    pump_holding(&s, &world, pick(&s, "n", 1), 10, &mut answer);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
    let (seen, _) = pump_holding(&s, &world, pick(&s, "c", 1), 10, &mut answer);
    assert_eq!(kinds(&seen), ["waker ensureLinked", "engine parkShown"]);
    assert_eq!((s.core().shown_in(1), s.core().card_item(1).as_deref()), (None, Some("c")));
}

// ---- a split shown last ----

#[test]
fn a_split_with_a_page_of_another_browser_shown_last_waits_for_it_and_comes_without_it_when_it_doesnt_start() {
    for why in ["", "start", "outside"] {
        let (s, world, lib) = world("chrome");
        lib.put("splits", "sp", json!({ "panes": ["c", "n"] }));
        let boxes = [("c", 260.0), ("n", 886.0)].map(|(i, x)| (i.to_string(), Rect::new(x, 8.0, 618.0, 933.0)));
        *world.panes.borrow_mut() = Some(("sp".into(), boxes.to_vec()));
        let laid = std::cell::RefCell::new(Vec::new());
        let (_, _) = starts(&s, &world, &mut |c| match c {
            Command::Waker { op, .. } if op == "ensureLinked" && why.is_empty() => {
                world.profiles.borrow_mut().push("p-1".into());
                Some(json!({ "linked": true, "profile": "p-1" }))
            }
            Command::Waker { op, .. } if op == "ensureLinked" => Some(json!({ "linked": false, "why": why })),
            Command::Engine { op, args } if op == "setLayout" => {
                laid.borrow_mut().push(args["main"].clone());
                Some(lays_out(&s, args))
            }
            c => Some(opens(&s, c)),
        });
        let main = laid.borrow().first().cloned();
        let kind = main.as_ref().and_then(|m| m["kind"].as_str()).map(str::to_string);
        assert_eq!(s.core().why_of_pane("c"), why, "for its box: {:?}", s.done());
        assert_eq!(kind.as_deref(), Some(if why.is_empty() { "chrome" } else { "app" }), "{why}: {:?}", s.done());
        assert_eq!(s.core().card_item(1), None, "{why}: no card over the panes that are there");
        assert_eq!(s.core().shown_in(1).as_deref(), Some(if why.is_empty() { "c" } else { "n" }), "{why}");
    }
}

#[test]
fn a_split_of_pages_whose_browser_is_open_outside_margin_gets_one_card() {
    let (s, world, lib) = world("chrome");
    lib.put(
        "tabs",
        "d",
        json!({ "spaceId": "s1", "lastUsed": 3, "title": "Other", "url": "https://b/", "target": page("chrome") }),
    );
    lib.put("splits", "sp", json!({ "panes": ["c", "d"] }));
    let (seen, _) = starts(&s, &world, &mut |c| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => Some(json!({ "linked": false, "why": "outside" })),
        c => Some(opens(&s, c)),
    });
    assert_eq!(kinds(&seen), ["waker ensureLinked"], "asked once for both");
    assert_eq!(s.core().card_item(1).as_deref(), Some("c"));
    assert_eq!(named(&acts(&world), "setOutside").len(), 1);
    assert_eq!((s.core().shown_in(1), s.core().hosting(), s.core().resuming()), (None, None, None));
}

// Its browser quit then, asked by Margin: the page left out of its split comes by itself, the app beside it keeping the keys.
#[test]
fn a_split_left_without_its_page_gets_it_once_its_browser_quit() {
    let (s, world, lib) = world("chrome");
    lib.put("splits", "sp", json!({ "panes": ["c", "n"] }));
    let boxes = [("c", 260.0), ("n", 886.0)].map(|(i, x)| (i.to_string(), Rect::new(x, 8.0, 618.0, 933.0)));
    *world.panes.borrow_mut() = Some(("sp".into(), boxes.to_vec()));
    let outside = Cell::new(true);
    let mut answer = |c: &Command| match c {
        Command::Waker { op, .. } if op == "ensureLinked" && outside.get() => {
            Some(json!({ "linked": false, "why": "outside" }))
        }
        Command::Waker { op, .. } if op == "ensureLinked" => {
            world.profiles.borrow_mut().push("p-1".into());
            Some(json!({ "linked": true, "profile": "p-1" }))
        }
        Command::Engine { op, args } if op == "setLayout" => Some(lays_out(&s, args)),
        c => Some(opens(&s, c)),
    };
    starts(&s, &world, &mut answer);
    assert_eq!(s.core().unopened_in(1, "sp"), ["c"], "{:?}", s.done());
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
    let gone = |b: &str| s.input(&json!({ "type": "ui", "kind": "outside.gone", "payload": { "browser": b } }));
    let (seen, _) = pump_holding(&s, &world, gone("edge"), 10, &mut answer);
    assert!(seen.is_empty(), "another browser's: {seen:?}");
    outside.set(false);
    acts(&world);
    let (seen, _) = pump_holding(&s, &world, gone("chrome"), 10, &mut answer);
    assert!(kinds(&seen).contains(&"engine setLayout".to_string()), "{seen:?} {:?}", s.done());
    // (Its box a loader while its browser starts, the app's window not held back; the cover over once they're laid out.)
    let covers: Vec<Value> = named(&acts(&world), "setPanesCover").into_iter().map(|c| c[2].clone()).collect();
    let its = json!([["c", "Last page", "com.google.Chrome", true], ["n", "Notes", "com.apple.Notes", false]]);
    assert_eq!(covers, [its, json!([])]);
    assert_eq!(s.core().unopened_in(1, "sp"), Vec::<String>::new(), "{:?}", s.done());
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"), "the pane in use kept");
    let (seen, _) = pump_holding(&s, &world, gone("chrome"), 10, &mut answer);
    assert!(seen.is_empty(), "nothing left out any more: {seen:?}");
}

// Cards in two windows: the one in front shows its page, the other waits until it is.
#[test]
fn only_the_window_in_front_shows_its_page_as_its_browser_quits() {
    let (s, world, lib) = world("chrome");
    lib.put("windows", "2", json!({ "spaceId": "s1" }));
    let d = json!({ "spaceId": "s1", "lastUsed": 3, "title": "Other", "url": "https://b/", "target": page("chrome") });
    lib.put("tabs", "d", d);
    let outside = Cell::new(true);
    let mut answer = |c: &Command| match c {
        Command::Waker { op, .. } if op == "ensureLinked" && outside.get() => {
            Some(json!({ "linked": false, "why": "outside" }))
        }
        Command::Waker { op, .. } if op == "ensureLinked" => Some(json!({ "linked": true, "profile": "p-1" })),
        c => Some(opens(&s, c)),
    };
    starts(&s, &world, &mut answer);
    *world.windows.borrow_mut() = vec![2, 1];
    pump_holding(&s, &world, pick(&s, "d", 2), 10, &mut answer);
    assert_eq!((s.core().card_item(1).as_deref(), s.core().card_item(2).as_deref()), (Some("c"), Some("d")));
    outside.set(false);
    let gone = s.input(&json!({ "type": "ui", "kind": "outside.gone", "payload": { "browser": "chrome" } }));
    pump_holding(&s, &world, gone, 10, &mut answer);
    assert_eq!((s.core().shown_in(2).as_deref(), s.core().hosting()), (Some("d"), Some(2)), "{:?}", s.done());
    assert_eq!((s.core().elsewhere_in(1).as_deref(), s.core().card_item(1)), (Some("c"), None));
    *world.windows.borrow_mut() = vec![1, 2];
    let front = s.input(&json!({ "type": "windowFocused", "window": 1 }));
    pump_holding(&s, &world, front, 10, &mut answer);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().hosting()), (Some("c"), Some(1)), "{:?}", s.done());
}

// ---- Safari's preparation behind it ----

#[test]
fn safari_is_made_ready_behind_another_browsers_page_as_behind_an_app() {
    // (Safari the default browser, the page shown last Chrome's: started behind it once that page is there; never its
    // profile taken for one of Safari's.)
    let (s, world, _) = world("chrome");
    s.core().edit(Field::SafariWindows, |st| st.web_browsers.insert("p-1".into(), "chrome".into()));
    let mut answer = |c: &Command| match c {
        Command::Waker { op, args } if op == "ensureLinked" && args.contains_key("browser") => {
            Some(json!({ "linked": true, "profile": "p-1" }))
        }
        Command::Engine { op, .. } if op == "start" => Some(json!({ "started": true })),
        c => Some(opens(&s, c)),
    };
    s.input(&json!({ "type": "options", "options": { "readyAhead": true } }));
    let out = s.input(&json!({ "type": "windowOpened", "window": 1 }));
    let mut next = s.input(&json!({ "type": "call", "id": 7, "flow": "prepareBrowser", "args": { "setting": null } }));
    next.start.splice(0..0, out.start);
    let (seen, _) = pump_holding(&s, &world, next, 40, &mut answer);
    let all = kinds(&seen);
    let at = |k: &str| all.iter().position(|x| x == k);
    assert!(at("ask hostShow").is_some() && at("ask hostShow") < at("engine start"), "{all:?}: {:?}", s.done());
    assert_eq!(s.core().shown_in(1).as_deref(), Some("c"));
}

// ---- a new window's first pick (macOS's ⌘N): small over the one that hosts, that one in view behind it ----

/// `n` shown in window 1, window 2 opened over it with nothing picked in it yet.
fn new_window_over(s: &Session, world: &World, lib: &TestLibrary, held: &mut dyn FnMut(&Command) -> Option<Value>) {
    s.input(&json!({ "type": "options", "options": { "readyAhead": true } }));
    pump_holding(s, world, pick(s, "n", 1), 10, held);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().hosting()), (Some("n"), Some(1)), "{:?}", s.done());
    lib.put("windows", "2", json!({ "spaceId": "s1" }));
    *world.windows.borrow_mut() = vec![2, 1];
    world.new_windows.borrow_mut().push(2);
    acts(world);
}

fn keys_in(s: &Session) -> Value {
    s.input(&json!({ "type": "runKey", "name": "palette", "repeat": false })).reply.unwrap_or(Value::Null)["window"]
        .clone()
}

#[test]
fn a_new_windows_page_waits_for_its_browser_behind_its_own_loader_the_window_under_it_left() {
    for linked in [true, false] {
        let (s, world, lib) = world("chrome");
        let mut held = |c: &Command| match c {
            Command::Waker { op, .. } if op == "ensureLinked" => None,
            c => Some(opens(&s, c)),
        };
        new_window_over(&s, &world, &lib, &mut held);
        let (seen, waits) = pump_holding(&s, &world, pick(&s, "c", 2), 10, &mut held);
        let a = acts(&world);
        let its: Vec<Value> = named(&a, "setShowing").into_iter().filter(|v| v[1] == json!(2)).collect();
        assert!(
            !its.is_empty() && its.iter().all(|v| v[2] == json!("Last page")),
            "its loader at once, never off: {its:?}"
        );
        assert_eq!(
            kinds(&seen).iter().filter(|k| *k == "engine parkShown").count(),
            1,
            "the app under it put away once"
        );
        assert_eq!((s.core().hosting(), s.core().elsewhere_in(1).as_deref()), (Some(2), Some("n")));
        assert_eq!(keys_in(&s), json!(2), "Margin's keys its own while it waits");
        let said = if linked {
            json!({ "linked": true, "profile": "p-1" })
        } else {
            json!({ "linked": false, "why": "start" })
        };
        pump_holding(&s, &world, s.answer(waits[0].0, said), 10, &mut held);
        if linked {
            assert_eq!((s.core().shown_in(2).as_deref(), s.core().hosting()), (Some("c"), Some(2)), "{:?}", s.done());
        } else {
            assert_eq!(s.core().card_item(2).as_deref(), Some("c"), "{:?}", s.done());
            assert_eq!(s.core().hosting(), None);
        }
        assert_eq!(keys_in(&s), json!(2));
    }
}

#[test]
fn a_new_windows_pick_has_the_keys_while_its_on_its_way_and_when_it_cant_be_shown() {
    let (s, world, lib) = world("chrome");
    let m = json!({ "spaceId": "s1", "lastUsed": 1, "title": "Mail", "target": app("com.apple.mail", "Mail") });
    lib.put("tabs", "m", m);
    let mut held = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" && args["target"]["bundle"] == json!("com.apple.mail") => None,
        c => Some(opens(&s, c)),
    };
    new_window_over(&s, &world, &lib, &mut held);
    let out = pick(&s, "m", 2);
    assert_eq!(keys_in(&s), json!(2), "from the pick on");
    let (_, waits) = pump_holding(&s, &world, out, 10, &mut held);
    assert_eq!(keys_in(&s), json!(2), "as it opens");
    pump_holding(&s, &world, s.answer(waits[0].0, json!({ "failed": "launch", "why": "words" })), 10, &mut held);
    assert_eq!(s.core().card_item(2).as_deref(), Some("m"), "{:?}", s.done());
    assert_eq!((s.core().hosting(), keys_in(&s)), (None, json!(2)), "never the window under it again");
    assert_eq!(s.core().elsewhere_in(1).as_deref(), Some("n"), "whose app is there once it's in front");
}

#[test]
fn a_space_switched_to_in_a_new_window_shows_nothing_until_something_is_picked() {
    let (s, world, lib) = world("chrome");
    let mut held = |c: &Command| Some(opens(&s, c));
    new_window_over(&s, &world, &lib, &mut held);
    let to = |s: &Session| {
        s.input(&json!({ "type": "library", "request": { "type": "setSpace", "spaceId": "s1", "item": "n", "windowId": 2 } }))
    };
    let (seen, _) = pump_holding(&s, &world, to(&s), 10, &mut held);
    assert!(kinds(&seen).is_empty(), "{seen:?}");
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().hosting()), (Some("n"), Some(1)), "that one as it was");
    assert_eq!((s.core().shown_in(2), world.new_windows.borrow().clone()), (None, vec![2]), "small still");
    pump_holding(&s, &world, pick(&s, "n", 2), 10, &mut held);
    assert_eq!((s.core().shown_in(2).as_deref(), s.core().hosting()), (Some("n"), Some(2)), "{:?}", s.done());
}
