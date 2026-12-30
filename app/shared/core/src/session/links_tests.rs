//! Links from other apps (links.rs, docs/LINK-ROUTING.md) through the session with the real library: a link no rule
//! matches opens where it was opened from, saying nothing; a rule's link opens in its space, said, Open Here Instead
//! moves it back; only http(s) is opened; Margin asks once to be the default browser.

use super::requests_tests::{acts, named, pump, space, usual};
use super::*;

fn open(s: &Session, world: &World, url: &str) {
    let out = s.input(&json!({ "type": "call", "flow": "openLink", "args": { "url": url, "window": null } }));
    pump(s, world, out, &mut usual);
}

fn notes(acts: &[Value]) -> Vec<Value> {
    named(acts, "push")
        .into_iter()
        .filter_map(|p| p[2].as_str().and_then(|t| serde_json::from_str::<Value>(t).ok()))
        .filter(|v| v["type"] == json!("hostNote"))
        .collect()
}

fn space_of(lib: &TestLibrary, url: &str) -> Option<String> {
    lib.lib
        .live("tabs")
        .into_iter()
        .find(|(_, v)| v["url"] == json!(url))
        .and_then(|(_, v)| v["spaceId"].as_str().map(str::to_string))
}

#[test]
fn a_link_no_rule_matches_opens_where_it_was_opened_from_saying_nothing() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    lib.put(
        "spaces",
        "work",
        json!({ "name": "Work", "emoji": "", "color": "", "order": 1, "browser": "safari", "profile": null }),
    );
    lib.put("airTraffic", "atc-1", json!({ "pattern": "github.com", "spaceId": "work", "order": 0 }));
    acts(&world);
    open(&s, &world, "https://news.example/story");
    assert_eq!(space_of(&lib, "https://news.example/story").as_deref(), Some("home"), "the window's own space");
    assert!(notes(&acts(&world)).is_empty(), "nothing said");
    assert!(s.done().iter().any(|l| l.contains("in the space it was opened from")), "{:?}", s.done());
}

#[test]
fn a_rules_link_opens_in_its_space_said_and_open_here_instead_moves_it_back() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    lib.put(
        "spaces",
        "work",
        json!({ "name": "Work", "emoji": "", "color": "", "order": 1, "browser": "safari", "profile": null }),
    );
    lib.put("airTraffic", "atc-1", json!({ "pattern": "github.com", "spaceId": "work", "order": 0 }));
    acts(&world);
    let url = "https://github.com/uniboxed/margin";
    let preview = s.core().ui_request("where.opens", object(json!({"windowId":1,"url":url})));
    let said = &preview["value"]["result"];
    assert_eq!(said["space"], "work");
    assert_eq!(said["rule"], "github.com");
    assert_eq!(said["browser"], "safari");
    assert_eq!(space_of(&lib, url), None);
    assert!(s.core().where_opens("file:///documents", Some(1), None).is_none());
    open(&s, &world, "https://github.com/uniboxed/margin");
    let url = "https://github.com/uniboxed/margin";
    assert_eq!(space_of(&lib, url).as_deref(), Some("work"), "the rule's space");
    assert_eq!(
        notes(&acts(&world)),
        [json!({ "type": "hostNote", "kind": "link-routed", "space": "Work", "rule": "github.com" })]
    );
    // Open Here Instead (the notice's button: the UI's `linkHere`).
    let reply = s.input(&json!({ "type": "ui", "kind": "linkHere", "payload": { "windowId": 1 } }));
    pump(&s, &world, reply, &mut usual);
    assert_eq!(space_of(&lib, url).as_deref(), Some("home"), "moved to the space it was opened from");
    assert!(s.done().iter().any(|l| l.contains("moved to home and shown there")), "{:?}", s.done());
    // Asked again: nothing left to move.
    let again = s.input(&json!({ "type": "ui", "kind": "linkHere", "payload": { "windowId": 1 } }));
    pump(&s, &world, again, &mut usual);
    assert_eq!(s.done().last().map(String::as_str), Some("link: Open Here Instead: no link to move"));
}

