//! An item shown in another Margin window and the start (elsewhere.rs, start.rs) through the re-entrant test adapter:
//! what each flow asks of Margin's windows, the engine, the copies and the waker, in order. (The same flows are
//! compared against the deleted Swift on generated sequences in the step's harness; these pin the shapes.)

use super::*;

/// The commands handed out, each answered by `answer` (a library edit and a `Done` before the run goes on, as Swift
/// answers them in the same turn), deadlines ticked on the world's clock while nothing else is left, `ticks` at most.
fn pump(
    s: &Session,
    world: &World,
    first: Out,
    ticks: usize,
    answer: &mut dyn FnMut(&Command) -> Value,
) -> Vec<Command> {
    let mut seen = Vec::new();
    let mut out = first;
    let mut left = ticks;
    for _ in 0..100_000 {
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
            let a = answer(&c);
            if matches!(c, Command::Done { .. }) {
                s.answer(id, a);
            } else {
                later.push((id, a));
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
    seen
}

fn usual(c: &Command) -> Value {
    match c {
        Command::Engine { op, args } if op == "open" => {
            let t = &args["target"];
            let id = if t["kind"] == json!("app") {
                format!("app:{}", t["bundle"].as_str().unwrap_or(""))
            } else {
                format!("safari:{}", t["profile"].as_str().unwrap_or(""))
            };
            json!({ "shown": id, "placed": true })
        }
        Command::Engine { op, .. } if op == "start" => json!({ "started": true }),
        Command::Engine { op, .. } if op == "prepare" => json!({ "shown": "safari:s-default", "placed": true }),
        Command::Ask { kind, .. } if kind == "hostShow" => json!({ "result": { "tabId": 501, "created": true } }),
        Command::Waker { op, .. } if op == "ensureLinked" => json!({ "linked": true }),
        _ => json!({ "result": {} }),
    }
}

/// The usual answers, the engine's open showing what it opened (as the engine's `shown` says after it).
fn shows(world: &World) -> impl FnMut(&Command) -> Value + '_ {
    move |c| {
        let a = usual(c);
        if let Some(id) = a.get("shown").and_then(Value::as_str)
            && matches!(c, Command::Engine { op, .. } if op == "open")
        {
            *world.shown.borrow_mut() = Some(id.to_string());
        }
        a
    }
}

fn kinds(cs: &[Command]) -> Vec<String> {
    cs.iter()
        .map(|c| match c {
            Command::Ask { kind, .. } => format!("ask {kind}"),
            Command::Run { .. } => "run".into(),
            Command::Engine { op, .. } => format!("engine {}", op.name()),
            Command::Waker { op, .. } => format!("waker {op}"),
            Command::Reply { .. } => "reply".into(),
            Command::Done { then } => format!("done {then}"),
            Command::Cancel { .. } => "cancel".into(),
        })
        .collect()
}

fn acts(world: &World) -> Vec<Value> {
    std::mem::take(&mut *world.acts.borrow_mut())
}

fn named(acts: &[Value], name: &str) -> Vec<Value> {
    acts.iter().filter(|a| a[0] == json!(name)).cloned().collect()
}

fn put(lib: &TestLibrary, collection: &str, id: &str, v: Value) {
    lib.put(collection, id, v);
}

fn input(s: &Session, v: Value) -> Out {
    let out = s.input(&v);
    assert_eq!(out.error, None, "{v}");
    out
}

// ---- an item in another Margin window ----

#[test]
fn a_card_named_by_the_app_else_the_title_else_the_address_120_at_most() {
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.Notes".into(), "Notes".into());
    put(&lib, "tabs", "a", json!({ "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "N" } }));
    put(&lib, "tabs", "b", json!({ "target": { "kind": "app", "bundleId": "com.x", "name": "X app" } }));
    put(&lib, "tabs", "t", json!({ "title": "T".repeat(130), "url": "https://t/" }));
    put(&lib, "tabs", "u", json!({ "title": "", "url": "https://u/" }));
    put(&lib, "tabs", "p", json!({ "title": "" }));
    for (item, picture) in [("a", None), ("b", None), ("t", Some("data:image/png;base64,QQ")), ("u", None), ("p", None)]
    {
        s.core().show_elsewhere(item, 2, picture);
    }
    s.core().show_elsewhere("ghost", 3, None);
    let cards = named(&acts(&world), "setElsewhere");
    let t = "T".repeat(120);
    assert_eq!(
        cards,
        [
            json!(["setElsewhere", 2, "Notes", "com.apple.Notes", null]),
            json!(["setElsewhere", 2, "X app", "com.x", null]),
            json!(["setElsewhere", 2, t, SAFARI_BUNDLE, "data:image/png;base64,QQ"]),
            json!(["setElsewhere", 2, "https://u/", SAFARI_BUNDLE, null]),
            json!(["setElsewhere", 2, "the page", SAFARI_BUNDLE, null]),
        ],
        "no card for an item that isn't there"
    );
    assert_eq!(s.core().elsewhere_in(2).as_deref(), Some("p"));
    assert_eq!(s.core().elsewhere_in(3), None);
    assert_eq!(
        s.done()[2],
        "Margin's window 2: its item t shown in another window now: its card with its page's picture, until it's in front again"
    );
}

/// A web item hosted in its profile's main window, its picture asked.
fn pictured(s: &Session, wait: f64, item: &str) -> Out {
    input(s, json!({ "type": "options", "options": { "pictureWait": wait } }));
    set(
        s,
        json!({ "open": { "put": [["w1", "safari:s-default", "s-default"], ["a1", "app:com.a", null], ["p1", "safari:s-work#pane1", "s-work"]] },
                   "safariWindows": { "put": [["s-default", "main", 90]] } }),
    );
    // (Its flow as a show's move runs it: a task, its answer kept here, given back as a reply would be.)
    let c = s.core().clone();
    let item = item.to_string();
    s.core().exec.spawn_now(async move {
        let picture = c.page_picture(&item).await.map_or(Value::Null, Value::String);
        c.exec.command(Command::Reply { to: 7, value: picture }).await;
    });
    s.tick(0.0)
}

fn reply(out: &Out) -> Option<Value> {
    out.start.iter().find_map(|(_, c)| match c {
        Command::Reply { value, .. } => Some(value.clone()),
        _ => None,
    })
}

#[test]
fn a_web_items_picture_raced_against_its_wait() {
    // Its answer first: the picture (a JPEG or PNG data address only).
    for (data, got) in [
        (json!("data:image/jpeg;base64,QUJD"), json!("data:image/jpeg;base64,QUJD")),
        (json!("data:image/gif;base64,R0"), Value::Null),
        (Value::Null, Value::Null),
    ] {
        let (s, _world, _) = session();
        let out = pictured(&s, 0.4, "w1");
        let a = asks(&out);
        assert_eq!((a[0].1.as_str(), a[0].2.as_str()), ("s-default", "hostPicture"));
        assert_eq!(a[0].3, json!({ "windowId": 90, "itemId": "w1" }));
        assert_eq!(out.deadline, Some(0.4), "its wait from now");
        s.tick(0.0);
        let out = s.answer(a[0].0, json!({ "result": { "data": data }, "error": null }));
        assert_eq!(reply(&out), Some(got));
        assert_eq!(out.deadline, None, "its wait dropped");
    }
    // Its wait over first: none, the answer after it let go; the move not held for it.
    let (s, _world, _) = session();
    let out = pictured(&s, 0.4, "w1");
    let id = asks(&out)[0].0;
    s.tick(0.0);
    let out = s.tick(0.4);
    assert_eq!(reply(&out), Some(Value::Null));
    let out = s.answer(id, json!({ "result": { "data": "data:image/png;base64,QQ" } }));
    assert!(out.start.is_empty());
    // No wait, not a web item, not its main window, no window: nothing asked.
    for (wait, item) in [(0.0, "w1"), (0.4, "a1"), (0.4, "p1"), (0.4, "nope")] {
        let (s, _world, _) = session();
        let out = pictured(&s, wait, item);
        assert!(asks(&out).is_empty() && reply(&out) == Some(Value::Null), "{wait} {item}");
    }
}

#[test]
fn a_chrome_or_edge_items_picture_asked_of_its_copy_as_safaris() {
    // Edge's items each in a window of their own (Windows'), and Chrome's profile's main window: its copy asked for
    // the page as that window shows it. A picture it couldn't take (a chrome:// page, the Web Store: no data, or its
    // error) gives the card alone.
    for (data, error, got) in [
        (json!("data:image/jpeg;base64,QUJD"), Value::Null, json!("data:image/jpeg;base64,QUJD")),
        (Value::Null, Value::Null, Value::Null),
        (Value::Null, json!("Cannot access contents of url \"chrome://settings/\""), Value::Null),
    ] {
        let (s, _world, _) = session();
        input(&s, json!({ "type": "options", "options": { "pictureWait": 0.4 } }));
        set(
            &s,
            json!({ "open": { "put": [["e1", "edge:p-e1@e1", "p-e1"], ["c1", "chrome:p-c1", "p-c1"]] },
                    "safariWindows": { "put": [["p-c1", "main", 80]] } }),
        );
        s.core().edit(Field::SafariWindows, |st| {
            st.web_browsers.insert("p-e1".into(), "edge".into());
            st.web_browsers.insert("p-c1".into(), "chrome".into());
            st.item_windows.insert("e1".into(), ("p-e1".into(), 91));
        });
        for (item, profile, window) in [("e1", "p-e1", 91), ("c1", "p-c1", 80)] {
            let c = s.core().clone();
            let owned = item.to_string();
            s.core().exec.spawn_now(async move {
                let picture = c.page_picture(&owned).await.map_or(Value::Null, Value::String);
                c.exec.command(Command::Reply { to: 7, value: picture }).await;
            });
            let out = s.tick(0.0);
            let a = asks(&out);
            assert_eq!((a[0].1.as_str(), a[0].2.as_str()), (profile, "hostPicture"), "{item}");
            assert_eq!(a[0].3, json!({ "windowId": window, "itemId": item }));
            s.tick(0.0);
            let out = s.answer(a[0].0, json!({ "result": { "data": data }, "error": error }));
            assert_eq!(reply(&out), Some(got.clone()), "{item} {data} {error}");
        }
    }
}

#[test]
fn the_oss_own_picture_of_a_hosts_window_first_the_copys_when_it_gives_none() {
    let pic = "data:image/jpeg;base64,T1M=";
    let run = |s: &Session, item: &str| {
        let c = s.core().clone();
        let owned = item.to_string();
        s.core().exec.spawn_now(async move {
            let picture = c.page_picture(&owned).await.map_or(Value::Null, Value::String);
            c.exec.command(Command::Reply { to: 7, value: picture }).await;
        });
        s.tick(0.0)
    };
    // An app's window and an Edge item's: the OS's picture, the copy never asked; within the session's wait.
    let (s, world, _) = session();
    input(&s, json!({ "type": "options", "options": { "pictureWait": 0.4 } }));
    set(&s, json!({ "open": { "put": [["a1", "app:com.a", null], ["e1", "edge:p-e1@e1", "p-e1"]] } }));
    s.core().edit(Field::SafariWindows, |st| {
        st.web_browsers.insert("p-e1".into(), "edge".into());
        st.item_windows.insert("e1".into(), ("p-e1".into(), 91));
    });
    world.host_pictures.borrow_mut().extend([("app:com.a".into(), pic.into()), ("edge:p-e1@e1".into(), pic.into())]);
    for item in ["a1", "e1"] {
        let out = run(&s, item);
        assert!(asks(&out).is_empty(), "{item}: the copy not asked");
        assert_eq!(reply(&out), Some(json!(pic)), "{item}");
    }
    assert_eq!(*world.picture_waits.borrow(), [0.4, 0.4]);
    // Not a picture the card takes (a GIF): as none; the copy asked for a web item's, nothing for an app's.
    world.host_pictures.borrow_mut().extend([
        ("app:com.a".into(), "data:image/gif;base64,R0".into()),
        ("edge:p-e1@e1".into(), "data:image/gif;base64,R0".into()),
    ]);
    let out = run(&s, "a1");
    assert!(asks(&out).is_empty() && reply(&out) == Some(Value::Null));
    let out = run(&s, "e1");
    assert_eq!(asks(&out)[0].2, "hostPicture", "the copy's then");
    // No wait: nothing asked of the OS either.
    let (s, world, _) = session();
    input(&s, json!({ "type": "options", "options": { "pictureWait": 0 } }));
    set(&s, json!({ "open": { "put": [["a1", "app:com.a", null]] } }));
    world.host_pictures.borrow_mut().insert("app:com.a".into(), pic.into());
    assert_eq!(reply(&run(&s, "a1")), Some(Value::Null));
    assert!(world.picture_waits.borrow().is_empty());
}

#[test]
fn a_window_in_front_takes_its_item_back() {
    let (s, world, lib) = session();
    world.windows.borrow_mut().push(2);
    put(&lib, "tabs", "a", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
    set(&s, json!({ "elsewhere": { "put": [[1, "a"], [2, "gone"]] }, "hostingWindow": { "put": [[2]] } }));
    acts(&world);
    // (Its item gone from the library: its card goes, nothing shown.)
    let out = input(&s, json!({ "type": "windowFocused", "window": 2 }));
    assert!(!out.ready, "the window hosting: nothing");
    set(&s, json!({ "hostingWindow": { "del": [null] } }));
    input(&s, json!({ "type": "windowFocused", "window": 2 }));
    assert_eq!(acts(&world), [json!(["setElsewhere", 2, null, null, null])]);
    assert_eq!(s.core().elsewhere_in(2), None);
    // (Its own: in front at once, then shown in the queue.)
    let out = input(&s, json!({ "type": "windowFocused", "window": 1 }));
    assert!(out.ready);
    assert_eq!(s.core().requested_in(1).as_deref(), Some("a"));
    let seen = pump(&s, &world, out, 10, &mut usual);
    assert_eq!(kinds(&seen), ["engine open"]);
    assert_eq!((s.core().requested_in(1), s.core().shown_in(1).as_deref()), (None, Some("a")));
    // (Another item asked for before its turn: not shown.)
    set(&s, json!({ "elsewhere": { "put": [[1, "a"]] }, "shown": { "del": [1] } }));
    let out = input(&s, json!({ "type": "windowFocused", "window": 1 }));
    set(&s, json!({ "requested": { "put": [[1, "b"]] } }));
    assert!(pump(&s, &world, out, 10, &mut usual).is_empty());
}

/// A Margin window in front by Margin's own doing while another window is being shown its item (that show took the
/// app out of this window's Space, made current for the app's exit): it takes nothing back (the real Mac 2026-12-18
/// 17:39:44: Music moved back at once). Once that show is over, the person's return takes it back.
#[test]
fn a_window_in_front_while_its_item_moves_takes_nothing_back() {
    for (moving, back) in [(true, false), (false, true)] {
        let (s, world, lib) = session();
        world.windows.borrow_mut().push(2);
        put(&lib, "tabs", "a", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
        set(&s, json!({ "elsewhere": { "put": [[1, "a"]] } }));
        if moving {
            set(&s, json!({ "requested": { "put": [[2, "a"]] }, "hostingWindow": { "put": [[2]] } }));
        }
        acts(&world);
        let out = input(&s, json!({ "type": "windowFocused", "window": 1 }));
        let ran = kinds(&pump(&s, &world, out, 10, &mut usual));
        assert_eq!(s.core().requested_in(1), None, "moving {moving}");
        assert_eq!(s.core().shown_in(1).is_some(), back, "moving {moving}: {ran:?}");
        assert_eq!(s.core().elsewhere_in(1).is_some(), !back, "its card kept while it moves");
    }
}

/// A Margin window with nothing to show in use (a new one): the one that hosted is left, its item on its card, and nothing is
/// shown; back in use, that one takes its item back.
#[test]
fn an_empty_window_in_front_leaves_the_one_that_hosts() {
    let two = |ahead: bool| {
        let (s, world, lib) = session();
        world.windows.borrow_mut().insert(0, 2); // (the one in front)
        put(&lib, "tabs", "a", json!({ "target": { "kind": "app", "bundleId": "com.a", "name": "A" } }));
        input(&s, json!({ "type": "options", "options": { "readyAhead": ahead } }));
        set(&s, json!({ "shown": { "put": [[1, "a"]] }, "hostingWindow": { "put": [[1]] } }));
        acts(&world);
        (s, world, lib)
    };
    let (s, world, _lib) = two(true);
    let out = input(&s, json!({ "type": "windowFocused", "window": 2 }));
    assert_eq!(kinds(&pump(&s, &world, out, 10, &mut usual)), ["engine parkShown"]);
    assert_eq!(
        (s.core().hosting(), s.core().shown_in(1), s.core().elsewhere_in(1).as_deref()),
        (None, None, Some("a"))
    );
    assert_eq!(named(&acts(&world), "setElsewhere"), [json!(["setElsewhere", 1, "A", "com.a", null])]);
    *world.windows.borrow_mut() = vec![1, 2];
    let out = input(&s, json!({ "type": "windowFocused", "window": 1 }));
    assert_eq!(kinds(&pump(&s, &world, out, 10, &mut usual)), ["engine open"]);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().elsewhere_in(1)), (Some("a"), None));
    // (Something asked for there by now, or that window in front again before its turn: nothing parked for it.)
    for back in [true, false] {
        let (s, world, _lib) = two(true);
        let out = input(&s, json!({ "type": "windowFocused", "window": 2 }));
        if back {
            *world.windows.borrow_mut() = vec![1, 2];
        } else {
            set(&s, json!({ "requested": { "put": [[2, "b"]] } }));
        }
        assert!(pump(&s, &world, out, 10, &mut usual).is_empty(), "back {back}");
        assert_eq!(s.core().shown_in(1).as_deref(), Some("a"));
    }
    // (An engine that parks the other one first: as it was.)
    let (s, _world, _lib) = two(false);
    assert!(!input(&s, json!({ "type": "windowFocused", "window": 2 })).ready);
}

// An app that never started held the window gone back to for all of its start's wait (the real Mac, 2026-12-25).
#[test]
fn a_window_in_front_isnt_held_by_the_other_ones_open() {
    let (s, world, lib) = session();
    world.windows.borrow_mut().insert(0, 2);
    for (i, b) in [("a", "com.a"), ("b", "com.b"), ("c", "com.c")] {
        put(&lib, "tabs", i, json!({ "target": { "kind": "app", "bundleId": b, "name": i } }));
    }
    input(&s, json!({ "type": "options", "options": { "readyAhead": true } }));
    set(
        &s,
        json!({ "shown": { "put": [[2, "c"]] }, "hostingWindow": { "put": [[2]] }, "elsewhere": { "put": [[1, "a"]] } }),
    );
    *world.shown.borrow_mut() = Some("app:com.c".into());
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "b", "windowId": 2 } }));
    let (seen, held) = super::requests_tests::pump_holding(&s, &world, out, 0, &mut |c| match c {
        Command::Engine { op, .. } if op == "open" => None,
        c => Some(usual(c)),
    });
    assert_eq!(kinds(&seen), ["engine open"]);
    assert!(s.open_wanted(2, "b"));
    // Window 1 in front: the engine told the open isn't waited for any more; window 1's item shown, the other's asked for on
    // its card, not the one it showed before.
    *world.windows.borrow_mut() = vec![1, 2];
    input(&s, json!({ "type": "windowFocused", "window": 1 }));
    assert!(!s.open_wanted(2, "b"));
    let out = s.answer(held[0].0, json!({ "failed": "superseded", "why": "another item was picked" }));
    assert_eq!(kinds(&pump(&s, &world, out, 10, &mut usual)), ["engine open"]);
    assert_eq!((s.core().hosting(), s.core().shown_in(1).as_deref()), (Some(1), Some("a")));
    assert_eq!((s.core().shown_in(2), s.core().elsewhere_in(2).as_deref()), (None, Some("b")));
    // In front again: asked for again.
    *world.windows.borrow_mut() = vec![2, 1];
    let out = input(&s, json!({ "type": "windowFocused", "window": 2 }));
    pump(&s, &world, out, 10, &mut usual);
    assert_eq!((s.core().shown_in(2).as_deref(), s.core().elsewhere_in(1).as_deref()), (Some("b"), Some("a")));
}

