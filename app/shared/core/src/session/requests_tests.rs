//! The library's requests, `show`, `close`, `openApp`, the choice of host and profile and the engine's window asks
//! (requests.rs, hosting.rs) through the re-entrant test adapter: what each flow asks of Margin's windows, the engine,
//! the copies, the library (the core's own object: its edits the rules', their requests back through its sink) and the
//! Swift flows not moved yet, in order. (The same flows are compared against the deleted Swift on generated vectors in
//! the step's harness; these pin the shapes.)

use super::*;

/// The commands a run handed out, each answered by `answer` after the run's tick; deadlines ticked on the world's clock
/// when nothing else is left. (A library edit is no command: the library's perform, made in the flow's turn.)
pub(super) fn pump(s: &Session, world: &World, first: Out, answer: &mut dyn FnMut(&Command) -> Value) -> Vec<Command> {
    let mut seen = Vec::new();
    let mut out = first;
    for _ in 0..10_000 {
        let starts = std::mem::take(&mut out.start);
        if starts.is_empty() {
            if out.ready {
                out = s.tick(0.0);
                continue;
            }
            match out.deadline {
                Some(at) => {
                    world.now.set(at);
                    out = s.tick(at);
                    continue;
                }
                None => break,
            }
        }
        let mut later = Vec::new();
        for (id, c) in starts {
            seen.push(c.clone());
            let a = answer(&c);
            engine_after(world, &c, &a);
            later.push((id, a));
        }
        let mut next = s.tick(0.0);
        for (id, a) in later {
            let o = s.answer(id, a);
            next.start.extend(o.start);
            next.ready |= o.ready;
            next.deadline = o.deadline;
        }
        out = next;
    }
    seen
}

/// What the engine shows after an operation (its `shown`, read by the hosting's settle): what an open or show showed,
/// nothing after a park; the rest leave it.
pub(super) fn engine_after(world: &World, c: &Command, a: &Value) {
    if let Command::Engine { op, args } = c {
        match op.name() {
            "turn" => world.turned(args["window"].as_i64().unwrap_or(0)),
            "leave" => {
                world.shown_on.borrow_mut().remove(&args["desk"].as_i64().unwrap_or(0));
            }
            "open" | "show" | "prepare" => {
                if let Some(id) = a.get("shown").and_then(Value::as_str)
                    && op != "prepare"
                {
                    *world.shown.borrow_mut() = Some(id.to_string());
                }
            }
            "setLayout" => {
                // (The layout's first result shown is the one shown: its main.)
                let main = a.get("results").and_then(Value::as_array).and_then(|r| r.first());
                if let Some(id) = main.and_then(|r| r.get(0)).and_then(Value::as_str)
                    && main.and_then(|r| r.get(1)).and_then(|v| v.get("shown")).is_some()
                {
                    *world.shown.borrow_mut() = Some(id.to_string());
                }
            }
            "parkShown" => *world.shown.borrow_mut() = None,
            _ => {}
        }
    }
}

/// The usual answers: the engine's open shown, a copy's hostShow a tab.
pub(super) fn usual(c: &Command) -> Value {
    match c {
        Command::Engine { op, args } if op == "open" => {
            json!({ "shown": json::string(json::object(args.get("target")).and_then(|t| t.get("kind"))).map(|k| if k == "app" { format!("app:{}", args["target"]["bundle"].as_str().unwrap_or("")) } else { format!("safari:{}", args["target"]["profile"].as_str().unwrap_or("")) }), "placed": true })
        }
        Command::Ask { kind, .. } if kind == "hostShow" => json!({ "result": { "tabId": 501, "created": true } }),
        Command::Ask { kind, .. } if kind == "newWindow" => json!({ "result": { "windowId": 90, "state": "normal" } }),
        Command::Waker { op, .. } if op == "ensureLinked" => json!({ "linked": true }),
        _ => json!({ "result": {} }),
    }
}

/// As `usual`, with the profile's Safari window there once the engine opened it: its copy makes it as the engine asks.
fn safari_opens(s: &Session, c: &Command) -> Value {
    if let Command::Engine { op, args } = c
        && op == "open"
        && args["target"]["kind"] == json!("safari")
    {
        let p = args["target"]["profile"].as_str().unwrap_or("").to_string();
        s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert((p, Role::Main), 90));
    }
    usual(c)
}

pub(super) fn kinds(cs: &[Command]) -> Vec<String> {
    cs.iter()
        .map(|c| match c {
            Command::Ask { kind, .. } => format!("ask {kind}"),
            Command::Run { .. } => "run".into(),
            Command::Engine { op, .. } => format!("engine {}", op.name()),
            Command::Waker { op, .. } => format!("waker {op}"),
            Command::Reply { .. } => "reply".into(),
            Command::Done { .. } => "done".into(),
            Command::Cancel { .. } => "cancel".into(),
        })
        .collect()
}

pub(super) fn acts(world: &World) -> Vec<Value> {
    std::mem::take(&mut *world.acts.borrow_mut())
}

pub(super) fn named(acts: &[Value], name: &str) -> Vec<Value> {
    acts.iter().filter(|a| a[0] == json!(name) || a[1] == json!(name)).cloned().collect()
}

/// The library edits made so far (`["perform", action, payload]`), taken out of the acts (the rest left).
pub(super) fn performed(world: &World) -> Vec<Value> {
    let mut acts = world.acts.borrow_mut();
    let (edits, rest): (Vec<Value>, Vec<Value>) = acts.drain(..).partition(|a| a[0] == json!("perform"));
    *acts = rest;
    edits
}

/// A space and the window showing it, as stored.
pub(super) fn space(lib: &TestLibrary, id: &str, window: i64) {
    lib.put(
        "spaces",
        id,
        json!({ "name": id, "emoji": "", "color": "", "order": 0, "browser": "safari", "profile": null }),
    );
    lib.put("windows", &window.to_string(), json!({ "spaceId": id }));
}

pub(super) fn item(lib: &TestLibrary, id: &str, v: Value) {
    lib.put("tabs", id, v);
}

#[test]
fn a_show_request_drawn_in_front_at_once_then_an_app_hosted() {
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.Notes".into(), "Notes".into());
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "" }, "title": "N" }));
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    assert!(out.ready && out.start.is_empty(), "handled in the queue, after the caller's code");
    assert_eq!(s.core().requested_in(1).as_deref(), Some("a1"), "in front at once");
    let a = acts(&world);
    assert_eq!(a, [json!(["changed"])], "(no card there to hide: card.rs, the core's own)");
    let seen = pump(&s, &world, out, &mut usual);
    assert_eq!(kinds(&seen), ["engine open"]);
    let Command::Engine { args, .. } = &seen[0] else { panic!() };
    assert_eq!(args["target"], json!({ "kind": "app", "bundle": "com.apple.Notes" }));
    assert_eq!(
        (args["window"].clone(), args["item"].clone(), args["space"].clone()),
        (json!(1), json!("a1"), json!(7))
    );
    assert_eq!(s.done(), ["app:com.apple.Notes: shown"]);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a1"));
    assert_eq!(s.core().open_item("a1"), Some(OpenItem { host: "app:com.apple.Notes".into(), profile: None }));
    assert_eq!(s.core().requested_in(1), None);
    assert_eq!(s.core().label("app:com.apple.Notes").as_deref(), Some("Notes"));
    let a = acts(&world);
    // (The loader with the app's name and icon, cleared once it's shown; the loading bar refreshed; the windows told;
    // the hosting settled after the request: the core's now, nothing to settle, nothing hosting.)
    assert_eq!(
        named(&a, "setShowing"),
        [json!(["setShowing", 1, "Notes", "com.apple.Notes", "usual"]), json!(["setShowing", 1, null, null, "usual"])]
    );
    let order: Vec<String> = a.iter().map(|v| v[1].as_str().or(v[0].as_str()).unwrap_or("").to_string()).collect();
    let at = |n: &str| order.iter().position(|o| o == n).unwrap_or(usize::MAX);
    // (The loading bar refreshed before them is the core's now: nothing loading, no window told.)
    assert!(
        at("changed") < usize::MAX && at("setLoadingTabs") == usize::MAX && at("clearCover") == usize::MAX,
        "{order:?}"
    );
    assert!(s.idle());
}

#[test]
fn a_switch_said_in_the_log_with_its_time_from_the_request_to_its_window_shown() {
    // (docs/HOSTED-WINDOWS-CHROMIUM.md §5's `switch: N ms`, both platforms': the session's clock, the request's arrival
    // to the item shown in that window; never a note of the page's.)
    let (s, world, lib) = session();
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    item(&lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" } }));
    let switches = || -> Vec<String> {
        world.lines.borrow().iter().filter(|l| l.text.contains("switch:")).map(|l| l.text.clone()).collect()
    };
    world.now.set(100.0);
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    pump(&s, &world, out, &mut |c| {
        if matches!(c, Command::Engine { op, .. } if op == "open") {
            world.now.set(100.1234);
        }
        usual(c)
    });
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a1"));
    assert_eq!(switches(), ["hosted: switch: 123 ms (a1 in Margin's window 1)"]);
    assert!(!s.done().iter().any(|l| l.contains("switch:")), "the log's, not a note the page shows");
    // A show that failed: no switch said.
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a2", "windowId": 1 } }));
    pump(&s, &world, out, &mut |c| match c {
        Command::Engine { op, .. } if op == "open" => json!({ "failed": "launch", "why": "no such app" }),
        c => usual(c),
    });
    assert_eq!(switches().len(), 1, "{:?}", switches());
}

#[test]
fn a_show_overtaken_before_it_started_is_skipped_and_a_failed_one_has_its_card() {
    let (s, world, lib) = session();
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    item(&lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" } }));
    s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a2", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Engine { op, .. } if op == "open" => json!({ "failed": "launch", "why": "no such app" }),
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["engine open"]);
    assert_eq!(
        s.done(),
        [
            "a1: not shown, a2 asked for since",
            "app:com.b: launch failed: no such app",
            "Margin's window 1: a2 couldn't be shown: its card (start)"
        ]
    );
    assert_eq!(s.core().shown_in(1), None);
    assert_eq!(s.core().requested_in(1), None, "no longer asked for");
    let a = acts(&world);
    // (And the hosting settled after it: nothing shown, Margin's window not hosting, its launcher.)
    assert_eq!(named(&a, "changed").len(), 4, "two asks, the failure drawing the one before, the settle: {a:?}");
    assert_eq!(s.input(&json!({ "type": "overtaken", "item": "x", "window": 1 })).reply, Some(json!(false)));
}

#[test]
fn a_web_item_its_profiles_window_made_then_its_tab_shown() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    item(
        &lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://a/", "title": "" }),
    );
    let mut made = false;
    let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w1", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Engine { op, .. } if op == "open" => {
            made = true;
            // (The engine asks for the window as it opens: the copy makes it.)
            s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
            json!({ "shown": "safari:s-default", "placed": false })
        }
        c => usual(c),
    });
    assert!(made);
    assert_eq!(kinds(&seen), ["engine open", "ask hostShow"]);
    let Command::Ask { payload, profile, .. } = &seen[1] else { panic!() };
    assert_eq!(profile, "s-default");
    assert_eq!(
        Value::Object(payload.clone()),
        json!({ "windowId": 90, "itemId": "w1", "url": "https://a/", "pinned": false })
    );
    assert_eq!(s.done(), ["safari:p8010: shown (not fitted to the page area)", "w1: shown in Safari window 90"]);
    assert_eq!(
        s.core().open_item("w1"),
        Some(OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) })
    );
    assert_eq!(s.core().read(|st| st.safari_tabs.get("w1").copied()), Some(501));
    let a = acts(&world);
    assert_eq!(
        named(&a, "setShowing")[0],
        json!(["setShowing", 1, "Safari", "com.apple.Safari", "usual"]),
        "no title: Safari's name"
    );
}

#[test]
fn a_pins_open_and_reset_the_four_paths_as_one() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    // An open with no item: one made (in front, bound to the pin), then shown; refused: said.
    let out = s.input(&json!({ "type": "library", "request": { "type": "openPin", "url": "https://p/", "pin": "pin1", "windowId": 1, "spaceId": "sp" } }));
    assert!(pump(&s, &world, out, &mut usual).is_empty());
    assert_eq!(
        performed(&world),
        [
            json!(["perform", "addItem", { "url": "https://p/", "front": true, "spaceId": "sp", "windowId": 1, "pinnedBy": "pin1" }])
        ]
    );
    assert_eq!(s.done().last().map(String::as_str), Some("openPin: no item made (no space)"), "the library has none");
    // A favourite's reset with no item, refused: silent, its own key.
    let n = s.done().len();
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "resetFavorite", "url": "https://f/", "favorite": "fav1" } }),
    );
    assert!(pump(&s, &world, out, &mut usual).is_empty());
    assert_eq!(
        performed(&world),
        [json!(["perform", "addItem", { "url": "https://f/", "front": true, "favoriteId": "fav1" }])]
    );
    assert_eq!(s.done().len(), n, "a reset that made nothing says nothing");
    // A pin's open with a space: its item made, bound to the pin (the library's own), then shown in its window.
    space(&lib, "sp", 1);
    lib.put("pins", "pin1", json!({ "spaceId": "sp", "url": "https://p/", "title": "P", "folderId": null, "pos": 0 }));
    let out = s.input(&json!({ "type": "library", "request": { "type": "openPin", "url": "https://p/", "pin": "pin1", "windowId": 1, "spaceId": "sp" } }));
    let seen = pump(&s, &world, out, &mut |c| safari_opens(&s, c));
    assert_eq!(kinds(&seen), ["engine open", "ask hostShow"]);
    assert_eq!(performed(&world).len(), 1);
    let made = lib.lib.live("tabs").into_iter().find(|(_, v)| v["pinnedBy"] == json!("pin1")).map(|(id, _)| id);
    let Command::Engine { args, .. } = &seen[0] else { panic!() };
    assert!(made.as_deref().is_some_and(|m| m.starts_with("t-")), "{made:?}");
    assert_eq!(args["item"].as_str(), made.as_deref(), "{args:?}");
    assert_eq!(s.core().shown_in(1), made);
    lib.clear();
    // A reset with no address: nothing at all.
    let out = s.input(&json!({ "type": "library", "request": { "type": "resetPin", "item": "w1" } }));
    assert!(pump(&s, &world, out, &mut usual).is_empty());
    // A reset of an open item: its tab back at its address first, then shown.
    item(
        &lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" }, "url": "https://moved/" }),
    );
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) })
    });
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
    world.hosted.borrow_mut().push("safari:s-default".into());
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    s.core().set_hosting(Some(1));
    let out = s.input(&json!({ "type": "library", "request": { "type": "resetPin", "item": "w1", "url": "https://p/", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut usual);
    assert_eq!(kinds(&seen), ["ask hostNavigate", "ask hostShow"], "a tab switch in the window shown");
    let Command::Ask { payload, .. } = &seen[1] else { panic!() };
    assert_eq!(payload["url"], json!("https://p/"), "the pin's address, not the item's");
    // Overtaken (Tirth, 2026-11-23): its tab back at its address still, not shown; the item picked after it is.
    item(
        &lib,
        "w2",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" }, "url": "https://two/" }),
    );
    // (An edited address, `navigateTab`, goes the same way.)
    for kind in ["resetPin", "resetFavorite", "navigateTab"] {
        let n = s.done().len();
        s.input(&json!({ "type": "library", "request": { "type": kind, "item": "w1", "url": "https://p/", "windowId": 1 } }));
        let out =
            s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "w2", "windowId": 1 } }));
        let seen = pump(&s, &world, out, &mut usual);
        assert_eq!(kinds(&seen), ["ask hostNavigate", "ask hostShow"], "{kind}");
        let (Command::Ask { kind: k0, payload: p0, .. }, Command::Ask { payload: p1, .. }) = (&seen[0], &seen[1])
        else {
            panic!()
        };
        assert_eq!(
            (k0.as_str(), p0["itemId"].clone(), p1["itemId"].clone()),
            ("hostNavigate", json!("w1"), json!("w2")),
            "{kind}"
        );
        assert_eq!(s.done()[n], "w1: not shown, w2 asked for since", "{kind}");
        assert_eq!(s.core().shown_in(1).as_deref(), Some("w2"));
    }
}

#[test]
fn a_cycles_pick_of_an_app_not_running_held_and_never_started_when_passed_over() {
    let (s, world, lib) = session();
    world.runs.borrow_mut().insert("com.a".into(), false);
    world.now.set(100.0);
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    item(&lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" } }));
    s.input(&json!({ "type": "cycled", "window": 1 }));
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    let mut first = s.tick(0.0);
    assert!(first.start.is_empty() && first.deadline.is_some(), "held: a sleep, nothing started");
    let _ = out;
    // (The next press passes over it: the hold ends at its next look.)
    world.now.set(100.1);
    s.input(&json!({ "type": "cycled", "window": 1 }));
    s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a2", "windowId": 1 } }));
    first.ready = true;
    let seen = pump(&s, &world, first, &mut usual);
    assert_eq!(s.done()[0], "a1: passed over by the tab keys (com.a not started)");
    assert_eq!(kinds(&seen), ["engine open"], "only the second (com.b's running state unknown: never held)");
    // The hold is counted from the key: asked for a quarter of a second after it (the page had a run of them rest on it),
    // only what's left of it, never a second one.
    for (late, opens_by) in [(0.0, 100.41), (0.25, 100.41), (0.5, 100.51)] {
        let (s, world, lib) = session();
        world.runs.borrow_mut().insert("com.a".into(), false);
        world.now.set(100.0);
        item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
        s.input(&json!({ "type": "cycled", "window": 1 }));
        world.now.set(100.0 + late);
        let request = json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } });
        let out = s.input(&request);
        let mut opened = None;
        pump(&s, &world, out, &mut |c| {
            if matches!(c, Command::Engine { .. }) {
                opened.get_or_insert(world.now.get());
            }
            usual(c)
        });
        let opened = opened.expect("opened");
        assert!((100.35..=opens_by).contains(&opened), "{late} after the key: opened at {opened}");
    }
    // A click (no key) is never held.
    let (s, world, lib) = session();
    world.runs.borrow_mut().insert("com.a".into(), false);
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "a1", "windowId": 1 } }));
    assert_eq!(kinds(&pump(&s, &world, out, &mut usual)), ["engine open"]);
}