#[test]
fn only_http_links_are_opened_from_another_app() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    for refused in ["file:///etc/hosts", "javascript:alert(1)", "mailto:a@b.c"] {
        open(&s, &world, refused);
        assert!(lib.lib.live("tabs").is_empty(), "{refused}");
    }
    assert!(s.done().iter().all(|l| !l.contains("hosts") && !l.contains("alert")), "the address never logged");
}

fn window_opened(s: &Session, world: &World, window: i64) {
    world.windows.borrow_mut().insert(0, window);
    let out = s.input(&json!({ "type": "windowOpened", "window": window }));
    pump(s, world, out, &mut usual);
}

#[test]
fn links_with_no_margin_window_are_kept_and_opened_in_order_once_one_opens() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    world.windows.borrow_mut().clear();
    open(&s, &world, "https://a.example/one");
    open(&s, &world, "javascript:alert(1)");
    open(&s, &world, "https://a.example/two");
    assert!(lib.lib.live("tabs").is_empty(), "nothing opened with no window");
    assert_eq!(
        s.done().last().map(String::as_str),
        Some("link: no Margin window yet: kept until one is opened (2 kept)")
    );
    assert!(s.done().iter().all(|l| !l.contains("a.example")), "the address never logged");
    window_opened(&s, &world, 1);
    assert_eq!(space_of(&lib, "https://a.example/one").as_deref(), Some("home"));
    assert_eq!(space_of(&lib, "https://a.example/two").as_deref(), Some("home"));
    let made: Vec<_> = lib.lib.live("tabs").into_iter().map(|(_, v)| v["url"].clone()).collect();
    assert_eq!(made.len(), 2, "only the two http(s) links: {made:?}");
    assert!(
        s.done().iter().any(|l| l == "link: Margin's window 1 opened: 2 link(s) kept until now opened"),
        "{:?}",
        s.done()
    );
    // Kept once: another window opening opens nothing again.
    window_opened(&s, &world, 2);
    assert_eq!(lib.lib.live("tabs").len(), 2);
}

#[test]
fn at_most_twenty_links_are_kept_with_no_margin_window_more_refused_and_said() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    world.windows.borrow_mut().clear();
    for n in 0..links::LINKS_WAITING_MAX + 2 {
        open(&s, &world, &format!("https://a.example/{n}"));
    }
    assert_eq!(s.done().last().map(String::as_str), Some("link: no Margin window, 20 links kept already: refused"));
    window_opened(&s, &world, 1);
    assert_eq!(lib.lib.live("tabs").len(), links::LINKS_WAITING_MAX);
    assert_eq!(space_of(&lib, "https://a.example/21"), None, "the one over the limit");
}

#[test]
fn margin_asks_once_to_be_the_default_browser_while_it_isnt() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "t".into()));
    let ask = || {
        let out = s.input(&json!({ "type": "call", "flow": "askDefaultBrowser", "args": { "window": null } }));
        pump(&s, &world, out, &mut usual);
        notes(&acts(&world))
    };
    assert!(ask().is_empty(), "the platform doesn't say");
    *world.settings.borrow_mut() = json!({ "defaultBrowser": true });
    assert!(ask().is_empty(), "the default already");
    *world.settings.borrow_mut() = json!({ "defaultBrowser": false, "defaultBrowserAsked": true });
    assert!(ask().is_empty(), "asked before");
    *world.settings.borrow_mut() = json!({ "defaultBrowser": false });
    assert_eq!(ask(), [json!({ "type": "hostNote", "kind": "default-browser" })]);
    assert!(ask().is_empty(), "once a start");
}

