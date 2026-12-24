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
pub(super) fn two_splits(c_hosted: bool) -> (Session, Rc<World>, Rc<TestLibrary>) {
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

pub(super) fn pick_c(s: &Session) -> Out {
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
fn a_split_picked_with_a_window_to_open_covers_its_panes_never_the_page_areas_loader() {
    // (Tirth, 2026-12-01: "When it first loads, it shows one loader with no split view and then loads the split
    // view." Split C's app isn't open: its split drawn at once, each pane its own loader.)
    let (s, world, _lib) = two_splits(false);
    world.holds_screen.set(true);
    acts(&world);
    let out = pick_c(&s);
    let a = acts(&world);
    let cover = json!(["setPanesCover", 1, [["w1", "MSU", "com.apple.Safari", false], ["c1", "C", "com.c", false]]]);
    let (held, covered, drawn) = (at(&a, "holdScreen"), a.iter().position(|v| *v == cover), at(&a, "changed"));
    assert!(
        held.is_some() && held < covered && covered < drawn,
        "held a moment, its panes covered, then its row: {a:?}"
    );
    assert!(named(&a, "setShowing").is_empty(), "never the page area's loader: {a:?}");
    assert!(!s.core().holding(1), "no hold kept for its show: a window to open never holds the screen");
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    let k = kinds(&seen);
    let pos = |what: &str| k.iter().position(|x| x == what);
    assert_eq!(k.iter().filter(|x| *x == "engine releaseScreen").count(), 1, "{k:?}");
    assert!(pos("engine releaseScreen") < pos("engine setLayout"), "let go before any window opens: {k:?}");
    let a = acts(&world);
    assert!(named(&a, "setShowing").iter().all(|v| v[4] != json!("slow")), "never the page area's loader: {a:?}");
    assert_eq!(named(&a, "setPanesCover").last(), Some(&json!(["setPanesCover", 1, []])), "over after its show");
    assert_eq!(s.core().layout_of(1).and_then(|l| l.split).as_deref(), Some("sc"));
    assert!(
        s.done().iter().any(|l| l
            == "w1: picked in Margin's window 1: its split drawn at once, each pane its own loader until its window is in"),
        "{:?}",
        s.done()
    );
}

#[test]
fn one_item_picked_with_a_window_to_open_keeps_the_page_areas_loader() {
    // (Single items keep today's cover: the page area's one loader at once, gone after.)
    let (s, world, lib) = two_splits(true);
    item(&lib, "y1", json!({ "target": { "kind": "app", "bundleId": "com.y", "name": "Y" } }));
    world.holds_screen.set(true);
    acts(&world);
    let out = s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "y1", "windowId": 1 } }));
    let a = acts(&world);
    assert_eq!(at(&a, "holdScreen"), None, "a window to open: never held");
    assert!(a.contains(&json!(["setShowing", 1, "Y", "com.y", "slow"])), "its loader at once: {a:?}");
    assert!(named(&a, "setPanesCover").is_empty());
    let _ = pump(&s, &world, out, &mut laid_out(&[]));
    assert_eq!(
        named(&acts(&world), "setShowing").last(),
        Some(&json!(["setShowing", 1, null, null, "usual"])),
        "gone after"
    );
}

#[test]
fn a_split_picked_from_the_launcher_covers_its_panes_with_no_hold() {
    // (Nothing hosted there yet: a first open after Margin's launch. No hold to take; the split drawn once hosting.)
    let (s, world, _lib) = two_splits(false);
    world.holds_screen.set(true);
    *world.shown.borrow_mut() = None;
    s.core().set_layout_of(1, None);
    s.core().edit(Field::Shown, |st| st.shown.clear());
    s.core().set_hosting(None);
    acts(&world);
    let out = pick_c(&s);
    let a = acts(&world);
    assert_eq!(at(&a, "holdScreen"), None, "{a:?}");
    assert_eq!(named(&a, "setPanesCover").len(), 1, "{a:?}");
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    assert!(!kinds(&seen).contains(&"engine releaseScreen".to_string()));
    assert_eq!(named(&acts(&world), "setPanesCover").last(), Some(&json!(["setPanesCover", 1, []])));
}

