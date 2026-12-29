// The themes made here, over a library on disk: made, worn, changed, copied, deleted, put back and let go.

use super::*;
use crate::library::changes::tests::{NOW, World};
use crate::session::app_settings;

const DAY: f64 = 86_400_000.0;

fn rainy(w: &World, space: Option<&str>) -> String {
    let values = json!({ "ground": "slate", "accent": "ice", "font": "serif", "rows": 1, "warmth": -1, "sparkle": 3 });
    let mut payload = json!({ "name": "Rainy Evening", "base": null, "values": values, "wish": "a theme like a rainy evening", "by": "asked" });
    if let Some(space) = space {
        payload["space"] = space.into();
    }
    let made = w.ask("theme.make", payload);
    assert_eq!(made["left"], json!(["sparkle"]), "what no theme has is left out, and said");
    made["theme"].as_str().unwrap().to_owned()
}

fn theme_of(w: &World, space: &str) -> Value {
    w.lib.item("spaces", space).unwrap().get("theme").cloned().unwrap_or(Value::Null)
}

#[test]
fn a_theme_made_worn_changed_deleted_and_put_back() {
    let w = World::new();
    let id = rainy(&w, Some("b"));
    assert!(id.len() == 13 && id.starts_with("made-"), "{id}");
    // Worn at once, drawn with its base, light or dark by its own settings.
    assert_eq!(theme_of(&w, "b"), *id);
    let base = w.lib.base_of(&id);
    assert!(BUILTINS.contains(&&*base));
    let look = json!({ "marginGround": "slate", "marginAccent": "ice", "marginFont": "serif", "marginRows": "roomy", "marginWarmth": -1 });
    assert_eq!(w.kept(&id), look);
    w.later(2.0 * 60_000.0);
    w.ask("theme.change", json!({ "theme": id, "parts": [{ "what": "light", "to": "dark" }], "by": "asked" }));
    w.lib.apply(&[json!({ "collection": "windows", "id": "2", "value": { "spaceId": "b" } })], w.now.get());
    assert_eq!(w.lib.space_appearance(2), Some("dark"));
    assert_eq!(w.lib.space_theme(2).as_deref(), Some(&*id));

    // Its list: its own look first, which can't be switched off. Original is the theme as it was made.
    let list = w.list(&id);
    assert_eq!((&list["name"], &list["base"]), (&json!("Rainy Evening"), &json!(base)));
    let ask = crate::chat::world::Theme::from_json(Some(&list));
    assert_eq!(ask.changes.len(), 1, "Ask can take back only the change after the theme was made");
    assert_eq!(ask.changes[0].parts, ["light"]);
    let made = &list["changes"][1];
    assert_eq!((&made["kind"], &made["fixed"], &made["name"]), (&json!("made"), &json!(true), &json!("Rainy Evening")));
    assert_eq!(w.ask("theme.turn", json!({ "rows": [made["id"]], "on": false }))["same"], true);
    w.ask("theme.back", json!({ "theme": id, "to": "original" }));
    assert_eq!(w.kept(&id), look);
    assert_eq!(w.list(&id)["original"], true);

    // Deleted: its space wears what it did before, and nothing asks for it any more.
    w.later(1000.0);
    let deleted = w.ask("theme.delete", json!({ "theme": id }));
    assert_eq!(deleted["spaces"], json!([{ "id": "b", "name": "Work" }]));
    assert_eq!((theme_of(&w, "b"), listed(&w.lib).len()), (json!("luna"), 0));
    assert!(!w.try_ask("theme.changes", json!({ "theme": id })).outcome.ok);
    assert_eq!(w.ask("theme.delete", json!({ "theme": id }))["same"], true);
    // Put back, with its list, where nothing else was chosen since.
    let back = w.ask("theme.delete", json!({ "theme": id, "back": true }));
    assert_eq!((&back["spaces"][0]["id"], theme_of(&w, "b")), (&json!("b"), json!(id)));
    assert_eq!((w.kept(&id), w.names(&id).len()), (look, 2));
    assert!(!w.try_ask("theme.delete", json!({ "theme": id, "back": true })).outcome.ok);
    assert!(!w.try_ask("theme.delete", json!({ "theme": "arcadia" })).outcome.ok, "a built-in stays");
}