#[test]
fn the_question_comes_once_the_start_is_over_and_something_of_the_persons_is_shown() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    *world.settings.borrow_mut() = json!({ "defaultBrowser": false });
    acts(&world);
    // (A first start: the space being named, nothing shown yet. Asked over that until 2026-12-28.)
    s.core().preparation_over();
    assert!(notes(&acts(&world)).is_empty(), "nothing shown yet");
    lib.put(
        "tabs",
        "n",
        json!({ "spaceId": "home", "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "Notes" } }),
    );
    let pick = json!({ "type": "library", "request": { "type": "activateTab", "item": "n", "windowId": 1 } });
    pump(&s, &world, s.input(&pick), &mut usual);
    assert_eq!(notes(&acts(&world)), [json!({ "type": "hostNote", "kind": "default-browser" })]);
    s.core().preparation_over();
    assert!(notes(&acts(&world)).is_empty(), "the start over once");
}

// ---- the quick window (quick.rs; Tirth, 2026-12-05) ----

fn from_elsewhere(
    s: &Session,
    world: &World,
    url: &str,
    answer: &mut dyn FnMut(&Command) -> Value,
) -> (Vec<Command>, Value) {
    let args = json!({ "url": url, "window": null, "front": "elsewhere",
                       "area": { "x": 0, "y": 33, "width": 1512, "height": 949 } });
    let out = s.input(&json!({ "type": "call", "id": 7, "flow": "openLink", "args": args }));
    let seen = pump(s, world, out, answer);
    let way = seen
        .iter()
        .find_map(|c| match c {
            Command::Reply { to: 7, value } => Some(value["way"].clone()),
            _ => None,
        })
        .unwrap_or(Value::Null);
    (seen, way)
}

fn quick_made(c: &Command) -> Value {
    match c {
        Command::Ask { kind, .. } if kind == "hostQuickWindow" => {
            json!({ "result": { "windowId": 300, "tabId": 900 } })
        }
        Command::Ask { kind, .. } if kind == "hostPromoteQuick" => json!({ "result": { "ok": true } }),
        c => usual(c),
    }
}

fn asked<'a>(seen: &'a [Command], kind: &str) -> Vec<&'a Object> {
    seen.iter()
        .filter_map(|c| match c {
            Command::Ask { kind: k, payload, .. } if k == kind => Some(payload),
            _ => None,
        })
        .collect()
}

fn linked_home(lib: &TestLibrary, world: &World) {
    space(lib, "home", 1);
    world.profiles.borrow_mut().push("s-default".into());
}

#[test]
fn quick_history_requires_a_completed_load_in_the_right_window_and_history_enabled() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    from_elsewhere(&s, &world, "https://news.example/story", &mut quick_made);
    let visit = |window, loaded| {
        let page = json!({"type":"quickPage","quickId":"quick-1","url":"https://news.example/story","title":"Story","loaded":loaded});
        let out = s.copy_message("safari", "s-default", Some(window), page.to_string().as_bytes());
        pump(&s, &world, out, &mut quick_made);
    };
    let rows = || {
        lib.lib.perform("history.activity", &json!({"kind":"quick"})).outcome.result["rows"].as_array().unwrap().len()
    };
    visit(301, true);
    visit(300, false);
    assert_eq!(rows(), 0);
    *world.settings.borrow_mut() = json!({"keepHistory":false});
    visit(300, true);
    assert_eq!(rows(), 0);
    *world.settings.borrow_mut() = json!({});
    visit(300, true);
    assert_eq!(rows(), 1);
}

