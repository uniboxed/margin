//! Auto-archive (archive.rs): a web item that isn't pinned, isn't a favorite and isn't shown in a window, unused for more
//! than `archiveAfterHours` (12 when unset, 0: never), goes to the archive as a close takes it there; its passes on the
//! session's deadlines.

use super::*;

const HOUR: f64 = 3600.0;
const WALL: f64 = 1_800_000_000.0;

/// `lastUsed` (the library's, wall milliseconds) `hours` before the test's start.
fn used_ago(hours: f64) -> f64 {
    (WALL - hours * HOUR) * 1000.0
}

fn web() -> Value {
    json!({ "kind": "web", "browser": "safari", "profile": "s-default" })
}

fn put(lib: &TestLibrary, id: &str, hours_ago: f64, more: Value) {
    let mut v = json!({ "url": format!("https://{id}.example/"), "title": id, "spaceId": "sp", "target": web(),
                        "lastUsed": used_ago(hours_ago) });
    for (k, x) in more.as_object().cloned().unwrap_or_default() {
        v[k] = x;
    }
    lib.put("tabs", id, v);
}

fn kept(lib: &TestLibrary, id: &str) -> bool {
    lib.lib.item("tabs", id).is_some()
}

fn archived(lib: &TestLibrary) -> Vec<String> {
    let mut urls: Vec<String> = lib
        .lib
        .live("archive")
        .values()
        .filter_map(|v| v.get("url").and_then(Value::as_str).map(str::to_string))
        .collect();
    urls.sort();
    urls
}

/// The clocks (the session's and the wall's) moved on by `seconds`, the deadlines up to now ticked.
fn later(s: &Session, world: &World, seconds: f64) -> Out {
    world.now.set(world.now.get() + seconds);
    world.wall_after.set(world.wall_after.get() + seconds);
    let mut out = s.tick(world.now.get());
    for _ in 0..5 {
        if out.start.is_empty() {
            break;
        }
        out = s.tick(0.0);
    }
    out
}

fn world_with_space() -> (Session, Rc<World>, Rc<TestLibrary>) {
    let (s, world, lib) = session();
    lib.put("spaces", "sp", json!({ "name": "Home", "emoji": "", "color": "", "order": 0 }));
    (s, world, lib)
}

#[test]
fn an_unused_web_item_goes_to_the_archive_never_a_pinned_favorite_shown_or_apps_one() {
    let (s, world, lib) = world_with_space();
    *world.settings.borrow_mut() = json!({ "archiveAfterHours": 12 });
    put(&lib, "t-old", 13.0, json!({}));
    put(&lib, "t-pinned", 13.0, json!({ "pinnedBy": "p1" }));
    put(&lib, "t-fav", 13.0, json!({ "favoriteId": "f1" }));
    put(&lib, "t-shown", 13.0, json!({}));
    put(&lib, "t-pane", 13.0, json!({}));
    put(&lib, "t-fresh", 11.0, json!({}));
    lib.put(
        "tabs",
        "t-app",
        json!({ "url": "", "title": "Notes", "spaceId": "sp", "lastUsed": used_ago(13.0),
                "target": { "kind": "app", "bundleId": "com.apple.Notes", "name": "Notes" } }),
    );
    set(
        &s,
        json!({ "shown": { "put": [[1, "t-shown"]] },
                "layouts": { "put": [[1, "t-shown", null, [["t-pane", "pane", [0, 0, 10, 10]]], "t-shown", null]] } }),
    );
    // Nothing before the start is over (its last item may be one of them).
    later(&s, &world, 1.0);
    assert!(kept(&lib, "t-old"), "not before the start is over");
    s.core().preparation_over();
    let out = later(&s, &world, 0.0);
    assert!(!kept(&lib, "t-old"));
    assert_eq!(archived(&lib), vec!["https://t-old.example/".to_string()], "archived as a close archives it");
    for id in ["t-pinned", "t-fav", "t-shown", "t-pane", "t-fresh", "t-app"] {
        assert!(kept(&lib, id), "{id} kept");
    }
    // The next pass on the session's deadline: `fresh`'s, an hour on.
    let due = out.deadline.expect("a deadline");
    assert!((due - world.now.get() - HOUR).abs() <= 1.0, "{due}");
    later(&s, &world, HOUR - 2.0);
    assert!(kept(&lib, "t-fresh"), "not yet");
    later(&s, &world, 3.0);
    assert!(!kept(&lib, "t-fresh"));
}