/// What's ready run, and what's due by `until`, each command answered as `usual`; the clock is there then. The apps started,
/// and when.
fn started_by(s: &Session, world: &World, first: Out, until: f64) -> Vec<(String, f64)> {
    let mut started = Vec::new();
    let mut out = first;
    for _ in 0..10_000 {
        let starts = std::mem::take(&mut out.start);
        if starts.is_empty() {
            match out.deadline {
                _ if out.ready => out = s.tick(0.0),
                Some(at) if at <= until => {
                    world.now.set(at);
                    out = s.tick(at);
                }
                _ => break,
            }
            continue;
        }
        let mut answers = Vec::new();
        for (id, c) in starts {
            let a = usual(&c);
            engine_after(world, &c, &a);
            if let Command::Engine { op, args } = &c
                && op == "open"
            {
                let bundle = args["target"]["bundle"].as_str().unwrap_or("").to_string();
                let id = format!("app:{bundle}");
                // (One there already is only shown again.)
                if !world.hosted.borrow().contains(&id) {
                    world.hosted.borrow_mut().push(id);
                    started.push((bundle, world.now.get()));
                }
            }
            answers.push((id, a));
        }
        out = s.tick(0.0);
        for (id, a) in answers {
            let o = s.answer(id, a);
            out.start.extend(o.start);
            out.ready |= o.ready;
            out.deadline = o.deadline;
        }
    }
    world.now.set(until);
    started
}

/// Three quick presses of the tab keys in window 1 from 100.0, the page asking for the first row at its press and for `then`
/// at its time, as it does in a run (ui/behaviors/tab-keys.ts). The apps started, and when.
fn a_run(s: &Session, world: &World, first: &Value, then: Option<(&Value, f64)>) -> Vec<(String, f64)> {
    let ask = |r: &Value| s.input(&json!({ "type": "library", "request": r }));
    world.now.set(100.0);
    s.input(&json!({ "type": "cycled", "window": 1 }));
    let mut started = started_by(s, world, ask(first), 100.12);
    for next in [100.24, 100.4] {
        started.extend(started_by(s, world, s.input(&json!({ "type": "cycled", "window": 1 })), next));
    }
    if let Some((r, at)) = then {
        started.extend(started_by(s, world, s.tick(0.0), at));
        started.extend(started_by(s, world, ask(r), 110.0));
    }
    started.extend(started_by(s, world, s.tick(0.0), 110.0));
    started
}

// Three quick presses started the first app 0.35 s after its key: the page asks for nothing the keys only go past, so
// nothing newer said they had (2026-12-29).
#[test]
fn a_run_of_the_tab_keys_starts_the_app_it_rests_on_and_no_other() {
    let app = |n: &str| json!({ "type": "activateTab", "item": n, "windowId": 1 });
    // (The last press at 100.24. Rested on the third, soon or late; back on the first; left with nothing asked for.)
    for (then, at, expected, by) in [
        (Some("c"), 100.5, "com.c", 100.66),
        (Some("c"), 101.1, "com.c", 101.16),
        (Some("a"), 100.5, "com.a", 100.66),
        (None, 0.0, "com.a", 101.31),
    ] {
        let (s, world, lib) = session();
        for n in ["a", "b", "c"] {
            world.runs.borrow_mut().insert(format!("com.{n}"), false);
            item(&lib, n, json!({ "target": { "kind": "app", "bundleId": format!("com.{n}"), "name": n } }));
        }
        let rest = then.map(app);
        let started = a_run(&s, &world, &app("a"), rest.as_ref().map(|r| (r, at)));
        let names: Vec<&str> = started.iter().map(|(b, _)| b.as_str()).collect();
        assert_eq!(names, [expected], "rested on {then:?} at {at}: {:?}", s.done());
        assert!(started[0].1 > 100.55 && started[0].1 <= by, "rested on {then:?} at {at}: started at {}", started[0].1);
        assert_eq!(s.core().shown_in(1).as_deref(), Some(then.unwrap_or("a")));
        assert_eq!(s.core().requested_in(1), None, "nothing left on its way");
    }
}

// A pin or favourite never opened has no item, so its open named nothing newer: the one before it was held out and started.
#[test]
fn a_run_of_the_tab_keys_over_pins_with_no_item_yet_starts_the_last_only() {
    let pin = |n: &str| {
        json!({ "type": "openPin", "windowId": 1, "url": format!("app://com.{n}"), "spaceId": "s1", "pin": n,
            "target": { "kind": "app", "bundleId": format!("com.{n}"), "name": n } })
    };
    let world_of = || {
        let (s, world, lib) = session();
        space(&lib, "s1", 1);
        for n in ["a", "c"] {
            world.runs.borrow_mut().insert(format!("com.{n}"), false);
            lib.put(
                "pins",
                n,
                json!({ "spaceId": "s1", "url": format!("app://com.{n}"), "title": n, "folderId": null, "pos": 0 }),
            );
        }
        (s, world, lib)
    };
    let names = |started: &[(String, f64)]| started.iter().map(|(b, _)| b.clone()).collect::<Vec<_>>();
    let (s, world, lib) = world_of();
    let started = a_run(&s, &world, &pin("a"), Some((&pin("c"), 100.5)));
    assert_eq!(names(&started), ["com.c"], "{:?}", s.done());
    let shown = s.core().shown_in(1).unwrap_or_default();
    assert_eq!(lib.lib.live("tabs").get(&shown).map(|v| v["pinnedBy"].clone()), Some(json!("c")));
    assert_eq!(s.core().requested_in(1), None);
    // One whose turn comes after the next was asked for (the queue busy) makes no item at all.
    let (s, world, lib) = world_of();
    world.now.set(100.0);
    s.input(&json!({ "type": "library", "request": pin("a") }));
    let out = s.input(&json!({ "type": "library", "request": pin("c") }));
    assert_eq!(names(&started_by(&s, &world, out, 110.0)), ["com.c"], "{:?}", s.done());
    assert_eq!(lib.lib.live("tabs").len(), 1);
}

#[test]
fn closing_its_page_closed_the_next_one_shown_and_the_split_around_it_again() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    item(&lib, "w1", json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" } }));
    item(&lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" } }));
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) })
    });
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "w1".into()));
    s.core().edit(Field::Shown, |st| st.shown.insert(2, "a2".into()));
    // (Window 2's split has it as a pane: shown again without it.)
    let pane = Layout {
        main: "a2".into(),
        main_rect: None,
        extras: vec![state::Extra { item: "w1".into(), role: "pane".into(), rect: Rect::ZERO }],
        focused: "a2".into(),
        split: None,
    };
    s.core().edit(Field::Layouts, |st| st.layouts.insert(2, pane));
    world.windows.borrow_mut().push(2);
    let out = s.input(
        &json!({ "type": "library", "request": { "type": "closeTab", "item": "w1", "next": "a2", "windowId": 1 } }),
    );
    let seen = pump(&s, &world, out, &mut usual);
    // (The next item shown in window 1, then the split around it in window 2: window 1's parked first, pictured. Its
    // tab closed by its copy after: closed first, Safari showed its neighbour a moment and the copy's close went ahead
    // of the next show.)
    assert_eq!(kinds(&seen), ["engine open", "engine parkShown", "engine open", "ask hostClose"]);
    assert_eq!(s.done()[0], "w1: closed");
    assert_eq!(s.core().open_item("w1"), None);
    let out = s.input(&json!({ "type": "library", "request": { "type": "unknownKind" } }));
    pump(&s, &world, out, &mut usual);
    assert_eq!(s.done().last().map(String::as_str), Some("unknownKind: nothing to host"));
}

#[test]
fn a_whole_split_closed_with_nothing_next_leaves_the_empty_page_and_shows_nothing_again() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    item(&lib, "w1", json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" } }));
    item(&lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" } }));
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) })
    });
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "w1".into()));
    let split = Layout {
        main: "w1".into(),
        main_rect: None,
        extras: vec![state::Extra { item: "a2".into(), role: "pane".into(), rect: Rect::ZERO }],
        focused: "w1".into(),
        split: Some("sp".into()),
    };
    s.core().edit(Field::Layouts, |st| st.layouts.insert(1, split));
    // (As the library's `close_split` asks: the pane in front with what's next and `whole`, the other `along` it.)
    let mut seen = Vec::new();
    for request in [
        json!({ "type": "closeTab", "item": "w1", "next": null, "whole": true, "windowId": 1 }),
        json!({ "type": "closeTab", "item": "a2", "next": null, "along": "w1", "windowId": 1 }),
    ] {
        let out = s.input(&json!({ "type": "library", "request": request }));
        seen.extend(pump(&s, &world, out, &mut usual));
    }
    assert_eq!(
        kinds(&seen),
        ["ask hostClose", "engine close"],
        "nothing shown again, w1's tab closed by its copy, a2's app by the engine"
    );
    assert_eq!(s.core().layout_of(1), None, "the split's layout gone: the page draws the empty page");
    assert_eq!(s.core().shown_in(1), None);
    assert!(s.done().iter().any(|d| d == "w1: closed") && s.done().iter().any(|d| d == "a2: closed"), "{:?}", s.done());
}

#[test]
fn the_last_page_closed_is_put_away_before_its_copy_closes_its_tab() {
    // (Its copy leaves the window a blank tab, and that one stayed over Margin's own page, with the keys.)
    let closed = |shown: &str, front: &str, next: Value| {
        let (s, world, lib) = session();
        world.profiles.borrow_mut().push("s-default".into());
        item(&lib, "w1", json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" } }));
        item(&lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" } }));
        s.core().edit(Field::Open, |st| {
            st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) })
        });
        s.core().edit(Field::Shown, |st| st.shown.insert(1, front.into()));
        *world.shown.borrow_mut() = Some(shown.into());
        let request = json!({ "type": "closeTab", "item": "w1", "next": next, "windowId": 1 });
        let out = s.input(&json!({ "type": "library", "request": request }));
        kinds(&pump(&s, &world, out, &mut usual))
    };
    let own = "safari:s-default";
    assert_eq!(closed(own, "w1", Value::Null), ["engine parkShown", "ask hostClose"]);
    assert_eq!(closed("app:com.b", "w1", Value::Null), ["ask hostClose"], "another one's shown: that stays");
    assert_eq!(closed(own, "w9", Value::Null), ["ask hostClose"], "its window shows another item's tab: that stays");
    assert!(!closed(own, "w1", json!("a2")).contains(&"engine parkShown".to_string()), "what's next takes over");
}

#[test]
fn a_whole_split_closed_shows_what_comes_next_and_never_the_split_again() {
    let (s, world, lib) = session();
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    item(&lib, "a2", json!({ "target": { "kind": "app", "bundleId": "com.b", "name": "B" } }));
    item(&lib, "a3", json!({ "target": { "kind": "app", "bundleId": "com.c", "name": "C" } }));
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "a1".into()));
    let split = Layout {
        main: "a1".into(),
        main_rect: None,
        extras: vec![state::Extra { item: "a2".into(), role: "pane".into(), rect: Rect::ZERO }],
        focused: "a1".into(),
        split: Some("sp".into()),
    };
    s.core().edit(Field::Layouts, |st| st.layouts.insert(1, split));
    let mut seen = Vec::new();
    for request in [
        json!({ "type": "closeTab", "item": "a1", "next": "a3", "whole": true, "windowId": 1 }),
        json!({ "type": "closeTab", "item": "a2", "next": null, "along": "a1", "windowId": 1 }),
    ] {
        let out = s.input(&json!({ "type": "library", "request": request }));
        seen.extend(pump(&s, &world, out, &mut usual));
    }
    assert_eq!(kinds(&seen).iter().filter(|k| *k == "engine open").count(), 1, "a3 alone: {:?}", kinds(&seen));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a3"));
    assert!(s.core().layout_of(1).is_none_or(|l| !l.has("a2")), "a2 in no layout");
}

