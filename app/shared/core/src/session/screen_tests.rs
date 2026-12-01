//! A pick held still or covered (screen.rs) through the re-entrant test adapter: split B (two apps) shown, split C (a
//! Safari pane and an app) picked: the screen held before its row is drawn in front and let go after its show, the
//! Safari tab shown before the windows move; covered when a window has to open; a slow tab covered and let go; a
//! layout picked over meanwhile never laid out.

use super::layouts_tests::laid_out;
use super::requests_tests::{acts, host_show_held, item, kinds, named, pump, pump_holding, usual};
use super::screen::TAB_UNDER_HOLD;
use super::*;

/// Split B (Reminders | Music) shown in window 1; split C (a Safari page | an app) and an app item x1 in the library.
/// Every window there already but C's app's (`c_hosted`).
fn two_splits(c_hosted: bool) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    item(&lib, "r1", json!({ "target": { "kind": "app", "bundleId": "com.r", "name": "Reminders" } }));
    item(&lib, "m1", json!({ "target": { "kind": "app", "bundleId": "com.m", "name": "Music" } }));
    item(
        &lib,
        "w1",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" }, "url": "https://msu/", "title": "MSU" }),
    );
    item(&lib, "c1", json!({ "target": { "kind": "app", "bundleId": "com.c", "name": "C" } }));
    item(&lib, "x1", json!({ "target": { "kind": "app", "bundleId": "com.x", "name": "X" } }));
    lib.put("splits", "sb", json!({ "panes": ["r1", "m1"] }));
    lib.put("splits", "sc", json!({ "panes": ["w1", "c1"] }));
    // (The page lays split C out as the item in front asks.)
    *world.panes.borrow_mut() = Some((
        "sc".into(),
        vec![("w1".into(), Rect::new(260.0, 8.0, 618.0, 933.0)), ("c1".into(), Rect::new(886.0, 8.0, 618.0, 933.0))],
    ));
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
    let mut hosted = vec!["app:com.r", "app:com.m", "safari:s-default", "app:com.x"];
    if c_hosted {
        hosted.push("app:com.c");
    }
    world.hosted.borrow_mut().extend(hosted.into_iter().map(String::from));
    *world.shown.borrow_mut() = Some("app:com.r".into());
    s.core().set_hosting(Some(1));
    s.core().edit(Field::Open, |st| {
        st.open.insert("r1".into(), OpenItem { host: "app:com.r".into(), profile: None });
        st.open.insert("m1".into(), OpenItem { host: "app:com.m".into(), profile: None });
    });
    s.core().set_layout_of(
        1,
        Some(Layout {
            main: "r1".into(),
            main_rect: Some(Rect::new(260.0, 8.0, 618.0, 933.0)),
            extras: vec![Extra { item: "m1".into(), role: "pane".into(), rect: Rect::new(886.0, 8.0, 618.0, 933.0) }],
            focused: "r1".into(),
            split: Some("sb".into()),
        }),
    );
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "r1".into()));
    (s, world, lib)
}

fn pick_c(s: &Session) -> Out {
    s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sc", "item": "w1", "windowId": 1 } }),
    )
}

fn at(a: &[Value], name: &str) -> Option<usize> {
    a.iter().position(|v| v[0] == json!(name))
}

#[test]
fn a_pick_into_another_split_holds_the_screen_before_its_row_is_drawn_and_lets_go_after_its_show() {
    let (s, world, _lib) = two_splits(true);
    world.holds_screen.set(true);
    acts(&world);
    let out = pick_c(&s);
    let a = acts(&world);
    let (held, drawn) = (at(&a, "holdScreen"), at(&a, "changed"));
    assert!(held.is_some() && held < drawn, "held before its row is drawn in front: {a:?}");
    assert!(s.core().holding(1));
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    let k = kinds(&seen);
    let pos = |what: &str| k.iter().position(|x| x == what);
    assert!(pos("ask hostShow") < pos("engine setLayout"), "its Safari tab shown before the windows move: {k:?}");
    assert_eq!(k.last().map(String::as_str), Some("engine releaseScreen"), "let go after its show: {k:?}");
    let Command::Engine { args, .. } = seen.last().unwrap() else { panic!() };
    assert_eq!(args["token"], json!(1));
    assert!(!s.core().holding(1));
    assert_eq!(s.core().layout_of(1).and_then(|l| l.split).as_deref(), Some("sc"));
    assert!(named(&acts(&world), "setShowing").iter().all(|v| v[4] != json!("slow")), "never covered");
}

