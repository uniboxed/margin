//! What a Margin window says when an item can't be shown (failed.rs, outside.rs, events.rs): through the re-entrant test
//! adapter, a pick that ends with nothing shown has its card with why, its button asks for it again, and nothing is left
//! of either once something is shown.

use super::requests_tests::{acts, item, kinds, named, pump, pump_holding, tab_switch_world, usual};
use super::*;
use crate::session::outside::SafariRun;

const NOTES: &str = "com.apple.Notes";

fn app(lib: &TestLibrary, id: &str, bundle: &str, name: &str) {
    item(lib, id, json!({ "target": { "kind": "app", "bundleId": bundle, "name": name }, "title": name }));
}

fn page(lib: &TestLibrary, id: &str, browser: &str, title: &str) {
    item(lib, id, json!({ "target": { "kind": "web", "browser": browser }, "url": "https://a/", "title": title }));
}

fn pick(s: &Session, id: &str) -> Out {
    s.input(&json!({ "type": "library", "request": { "type": "activateTab", "item": id, "windowId": 1 } }))
}

fn ui(s: &Session, kind: &str, payload: Value) -> Out {
    let mut p = object(payload);
    p.insert("windowId".into(), json!(1));
    s.input(&json!({ "type": "ui", "kind": kind, "payload": p }))
}

fn failed(world: &World) -> Vec<Value> {
    named(&acts(world), "setFailed")
}

/// The Mac's browsers, each page of all but Safari's a window of its own.
fn browsers(s: &Session) {
    let own = ["chrome", "edge", "brave", "firefox"];
    let all: Vec<&str> = std::iter::once("safari").chain(own).collect();
    let options = json!({ "browsers": all, "itemWindows": own, "itemWindowType": "popup", "anyBrowserProfile": true });
    assert_eq!(s.input(&json!({ "type": "options", "options": options })).error, None);
}

#[test]
fn an_app_that_cant_be_opened_has_its_card_with_why_and_try_again_shows_it() {
    for (step, why) in
        [("launch", json!("start")), ("ended", json!("ended")), ("window", json!("window")), ("place", Value::Null)]
    {
        let (s, world, lib) = session();
        world.names.borrow_mut().insert(NOTES.into(), "Notes".into());
        app(&lib, "n", NOTES, "Notes");
        let fails = Cell::new(true);
        let mut answers = |c: &Command| match c {
            Command::Engine { op, .. } if op == "open" && fails.get() => json!({ "failed": step, "why": "words" }),
            c => usual(c),
        };
        pump(&s, &world, pick(&s, "n"), &mut answers);
        assert_eq!(failed(&world), [json!(["setFailed", 1, "Notes", NOTES, why])], "{step}");
        let front = s.live_plan(None, &mut |_| true).map(|(_, r)| r.into_iter().filter(|r| r.active).count());
        assert_eq!((s.core().card_item(1).as_deref(), front), (Some("n"), Some(1)), "its row the one in front");
        assert_eq!((s.core().requested_in(1), s.core().hosting()), (None, None), "nothing on its way any more");
        // Try Again, failing again: the card gone while it's asked for, then back; and shown at last: gone for good.
        pump(&s, &world, ui(&s, "failed.retry", json!({})), &mut answers);
        let cards: Vec<Value> = failed(&world).iter().map(|c| c[2].clone()).collect();
        assert_eq!(cards, [Value::Null, json!("Notes")], "{step}");
        fails.set(false);
        pump(&s, &world, ui(&s, "failed.retry", json!({})), &mut answers);
        assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
        assert_eq!((s.core().card_item(1), failed(&world).len()), (None, 1), "{:?}", s.done());
    }
}

// A favorite's or a pin's first open makes its item, which nothing had asked for by its id: its card all the same.
#[test]
fn an_app_opened_by_its_favorite_or_pin_that_cant_be_shown_has_its_card() {
    for (kind, id) in [("openFavorite", "favoriteId"), ("openPin", "pinId")] {
        let (s, world, lib) = session();
        lib.put("spaces", "s1", json!({ "name": "Home", "order": 0 }));
        lib.put("windows", "1", json!({ "spaceId": "s1" }));
        let mut r = object(json!({ "type": kind, "windowId": 1, "url": "app://com.apple.Notes", "spaceId": "s1" }));
        r.insert("target".into(), json!({ "kind": "app", "bundleId": NOTES, "name": "Notes" }));
        r.insert(id.into(), json!("f1"));
        pump(&s, &world, s.input(&json!({ "type": "library", "request": r })), &mut |c| match c {
            Command::Engine { op, .. } if op == "open" => json!({ "failed": "window", "why": "showed no window" }),
            c => usual(c),
        });
        let cards = failed(&world);
        assert_eq!(cards.last().map(|c| c[4].clone()), Some(json!("window")), "{kind}: {cards:?} {:?}", s.done());
        assert_eq!(s.core().requested_in(1), None, "{kind}: nothing left on its way");
    }
}