#[test]
fn the_profile_fallback_said_once_its_profile_cant_be_opened() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    world.unopenable.borrow_mut().push("s-work".into());
    lib.put("spaces", "sp", json!({ "name": "Work", "order": 1 }));
    item(&lib, "w1", json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-work" }, "spaceId": "sp" }));
    let out = s.input(
        &json!({ "type": "call", "id": 7, "flow": "profileFallback", "args": { "profile": "s-work", "space": "sp" } }),
    );
    let first = out.clone();
    let a = acts(&world);
    assert_eq!(
        a,
        [json!(["push", 1, r#"{"type":"hostNote","kind":"safari-profile","space":"Work"}"#])],
        "said at once"
    );
    let reply = out.start.iter().find_map(|(_, c)| match c {
        Command::Reply { to, value } => Some((*to, value.clone())),
        _ => None,
    });
    assert_eq!(reply, Some((7, json!("s-default"))));
    // Linked or woken: its own; not woken for another reason: its own still (the show says it).
    pump(&s, &world, first, &mut usual);
    let out = s.input(&json!({ "type": "call", "id": 8, "flow": "profileFallback", "args": { "profile": "s-home" } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Waker { .. } => json!({ "linked": false }),
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["waker ensureLinked", "reply"]);
    let Command::Reply { value, .. } = &seen[1] else { panic!() };
    assert_eq!(value, &json!("s-home"));
}

#[test]
fn a_window_asked_of_a_stale_copy_asked_again_once_its_link_is_back() {
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    {
        let mut p = s.core().panes.borrow_mut();
        p.address_for.insert(("s-default".into(), Role::Pane(2)), "HTTPS://pane/".into());
        p.item_for.insert(("s-default".into(), Role::Pane(2)), "w2".into());
    }
    let mut asks = 0;
    let out = s.input(
        &json!({ "type": "call", "id": 1, "flow": "requestWindow", "args": { "profile": null, "role": "pane2" } }),
    );
    assert!(s.core().read(|st| st.requesting.contains("s-default")), "the sweep leaves it alone from the ask");
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "newWindow" => {
            asks += 1;
            if asks == 1 {
                world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
                json!({ "result": null, "error": "a newer copy of Margin is running" })
            } else {
                json!({ "result": { "windowId": 93, "state": "normal", "bounds": { "left": 1, "top": 2, "width": 3, "height": 4 } } })
            }
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask newWindow", "ask newWindow", "waker closeWoken", "reply"]);
    let Command::Ask { payload, .. } = &seen[0] else { panic!() };
    assert_eq!(Value::Object(payload.clone()), json!({ "fullscreen": false, "url": "HTTPS://pane/", "itemId": "w2" }));
    let Command::Reply { value, .. } = &seen[3] else { panic!() };
    assert_eq!(value, &json!({ "id": 93, "bounds": { "x": 1.0, "y": 2.0, "width": 3.0, "height": 4.0 } }));
    assert_eq!(
        s.done(),
        [
            "Safari window for a profile: not made (a newer copy of Margin is running): asked again once its copy's link is back or another copy's (try 2)",
            "Safari window 93 made for hosting (its pane2)"
        ]
    );
    assert_eq!(s.core().safari_window("s-default", Role::Pane(2)), Some(93));
    assert!(s.core().read(|st| st.made.contains(&93) && st.requesting.is_empty()));
    // The window the launch's preparation asks for: a blank page, not in full screen, whatever its role.
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-prep".into());
    s.core().edit(Field::PreparingProfile, |st| st.preparing_profile = Some("s-prep".into()));
    let out = s.input(
        &json!({ "type": "call", "id": 4, "flow": "requestWindow", "args": { "profile": "s-prep", "role": "card" } }),
    );
    let seen = pump(&s, &world, out, &mut usual);
    let Command::Ask { payload, .. } = &seen[0] else { panic!() };
    assert_eq!(Value::Object(payload.clone()), json!({ "fullscreen": false, "url": "about:blank" }));
    // Stale three times, its link replaced each time: asked again twice at most, then given up.
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    let mut n = 0;
    let out = s.input(&json!({ "type": "call", "id": 3, "flow": "requestWindow", "args": { "profile": "s-default", "role": "main" } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { .. } => {
            n += 1;
            world.epochs.borrow_mut().insert("s-default".into(), format!("e{}", n + 1));
            json!({ "error": "a newer copy of Margin is running" })
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask newWindow", "ask newWindow", "ask newWindow", "reply"]);
    assert_eq!(
        s.done().last().map(String::as_str),
        Some("Safari window for a profile: not made (a newer copy of Margin is running)")
    );
    // Nothing waits for it any more (another item asked for): not asked at all (docs/LINK-RESILIENCE.md: a copy's
    // request made for an engine operation is raced against being wanted), said.
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    s.core().edit(Field::Requested, |st| st.requested.insert(1, "other".into()));
    s.core().edit(Field::Showing, |st| st.showing.insert("safari:s-default".into(), "mine".into()));
    let out = s.input(&json!({ "type": "call", "id": 2, "flow": "requestWindow", "args": { "profile": "s-default", "role": "main" } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { .. } => json!({ "error": "not linked" }),
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["reply"]);
    assert_eq!(
        s.done().last().map(String::as_str),
        Some(
            "Safari window for a profile: not made (given up (no longer wanted)): mine shown for safari:p8010; asked for since: other in Margin's window 1"
        )
    );
}

#[test]
fn a_window_closed_full_screen_and_focused_by_its_copy() {
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Card), 91));
    world.windows_of.borrow_mut().insert("s-default".into(), vec![91]);
    let out = s
        .input(&json!({ "type": "call", "id": 1, "flow": "closeWindow", "args": { "profile": null, "windowId": 91 } }));
    assert_eq!(s.core().safari_window("s-default", Role::Card), None, "forgotten at once");
    let seen = pump(&s, &world, out, &mut usual);
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
    assert_eq!(value, &json!(false), "still in its list after 3 s");
    assert_eq!(
        s.done().last().map(String::as_str),
        Some("Safari window 91: closed by its copy, still in its list after 3 s")
    );
    let out = s
        .input(&json!({ "type": "call", "id": 2, "flow": "safariFullScreen", "args": { "windowId": 90, "on": true } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { .. } => json!({ "result": { "windowId": 90, "state": "fullscreen", "asked": true } }),
        c => usual(c),
    });
    let Command::Ask { kind, payload, .. } = &seen[0] else { panic!() };
    assert_eq!(kind, "setWindowState");
    assert_eq!(
        Value::Object(payload.clone()),
        json!({ "windowId": 90, "state": "fullscreen", "land": false, "focused": true }),
        "into full screen: no notAfter (a slow copy still does it)"
    );
    assert_eq!(
        s.done().last().map(String::as_str),
        Some(r#"Safari window 90 to full screen by its copy: asked(windowId: 90, state: "fullscreen")"#)
    );
    // Another item asked for since (a pick that moved on): its full screen still asked, never given up half-way (its window
    // finishes in its own Space, kept); out of full screen, given up as before.
    s.core().edit(Field::Requested, |st| st.requested.insert(1, "other".into()));
    s.core().edit(Field::Showing, |st| st.showing.insert("safari:s-default".into(), "mine".into()));
    assert!(!s.core().link_wanted("s-default"));
    let out = s
        .input(&json!({ "type": "call", "id": 5, "flow": "safariFullScreen", "args": { "windowId": 90, "on": true } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { .. } => json!({ "result": { "windowId": 90, "state": "fullscreen", "asked": true } }),
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask setWindowState", "reply"]);
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
    assert_eq!(value, &json!(true), "finished: Safari asked");
    let out = s.input(
        &json!({ "type": "call", "id": 6, "flow": "safariFullScreen", "args": { "windowId": 90, "on": false } }),
    );
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { .. } => json!({ "error": "not linked" }),
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["reply"]);
    assert_eq!(
        s.done().last().map(String::as_str),
        Some("Safari window 90: normal not asked of its copy (given up (no longer wanted))")
    );
    s.core().edit(Field::Requested, |st| st.requested.remove(&1));
    let out = s.input(&json!({ "type": "call", "id": 3, "flow": "safariFocus", "args": { "windowId": 90 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { .. } => json!({ "result": { "focused": 1 } }),
        c => usual(c),
    });
    let Command::Ask { kind, payload, .. } = &seen[0] else { panic!() };
    assert_eq!((kind.as_str(), payload["notAfter"].clone()), ("hostFocusWindow", json!(1_800_000_002_000.0)));
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
    assert_eq!(value, &json!(true), "Swift's `as? Bool` takes a 1");
}

#[test]
fn a_safari_pages_layout_asked_for_the_relay_after_a_drag() {
    let (s, world, _lib) = session();
    // (Asked to wait for a layout below a width, by half a second at the latest: its page's own cap.)
    let args = json!({ "windowId": 90, "whole": true, "below": 1300.5, "within": 0.5 });
    let out = s.input(&json!({ "type": "call", "id": 4, "flow": "safariPageLayout", "args": args }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { .. } => json!({ "result": { "tabId": 7, "scale": 1, "inner": 1202, "met": true } }),
        c => usual(c),
    });
    let Command::Ask { kind, payload, .. } = &seen[0] else { panic!() };
    assert_eq!(kind, "hostPageLayout");
    assert_eq!(
        Value::Object(payload.clone()),
        json!({ "windowId": 90, "whole": true, "below": 1300.5, "notAfter": 1_800_000_000_500.0 })
    );
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
    assert_eq!(value, &json!({ "tabId": 7, "scale": 1, "inner": 1202, "met": true }));
    // No shown page (the copy's null), or no window: null.
    let out = s.input(&json!({ "type": "call", "id": 5, "flow": "safariPageLayout", "args": { "windowId": 90 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { .. } => json!({ "result": null }),
        c => usual(c),
    });
    let Command::Ask { payload, .. } = &seen[0] else { panic!() };
    assert_eq!((payload["whole"].clone(), payload["below"].clone()), (json!(false), Value::Null), "asked as it is now");
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
    assert_eq!(value, &Value::Null);
    let out = s.input(&json!({ "type": "call", "id": 6, "flow": "safariPageLayout", "args": {} }));
    let seen = pump(&s, &world, out, &mut usual);
    assert!(!seen.iter().any(|c| matches!(c, Command::Ask { .. })), "no window: nothing asked");
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
    assert_eq!(value, &Value::Null);
}

#[test]
fn an_app_picked_in_the_palette() {
    let (s, world, lib) = session();
    space(&lib, "sp", 1);
    item(&lib, "old", json!({ "url": "app://com.b", "spaceId": "sp" }));
    for (bundle, want, line) in [
        ("COM.unibox.margin", vec!["newTab"], Some("Margin picked in its own palette: the surprise")),
        ("com.apple.Safari", vec!["newTab"], None),
        ("com.b", vec!["activateTab"], None),
    ] {
        let n = s.done().len();
        let out = s.input(&json!({ "type": "call", "flow": "openApp", "args": { "bundle": bundle, "window": null } }));
        pump(&s, &world, out, &mut |c| safari_opens(&s, c));
        // (Not auto-archive's writes of an item out of use: archive_tests.)
        let edits: Vec<Value> =
            performed(&world).iter().filter(|e| e[2].get("usedAt").is_none()).map(|e| e[1].clone()).collect();
        assert_eq!(edits, want, "{bundle}");
        // (The flow's own line; a new item's show says its own after it, `t-…: …`.)
        let own = s.done()[n..].iter().find(|l| !l.starts_with("t-")).cloned();
        assert_eq!(own.as_deref(), line, "{bundle}");
    }
    // A browser Margin opens pages in: a new page in that one, whichever the space's own is (the space's own as it is).
    for (bundle, target) in [
        ("com.apple.Safari", Value::Null),
        ("com.google.Chrome", json!({ "kind": "web", "browser": "chrome", "profile": null })),
        ("com.microsoft.edgemac", json!({ "kind": "web", "browser": "edge", "profile": null })),
        ("com.brave.Browser", json!({ "kind": "web", "browser": "brave", "profile": null })),
        ("org.mozilla.firefox", json!({ "kind": "web", "browser": "firefox", "profile": null })),
    ] {
        performed(&world);
        let out = s.input(&json!({ "type": "call", "flow": "openApp", "args": { "bundle": bundle, "window": 1 } }));
        pump(&s, &world, out, &mut |c| safari_opens(&s, c));
        let edit = performed(&world).into_iter().find(|e| e[1] == json!("newTab")).expect(bundle);
        assert_eq!(edit[2]["url"], json!("about:blank"), "{bundle}");
        assert_eq!(edit[2].get("target").cloned().unwrap_or_default(), target, "{bundle}");
    }
    // One it doesn't open pages in, and a web app a browser installed: apps like any other.
    for bundle in ["com.google.Chrome.canary", "com.google.Chrome.app.abcdef"] {
        performed(&world);
        let out = s.input(&json!({ "type": "call", "flow": "openApp", "args": { "bundle": bundle, "window": 1 } }));
        pump(&s, &world, out, &mut usual);
        let edit = performed(&world).into_iter().find(|e| e[1] == json!("addItem")).expect(bundle);
        assert_eq!(edit[2]["target"], json!({ "kind": "app", "bundleId": bundle, "name": bundle }));
    }
    let (s, world, lib) = session();
    space(&lib, "sp", 1);
    let out = s.input(&json!({ "type": "call", "flow": "openApp", "args": { "bundle": "com.c", "window": 1 } }));
    let seen = pump(&s, &world, out, &mut usual);
    assert_eq!(
        performed(&world),
        [
            json!(["perform", "addItem", { "windowId": 1, "target": { "kind": "app", "bundleId": "com.c", "name": "com.c" }, "front": true, "spaceId": "sp" }])
        ]
    );
    assert_eq!(kinds(&seen), ["engine open"]);
    let made =
        lib.lib.live("tabs").into_iter().find(|(_, v)| v["target"]["bundleId"] == json!("com.c")).map(|(id, _)| id);
    let made = made.expect("the app's item, in the library");
    assert!(made.starts_with("t-"));
    assert_eq!(s.done()[s.done().len() - 2], format!("com.c: item {made} added"));

    for (bundle, settings) in [("com.d", json!({})), ("com.e", json!({"nestAppTabs": false}))] {
        *world.settings.borrow_mut() = settings;
        for _ in 0..2 {
            let out = s.input(&json!({ "type": "call", "flow": "openApp", "args": { "bundle": bundle, "window": 1 } }));
            pump(&s, &world, out, &mut usual);
        }
        let mut rows = lib.lib.live("tabs").into_iter().filter(|(_, v)| v["target"]["bundleId"] == bundle);
        let (_, row) = rows.next().unwrap();
        assert!(row["openerId"].is_null(), "the palette never nests a new app");
        assert!(rows.next().is_none(), "choosing it again reuses its row");
    }
}

/// An app's window come long after its row was left to rest: shown only where the page is still the empty one it left.
#[test]
fn an_apps_late_window_is_shown_only_where_its_row_left_the_page_empty() {
    let late = json!({ "type": "call", "id": 7, "flow": "openApp", "args": { "bundle": "com.b", "window": null, "late": true } });
    let shows = |sets: &dyn Fn(&Session, &TestLibrary)| {
        let (s, world, lib) = session();
        space(&lib, "sp", 1);
        space(&lib, "other", 2);
        item(&lib, "b", json!({ "url": "app://com.b", "spaceId": "sp" }));
        item(&lib, "c", json!({ "url": "app://com.c", "spaceId": "sp" }));
        sets(&s, &lib);
        let rows = lib.lib.live("tabs").len();
        let out = s.input(&late);
        let seen = pump(&s, &world, out, &mut usual);
        assert_eq!(lib.lib.live("tabs").len(), rows, "never a second row");
        (
            seen.iter().find_map(|c| if let Command::Reply { to: 7, value } = c { Some(value.clone()) } else { None }),
            performed(&world).iter().any(|e| e[1] == json!("activateTab")),
        )
    };
    assert_eq!(shows(&|_, _| {}), (Some(json!(true)), true), "the page still empty");
    let shown = |s: &Session, _: &TestLibrary| {
        s.core().edit(Field::Shown, |st| st.shown.insert(1, "c".into()));
    };
    assert_eq!(shows(&shown), (Some(json!(false)), false), "another item shown since");
    let asked = |s: &Session, _: &TestLibrary| s.core().set_requested(1, Some("c"));
    assert_eq!(shows(&asked), (Some(json!(false)), false), "another one on its way");
    let settings = |s: &Session, _: &TestLibrary| {
        s.core().edit(Field::MarginPages, |st| st.margin_pages.insert(1, "settings".into()));
    };
    assert_eq!(shows(&settings), (Some(json!(false)), false), "Settings open there");
    let away = |_: &Session, lib: &TestLibrary| lib.put("windows", "1", json!({ "spaceId": "other" }));
    assert_eq!(shows(&away), (Some(json!(false)), false), "a space without that row in front");
}

#[test]
fn link_wanted_and_open_wanted() {
    let (s, _, _) = session();
    assert!(s.link_wanted("p"), "nothing shown for it");
    s.core().edit(Field::Showing, |st| st.showing.insert("safari:p".into(), "t1".into()));
    s.core().edit(Field::Requested, |st| st.requested.insert(1, "t1".into()));
    assert!(s.link_wanted("p"));
    assert_eq!(s.core().link_unwanted_why("p"), None);
    s.core().edit(Field::Requested, |st| st.requested.insert(2, "t2".into()));
    assert!(!s.link_wanted("p"), "another asked for since");
    let why = s.core().link_unwanted_why("p").expect("a reason");
    assert!(why.contains("t1 shown for") && why.contains("asked for since: t2 in Margin's window 2"), "{why}");
    s.core().edit(Field::PreparingProfile, |st| st.preparing_profile = Some("p".into()));
    assert!(!s.link_wanted("p"), "the launch's preparation: until something's asked for");
    assert!(s.core().link_unwanted_why("p").expect("a reason").starts_with("the launch's preparation of it"));
    s.core().edit(Field::Requested, |st| st.requested.clear());
    assert!(s.link_wanted("p"));
    assert!(s.open_wanted(1, "t1"));
    s.core().edit(Field::Requested, |st| st.requested.insert(1, "t2".into()));
    assert!(!s.open_wanted(1, "t1") && s.open_wanted(1, "t2"));
    assert!(!s.open_wanted(5, "t2"), "its window gone");
}

// ---- the library object as the requests' source (step 4 part 7) ------------------------------------------------------

#[test]
fn the_librarys_requests_reach_the_session_inside_its_perform() {
    // The session as the library's sink (`Library::set_sink`, as margin_session_new registers it): a perform's request
    // is the session's `library` input inside the perform (the item in front at once), its show started by the
    // caller's next tick, reading the item from the library object (re-entered on every port and callback).
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.Notes".into(), "Notes".into());
    let l = &lib.lib;
    let space = l.perform("createSpace", &json!({ "windowId": 1, "name": "A" })).outcome.result["spaceId"].clone();
    let added = l.perform(
        "addItem",
        &json!({ "spaceId": space, "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "Notes" } }),
    );
    let item = added.outcome.result["tabId"].as_str().expect("an item").to_owned();
    acts(&world);
    let out = l.perform("activateTab", &json!({ "windowId": 1, "tabId": item }));
    assert!(out.outcome.ok, "{out:?}");
    assert_eq!(s.core().requested_in(1).as_deref(), Some(item.as_str()), "in front at once, inside the perform");
    assert_eq!(
        acts(&world),
        [json!(["libraryChanged", ["tabs"]]), json!(["changed"])],
        "its observers, then the session"
    );
    assert!(s.ready(), "what it queued waits for the caller's tick");
    let seen = pump(&s, &world, s.tick(0.0), &mut usual);
    assert_eq!(kinds(&seen), ["engine open"], "its show, on the caller's next tick");
    let Command::Engine { args, .. } = &seen[0] else { panic!() };
    assert_eq!(args["target"], json!({ "kind": "app", "bundle": "com.apple.Notes" }));
    assert_eq!(s.core().shown_in(1).as_deref(), Some(item.as_str()));
    assert!(world.reentries.get() > 0, "the session re-entered on its ports throughout");
    // A perform Swift makes itself, outside a call: what its requests left answered by the `edited` input (their lines,
    // nothing run in it), then run at the caller's tick, as the `library` input answered the delegate.
    l.perform("closeTab", &json!({ "windowId": 1, "tabId": item }));
    let left = s.input(&json!({ "type": "edited" }));
    assert!(left.ready && left.start.is_empty() && left.error.is_none(), "{left:?}");
    let n = s.done().len();
    pump(&s, &world, left, &mut usual);
    assert_eq!(s.done()[n..], [format!("{item}: closed")], "{:?}", s.done());
}

// ---- a show waiting on a slow copy (docs/LINK-RESILIENCE.md §1, the session's rules 7–10) ----------------------------

/// As `pump`, with commands held: `answer`'s None keeps one unanswered (the test answers it later by its id, or
/// never); deadlines ticked on the world's clock `ticks` times at most. What was handed out, and the held ones.
pub(super) fn pump_holding(
    s: &Session,
    world: &World,
    first: Out,
    ticks: usize,
    answer: &mut dyn FnMut(&Command) -> Option<Value>,
) -> (Vec<Command>, Vec<(u64, Command)>) {
    let (mut seen, mut held) = (Vec::new(), Vec::new());
    let mut out = first;
    let mut left = ticks;
    for _ in 0..10_000 {
        let starts = std::mem::take(&mut out.start);
        if starts.is_empty() {
            if out.ready {
                out = s.tick(0.0);
                continue;
            }
            match out.deadline {
                Some(at) if left > 0 => {
                    left -= 1;
                    world.now.set(at);
                    out = s.tick(at);
                    continue;
                }
                _ => break,
            }
        }
        let mut later = Vec::new();
        for (id, c) in starts {
            seen.push(c.clone());
            match answer(&c) {
                Some(a) => {
                    engine_after(world, &c, &a);
                    later.push((id, a));
                }
                None => held.push((id, c)),
            }
        }
        let mut next = s.tick(0.0);
        for (id, a) in later {
            let o = s.answer(id, a);
            next.start.extend(o.start);
            next.ready |= o.ready;
            next.deadline = o.deadline;
        }
        out = next;
    }
    (seen, held)
}

/// The copy never answers a `hostShow`; everything else as usual.
pub(super) fn host_show_held(c: &Command) -> Option<Value> {
    match c {
        Command::Ask { kind, .. } if kind == "hostShow" => None,
        c => Some(usual(c)),
    }
}

/// A web item `w1` of s-default whose Safari window (90) is the one window 1 shows: its show a tab switch alone; and
/// an app item `a1`.
pub(super) fn tab_switch_world() -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    item(
        &lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" }, "url": "https://a/", "title": "A page" }),
    );
    item(&lib, "a1", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
    world.hosted.borrow_mut().push("safari:s-default".into());
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    s.core().set_hosting(Some(1));
    (s, world, lib)
}

/// Safari quit: none of its windows hosted, nothing shown.
fn safari_quit(world: &World) {
    world.hosted.borrow_mut().clear();
    *world.shown.borrow_mut() = None;
}

pub(super) fn pick(s: &Session, item: &str, window: i64) -> Out {
    s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": item, "windowId": window } }))
}

#[test]
fn closing_a_loading_app_cancels_its_open_and_never_closes_the_previous_page() {
    for later in [false, true] {
        let (s, world, lib) = session();
        let target = json!({ "kind": "app", "bundleId": "com.a", "name": "A" });
        item(&lib, "a1", json!({ "target": target }));
        for id in ["old", "next", "later"] {
            item(&lib, id, json!({ "target": { "kind": "app", "bundleId": id, "name": id } }));
        }
        pump(&s, &world, pick(&s, "old", 1), &mut usual);
        let (_, held) = pump_holding(&s, &world, pick(&s, "a1", 1), 0, &mut |_| None);
        assert_eq!(held.len(), 1);
        assert!(s.open_wanted(1, "a1"));
        let key = s.input(&json!({ "type": "ui", "kind": "closeTab", "payload": { "windowId": 1 } }));
        assert_eq!(key.reply.unwrap()["payload"]["tabId"], "a1");
        let close = s.input(&json!({ "type": "library", "request": {
            "type": "closeTab", "item": "a1", "target": target, "next": "next"
        } }));
        assert!(close.start.is_empty() && !s.open_wanted(1, "a1"));
        if later {
            pick(&s, "later", 1);
        }
        let seen = pump(&s, &world, s.answer(held[0].0, json!({ "failed": "superseded" })), &mut usual);
        // (The engine told to close the app once it's there: it starts to its end.)
        assert_eq!(kinds(&seen), ["engine close", "engine open"]);
        assert_eq!(s.core().shown_in(1).as_deref(), Some(if later { "later" } else { "next" }));
        assert!(s.core().open_item("a1").is_none() && s.core().open_item("old").is_some());
        assert!(s.core().closing_apps.borrow().is_empty());
    }
}

// ⌘W while a page is still loading: that one, whose row is highlighted, with nothing shown yet (a window's first page: the key
// did nothing) and with the page before it still there (which was closed instead).
#[test]
fn closing_a_loading_page_closes_that_one_and_never_the_one_before_it() {
    for (before, next, comes) in [None, Some("w1")]
        .into_iter()
        .flat_map(|b| [Some("a1"), None].map(|n| (b, n)))
        .filter(|(b, n)| b.is_none() || n.is_some()) // (one shown before is what's next, or another row is)
        .flat_map(|(b, n)| [true, false].map(|c| (b, n, c)))
    {
        let (s, world, lib) = tab_switch_world();
        let target = json!({ "kind": "web", "browser": "safari", "profile": "s-default" });
        item(&lib, "w2", json!({ "target": target, "url": "https://b/", "title": "B page" }));
        if let Some(b) = before {
            pump(&s, &world, pick(&s, b, 1), &mut usual);
        }
        assert_eq!(s.core().shown_in(1).as_deref(), before);
        let (_, held) = pump_holding(&s, &world, pick(&s, "w2", 1), 0, &mut |c| match c {
            Command::Ask { kind, .. } if kind == "hostShow" => None,
            c => Some(usual(c)),
        });
        assert_eq!((held.len(), s.core().requested_in(1).as_deref()), (1, Some("w2")));
        let key = s.input(&json!({ "type": "ui", "kind": "closeTab", "payload": { "windowId": 1 } }));
        assert_eq!(key.reply.unwrap()["payload"]["tabId"], "w2", "after {before:?}");
        lib.delete("tabs", "w2");
        let close = s.input(&json!({ "type": "library", "request": {
                "type": "closeTab", "item": "w2", "target": target, "next": next, "windowId": 1
            } }));
        let mut seen = pump(&s, &world, close, &mut usual);
        // (What's next is there at once, whatever its copy does.)
        assert_eq!(s.core().shown_in(1).as_deref(), next, "{before:?} {comes}");
        // (Its show was cancelled for what's next, and its answer does nothing then.)
        if next.is_none() {
            let answer = if comes { usual(&held[0].1) } else { json!({ "failed": "gone" }) };
            seen.extend(pump(&s, &world, s.answer(held[0].0, answer), &mut usual));
        }
        let c = s.core();
        assert_eq!((c.shown_in(1).as_deref(), c.requested_in(1)), (next, None), "{before:?} {comes}: what's next");
        assert!(c.open_item("w2").is_none() && c.card_item(1).is_none() && c.closing_apps.borrow().is_empty());
        // (A tab its copy made for it meanwhile goes too, with nothing next its window put away first.)
        let kinds = kinds(&seen);
        assert!(kinds.contains(&"ask hostClose".to_string()), "{before:?} {next:?} {comes}: {kinds:?}");
        assert_eq!(
            world.shown.borrow().as_deref(),
            next.map(|_| "app:com.a"),
            "{before:?} {next:?} {comes}: {kinds:?}"
        );
    }
}

#[test]
fn a_close_releases_the_app_only_after_the_last_open_row() {
    let (s, world, lib) = session();
    let target = json!({ "kind": "app", "bundleId": "com.a", "name": "A" });
    for id in ["first", "second"] {
        item(&lib, id, json!({ "target": target }));
        pump(&s, &world, pick(&s, id, 1), &mut usual);
    }
    world.hosted.borrow_mut().push("app:com.a".into());
    for (id, count) in [("first", 0), ("second", 1)] {
        let close = s.input(&json!({ "type": "library", "request": {
            "type": "closeTab", "item": id, "target": target
        } }));
        let commands = pump(&s, &world, close, &mut usual);
        assert_eq!(kinds(&commands).iter().filter(|op| *op == "engine close").count(), count);
    }
}

#[test]
fn a_spaces_settings_takes_the_page_before_parking_finishes() {
    for back in [false, true] {
        let (s, world, lib) = tab_switch_world();
        item(&lib, "m", json!({ "target": { "kind": "margin", "page": "settings" } }));
        let out = s.input(&json!({ "type": "library", "request": {
            "type": "setSpace", "spaceId": "local", "item": "m", "windowId": 1,
        }}));
        let (seen, held) = pump_holding(&s, &world, out, 0, &mut |_| None);
        assert_eq!(kinds(&seen), ["engine parkShown"]);
        let a = acts(&world);
        let page: Vec<_> = a.iter().filter(|v| matches!(v[0].as_str(), Some("setMarginPage" | "setHosting"))).collect();
        assert_eq!(page, [&json!(["setMarginPage", 1, "settings"]), &json!(["setHosting", 1, false])]);
        assert_eq!(world.shown.borrow().as_deref(), Some("safari:s-default"), "still parking");
        assert_eq!(s.core().margin_page(1).as_deref(), Some("settings"));

        // Another choice during the park must still go through the engine in order.
        if back {
            assert!(pick(&s, "w1", 1).start.is_empty());
        }
        let (id, command) = &held[0];
        engine_after(&world, command, &Value::Null);
        pump(&s, &world, s.answer(*id, Value::Null), &mut usual);
        let a = acts(&world);
        if back {
            assert_eq!(s.core().shown_in(1).as_deref(), Some("w1"));
            assert_eq!(s.core().margin_page(1), None);
            assert_eq!(s.core().hosting(), Some(1));
            assert!(named(&a, "setHosting").contains(&json!(["setHosting", 1, true])));
        } else {
            assert_eq!(s.core().shown_in(1).as_deref(), Some("m"));
            assert_eq!(s.core().hosting(), None);
            assert!(named(&a, "setHosting").is_empty(), "no second handoff: {a:?}");
            assert!(named(&a, "setMarginPage").is_empty());
        }
    }
}

#[test]
fn settings_never_takes_another_windows_page_or_a_switch_overtaken_before_it_begins() {
    let (s, world, lib) = tab_switch_world();
    item(&lib, "m", json!({ "target": { "kind": "margin", "page": "settings" } }));
    world.windows.borrow_mut().push(2);
    let seen = pump(&s, &world, pick(&s, "m", 2), &mut usual);
    assert!(seen.is_empty());
    assert_eq!(s.core().hosting(), Some(1));
    assert_eq!(s.core().margin_page(2).as_deref(), Some("settings"));
    assert!(named(&acts(&world), "setHosting").is_empty());

    pick(&s, "m", 1);
    let seen = pump(&s, &world, pick(&s, "w1", 1), &mut usual);
    assert!(!kinds(&seen).contains(&"engine parkShown".to_string()));
    assert!(named(&acts(&world), "setMarginPage").is_empty());
    assert_eq!(s.core().hosting(), Some(1));
}

#[test]
fn a_switch_to_an_item_whose_host_is_open_is_said_quick_a_first_open_as_usual() {
    // (Tirth, 2026-11-25: a switch to Mail "blinks", the loader's 120 ms flash. The page gives a quick switch the
    // switch grace, page/mod.rs SWITCH_GRACE; the session says which a show is.)
    // An app whose host is open (parked) while Safari is shown: quick.
    let (s, world, _) = tab_switch_world();
    world.hosted.borrow_mut().push("app:com.a".into());
    acts(&world);
    pump(&s, &world, pick(&s, "a1", 1), &mut usual);
    assert_eq!(named(&acts(&world), "setShowing")[0], json!(["setShowing", 1, "A", "com.a", "quick"]));
    // An app not open yet: as usual (the loader's grace: a first open's loader comes soon).
    let (s, world, _) = tab_switch_world();
    acts(&world);
    pump(&s, &world, pick(&s, "a1", 1), &mut usual);
    assert_eq!(named(&acts(&world), "setShowing")[0], json!(["setShowing", 1, "A", "com.a", "usual"]));
    // A web item while an app is shown, its profile's Safari window there (parked): quick, the window's switch and its
    // tab's ask under the one grace.
    let (s, world, _) = tab_switch_world();
    *world.shown.borrow_mut() = Some("app:com.a".into());
    world.hosted.borrow_mut().push("app:com.a".into());
    acts(&world);
    pump(&s, &world, pick(&s, "w1", 1), &mut usual);
    let showing = named(&acts(&world), "setShowing");
    assert_eq!(showing[0], json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "quick"]), "{showing:?}");
    // Its profile's window not made yet: as usual.
    let (s, world, _) = tab_switch_world();
    *world.shown.borrow_mut() = Some("app:com.a".into());
    world.hosted.borrow_mut().retain(|h| h != "safari:s-default");
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.clear());
    acts(&world);
    pump(&s, &world, pick(&s, "w1", 1), &mut usual);
    let showing = named(&acts(&world), "setShowing");
    assert_eq!(showing[0], json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "usual"]), "{showing:?}");
}

#[test]
fn a_host_show_never_answered_holds_no_pick_up_overtaken_it_is_cancelled_and_its_late_answer_does_nothing() {
    let (s, world, _) = tab_switch_world();
    let (seen, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    assert_eq!(kinds(&seen), ["ask hostShow"]);
    let ask = held[0].0;
    // An app picked in the window meanwhile: the show waiting for the copy cancelled at once, the app shown (until now
    // it waited behind it: 15 s, then "its tab wasn't shown (timedOut)").
    let (seen, held) = pump_holding(&s, &world, pick(&s, "a1", 1), 0, &mut host_show_held);
    assert_eq!(kinds(&seen), ["cancel", "engine open"]);
    assert_eq!(seen[0], Command::Cancel { profile: "s-default".into(), id: ask }, "that ask, of its profile's copy");
    assert!(held.is_empty());
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a1"));
    let done = s.done();
    assert!(
        done.contains(
            &"w1: overtaken while its copy was asked for its tab (a1 asked for since): the request cancelled".into()
        ),
        "{done:?}"
    );
    assert!(done.iter().all(|l| !l.contains("wasn't shown")), "{done:?}");
    // Its answer after all: let go, nothing changes.
    let n = s.done().len();
    let out = s.answer(ask, json!({ "result": { "tabId": 777, "created": false } }));
    assert!(out.start.is_empty() && !out.ready, "{out:?}");
    assert_eq!(s.done().len(), n);
    assert_eq!(s.core().read(|st| st.safari_tabs.get("w1").copied()), None);
    assert_eq!((s.core().open_item("w1"), s.core().shown_in(1).as_deref()), (None, Some("a1")));
    assert!(s.idle());
}

#[test]
fn a_tab_show_overtaken_by_another_tab_of_its_profile_is_left_to_its_copy_not_cancelled() {
    // (2026-11-25, measured on the real Mac: a held key's picks every 110 ms each cancelled the tab show before, and
    // Safari, with every switch under way at once, drew none until the run ended. The copy runs a window's shows one
    // at a time, link.ts; Margin no longer cancels a show another of the profile's tabs overtakes.)
    let (s, world, lib) = tab_switch_world();
    item(
        &lib,
        "w2",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" }, "url": "https://b/", "title": "B page" }),
    );
    let (seen, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    assert_eq!(kinds(&seen), ["ask hostShow"]);
    let first = held[0].0;
    // The next tab picked: asked of the copy too, the first not cancelled.
    let (seen, held2) = pump_holding(&s, &world, pick(&s, "w2", 1), 0, &mut host_show_held);
    assert_eq!(kinds(&seen), ["ask hostShow"], "the newer asked, the older not cancelled: {seen:?}");
    // The copy's answer to the first (its tab shown in Safari as it came): nothing more of it here.
    s.answer(first, json!({ "result": { "tabId": 501, "created": false } }));
    pump(&s, &world, s.tick(0.0), &mut usual);
    assert!(
        s.done().iter().any(|l| l.starts_with("w1: its copy showed its tab, but it's overtaken")),
        "{:?}",
        s.done()
    );
    assert_eq!(s.core().requested_in(1).as_deref(), Some("w2"));
    // The newer's answer: shown.
    s.answer(held2[0].0, json!({ "result": { "tabId": 502, "created": false } }));
    pump(&s, &world, s.tick(0.0), &mut usual);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("w2"));
    assert_eq!(s.done().last().map(String::as_str), Some("w2: shown in Safari window 90"));
    // The copy answering the older `overtaken` (a newer one asked while it waited): said so.
    let (s, world, lib) = tab_switch_world();
    item(
        &lib,
        "w2",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" }, "url": "https://b/", "title": "B page" }),
    );
    let (_, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    pump_holding(&s, &world, pick(&s, "w2", 1), 0, &mut host_show_held);
    s.answer(held[0].0, json!({ "error": "overtaken" }));
    pump(&s, &world, s.tick(0.0), &mut usual);
    assert!(
        s.done().iter().any(|l| l
            == "w1: overtaken while its copy was asked for its tab (w2 asked for since): its copy showed the newer"),
        "{:?}",
        s.done()
    );
}

#[test]
fn a_show_waiting_for_a_closed_windows_pick_is_cancelled() {
    let (s, world, _) = tab_switch_world();
    world.windows.borrow_mut().push(2);
    let (_, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    // (Nothing can be picked in a window gone: what's queued behind it gets its turn.)
    world.windows.borrow_mut().retain(|w| *w != 1);
    let out = s.input(&json!({ "type": "windowClosed", "window": 1 }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut host_show_held);
    assert!(seen.contains(&Command::Cancel { profile: "s-default".into(), id: held[0].0 }), "{seen:?}");
    assert!(
        s.done().contains(
            &"w1: overtaken while its copy was asked for its tab (Margin's window 1 closed): the request cancelled"
                .into()
        ),
        "{:?}",
        s.done()
    );
    assert!(s.idle());
}

#[test]
fn its_loader_while_the_copy_is_asked_slow_once_its_link_says_so_for_slow_say() {
    let (s, world, _) = tab_switch_world();
    acts(&world);
    let (_, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    // (At once, not slow: the page's grace keeps a quick switch unseen.)
    assert_eq!(named(&acts(&world), "setShowing"), [json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "quick"])]);
    // Its link looked at `slowSay` (3 s) after the ask: not slow, nothing said; looked at again 3 s on.
    assert_eq!(s.tick(0.0).deadline, Some(3.0));
    world.now.set(3.0);
    assert_eq!(s.tick(3.0).deadline, Some(6.0));
    assert!(named(&acts(&world), "setShowing").is_empty());
    // Slow for 2 s: not yet; looked at again once it would be (1 s on).
    world.slow.borrow_mut().insert("s-default".into(), 2.0);
    world.now.set(6.0);
    assert_eq!(s.tick(6.0).deadline, Some(7.0));
    assert!(named(&acts(&world), "setShowing").is_empty());
    world.slow.borrow_mut().insert("s-default".into(), 3.0);
    world.now.set(7.0);
    s.tick(7.0);
    let a = acts(&world);
    assert_eq!(named(&a, "setShowing"), [json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "slow"])]);
    assert_eq!(named(&a, "setCopySlow"), [json!(["setCopySlow", 1, true])], "its loader says the copy is slow");
    // Reading again (its link no longer slow): said too.
    world.slow.borrow_mut().clear();
    world.now.set(10.0);
    s.tick(10.0);
    let a = acts(&world);
    assert_eq!(named(&a, "setShowing"), [json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "quick"])]);
    assert_eq!(named(&a, "setCopySlow"), [json!(["setCopySlow", 1, false])]);
    // Its answer: shown, the loader gone, its look dropped (no deadline left).
    let out = s.answer(held[0].0, json!({ "result": { "tabId": 501, "created": false } }));
    assert_eq!(out.deadline, None);
    assert_eq!(named(&acts(&world), "setShowing"), [json!(["setShowing", 1, null, null, "usual"])]);
    assert_eq!(s.done().last().map(String::as_str), Some("w1: shown in Safari window 90"));
}

#[test]
fn the_slow_words_go_with_the_ask_that_said_them() {
    // (The merge review, 2026-11-25: a show answered, or overtaken, while its loader said the copy was slow left the
    // words on the window's page: a next item with the same name and app drew them until its own first look.)
    let (s, world, _) = tab_switch_world();
    acts(&world);
    let (_, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    world.slow.borrow_mut().insert("s-default".into(), 3.0);
    world.now.set(3.0);
    s.tick(3.0);
    assert_eq!(named(&acts(&world), "setCopySlow"), [json!(["setCopySlow", 1, true])]);
    // Answered while still slow: the words go with it.
    s.answer(held[0].0, json!({ "result": { "tabId": 501, "created": false } }));
    assert_eq!(named(&acts(&world), "setCopySlow"), [json!(["setCopySlow", 1, false])], "cleared as it ends");
    // Overtaken while slow: the words go, and nothing of the old item's loader is drawn over the newer pick's.
    let (s, world, _) = tab_switch_world();
    world.now.set(0.0);
    let (_, _) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    world.slow.borrow_mut().insert("s-default".into(), 3.0);
    world.now.set(3.0);
    s.tick(3.0);
    acts(&world);
    pump_holding(&s, &world, pick(&s, "a1", 1), 0, &mut host_show_held);
    let a = acts(&world);
    assert!(named(&a, "setCopySlow").contains(&json!(["setCopySlow", 1, false])), "{a:?}");
    assert!(
        !named(&a, "setShowing").iter().any(|v| v[2] == json!("A page")),
        "the overtaken show's name never drawn again: {a:?}"
    );
}

#[test]
fn a_show_waiting_for_its_copys_link_to_come_back_says_the_copy_is_slow_after_slow_say() {
    // (The merge review, 2026-11-25: while a show waited for its link to come back, nothing said why: an endless
    // loader for a copy that never relinks.)
    let (s, world, _) = tab_switch_world();
    acts(&world);
    let mut answers = |c: &Command| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => Some(json!({ "error": "down" })),
        c => Some(usual(c)),
    };
    let (seen, _) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut answers);
    assert_eq!(kinds(&seen), ["ask hostShow"]);
    acts(&world);
    let out = s.tick(0.0);
    assert_eq!(out.deadline, Some(3.0), "looked at `slowSay` on (feedback only)");
    world.now.set(2.9);
    s.tick(2.9);
    assert!(named(&acts(&world), "setCopySlow").is_empty(), "not before");
    world.now.set(3.0);
    s.tick(3.0);
    let a = acts(&world);
    assert_eq!(named(&a, "setShowing"), [json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "slow"])]);
    assert_eq!(named(&a, "setCopySlow"), [json!(["setCopySlow", 1, true])]);
    // Back on a new link: asked again and shown; the words gone with the show.
    world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
    let out = s.input(&json!({ "type": "linked", "profile": "s-default" }));
    let seen = pump(&s, &world, out, &mut usual);
    assert_eq!(kinds(&seen), ["ask hostShow"]);
    assert_eq!(s.done().last().map(String::as_str), Some("w1: shown in Safari window 90"));
    assert!(named(&acts(&world), "setCopySlow").contains(&json!(["setCopySlow", 1, false])));
}

#[test]
fn a_show_whose_link_went_down_asked_again_on_its_copys_next_link_never_a_menu_press_while_its_window_is_there() {
    for first in ["down", "not linked"] {
        let (s, world, _) = tab_switch_world();
        let mut asks = 0;
        let mut answers = |c: &Command| match c {
            Command::Ask { kind, .. } if kind == "hostShow" => {
                asks += 1;
                if asks == 1 {
                    json!({ "error": first })
                } else {
                    json!({ "result": { "tabId": 502, "created": false } })
                }
            }
            c => usual(c),
        };
        let seen = pump(&s, &world, pick(&s, "w1", 1), &mut answers);
        assert_eq!(kinds(&seen), ["ask hostShow"], "{first}: its window still there: its copy's next link waited for");
        // (A link event of the same link, or another profile's: nothing yet.)
        let out = s.input(&json!({ "type": "linked", "profile": "s-default" }));
        assert!(pump(&s, &world, out, &mut answers).is_empty(), "{first}");
        // Its copy back on a new link: asked again, shown.
        world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
        let out = s.input(&json!({ "type": "linked", "profile": "s-default" }));
        let seen = pump(&s, &world, out, &mut answers);
        assert_eq!(kinds(&seen), ["ask hostShow"], "{first}: no waker, no menu press");
        assert_eq!(
            s.done(),
            [
                format!(
                    "w1: its copy's link went down while it was asked for its tab ({first}): asked again once its profile links again"
                ),
                "w1: shown in Safari window 90".into()
            ]
        );
        assert_eq!(s.core().read(|st| st.safari_tabs.get("w1").copied()), Some(502));
    }
    // Its window gone too (Safari quit): the waker's, then asked again on the new link.
    let (s, world, _) = tab_switch_world();
    let mut asks = 0;
    let seen = pump(&s, &world, pick(&s, "w1", 1), &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => {
            asks += 1;
            if asks == 1 {
                safari_quit(&world);
                json!({ "error": "down" })
            } else {
                json!({ "result": { "tabId": 502, "created": false } })
            }
        }
        Command::Waker { op, .. } if op == "ensureLinked" => {
            world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
            json!({ "linked": true })
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask hostShow", "waker ensureLinked", "ask hostShow"]);
    let Command::Waker { args, .. } = &seen[1] else { panic!() };
    assert_eq!(Value::Object(args.clone()), json!({ "profile": "s-default" }), "the show's own wait (`linkWanted`)");
    assert_eq!(seen[0], seen[2], "the same request again");
    // ...the waker says linked on the same link (no new epoch: no evidence it came back): not asked again, said.
    let (s, world, _) = tab_switch_world();
    let seen = pump(&s, &world, pick(&s, "w1", 1), &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => {
            safari_quit(&world);
            json!({ "error": "down" })
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask hostShow", "waker ensureLinked"]);
    let card = "Margin's window 1: w1 couldn't be shown: its card (silent)";
    let last = s.done().split_off(s.done().len() - 2);
    assert_eq!(last, ["w1: its tab wasn't shown (down: its profile's link not back)", card]);
    // Another error: not asked again, as before.
    let (s, world, _) = tab_switch_world();
    let seen = pump(&s, &world, pick(&s, "w1", 1), &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => json!({ "error": "refused" }),
        c => usual(c),
    });
    // (The tab shown before put away for its card: failed.rs.)
    assert_eq!(kinds(&seen), ["ask hostShow", "engine parkShown"]);
    assert_eq!(s.done(), ["w1: its tab wasn't shown (refused)", card]);
}

#[test]
fn a_show_whose_link_went_down_overtaken_before_it_links_again_is_not_asked_again() {
    let (s, world, _) = tab_switch_world();
    let seen = pump(&s, &world, pick(&s, "w1", 1), &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => json!({ "error": "down" }),
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask hostShow"]);
    // An app picked while its link is waited for: shown at once; its link back later: nothing asked.
    let seen = pump(&s, &world, pick(&s, "a1", 1), &mut usual);
    assert_eq!(kinds(&seen), ["engine open"], "never asked again: the app shown");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a1"));
    world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
    let out = s.input(&json!({ "type": "linked", "profile": "s-default" }));
    assert!(pump(&s, &world, out, &mut usual).is_empty());
    assert!(
        s.done().contains(
            &"w1: overtaken while its copy's link was waited for (a1 asked for since): not asked again".into()
        ),
        "{:?}",
        s.done()
    );
    assert!(s.idle());
}

#[test]
fn a_show_waiting_for_its_copy_holds_no_other_windows_pick_up_and_the_later_pick_keeps_the_engine() {
    let (s, world, _) = tab_switch_world();
    world.windows.borrow_mut().push(2);
    let (seen, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    assert_eq!(kinds(&seen), ["ask hostShow"]);
    // An app picked in window 2 meanwhile: shown at once, nothing cancelled (window 1's pick is still wanted).
    let (seen, _) = pump_holding(&s, &world, pick(&s, "a1", 2), 0, &mut host_show_held);
    assert_eq!(kinds(&seen), ["engine parkShown", "engine open"], "window 1's shown parked, the app opened in 2");
    assert_eq!((s.core().hosting(), s.core().shown_in(2).as_deref()), (Some(2), Some("a1")));
    assert_eq!(s.core().requested_in(1).as_deref(), Some("w1"), "window 1's pick still wanted");
    // Window 1's copy answers after: its tab is in front in Safari, but the later pick keeps the engine; window 1 keeps
    // its item as its card.
    let out = s.answer(held[0].0, json!({ "result": { "tabId": 501, "created": false } }));
    let seen = pump(&s, &world, out, &mut usual);
    assert!(seen.is_empty(), "nothing hosted again for it: {seen:?}");
    assert_eq!((s.core().hosting(), s.core().elsewhere_in(1).as_deref()), (Some(2), Some("w1")));
    assert_eq!(s.core().requested_in(1), None);
    assert_eq!(s.core().read(|st| st.safari_tabs.get("w1").copied()), Some(501));
    assert_eq!(
        s.done().last().map(String::as_str),
        Some("w1: its tab in front in Safari window 90, another Margin window hosting since: its card here")
    );
    assert!(s.idle());
}

#[test]
fn no_request_to_a_copy_that_never_answers_holds_the_queue() {
    // (docs/LINK-RESILIENCE.md §1: with no time limit, each ends on evidence or is raced; none holds a pick up.)
    // A tab's close: told, waited for by nothing; the next pick shown at once.
    let (s, world, _) = tab_switch_world();
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) })
    });
    let held = |c: &Command| match c {
        Command::Ask { .. } => None,
        c => Some(usual(c)),
    };
    let out = s.input(&json!({ "type": "library", "request": { "type": "closeTab", "item": "w1", "windowId": 1 } }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut held.clone());
    assert_eq!(kinds(&seen), ["ask hostClose"]);
    let (seen, _) = pump_holding(&s, &world, pick(&s, "a1", 1), 0, &mut held.clone());
    assert_eq!(kinds(&seen), ["engine open"], "the close's answer waited for by nothing");
    assert!(s.idle());
    // Mute: its copy works outside the queue; the next pick at once; its answer still applied after.
    let (s, world, _) = tab_switch_world();
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) })
    });
    let out = s.input(&json!({ "type": "library", "request": { "type": "muteTab", "item": "w1" } }));
    let (seen, mute) = pump_holding(&s, &world, out, 0, &mut held.clone());
    assert_eq!(kinds(&seen), ["ask hostMute"]);
    let (seen, _) = pump_holding(&s, &world, pick(&s, "a1", 1), 0, &mut held.clone());
    assert_eq!(kinds(&seen), ["engine open"]);
    let out = s.answer(mute[0].0, json!({ "result": { "muted": true } }));
    pump(&s, &world, out, &mut usual);
    assert!(s.core().read(|st| st.safari_muted.contains("w1")) && s.idle());
    // A window asked of the copy for a show (newWindow, under the engine's open): given up once another item is picked.
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    s.core().edit(Field::Requested, |st| st.requested.insert(1, "mine".into()));
    s.core().edit(Field::Showing, |st| st.showing.insert("safari:s-default".into(), "mine".into()));
    let out = s.input(&json!({ "type": "call", "id": 2, "flow": "requestWindow", "args": { "profile": "s-default", "role": "main" } }));
    let (seen, asked) = pump_holding(&s, &world, out, 0, &mut held.clone());
    assert_eq!(kinds(&seen), ["ask newWindow"]);
    s.core().edit(Field::Requested, |st| st.requested.insert(1, "other".into()));
    let seen = pump(&s, &world, s.tick(0.0), &mut usual);
    assert_eq!(kinds(&seen), ["cancel", "reply"]);
    assert_eq!(seen[0], Command::Cancel { profile: "s-default".into(), id: asked[0].0 });
    assert_eq!(
        s.done().last().map(String::as_str),
        Some(
            "Safari window for a profile: not made (given up (no longer wanted)): mine shown for safari:p8010; asked for since: other in Margin's window 1"
        )
    );
    // A window closed at Margin's quit (the engine's): judged when Margin quits and at each of its link's events after
    // (an ack, a tock: `linked`), never on a timer: its copy reading it waited for.
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    let out = s
        .input(&json!({ "type": "call", "id": 3, "flow": "closeWindow", "args": { "profile": null, "windowId": 91 } }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut held.clone());
    assert_eq!(kinds(&seen), ["ask closeWindow"]);
    let out = s.input(&json!({ "type": "quitting" }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut held.clone());
    assert!(seen.is_empty(), "its copy reading it (nothing unacked): still waited for");
    // (Its copy then not reading what it was sent before the quit, but no event of its link since: nothing judged at a
    // look of the feedback's pace; `slowSay` paces the words only.)
    world.slow.borrow_mut().insert("s-default".into(), 5.0);
    let (seen, _) = pump_holding(&s, &world, s.tick(0.0), 3, &mut held.clone());
    assert!(seen.is_empty(), "no time decides it: {seen:?}");
    // An event of its link (an ack, a tock) after it: not acked yet isn't evidence its copy isn't reading (the merge
    // review, 2026-11-25): still waited for, to its answer or quitWait (the next tests).
    world.slow.borrow_mut().insert("s-default".into(), world.now.get() + 1.0);
    let out = s.input(&json!({ "type": "linked", "profile": "s-default" }));
    let seen = pump_holding(&s, &world, out, 0, &mut held.clone()).0;
    assert!(seen.is_empty(), "not given up for being unacked: {seen:?}");
}

#[test]
fn at_quit_a_close_not_acked_yet_is_answered_when_its_copy_reads_it() {
    // (The merge review, 2026-11-25: a close sent a moment before the quit, not acked yet, was given up as the quit came,
    // though its copy read it the next moment, and the window was left in the marker. It ends on its answer now.)
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    world.now.set(10.0);
    s.input(&json!({ "type": "options", "options": { "quitWait": 6 } }));
    let mut held = |c: &Command| match c {
        Command::Ask { .. } => None,
        c => Some(usual(c)),
    };
    let out = s
        .input(&json!({ "type": "call", "id": 3, "flow": "closeWindow", "args": { "profile": null, "windowId": 91 } }));
    let (seen, asked) = pump_holding(&s, &world, out, 0, &mut held);
    assert_eq!(kinds(&seen), ["ask closeWindow"]);
    // Sent 2 ms before, not acked yet, as Margin quits: not cancelled.
    world.slow.borrow_mut().insert("s-default".into(), 0.002);
    world.now.set(10.002);
    let out = s.input(&json!({ "type": "quitting" }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut held);
    assert!(seen.is_empty(), "not given up as the quit comes: {seen:?}");
    // Its copy reads it (acked), then answers: closed, confirmed.
    world.slow.borrow_mut().remove("s-default");
    let out = s.input(&json!({ "type": "linked", "profile": "s-default" }));
    assert!(pump_holding(&s, &world, out, 0, &mut held).0.is_empty());
    let answer = usual(&asked[0].1);
    let seen = pump(&s, &world, s.answer(asked[0].0, answer), &mut usual);
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!("{seen:?}") };
    assert_eq!(value, &json!(true), "closed by its copy: {:?}", s.done());
    assert!(!s.done().iter().any(|l| l.contains("given up")), "{:?}", s.done());
}

#[test]
fn at_quit_a_copy_not_reading_is_given_up_once_its_request_went_unread_a_second_and_asked_nothing_more() {
    // (A stalled copy: no ack, no tock. 2026-12-10 21:06:23: one starved of time read nothing for ~4 s and the quit
    // waited the whole quitWait (6 s). Unread `quitUnreadWait` (1 s) at the quit: given up then; its windows go with
    // its Safari's exit.)
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    world.now.set(10.0);
    s.input(&json!({ "type": "options", "options": { "quitWait": 6 } }));
    let mut held = |c: &Command| match c {
        Command::Ask { .. } => None,
        c => Some(usual(c)),
    };
    let out = s
        .input(&json!({ "type": "call", "id": 3, "flow": "closeWindow", "args": { "profile": null, "windowId": 91 } }));
    let (_, asked) = pump_holding(&s, &world, out, 0, &mut held);
    // (Unread for 0.2 s as Margin quits: not given up yet.)
    world.slow.borrow_mut().insert("s-default".into(), 0.2);
    world.now.set(10.2);
    let out = s.input(&json!({ "type": "quitting" }));
    assert!(pump_holding(&s, &world, out, 0, &mut held).0.is_empty(), "not given up as the quit comes");
    world.slow.borrow_mut().insert("s-default".into(), 0.9);
    world.now.set(10.9);
    let at = s.tick(10.9);
    assert!(at.start.is_empty(), "nor before it went unread a second");
    assert_eq!(at.deadline, Some(11.0), "its bound: a second after it was sent, unread");
    world.slow.borrow_mut().insert("s-default".into(), 1.0);
    world.now.set(11.0);
    let seen = pump(&s, &world, s.tick(11.0), &mut usual);
    assert_eq!(kinds(&seen), ["cancel", "reply"], "{seen:?}");
    assert_eq!(seen[0], Command::Cancel { profile: "s-default".into(), id: asked[0].0 });
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
    assert_eq!(value, &json!(false), "not confirmed closed: the engine keeps it in its marker");
    assert!(
        s.done().contains(
            &"at quit: closeWindow for s-default unread by its copy for 1.0 s (stalled): left in the marker, nothing more asked of it at this quit".into()
        ),
        "{:?}",
        s.done()
    );
    // One asked later in the quit, of that copy found stalled: not asked at all, answered at once.
    world.slow.borrow_mut().remove("s-default");
    let out = s
        .input(&json!({ "type": "call", "id": 4, "flow": "closeWindow", "args": { "profile": null, "windowId": 92 } }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut held);
    assert_eq!(kinds(&seen), ["reply"], "{seen:?}");
    assert_eq!(world.now.get(), 11.0, "no wait");
}

#[test]
fn at_quit_a_copy_that_reads_its_request_late_is_waited_for_anew() {
    // (Unread nearly a second, then read: its bound moves to quitWait after the quit began; its answer taken.)
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    world.now.set(10.0);
    s.input(&json!({ "type": "options", "options": { "quitWait": 6 } }));
    let mut held = |c: &Command| match c {
        Command::Ask { .. } => None,
        c => Some(usual(c)),
    };
    let out = s
        .input(&json!({ "type": "call", "id": 3, "flow": "closeWindow", "args": { "profile": null, "windowId": 91 } }));
    let (_, asked) = pump_holding(&s, &world, out, 0, &mut held);
    world.slow.borrow_mut().insert("s-default".into(), 0.5);
    world.now.set(10.5);
    let out = s.input(&json!({ "type": "quitting" }));
    assert!(pump_holding(&s, &world, out, 0, &mut held).0.is_empty());
    // Read at 10.9 (acked: not slow any more).
    world.slow.borrow_mut().remove("s-default");
    world.now.set(10.9);
    let out = s.input(&json!({ "type": "linked", "profile": "s-default" }));
    assert!(pump_holding(&s, &world, out, 0, &mut held).0.is_empty());
    world.now.set(11.0);
    let at = s.tick(11.0);
    assert!(at.start.is_empty(), "read: not given up at its old bound");
    world.now.set(16.4);
    assert!(s.tick(16.4).start.is_empty(), "waited for until quitWait after the quit began");
    let answer = usual(&asked[0].1);
    let seen = pump(&s, &world, s.answer(asked[0].0, answer), &mut usual);
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!("{seen:?}") };
    assert_eq!(value, &json!(true), "closed by its copy: {:?}", s.done());
    assert!(!s.done().iter().any(|l| l.contains("given up") || l.contains("stalled")), "{:?}", s.done());
}

#[test]
fn at_quit_a_copy_that_acks_then_never_answers_holds_the_quit_no_longer_than_quit_wait() {
    // (The engine's own quit pattern: `quitWait` after the quit began, the window not confirmed closed left in its
    // marker, closed later.)
    let (s, world, _) = session();
    world.profiles.borrow_mut().push("s-default".into());
    world.now.set(10.0);
    s.input(&json!({ "type": "options", "options": { "quitWait": 6 } }));
    let mut held = |c: &Command| match c {
        Command::Ask { .. } => None,
        c => Some(usual(c)),
    };
    // Its copy reading (acked: not slow), never answering.
    let out = s
        .input(&json!({ "type": "call", "id": 3, "flow": "closeWindow", "args": { "profile": null, "windowId": 91 } }));
    let (seen, asked) = pump_holding(&s, &world, out, 0, &mut held);
    assert_eq!(kinds(&seen), ["ask closeWindow"]);
    let out = s.input(&json!({ "type": "quitting" }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut held);
    assert!(seen.is_empty(), "read by its copy: waited for at the quit");
    // Not before it (the slow words' look at 13 s decides nothing).
    s.tick(0.0);
    world.now.set(13.0);
    let at13 = s.tick(13.0);
    assert!(at13.start.is_empty());
    assert_eq!(at13.deadline, Some(16.0), "no longer than quitWait after the quit began");
    world.now.set(15.9);
    assert!(s.tick(15.9).start.is_empty());
    world.now.set(16.0);
    let seen = pump(&s, &world, s.tick(16.0), &mut usual);
    assert_eq!(kinds(&seen), ["cancel", "reply"], "{seen:?}");
    assert_eq!(seen[0], Command::Cancel { profile: "s-default".into(), id: asked[0].0 });
    let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
    assert_eq!(value, &json!(false), "not confirmed closed: the engine keeps it in its marker");
    assert!(
        s.done().contains(
            &"at quit: closeWindow for s-default unanswered after quitWait (6.0 s): left in the marker".into()
        ),
        "{:?}",
        s.done()
    );
    // One asked later in the quit: the same bound, from the quit's start (none left here: sent, not waited for).
    let out = s
        .input(&json!({ "type": "call", "id": 4, "flow": "closeWindow", "args": { "profile": null, "windowId": 92 } }));
    let (seen, _) = pump_holding(&s, &world, out, 0, &mut held);
    assert_eq!(kinds(&seen), ["ask closeWindow", "cancel", "reply"], "{seen:?}");
    assert_eq!(world.now.get(), 16.0);
}

// Its profile's window prepared out of sight at launch (there, hosted, parked) and Margin's window hosting nothing yet:
// the window's page told it hosts before its copy is asked for the tab, so its loader shows while a slow copy answers
// (2026-11-28: Safari's background paused, hostShow 4.2 s, the page area left blank meanwhile); hosted after.
#[test]
fn a_web_item_of_a_prepared_window_shows_the_loader_while_its_copy_is_asked() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
    world.hosted.borrow_mut().push(HostTarget::Safari("s-default".into(), Role::Main).id());
    item(
        &lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://a/", "title": "A" }),
    );
    let mut at_ask: Vec<Value> = vec![];
    let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w1", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => {
            at_ask = world.acts.borrow().clone();
            usual(c)
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask hostShow", "engine open"], "the tab first, then its window shown");
    assert!(
        named(&at_ask, "setHosting").contains(&json!(["setHosting", 1, true])),
        "hosting before the ask: {at_ask:?}"
    );
    assert!(
        named(&at_ask, "setShowing").contains(&json!(["setShowing", 1, "A", "com.apple.Safari", "quick"])),
        "its loader: {at_ask:?}"
    );
    assert_eq!(s.core().hosting(), Some(1));
    let a = acts(&world);
    assert!(!named(&a, "setHosting").contains(&json!(["setHosting", 1, false])), "never let go: {a:?}");
}

// The same, its copy refusing the tab: the window's page let go of hosting again (nothing shown there, nothing hosted).
#[test]
fn a_web_item_of_a_prepared_window_refused_lets_the_page_go() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
    world.hosted.borrow_mut().push(HostTarget::Safari("s-default".into(), Role::Main).id());
    item(
        &lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://a/", "title": "A" }),
    );
    let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w1", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => json!({ "error": "refused" }),
        c => usual(c),
    });
    assert!(!kinds(&seen).contains(&"engine open".to_string()), "nothing shown: {:?}", kinds(&seen));
    let a = acts(&world);
    let hosting = named(&a, "setHosting");
    assert_eq!(hosting.last(), Some(&json!(["setHosting", 1, false])), "let go again: {hosting:?}");
    assert_eq!(s.core().hosting(), None);
}

#[test]
fn profile_names_readable_moves_items_held_in_the_default_profile_into_their_own() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().extend(["s-default".to_string(), "s-work".to_string()]);
    let web = |p: Value| json!({ "target": { "kind": "web", "browser": "safari", "profile": p }, "url": "https://e.example/", "title": "E" });
    item(&lib, "w1", web(json!("s-work")));
    item(&lib, "w2", web(Value::Null));
    item(&lib, "w3", web(json!("s-work")));
    set(
        &s,
        json!({
            "open": { "put": [["w1", "safari:s-default", "s-default"], ["w2", "safari:s-default", "s-default"], ["w3", "safari:s-work", "s-work"]] },
            "shown": { "put": [[1, "w1"]] },
            "safariWindows": { "put": [["s-default", "main", 90], ["s-work", "main", 91]] },
        }),
    );
    let n = s.done().len();
    let out = s.input(&json!({ "type": "profileNamesKnown" }));
    pump(&s, &world, out, &mut usual);
    let said = &s.done()[n..];
    assert!(
        said.iter().any(|l| l
            .contains("Safari's profile names readable: 1 item(s) open in the default profile moved into their own")),
        "{said:?}"
    );
    // Its own profile's now, shown again in the window it was shown in; the one whose own is the default stays.
    assert_eq!(s.core().read(|x| x.open.get("w1").and_then(|o| o.profile.clone())).as_deref(), Some("s-work"));
    assert_eq!(s.core().read(|x| x.shown.get(&1).cloned()).as_deref(), Some("w1"));
    assert_eq!(s.core().read(|x| x.open.get("w2").and_then(|o| o.profile.clone())).as_deref(), Some("s-default"));
    // Nothing held in the default profile: nothing said, nothing done.
    let n = s.done().len();
    let out = s.input(&json!({ "type": "profileNamesKnown" }));
    let seen = pump(&s, &world, out, &mut usual);
    assert!(seen.is_empty() && s.done()[n..].iter().all(|l| !l.contains("moved into their own")), "{seen:?}");
}

// ---- Chrome and Edge, where the platform hosts them (docs/HOSTED-WINDOWS-CHROMIUM.md §11 step 6c) ----

/// An Edge space's item (its profile's copy's id, as its space has it).
fn edge_item(lib: &TestLibrary) {
    item(
        lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "edge", "profile": "p-e1" }, "url": "https://a/", "title": "" }),
    );
}

#[test]
fn an_edge_item_where_edge_is_hosted_its_profiles_window_then_its_tab_shown() {
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["edge"] } }));
    world.profiles.borrow_mut().push("p-e1".into());
    edge_item(&lib);
    let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w1", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Engine { op, .. } if op == "open" => {
            // (The engine asks for the window as it opens: the copy makes it.)
            s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("p-e1".into(), Role::Main), 90));
            json!({ "shown": "edge:p-e1", "placed": true })
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["engine open", "ask hostShow"]);
    let Command::Engine { args, .. } = &seen[0] else { panic!() };
    assert_eq!(args["target"], json!({ "kind": "edge", "profile": "p-e1", "role": "main" }));
    let Command::Ask { payload, profile, .. } = &seen[1] else { panic!() };
    assert_eq!(profile, "p-e1");
    assert_eq!(
        Value::Object(payload.clone()),
        json!({ "windowId": 90, "itemId": "w1", "url": "https://a/", "pinned": false })
    );
    let done = s.done();
    assert!(
        done[0].starts_with("edge:p") && done[0].ends_with(": shown"),
        "its id hashed, never the profile's: {done:?}"
    );
    assert!(!done[0].contains("p-e1"), "{done:?}");
    assert_eq!(done[1], "w1: shown in Edge window 90");
    assert_eq!(s.core().open_item("w1"), Some(OpenItem { host: "edge:p-e1".into(), profile: Some("p-e1".into()) }));
    let a = acts(&world);
    assert_eq!(
        named(&a, "setShowing")[0],
        json!(["setShowing", 1, "Edge", "com.microsoft.edgemac", "usual"]),
        "no title: Edge's name"
    );
}

