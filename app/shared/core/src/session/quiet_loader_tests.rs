//! The quiet loader (quiet_loader.rs, issue #43): a wait only on a browser bringing an open tab in front is covered by
//! its page's colour, told to the Margin window's page before its loader; every other loader as before, and the page
//! told once when the quiet one's over.

use super::quiet_loader::QUIET_FOR;
use super::requests_tests::{acts, host_show_held, pick, pump, pump_holding, tab_switch_world, usual};
use super::screen::TAB_UNDER_HOLD;
use super::screen_tests::{pick_c, two_splits};
use super::*;

/// The pushes to window 1's page about its quiet loader, and every setShowing, in their order.
fn quiet_and_showing(a: &[Value]) -> Vec<Value> {
    a.iter()
        .filter_map(|v| match v[0].as_str() {
            Some("setShowing") => Some(v.clone()),
            Some("push") => {
                let m: Value = serde_json::from_str(v[2].as_str()?).ok()?;
                (m["type"] == "pageQuiet").then(|| json!(["pageQuiet", v[1], m]))
            }
            _ => None,
        })
        .collect()
}

fn said(item: &str, color: Value) -> Object {
    object(json!({ "tabId": 1, "color": color, "item": item }))
}

#[test]
fn a_tab_switch_in_its_open_window_is_quiet_told_before_its_loader_and_over_after_its_show() {
    let (s, world, _) = tab_switch_world();
    s.core().page_color_said("w1", &said("w1", json!("#1a2b3c")));
    acts(&world);
    let (_, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    assert_eq!(
        quiet_and_showing(&acts(&world)),
        [
            json!(["pageQuiet", 1, { "type": "pageQuiet", "after": QUIET_FOR, "fills": [{ "item": "w1", "color": "#1a2b3c" }] }]),
            json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "quick"]),
        ],
        "its fill first, its page's colour, then its loader (the page's switch grace)"
    );
    // Its copy's answer: its page's colour kept (the newest), the loader gone, then the page told it's over, once.
    let out = s.answer(held[0].0, json!({ "result": { "tabId": 501, "created": false, "color": "#ffffff" } }));
    pump(&s, &world, out, &mut usual);
    assert_eq!(
        quiet_and_showing(&acts(&world)),
        [
            json!(["setShowing", 1, null, null, "usual"]),
            json!(["pageQuiet", 1, { "type": "pageQuiet", "fills": null }])
        ]
    );
    assert_eq!(s.core().page_color("w1").as_deref(), Some("#ffffff"));
}

#[test]
fn an_item_whose_colour_isnt_known_is_quiet_with_none_the_themes_own_then() {
    let (s, world, _) = tab_switch_world();
    acts(&world);
    pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    let a = quiet_and_showing(&acts(&world));
    assert_eq!(a[0][2]["fills"], json!([{ "item": "w1", "color": null }]), "{a:?}");
}

#[test]
fn an_app_and_a_first_open_are_never_quiet() {
    // An app (parked or not): its loader as before.
    let (s, world, _) = tab_switch_world();
    world.hosted.borrow_mut().push("app:com.a".into());
    acts(&world);
    pump(&s, &world, pick(&s, "a1", 1), &mut usual);
    let a = quiet_and_showing(&acts(&world));
    assert!(a.iter().all(|v| v[0] == "setShowing"), "{a:?}");
    // A web item whose profile's window isn't made yet: a window opened, its loader as before.
    let (s, world, _) = tab_switch_world();
    *world.shown.borrow_mut() = Some("app:com.a".into());
    world.hosted.borrow_mut().retain(|h| h != "safari:s-default");
    s.core().edit(Field::SafariWindows, |st| st.safari_windows.clear());
    acts(&world);
    pump(&s, &world, pick(&s, "w1", 1), &mut usual);
    let a = quiet_and_showing(&acts(&world));
    assert_eq!(a[0], json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "usual"]), "{a:?}");
    assert!(a.iter().all(|v| v[0] == "setShowing"), "never told quiet: {a:?}");
}