#[test]
fn a_card_goes_for_another_pick_a_closed_row_and_a_closed_window() {
    let fails = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" && args["target"]["bundle"] == json!(NOTES) => {
            json!({ "failed": "window", "why": "showed no window" })
        }
        c => usual(c),
    };
    for how in ["picked", "closed", "window"] {
        let (s, world, lib) = session();
        app(&lib, "n", NOTES, "Notes");
        app(&lib, "m", "com.apple.Maps", "Maps");
        pump(&s, &world, pick(&s, "n"), &mut { fails });
        assert_eq!(s.core().card_item(1).as_deref(), Some("n"));
        let out = match how {
            "picked" => pick(&s, "m"),
            "closed" => s.input(&json!({ "type": "library", "request": { "type": "closeTab", "item": "n", "next": null, "windowId": 1 } })),
            _ => s.input(&json!({ "type": "windowClosed", "window": 1 })),
        };
        pump(&s, &world, out, &mut { fails });
        assert_eq!(s.core().card_item(1), None, "{how}");
    }
}

// ⌘W over a card: its item's row is the one highlighted; the tab shown before it, put away under it, isn't the one to close.
#[test]
fn close_tab_over_a_card_closes_its_item() {
    let (s, world, lib) = session();
    app(&lib, "n", NOTES, "Notes");
    app(&lib, "m", "com.apple.Maps", "Maps");
    pump(&s, &world, pick(&s, "m"), &mut usual);
    pump(&s, &world, pick(&s, "n"), &mut |c| match c {
        Command::Engine { op, .. } if op == "open" => json!({ "failed": "window", "why": "showed no window" }),
        c => usual(c),
    });
    assert_eq!((s.core().card_item(1).as_deref(), s.core().requested_in(1)), (Some("n"), None));
    assert_eq!(ui(&s, "closeTab", json!({})).reply.unwrap()["payload"]["tabId"], "n");
}

#[test]
fn a_pick_given_up_for_another_or_as_margin_quits_never_has_a_card() {
    let (s, world, lib) = session();
    app(&lib, "n", NOTES, "Notes");
    app(&lib, "m", "com.apple.Maps", "Maps");
    // (Superseded by the engine's own word with nothing else picked: its row closed meanwhile, Margin on its way out.)
    pump(&s, &world, pick(&s, "n"), &mut |c| match c {
        Command::Engine { op, .. } if op == "open" => json!({ "failed": "superseded", "why": "given up" }),
        c => usual(c),
    });
    assert!(failed(&world).is_empty(), "{:?}", s.done());
    let (_, held) = pump_holding(&s, &world, pick(&s, "n"), 10, &mut |c| match c {
        Command::Engine { op, args } if op == "open" && args["target"]["bundle"] == json!(NOTES) => None,
        c => Some(usual(c)),
    });
    pump(&s, &world, pick(&s, "m"), &mut usual);
    pump(&s, &world, s.answer(held[0].0, json!({ "failed": "window", "why": "showed no window" })), &mut usual);
    assert!(failed(&world).is_empty(), "{:?}", s.done());
    assert_eq!(s.core().shown_in(1).as_deref(), Some("m"));
}

#[test]
fn a_page_whose_row_is_closed_as_it_opens_puts_nothing_away() {
    let (s, world, lib) = tab_switch_world();
    pump(&s, &world, pick(&s, "a1"), &mut usual);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("a1"));
    let (_, held) = pump_holding(&s, &world, pick(&s, "w1"), 10, &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostShow" => None,
        c => Some(usual(c)),
    });
    lib.delete("tabs", "w1");
    let out = s.answer(held[0].0, json!({ "result": { "tabId": 501, "created": false } }));
    let seen = pump(&s, &world, out, &mut usual);
    // (The tab its copy has for it goes, no row left to reach it by.)
    assert!(kinds(&seen) == ["ask hostClose"] && failed(&world).is_empty(), "{:?} {:?}", kinds(&seen), s.done());
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().hosting()), (Some("a1"), Some(1)), "the app stays");
}