#[test]
fn an_edge_profiles_window_asked_hosted_with_a_mark_the_engine_binds_it_by() {
    let (s, world, _) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["edge"] } }));
    s.core().edit(Field::SafariWindows, |st| st.web_browsers.insert("p-e1".into(), "edge".into()));
    let out = s.input(
        &json!({ "type": "call", "id": 3, "flow": "requestWindow", "args": { "profile": "p-e1", "role": "main" } }),
    );
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "newWindow" => {
            json!({ "result": { "windowId": 91, "state": "normal", "bounds": { "left": 1, "top": 2, "width": 3, "height": 4 } } })
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask newWindow", "reply"], "no Safari waker");
    let Command::Ask { payload, profile, .. } = &seen[0] else { panic!() };
    assert_eq!(profile, "p-e1");
    let mark = payload.get("mark").and_then(Value::as_str).unwrap_or_default().to_string();
    assert!(crate::hosted_browser::valid_mark(&mark), "{payload:?}");
    assert_eq!(Value::Object(payload.clone()), json!({ "fullscreen": false, "hosted": true, "mark": mark }));
    let Command::Reply { value, .. } = &seen[1] else { panic!() };
    assert_eq!(
        value,
        &json!({ "id": 91, "bounds": { "x": 1.0, "y": 2.0, "width": 3.0, "height": 4.0 }, "mark": mark }),
        "the mark the engine finds its window by"
    );
    assert_eq!(s.done(), ["Edge window 91 made for hosting"]);
    assert_eq!(s.core().safari_window("p-e1", Role::Main), Some(91));
}