#[test]
fn deleted_for_two_months_its_gone_with_its_list() {
    let w = World::new();
    let id = rainy(&w, Some("a"));
    let kept = rainy(&w, None);
    w.ask("theme.delete", json!({ "theme": id }));
    assert_eq!(theme_of(&w, "a"), Value::Null, "the space had none of its own");
    w.later(59.0 * DAY);
    app_settings::start(&w.lib);
    assert!(w.lib.item(MADE_THEMES, &id).is_some());
    w.later(2.0 * DAY);
    let w = w.again();
    app_settings::start(&w.lib);
    assert!(w.lib.item(MADE_THEMES, &id).is_none() && w.kept(&id).is_null());
    assert!(w.lib.live(CHANGES).values().all(|v| v["of"] == format!("theme:{kept}")), "only the other one's rows");
    assert_eq!(listed(&w.lib).len(), 1);
    w.ask("theme.delete", json!({ "theme": kept, "forever": true }));
    assert!(w.lib.live(CHANGES).is_empty() && w.lib.live(MADE_THEMES).is_empty());
}

#[test]
fn margins_undo_for_a_theme_made_named_and_deleted() {
    let w = World::new();
    let id = rainy(&w, Some("b"));
    w.ask("theme.name", json!({ "theme": id, "name": "Wet Leaves" }));
    w.ask("theme.delete", json!({ "theme": id }));
    let state: Value = serde_json::from_str(&w.lib.state_text(None, "")).unwrap();
    assert_eq!(state["undo"]["words"], "Deleted “Wet Leaves”", "the one that takes something away says so");
    w.undo();
    assert_eq!((theme_of(&w, "b"), name(&w.lib, &id)), (json!(id), json!("Wet Leaves")));
    w.undo();
    assert_eq!(name(&w.lib, &id), "Rainy Evening");
    w.undo();
    assert_eq!((theme_of(&w, "b"), listed(&w.lib).len()), (json!("luna"), 0), "not made after all");
}

#[test]
fn only_here_and_a_copy_of_ones_own() {
    let w = World::new();
    w.hand("arcadia", json!({ "marginRows": "roomy", "sidebarWidth": 310 }));
    w.later(120_000.0);
    let warm = w.ask(
        "theme.change",
        json!({ "parts": [{ "what": "warmth", "by": 1 }], "by": "asked", "wish": "warmer, only here" }),
    );
    let before = w.kept("arcadia");
    let made =
        w.ask("theme.make", json!({ "copy": "arcadia", "row": warm["change"], "space": "a", "name": "Arcadia, Home" }));
    let id = made["theme"].as_str().unwrap();
    // The space looks as it did; every other one in Arcadia is without that change.
    assert_eq!((w.kept(id), theme_of(&w, "a")), (before.clone(), json!(id)));
    assert_eq!(w.kept("arcadia"), json!({ "marginRows": "roomy", "sidebarWidth": 310 }));
    assert_eq!(w.names(id), ["Warmer colors", "Bigger rows", "- Arcadia, Home"]);
    assert_eq!(w.names("arcadia"), ["- Warmer colors", "Bigger rows"]);
    // Its changes are its own from now on.
    let rows = w.list(id)["changes"].clone();
    w.ask("theme.turn", json!({ "rows": [rows[0]["id"]], "on": false }));
    assert_eq!(w.names("arcadia"), ["- Warmer colors", "Bigger rows"]);
    w.undo();
    w.undo();
    assert_eq!((w.kept("arcadia"), theme_of(&w, "a")), (before, Value::Null), "all of it taken back");
    // A copy without a name of its own is called as the one it's from, numbered.
    let first = rainy(&w, None);
    let copy = w.ask("theme.make", json!({ "copy": first }));
    assert_eq!((&copy["name"], w.kept(copy["theme"].as_str().unwrap())), (&json!("Rainy Evening 2"), w.kept(&first)));
}

