//! Margin's windows on Desktops of their own (desks.rs), through the re-entrant test adapter: window 1 on the first, 2 on one
//! of its own. What each shows stays as it is while the other's in use; an item is in one of them only; and a second window
//! has a Safari window of its own for a profile's pages while the main one is in view in the other.

use std::cell::Cell;

use super::requests_tests::{acts, item, kinds, named, pick, pump, space, usual};
use super::*;

const SAFARI: &str = "safari:p8010";

fn web(browser: &str, url: &str) -> Value {
    json!({ "title": url, "url": url, "target": { "kind": "web", "browser": browser, "profile": null } })
}

/// An engine that shows what it's asked to, and the copies that make its windows: each a number of its own, from 90.
struct Engine {
    next: Cell<i64>,
}

impl Engine {
    fn window(&self, s: &Session, world: &World, target: &Value) -> String {
        let text = |k: &str| target[k].as_str().unwrap_or("").to_string();
        let p = text("profile");
        let id = match text("kind").as_str() {
            "app" => format!("app:{}", text("bundle")),
            "safari" => match text("role").as_str() {
                "" | "main" => format!("safari:{p}"),
                role => format!("safari:{p}#{role}"),
            },
            kind => format!("{kind}:{p}@{}", text("item")),
        };
        if !world.hosted.borrow().contains(&id) {
            world.hosted.borrow_mut().push(id.clone());
            let n = self.next.replace(self.next.get() + 1);
            s.core().edit(Field::SafariWindows, |st| match text("kind").as_str() {
                "app" => {}
                "safari" => {
                    st.safari_windows.insert((p.clone(), host_id::safari_role(&id)), n);
                }
                _ => {
                    st.item_windows.insert(text("item"), (p.clone(), n));
                }
            });
        }
        id
    }

    fn answer(&self, s: &Session, world: &World, c: &Command) -> Value {
        let gone = |host: &Value| world.hosted.borrow_mut().retain(|h| Some(h.as_str()) != host.as_str());
        match c {
            Command::Engine { op, args } if op == "open" => {
                json!({ "shown": self.window(s, world, &args["target"]), "placed": true })
            }
            Command::Engine { op, args } if op == "show" => json!({ "shown": args["host"], "placed": true }),
            Command::Engine { op, args } if op == "forget" => {
                gone(&args["host"]);
                json!({})
            }
            Command::Engine { op, args } if op == "setLayout" => {
                let extras = args["extras"].as_array().into_iter().flatten().map(|e| &e["target"]);
                let rows: Vec<Value> = std::iter::once(&args["main"])
                    .chain(extras)
                    .map(|t| self.window(s, world, t))
                    .map(|id| json!([id, { "shown": id, "placed": true }, "shown"]))
                    .collect();
                json!({ "results": rows })
            }
            c => usual(c),
        }
    }

    fn run(&self, s: &Session, world: &World, out: Out) -> Vec<Command> {
        pump(s, world, out, &mut |c| self.answer(s, world, c))
    }

    /// Another of Margin's windows in front.
    fn front(&self, s: &Session, world: &World, w: i64) -> Vec<Command> {
        world.windows.borrow_mut().retain(|o| *o != w);
        world.windows.borrow_mut().insert(0, w);
        self.run(s, world, s.input(&json!({ "type": "windowFocused", "window": w })))
    }

    fn picks(&self, s: &Session, world: &World, i: &str, w: i64) -> Vec<Command> {
        let seen = self.run(s, world, pick(s, i, w));
        assert_eq!(s.core().shown_in(w).as_deref(), Some(i), "{:?}", s.done());
        seen
    }
}

/// Apps `a` and `b`, Safari's pages `s1` to `s3`, Chrome's `c1` and `c2`; window 1 in front.
fn world() -> (Session, Rc<World>, Rc<TestLibrary>, Engine) {
    let (s, world, lib) = session();
    let options = json!({
        "browsers": ["safari", "chrome"], "itemWindows": ["chrome"], "itemWindowType": "popup", "anyBrowserProfile": true,
        "readyAhead": true,
    });
    assert_eq!(s.input(&json!({ "type": "options", "options": options })).error, None);
    space(&lib, "sp", 1);
    lib.put("windows", "2", json!({ "spaceId": "sp" }));
    for i in ["a", "b"] {
        let app = json!({ "kind": "app", "bundleId": format!("com.{i}"), "name": i.to_uppercase() });
        item(&lib, i, json!({ "title": "", "target": app }));
    }
    for i in ["s1", "s2", "s3"] {
        item(&lib, i, web("safari", &format!("https://{i}/")));
    }
    for i in ["c1", "c2"] {
        item(&lib, i, web("chrome", &format!("https://{i}/")));
    }
    world.profiles.borrow_mut().push("p8010".into());
    *world.windows.borrow_mut() = vec![1, 2];
    world.desks.borrow_mut().insert(2, 1);
    acts(&world);
    (s, world, lib, Engine { next: Cell::new(90) })
}