#[test]
fn a_link_from_elsewhere_opens_a_quick_window_where_the_person_is_no_item_made() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    let (seen, way) = from_elsewhere(&s, &world, "https://news.example/story", &mut quick_made);
    assert_eq!(way, json!("quick"));
    let made = asked(&seen, "hostQuickWindow");
    assert_eq!(made.len(), 1);
    assert_eq!(
        Value::Object(made[0].clone()),
        json!({ "quickId": "quick-1", "url": "https://news.example/story", "left": 103.0, "top": 53.0,
                "width": 1185.0, "height": 819.0, "title": "Open in home" })
    );
    assert!(lib.lib.live("tabs").is_empty(), "nothing in Margin's library until it's opened there");
    assert!(!acts(&world).iter().any(|a| a[0] == json!("activateMargin")), "Margin left where it is");
    let q = s.core().quick_windows();
    assert_eq!((q.len(), q[0].window, q[0].space.as_deref()), (1, Some(300), Some("home")));
    let (again, way) = from_elsewhere(&s, &world, "https://news.example/story", &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostFocusQuick" => json!({ "result": { "windowId": 300,
            "bounds": { "left": 142, "top": 67, "width": 600, "height": 440 } } }),
        c => quick_made(c),
    });
    assert_eq!(way, json!("quick"));
    assert_eq!(asked(&again, "hostFocusQuick")[0]["quickId"], "quick-1");
    assert!(asked(&again, "hostQuickWindow").is_empty());
    assert_eq!(s.core().quick_windows().len(), 1);
    // A second one while the first is open: a step right and down, as Little Arc's.
    let (seen, _) = from_elsewhere(&s, &world, "https://news.example/two", &mut quick_made);
    assert_eq!(
        (asked(&seen, "hostQuickWindow")[0]["left"].clone(), asked(&seen, "hostQuickWindow")[0]["top"].clone()),
        (json!(133.0), json!(78.0))
    );
    assert!(s.done().iter().all(|l| !l.contains("news.example")), "the address never logged");
}

#[test]
fn a_quick_window_the_copy_cant_make_leaves_the_link_to_margins_window() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    let (_, way) = from_elsewhere(&s, &world, "https://news.example/story", &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostQuickWindow" => json!({ "error": "refused" }),
        c => usual(c),
    });
    assert_eq!(way, json!("item"), "the platform shows Margin's window");
    assert_eq!(space_of(&lib, "https://news.example/story").as_deref(), Some("home"));
    assert!(s.core().quick_windows().is_empty());
}

#[test]
fn a_link_from_elsewhere_with_its_browser_not_linked_is_an_item_as_before() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    let (seen, way) = from_elsewhere(&s, &world, "https://news.example/story", &mut quick_made);
    assert_eq!(way, json!("item"));
    assert!(asked(&seen, "hostQuickWindow").is_empty(), "no copy to ask");
    assert_eq!(space_of(&lib, "https://news.example/story").as_deref(), Some("home"));
}

#[test]
fn with_quick_windows_turned_off_a_link_from_elsewhere_is_an_item_as_before() {
    // (Settings › Browsing's switch, on unless turned off: Arc's "Links from other apps open in Little Arc".)
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    *world.settings.borrow_mut() = json!({ "quickWindows": false });
    let (seen, way) = from_elsewhere(&s, &world, "https://news.example/story", &mut quick_made);
    assert_eq!(way, json!("item"), "the platform shows Margin's window");
    assert!(asked(&seen, "hostQuickWindow").is_empty(), "no quick window asked");
    assert_eq!(space_of(&lib, "https://news.example/story").as_deref(), Some("home"));
    // Turned on again (or never said): a quick window.
    *world.settings.borrow_mut() = json!({ "quickWindows": true });
    let (_, way) = from_elsewhere(&s, &world, "https://news.example/two", &mut quick_made);
    assert_eq!(way, json!("quick"));
}