#[test]
fn a_browser_its_platform_doesnt_host_is_refused_and_safari_stays_the_default() {
    // (The Mac: Safari only, its options unchanged.)
    let (s, world, lib) = session();
    edge_item(&lib);
    let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w1", "windowId": 1 } }));
    assert!(pump(&s, &world, out, &mut usual).is_empty());
    let card = "Margin's window 1: w1 couldn't be shown: its card (no reason known)";
    assert_eq!(s.done(), ["w1: edge isn't hosted yet", card], "never that Margin in it didn't answer");
    // (Windows: Chrome and Edge, not Safari.)
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["chrome", "edge"] } }));
    item(&lib, "w2", json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://a/" }));
    let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w2", "windowId": 1 } }));
    assert!(pump(&s, &world, out, &mut usual).is_empty());
    assert_eq!(s.done(), ["w2: safari isn't hosted yet", &card.replace("w1", "w2")]);
}

#[test]
fn safaris_flow_is_the_same_where_chrome_and_edge_are_hosted_too() {
    // (Its item shown, a pane's window asked for: every command handed out and every line said, compared.)
    let run = |options: Option<Value>| {
        let (s, world, lib) = session();
        if let Some(o) = options {
            s.input(&json!({ "type": "options", "options": o }));
            s.core().edit(Field::SafariWindows, |st| st.web_browsers.insert("p-e1".into(), "edge".into()));
        }
        world.profiles.borrow_mut().push("s-default".into());
        item(
            &lib,
            "w1",
            json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://a/" }),
        );
        let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w1", "windowId": 1 } }));
        let mut seen = pump(&s, &world, out, &mut |c| match c {
            Command::Engine { op, .. } if op == "open" => {
                s.core()
                    .edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
                json!({ "shown": "safari:s-default", "placed": true })
            }
            c => usual(c),
        });
        let out = s.input(&json!({ "type": "call", "id": 2, "flow": "requestWindow", "args": { "profile": "s-default", "role": "card" } }));
        seen.extend(pump(&s, &world, out, &mut usual));
        (seen, s.done(), acts(&world))
    };
    let mac = run(None);
    assert_eq!(kinds(&mac.0), ["engine open", "ask hostShow", "ask newWindow", "waker closeWoken", "reply"]);
    assert_eq!(mac, run(Some(json!({ "browsers": ["safari", "edge"] }))));
}