#[test]
fn a_window_closing_while_it_hosts_parks_first_then_closes() {
    let (s, world, _) = session();
    world.windows.borrow_mut().push(2);
    // Not hosting: close it now.
    let out = input(&s, json!({ "type": "windowClosing", "window": 2, "then": 5 }));
    assert_eq!(out.reply, Some(json!(false)));
    set(&s, json!({ "hostingWindow": { "put": [[2]] } }));
    let out = input(&s, json!({ "type": "windowClosing", "window": 2, "then": 5 }));
    assert_eq!(out.reply, Some(json!(false)), "nothing shown: close it now");
    *world.shown.borrow_mut() = Some("app:com.a".into());
    let out = input(&s, json!({ "type": "windowClosing", "window": 2, "then": 6 }));
    assert_eq!(out.reply, Some(json!(true)));
    assert!(out.ready && out.start.is_empty(), "not queued behind the session's work, but after the caller's code");
    let seen = pump(&s, &world, out, 0, &mut usual);
    assert_eq!(kinds(&seen), ["engine parkShown", "done 6"]);
    assert_eq!(s.done(), ["Margin's window 2 closing while it hosts: the one shown parked first"]);
}

#[test]
fn a_window_closed_forgets_what_was_kept_for_it() {
    let (s, world, _) = session();
    world.windows.borrow_mut().push(2);
    set(
        &s,
        json!({ "elsewhere": { "put": [[2, "x"], [1, "x"], [3, "y"]] }, "requested": { "put": [[2, "r"]] }, "shown": { "put": [[2, "s"], [1, "k"]] },
                "marginPages": { "put": [[2, "settings"]] }, "resume": { "put": [[2, "s"]] }, "cycledAt": { "put": [[2, 1.0]] },
                "hostingWindow": { "put": [[2]] } }),
    );
    *world.shown.borrow_mut() = Some("app:com.a".into());
    acts(&world);
    world.windows.borrow_mut().retain(|w| *w != 2);
    let out = input(&s, json!({ "type": "windowClosed", "window": 2 }));
    assert_eq!(s.done(), ["Margin's window 2 closed: its items stay open (parked), its card for x gone"]);
    let st = s.core().read(|st| {
        (
            st.elsewhere.clone(),
            st.requested.clone(),
            st.shown.clone(),
            st.margin_pages.len(),
            st.resume.len(),
            st.cycled_at.len(),
        )
    });
    assert_eq!(st.0.keys().copied().collect::<Vec<_>>(), [1, 3], "only its own card (a window gone isn't told)");
    assert_eq!((st.1.len(), st.2.keys().copied().collect::<Vec<_>>(), st.3, st.4, st.5), (0, vec![1], 0, 0, 0));
    assert_eq!(s.core().hosting(), None);
    let a = acts(&world);
    assert!(named(&a, "setElsewhere").is_empty(), "{a:?}");
    assert_eq!(a.last(), Some(&json!(["changed"])));
    // (It hosted with something shown: parked, in a task of its own.)
    assert_eq!(kinds(&pump(&s, &world, out, 0, &mut usual)), ["engine parkShown"]);
    // An item closed: every card of it goes, the windows there told.
    input(&s, json!({ "type": "state", "set": { "elsewhere": { "put": [[2, "x"]] } } }));
    world.windows.borrow_mut().push(2);
    s.core().forget_elsewhere(None, Some("x"));
    assert_eq!(
        named(&acts(&world), "setElsewhere"),
        [json!(["setElsewhere", 1, null, null, null]), json!(["setElsewhere", 2, null, null, null])]
    );
    assert_eq!(s.core().read(|st| st.elsewhere.keys().copied().collect::<Vec<_>>()), [3]);
}