#[test]
fn a_pick_that_needs_a_window_opened_never_holds_the_screen_its_loader_at_once_then_gone() {
    let (s, world, _lib) = two_splits(false);
    world.holds_screen.set(true);
    acts(&world);
    let out = pick_c(&s);
    let a = acts(&world);
    assert_eq!(at(&a, "holdScreen"), None, "a window to open: never held");
    let cover = a.iter().position(|v| *v == json!(["setShowing", 1, "MSU", "com.apple.Safari", "slow"]));
    assert!(cover.is_some() && cover < at(&a, "changed"), "its loader at once, before its row is drawn: {a:?}");
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    assert!(!kinds(&seen).contains(&"engine releaseScreen".to_string()));
    assert_eq!(
        named(&acts(&world), "setShowing").last(),
        Some(&json!(["setShowing", 1, null, null, "usual"])),
        "gone after"
    );
}

#[test]
fn a_slow_tab_under_the_hold_covered_by_its_loader_and_the_screen_let_go_the_tab_still_waited_for() {
    let (s, world, _lib) = two_splits(true);
    world.holds_screen.set(true);
    let t0 = world.now.get();
    let out = pick_c(&s);
    acts(&world);
    let (seen, held) = pump_holding(&s, &world, out, 50, &mut host_show_held);
    let k = kinds(&seen);
    assert!(!k.contains(&"engine setLayout".to_string()), "nothing moved while its tab is awaited: {k:?}");
    assert!(k.contains(&"engine releaseScreen".to_string()), "the screen let go: {k:?}");
    assert!(world.now.get() - t0 >= TAB_UNDER_HOLD - 1e-9, "only after {TAB_UNDER_HOLD} s");
    assert!(
        named(&acts(&world), "setShowing").contains(&json!(["setShowing", 1, "MSU", "com.apple.Safari", "slow"])),
        "the page area's loader"
    );
    assert!(!s.core().holding(1));
    // Its tab comes: laid out, then the loader gone; never let go twice.
    let (id, _) = held.into_iter().find(|(_, c)| matches!(c, Command::Ask { kind, .. } if kind == "hostShow")).unwrap();
    let out = s.answer(id, json!({ "result": { "tabId": 7 } }));
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    let k = kinds(&seen);
    assert!(k.contains(&"engine setLayout".to_string()) && !k.contains(&"engine releaseScreen".to_string()), "{k:?}");
    assert_eq!(named(&acts(&world), "setShowing").last(), Some(&json!(["setShowing", 1, null, null, "usual"])));
}

#[test]
fn a_split_picked_over_while_its_tab_was_asked_never_lays_its_windows_out() {
    let (s, world, _lib) = two_splits(true);
    let out = pick_c(&s);
    let (seen, _held) = pump_holding(&s, &world, out, 0, &mut host_show_held);
    assert_eq!(kinds(&seen), ["ask hostShow"]);
    // (x1 picked meanwhile: C's tab given up.)
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "x1", "windowId": 1 } }));
    let seen = pump(&s, &world, out, &mut |c| match c {
        Command::Engine { op, .. } if op == "setLayout" => panic!("split C laid out after it was picked over"),
        c => usual(c),
    });
    assert!(s.done().iter().any(|l| l == "layout: w1: given up for x1 picked since: nothing moved"), "{:?}", s.done());
    assert!(kinds(&seen).iter().any(|k| k == "engine show" || k == "engine open"), "x1 shown: {:?}", kinds(&seen));
}