#[test]
fn what_cant_be_made_is_refused_and_nothing_is_left_of_it() {
    let w = World::new();
    let was = w.lib.values();
    for (key, bad) in
        [("base", "nope"), ("base", "made-nothing1"), ("space", "nope"), ("copy", "made-nothing1"), ("copy", "nope")]
    {
        let out = w.try_ask("theme.make", json!({ "name": "X", "values": {}, key: bad }));
        assert!(!out.outcome.ok, "{key}: {bad}");
    }
    assert!(!w.try_ask("theme.make", json!({ "copy": "arcadia", "row": "gone", "space": "a" })).outcome.ok);
    assert_eq!(w.lib.values(), was);
    for n in 0..MADE_MAX {
        w.ask("theme.make", json!({ "name": format!("T{n}"), "values": {} }));
    }
    assert!(!w.try_ask("theme.make", json!({ "name": "one more" })).outcome.ok);
    assert_eq!(listed(&w.lib).len(), MADE_MAX);
    let first = listed(&w.lib)[0]["id"].clone();
    w.ask("theme.delete", json!({ "theme": first }));
    let replaced = w.ask("theme.make", json!({ "name": "Another", "values": {} }));
    assert!(!w.try_ask("theme.delete", json!({ "theme": first, "back": true })).outcome.ok);
    let undo = json!({ "made": first, "back": true });
    assert!(taken_back(&w.lib, first.as_str().unwrap(), &undo, w.now.get()).is_none());
    assert_eq!(listed(&w.lib).len(), MADE_MAX);
    assert!(is_live(&w.lib, replaced["theme"].as_str().unwrap()));
}

#[test]
fn a_page_is_told_of_the_themes_made_here() {
    let w = World::new();
    let empty = app_settings::settings_tail(&w.lib, &Default::default());
    assert!(!empty.contains("madeThemes"), "none: the state says nothing of them");
    let id = rainy(&w, None);
    w.later(10.0);
    let gone = rainy(&w, None);
    w.ask("theme.delete", json!({ "theme": gone }));
    let tail = app_settings::settings_tail(&w.lib, &Default::default());
    let state: Value = serde_json::from_str(&format!("{{{tail}}}")).unwrap();
    let base = w.lib.base_of(&id);
    let told = json!([{ "base": base, "id": id, "name": "Rainy Evening", "at": NOW as i64, "wish": "a theme like a rainy evening" }]);
    assert_eq!(state["madeThemes"], told);
    assert_eq!(state["settings"]["themes"][&id]["marginGround"], "slate", "drawn as any theme's options are");
}

#[test]
fn an_older_margins_library_and_a_broken_one() {
    let w = World::new();
    let id = rainy(&w, Some("b"));
    // A base that isn't there any more, or no base at all: Arcadia, and nothing is lost.
    let mut value = w.lib.item(MADE_THEMES, &id).unwrap();
    value["base"] = "a-theme-taken-out".into();
    w.lib.apply(&[json!({ "collection": MADE_THEMES, "id": id, "value": value })], w.now.get());
    app_settings::start(&w.lib);
    assert_eq!((w.lib.base_of(&id), &w.kept(&id)["marginGround"]), ("arcadia".into(), &json!("slate")));
    for broken in [json!(7), json!({}), json!({ "name": 3, "at": "x" })] {
        w.lib.apply(&[json!({ "collection": MADE_THEMES, "id": id, "value": broken })], w.now.get());
        app_settings::start(&w.lib);
        let _ = (listed(&w.lib), w.list(&id), w.lib.space_appearance(1));
    }
}