// ---- the start ----

fn selected(lib: &TestLibrary, id: &str, target: Value, title: &str) {
    put(lib, "spaces", "s1", json!({ "name": "Home", "order": 0 }));
    put(lib, "windows", "1", json!({ "spaceId": "s1" }));
    put(lib, "tabs", id, json!({ "spaceId": "s1", "selected": true, "lastUsed": 5, "title": title, "target": target }));
}

fn notes() -> Value {
    json!({ "kind": "app", "bundleId": "com.apple.Notes", "name": "Notes" })
}

#[test]
fn a_link_kept_until_the_first_window_opens_is_the_item_it_shows_not_the_one_shown_last() {
    let (s, world, lib) = session();
    selected(&lib, "n", notes(), "");
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false } }));
    world.windows.borrow_mut().clear();
    let out = input(
        &s,
        json!({ "type": "call", "flow": "openLink", "args": { "url": "https://a.example/x", "window": null } }),
    );
    pump(&s, &world, out, 100, &mut usual);
    world.windows.borrow_mut().push(1);
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    pump(&s, &world, out, 100, &mut usual);
    let tabs = lib.lib.live("tabs");
    let link = tabs.iter().find(|(_, v)| v["url"] == json!("https://a.example/x")).expect("the link's item");
    // (Its show asked after the last item's: the test's world has no Safari window, so it goes no further.)
    let done = s.done();
    let at = |t: &str| done.iter().position(|l| l.contains(t));
    assert!(at("the item it showed last (n)") < at(&format!("{}: no Safari window", link.0)), "{done:?}");
    assert_ne!(s.core().shown_in(1).as_deref(), Some("n"), "{done:?}");
}

#[test]
fn the_last_item_behind_the_loader_then_shown_once_the_window_is_up() {
    let (s, world, lib) = session();
    selected(&lib, "n", notes(), "");
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false, "prepareWindowWait": 0.2 } }));
    world.not_full_screen.borrow_mut().push(1);
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert_eq!(
        (s.core().resuming(), s.core().hosting(), s.core().requested_in(1).as_deref()),
        (Some(1), Some(1), Some("n"))
    );
    let a = acts(&world);
    assert_eq!(named(&a, "setHosting"), [json!(["setHosting", 1, true])]);
    assert_eq!(named(&a, "setShowing"), [json!(["setShowing", 1, "Notes", "com.apple.Notes", "slow"])]);
    assert_eq!(
        s.done(),
        ["Margin's window 1: the item it showed last (n) shown again, behind the loader from its first frame"]
    );
    // (Only the run's first window.)
    input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert_eq!(s.done().len(), 1);
    // Not up within its wait (5 looks): the launcher for now, the item once the window is back in full screen.
    let seen = pump(&s, &world, out, 100, &mut usual);
    assert!(seen.iter().all(|c| matches!(c, Command::Run { .. })) || seen.is_empty(), "{seen:?}");
    assert_eq!(s.core().read(|st| st.resume.get(&1).cloned()).as_deref(), Some("n"));
    assert_eq!(
        s.done()[1],
        "n: not shown at launch: Margin's window 1 wasn't in full screen with its page area within 0 s: shown once it is"
    );
    assert_eq!((s.core().resuming(), s.core().requested_in(1), s.core().hosting()), (None, None, None));
    let a = acts(&world);
    assert_eq!(named(&a, "setHosting"), [json!(["setHosting", 1, false])], "settled: the launcher");
    // Up in time: shown as any pick.
    let (s, world, lib) = session();
    selected(&lib, "n", notes(), "");
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false } }));
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert_eq!(kinds(&pump(&s, &world, out, 100, &mut shows(&world))), ["engine open"]);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().resuming()), (Some("n"), None));
    // Nothing selected, or turned off: nothing.
    let (s, world, _) = session();
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false } }));
    assert!(!input(&s, json!({ "type": "windowOpened", "window": 1 })).ready);
    assert!(acts(&world).is_empty() && s.done().is_empty());
}

#[test]
fn windowed_start_restores_the_selected_app_from_a_measured_page() {
    let (s, world, lib) = session();
    selected(&lib, "n", notes(), "");
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false, "hostsWindowed": true } }));
    world.not_full_screen.borrow_mut().push(1);
    *world.layout_mode.borrow_mut() = Some("windowed".into());
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert_eq!(kinds(&pump(&s, &world, out, 100, &mut shows(&world))), ["engine open"]);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
    assert!(named(&acts(&world), "toFullScreen").is_empty());
}

#[test]
fn settings_last_drawn_at_once_with_nothing_hosted() {
    let (s, world, lib) = session();
    selected(&lib, "m", json!({ "kind": "margin", "page": "settings" }), "");
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false } }));
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert!(!out.ready);
    assert_eq!(acts(&world), [json!(["setMarginPage", 1, "settings"]), json!(["changed"])]);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().hosting()), (Some("m"), None));
    assert_eq!(s.done(), ["Margin's window 1: the item it showed last (m), Margin's settings page, shown again"]);
}