#[test]
fn an_item_left_counts_as_used_until_it_left_the_window() {
    let (s, world, lib) = world_with_space();
    put(&lib, "t-long", 13.0, json!({}));
    set(&s, json!({ "shown": { "put": [[1, "t-long"]] } }));
    s.core().preparation_over();
    later(&s, &world, 0.0);
    // Shown for 13 hours since it was picked: still kept, and kept 12 hours after it left (the default).
    later(&s, &world, 5.0 * HOUR);
    set(&s, json!({ "shown": { "del": [1] } }));
    later(&s, &world, 0.0);
    later(&s, &world, 11.0 * HOUR);
    assert!(kept(&lib, "t-long"), "used until it left");
    later(&s, &world, HOUR + 1.0);
    assert!(!kept(&lib, "t-long"));
}

#[test]
fn zero_hours_never_archives_and_a_settings_change_is_heard_at_once() {
    let (s, world, lib) = world_with_space();
    *world.settings.borrow_mut() = json!({ "archiveAfterHours": 0 });
    put(&lib, "t-old", 1000.0, json!({}));
    s.core().preparation_over();
    let out = later(&s, &world, 0.0);
    assert!(kept(&lib, "t-old"));
    assert_eq!(out.deadline, None, "off: no deadline of its own");
    later(&s, &world, 48.0 * HOUR);
    assert!(kept(&lib, "t-old"));
    // Set to 2 hours: heard with the change, not at a later look.
    *world.settings.borrow_mut() = json!({ "archiveAfterHours": 2 });
    s.input(&json!({ "type": "settingsChanged" }));
    later(&s, &world, 0.0);
    assert!(!kept(&lib, "t-old"));
    // A value that isn't a number of hours: the default.
    put(&lib, "t-day", 13.0, json!({}));
    *world.settings.borrow_mut() = json!({ "archiveAfterHours": "soon" });
    s.input(&json!({ "type": "settingsChanged" }));
    later(&s, &world, 0.0);
    assert!(!kept(&lib, "t-day"), "12 hours");
}

#[test]
fn where_nothing_is_prepared_at_the_start_the_passes_begin_with_the_session() {
    // (Windows': `preparesBrowser` and `resumesLast` false, no start that shows a last item again: nothing to wait
    // for. One that still shows its last item again waits for its start.)
    let (s, world, lib) = world_with_space();
    put(&lib, "t-old", 13.0, json!({}));
    s.input(&json!({ "type": "options", "options": { "preparesBrowser": false } }));
    later(&s, &world, 0.0);
    assert!(kept(&lib, "t-old"), "its last item shown again first");
    s.input(&json!({ "type": "options", "options": { "resumesLast": false } }));
    later(&s, &world, 0.0);
    assert!(!kept(&lib, "t-old"));
}

#[test]
fn first_archive_pass_waits_for_the_reveal_and_rechecks_what_is_in_use() {
    let (s, world, lib) = world_with_space();
    put(&lib, "t-old", 13.0, json!({}));
    put(&lib, "t-picked", 13.0, json!({}));
    set(&s, json!({ "resuming": { "put": [[1]] } }));
    s.core().preparation_over();
    later(&s, &world, 5.0);
    assert!(archived(&lib).is_empty());
    set(&s, json!({ "shown": { "put": [[1, "t-picked"]] }, "resuming": { "del": [[1]] } }));
    let out = s.tick(world.now.get()); // Run the task woken by the facade edit.
    assert_eq!(out.deadline, Some(world.now.get()));
    assert!(archived(&lib).is_empty(), "no edits in the reveal's turn");
    later(&s, &world, 0.0);
    assert!(kept(&lib, "t-picked"));
    assert!(!kept(&lib, "t-old"));
}

#[test]
fn nothing_archived_while_margin_quits() {
    let (s, world, lib) = world_with_space();
    put(&lib, "t-old", 13.0, json!({}));
    s.input(&json!({ "type": "quitting" }));
    s.core().preparation_over();
    later(&s, &world, 0.0);
    assert!(kept(&lib, "t-old"));
}

fn last_used(lib: &TestLibrary, id: &str) -> Option<f64> {
    lib.lib.item("tabs", id).and_then(|v| v.get("lastUsed").and_then(Value::as_f64))
}

fn used_until(lib: &TestLibrary, id: &str) -> Option<f64> {
    lib.lib.item("tabs", id).and_then(|v| v.get("usedUntil").and_then(Value::as_f64))
}