#[test]
fn the_item_shown_before_is_put_away_for_the_card_and_margins_own_page_too() {
    let (s, world, lib) = session();
    app(&lib, "n", NOTES, "Notes");
    app(&lib, "m", "com.apple.Maps", "Maps");
    let mut answers = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" && args["target"]["bundle"] == json!(NOTES) => {
            json!({ "failed": "place", "why": "it didn't move" })
        }
        c => usual(c),
    };
    pump(&s, &world, pick(&s, "m"), &mut answers);
    let seen = pump(&s, &world, pick(&s, "n"), &mut answers);
    assert_eq!(kinds(&seen), ["engine open", "engine parkShown"]);
    assert_eq!((s.core().shown_in(1), s.core().card_item(1).as_deref()), (None, Some("n")), "the one picked in front");
    // Settings there: it goes for the card, which would lie under it.
    s.core().edit(Field::MarginPages, |st| st.margin_pages.insert(1, "settings".into()));
    pump(&s, &world, pick(&s, "n"), &mut answers);
    assert_eq!(named(&acts(&world), "setMarginPage").last(), Some(&json!(["setMarginPage", 1, null])));
}

#[test]
fn whats_in_the_way_put_right_the_window_in_front_shows_its_item_by_itself() {
    for (step, why) in [("accessibility", "accessibility"), ("protection", "protection"), ("extensionOff", "off")] {
        let (s, world, lib) = session();
        app(&lib, "n", NOTES, "Notes");
        let fails = Cell::new(true);
        let mut answers = |c: &Command| match c {
            Command::Engine { op, .. } if op == "open" && fails.get() => json!({ "failed": step, "why": "words" }),
            c => usual(c),
        };
        pump(&s, &world, pick(&s, "n"), &mut answers);
        assert_eq!(failed(&world), [json!(["setFailed", 1, "Notes", NOTES, why])]);
        fails.set(false);
        assert!(
            pump(&s, &world, ui(&s, "failed.over", json!({ "why": "quit" })), &mut answers).is_empty(),
            "another's"
        );
        pump(&s, &world, ui(&s, "failed.over", json!({ "why": why })), &mut answers);
        assert_eq!(s.core().shown_in(1).as_deref(), Some("n"), "{step}");
    }
}

#[test]
fn a_browser_not_there_for_margin_says_why_on_the_pages_card_behind_a_loader_till_then() {
    for (why, said) in
        [("start", "start"), ("silent", "silent"), ("missing", "missing"), ("off", "off"), ("profile", "profile")]
    {
        let (s, world, lib) = session();
        browsers(&s);
        page(&lib, "c", "chrome", "Docs");
        let mut wait = |c: &Command| match c {
            Command::Waker { op, .. } if op == "ensureLinked" => None,
            c => Some(usual(c)),
        };
        let (_, held) = pump_holding(&s, &world, pick(&s, "c"), 10, &mut wait);
        let a = acts(&world);
        assert_eq!(named(&a, "setHosting"), [json!(["setHosting", 1, true])], "its loader is drawn while it hosts");
        assert_eq!(named(&a, "setShowing"), [json!(["setShowing", 1, "Docs", "com.google.Chrome", "usual"])]);
        pump_holding(&s, &world, s.answer(held[0].0, json!({ "linked": false, "why": why })), 10, &mut wait);
        let a = acts(&world);
        assert_eq!(named(&a, "setFailed"), [json!(["setFailed", 1, "Docs", "com.google.Chrome", said])], "{why}");
        assert!(named(&a, "push").is_empty(), "no notice beside it: {a:?}");
        assert_eq!(named(&a, "setHosting"), [json!(["setHosting", 1, false])], "its loader gone with it");
        assert_eq!((s.core().shown_in(1), s.core().hosting()), (None, None));
    }
}