/// A web item of the default profile (its window, 90, the copy's already: its show the engine's open, then the tab).
fn docs() -> Value {
    json!({ "kind": "web", "browser": "safari", "profile": null })
}

/// Window 1 opened with a web item last (`n`, "Docs"), waiting for the default browser behind its own loader (no
/// start screen over the window since 2026-12-10); the preparation not over.
fn start_screen(wait: f64) -> (Session, Rc<World>, Out) {
    let (s, world, lib) = session();
    selected(&lib, "n", docs(), "Docs");
    set(&s, json!({ "safariWindows": { "put": [["s-default", "main", 90]] } }));
    input(&s, json!({ "type": "options", "options": { "startupWait": wait } }));
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert!(!s.start_screen(), "Margin usable: no start screen");
    assert!(waiting(&s), "the item shown last waits for the browser");
    let a = acts(&world);
    assert_eq!(named(&a, "setShowing"), [json!(["setShowing", 1, "Docs", SAFARI_BUNDLE, "slow"])]);
    assert_eq!(
        s.done(),
        ["Margin's window 1: the item it showed last (n) behind its loader while the default browser gets ready"]
    );
    (s, world, out)
}

/// The item shown last waits for the default browser (`resume_last`'s gate).
fn waiting(s: &Session) -> bool {
    s.core().read(|st| st.start.waiting)
}

#[test]
fn a_launch_waiting_for_the_browser_past_its_limit_says_safari_is_slow_on_its_loader() {
    let (s, world, out) = start_screen(0.1);
    // Its limit (3 looks), then its loader says Safari is slow; held as long as it takes, Margin usable meanwhile.
    pump(&s, &world, out, 3, &mut usual);
    assert_eq!(s.core().read(|st| st.start.stuck.clone()).as_deref(), Some(STARTUP_SLOW));
    let a = acts(&world);
    assert_eq!(named(&a, "setCopySlow"), [json!(["setCopySlow", 1, true])]);
    assert!(named(&a, "setStartupStuck").is_empty(), "no start screen to say it on");
    assert_eq!(
        s.done()[1],
        "the start held up: the default browser not ready within 0 s: its loader says Safari is slow"
    );
    assert!(!s.start_screen() && waiting(&s));
    // The start screen's choices do nothing: there's none.
    input(&s, json!({ "type": "startupRetry" }));
    input(&s, json!({ "type": "startupSkip" }));
    assert_eq!(s.core().read(|st| (st.start.retries, st.start.skipped)), (0, false));
    assert!(waiting(&s));
    // The browser ready: its loader's words gone, the item shown last shown.
    let out = input(&s, json!({ "type": "preparationOver" }));
    let seen = pump(&s, &world, out, 3, &mut shows(&world));
    assert_eq!(kinds(&seen), ["engine open", "ask hostShow"]);
    assert!(!waiting(&s));
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
    assert_eq!(named(&acts(&world), "setCopySlow")[0], json!(["setCopySlow", 1, false]));
}

#[test]
fn the_wait_ends_by_itself_once_the_browser_is_ready() {
    let (s, world, out) = start_screen(0.1);
    pump(&s, &world, out, 3, &mut usual);
    let out = input(&s, json!({ "type": "preparationOver" }));
    let seen = pump(&s, &world, out, 3, &mut shows(&world));
    assert_eq!(kinds(&seen), ["engine open", "ask hostShow"]);
    assert!(!waiting(&s));
    assert_eq!(
        named(&acts(&world), "setCopySlow")[..2],
        [json!(["setCopySlow", 1, true]), json!(["setCopySlow", 1, false])]
    );
    // Another item picked meanwhile: the wait ends, the last one never shown.
    let (s, world, out) = start_screen(600.0);
    pump(&s, &world, out, 2, &mut usual);
    set(&s, json!({ "requested": { "put": [[1, "other"]] } }));
    let seen = pump(&s, &world, s.tick(0.0), 3, &mut usual);
    assert!(seen.is_empty() && !waiting(&s) && s.core().resuming().is_none());
    assert_eq!(named(&acts(&world), "setShowing"), [json!(["setShowing", 1, null, null, "usual"])]);
}

fn prepare(s: &Session, setting: Value) -> Out {
    input(s, json!({ "type": "call", "id": 3, "flow": "prepareBrowser", "args": { "setting": setting } }))
}

#[test]
fn the_browser_made_ready_its_four_steps() {
    let (s, world, lib) = session();
    world.out_of_sight.set(true);
    put(&lib, "spaces", "s1", json!({ "name": "Home", "order": 0, "profile": "" }));
    let out = prepare(&s, json!(" Safari "));
    assert_eq!(
        kinds(&out.start.iter().map(|(_, c)| c.clone()).collect::<Vec<_>>()),
        ["engine start"],
        "started at once, the window's wait read meanwhile"
    );
    let seen = pump(&s, &world, out, 10, &mut usual);
    assert_eq!(kinds(&seen), ["engine start", "waker ensureLinked", "reply", "engine prepare"]);
    let Command::Waker { args, .. } = &seen[1] else { panic!() };
    assert_eq!(Value::Object(args.clone()), json!({ "profile": "s-default", "prepare": true }));
    let Command::Engine { args, .. } = &seen[3] else { panic!() };
    assert_eq!(
        Value::Object(args.clone()),
        json!({ "target": { "kind": "safari", "profile": "s-default", "role": "main" }, "window": 1, "space": 7 })
    );
    assert_eq!(s.done(), ["browser prepared in 0 ms (its window 0 ms), parked out of sight"]);
    assert_eq!(s.core().read(|st| (st.start.startup, st.preparing_window)), (Startup::Done, None));
    assert!(world.lines.borrow().iter().all(|l| !l.text.contains("isn't supported")));
    // An unsupported setting: Safari, said in the log only.
    let (s, world, _) = session();
    world.out_of_sight.set(true);
    pump(&s, &world, prepare(&s, json!("vivaldi")), 10, &mut usual);
    assert!(
        world
            .lines
            .borrow()
            .iter()
            .any(|l| l.text == "hosted: the default browser setting (vivaldi) isn't supported yet: Safari")
    );
    // Chrome or Edge: nothing made ready out of sight (its first item's show starts it), nothing asked of Safari.
    for name in ["chrome", "edge"] {
        let (s, world, _) = session();
        world.out_of_sight.set(true);
        let seen = pump(&s, &world, prepare(&s, json!(name)), 10, &mut usual);
        assert_eq!(kinds(&seen), ["reply"], "{name}: nothing started, nothing asked");
        assert_eq!(s.done(), [format!("browser not prepared: {name} starts at its first web item's show")]);
        assert_eq!(s.core().read(|st| st.start.startup), Startup::Done);
    }
    // Not possible out of sight, no window in time, not started: not prepared, said, over.
    for (why, out_of_sight, full, started) in [
        ("no Margin window in full screen with its page area within 0 s", true, false, true),
        ("com.apple.Safari couldn't be started with no Dock icon", true, true, false),
    ] {
        let (s, world, _) = session();
        world.out_of_sight.set(out_of_sight);
        input(&s, json!({ "type": "options", "options": { "prepareWindowWait": 0.1 } }));
        if !full {
            world.not_full_screen.borrow_mut().push(1);
        }
        let mut answers = |c: &Command| match c {
            Command::Engine { op, .. } if op == "start" => json!({ "started": started }),
            c => usual(c),
        };
        pump(&s, &world, prepare(&s, Value::Null), 10, &mut answers);
        assert_eq!(s.done(), [format!("browser not prepared: {why}")]);
        assert_eq!(s.core().read(|st| st.start.startup), Startup::Done);
    }
    // Turned off: over at once.
    let (s, world, _) = session();
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false } }));
    assert!(
        pump(&s, &world, prepare(&s, Value::Null), 10, &mut usual) == [Command::Reply { to: 3, value: Value::Null }]
    );
    assert_eq!(s.core().read(|st| st.start.startup), Startup::Done);
}

#[test]
fn on_macos_27_the_browser_is_only_started_behind_margins_window() {
    // (Nothing can be made ready out of sight: Safari started hidden once Margin's window is in full screen and nothing
    // is being resumed or opened, no profile woken, no window asked; its first web item then only asks a window.)
    let (s, world, lib) = session();
    put(&lib, "spaces", "s1", json!({ "name": "Home", "order": 0, "profile": "" }));
    let seen = pump(&s, &world, prepare(&s, json!(" Safari ")), 10, &mut usual);
    assert_eq!(kinds(&seen), ["engine start", "reply"]);
    let Command::Engine { args, .. } = &seen[0] else { panic!() };
    assert_eq!(Value::Object(args.clone()), json!({ "bundle": "com.apple.Safari" }));
    assert_eq!(s.done(), ["browser started behind Margin's window, hidden with no Dock icon, 0 ms into the start"]);
    assert_eq!(s.core().read(|st| st.start.startup), Startup::Done);
    // Not started (the engine's word), or no Margin window in full screen in time: said, over, nothing else asked.
    for (why, full) in [("Safari runs already", true), ("no Margin window in full screen within 0 s", false)] {
        let (s, world, _) = session();
        input(&s, json!({ "type": "options", "options": { "prepareWindowWait": 0.1 } }));
        if !full {
            world.not_full_screen.borrow_mut().push(1);
        }
        let mut answers = |c: &Command| match c {
            Command::Engine { op, .. } if op == "start" => json!({ "started": false, "why": "Safari runs already" }),
            c => usual(c),
        };
        let seen = pump(&s, &world, prepare(&s, Value::Null), 10, &mut answers);
        assert_eq!(s.done(), [format!("browser not started behind Margin's window: {why}")]);
        assert_eq!(kinds(&seen), if full { vec!["engine start", "reply"] } else { vec!["reply"] });
        assert_eq!(s.core().read(|st| st.start.startup), Startup::Done);
    }
}