// ---- a window per item (Chrome and Edge where the platform says so: slice 4) ----

/// A session hosting Edge with a window per item, and `n` Edge items `w1`…`wn` of profile `p-e1`.
fn item_windows_world(n: usize) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["edge"], "itemWindows": ["edge"] } }));
    world.profiles.borrow_mut().push("p-e1".into());
    for i in 1..=n {
        item(
            &lib,
            &format!("w{i}"),
            json!({ "target": { "kind": "web", "browser": "edge", "profile": "p-e1" }, "url": format!("https://{i}.example/"), "title": "" }),
        );
    }
    (s, world, lib)
}

/// The engine's open of an item's window, as Windows' makes it (its copy's window `90 + n`), and the rest usual; the
/// copy's `hostMayClose` answered by `may`.
fn item_engine(s: &Session, may: fn(&str) -> Value) -> impl FnMut(&Command) -> Value + '_ {
    let core = s.core();
    move |c: &Command| match c {
        Command::Engine { op, args } if op == "open" => {
            let item = args["target"]["item"].as_str().unwrap_or("").to_string();
            let n: i64 = item.trim_start_matches('w').parse().unwrap_or(0);
            if !core.ports.is_hosted(&format!("edge:p-e1@{item}")) {
                core.edit(Field::SafariWindows, |st| st.item_windows.insert(item.clone(), ("p-e1".into(), 90 + n)));
            }
            json!({ "shown": format!("edge:p-e1@{item}"), "placed": true })
        }
        Command::Ask { kind, payload, .. } if kind == "hostMayClose" => may(payload["itemId"].as_str().unwrap_or("")),
        c => usual(c),
    }
}

fn show_item(s: &Session, world: &World, item: &str, answer: &mut dyn FnMut(&Command) -> Value) -> Vec<Command> {
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": item, "windowId": 1 } }));
    pump(s, world, out, answer)
}

#[test]
fn back_for_an_item_with_a_window_of_its_own_names_that_window() {
    let (s, world, _) = item_windows_world(2);
    let mut engine = item_engine(&s, |_| json!({ "result": { "ok": true } }));
    show_item(&s, &world, "w1", &mut engine);
    show_item(&s, &world, "w2", &mut engine);
    let out = s.input(&json!({ "type": "navigate", "kind": "goBack", "window": 1 }));
    let made = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => json!({ "result": { "tabId": 501, "created": false } }),
        c => engine(c),
    });
    let asked: Vec<_> = made
        .iter()
        .filter_map(|c| match c {
            Command::Ask { kind, payload, .. } => Some((kind.as_str(), Value::Object(payload.clone()))),
            _ => None,
        })
        .collect();
    assert_eq!(
        asked,
        [
            ("hostShow", json!({ "windowId": 92, "itemId": "w2", "url": "https://2.example/" })),
            ("goBack", json!({ "tabId": 501 }))
        ],
        "never -1: Firefox finds no tab in no window"
    );
}

#[test]
fn an_items_row_goes_back_to_its_page_in_a_full_screen_of_its_own() {
    let (s, world, _) = item_windows_world(1);
    let mut engine = item_engine(&s, |_| json!({ "result": { "ok": true } }));
    show_item(&s, &world, "w1", &mut engine);
    let opens =
        |made: &[Command]| made.iter().filter(|c| matches!(c, Command::Engine { op, .. } if op == "open")).count();
    let again = show_item(&s, &world, "w1", &mut engine);
    assert_eq!(opens(&again), 0, "shown already: nothing opened");
    world.not_alone.borrow_mut().push("edge:p-e1@w1".into());
    let back = show_item(&s, &world, "w1", &mut engine);
    assert_eq!(opens(&back), 1, "the engine asked for it again: it goes to the page's full screen");
}