#[test]
fn a_newer_pick_ends_a_panes_cover_its_own_way() {
    // (Split C picked, its app to open, then X alone (its window there) before C's show: X's hold ends C's cover at
    // once; the page area never kept covered for a split no longer picked.)
    let (s, world, _lib) = two_splits(false);
    world.holds_screen.set(true);
    let first = pick_c(&s);
    acts(&world);
    let second =
        s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": "x1", "windowId": 1 } }));
    let a = acts(&world);
    let (over, held) = (a.iter().position(|v| *v == json!(["setPanesCover", 1, []])), at(&a, "holdScreen"));
    assert!(over.is_some() && held.is_some(), "{a:?}");
    let _ = pump(&s, &world, first, &mut laid_out(&[]));
    let _ = pump(&s, &world, second, &mut laid_out(&[]));
    assert!(named(&acts(&world), "setPanesCover").is_empty(), "nothing covered again");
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

// ---- a row's close (screen.rs `close_hold`, fix/close-next-hold): the next item decided as a pick, before its row goes ----

/// x1 (an app, window mode or not) shown alone in window 1, split C (a Safari page | an app) and split B in the library,
/// every window there already but C's app's (`c_hosted`). Tirth's screen, 2026-12-01 01:49:35: Calculator shown alone,
/// closed from its row, the library's next a split of hosted windows.
fn x_shown(c_hosted: bool) -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = two_splits(c_hosted);
    *world.shown.borrow_mut() = Some("app:com.x".into());
    s.core().set_layout_of(1, None);
    s.core().edit(Field::Open, |st| {
        st.open.insert("x1".into(), OpenItem { host: "app:com.x".into(), profile: None });
    });
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "x1".into()));
    (s, world, lib)
}

fn close_x(s: &Session, next: Value) -> Out {
    s.input(&json!({ "type": "library", "request": {
        "type": "closeTab", "item": "x1", "next": next,
        "target": { "kind": "app", "bundleId": "com.x", "name": "X" },
    } }))
}

#[test]
fn a_close_whose_next_is_a_split_of_hosted_windows_holds_the_screen_from_before_its_row_goes_until_its_show() {
    let (s, world, _lib) = x_shown(true);
    world.holds_screen.set(true);
    acts(&world);
    let out = close_x(&s, json!("w1"));
    let a = acts(&world);
    assert!(at(&a, "holdScreen").is_some(), "held at the close's request, before anything of it runs: {a:?}");
    assert!(named(&a, "setShowing").is_empty(), "not covered: every window there");
    assert!(s.core().holding(1));
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    let k = kinds(&seen);
    let pos = |what: &str| k.iter().position(|x| x == what);
    assert!(pos("engine close") < pos("ask hostShow"), "the close's hide, then the next show: {k:?}");
    assert!(pos("ask hostShow") < pos("engine setLayout"), "its Safari tab shown before the windows move: {k:?}");
    assert_eq!(k.last().map(String::as_str), Some("engine releaseScreen"), "let go after the next show: {k:?}");
    assert_eq!(k.iter().filter(|x| *x == "engine releaseScreen").count(), 1);
    assert!(!s.core().holding(1));
    assert_eq!(s.core().layout_of(1).and_then(|l| l.split).as_deref(), Some("sc"));
    assert!(s.done().iter().any(|l| l == "x1: closed in Margin's window 1: the screen held until w1's show"));
}

#[test]
fn a_close_whose_next_is_one_hosted_item_holds_it_too_the_hide_and_the_show_one_change() {
    // (A pick of one item for another is its own switch; a close's hide takes its window out of the page area first:
    // a change by itself.)
    let (s, world, _lib) = x_shown(true);
    world.holds_screen.set(true);
    acts(&world);
    let out = close_x(&s, json!("r1"));
    assert!(at(&acts(&world), "holdScreen").is_some());
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    let k = kinds(&seen);
    assert_eq!(k.first().map(String::as_str), Some("engine close"), "{k:?}");
    assert_eq!(k.last().map(String::as_str), Some("engine releaseScreen"), "{k:?}");
}