#[test]
fn its_extension_never_linked_at_launch_the_item_shown_last_left_to_its_own_show() {
    // (No start screen to say it on: the preparation given up, said in the log; the item shown last goes to its own
    // show, which waits for its profile's link as any show does.)
    let (s, world, out) = start_screen(600.0);
    world.out_of_sight.set(true);
    let mut on = shows(&world);
    let mut answers = |c: &Command| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => json!({ "linked": false }),
        c => on(c),
    };
    pump(&s, &world, out, 2, &mut answers);
    let seen = pump(&s, &world, prepare(&s, Value::Null), 6, &mut answers);
    assert_eq!(kinds(&seen[..4]), ["engine start", "waker ensureLinked", "waker closeWoken", "reply"]);
    assert_eq!(s.core().read(|st| st.start.failure.clone()), None, "no start screen to say it on");
    assert!(s.done().contains(&"browser not prepared: its extension didn't link".to_string()));
    assert!(named(&acts(&world), "setStartupStuck").is_empty());
    assert!(!waiting(&s), "the wait over: its own show next");
    assert!(kinds(&seen).contains(&"engine open".to_string()), "{:?}", kinds(&seen));
}

#[test]
fn hosting_settled_and_the_launcher() {
    let (s, world, _) = session();
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "a"]] }, "requested": { "put": [[1, "b"]] } }),
    );
    s.settle();
    assert_eq!(s.core().hosting(), Some(1), "another item asked for: its show decides");
    set(&s, json!({ "requested": { "del": [1] } }));
    *world.shown.borrow_mut() = Some("app:com.a".into());
    s.settle();
    assert_eq!(s.core().hosting(), Some(1), "something shown");
    *world.shown.borrow_mut() = None;
    acts(&world);
    s.settle();
    assert_eq!((s.core().hosting(), s.core().shown_in(1)), (None, None));
    let a: Vec<String> = acts(&world).iter().map(|v| v[0].as_str().unwrap_or("").to_string()).collect();
    assert_eq!(a, ["setHosted", "clearCover", "setHosting", "setLoading", "setShowing", "changed"]);
    // (Margin's own page shown there: still the one shown; a window gone: nothing told.)
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "m"]] }, "marginPages": { "put": [[1, "settings"]] } }),
    );
    world.windows.borrow_mut().clear();
    s.settle();
    assert_eq!((s.core().hosting(), s.core().shown_in(1).as_deref()), (None, Some("m")));
    assert_eq!(acts(&world).iter().filter(|v| v[0] != json!("changed")).count(), 0);
    // The launcher asked for: Settings performed at once, said; Archive parks, settles, leaves Margin's page.
    world.windows.borrow_mut().push(1);
    acts(&world);
    let out = input(&s, json!({ "type": "call", "flow": "openLauncher", "args": { "window": 1, "settings": true } }));
    assert!(out.start.is_empty());
    assert_eq!(
        named(&acts(&world), "perform"),
        [json!(["perform", "openMarginPage", { "windowId": 1, "page": "settings" }])],
        "at once, as Swift's call did"
    );
    s.tick(0.0);
    assert_eq!(s.done().last().map(String::as_str), Some("Margin's window 1: Settings asked for, refused (no space)"));
    set(&s, json!({ "hostingWindow": { "put": [[1]] } }));
    *world.shown.borrow_mut() = Some("app:com.a".into());
    let out = input(&s, json!({ "type": "call", "flow": "openLauncher", "args": { "window": 1, "settings": false } }));
    let mut answers = |c: &Command| {
        if matches!(c, Command::Engine { op, .. } if op == "parkShown") {
            *world.shown.borrow_mut() = None;
        }
        usual(c)
    };
    assert_eq!(kinds(&pump(&s, &world, out, 0, &mut answers)), ["engine parkShown"]);
    assert_eq!((s.core().hosting(), s.core().margin_page(1)), (None, None));
    assert_eq!(s.done().last().map(String::as_str), Some("Margin's window 1: its launcher in the page area"));
    let out = input(&s, json!({ "type": "call", "flow": "openLauncher", "args": { "window": 9 } }));
    assert!(out.start.is_empty());
    assert_eq!(s.done().last().map(String::as_str), Some("the launcher asked for: no Margin window"));
}

#[test]
fn the_start_screen_read_typed_and_the_waker_look_for_the_preparation() {
    let (s, world, _) = session();
    assert!(!s.start_screen() && s.prepare_wanted());
    set(&s, json!({ "requested": { "put": [[1, "x"]] } }));
    assert!(!s.prepare_wanted(), "something asked for");
    let (s, world2, _out) = start_screen(600.0);
    assert!(!s.start_screen() && s.prepare_wanted(), "the last item waiting for it counts as nothing");
    *world2.shown.borrow_mut() = Some("app:x".into());
    assert!(!s.prepare_wanted(), "something shown");
    let _ = world;
}

#[test]
fn its_extension_never_linked_with_no_start_screen_nothing_said_on_one() {
    // (The preparation alone, no window's start screen up: given up, said in the log, no words kept for a screen.)
    let (s, world, _) = session();
    world.out_of_sight.set(true);
    let mut answers = |c: &Command| match c {
        Command::Waker { op, .. } if op == "ensureLinked" => json!({ "linked": false }),
        c => usual(c),
    };
    let out = input(&s, json!({ "type": "call", "id": 3, "flow": "prepareBrowser", "args": {} }));
    pump(&s, &world, out, 4, &mut answers);
    assert!(s.done().contains(&"browser not prepared: its extension didn't link".to_string()));
    assert_eq!(s.core().read(|st| st.start.failure.clone()), None);
}

#[test]
fn held_up_it_rechecks_only_on_events() {
    // (Tirth, 2026-11-23: no looks while the start screen is held up; each thing it reads changes in an input, an
    // answer, a tick or the facade's edit, and it re-checks then.)
    for event in ["skip", "retry", "over", "edit", "library", "closed"] {
        let (s, world, out) = start_screen(0.1);
        pump(&s, &world, out, 3, &mut shows(&world));
        assert_eq!(s.core().read(|st| st.start.stuck.clone()).as_deref(), Some(STARTUP_SLOW));
        let idle = s.tick(0.0);
        assert!(!idle.ready && idle.deadline.is_none(), "{event}: nothing wakes while it's held and idle");
        let out = match event {
            "skip" => input(&s, json!({ "type": "startupSkip" })),
            "retry" => input(&s, json!({ "type": "startupRetry" })),
            "over" => input(&s, json!({ "type": "preparationOver" })),
            "edit" => {
                let (ok, _) = s.edit_row(Field::Requested, false, &Row { i0: 1, s0: Some("other"), ..Row::default() });
                assert!(ok && s.ready(), "a facade's edit wakes it: tick in the next turn");
                s.tick(0.0)
            }
            "library" => input(
                &s,
                json!({ "type": "library", "request": { "type": "activateTab", "item": "x", "windowId": 1 } }),
            ),
            _ => input(&s, json!({ "type": "windowClosed", "window": 1 })),
        };
        assert!(
            event == "edit" || event == "skip" || event == "retry" || out.ready || !out.start.is_empty(),
            "{event}: re-checked"
        );
        pump(&s, &world, out, 0, &mut shows(&world));
        let held = waiting(&s);
        let stuck = s.core().read(|st| st.start.stuck.clone());
        match event {
            // (The start screen's choices: none shown, nothing done; still held.)
            "skip" | "retry" => assert!(held && stuck.is_some(), "{event}"),
            _ => assert!(!held && stuck.is_none(), "{event}: the wait over at once"),
        }
    }
}

#[test]
fn margins_own_page_left_keeps_the_item_shown_where_the_window_hosts() {
    let (s, world, _) = session();
    set(
        &s,
        json!({ "marginPages": { "put": [[1, "settings"]] }, "shown": { "put": [[1, "a"]] }, "hostingWindow": { "put": [[1]] } }),
    );
    s.core().leave_margin_page(1);
    assert_eq!(
        (s.core().margin_page(1), s.core().shown_in(1).as_deref()),
        (None, Some("a")),
        "it hosts: its item stays the one shown"
    );
    set(&s, json!({ "marginPages": { "put": [[1, "settings"]] }, "hostingWindow": { "del": [null] } }));
    s.core().leave_margin_page(1);
    assert_eq!(s.core().shown_in(1), None, "not hosting: nothing shown there now");
    assert_eq!(
        named(&acts(&world), "setMarginPage"),
        [json!(["setMarginPage", 1, null]), json!(["setMarginPage", 1, null])]
    );
}

// ---- the start waits only for what the first item shown needs (docs/LINK-RESILIENCE.md §2, rules 1–4) ----

#[test]
fn an_app_shown_last_is_shown_at_once_with_no_start_screen() {
    let (s, world, lib) = session();
    selected(&lib, "n", notes(), "");
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert!(!s.start_screen(), "nothing it shows needs the browser: no start screen");
    assert_eq!(named(&acts(&world), "setShowing"), [json!(["setShowing", 1, "Notes", "com.apple.Notes", "slow"])]);
    assert_eq!(
        s.done(),
        ["Margin's window 1: the item it showed last (n) shown again, behind the loader from its first frame"]
    );
    let seen = pump(&s, &world, out, 100, &mut shows(&world));
    assert_eq!(kinds(&seen), ["engine open"], "shown with the browser's preparation not over (not even begun here)");
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
    assert_eq!(s.core().read(|st| st.start.startup), Startup::Waiting);
}