#[test]
fn an_items_window_made_again_with_its_browsers_toolbar_is_the_items_from_then_on() {
    let (s, world, _) = item_windows_world(1);
    let mut engine = item_engine(&s, |_| json!({ "result": { "ok": true } }));
    show_item(&s, &world, "w1", &mut engine);
    let its = |s: &Session| s.core().read(|st| st.item_windows.get("w1").cloned());
    assert_eq!(its(&s), Some(("p-e1".into(), 91)));
    let ask = |on: Value, bounds: Value, answer: Value| {
        let out = s.input(&json!({ "type": "call", "id": 7, "flow": "itemToolbar",
            "args": { "profile": "p-e1", "item": "w1", "on": on, "bounds": bounds } }));
        let seen = pump(&s, &world, out, &mut |c: &Command| match c {
            Command::Ask { kind, .. } if kind == "hostToolbar" => answer.clone(),
            c => usual(c),
        });
        let asked = seen.iter().find_map(|c| match c {
            Command::Ask { kind, payload, .. } if kind == "hostToolbar" => Some(Value::Object(payload.clone())),
            _ => None,
        });
        let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
        (asked, value.clone())
    };
    let bounds = json!({ "left": 200, "top": 38, "width": 1000, "height": 800 });
    let (asked, reply) = ask(json!(true), Value::Null, json!({ "result": { "windowId": 140, "bounds": bounds } }));
    assert_eq!(asked, Some(json!({ "itemId": "w1", "on": true })));
    assert_eq!(reply["id"], 140);
    assert_eq!(reply["bounds"]["y"], 38.0);
    assert_eq!(its(&s), Some(("p-e1".into(), 140)), "its shows, its close and its pushes go to the new one");
    // Back, where the shell wants it.
    let at = json!({ "x": 200.0, "y": 6.0, "width": 1000.0, "height": 832.0 });
    let (asked, reply) = ask(json!(false), at, json!({ "result": { "windowId": 141, "bounds": null, "page": null } }));
    assert_eq!(asked.unwrap()["bounds"], json!({ "left": 200.0, "top": 6.0, "width": 1000.0, "height": 832.0 }));
    assert_eq!(reply, json!({ "id": 141, "bounds": null, "page": null, "color": null, "behind": null }));
    // Only asked how it is.
    let size = json!({ "width": 700, "height": 760 });
    let (asked, reply) = ask(
        Value::Null,
        Value::Null,
        json!({ "result": { "windowId": 141, "page": size, "color": "#d5e6ff", "behind": true } }),
    );
    assert_eq!((asked, &reply["page"], &reply["color"]), (Some(json!({ "itemId": "w1" })), &size, &json!("#d5e6ff")));
    assert_eq!(reply["behind"], true, "an extension's own tab in front of it");
    // Refused by its copy: as it was. An item with no window of its own: nothing asked.
    let (_, reply) = ask(json!(true), Value::Null, json!({ "result": null }));
    assert_eq!((reply, its(&s)), (Value::Null, Some(("p-e1".into(), 141))));
    s.core().edit(Field::SafariWindows, |st| st.item_windows.clear());
    assert_eq!(ask(json!(true), Value::Null, json!({ "result": null })), (None, Value::Null));
}

#[test]
fn whats_on_a_page_held_in_its_place_by_the_copy_its_window_is_shown_by() {
    let (s, world, _) = item_windows_world(1);
    let ask = |args: Value, answer: Value| {
        let out = s.input(&json!({ "type": "call", "id": 7, "flow": "holdPage", "args": args }));
        let seen = pump(&s, &world, out, &mut |c: &Command| match c {
            Command::Ask { kind, .. } if kind == "hostHold" => answer.clone(),
            c => usual(c),
        });
        let asked = seen.iter().find_map(|c| match c {
            Command::Ask { kind, payload, .. } if kind == "hostHold" => Some(Value::Object(payload.clone())),
            _ => None,
        });
        let Some(Command::Reply { value, .. }) = seen.last() else { panic!() };
        (asked, value.clone())
    };
    let (asked, held) =
        ask(json!({ "profile": "p-e1", "windowId": 91, "on": true }), json!({ "result": { "held": true } }));
    assert_eq!((asked, held), (Some(json!({ "windowId": 91, "on": true })), json!(true)));
    // Asked with no `on`: once it's drawn there.
    let (asked, drawn) =
        ask(json!({ "profile": "p-e1", "windowId": 91, "on": null }), json!({ "result": { "held": true } }));
    assert_eq!((asked, drawn), (Some(json!({ "windowId": 91 })), json!(true)));
    // A page that doesn't scroll; a copy from before it: moves with its window.
    let let_go = json!({ "profile": "p-e1", "windowId": 91, "on": false });
    assert_eq!(ask(let_go.clone(), json!({ "result": { "held": false } })).1, json!(false));
    assert_eq!(ask(let_go, json!({ "error": "unknown request" })).1, json!(false));
    assert_eq!(ask(json!({ "profile": "p-e1" }), Value::Null), (None, json!(false)), "no window named");
}

#[test]
fn edge_items_each_in_a_window_of_its_own_shown_again_by_window_moves_alone() {
    let (s, world, _) = item_windows_world(2);
    let ok = |_: &str| json!({ "result": { "ok": true } });
    let mut engine = item_engine(&s, ok);
    let seen = show_item(&s, &world, "w1", &mut engine);
    assert_eq!(kinds(&seen), ["engine open", "ask hostShow"]);
    let Command::Engine { args, .. } = &seen[0] else { panic!() };
    assert_eq!(args["target"], json!({ "kind": "edge", "profile": "p-e1", "role": "main", "item": "w1" }));
    let Command::Ask { payload, .. } = &seen[1] else { panic!() };
    assert_eq!(payload["windowId"], 91);
    assert_eq!(s.core().open_item("w1"), Some(OpenItem { host: "edge:p-e1@w1".into(), profile: Some("p-e1".into()) }));
    let seen = show_item(&s, &world, "w2", &mut engine);
    assert_eq!(kinds(&seen), ["engine open", "ask hostShow"]);
    world.hosted.borrow_mut().extend(["edge:p-e1@w1".to_string(), "edge:p-e1@w2".to_string()]);
    // (Back to the first: its own window shown again, no tab switched in it: nothing for the copy to do.)
    let seen = show_item(&s, &world, "w1", &mut engine);
    assert_eq!(kinds(&seen), ["engine open"], "window moves alone");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("w1"));
}

#[test]
fn an_items_window_asked_for_is_kept_as_that_items() {
    let (s, world, _) = item_windows_world(1);
    s.core().edit(Field::SafariWindows, |st| st.web_browsers.insert("p-e1".into(), "edge".into()));
    let call = json!({ "type": "call", "id": 3, "flow": "requestWindow", "args": { "profile": "p-e1", "role": "main", "item": "w1" } });
    let seen = pump(&s, &world, s.input(&call), &mut usual);
    assert_eq!(kinds(&seen), ["ask newWindow", "reply"]);
    assert_eq!(s.core().read(|st| st.item_windows.get("w1").cloned()), Some(("p-e1".to_string(), 90)));
    assert_eq!(s.core().safari_window("p-e1", Role::Main), None, "not the profile's main window");
}

#[test]
fn past_the_cap_the_oldest_window_its_page_may_lose_is_closed_by_its_copy_one_with_a_draft_kept() {
    let n = ITEM_WINDOWS + 1;
    let (s, world, _) = item_windows_world(n);
    // (w1 has a draft: kept; w2 may go.)
    let may = |item: &str| {
        if item == "w1" {
            json!({ "result": { "ok": false, "why": "edited" } })
        } else {
            json!({ "result": { "ok": true } })
        }
    };
    let mut engine = item_engine(&s, may);
    let mut seen = Vec::new();
    for i in 1..=n {
        seen = show_item(&s, &world, &format!("w{i}"), &mut engine);
        world.hosted.borrow_mut().push(format!("edge:p-e1@w{i}"));
    }
    let asked: Vec<String> = seen
        .iter()
        .filter_map(|c| match c {
            Command::Ask { kind, payload, .. } if kind == "hostMayClose" || kind == "closeWindow" => {
                Some(format!("{kind} {}", payload.get("itemId").or(payload.get("windowId")).unwrap_or(&Value::Null)))
            }
            Command::Engine { op, args } if op == "close" => {
                Some(format!("close {}", args["host"].as_str().unwrap_or("")))
            }
            _ => None,
        })
        .collect();
    assert_eq!(asked, ["hostMayClose \"w1\"", "hostMayClose \"w2\"", "close edge:p-e1@w2", "closeWindow 92"]);
    assert_eq!(s.core().read(|st| st.item_windows.len()), ITEM_WINDOWS);
    assert_eq!(s.core().open_item("w2"), None, "its page gone: not open, opened again when it's shown");
    assert!(s.core().open_item("w1").is_some());
    assert!(s.done().iter().any(|l| l.contains("w1: its window kept past the cap (edited)")));
}

#[test]
fn past_the_cap_with_every_page_refusing_its_windows_stay_and_its_said() {
    let n = ITEM_WINDOWS + 1;
    let (s, world, _) = item_windows_world(n);
    let refuse = |_: &str| json!({ "result": { "ok": false, "why": "playing" } });
    let mut engine = item_engine(&s, refuse);
    for i in 1..=n {
        show_item(&s, &world, &format!("w{i}"), &mut engine);
        world.hosted.borrow_mut().push(format!("edge:p-e1@w{i}"));
    }
    assert_eq!(s.core().read(|st| st.item_windows.len()), n, "over the cap rather than a page lost");
    assert!(
        s.done().iter().any(|l| l.contains("over the cap") && l.contains("none could be closed")),
        "{:?}",
        s.done()
    );
}

#[test]
fn closing_an_item_with_a_window_of_its_own_closes_that_window_by_its_copy() {
    let (s, world, _) = item_windows_world(1);
    let ok = |_: &str| json!({ "result": { "ok": true } });
    let mut engine = item_engine(&s, ok);
    show_item(&s, &world, "w1", &mut engine);
    world.hosted.borrow_mut().push("edge:p-e1@w1".into());
    let out = s.input(&json!({ "type": "call", "id": 5, "flow": "close", "args": { "item": "w1" } }));
    let seen = pump(&s, &world, out, &mut engine);
    assert_eq!(kinds(&seen), ["engine close", "ask closeWindow", "reply"], "never a tab closed in it");
    assert_eq!(s.core().read(|st| st.item_windows.len()), 0);
}

#[test]
fn an_edge_items_profile_not_linked_is_started_by_the_platform_or_the_person_told_why_not() {
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["edge"] } }));
    lib.put(
        "spaces",
        "sp",
        json!({ "name": "Work", "emoji": "", "color": "", "order": 0, "browser": "edge", "profile": "p-e1" }),
    );
    lib.put("windows", "1", json!({ "spaceId": "sp" }));
    item(
        &lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "edge", "profile": "p-e1" }, "url": "https://a/", "title": "", "spaceId": "sp" }),
    );
    // (Started, its copy linked: the show goes on.)
    let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w1", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => {
            world.profiles.borrow_mut().push("p-e1".into());
            json!({ "linked": true })
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen)[0], "waker ensureLinked");
    let Command::Waker { args, .. } = &seen[0] else { panic!() };
    assert_eq!(Value::Object(args.clone()), json!({ "profile": "p-e1", "browser": "edge" }));
    assert!(kinds(&seen).contains(&"engine open".to_string()), "{:?}", kinds(&seen));
    // (Not: its card says why, nothing opened.)
    for why in ["profile", "start"] {
        let (s, world, lib) = session();
        s.input(&json!({ "type": "options", "options": { "browsers": ["edge"] } }));
        lib.put(
            "spaces",
            "sp",
            json!({ "name": "Work", "emoji": "", "color": "", "order": 0, "browser": "edge", "profile": "p-e1" }),
        );
        lib.put("windows", "1", json!({ "spaceId": "sp" }));
        item(
            &lib,
            "w1",
            json!({ "target": { "kind": "web", "browser": "edge", "profile": "p-e1" }, "url": "https://a/", "title": "", "spaceId": "sp" }),
        );
        let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "w1", "windowId": 1 } }));
        let seen = pump(&s, &world, out, &mut |c| match c {
            Command::Waker { op, .. } if op == "ensureLinked" => json!({ "linked": false, "why": why }),
            c => usual(c),
        });
        assert_eq!(kinds(&seen), ["waker ensureLinked"], "{why}");
        let cards = named(&acts(&world), "setFailed");
        assert_eq!(cards, [json!(["setFailed", 1, "https://a/", "com.microsoft.edgemac", why])]);
    }
}

// An item's own window a popup (Windows: `itemWindowType: "popup"`, feat/item-popups): asked made around the item's
// own tab (`itemId`; its page kept) or, with none, at its address; the copy's type and its tab's title in the reply,
// the engine's evidence for a window whose title isn't the mark. The profile's main window as before.
#[test]
fn an_items_window_asked_as_a_popup_around_its_item_its_type_and_title_in_the_reply() {
    let (s, world, _) = item_windows_world(1);
    s.input(&json!({ "type": "options", "options": { "browsers": ["edge"], "itemWindows": ["edge"], "itemWindowType": "popup" } }));
    s.core().edit(Field::SafariWindows, |st| st.web_browsers.insert("p-e1".into(), "edge".into()));
    let asked = std::cell::RefCell::new(Vec::new());
    let mut answer = |c: &Command| match c {
        Command::Ask { kind, payload, .. } if kind == "newWindow" => {
            asked.borrow_mut().push(Value::Object(payload.clone()));
            json!({ "result": { "windowId": 90, "state": "normal", "type": "popup", "title": "One",
                "bounds": { "left": 20, "top": 20, "width": 1050, "height": 732 } } })
        }
        c => usual(c),
    };
    let call = json!({ "type": "call", "id": 3, "flow": "requestWindow", "args": { "profile": "p-e1", "role": "main", "item": "w1" } });
    let seen = pump(&s, &world, s.input(&call), &mut answer);
    let a = asked.borrow()[0].clone();
    assert_eq!(
        (a["windowType"].clone(), a["itemId"].clone(), a["url"].clone()),
        (json!("popup"), json!("w1"), json!("https://1.example/"))
    );
    assert_eq!(a["hosted"], json!(true));
    let reply = seen
        .iter()
        .find_map(|c| if let Command::Reply { value, .. } = c { Some(value.clone()) } else { None })
        .unwrap();
    assert_eq!(
        (reply["type"].clone(), reply["title"].clone(), reply["id"].clone()),
        (json!("popup"), json!("One"), json!(90))
    );
    assert_eq!(s.core().read(|st| st.item_windows.get("w1").cloned()), Some(("p-e1".to_string(), 90)));
    // The profile's own window: as before, no popup.
    let call =
        json!({ "type": "call", "id": 4, "flow": "requestWindow", "args": { "profile": "p-e1", "role": "main" } });
    pump(&s, &world, s.input(&call), &mut answer);
    assert_eq!(asked.borrow()[1].get("windowType"), None);
}

// A Safari profile's main window asked while one of its items is being shown: made at that item's address, never
// Safari's start page first (it showed for a frame as the hole opened, 2026-12-10); with none being shown, or one that
// isn't a web page, as before; one made ready out of sight a blank page.
#[test]
fn a_safari_main_window_asked_while_its_item_is_shown_is_made_at_the_items_address() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    item(
        &lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "https://1.example/a", "title": "" }),
    );
    item(
        &lib,
        "w2",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": null }, "url": "file:///x", "title": "" }),
    );
    let asked = std::cell::RefCell::new(Vec::new());
    let mut answer = |c: &Command| match c {
        Command::Ask { kind, payload, .. } if kind == "newWindow" => {
            asked.borrow_mut().push(Value::Object(payload.clone()));
            json!({ "result": { "windowId": 90 + asked.borrow().len() as i64, "state": "normal" } })
        }
        c => usual(c),
    };
    let id = s.core().web_target("s-default", Role::Main).id();
    let call = |n: i64| json!({ "type": "call", "id": n, "flow": "requestWindow", "args": { "profile": "s-default", "role": "main" } });
    s.core().edit(Field::Showing, |st| st.showing.insert(id.clone(), "w1".into()));
    pump(&s, &world, s.input(&call(3)), &mut answer);
    s.core().edit(Field::Showing, |st| st.showing.insert(id.clone(), "w2".into()));
    pump(&s, &world, s.input(&call(4)), &mut answer);
    s.core().edit(Field::Showing, |st| st.showing.remove(&id));
    pump(&s, &world, s.input(&call(5)), &mut answer);
    s.core().edit(Field::Showing, |st| st.showing.insert(id.clone(), "w1".into()));
    s.core().edit(Field::PreparingProfile, |st| st.preparing_profile = Some("s-default".into()));
    pump(&s, &world, s.input(&call(6)), &mut answer);
    let urls: Vec<Value> = asked.borrow().iter().map(|a| a.get("url").cloned().unwrap_or(Value::Null)).collect();
    assert_eq!(urls, [json!("https://1.example/a"), Value::Null, Value::Null, json!("about:blank")]);
}

#[test]
fn a_safari_window_made_ready_at_the_start_for_the_web_item_a_window_waits_on_is_made_at_its_address() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    world.profiles.borrow_mut().push("s-other".into());
    let web = |profile: Value, url: &str| json!({ "target": { "kind": "web", "browser": "safari", "profile": profile }, "url": url, "title": "" });
    item(&lib, "w1", web(Value::Null, "https://1.example/a"));
    item(&lib, "w2", web(Value::Null, "file:///x"));
    item(&lib, "w3", web(json!("s-other"), "https://3.example/c"));
    let asked = std::cell::RefCell::new(Vec::new());
    let mut answer = |c: &Command| match c {
        Command::Ask { kind, payload, .. } if kind == "newWindow" => {
            asked.borrow_mut().push(Value::Object(payload.clone()));
            json!({ "result": { "windowId": 90 + asked.borrow().len() as i64, "state": "normal" } })
        }
        c => usual(c),
    };
    let call = |n: i64| json!({ "type": "call", "id": n, "flow": "requestWindow", "args": { "profile": "s-default", "role": "main" } });
    let c = s.core();
    c.edit(Field::PreparingProfile, |st| st.preparing_profile = Some("s-default".into()));
    c.edit(Field::PreparingWindow, |st| st.preparing_window = Some(1));
    // Waited on: its address. Then: an address that isn't http(s); another profile's item; no item waited on; the start
    // not waiting (the launcher's preparation).
    c.edit(Field::Start, |st| st.start.waiting = true);
    let mut ask = |n: i64, requested: Option<&str>, waiting: bool| {
        c.edit(Field::Start, |st| st.start.waiting = waiting);
        c.set_requested(1, requested);
        pump(&s, &world, s.input(&call(n)), &mut answer);
    };
    ask(3, Some("w1"), true);
    ask(4, Some("w2"), true);
    ask(5, Some("w3"), true);
    ask(6, None, true);
    ask(7, None, false);
    let urls: Vec<Value> = asked.borrow().iter().map(|a| a.get("url").cloned().unwrap_or(Value::Null)).collect();
    assert_eq!(
        urls,
        [
            json!("https://1.example/a"),
            json!("about:blank"),
            json!("about:blank"),
            json!("about:blank"),
            json!("about:blank")
        ]
    );
    assert!(
        asked.borrow().iter().all(|a| a.get("fullscreen") == Some(&json!(false))),
        "made ready as a normal window, as before"
    );
}