#[test]
fn a_copy_never_crowds_another_themes_side_out_and_a_forgotten_theme_frees_its_place() {
    use crate::session::window_source::THEMES_MAX;
    let w = World::new();
    let mut sides = serde_json::Map::new();
    sides.insert("arcadia".into(), "right".into());
    for n in 1..THEMES_MAX {
        sides.insert(format!("theme-{n}"), "left".into());
    }
    w.set(json!({ "sidebarSides": sides }));
    let copy = || w.try_ask("theme.make", json!({ "copy": "arcadia", "space": "a" }));
    assert!(!copy().outcome.ok);
    assert_eq!(w.lib.item(SETTINGS, "sidebarSides"), Some(json!(sides)));
    assert!(listed(&w.lib).is_empty() && theme_of(&w, "a").is_null());
    sides.shift_remove("theme-1");
    sides.shift_remove("theme-2");
    w.set(json!({ "sidebarSides": sides }));
    let a = copy().outcome.result["theme"].clone();
    let b = copy().outcome.result["theme"].clone();
    assert!(a.is_string() && b.is_string());
    for id in [&a, &b] {
        w.ask("theme.delete", json!({ "theme": id }));
        assert_eq!(w.lib.item(SETTINGS, "sidebarSides").unwrap()[id.as_str().unwrap()], "right");
    }
    w.later(61.0 * DAY);
    assert!(app_settings::start(&w.lib));
    assert_eq!(w.lib.item(SETTINGS, "sidebarSides"), Some(json!(sides)));
    assert!(!app_settings::start(&w.lib));
}

#[test]
fn deleting_just_the_changes_keeps_the_theme_and_its_own_look() {
    let w = World::new();
    let made = rainy(&w, Some("b"));
    for flags in [
        json!({ "changes": "true" }),
        json!({ "back": true, "forever": true }),
        json!({ "changes": true, "forever": true }),
    ] {
        let mut payload = flags;
        payload["theme"] = made.clone().into();
        assert!(!w.try_ask("theme.delete", payload).outcome.ok);
        assert!(is_live(&w.lib, &made));
    }
    for id in ["arcadia", made.as_str()] {
        let original = w.kept(id);
        w.hand(id, json!({ "marginGap": 15 }));
        let first = w.list(id)["changes"][0]["id"].clone();
        w.ask("theme.back", json!({ "theme": id, "to": "original" }));
        w.hand(id, json!({ "marginText": "large" }));
        assert_eq!(
            w.ask("theme.look", json!({ "theme": id, "to": "original" }))["values"],
            Value::Object(original.as_object().cloned().unwrap_or_default())
        );
        w.ask("theme.delete", json!({ "theme": id, "changes": true }));
        assert_eq!(w.kept(id), original);
        assert_eq!(w.list(id)["turns"], json!([]));
        assert_eq!(w.names(id).len(), usize::from(id == made));
        assert!(!w.try_ask("theme.turn", json!({ "rows": [first], "on": true })).outcome.ok);
    }
    assert_eq!(theme_of(&w, "b"), made);
    assert_eq!(listed(&w.lib).len(), 1);
    assert_eq!(w.list(&made)["changes"][0]["fixed"], true);
}

#[test]
fn copying_a_long_list_keeps_the_look_and_holds_all_lists_to_their_limit() {
    use crate::library::changes::{ALL_MAX, ROWS_MAX};
    let w = World::new();
    // Just below the total; the copy alone puts it over.
    let rows = (0..ALL_MAX - 50)
        .map(|i| {
            let theme = if i < ROWS_MAX { "arcadia".into() } else { format!("other-{}", i / ROWS_MAX) };
            let row = json!({ "of": format!("theme:{theme}"), "at": i, "by": "hand", "name": "A change",
            "parts": [{ "what": "gap", "to": 9 + i % 10, "on": true }] });
            json!({ "collection": CHANGES, "id": format!("e-{i}"), "value": row })
        })
        .collect::<Vec<_>>();
    w.lib.apply(&rows, NOW - 1000.0);
    let result = w.ask("theme.make", json!({ "copy": "arcadia" }));
    let copy = result["theme"].as_str().unwrap();
    let all = w.lib.live(CHANGES);
    assert_eq!(all.values().filter(|v| v["kind"] != "mark").count(), ALL_MAX);
    assert_eq!(w.kept(copy), json!({ "marginGap": 18 }));
    w.in_line(copy);
}

