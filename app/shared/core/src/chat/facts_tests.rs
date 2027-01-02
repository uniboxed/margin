use super::*;
use crate::chat::testing::{facts, object};
use serde_json::json;

fn best(question: &str) -> Vec<String> {
    facts().find(question, 4).iter().map(|f| f.id.clone()).collect()
}

#[test]
fn the_line_that_fits_is_found_in_the_persons_words() {
    for (question, id) in [
        ("why do my tabs disappear?", "archiveAfterHours"),
        ("Where are the closed ones?", "archive"),
        ("stop saving my history", "keepHistory"),
        ("copying an address", "copyUrl"),
        ("does it sync between my macs", "sync"),
        ("make it the default for links", "defaultBrowser"),
        ("the luna theme", "luna"),
    ] {
        assert!(best(question).contains(&id.to_owned()), "{question}: {:?}", best(question));
    }
    assert_eq!(best("why do my tabs disappear?")[0], "archiveAfterHours");
    for nothing in ["", "how do I do that?", "quantum chromodynamics"] {
        assert!(best(nothing).is_empty(), "{nothing}: {:?}", best(nothing));
    }
}

#[test]
fn an_apostrophe_and_a_field_are_no_answers() {
    assert!(best("don't").is_empty());
    assert!(!best("rows").contains(&"rows".to_owned()), "the theme's fields stand in the instructions");
}

#[test]
fn values_are_read_as_people_and_ais_write_them() {
    let f = facts();
    let archive = f.setting("archiveAfterHours").unwrap();
    for said in ["24", "After 24 hours", "after 24 HOURS"] {
        assert_eq!(archive.read(said), Some(json!(24)), "{said}");
    }
    assert_eq!((archive.read("36"), archive.read("")), (None, None));
    let history = f.setting("keepHistory").unwrap();
    assert_eq!(
        (history.read("Off"), history.read("yes"), history.read("maybe")),
        (Some(json!(false)), Some(json!(true)), None)
    );
    assert_eq!((history.named(&json!(true)), archive.named(&json!(0))), ("On".into(), "Never".into()));
}

#[test]
fn a_setting_inside_another_leaves_its_neighbours() {
    let f = Facts::from_json(&object(json!({ "lines": [
        { "kind": "setting", "id": "peek.width", "name": "Width of Peek", "form": "number", "min": 40, "max": 90, "default": 60, "path": ["peek", "size", "width"] }
    ] })));
    let width = f.setting("peek.width").unwrap();
    let now = object(json!({ "peek": { "size": { "width": 70, "height": 50 }, "on": true } }));
    assert_eq!(width.value(&now), &json!(70));
    assert_eq!(
        Value::Object(width.patch(&json!(80), &now)),
        json!({ "peek": { "size": { "width": 80, "height": 50 }, "on": true } })
    );
    assert_eq!(
        Value::Object(width.patch(&Value::Null, &now)),
        json!({ "peek": { "size": { "height": 50 }, "on": true } })
    );
    assert_eq!(Value::Object(width.patch(&json!(80), &Object::new())), json!({ "peek": { "size": { "width": 80 } } }));
    assert_eq!(
        (width.read("80"), width.read("91"), width.read("NaN"), width.read("wide")),
        (Some(json!(80)), None, None, None)
    );
}

#[test]
fn a_line_says_whats_so_now() {
    let f = facts();
    let line = f.setting("archiveAfterHours").unwrap().line(&Object::new());
    assert!(line.starts_with("[archiveAfterHours] | Settings › Tabs › Archive unused tabs | now: After 12 hours (the default) | 12 After 12 hours"), "{line}");
    let sync = f.all.iter().find(|x| x.id == "sync").unwrap().line(&Object::new());
    assert!(sync.starts_with("Doesn't have: Sync between Macs"), "{sync}");
}