#[test]
fn an_app_whose_window_is_open_picked_where_nothing_is_hosted_stays_quiet_until_its_there() {
    // (A space with an app on its page, from one showing Settings: covered quiet at the pick, its loader's words for two
    // frames as its show began.)
    let (s, world, _) = tab_switch_world();
    s.core().options.borrow_mut().ready_ahead = true;
    *world.shown.borrow_mut() = None;
    s.core().set_hosting(None);
    world.hosted.borrow_mut().push("app:com.a".into());
    acts(&world);
    pump(&s, &world, pick(&s, "a1", 1), &mut usual);
    let a = quiet_and_showing(&acts(&world));
    let first = a.iter().position(|v| v[0] == "setShowing" && !v[2].is_null()).expect("covered");
    let over = a.iter().position(|v| v[0] == "setShowing" && v[2].is_null()).expect("over");
    let loud = a.iter().position(|v| v[0] == "pageQuiet" && v[2]["fills"].is_null()).expect("told once it's over");
    assert_eq!(a[0][2]["fills"], json!([{ "item": "a1", "color": null }]), "{a:?}");
    assert!(first < over && over < loud, "quiet from the pick to its window: {a:?}");
}

#[test]
fn a_loud_loader_after_a_quiet_one_ends_it_told_once() {
    // (Its copy slow for `slowSay`: its words with the loader, at once, loud.)
    let (s, world, _) = tab_switch_world();
    acts(&world);
    let (_, held) = pump_holding(&s, &world, pick(&s, "w1", 1), 0, &mut host_show_held);
    acts(&world);
    world.slow.borrow_mut().insert("s-default".into(), 3.0);
    world.now.set(3.0);
    s.tick(3.0);
    assert_eq!(
        quiet_and_showing(&acts(&world)),
        [
            json!(["setShowing", 1, "A page", SAFARI_BUNDLE, "slow"]),
            json!(["pageQuiet", 1, { "type": "pageQuiet", "fills": null }]),
        ],
        "the loader set first, then its fill taken away: never a frame of neither"
    );
    world.slow.borrow_mut().clear();
    world.now.set(6.0);
    s.tick(6.0);
    let out = s.answer(held[0].0, json!({ "result": { "tabId": 501, "created": false } }));
    pump(&s, &world, out, &mut usual);
    let a = quiet_and_showing(&acts(&world));
    assert!(a.iter().all(|v| v[0] == "setShowing"), "said once only: {a:?}");
}

#[test]
fn a_slow_tab_under_a_picks_hold_is_covered_quiet_with_each_panes_colour() {
    let (s, world, _lib) = two_splits(true);
    world.holds_screen.set(true);
    s.core().page_color_said("w1", &said("w1", json!("#f0f0f0")));
    acts(&world);
    let (_, held) = pump_holding(&s, &world, pick_c(&s), 50, &mut host_show_held);
    let a = quiet_and_showing(&acts(&world));
    let cover = a.iter().position(|v| v == &json!(["setShowing", 1, "MSU", "com.apple.Safari", "slow"]));
    let fill = a.iter().position(|v| {
        v == &json!(["pageQuiet", 1, { "type": "pageQuiet", "after": QUIET_FOR, "fills": [
            { "item": "w1", "color": "#f0f0f0" },
            { "item": "c1", "color": null },
        ] }])
    });
    assert!(
        matches!((fill, cover), (Some(f), Some(c)) if f < c),
        "after {TAB_UNDER_HOLD} s, the split's panes' colours told, then the page area's loader: {a:?}"
    );
    // Its tab comes: laid out, the loader gone, then the fill.
    let (id, _) = held.into_iter().find(|(_, c)| matches!(c, Command::Ask { kind, .. } if kind == "hostShow")).unwrap();
    let out = s.answer(id, json!({ "result": { "tabId": 7, "color": "#0a0a0a" } }));
    pump(&s, &world, out, &mut super::layouts_tests::laid_out(&[]));
    let a = quiet_and_showing(&acts(&world));
    assert_eq!(
        a[a.len() - 2..],
        [
            json!(["setShowing", 1, null, null, "usual"]),
            json!(["pageQuiet", 1, { "type": "pageQuiet", "fills": null }])
        ],
        "{a:?}"
    );
    assert_eq!(s.core().page_color("w1").as_deref(), Some("#0a0a0a"), "a split's tab's colour kept too");
}