#[test]
fn open_in_margin_moves_the_quick_windows_tab_into_its_space_and_shows_margin() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    lib.put(
        "spaces",
        "work",
        json!({ "name": "Work", "emoji": "", "color": "", "order": 1, "browser": "safari", "profile": null }),
    );
    lib.put("airTraffic", "atc-1", json!({ "pattern": "github.com", "spaceId": "work", "order": 0 }));
    let (seen, way) = from_elsewhere(&s, &world, "https://github.com/uniboxed/margin", &mut quick_made);
    assert_eq!(way, json!("quick"));
    assert_eq!(asked(&seen, "hostQuickWindow")[0]["title"], json!("Open in Work"), "the rule's space");
    assert!(notes(&acts(&world)).is_empty(), "no notice: the person sees where it'll open");
    set(&s, json!({ "safariWindows": { "put": [["s-default", "main", 90]] } }));
    // Its page moved on, then ⌘↩ in it (the copy's quickKey).
    let page = json!({ "type": "quickPage", "quickId": "quick-1", "url": "https://github.com/uniboxed/margin/pulls", "title": "Pulls" });
    let out = s.copy_message("safari", "s-default", Some(300), page.to_string().as_bytes());
    pump(&s, &world, out, &mut quick_made);
    let key = json!({ "type": "quickKey", "quickId": "quick-1", "key": "expand" });
    let out = s.copy_message("safari", "s-default", Some(300), key.to_string().as_bytes());
    let seen = pump(&s, &world, out, &mut quick_made);
    let url = "https://github.com/uniboxed/margin/pulls";
    assert_eq!(space_of(&lib, url).as_deref(), Some("work"), "an item of the rule's space at its page now");
    let item = lib.lib.live("tabs").into_iter().find(|(_, v)| v["url"] == json!(url)).map(|(id, _)| id).unwrap();
    let moved = asked(&seen, "hostPromoteQuick");
    assert_eq!(
        Value::Object(moved[0].clone()),
        json!({ "fromItemId": "quick:quick-1", "toWindowId": 90, "toItemId": item }),
        "its tab moved, never loaded again"
    );
    assert!(acts(&world).iter().any(|a| a[0] == json!("activateMargin")), "Margin in front");
    assert!(s.core().quick_windows().is_empty(), "forgotten: it closed with its tab");
}

#[test]
fn a_quick_window_closed_by_the_person_is_forgotten_and_another_copys_word_is_left() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    from_elsewhere(&s, &world, "https://news.example/story", &mut quick_made);
    let closed = json!({ "type": "quickClosed", "quickId": "quick-1" });
    let out = s.copy_message("safari", "s-other", Some(300), closed.to_string().as_bytes());
    pump(&s, &world, out, &mut quick_made);
    assert_eq!(s.core().quick_windows().len(), 1, "another profile's copy can't close it");
    let out = s.copy_message("safari", "s-default", Some(300), closed.to_string().as_bytes());
    pump(&s, &world, out, &mut quick_made);
    assert!(s.core().quick_windows().is_empty());
    assert!(lib.lib.live("tabs").is_empty());
}

#[test]
fn the_platform_is_told_where_the_browser_put_the_quick_window() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    let args = json!({ "url": "https://news.example/story", "window": null, "front": "elsewhere",
                       "area": { "x": 0, "y": 33, "width": 1512, "height": 949 } });
    let reply = |answer: Value| {
        let out = s.input(&json!({ "type": "call", "id": 7, "flow": "openLink", "args": args.clone() }));
        let seen = pump(&s, &world, out, &mut |c| match c {
            Command::Ask { kind, .. } if kind == "hostQuickWindow" => answer.clone(),
            c => usual(c),
        });
        seen.into_iter()
            .find_map(|c| match c {
                Command::Reply { to: 7, value } => Some(value),
                _ => None,
            })
            .unwrap()
    };
    let placed = json!({ "result": { "windowId": 300, "tabId": 900,
                                     "bounds": { "left": 221, "top": 52, "width": 1185, "height": 763 } } });
    assert_eq!(
        reply(placed),
        json!({ "way": "quick", "bounds": { "x": 221.0, "y": 52.0, "width": 1185.0, "height": 763.0 }, "quickId": "quick-1" }),
        "where Safari put it (Stage Manager moves it right of its strip), and its id (its bar's)"
    );
    assert_eq!(
        reply(json!({ "result": { "windowId": 301, "tabId": 901 } }))["bounds"],
        json!({ "x": 133.0, "y": 78.0, "width": 1185.0, "height": 819.0 }),
        "not said: the rect asked (the second one, a step on)"
    );
    assert_eq!(reply(json!({ "error": "refused" })), json!({ "way": "item", "bounds": null, "quickId": null }));
}

