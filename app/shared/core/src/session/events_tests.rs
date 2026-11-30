//! The hosting engine's events (events.rs) through the session: what a host gone, parked or revealed means for the
//! session's state, and a profile's pane window given back (moved from the Mac's HostedSession.swift, 2026-11-30).

use super::requests_tests::{acts, kinds, named, pump, usual};
use super::*;

fn event(s: &Session, world: &World, kind: &str, host: &str) -> Vec<Command> {
    let out = s.input(&json!({ "type": "hostEvent", "kind": kind, "host": host }));
    pump(s, world, out, &mut usual)
}

#[test]
fn a_host_gone_its_items_have_no_page_its_profiles_windows_and_panes_go_and_hosting_is_settled() {
    let (s, world, _lib) = session();
    world.profiles.borrow_mut().push("p".into());
    set(
        &s,
        json!({ "hostingWindow": { "put": [[1]] }, "shown": { "put": [[1, "a"]] },
                "open": { "put": [["a", "safari:p", "p"], ["b", "safari:p#pane1", "p"], ["c", "app:com.x", null]] },
                "safariWindows": { "put": [["p", "main", 90], ["p", "pane1", 92]] },
                "safariTabs": { "put": [["a", 500], ["b", 600]] } }),
    );
    world.hosted.borrow_mut().push("safari:p#pane1".into());
    acts(&world);
    for kind in ["quitByUser", "windowClosed", "closed"] {
        assert!(events::KINDS.contains(&kind));
    }
    let seen = event(&s, &world, "closed", "safari:p");
    let st = |f: &dyn Fn(&state::State) -> bool| s.core().read(|x| f(x));
    assert!(st(&|x| !x.open.contains_key("a") && !x.safari_tabs.contains_key("a")), "its item: no page, no tab");
    assert!(st(&|x| x.shown.get(&1).is_none()), "nothing shown in its window");
    assert!(st(&|x| x.open.contains_key("c")), "another host's item kept");
    assert!(st(&|x| x.safari_windows.is_empty()), "its main window forgotten, its pane window closed with it");
    assert!(st(&|x| !x.open.contains_key("b") && !x.safari_tabs.contains_key("b")), "the pane's item: no page either");
    assert!(kinds(&seen).contains(&"engine close".to_string()), "the pane's host closed: {:?}", kinds(&seen));
    assert!(
        s.done().iter().any(|l| l == "Safari window of p's pane1: closed with its profile's main window"),
        "{:?}",
        s.done()
    );
    assert!(!named(&acts(&world), "changed").is_empty(), "drawn again");
}

#[test]
fn a_host_parked_with_nothing_in_its_place_keeps_its_items_page_none_shown() {
    let (s, world, _lib) = session();
    set(&s, json!({ "shown": { "put": [[1, "a"]] }, "open": { "put": [["a", "app:com.x", null]] } }));
    event(&s, &world, "unshown", "app:com.x");
    assert!(s.core().read(|x| x.shown.get(&1).is_none() && x.open.contains_key("a")));
}

#[test]
fn a_host_revealed_mid_show_takes_its_name_off_the_page_card_and_nothing_else() {
    let (s, world, _lib) = session();
    set(&s, json!({ "hostingWindow": { "put": [[1]] }, "showing": { "put": [["app:com.x", "a"]] } }));
    acts(&world);
    event(&s, &world, "revealed", "app:com.x");
    let a = acts(&world);
    assert_eq!(named(&a, "setShowing"), [json!(["setShowing", 1, null, null, "usual"])], "{a:?}");
    assert!(named(&a, "changed").is_empty(), "nothing else drawn");
    // Not being shown: nothing.
    event(&s, &world, "revealed", "app:com.y");
    assert!(named(&acts(&world), "setShowing").is_empty());
}

#[test]
fn the_engines_other_events_are_its_own() {
    let (s, world, _lib) = session();
    set(&s, json!({ "shown": { "put": [[1, "a"]] }, "open": { "put": [["a", "app:com.x", null]] } }));
    acts(&world);
    for kind in ["opened", "shown", "failed", "promoted", "nonsense"] {
        event(&s, &world, kind, "app:com.x");
    }
    assert!(s.core().read(|x| x.shown.get(&1).is_some()));
    assert!(named(&acts(&world), "changed").is_empty());
}

#[test]
fn a_pane_window_in_a_layout_again_is_kept_and_given_back_once_its_not() {
    let (s, world, _lib) = session();
    world.profiles.borrow_mut().push("p".into());
    let layout = json!({ "layouts": { "put": [[1, "a", null, [["b", "pane", [0, 0, 10, 10]]], "a", null]] } });
    set(
        &s,
        json!({ "open": { "put": [["b", "safari:p#pane1", "p"]] }, "safariWindows": { "put": [["p", "pane1", 92]] } }),
    );
    set(&s, layout);
    assert!(s.core().read(|x| !x.layouts.is_empty()), "the layout in place");
    let pane = ("p".to_string(), crate::hosted_browser::Role::Pane(1));
    let close = || {
        let out = s.input(&json!({ "type": "closePaneWindow", "profile": "p", "role": "pane1" }));
        pump(&s, &world, out, &mut usual)
    };
    close();
    assert!(s.core().read(|x| x.safari_windows.contains_key(&pane) && x.open.contains_key("b")), "in a layout: kept");
    s.core().set_layout_of(1, None);
    close();
    assert!(
        s.core().read(|x| !x.safari_windows.contains_key(&pane) && !x.open.contains_key("b")),
        "no longer: given back"
    );
    // Not a pane's role: refused, nothing closed.
    set(&s, json!({ "safariWindows": { "put": [["p", "main", 90]] } }));
    let n = s.done().len();
    let refused = s.input(&json!({ "type": "closePaneWindow", "profile": "p", "role": "main" }));
    pump(&s, &world, refused, &mut usual);
    assert!(s.core().read(|x| x.safari_windows.contains_key(&("p".into(), crate::hosted_browser::Role::Main))));
    assert!(s.done()[n..].iter().all(|l| !l.contains("closed")), "{:?}", &s.done()[n..]);
}