#[test]
fn no_item_or_margins_own_page_shown_last_no_start_screen() {
    // No item: the launcher at once.
    let (s, world, _) = session();
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert!(!s.start_screen() && !out.ready);
    assert!(acts(&world).is_empty() && s.done().is_empty());
    // Margin's own page: drawn at once, nothing hosted.
    let (s, world, lib) = session();
    selected(&lib, "m", json!({ "kind": "margin", "page": "settings" }), "");
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert!(!s.start_screen() && !out.ready);
    assert_eq!(acts(&world), [json!(["setMarginPage", 1, "settings"]), json!(["changed"])]);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("m"));
}

#[test]
fn a_web_item_shown_last_its_own_profile_made_ready_and_waited_for_not_the_spaces() {
    let (s, world, lib) = session();
    world.out_of_sight.set(true);
    put(&lib, "spaces", "s1", json!({ "name": "Home", "order": 0, "profile": "s-q" }));
    put(&lib, "windows", "1", json!({ "spaceId": "s1" }));
    let web = json!({ "kind": "web", "browser": "safari", "profile": "s-p" });
    put(&lib, "tabs", "w", json!({ "spaceId": "s1", "selected": true, "lastUsed": 5, "title": "P", "target": web }));
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert!(waiting(&s) && !s.start_screen(), "it needs its profile: waited for, behind its own loader");
    pump(&s, &world, out, 2, &mut usual);
    let seen: Vec<Command> = pump(&s, &world, prepare(&s, Value::Null), 10, &mut usual)
        .into_iter()
        .filter(|c| !matches!(c, Command::Reply { .. }))
        .collect();
    assert_eq!(kinds(&seen[..3]), ["engine start", "waker ensureLinked", "engine prepare"]);
    let Command::Waker { args, .. } = &seen[1] else { panic!() };
    assert_eq!(
        Value::Object(args.clone()),
        json!({ "profile": "s-p", "prepare": true }),
        "its profile, not the space's"
    );
    let Command::Engine { args, .. } = &seen[2] else { panic!() };
    assert_eq!(args["target"], json!({ "kind": "safari", "profile": "s-p", "role": "main" }));
    assert!(!waiting(&s), "over once its profile was made ready");
}

#[test]
fn an_app_shown_first_then_a_show_making_its_profiles_window_the_start_makes_none_again() {
    // (The merge review, 2026-11-25: the preparation left for when nothing is shown ran after a web item of its
    // profile had made the window, found it hosted and said the preparation over a second time.)
    let (s, world, lib) = session();
    world.out_of_sight.set(true);
    world.profiles.borrow_mut().push("s-default".into());
    selected(&lib, "n", notes(), "");
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    pump(&s, &world, out, 100, &mut shows(&world));
    pump(&s, &world, prepare(&s, Value::Null), 10, &mut usual);
    assert!(
        s.done()
            .contains(&"browser: something is shown in Margin's window: its window made ready once nothing is".into()),
        "{:?}",
        s.done()
    );
    // A show of a web item of its profile makes its main window (the engine's open asks for it).
    let out = s
        .input(&json!({ "type": "call", "id": 7, "flow": "requestWindow", "args": { "profile": "s-default", "role": "main" } }));
    let seen = pump(&s, &world, out, 10, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "newWindow" => json!({ "result": { "windowId": 90, "state": "normal" } }),
        c => usual(c),
    });
    assert!(kinds(&seen).contains(&"ask newWindow".to_string()), "{seen:?}");
    assert!(
        s.done().contains(&"browser: s-default's window made by a show: not made ready again".into()),
        "{:?}",
        s.done()
    );
    // Nothing shown any more: no second preparation, no second "over".
    *world.shown.borrow_mut() = None;
    let out = s.settle();
    let seen = pump(&s, &world, out, 10, &mut usual);
    assert!(!kinds(&seen).contains(&"engine prepare".to_string()), "{seen:?}");
    assert!(!s.done().iter().any(|l| l.contains("hosted already")), "{:?}", s.done());
}

#[test]
fn an_app_shown_first_the_browser_still_made_ready_its_window_once_nothing_is_shown() {
    let (s, world, lib) = session();
    world.out_of_sight.set(true);
    selected(&lib, "n", notes(), "");
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert!(!s.start_screen());
    assert_eq!(kinds(&pump(&s, &world, out, 100, &mut shows(&world))), ["engine open"]);
    assert!(s.prepare_wanted(), "the item shown first is nothing picked since: the preparation still wanted");
    // Its profile linked (the waker may wake it: `prepare_wanted`), then its window: not while the app is shown.
    let seen: Vec<String> = kinds(&pump(&s, &world, prepare(&s, Value::Null), 10, &mut usual));
    assert_eq!(seen, ["engine start", "waker ensureLinked", "reply"], "no engine prepare while something is shown");
    assert!(
        s.done()
            .contains(&"browser: something is shown in Margin's window: its window made ready once nothing is".into()),
        "{:?}",
        s.done()
    );
    assert!(!s.done().iter().any(|l| l.starts_with("browser not prepared")), "not given up");
    // Something else picked: no longer wanted.
    set(&s, json!({ "requested": { "put": [[1, "other"]] } }));
    assert!(!s.prepare_wanted());
    set(&s, json!({ "requested": { "del": [1] } }));
    // Nothing shown any more (the app parked): its window made ready, out of sight.
    *world.shown.borrow_mut() = None;
    let out = s.settle();
    let seen = pump(&s, &world, out, 10, &mut usual);
    assert_eq!(kinds(&seen), ["engine prepare"]);
    let Command::Engine { args, .. } = &seen[0] else { panic!() };
    assert_eq!(args["target"], json!({ "kind": "safari", "profile": "s-default", "role": "main" }));
    assert!(s.done().last().is_some_and(|l| l.starts_with("browser prepared in")), "{:?}", s.done());
    // Kept once only.
    assert!(pump(&s, &world, s.settle(), 10, &mut usual).is_empty());
}

#[test]
fn the_preparations_window_asked_while_the_start_screen_waits_for_the_item_shown_last() {
    // (2026-12-01 00:12:04.843: the start screen up for the split shown last, its profile linked, the preparation's
    // window given up before it was asked ("not made (given up (no longer wanted))", said by the engine as "Safari's
    // extension wasn't asked for a window (no link)"): the item shown last is asked for from the first frame, and the
    // window ask read that as another pick. The preparation's own rule decides it, `prepare_wanted`.)
    let (s, world, out) = start_screen(600.0);
    pump(&s, &world, out, 2, &mut usual);
    set(&s, json!({ "preparingProfile": { "put": [["s-default"]] } }));
    assert!(s.prepare_wanted() && s.link_wanted("s-default"), "the start screen waits for it: wanted");
    world.profiles.borrow_mut().push("s-default".into());
    let out = input(
        &s,
        json!({ "type": "call", "id": 7, "flow": "requestWindow", "args": { "profile": "s-default", "role": "main" } }),
    );
    let seen = pump(&s, &world, out, 10, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "newWindow" => json!({ "result": { "windowId": 91, "state": "normal" } }),
        c => usual(c),
    });
    assert!(kinds(&seen).contains(&"ask newWindow".to_string()), "{:?}", kinds(&seen));
    assert!(s.done().contains(&"Safari window 91 made for hosting".to_string()), "{:?}", s.done());
    // Something else picked (the start screen gone): no longer wanted.
    set(&s, json!({ "requested": { "put": [[1, "other"]] } }));
    pump(&s, &world, s.tick(0.0), 3, &mut usual);
    assert!(!s.link_wanted("s-default"));
}

#[test]
fn a_split_shown_last_drawn_at_once_each_pane_its_own_loader() {
    // (Tirth, 2026-12-01: "When it first loads, it shows one loader with no split view and then loads the split view."
    // Margin's launch with a split of two apps shown last: its panes covered from the first frame, never the page area's
    // loader; over once its show is.)
    let (s, world, lib) = session();
    selected(&lib, "n", notes(), "");
    let reminders = json!({ "kind": "app", "bundleId": "com.apple.reminders", "name": "Reminders" });
    put(&lib, "tabs", "r", json!({ "spaceId": "s1", "lastUsed": 4, "title": "", "target": reminders }));
    put(&lib, "splits", "sp", json!({ "panes": ["n", "r"] }));
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    let a = acts(&world);
    assert!(named(&a, "setShowing").is_empty(), "never the page area's loader: {a:?}");
    assert_eq!(
        named(&a, "setPanesCover"),
        [json!([
            "setPanesCover",
            1,
            [["n", "Notes", "com.apple.Notes", false], ["r", "Reminders", "com.apple.reminders", false]]
        ])]
    );
    assert_eq!(s.done(), ["Margin's window 1: the split it showed last (n) drawn at once, each pane its own loader"]);
    let _ = pump(&s, &world, out, 100, &mut usual);
    assert_eq!(named(&acts(&world), "setPanesCover").last(), Some(&json!(["setPanesCover", 1, []])), "over after");
}

// ---- a new Margin window's space (2026-12-02: the space of the window it came from, as Arc's) ----

fn two_spaces(lib: &TestLibrary) {
    put(lib, "spaces", "a", json!({ "name": "A", "order": 0 }));
    put(lib, "spaces", "b", json!({ "name": "B", "order": 1 }));
    put(
        lib,
        "tabs",
        "t-abcdefghij",
        json!({ "spaceId": "b", "url": "https://b.example/", "selected": true, "lastUsed": 5, "title": "T" }),
    );
}