#[test]
fn a_copy_that_starts_again_under_the_ask_is_asked_once_more_when_it_links_again() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    let mut asked = 0;
    let (seen, way) = from_elsewhere(&s, &world, "https://news.example/story", &mut |c| match c {
        Command::Ask { kind, .. } if kind == "hostQuickWindow" => {
            asked += 1;
            if asked == 1 {
                // (Its background started again: a new link's epoch, the ask lost.)
                world.epochs.borrow_mut().insert("s-default".into(), "e2".into());
                return json!({ "error": "down" });
            }
            json!({ "result": { "windowId": 300, "tabId": 900 } })
        }
        c => usual(c),
    });
    assert_eq!(way, json!("quick"));
    let made = asked_payloads(&seen);
    assert_eq!(made.len(), 2);
    assert_eq!(made[0], made[1], "the same id: the copy answers with the window it made already");
    assert!(lib.lib.live("tabs").is_empty());
    assert!(
        s.done().iter().any(|l| l == "link: its copy linked again: the quick window quick-1 asked once more"),
        "{:?}",
        s.done()
    );
}

fn asked_payloads(seen: &[Command]) -> Vec<Value> {
    asked(seen, "hostQuickWindow").into_iter().map(|p| Value::Object(p.clone())).collect()
}

// ---- Margin's own bar over a quick window (quick.rs `quick_bar`; Tirth, 2026-12-05) ----

fn quick_bars(world: &World) -> Vec<Value> {
    named(&acts(world), "push")
        .into_iter()
        .filter_map(|p| p[2].as_str().and_then(|t| serde_json::from_str::<Value>(t).ok()))
        .filter(|v| v["type"] == json!("quickBar"))
        .collect()
}

fn ui_call(s: &Session, world: &World, kind: &str, payload: Value) -> Value {
    let out = s.input(&json!({ "type": "ui", "kind": kind, "payload": payload }));
    let reply = out.reply.clone().unwrap_or_default();
    pump(s, world, out, &mut quick_made);
    reply
}

#[test]
fn a_quick_windows_bar_says_its_profile_host_space_and_the_other_spaces_and_follows_its_page() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    lib.put(
        "spaces",
        "work",
        json!({ "name": "Work", "emoji": "💼", "color": "#08f", "order": 2, "browser": "safari", "profile": null }),
    );
    from_elsewhere(&s, &world, "https://news.example/story", &mut quick_made);
    let bars = quick_bars(&world);
    let bar = &bars.last().expect("its bar told")["bar"];
    assert_eq!(bars.last().unwrap()["quickId"], json!("quick-1"));
    assert_eq!(
        (
            bar["profile"].clone(),
            bar["browser"].clone(),
            bar["url"].clone(),
            bar["space"].clone(),
            bar["spaceName"].clone()
        ),
        (json!("s-default"), json!("safari"), json!("https://news.example/story"), json!("home"), json!("home"))
    );
    assert!(bar["host"].as_str().is_some_and(|h| !h.is_empty()), "its page's host: {bar}");
    assert_eq!(bar["key"], json!("⌘O"));
    assert_eq!(bar["actions"], json!(["close", "minimize", "zoom", "copy", "open"]));
    let others: Vec<&str> = bar["spaces"].as_array().unwrap().iter().filter_map(|v| v["id"].as_str()).collect();
    assert_eq!(others, vec!["work"], "Open in's menu: the other spaces, never its own");
    assert_eq!(bar["spaces"][0]["name"], json!("Work"));
    assert_eq!(bar["background"], Value::Null, "a space with no background");
    // Its space's own look goes with it (Little Arc's bar is in its space's colours).
    lib.put(
        "spaces",
        "home",
        json!({ "name": "Home", "emoji": "🏡", "color": "#fdcb6e", "order": 1, "browser": "safari", "profile": null, "background": { "colors": ["#fdcb6e"] } }),
    );
    // Its page navigates: its bar told again with the new address.
    let page =
        json!({ "type": "quickPage", "quickId": "quick-1", "url": "https://docs.example.org/next", "title": "Next" });
    let out = s.copy_message("safari", "s-default", Some(300), page.to_string().as_bytes());
    pump(&s, &world, out, &mut quick_made);
    let last = quick_bars(&world).last().cloned().unwrap();
    assert_eq!(
        (last["bar"]["url"].clone(), last["bar"]["title"].clone()),
        (json!("https://docs.example.org/next"), json!("Next"))
    );
    assert_eq!(
        (last["bar"]["emoji"].clone(), last["bar"]["color"].clone(), last["bar"]["background"].clone()),
        (json!("🏡"), json!("#fdcb6e"), json!({ "colors": ["#fdcb6e"] }))
    );
    // Closed by the person (Safari's ⌘W): its bar gone.
    let closed = json!({ "type": "quickClosed", "quickId": "quick-1" });
    let out = s.copy_message("safari", "s-default", Some(300), closed.to_string().as_bytes());
    pump(&s, &world, out, &mut quick_made);
    assert_eq!(quick_bars(&world).last().unwrap()["bar"], Value::Null, "its bar taken away");
}