#[test]
fn a_close_whose_next_is_a_split_with_a_window_to_open_covers_its_panes() {
    let (s, world, _lib) = x_shown(false);
    world.holds_screen.set(true);
    acts(&world);
    let out = close_x(&s, json!("w1"));
    let a = acts(&world);
    assert!(named(&a, "setShowing").is_empty(), "never the page area's loader: {a:?}");
    assert_eq!(named(&a, "setPanesCover").len(), 1, "{a:?}");
    assert!(!s.core().holding(1), "a window to open: no hold kept for its show");
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    assert_eq!(kinds(&seen).iter().filter(|x| *x == "engine releaseScreen").count(), 1, "the moment's hold let go");
    assert_eq!(named(&acts(&world), "setPanesCover").last(), Some(&json!(["setPanesCover", 1, []])), "over after");
    assert!(
        s.done()
            .iter()
            .any(|l| l == "x1: closed in Margin's window 1: w1's split drawn at once, each pane its own loader")
    );
}

#[test]
fn a_close_whose_next_is_another_item_of_the_app_it_closes_is_covered() {
    // (Its host goes with the close: the next one's window is opened again, never counted on.)
    let (s, world, lib) = x_shown(true);
    item(&lib, "x2", json!({ "target": { "kind": "app", "bundleId": "com.x", "name": "X" } }));
    world.holds_screen.set(true);
    acts(&world);
    let _ = close_x(&s, json!("x2"));
    let a = acts(&world);
    assert_eq!(at(&a, "holdScreen"), None, "{a:?}");
    assert!(named(&a, "setShowing").iter().any(|v| v[4] == json!("slow")), "{a:?}");
}

#[test]
fn a_close_with_no_hosted_next_leaves_the_screen_to_its_hide() {
    // (None, or Margin's own page: the hole closed at the hide is what's seen, then the page's own.)
    for next in [json!(null), json!("p1")] {
        let (s, world, lib) = x_shown(true);
        item(&lib, "p1", json!({ "target": { "kind": "margin", "page": "settings" } }));
        world.holds_screen.set(true);
        acts(&world);
        let _ = close_x(&s, next.clone());
        let a = acts(&world);
        assert_eq!(at(&a, "holdScreen"), None, "{next}: {a:?}");
        assert!(named(&a, "setShowing").is_empty(), "{next}: {a:?}");
    }
}

#[test]
fn a_close_of_a_pane_not_focused_holds_the_split_shown_again_without_it() {
    // (Split B: r1 focused, m1 a pane; m1's row closed: the window shows r1 again, alone, the library's split gone.)
    let (s, world, lib) = two_splits(true);
    lib.put("splits", "sb", json!({ "panes": ["r1"] }));
    world.holds_screen.set(true);
    acts(&world);
    let out = s.input(&json!({ "type": "library", "request": {
        "type": "closeTab", "item": "m1", "next": "x1",
        "target": { "kind": "app", "bundleId": "com.m", "name": "Music" },
    } }));
    assert!(at(&acts(&world), "holdScreen").is_some(), "held: its split laid out again");
    let seen = pump(&s, &world, out, &mut laid_out(&[]));
    let k = kinds(&seen);
    assert_eq!(k.last().map(String::as_str), Some("engine releaseScreen"), "{k:?}");
    assert!(!s.core().holding(1));
}

// ---- the same split, another layout (screen.rs `PickFacts::relaid`) ----