fn window_space(lib: &TestLibrary, w: i64) -> Option<String> {
    lib.lib.item("windows", &w.to_string()).and_then(|v| v["spaceId"].as_str().map(str::to_string))
}

#[test]
fn a_new_window_shows_the_space_of_the_window_it_came_from_nothing_shown_in_it() {
    let (s, world, lib) = session();
    two_spaces(&lib);
    put(&lib, "windows", "1", json!({ "spaceId": "b" }));
    // (The run's first window, its launcher: nothing shown again at launch.)
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false, "resumesLast": false } }));
    input(&s, json!({ "type": "windowOpened", "window": 1 }));
    world.windows.borrow_mut().push(2);
    acts(&world);
    let out = input(&s, json!({ "type": "windowOpened", "window": 2, "from": 1 }));
    assert_eq!(window_space(&lib, 2).as_deref(), Some("b"), "the space of the window it came from");
    let seen = pump(&s, &world, out, 20, &mut usual);
    let in_2: Vec<String> = seen
        .iter()
        .filter(|c| matches!(c, Command::Engine { args, .. } if args.get("window") == Some(&json!(2))))
        .map(|c| format!("{c:?}"))
        .collect();
    assert!(in_2.is_empty(), "its launcher: nothing shown in it: {in_2:?}");
    assert_eq!((s.core().requested_in(2), s.core().hosting()), (None, None));
    let a = acts(&world);
    assert!(a.iter().all(|x| !(x[0] == json!("setHosting") && x[1] == json!(2))), "{a:?}");
}

#[test]
fn with_no_window_named_the_one_in_front_never_itself() {
    let (s, world, lib) = session();
    two_spaces(&lib);
    put(&lib, "windows", "1", json!({ "spaceId": "b" }));
    world.windows.borrow_mut().push(3);
    input(&s, json!({ "type": "windowOpened", "window": 3 }));
    assert_eq!(window_space(&lib, 3).as_deref(), Some("b"), "the front window's space");
    // (From itself, or a window that's gone: the front one's.)
    world.windows.borrow_mut().push(4);
    input(&s, json!({ "type": "windowOpened", "window": 4, "from": 9 }));
    assert_eq!(window_space(&lib, 4).as_deref(), Some("b"));
}

#[test]
fn the_runs_first_window_keeps_the_space_it_showed_last() {
    let (s, _world, lib) = session();
    two_spaces(&lib);
    put(&lib, "windows", "1", json!({ "spaceId": "b" }));
    input(&s, json!({ "type": "windowOpened", "window": 1 }));
    assert_eq!(window_space(&lib, 1).as_deref(), Some("b"), "no other window: as it was");
}

#[test]
fn an_id_used_again_after_a_restart_never_inherits_its_old_space() {
    let (s, world, lib) = session();
    two_spaces(&lib);
    put(&lib, "windows", "1", json!({ "spaceId": "b" }));
    // (Window 2 of an earlier run showed A, and wasn't closed by the person: Margin quit.)
    put(&lib, "windows", "2", json!({ "spaceId": "a" }));
    world.windows.borrow_mut().push(2);
    input(&s, json!({ "type": "windowOpened", "window": 2 }));
    assert_eq!(window_space(&lib, 2).as_deref(), Some("b"), "the front window's, not the stale one");
}

#[test]
fn the_windows_margin_quit_with_come_back_on_their_spaces_the_last_alone_with_what_it_showed() {
    let (s, world, lib) = session();
    two_spaces(&lib);
    // (Closed since: window 2. The numbers of this run's windows are not that one's.)
    put(&lib, "windows", "1", json!({ "spaceId": "b" }));
    put(&lib, "windows", "3", json!({ "spaceId": "a" }));
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false } }));
    let out = input(&s, json!({ "type": "windowOpened", "window": 1, "space": "b", "more": true }));
    assert_eq!(window_space(&lib, 1).as_deref(), Some("b"));
    let seen = pump(&s, &world, out, 20, &mut usual);
    assert!(!seen.iter().any(|c| matches!(c, Command::Engine { .. })), "another comes: nothing shown in it: {seen:?}");
    assert_eq!((s.core().requested_in(1), s.core().hosting(), s.core().resuming()), (None, None, None));
    world.windows.borrow_mut().push(2);
    input(&s, json!({ "type": "windowOpened", "window": 2, "space": "a" }));
    assert_eq!(window_space(&lib, 2).as_deref(), Some("a"), "its own, not the space of the one in front");
    assert_eq!(window_space(&lib, 1).as_deref(), Some("b"));
    assert!(s.core().read(|st| st.resumed), "the last one: what it showed, as a run's first window");
    // A space gone since: as any new window.
    world.windows.borrow_mut().push(4);
    input(&s, json!({ "type": "windowOpened", "window": 4, "from": 1, "space": "gone" }));
    assert_eq!(window_space(&lib, 4).as_deref(), Some("b"));
}

#[test]
fn a_window_closed_by_the_person_forgets_its_space_one_closed_as_margin_quits_keeps_it() {
    let (s, world, lib) = session();
    two_spaces(&lib);
    put(&lib, "windows", "1", json!({ "spaceId": "b" }));
    put(&lib, "windows", "2", json!({ "spaceId": "a" }));
    world.windows.borrow_mut().push(2);
    world.windows.borrow_mut().retain(|w| *w != 2);
    input(&s, json!({ "type": "windowClosed", "window": 2 }));
    assert_eq!(window_space(&lib, 2), None, "closed: forgotten");
    world.windows.borrow_mut().clear();
    input(&s, json!({ "type": "windowClosed", "window": 1, "quitting": true }));
    assert_eq!(window_space(&lib, 1).as_deref(), Some("b"), "Margin quitting: kept for the next launch");
}

#[test]
fn the_last_window_closed_by_the_person_keeps_its_space_and_the_next_window_opens_there() {
    let (s, world, lib) = session();
    two_spaces(&lib);
    put(&lib, "windows", "1", json!({ "spaceId": "b" }));
    // (The Mac: its last window closed, Margin left running.)
    world.windows.borrow_mut().clear();
    input(&s, json!({ "type": "windowClosed", "window": 1 }));
    assert_eq!(window_space(&lib, 1).as_deref(), Some("b"), "the last one: kept");
    // The next window of the run (a new id, none other open): where the person was.
    put(&lib, "windows", "3", json!({ "spaceId": "a" }));
    world.windows.borrow_mut().push(3);
    input(&s, json!({ "type": "windowOpened", "window": 3 }));
    assert_eq!(window_space(&lib, 3).as_deref(), Some("b"), "the last closed window's space, not the stale one");
}

// ---- an app with only minimized windows (minimized.rs; Tirth, 2026-12-03) ----

#[test]
fn an_app_with_only_minimized_windows_gets_its_card_and_its_click_brings_it_back() {
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.TextEdit".into(), "TextEdit".into());
    put(
        &lib,
        "tabs",
        "te",
        json!({ "target": { "kind": "app", "bundleId": "com.apple.TextEdit", "name": "TextEdit" } }),
    );
    let restorable = Cell::new(true);
    let minimized = Cell::new(true);
    let mut answers = |c: &Command| match c {
        Command::Engine { op, .. } if op == "open" && minimized.get() => {
            json!({ "failed": "minimized", "why": "com.apple.TextEdit has only minimized windows", "restorable": restorable.get() })
        }
        Command::Engine { op, .. } if op == "restore" => {
            minimized.set(false);
            json!({ "restored": true })
        }
        c => shows(&world)(c),
    };
    // Picked: its app has only minimized windows: the card, with its click.
    let out =
        input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "te", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    let acted = acts(&world);
    assert_eq!(named(&acted, "setMinimized"), [json!(["setMinimized", 1, "TextEdit", "com.apple.TextEdit", true])]);
    assert!(
        s.done()
            .iter()
            .any(|l| l == "Margin's window 1: te's app has only minimized windows: its card (a click brings it back)")
    );
    // Its click: the engine asked to bring the window back, then the item shown again (the card gone as that begins).
    let out = input(&s, json!({ "type": "ui", "kind": "minimized.restore", "payload": { "windowId": 1 } }));
    let seen = pump(&s, &world, out, 4, &mut answers);
    let ops = kinds(&seen);
    let restore = ops.iter().position(|k| k == "engine restore").expect("the engine asked to restore it");
    let open = ops.iter().rposition(|k| k == "engine open").expect("then shown again");
    assert!(restore < open, "{ops:?}");
    assert_eq!(named(&acts(&world), "setMinimized"), [json!(["setMinimized", 1, null, null, false])]);
    assert_eq!(world.shown.borrow().as_deref(), Some("app:com.apple.TextEdit"));
    // A window that can't be brought back: the card alone, no click; and the window closed: its card forgotten.
    minimized.set(true);
    restorable.set(false);
    let out =
        input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "te", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    let cards = named(&acts(&world), "setMinimized");
    assert_eq!(cards.last(), Some(&json!(["setMinimized", 1, "TextEdit", "com.apple.TextEdit", false])));
    input(&s, json!({ "type": "windowClosed", "window": 1 }));
    assert!(s.core().minimized.borrow().is_empty(), "a closed window's card forgotten");
}

// ---- an app the person has open outside Margin (outside.rs; Tirth, 2026-12-07) ----