#[test]
fn a_quick_windows_bar_copies_its_link_closes_it_and_opens_it_in_another_space() {
    let (s, world, lib) = session();
    linked_home(&lib, &world);
    lib.put(
        "spaces",
        "work",
        json!({ "name": "Work", "emoji": "", "color": "", "order": 2, "browser": "safari", "profile": null }),
    );
    from_elsewhere(&s, &world, "https://news.example/story", &mut quick_made);
    // Its field: the link for the pasteboard.
    let copied = ui_call(&s, &world, "quick.copy", json!({ "quickId": "quick-1" }));
    assert_eq!(copied["pasteboard"], json!("https://news.example/story"), "{copied}");
    // Not a quick window's: refused, nothing done.
    let none = ui_call(&s, &world, "quick.copy", json!({ "quickId": "quick-9" }));
    assert_eq!(none["value"]["ok"], json!(false));
    // Open in Work, from its menu: an item of Work at its page, its tab moved there.
    set(&s, json!({ "safariWindows": { "put": [["s-default", "main", 90]] } }));
    ui_call(&s, &world, "quick.open", json!({ "quickId": "quick-1", "spaceId": "work" }));
    assert_eq!(space_of(&lib, "https://news.example/story").as_deref(), Some("work"));
    assert!(s.core().quick_windows().is_empty());
    assert_eq!(quick_bars(&world).last().unwrap()["bar"], Value::Null, "its bar gone with it");
    // Another one, closed by its bar's close: its copy asked to close it, forgotten at once.
    from_elsewhere(&s, &world, "https://news.example/two", &mut quick_made);
    let out = s.input(&json!({ "type": "ui", "kind": "quick.close", "payload": { "quickId": "quick-2" } }));
    let seen = pump(&s, &world, out, &mut quick_made);
    assert_eq!(asked(&seen, "hostQuickClose").len(), 1, "its copy asked to close it");
    assert!(s.core().quick_windows().is_empty());
    assert_eq!(quick_bars(&world).last().unwrap()["bar"], Value::Null);
}

#[test]
fn only_a_successful_outside_link_remembers_the_displaced_item_in_its_window() {
    let (s, world, lib) = session();
    space(&lib, "home", 1);
    s.core().edit(Field::Shown, |st| st.shown.insert(1, "original".into()));
    open(&s, &world, "https://news.example/story");
    assert_eq!(s.before_link(1).as_deref(), Some("original"));
    assert_eq!(s.before_link(2), None);
    open(&s, &world, "file:///tmp/example");
    assert_eq!(s.before_link(1).as_deref(), Some("original"));
}