#[test]
fn a_page_colour_is_kept_only_as_rrggbb_the_newest_items_at_most() {
    let (s, _world, _) = tab_switch_world();
    let c = s.core();
    for odd in
        [json!("#FFFFFF"), json!("#fff"), json!("red"), json!("#1234567"), json!("#12345g"), json!(7), Value::Null]
    {
        c.page_color_said("w1", &said("w1", odd.clone()));
        assert_eq!(c.page_color("w1"), None, "{odd}");
    }
    c.page_color_said("w1", &object(json!({ "tabId": 1 })));
    assert_eq!(c.page_color("w1"), None, "none said: none");
    c.page_color_said("w1", &said("w1", json!("#00ff7f")));
    c.page_color_said("w1", &object(json!({ "tabId": 1 })));
    assert_eq!(c.page_color("w1").as_deref(), Some("#00ff7f"), "an answer with none: the one kept stays");
    // (The newest 512: the first said goes first.)
    for n in 0..512 {
        c.page_color_said(&format!("t-{n}"), &said("x", json!("#000000")));
    }
    assert_eq!(c.page_color("w1"), None, "the oldest gone");
    assert_eq!(c.page_color("t-0").as_deref(), Some("#000000"));
    c.page_color_said("t-0", &said("x", json!("#111111")));
    c.page_color_said("t-new", &said("x", json!("#222222")));
    assert_eq!(c.page_color("t-0").as_deref(), Some("#111111"), "said again: the newest");
    assert_eq!(c.page_color("t-1"), None);
}

#[test]
fn a_split_whose_windows_are_all_open_picked_from_margins_own_page_is_held_until_every_pane_is_in() {
    // (The real Mac, 2026-12-20: Settings in the page area, a split of four Safari panes; back to the split, the page
    // area's loader ("Opening …") 120 ms in, then its panes one by one; covered quiet instead, the page area white for
    // 220 ms, no page's colour known. Its windows all open: the screen held, as a split's switch is, Settings kept until
    // every pane is in; no loader, quiet or not.)
    let (s, world, _lib) = two_splits(true);
    world.holds_screen.set(true);
    *world.shown.borrow_mut() = None;
    s.core().set_layout_of(1, None);
    s.core().edit(Field::Shown, |st| st.shown.clear());
    s.core().set_hosting(None);
    acts(&world);
    let out = pick_c(&s);
    let a = acts(&world);
    assert!(a.iter().any(|v| v[0] == "holdScreen"), "held at the pick: {a:?}");
    assert!(!a.iter().any(|v| v[0] == "setPanesCover"), "no pane to open: {a:?}");
    assert!(s.core().holding(1));
    let seen = pump(&s, &world, out, &mut super::layouts_tests::laid_out(&[]));
    let laid = seen.iter().position(|c| matches!(c, Command::Engine { op, .. } if op == "setLayout"));
    let freed = seen.iter().position(|c| matches!(c, Command::Engine { op, .. } if op == "releaseScreen"));
    assert!(matches!((laid, freed), (Some(l), Some(f)) if l < f), "laid out, then let go: {seen:?}");
    assert!(!s.core().holding(1));
    let q = quiet_and_showing(&acts(&world));
    assert!(!q.iter().any(|v| v[0] == "pageQuiet" || v[0] == "setShowing" && v[4] == "slow"), "no cover: {q:?}");
}