// ---- a new tab a hosted item's page opens (target=_blank, window.open, a middle click: feat/new-tab-items) ----

/// Two Edge items `t-a1`, `t-a2` of space `sp`, `t-a2` right below `t-a1` in the sidebar (newest at the top: a lower place),
/// each with a window of its own.
fn new_tab_world() -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = item_windows_world(0);
    lib.put(
        "spaces",
        "sp",
        json!({ "name": "Work", "emoji": "", "color": "", "order": 0, "browser": "edge", "profile": "p-e1" }),
    );
    lib.put("windows", "1", json!({ "spaceId": "sp" }));
    for (i, order) in [("t-a1", 2.0), ("t-a2", 1.0)] {
        item(
            &lib,
            i,
            json!({ "target": { "kind": "web", "browser": "edge", "profile": "p-e1" }, "url": format!("https://{i}.example/"), "title": "", "spaceId": "sp", "order": order }),
        );
    }
    (s, world, lib)
}

fn opened(opener: &str, tab: i64, active: bool, window_type: &str) -> Vec<u8> {
    json!({ "type": "hostTabOpened", "openerItemId": opener, "tabId": tab, "url": "https://new.example/a", "active": active, "windowType": window_type })
        .to_string()
        .into_bytes()
}

#[test]
fn a_new_tab_a_hosted_items_page_opens_is_an_item_next_to_it_shown_at_once() {
    let (s, world, lib) = new_tab_world();
    let ok = |_: &str| json!({ "result": { "ok": true } });
    let mut engine = item_engine(&s, ok);
    show_item(&s, &world, "t-a1", &mut engine);
    world.hosted.borrow_mut().push("edge:p-e1@t-a1".into());
    let out = s.copy_message("edge", "p-e1", Some(91), &opened("t-a1", 501, true, "normal"));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostAdoptTab" => json!({ "result": { "ok": true } }),
        c => engine(c),
    });
    let made = lib
        .collection("tabs")
        .into_iter()
        .find(|(id, _)| !["t-a1", "t-a2"].contains(&id.as_str()))
        .expect("an item made");
    let (id, v) = made;
    assert_eq!(
        (v["spaceId"].clone(), v["url"].clone()),
        (json!("sp"), json!("https://new.example/a")),
        "its opener's space"
    );
    assert_eq!(
        v["target"],
        json!({ "kind": "web", "browser": "edge", "profile": "p-e1" }),
        "its opener's browser and profile"
    );
    assert_eq!(v["openerId"], "t-a1");
    let order = v["order"].as_f64().unwrap();
    assert!(order > 1.0 && order < 2.0, "right below its opener, above the item below it (newest at the top): {order}");
    let adopt = seen.iter().find_map(|c| match c {
        Command::Ask { kind, payload, .. } if kind == "hostAdoptTab" => Some(Value::Object(payload.clone())),
        _ => None,
    });
    assert_eq!(adopt, Some(json!({ "tabId": 501, "itemId": id })), "its tab the item's: never made again");
    assert!(kinds(&seen).contains(&"engine open".to_string()), "{:?}", kinds(&seen));
    assert_eq!(s.core().shown_in(1).as_deref(), Some(id.as_str()), "shown at once");
}

/// Its window made round it by its copy, in its opener's place (`there`): the engine's told so, for that one open alone.
#[test]
fn a_new_tab_whose_window_is_there_is_taken_over_where_it_is() {
    for (there, active, told) in [(true, true, true), (false, true, false), (true, false, false)] {
        let (s, world, _lib) = new_tab_world();
        let ok = |_: &str| json!({ "result": { "ok": true } });
        let mut engine = item_engine(&s, ok);
        show_item(&s, &world, "t-a1", &mut engine);
        world.hosted.borrow_mut().push("edge:p-e1@t-a1".into());
        let mut msg: Value = serde_json::from_slice(&opened("t-a1", 501, active, "normal")).unwrap();
        if there {
            msg["there"] = json!(true);
        }
        let out = s.copy_message("edge", "p-e1", Some(91), msg.to_string().as_bytes());
        let seen = pump(&s, &world, out, &mut |c| match c {
            Command::Ask { kind, .. } if kind == "hostAdoptTab" => json!({ "result": { "ok": true } }),
            c => engine(c),
        });
        let opens = |seen: &[Command]| -> Vec<bool> {
            seen.iter()
                .filter_map(|c| match c {
                    Command::Engine { op, args, .. } if op == "open" => Some(args.get("inPlace") == Some(&json!(true))),
                    _ => None,
                })
                .collect()
        };
        assert_eq!(opens(&seen), [told], "there {there}, in front {active}");
        assert!(!opens(&show_item(&s, &world, "t-a2", &mut engine)).contains(&true), "the next one's as any");
    }
}

#[test]
fn a_safari_background_tab_shares_its_openers_host_without_taking_focus() {
    let (s, world, lib) = tab_switch_world();
    space(&lib, "sp", 1);
    item(
        &lib,
        "t-parent",
        json!({"spaceId":"sp","target":{"kind":"web","browser":"safari","profile":"s-default"},"url":"https://a.example/"}),
    );
    pump(&s, &world, pick(&s, "t-parent", 1), &mut usual);
    let out = s.copy_message("safari", "s-default", Some(90), &opened("t-parent", 502, false, "normal"));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, payload, .. } if kind == "hostAdoptTab" => {
            assert_eq!(payload["sharedWindow"], true);
            json!({ "result": { "ok": true } })
        }
        c => usual(c),
    });
    assert_eq!(kinds(&seen), ["ask hostAdoptTab"]);
    let (id, _) = lib.collection("tabs").into_iter().find(|(_, v)| v["openerId"] == "t-parent").unwrap();
    assert_eq!(s.core().shown_in(1).as_deref(), Some("t-parent"));
    assert_eq!(s.core().open_item(&id).unwrap().host, "safari:s-default");
}

#[test]
fn a_new_tab_opened_in_the_background_is_an_item_whose_window_opens_parked() {
    let (s, world, lib) = new_tab_world();
    *world.settings.borrow_mut() = json!({"nestWebTabs":false});
    let ok = |_: &str| json!({ "result": { "ok": true } });
    let mut engine = item_engine(&s, ok);
    show_item(&s, &world, "t-a1", &mut engine);
    world.hosted.borrow_mut().push("edge:p-e1@t-a1".into());
    let parked = std::cell::RefCell::new(None);
    let out = s.copy_message("edge", "p-e1", Some(91), &opened("t-a1", 502, false, "normal"));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostAdoptTab" => json!({ "result": { "ok": true } }),
        Command::Engine { op, args } if op == "open" && args.get("parked") == Some(&json!(true)) => {
            parked.replace(Some(Value::Object(args.clone())));
            json!({ "parked": format!("edge:p-e1@{}", args["target"]["item"].as_str().unwrap_or("")) })
        }
        c => engine(c),
    });
    let (id, _) = lib
        .collection("tabs")
        .into_iter()
        .find(|(id, _)| !["t-a1", "t-a2"].contains(&id.as_str()))
        .expect("an item made");
    assert!(lib.item("tabs", &id).unwrap().get("openerId").is_none());
    let args = parked.borrow().clone().expect("its window opened parked");
    assert_eq!(args["target"]["item"], json!(id));
    assert!(!kinds(&seen).contains(&"ask hostShow".to_string()), "never shown: {:?}", kinds(&seen));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("t-a1"), "the opener stays in front");
    assert_eq!(s.core().open_item(&id).map(|o| o.host), Some(format!("edge:p-e1@{id}")), "open, its window ready");
}

#[test]
fn a_pages_own_sized_popup_and_a_tab_no_item_opened_are_left_as_the_browsers() {
    let (s, world, lib) = new_tab_world();
    let ok = |_: &str| json!({ "result": { "ok": true } });
    let mut engine = item_engine(&s, ok);
    show_item(&s, &world, "t-a1", &mut engine);
    for msg in
        [opened("nope", 504, true, "normal"), opened("t-a2", 505, true, "normal"), opened("nope", 506, true, "popup")]
    {
        let out = s.copy_message("edge", "p-e1", Some(91), &msg);
        let seen = pump(&s, &world, out, &mut engine);
        assert!(seen.is_empty(), "{:?}", kinds(&seen));
    }
    assert_eq!(lib.collection("tabs").len(), 2, "no item made: an unknown opener, one not open, a page's own popup");
}

// A page's own sized window from an item open in Margin (a sign-in window: feat/item-own-popups): never an item, the
// opener's own window: the engine told (`ownWindow { host, bounds, title }`) to keep it above Margin's window while that
// item is shown, as a dialog its window owns, and to hide it and bring it back with the item.
#[test]
fn a_pages_own_sized_window_is_its_items_own_kept_with_it() {
    let (s, world, lib) = new_tab_world();
    let ok = |_: &str| json!({ "result": { "ok": true } });
    let mut engine = item_engine(&s, ok);
    show_item(&s, &world, "t-a1", &mut engine);
    let mut msg: Value = serde_json::from_slice(&opened("t-a1", 503, true, "popup")).unwrap();
    msg["bounds"] = json!({ "left": 300, "top": 200, "width": 500, "height": 400 });
    msg["title"] = json!("Sign in");
    let out = s.copy_message("edge", "p-e1", Some(91), msg.to_string().as_bytes());
    let seen = pump(&s, &world, out, &mut engine);
    let own = seen.iter().find_map(|c| match c {
        Command::Engine { op, args } if op == "ownWindow" => Some(Value::Object(args.clone())),
        _ => None,
    });
    assert_eq!(
        own,
        Some(
            json!({ "host": "edge:p-e1@t-a1", "bounds": { "x": 300.0, "y": 200.0, "width": 500.0, "height": 400.0 }, "title": "Sign in" })
        )
    );
    assert_eq!(lib.collection("tabs").len(), 2, "never an item");
    // (No bounds said: nothing the engine could find it by, nothing asked.)
    let out = s.copy_message("edge", "p-e1", Some(91), &opened("t-a1", 507, true, "popup"));
    assert!(pump(&s, &world, out, &mut engine).is_empty());
}

// A parked open's window (a new tab opened in the background): asked of its copy in the background, never the keys.
#[test]
fn an_items_window_asked_in_the_background_is_made_without_the_keys() {
    let (s, world, _) = item_windows_world(1);
    s.input(&json!({ "type": "options", "options": { "browsers": ["edge"], "itemWindows": ["edge"], "itemWindowType": "popup" } }));
    s.core().edit(Field::SafariWindows, |st| st.web_browsers.insert("p-e1".into(), "edge".into()));
    let asked = std::cell::RefCell::new(Vec::new());
    let call = json!({ "type": "call", "id": 3, "flow": "requestWindow", "args": { "profile": "p-e1", "role": "main", "item": "w1", "background": true } });
    pump(&s, &world, s.input(&call), &mut |c| match c {
        Command::Ask { kind, payload, .. } if kind == "newWindow" => {
            asked.borrow_mut().push(Value::Object(payload.clone()));
            json!({ "result": { "windowId": 90, "state": "normal", "type": "popup" } })
        }
        c => usual(c),
    });
    assert_eq!(asked.borrow()[0]["background"], json!(true));
}

// A window made as its page opened it (Firefox's): its item's, told on as open before it was asked for.
#[test]
fn an_items_window_its_page_opened_is_told_as_there() {
    for there in [true, false] {
        let (s, world, _) = item_windows_world(1);
        s.input(&json!({ "type": "options", "options": { "browsers": ["edge"], "itemWindows": ["edge"], "itemWindowType": "popup" } }));
        s.core().edit(Field::SafariWindows, |st| st.web_browsers.insert("p-e1".into(), "edge".into()));
        let call = json!({ "type": "call", "id": 3, "flow": "requestWindow", "args": { "profile": "p-e1", "role": "main", "item": "w1" } });
        let seen = pump(&s, &world, s.input(&call), &mut |c| match c {
            Command::Ask { kind, .. } if kind == "newWindow" => {
                json!({ "result": { "windowId": 90, "state": "normal", "type": "popup", "there": there } })
            }
            c => usual(c),
        });
        let Some(Command::Reply { value, .. }) = seen.last() else { panic!("answered") };
        assert_eq!(value.get("there").cloned(), there.then(|| json!(true)));
    }
}

#[test]
fn the_mini_players_button_names_the_items_address_and_keeps_the_tab_its_copy_used() {
    // (A copy started again since has new tab ids; the one the `media` push named may be another tab's now: the copy
    // takes it only at the item's address, else finds the tab there (background/hosted.ts `itemTab`), and says which.)
    let (s, world, _) = tab_switch_world();
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) })
    });
    s.core().edit(Field::SafariTabs, |st| st.safari_tabs.insert("w1".into(), 5));
    let held = |c: &Command| match c {
        Command::Ask { .. } => None,
        c => Some(usual(c)),
    };
    let out = s
        .input(&json!({ "type": "library", "request": { "type": "mediaControl", "item": "w1", "command": "toggle" } }));
    let (seen, asked) = pump_holding(&s, &world, out, 0, &mut held.clone());
    assert_eq!(kinds(&seen), ["ask hostMedia"]);
    let Command::Ask { payload, .. } = &asked[0].1 else { panic!("an ask") };
    assert_eq!(payload.get("tabId"), Some(&json!(5)));
    assert_eq!(payload.get("url"), Some(&json!("https://a/")));
    let out = s.answer(asked[0].0, json!({ "result": { "ok": true, "tabId": 9 } }));
    pump(&s, &world, out, &mut usual);
    assert_eq!(s.core().read(|st| st.safari_tabs.get("w1").copied()), Some(9));
    assert!(s.done().last().is_some_and(|l| l == "w1: the mini player's toggle: done"), "{:?}", s.done().last());
    // Not done (no tab found): the tab known is left as it was.
    let out =
        s.input(&json!({ "type": "library", "request": { "type": "mediaControl", "item": "w1", "command": "next" } }));
    let (_, asked) = pump_holding(&s, &world, out, 0, &mut held.clone());
    let out = s.answer(asked[0].0, json!({ "result": { "ok": false } }));
    pump(&s, &world, out, &mut usual);
    assert_eq!(s.core().read(|st| st.safari_tabs.get("w1").copied()), Some(9));
}

#[test]
fn a_chrome_item_with_no_profile_opens_in_its_first_copy_linked_where_any_profile_does() {
    // (The Mac: Settings picks the browser, not its profile; the space names none.)
    fn shown(s: &Session, world: &Rc<World>, lib: &TestLibrary, waker: Value) -> (Vec<Command>, Vec<Value>) {
        item(
            lib,
            "c1",
            json!({ "target": { "kind": "web", "browser": "chrome", "profile": null }, "url": "https://a/", "title": "" }),
        );
        let out = s.input(&json!({ "type": "library", "request": { "type": "newTab", "item": "c1", "windowId": 1 } }));
        let mut asked = Vec::new();
        let seen = pump(s, world, out, &mut |c| match c {
            Command::Waker { op, args, .. } if op == "ensureLinked" => {
                asked.push(Value::Object(args.clone()));
                waker.clone()
            }
            Command::Engine { op, args, .. } if op == "open" => {
                json!({ "failed": "window", "why": format!("{}", args["target"]) })
            }
            c => usual(c),
        });
        (seen, asked)
    }
    // Off (Windows): said, never asked, as before.
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["chrome"] } }));
    let (seen, asked) = shown(&s, &world, &lib, json!({ "linked": false }));
    assert!(seen.is_empty() && asked.is_empty(), "{seen:?}");
    assert_eq!(s.done(), ["c1: no chrome profile", "Margin's window 1: c1 couldn't be shown: its card (silent)"]);
    // On, a copy linked: its first by its id, nothing asked of the waker.
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["safari", "chrome"], "itemWindows": ["chrome"], "anyBrowserProfile": true } }));
    world.profiles.borrow_mut().extend(["p-c2".into(), "p-c1".into()]);
    let (seen, asked) = shown(&s, &world, &lib, json!({ "linked": false }));
    assert!(asked.is_empty(), "{asked:?}");
    let Command::Engine { args, .. } = &seen[0] else { panic!("{seen:?}") };
    assert_eq!(args["target"], json!({ "kind": "chrome", "profile": "p-c1", "role": "main", "item": "c1" }));
    // On, none linked: the waker starts it, its answer's profile taken.
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["safari", "chrome"], "itemWindows": ["chrome"], "anyBrowserProfile": true } }));
    let (seen, asked) = shown(&s, &world, &lib, json!({ "linked": true, "profile": "p-c9" }));
    assert_eq!(asked, [json!({ "profile": "", "browser": "chrome" })]);
    let open = seen.iter().find_map(|c| match c {
        Command::Engine { op, args, .. } if op == "open" => Some(args["target"].clone()),
        _ => None,
    });
    assert_eq!(open, Some(json!({ "kind": "chrome", "profile": "p-c9", "role": "main", "item": "c1" })));
    // On, not started: its card says so, nothing opened.
    let (s, world, lib) = session();
    s.input(&json!({ "type": "options", "options": { "browsers": ["safari", "chrome"], "anyBrowserProfile": true } }));
    let (seen, asked) = shown(&s, &world, &lib, json!({ "linked": false, "why": "start" }));
    assert_eq!(asked.len(), 1);
    assert!(!seen.iter().any(|c| matches!(c, Command::Engine { op, .. } if op == "open")), "{seen:?}");
    assert_eq!(
        s.done(),
        [
            "chrome: a space's profile not linked nor started: start",
            "Margin's window 1: c1 couldn't be shown: its card (start)"
        ]
    );
}