fn no_change(seen: &[Command]) {
    let of_a_show =
        ["engine open", "engine show", "engine setLayout", "engine parkShown", "engine leave", "ask hostShow"];
    let k = kinds(seen);
    assert!(!k.iter().any(|k| of_a_show.contains(&k.as_str())), "{k:?}");
}

fn shows(seen: &[Command]) -> Vec<Value> {
    let of = |c: &Command| match c {
        Command::Ask { kind, payload, .. } if kind == "hostShow" => Some(payload["windowId"].clone()),
        _ => None,
    };
    seen.iter().filter_map(of).collect()
}

fn opened(seen: &[Command]) -> Vec<Value> {
    let of = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" => Some(args["target"].clone()),
        _ => None,
    };
    seen.iter().filter_map(of).collect()
}

#[test]
fn each_window_keeps_what_it_shows_while_another_is_in_use() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "a", 1);
    let seen = e.front(&s, &world, 2);
    assert_eq!(kinds(&seen), ["engine turn"], "its Desktop, nothing put away on the other");
    assert_eq!((s.core().hosting(), s.core().shown_in(1).as_deref()), (None, Some("a")));
    acts(&world);
    let seen = e.picks(&s, &world, "b", 2);
    assert_eq!(kinds(&seen), ["engine open"]);
    let of_the_other: Vec<Value> = acts(&world).into_iter().filter(|a| a[1] == json!(1)).collect();
    assert!(of_the_other.is_empty(), "nothing said to the window on the other Desktop: {of_the_other:?}");
    for (w, its) in [(1, "a"), (2, "b"), (1, "a")] {
        let seen = e.front(&s, &world, w);
        no_change(&seen);
        assert_eq!((s.core().hosting(), s.core().shown_in(w).as_deref()), (Some(w), Some(its)));
        assert_eq!((s.core().elsewhere_in(1), s.core().elsewhere_in(2)), (None, None));
        assert_eq!(world.shown.borrow().clone(), Some(format!("app:com.{its}")));
    }
    // Another item in the one in use: the other one's stays.
    e.picks(&s, &world, "s1", 1);
    assert_eq!(s.core().shown_in(2).as_deref(), Some("b"));
}

#[test]
fn an_item_picked_in_one_leaves_the_other_with_its_card_until_its_in_front() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "a", 1);
    e.front(&s, &world, 2);
    acts(&world);
    let seen = e.picks(&s, &world, "a", 2);
    assert_eq!(kinds(&seen)[0], "engine leave", "{:?}", kinds(&seen));
    assert_eq!((s.core().shown_in(1), s.core().elsewhere_in(1).as_deref()), (None, Some("a")));
    assert_eq!(named(&acts(&world), "setElsewhere"), [json!(["setElsewhere", 1, "A", "com.a", null])]);
    e.front(&s, &world, 1);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().elsewhere_in(2).as_deref()), (Some("a"), Some("a")));
}

#[test]
fn a_second_windows_page_of_the_same_profile_has_a_safari_window_of_its_own() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "s1", 1);
    e.front(&s, &world, 2);
    let seen = e.picks(&s, &world, "s2", 2);
    let target = &opened(&seen)[0];
    assert_eq!((target["profile"].clone(), target["role"].clone()), (json!("p8010"), json!("pane4")), "{target}");
    assert_eq!(s.core().open_item("s2").map(|o| o.host), Some(format!("{SAFARI}#pane4")));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("s1"), "the other one's page as it was");
    // Its next ones in the same window; the first one's in the main window.
    let seen = e.picks(&s, &world, "s3", 2);
    assert_eq!((opened(&seen).len(), shows(&seen)), (0, vec![json!(91)]));
    e.front(&s, &world, 1);
    // A page last shown in the other's window, which shows another one now: brought here, the other's window left alone.
    let seen = e.picks(&s, &world, "s2", 1);
    assert_eq!(shows(&seen), [json!(90)], "its tab goes to this one's window");
    assert_eq!(s.core().open_item("s2").map(|o| o.host), Some(SAFARI.to_string()));
    assert_eq!(s.core().shown_in(2).as_deref(), Some("s3"));
    // The one the other shows: that has its card, and this one its tab.
    let seen = e.picks(&s, &world, "s3", 1);
    assert_eq!(s.core().elsewhere_in(2).as_deref(), Some("s3"), "{:?}", kinds(&seen));
}