#[test]
fn keys_in_any_order_and_a_file_thats_broken() {
    let f = facts();
    assert!(f.has_keys("⇧⌘C") && f.has_keys("⌘⇧c") && !f.has_keys("⌘C"));
    for bad in [&b""[..], b"{", b"[]", b"{}", b"\xff"] {
        assert!(!set(bad, &[]), "and what was known stays");
    }
    // (A newer file's other parts and kinds are passed over.)
    let newer = read(br#"{"v":2,"looks":[1],"lines":[{"id":"x","kind":"smell","name":"X"},{"id":"a","kind":"thing","name":"A","words":[],"text":"It is."}]}"#);
    assert_eq!(newer.unwrap().all.len(), 1);
    let odd = Facts::from_json(&object(
        json!({ "lines": [1, {}, { "id": "a", "kind": "setting" }, { "kind": "key" }], "same": [1, [2]] }),
    ));
    assert_eq!((odd.all.len(), odd.all[0].name.as_str()), (1, "a"));
}

#[test]
fn ends_of_words_dont_matter() {
    for (a, b) in [
        ("tabs", "tab"),
        ("pinned", "pin"),
        ("archiving", "archive"),
        ("histories", "history"),
        ("closed", "close"),
        ("links", "linked"),
    ] {
        assert_eq!(words(a), words(b), "{a} {b}");
    }
    assert_eq!(words("archiveAfterHours"), words("archive after hours"));
}

#[test]
fn answers_and_lookup_use_the_keys_that_are_held_now() {
    let facts = Facts::from_json(&object(json!({
        "keyNames": { "ArrowRight": "→" },
        "lines": [
            { "kind": "key", "id": "nextSpace", "keys": "⌥⌘→", "commands": ["next-space"] },
            { "kind": "key", "id": "copy", "keys": "⇧⌘C", "commands": ["copy-url"] },
            { "kind": "key", "id": "settings", "keys": "⌘," }
        ]
    })));
    let settings = object(json!({ "shortcuts": { "nextSpace": "Ctrl+ArrowRight" }, "appKeys": { "copyUrl": "" } }));
    assert!(facts.has_keys("⌘,"));
    assert!(facts.find_now("⌥⌘→", 1, &settings, "").is_empty());
    let lines = facts.find_now("⌃→", 1, &settings, "");
    assert_eq!(lines[0].line(&settings), "nextSpace | ⌃→");
    assert_eq!(facts.all[1].line(&settings), "copy | no key");
    let c = crate::chat::claims::check("Press ⌃→. Or ⇧⌘C. Or ⌘⌥→. Open Settings with ⌘,.", &facts, &settings);
    assert_eq!(c.text, "Press ⌃→. Open Settings with ⌘,.");
}

#[test]
fn a_help_line_carries_no_sites_and_the_ai_cannot_change_its_own_switches() {
    let f =
        Facts::from_json(&object(json!({ "lines": [{ "kind": "setting", "id": "neverSleepSites", "form": "list" }] })));
    let line = f.all[0].line(&object(json!({ "neverSleepSites": ["hidden.example"] })));
    assert!(!line.contains("hidden") && line.contains("1 entry"));
    for id in ["smartAsk", "smartIntelligence", "aiEnabled", "askEnabled"] {
        assert!(crate::chat::steps::off_limits(id));
    }
    assert!(!crate::chat::steps::off_limits("askBeforeQuit"));
}

#[test]
fn theme_options_follow_the_window_unless_a_theme_was_named() {
    let facts = Facts::from_json(&object(json!({ "lines": [
        { "kind": "theme", "id": "p", "name": "Pebble" },
        { "kind": "theme", "id": "r", "name": "River" },
        { "kind": "thing", "id": "round", "name": "Corners", "themes": ["p"] },
        { "kind": "thing", "id": "sharp", "name": "Corners", "themes": ["r"] }
    ] })));
    let found = |text: &str| {
        facts
            .find_now(text, 5, &Object::new(), "p")
            .into_iter()
            .filter(|f| f.kind == Kind::Thing)
            .map(|f| f.id.as_str())
            .collect::<Vec<_>>()
    };
    assert_eq!(found("Corners"), ["round"]);
    assert_eq!(found("Corners in River"), ["sharp"]);
    assert_eq!(found("Corners in Riverbank"), ["round"]);
}

#[test]
fn a_size_takes_both_steps_and_a_named_choice_in_both_kinds_of_request() {
    use crate::chat::{block::Opening, prompt, tools};

    let f = facts();
    let instructions = prompt::system("Harbor", &Opening::with("Harbor", "abc234"), &f, false);
    assert!(instructions.contains("rows: +1, +2, -1, -2 or compact|normal|roomy"));
    let tools = tools::list("Harbor", &f);
    let schema = &tools.iter().find(|t| t["name"] == "change_theme").unwrap()["inputSchema"]["properties"];
    assert_eq!(schema["rows"]["anyOf"][0]["enum"], json!([-2, -1, 1, 2]));
    assert_eq!(schema["rows"]["anyOf"][1]["enum"], json!(["compact", "normal", "roomy"]));
}

#[test]
fn a_mac_library_on_windows_uses_the_shortcuts_held_by_windows() {
    let f = Facts::from_json(&object(json!({
        "os": "windows", "keyNames": { "ArrowDown": "↓" },
        "lines": [{ "kind": "key", "id": "next", "keys": "⌃⌥↓", "commands": ["next-tab"] }]
    })));
    let saved = object(json!({ "shortcuts": { "nextTab": "Alt+Meta+ArrowDown" } }));
    assert!(!f.has_keys_now("⌥⌘↓", &saved));
    assert_eq!(f.all[0].line(&saved), f.all[0].line(&Object::new()));
}