#[test]
fn an_item_out_of_use_is_written_as_used_until_then_kept_across_a_restart() {
    // (Picked at 9:00, read until 20:00, Margin quit at 20:05 and opened again at 21:30: 1.5 h unused, not 12.5.)
    let (s, world, lib) = world_with_space();
    put(&lib, "t-read", 13.0, json!({}));
    put(&lib, "t-still", 13.0, json!({}));
    set(&s, json!({ "shown": { "put": [[1, "t-read"], [2, "t-still"]] } }));
    later(&s, &world, 5.0 * HOUR);
    set(&s, json!({ "shown": { "del": [1] } }));
    later(&s, &world, 0.0);
    assert_eq!(used_until(&lib, "t-read"), Some((WALL + 5.0 * HOUR) * 1000.0), "in the library: kept by a restart");
    assert_eq!(
        (last_used(&lib, "t-read"), used_until(&lib, "t-still")),
        (Some(used_ago(13.0)), None),
        "the last pick kept"
    );
    // What's in use when Margin quits: used until then.
    later(&s, &world, HOUR);
    s.input(&json!({ "type": "quitting" }));
    assert_eq!(used_until(&lib, "t-still"), Some((WALL + 6.0 * HOUR) * 1000.0));
}

#[test]
fn an_item_never_used_counts_from_when_this_run_first_saw_it() {
    let (s, world, lib) = world_with_space();
    lib.put(
        "tabs",
        "t-new",
        json!({ "url": "https://new.example/", "title": "New", "spaceId": "sp", "target": web() }),
    );
    put(&lib, "t-zero", 0.0, json!({ "lastUsed": 0 }));
    s.core().preparation_over();
    later(&s, &world, 0.0);
    assert!(kept(&lib, "t-new") && kept(&lib, "t-zero"), "never 12 hours after 1970");
    later(&s, &world, 12.0 * HOUR - 2.0);
    assert!(kept(&lib, "t-new") && kept(&lib, "t-zero"));
    later(&s, &world, 3.0);
    assert!(!kept(&lib, "t-new") && !kept(&lib, "t-zero"));
}

#[test]
fn an_item_playing_is_in_use_and_counts_as_used_until_it_stops() {
    let (s, world, lib) = world_with_space();
    put(&lib, "t-song", 13.0, json!({}));
    put(&lib, "t-paused", 13.0, json!({}));
    put(&lib, "t-loud", 13.0, json!({ "target": { "kind": "web", "browser": "edge", "profile": "p-e" } }));
    set(
        &s,
        json!({ "open": { "put": [["t-song", "safari:s-default", "s-default"], ["t-paused", "safari:s-default", "s-default"],
                                  ["t-loud", "edge:p-e@e", "p-e"]] },
                "safariWindows": { "put": [["s-default", "main", 90]] } }),
    );
    let media = |sources: Value| {
        s.copy_message(
            "safari",
            "s-default",
            Some(90),
            json!({ "type": "media", "sources": sources }).to_string().as_bytes(),
        );
    };
    let sound = |audible: bool| {
        let m = json!({ "type": "hostSound", "itemId": "t-loud", "audible": audible, "muted": false });
        s.copy_message("edge", "p-e", Some(91), m.to_string().as_bytes());
    };
    // Safari's mini player plays one (the other paused); Edge's page plays sound (its copy's `hostSound`).
    media(
        json!([{ "tabId": 1, "itemId": "t-song", "playing": true }, { "tabId": 2, "itemId": "t-paused", "playing": false }]),
    );
    sound(true);
    s.core().preparation_over();
    later(&s, &world, 0.0);
    assert!(kept(&lib, "t-song") && kept(&lib, "t-loud"), "playing: in use");
    assert!(!kept(&lib, "t-paused"));
    // Stopped an hour on: used until then, archived 12 hours after.
    later(&s, &world, HOUR);
    media(json!([]));
    sound(false);
    later(&s, &world, 0.0);
    assert_eq!(used_until(&lib, "t-song"), Some((WALL + HOUR) * 1000.0));
    assert_eq!(used_until(&lib, "t-loud"), Some((WALL + HOUR) * 1000.0));
    later(&s, &world, 12.0 * HOUR - 2.0);
    assert!(kept(&lib, "t-song") && kept(&lib, "t-loud"));
    later(&s, &world, 3.0);
    assert!(!kept(&lib, "t-song") && !kept(&lib, "t-loud"));
}