#[test]
fn put_my_changes_back_on_a_copy_only_restores_its_own_rows() {
    let w = World::new();
    w.hand("arcadia", json!({ "marginRows": "roomy", "marginText": "large" }));
    let original = w.ask("theme.back", json!({ "theme": "arcadia", "to": "original" }));
    let made = w.ask("theme.make", json!({ "copy": "arcadia", "space": "b" }));
    let id = made["theme"].as_str().unwrap();
    let turn = &w.list(id)["turns"][0]["id"];
    assert!(turn.is_string() && turn != &original["change"]);
    w.ask("theme.turn", json!({ "rows": [turn], "on": false }));
    assert_eq!(w.kept(id), json!({ "marginRows": "roomy", "marginText": "large" }));
    assert!(w.kept("arcadia").is_null());
    assert_eq!(w.list("arcadia")["turns"][0]["id"], original["change"]);
}

#[test]
fn making_deleting_and_restoring_a_theme_keeps_both_personal_and_inherited_backgrounds() {
    let w = World::new();
    w.lib.set_themes([]);
    let paint = |space: &str, color: &str| {
        w.ask("renameSpace", json!({ "spaceId": space, "color": color, "background": { "colors": [color] } }));
    };
    let first = |space: &str| w.lib.item("spaces", space).unwrap()["background"]["colors"][0].clone();
    paint("a", "#111111");
    paint("b", "#222222");
    let id = rainy(&w, Some("b"));
    assert_eq!(first("b"), Value::Null);
    assert!(w.set(json!({ "theme": id })));
    assert_eq!(first("a"), Value::Null);
    paint("a", "#333333");
    paint("b", "#444444");
    w.ask("theme.delete", json!({ "theme": id }));
    assert_eq!((first("a"), first("b")), (json!("#111111"), json!("#222222")));
    w.ask("theme.delete", json!({ "theme": id, "back": true }));
    assert_eq!((first("a"), first("b")), (json!("#333333"), json!("#444444")));
}

#[test]
fn a_theme_changed_by_ask_takes_its_background_with_it_on_undo() {
    let w = World::new();
    w.ask("renameSpace", json!({ "spaceId": "a", "background": { "colors": ["#abc123"] } }));
    let sent = json!({ "patch": { "theme": "luna", "firstStart": true }, "by": "asked" });
    assert!(app_settings::perform(&w.lib, "updateSettings", &sent, w.now.get()));
    assert!(w.lib.item(SETTINGS, "firstStart").is_none());
    assert!(w.lib.item("spaces", "a").unwrap().get("background").is_none());
    w.undo();
    assert_eq!(w.lib.item("spaces", "a").unwrap()["background"]["colors"][0], "#abc123");
}

#[test]
fn one_undo_puts_back_a_spaces_name_theme_color_and_remembered_backgrounds() {
    let w = World::new();
    let paint = |c: &str| json!({ "colors": [c] });
    w.ask("renameSpace", json!({ "spaceId": "a", "color": "#abcdef", "background": paint("#abcdef") }));
    w.ask("setSpaceTheme", json!({ "spaceId": "a", "theme": "luna" }));
    let before = w.lib.item("spaces", "a").unwrap();
    assert_eq!(before["painted"], true);
    let group = json!({ "words": "Changed Space", "group": "editor-1", "window": 1 });
    w.ask("renameSpace", json!({ "spaceId": "a", "name": "Reading", "undo": group }));
    w.ask(
        "renameSpace",
        json!({ "spaceId": "a", "color": "#987654", "background": paint("#987654"), "painted": false, "undo": group }),
    );
    w.ask("setSpaceTheme", json!({ "spaceId": "a", "theme": "arcadia", "undo": group }));
    assert_eq!(w.lib.item("spaces", "a").unwrap()["background"]["colors"][0], "#abcdef");
    w.undo();
    assert_eq!(w.lib.item("spaces", "a").unwrap(), before);
}