#[test]
fn a_page_its_browser_wont_show_has_its_card() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    page(&lib, "w", "safari", "Docs");
    pump(&s, &world, pick(&s, "w"), &mut |c| match c {
        Command::Engine { op, .. } if op == "open" => {
            s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
            json!({ "shown": "safari:s-default", "placed": true })
        }
        Command::Ask { kind, .. } if kind == "hostShow" => json!({ "error": "refused" }),
        c => usual(c),
    });
    assert_eq!(
        failed(&world).last(),
        Some(&json!(["setFailed", 1, "Docs", "com.apple.Safari", "silent"])),
        "{:?}",
        s.done()
    );
}

// ---- a browser of the person's own, open outside Margin ----

#[test]
fn a_safari_the_person_opened_gets_the_same_card_as_any_browser_and_is_left_alone() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    let theirs = SafariRun { pid: 77, hosting: false, hosted: false };
    world.safari_run.set(Some(theirs));
    page(&lib, "w", "safari", "Docs");
    app(&lib, "n", NOTES, "Notes");
    let mut answers = |c: &Command| match c {
        Command::Engine { op, args } if op == "open" && args["target"]["kind"] == json!("safari") => {
            s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
            json!({ "shown": "safari:s-default", "placed": true })
        }
        c => usual(c),
    };
    let seen = pump(&s, &world, pick(&s, "w"), &mut answers);
    assert!(seen.is_empty(), "nothing hosted, quit or asked of its copy: {:?}", kinds(&seen));
    let a = acts(&world);
    assert_eq!(named(&a, "setOutside"), [json!(["setOutside", 1, "Safari", "com.apple.Safari", null])]);
    assert!(named(&a, "push").is_empty(), "no notice beside it");
    // Asked to quit: what that waits for on the card, kept by the card of the next page picked; asked no more: as it was.
    for (told, why) in [(json!("quitting"), json!("quitting")), (json!("asking"), json!("asking"))] {
        ui(&s, "outside.quitting", json!({ "browser": "safari", "why": told }));
        assert_eq!(named(&acts(&world), "setOutside"), [json!(["setOutside", 1, "Safari", "com.apple.Safari", why])]);
    }
    ui(&s, "outside.quitting", json!({ "browser": "chrome", "why": "quitting" }));
    assert!(named(&acts(&world), "setOutside").is_empty(), "another browser's");
    // Another item picked meanwhile: shown, that card gone; the browser gone later: nothing of it comes up over that.
    pump(&s, &world, pick(&s, "n"), &mut answers);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().card_item(1)), (Some("n"), None));
    world.safari_run.set(None);
    assert!(pump(&s, &world, ui(&s, "outside.gone", json!({ "browser": "safari" })), &mut answers).is_empty());
    assert_eq!(s.core().shown_in(1).as_deref(), Some("n"));
    // The next page of it: Margin's own Safari now, nothing asked.
    pump(&s, &world, pick(&s, "w"), &mut answers);
    assert_eq!(s.core().shown_in(1).as_deref(), Some("w"), "{:?}", s.done());
    // One Margin started, or hosts: never a card.
    for run in [SafariRun { hosting: true, ..theirs }, SafariRun { hosted: true, ..theirs }] {
        world.safari_run.set(Some(run));
        pump(&s, &world, pick(&s, "n"), &mut answers);
        pump(&s, &world, pick(&s, "w"), &mut answers);
        assert_eq!((s.core().shown_in(1).as_deref(), s.core().card_item(1)), (Some("w"), None), "{run:?}");
    }
}

#[test]
fn the_page_comes_by_itself_once_the_safari_in_its_way_has_quit() {
    let (s, world, lib) = session();
    world.profiles.borrow_mut().push("s-default".into());
    world.safari_run.set(Some(SafariRun { pid: 77, hosting: false, hosted: false }));
    page(&lib, "w", "safari", "Docs");
    let mut answers = |c: &Command| match c {
        Command::Engine { op, .. } if op == "open" => {
            s.core().edit(Field::SafariWindows, |st| st.safari_windows.insert(("s-default".into(), Role::Main), 90));
            json!({ "shown": "safari:s-default", "placed": true })
        }
        c => usual(c),
    };
    pump(&s, &world, pick(&s, "w"), &mut answers);
    ui(&s, "outside.quitting", json!({ "browser": "safari", "why": "asking" }));
    world.safari_run.set(None);
    pump(&s, &world, ui(&s, "outside.gone", json!({ "browser": "safari" })), &mut answers);
    assert_eq!((s.core().shown_in(1).as_deref(), s.core().card_item(1)), (Some("w"), None), "{:?}", s.done());
    assert!(s.core().outside_whys.borrow().is_empty(), "nothing of that quit kept for the next one");
}