#[test]
fn a_second_windows_own_safari_window_stays_while_its_page_is_on_the_way_and_as_long_as_one_is_in_it() {
    let (s, world, _lib, e) = world();
    let there = || s.core().read(|x| x.safari_windows.contains_key(&("p8010".to_string(), Role::Pane(4))));
    let looks = |at: f64| {
        world.now.set(at);
        e.run(&s, &world, s.input(&json!({ "type": "sweepPaneWindows" })));
    };
    // Made, and nothing open in it yet.
    s.core().edit(Field::SafariWindows, |x| x.safari_windows.insert(("p8010".to_string(), Role::Pane(4)), 91));
    looks(100.0);
    looks(159.0);
    assert!(there(), "its page can be on the way");
    looks(160.0);
    assert!(!there(), "none came: closed");
    // With one in it, shown or not.
    e.picks(&s, &world, "s1", 1);
    e.front(&s, &world, 2);
    e.picks(&s, &world, "s2", 2);
    e.picks(&s, &world, "a", 2);
    looks(300.0);
    looks(900.0);
    assert!(there() && s.core().open_item("s2").is_some());
}

#[test]
fn a_split_in_a_second_window_has_its_own_windows_too() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "s1", 1);
    e.front(&s, &world, 2);
    let extras = json!([["s3", "pane", 900, 8, 300, 933]]);
    let args = json!({ "window": 2, "main": "s2", "mainRect": null, "extras": extras, "focused": null, "split": null });
    let seen = e.run(&s, &world, s.input(&json!({ "type": "call", "id": 1, "flow": "applyLayout", "args": args })));
    let laid = seen.iter().find_map(|c| match c {
        Command::Engine { op, args } if op == "setLayout" => Some(args.clone()),
        _ => None,
    });
    let laid = laid.expect("laid out");
    assert_eq!((&laid["main"]["role"], &laid["extras"][0]["target"]["role"]), (&json!("pane4"), &json!("pane5")));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("s1"));
}

#[test]
fn a_page_with_a_window_to_itself_that_cant_come_over_is_made_again_around_its_page() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "c1", 1);
    e.picks(&s, &world, "c2", 1);
    e.front(&s, &world, 2);
    // (Chrome shows `c2` on the other Desktop: `c1`'s window can't leave it alone.)
    world.stuck.borrow_mut().push(("chrome:p8010@c1".into(), 2));
    let seen = e.picks(&s, &world, "c1", 2);
    let k = kinds(&seen);
    let at = |n: &str| k.iter().position(|x| x == n).unwrap_or(usize::MAX);
    assert!(at("engine forget") < at("engine open") && at("engine open") < at("ask closeWindow"), "{k:?}");
    assert_eq!(s.core().read(|st| st.item_windows.get("c1").cloned()), Some(("p8010".into(), 92)));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("c2"));
}

#[test]
fn a_show_that_the_person_left_for_another_desktop_waits_for_them_to_be_back() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "a", 1);
    // Picked, and gone to the other Desktop before its turn.
    let out = pick(&s, "b", 1);
    *world.windows.borrow_mut() = vec![2, 1];
    let seen = e.run(&s, &world, out);
    assert!(opened(&seen).is_empty(), "never opened unseen: {:?}", kinds(&seen));
    assert_eq!((s.core().elsewhere_in(1).as_deref(), s.core().requested_in(1)), (Some("b"), None));
    e.front(&s, &world, 1);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().elsewhere_in(1)), (Some("b"), None), "{:?}", s.done());
}