#[test]
fn a_split_edited_in_place_or_left_by_its_item_holds_the_screen_its_pane_focused_does_not() {
    // (`panes`: split B's in the library after the edit, committed before its request reaches the session.)
    let pick = |panes: Value, req: Value| {
        let (s, world, lib) = two_splits(true);
        lib.put("splits", "sb", json!({ "panes": panes }));
        world.holds_screen.set(true);
        acts(&world);
        let out = s.input(&json!({ "type": "library", "request": req }));
        let held = at(&acts(&world), "holdScreen").is_some();
        let seen = pump(&s, &world, out, &mut laid_out(&[]));
        (held, kinds(&seen), s)
    };
    // Swapped (a showSplit with no item): held, let go after.
    let (held, k, s) = pick(json!(["m1", "r1"]), json!({ "type": "showSplit", "splitId": "sb", "windowId": 1 }));
    assert!(held, "an edit of its arrangement");
    assert_eq!(k.last().map(String::as_str), Some("engine releaseScreen"), "{k:?}");
    assert!(!s.core().holding(1));
    // Its other pane focused, the same panes: nothing.
    let (held, ..) =
        pick(json!(["r1", "m1"]), json!({ "type": "showSplit", "splitId": "sb", "item": "m1", "windowId": 1 }));
    assert!(!held, "the same layout");
    // A pane added (the same split): held.
    let (held, ..) =
        pick(json!(["r1", "m1", "x1"]), json!({ "type": "showSplit", "splitId": "sb", "item": "x1", "windowId": 1 }));
    assert!(held, "a pane added");
    // The item shown taken out of its split (breakOutSplit's activateTab, the split gone with one pane left): held.
    let (held, ..) = pick(json!(["m1"]), json!({ "type": "activateTab", "item": "r1", "windowId": 1 }));
    assert!(held, "one item while a split is laid out");
}

#[test]
fn a_pane_kept_unopened_counts_as_laid_out_its_split_focused_again_is_the_same_layout() {
    // (Split B with x1 kept in it unopened, its box saying so with Try Again: r1 | m1 laid out.)
    let (s, world, lib) = two_splits(true);
    lib.put("splits", "sb", json!({ "panes": ["r1", "m1", "x1"] }));
    s.core().set_unopened(1, "sb", vec!["x1".into()]);
    world.holds_screen.set(true);
    acts(&world);
    let _ = s.input(
        &json!({ "type": "library", "request": { "type": "showSplit", "splitId": "sb", "item": "m1", "windowId": 1 } }),
    );
    assert_eq!(at(&acts(&world), "holdScreen"), None, "the same panes laid out");
    assert!(!s.core().pick_facts(1, "m1", false).relaid);
    assert!(s.core().pick_facts(1, "m1", true).relaid, "an edit of its arrangement still is");
    world.no_boxes.set(true);
    assert!(s.core().pick_facts(1, "m1", false).relaid, "no box to say so (Windows): laid out again, loaders in it");
}

#[test]
fn a_safari_page_closed_alone_its_window_staying_is_one_item_for_another_as_a_pick() {
    let (s, world, lib) = two_splits(true);
    item(
        &lib,
        "w2",
        json!({ "target": { "kind": "web", "browser": "safari", "profile": "s-default" }, "url": "https://b/", "title": "B" }),
    );
    lib.put("splits", "sc", json!({ "panes": ["c1"] }));
    *world.shown.borrow_mut() = Some("safari:s-default".into());
    s.core().set_layout_of(1, None);
    s.core().edit(Field::Open, |st| {
        st.open.insert("w1".into(), OpenItem { host: "safari:s-default".into(), profile: Some("s-default".into()) });
    });
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "w1".into()));
    world.holds_screen.set(true);
    acts(&world);
    let _ = s.input(&json!({ "type": "library", "request": {
        "type": "closeTab", "item": "w1", "next": "w2",
        "target": { "kind": "web", "browser": "safari", "profile": "s-default" },
    } }));
    let a = acts(&world);
    assert_eq!(at(&a, "holdScreen"), None, "{a:?}");
    assert!(named(&a, "setShowing").is_empty(), "{a:?}");
}