// ---- a browser that ends with its page shown ----

#[test]
fn a_browser_that_quits_under_its_page_says_so_and_an_app_its_row_rests() {
    let (s, world, lib) = session();
    app(&lib, "n", NOTES, "Notes");
    page(&lib, "w", "safari", "Docs");
    let gone =
        |s: &Session, kind: &str, host: &str| s.input(&json!({ "type": "hostEvent", "kind": kind, "host": host }));
    let open = |item: &str, host: &str, profile: Option<&str>| {
        let o = OpenItem { host: host.into(), profile: profile.map(str::to_string) };
        s.core().edit(Field::Open, |st| st.open.insert(item.into(), o));
        s.core().edit(Field::Shown, |st| st.shown.insert(1, item.into()));
        *world.shown.borrow_mut() = None; // (gone from the engine by the time it says so)
    };
    open("w", "safari:s-default", Some("s-default"));
    pump(&s, &world, gone(&s, "quitByUser", "safari:s-default"), &mut usual);
    assert_eq!(failed(&world), [json!(["setFailed", 1, "Docs", "com.apple.Safari", "quit"])]);
    s.core().clear_failed(1);
    acts(&world);
    // Its window closed, by the person or by Margin: no word, as before. Nor an app's own end.
    open("w", "safari:s-default", Some("s-default"));
    pump(&s, &world, gone(&s, "windowClosed", "safari:s-default"), &mut usual);
    open("n", "app:com.apple.Notes", None);
    pump(&s, &world, gone(&s, "quitByUser", "app:com.apple.Notes"), &mut usual);
    assert!(failed(&world).is_empty(), "{:?}", s.done());
    // Nor as Margin quits, which ends them itself.
    open("w", "safari:s-default", Some("s-default"));
    s.input(&json!({ "type": "quitting" }));
    pump(&s, &world, gone(&s, "quitByUser", "safari:s-default"), &mut usual);
    assert!(failed(&world).is_empty(), "{:?}", s.done());
}

// ---- what a copy says of a page in front (route.rs `copy_notice`) ----

#[test]
fn a_page_margin_doesnt_answer_in_is_said_in_its_window_and_reload_goes_back_to_its_copy() {
    let (s, world, lib) = session();
    browsers(&s);
    page(&lib, "c", "chrome", "Docs");
    let o = OpenItem { host: "chrome:p-1@c".into(), profile: Some("p-1".into()) };
    s.core().edit(Field::Open, |st| st.open.insert("c".into(), o));
    s.core().edit(Field::SafariWindows, |st| st.item_windows.insert("c".into(), ("p-1".into(), 90)));
    s.core().edit(Field::SafariTabs, |st| st.safari_tabs.insert("c".into(), 7));
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "c".into()));
    let says = |window: i64, kind: &str| {
        let msg = object(json!({ "type": "notice", "kind": kind, "tabId": 7 }));
        s.core().copy_message("chrome", "p-1", Some(window), &msg);
        named(&acts(&world), "push")
    };
    let number = s.core().number("c");
    let its = json!({ "type": "push", "msg": { "type": "notice", "kind": "not-responding", "tabId": number } });
    let told = says(90, "not-responding");
    assert_eq!(told.len(), 1, "{:?}", s.done());
    assert_eq!(told[0][2].as_str().and_then(|t| serde_json::from_str::<Value>(t).ok()), Some(its));
    assert!(says(91, "not-responding").is_empty(), "a window of the person's own");
    assert!(says(90, "new-tab-setting").is_empty(), "a word about the browser's own tabs");
    let out = ui(&s, "noticeAction", json!({ "notice": "not-responding", "action": "reload", "tabId": number }));
    let seen = pump(&s, &world, out, &mut usual);
    let Some(Command::Ask { profile, kind, payload }) = seen.first() else { panic!("{seen:?}") };
    assert_eq!((profile.as_str(), kind.as_str()), ("p-1", "noticeAction"));
    assert_eq!(Value::Object(payload.clone()), json!({ "notice": "not-responding", "action": "reload", "tabId": 7 }));
}