#[test]
fn an_app_open_outside_margin_gets_its_card_and_open_in_margin_takes_it_in() {
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.Notes".into(), "Notes".into());
    put(&lib, "tabs", "n", json!({ "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "Notes" } }));
    let asked = RefCell::new(Vec::<bool>::new());
    let mut answers = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" => {
            let asks = json::flag(args.get("asksFirst")) == Some(true);
            assert_eq!(json::flag(args.get("takeOutside")) == Some(true), !asks);
            asked.borrow_mut().push(asks);
            if asks {
                json!({ "failed": "outside", "why": "com.apple.Notes is open outside Margin: asked first" })
            } else {
                shows(&world)(c)
            }
        }
        c => shows(&world)(c),
    };
    // Picked: its app open outside Margin with a window of the person's: nothing taken, the card with Open in Margin.
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "n", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(asked.borrow().as_slice(), [true], "an item's own open asks first");
    assert_eq!(named(&acts(&world), "setOutside"), [json!(["setOutside", 1, "Notes", "com.apple.Notes", null])]);
    assert!(s.done().iter().any(|l| l == "Margin's window 1: n's app is open outside Margin: its card"));
    assert_eq!(world.shown.borrow().as_deref(), None, "nothing shown");
    // Open in Margin: the item shown again, its open taking the window in (the card gone as that show begins).
    let out = input(&s, json!({ "type": "ui", "kind": "outside.take", "payload": { "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(asked.borrow().as_slice(), [true, false], "that open doesn't ask");
    assert_eq!(named(&acts(&world), "setOutside"), [json!(["setOutside", 1, null, null, null])]);
    assert_eq!(world.shown.borrow().as_deref(), Some("app:com.apple.Notes"));
    assert!(s.core().outside_taken.borrow().is_empty(), "its yes used up by that open");
    // Its next first open asks again; the card's window closed: its card forgotten.
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "n", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    input(&s, json!({ "type": "windowClosed", "window": 1 }));
    assert!(s.core().outside.borrow().is_empty(), "a closed window's card forgotten");
}

// Tirth, 2026-12-08: Music open outside Margin, its tab picked: the card came, its tab not the one in front.
#[test]
fn an_items_card_makes_it_the_tab_in_front_and_its_close_shows_what_comes_next() {
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.Music".into(), "Music".into());
    put(&lib, "tabs", "m", json!({ "target": { "kind": "app", "bundleId": "com.apple.Music", "name": "Music" } }));
    put(
        &lib,
        "tabs",
        "te",
        json!({ "lastUsed": 1, "target": { "kind": "app", "bundleId": "com.apple.TextEdit", "name": "TextEdit" } }),
    );
    let mut answers = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" && json::string(args.get("item")) == Some("m") => {
            json!({ "failed": "outside", "why": "com.apple.Music is open outside Margin: asked first" })
        }
        c => shows(&world)(c),
    };
    let front = |s: &Session| {
        s.live_plan(None, &mut |_| true)
            .map(|(w, rows)| (w, rows.into_iter().filter(|r| r.active).map(|r| r.item).collect::<Vec<_>>()))
    };
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "m", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(s.core().card_item(1).as_deref(), Some("m"), "its card");
    assert_eq!(world.shown.borrow().as_deref(), None, "nothing shown");
    assert_eq!(front(&s), Some((1, vec!["m".to_string()])), "its tab the one in front");
    // Another picked: that one in front, the card gone.
    let out =
        input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "te", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!((s.core().card_item(1), front(&s)), (None, Some((1, vec!["te".to_string()]))));
    // Its card again, then its tab closed: what comes next shown in that window, the card gone.
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "m", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(front(&s), Some((1, vec!["m".to_string()])));
    let out = input(
        &s,
        json!({ "type": "library", "request": { "type": "closeTab", "item": "m", "next": "te", "windowId": 1 } }),
    );
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(s.core().card_item(1), None, "the card gone");
    assert_eq!(world.shown.borrow().as_deref(), Some("app:com.apple.TextEdit"), "what comes next shown there");
    assert_eq!(front(&s), Some((1, vec!["te".to_string()])));
}

#[test]
fn an_items_card_goes_when_its_tab_is_closed_with_nothing_next() {
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.Music".into(), "Music".into());
    put(&lib, "tabs", "m", json!({ "target": { "kind": "app", "bundleId": "com.apple.Music", "name": "Music" } }));
    let mut answers = |c: &Command| match c {
        Command::Engine { op, .. } if op == "open" => {
            json!({ "failed": "outside", "why": "com.apple.Music is open outside Margin: asked first" })
        }
        c => shows(&world)(c),
    };
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "m", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(s.core().card_item(1).as_deref(), Some("m"));
    acts(&world);
    let out = input(
        &s,
        json!({ "type": "library", "request": { "type": "closeTab", "item": "m", "next": null, "windowId": 1 } }),
    );
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(s.core().card_item(1), None, "the card gone");
    assert_eq!(named(&acts(&world), "setOutside"), [json!(["setOutside", 1, null, null, null])]);
    assert!(
        s.live_plan(None, &mut |_| true).is_none_or(|(_, rows)| rows.iter().all(|r| !r.active)),
        "nothing in front"
    );
    // Its card again, then Margin's own page shown there: the card gone, that page in front.
    put(&lib, "tabs", "m", json!({ "target": { "kind": "app", "bundleId": "com.apple.Music", "name": "Music" } }));
    put(&lib, "tabs", "set", json!({ "target": { "kind": "margin", "page": "settings" } }));
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "m", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(s.core().card_item(1).as_deref(), Some("m"));
    let out =
        input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "set", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(s.core().card_item(1), None, "the card gone");
    let front = s
        .live_plan(None, &mut |_| true)
        .map(|(_, rows)| rows.into_iter().filter(|r| r.active).map(|r| r.item).collect::<Vec<_>>());
    assert_eq!(front, Some(vec!["set".to_string()]));
}

#[test]
fn a_web_item_never_asks_first() {
    // (A browser window is Margin's own, made in the person's browser: nothing of theirs taken.)
    let (s, world, lib) = session();
    selected(&lib, "w", docs(), "Docs");
    set(&s, json!({ "safariWindows": { "put": [["s-default", "main", 90]] } }));
    input(&s, json!({ "type": "options", "options": { "preparesBrowser": false } }));
    let asked = RefCell::new(Vec::<bool>::new());
    let mut answers = |c: &Command| {
        if let Command::Engine { op, args } = c
            && op == "open"
        {
            asked.borrow_mut().push(args.get("asksFirst").is_some());
        }
        shows(&world)(c)
    };
    let out = input(&s, json!({ "type": "windowOpened", "window": 1 }));
    pump(&s, &world, out, 100, &mut answers);
    assert!(!asked.borrow().is_empty() && asked.borrow().iter().all(|a| !a), "{:?}", asked.borrow());
}

#[test]
fn a_minimized_app_picked_over_another_shown_leaves_that_one_parked_and_draws_its_card() {
    // (The Windows session, 2026-12-03: another app still shown in the window, the common case: the open never reached
    // its show, the one before stayed hosting, and the page never drew the card.)
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.TextEdit".into(), "TextEdit".into());
    put(&lib, "tabs", "n", json!({ "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "Notes" } }));
    put(
        &lib,
        "tabs",
        "te",
        json!({ "target": { "kind": "app", "bundleId": "com.apple.TextEdit", "name": "TextEdit" } }),
    );
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "n", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut shows(&world));
    assert_eq!(
        (s.core().hosting(), world.shown.borrow().as_deref()),
        (Some(1), Some("app:com.apple.Notes")),
        "Notes shown"
    );
    acts(&world);
    // TextEdit picked: its app has only minimized windows; the engine parks Notes and doesn't show it again.
    let mut answers = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" && args["target"]["bundle"] == json!("com.apple.TextEdit") => {
            *world.shown.borrow_mut() = None;
            json!({ "failed": "minimized", "why": "only minimized windows", "restorable": true })
        }
        c => shows(&world)(c),
    };
    let out =
        input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "te", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut answers);
    assert_eq!(
        named(&acts(&world), "setMinimized"),
        [json!(["setMinimized", 1, "TextEdit", "com.apple.TextEdit", true])]
    );
    assert_eq!(s.core().hosting(), None, "nothing shown now: the window no longer hosts, so its page draws the card");
    assert_eq!(s.core().shown_in(1), None, "Notes isn't the one shown there any more");
}

#[test]
fn a_minimized_app_opened_from_the_palette_over_another_shown_draws_its_card_too() {
    // (The Windows session, 2026-12-03: picked from the palette (`app.open`), not its row: the show's failure settled
    // the window while the item was still the one asked for, so it kept hosting and the card was never drawn.)
    let (s, world, lib) = session();
    world.names.borrow_mut().insert("com.apple.TextEdit".into(), "TextEdit".into());
    put(&lib, "spaces", "s1", json!({ "name": "One" }));
    put(
        &lib,
        "tabs",
        "n",
        json!({ "spaceId": "s1", "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "Notes" } }),
    );
    let out = input(&s, json!({ "type": "library", "request": { "type": "activateTab", "item": "n", "windowId": 1 } }));
    pump(&s, &world, out, 4, &mut shows(&world));
    assert_eq!(s.core().hosting(), Some(1), "Notes shown");
    acts(&world);
    let mut answers = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" && args["target"]["bundle"] == json!("com.apple.TextEdit") => {
            *world.shown.borrow_mut() = None;
            json!({ "failed": "minimized", "why": "only minimized windows", "restorable": true })
        }
        c => shows(&world)(c),
    };
    let out = input(
        &s,
        json!({ "type": "ui", "kind": "app.open", "payload": { "bundleId": "com.apple.TextEdit", "windowId": 1 } }),
    );
    pump(&s, &world, out, 4, &mut answers);
    assert!(s.done().iter().any(|l| l.contains("its card (a click brings it back)")), "{:?}", s.done());
    assert_eq!(s.core().hosting(), None, "nothing shown: the window off hosting, its page drawing the card");
}