#[test]
fn one_closed_on_another_desktop_lets_go_of_what_it_shows_and_nothing_else() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "a", 1);
    e.front(&s, &world, 2);
    e.picks(&s, &world, "b", 2);
    let out = s.input(&json!({ "type": "windowClosing", "window": 1, "then": 5 }));
    let seen = e.run(&s, &world, out);
    assert_eq!(kinds(&seen), ["engine leave", "done"]);
    world.windows.borrow_mut().retain(|w| *w != 1);
    let seen = e.run(&s, &world, s.input(&json!({ "type": "windowClosed", "window": 1, "quitting": false })));
    no_change(&seen);
    assert_eq!((s.core().hosting(), s.core().shown_in(2).as_deref()), (Some(2), Some("b")));
    assert!(s.core().live().is_empty());
}

#[test]
fn one_gone_at_once_is_let_go_of_all_the_same() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "a", 1);
    e.front(&s, &world, 2);
    e.picks(&s, &world, "b", 2);
    world.windows.borrow_mut().retain(|w| *w != 1);
    let seen = e.run(&s, &world, s.input(&json!({ "type": "windowClosed", "window": 1, "quitting": false })));
    assert_eq!(kinds(&seen).iter().filter(|k| *k == "engine leave").count(), 1);
    assert!(s.core().live().is_empty() && s.core().shown_in(2).as_deref() == Some("b"));
}

#[test]
fn an_app_that_quits_leaves_the_window_that_showed_it_at_its_launcher() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "a", 1);
    e.front(&s, &world, 2);
    e.picks(&s, &world, "b", 2);
    acts(&world);
    world.hosted.borrow_mut().retain(|h| h != "app:com.a");
    let out = s.input(&json!({ "type": "hostEvent", "kind": "quitByUser", "host": "app:com.a" }));
    e.run(&s, &world, out);
    assert_eq!((s.core().shown_in(1), s.core().shown_in(2).as_deref()), (None, Some("b")));
    assert!(named(&acts(&world), "setHosting").contains(&json!(["setHosting", 1, false])));
    let seen = e.front(&s, &world, 1);
    no_change(&seen);
    assert_eq!(s.core().hosting(), None);
}

#[test]
fn the_same_desktops_windows_are_as_they_were() {
    let (s, world, _lib, e) = world();
    world.desks.borrow_mut().clear();
    e.picks(&s, &world, "s1", 1);
    let seen = e.front(&s, &world, 2);
    assert_eq!(kinds(&seen), ["engine parkShown"]);
    let seen = e.picks(&s, &world, "s2", 2);
    assert!(!kinds(&seen).contains(&"engine turn".to_string()));
    assert_eq!(s.core().open_item("s2").map(|o| o.host), Some(SAFARI.to_string()), "the profile's main window");
    assert_eq!(s.core().elsewhere_in(1).as_deref(), Some("s1"));
}

/// Window 2's Desktop taken away: macOS has it on the first one, with window 1.
fn taken_away(world: &World) {
    world.desks.borrow_mut().clear();
}

#[test]
fn a_desktop_taken_away_leaves_its_window_with_a_card_under_the_one_in_use() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "a", 1);
    e.front(&s, &world, 2);
    e.picks(&s, &world, "b", 2);
    e.front(&s, &world, 1);
    taken_away(&world);
    let seen = e.front(&s, &world, 1);
    assert_eq!(kinds(&seen), ["engine leave"]);
    assert_eq!((s.core().hosting(), s.core().shown_in(1).as_deref()), (Some(1), Some("a")));
    assert_eq!((s.core().shown_in(2), s.core().elsewhere_in(2).as_deref()), (None, Some("b")));
    assert!(s.core().live().is_empty());
    // In front: as any two windows on one Desktop.
    e.front(&s, &world, 2);
    assert_eq!((s.core().hosting(), s.core().shown_in(2).as_deref()), (Some(2), Some("b")), "{:?}", s.done());
    assert_eq!(s.core().elsewhere_in(1).as_deref(), Some("a"));
}

#[test]
fn the_desktop_in_use_taken_away_its_window_goes_on_with_what_it_shows() {
    let (s, world, _lib, e) = world();
    e.picks(&s, &world, "a", 1);
    e.front(&s, &world, 2);
    e.picks(&s, &world, "b", 2);
    taken_away(&world);
    let seen = e.front(&s, &world, 2);
    assert_eq!(kinds(&seen)[..2], ["engine turn", "engine leave"], "{:?}", kinds(&seen));
    assert_eq!((s.core().hosting(), s.core().shown_in(2).as_deref()), (Some(2), Some("b")), "{:?}", s.done());
    assert_eq!(s.core().elsewhere_in(1).as_deref(), Some("a"));
    assert!(s.core().live().is_empty());
}
