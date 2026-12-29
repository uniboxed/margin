// model/spaces.rs against model.ts (M:1087-1155, 1422-1455), read line by line: the spaces' rules and deleteSpace's
// cascade. The shared vectors' steps of the actions over them run through the real actions (actions_tests.rs).

use super::*;
use crate::library::js::CodePointOrder;
use crate::library::model::Arg;
use crate::library::model::order;
use crate::library::state::state_of;
use serde_json::{Value, json};

fn lib(v: Value) -> LibState {
    state_of(v.as_object().unwrap(), &CodePointOrder)
}

/// `update_space` with nothing said of `painted`.
fn update_space(
    s: &LibState,
    id: &str,
    name: Arg<'_>,
    emoji: Arg<'_>,
    color: Arg<'_>,
    theme: Arg<'_>,
    background: Arg<'_>,
) -> LibState {
    super::update_space(s, id, name, emoji, color, theme, background, Arg::Undefined)
}

fn space_ids(s: &LibState) -> Vec<&str> {
    s.spaces.iter().map(|sp| &*sp.id).collect()
}

fn three() -> LibState {
    lib(json!({
        "spaces": {
            "a": { "name": "A", "emoji": "🅰", "color": "red", "order": 0, "theme": "pixel" },
            "b": { "name": "B", "order": 1 }, "c": { "name": "C", "order": 2 },
        },
        "windows": { "10": { "spaceId": "a" }, "2": { "spaceId": "b" } },
    }))
}

#[test]
fn set_active_space_keeps_js_key_order() {
    let s = three();
    assert!(set_active_space(&s, "7", "zz").same(&s), "no such space");
    let next = set_active_space(&s, "7", "c");
    assert_eq!(
        next.windows.iter().map(|(w, sp)| (&**w, &**sp)).collect::<Vec<_>>(),
        [("2", "b"), ("7", "c"), ("10", "a")]
    );
    let next = set_active_space(&next, "w", "a");
    assert_eq!(next.windows.keys().map(|k| &**k).collect::<Vec<_>>(), ["2", "7", "10", "w"]);
    let next = set_active_space(&set_active_space(&next, "v", "a"), "w", "b");
    assert_eq!(next.windows.keys().map(|k| &**k).collect::<Vec<_>>(), ["2", "7", "10", "w", "v"], "w kept its place");
    let again = set_active_space(&s, "2", "b");
    assert!(!again.same(&s) && again == s, "made anew though equal, as M's spread");
}

#[test]
fn creating_a_space() {
    let s = three();
    let (null, zero, five, obj) = (json!(null), json!(0), json!(5), json!({}));
    let next =
        create_space(&s, "n", Arg::Str("  Work \u{feff}"), Arg::Undefined, Arg::Value(&zero), Some("arcadia")).unwrap();
    let n = next.spaces.last().unwrap();
    assert_eq!(
        (&*n.id, &*n.name, &*n.emoji, &*n.color, n.theme.as_deref(), &*n.browser, n.profile.as_deref()),
        ("n", "Work", "✨", "#00b894", Some("arcadia"), "safari", None)
    );
    assert_eq!(space_ids(&next), ["a", "b", "c", "n"]);
    let n = create_space(&s, "n", Arg::Value(&null), Arg::Str(" e "), Arg::Str(""), Some("Pixel")).unwrap();
    let n = n.spaces.last().unwrap();
    assert_eq!((&*n.name, &*n.emoji, &*n.color, n.theme.as_deref()), ("New space", " e ", "#00b894", None));
    let plain = create_space(&s, "n", Arg::Str("Plain"), Arg::Value(&null), Arg::Undefined, None).unwrap();
    assert_eq!(&*plain.spaces.last().unwrap().emoji, "", "asked for with no icon: none");
    assert_eq!(
        &*create_space(&s, "n", Arg::Str(" \t"), Arg::Undefined, Arg::Undefined, None).unwrap().spaces[3].name,
        "New space"
    );
    for bad in [&five, &obj, &json!(true), &json!([])] {
        assert_eq!(
            create_space(&s, "n", Arg::Value(bad), Arg::Undefined, Arg::Undefined, None).err(),
            Some(CREATE_SPACE_NAME_THROWS)
        );
    }
    // A truthy emoji that's no string: JS stores it as given; the typed space holds what its next reading is.
    let n = create_space(&s, "n", Arg::Undefined, Arg::Value(&five), Arg::Value(&obj), None).unwrap();
    assert_eq!((&*n.spaces[3].emoji, &*n.spaces[3].color), ("", ""));
}

#[test]
fn ordering_spaces() {
    let s = three();
    assert!(order_spaces(&s, &["a", "b", "c"]).same(&s));
    assert!(order_spaces(&s, &[]).same(&s));
    assert!(order_spaces(&s, &["zz", "a"]).same(&s), "unknown ids rank nothing");
    assert_eq!(space_ids(&order_spaces(&s, &["c"])), ["c", "a", "b"], "the rest after, in their order");
    assert_eq!(space_ids(&order_spaces(&s, &["c", "b", "a", "c"])), ["b", "a", "c"], "twice: its last place");
    let next = order_spaces(&s, &["b", "a"]);
    assert!(Rc::ptr_eq(&next.spaces[1], &s.spaces[0]), "the spaces themselves, moved");
}

#[test]
fn updating_a_space() {
    let s = three();
    let (null, five) = (json!(null), json!(5));
    let next =
        update_space(&s, "a", Arg::Str(" New "), Arg::Str(" "), Arg::Value(&five), Arg::Undefined, Arg::Undefined);
    let a = &next.spaces[0];
    assert_eq!((&*a.name, &*a.emoji, &*a.color, a.theme.as_deref()), ("New", "🅰", "red", Some("pixel")));
    assert!(Rc::ptr_eq(&next.spaces[1], &s.spaces[1]) && !Rc::ptr_eq(&next.spaces, &s.spaces));
    assert_eq!(
        update_space(&s, "a", Arg::Undefined, Arg::Undefined, Arg::Undefined, Arg::Value(&null), Arg::Undefined).spaces
            [0]
        .theme,
        None
    );
    assert_eq!(
        update_space(&s, "a", Arg::Undefined, Arg::Undefined, Arg::Undefined, Arg::Str("Pixel"), Arg::Undefined).spaces
            [0]
        .theme
        .as_deref(),
        Some("pixel")
    );
    assert_eq!(
        update_space(&s, "a", Arg::Undefined, Arg::Undefined, Arg::Undefined, Arg::Str(""), Arg::Undefined).spaces[0]
            .theme
            .as_deref(),
        Some("pixel")
    );
    assert_eq!(
        update_space(&s, "b", Arg::Undefined, Arg::Undefined, Arg::Undefined, Arg::Str("liquid-glass"), Arg::Undefined)
            .spaces[1]
            .theme
            .as_deref(),
        Some("liquid-glass")
    );
    let same = update_space(&s, "zz", Arg::Str("x"), Arg::Undefined, Arg::Undefined, Arg::Undefined, Arg::Undefined);
    assert!(!same.same(&s) && same == s, "no such space: a new list all the same (M's map)");
}

/// Space `a` (deleted into `b`, the first left): its pins p1 (b has its address: dropped) and p2 (moved), its folder fa
/// (moved after b's own top level) holding p3; items bound to p1 (unbound) and to p2 (kept); an archive entry, a split, a
/// link rule, windows.
fn cascade() -> LibState {
    lib(json!({
        "spaces": { "b": { "name": "B", "order": 0 }, "a": { "name": "A", "order": 1 }, "c": { "name": "C", "order": 2 } },
        "pins": {
            "pb": { "spaceId": "b", "url": "https://one/", "pos": 0 },
            "p1": { "spaceId": "a", "url": "https://one/", "pos": 0 },
            "p2": { "spaceId": "a", "url": "https://two/", "pos": 2 },
            "p2b": { "spaceId": "a", "url": "https://two/", "pos": 3 },
            "p3": { "spaceId": "a", "url": "https://three/", "pos": 0, "folderId": "fa" },
            "pc": { "spaceId": "c", "url": "https://two/", "pos": 0 },
        },
        "folders": {
            "fb": { "spaceId": "b", "name": "F", "pos": 1 },
            "fa": { "spaceId": "a", "name": "F", "pos": 1 },
        },
        "tabs": {
            "t-1": { "url": "https://one/", "spaceId": "a", "pinnedBy": "p1" },
            "t-2": { "url": "https://two/", "spaceId": "a", "pinnedBy": "p2" },
            "t-3": { "url": "https://x/", "spaceId": "c" },
        },
        "archive": { "a-1": { "url": "https://old/", "spaceId": "a", "closedAt": 2 }, "a-2": { "url": "https://o/", "spaceId": "c", "closedAt": 1 } },
        "splits": { "spv-1": { "spaceId": "a", "panes": ["t-1", "t-2"] } },
        "airTraffic": { "atc-1": { "pattern": "a.com", "spaceId": "a" }, "atc-2": { "pattern": "c.com", "spaceId": "c" } },
        "windows": { "1": { "spaceId": "a" }, "2": { "spaceId": "c" } },
    }))
}

#[test]
fn delete_space_cascades_into_the_first_space_left() {
    let s = cascade();
    assert!(delete_space(&s, "zz").same(&s));
    let one = lib(json!({ "spaces": { "a": {} } }));
    assert!(delete_space(&one, "a").same(&one), "the last space");
    let next = delete_space(&s, "a");
    assert_eq!(space_ids(&next), ["b", "c"]);
    let pins: Vec<(&str, &str, Option<&str>, Option<f64>)> =
        next.pins.iter().map(|p| (&*p.id, &*p.space_id, p.folder_id.as_deref(), p.pos)).collect();
    assert_eq!(
        pins,
        [
            ("pb", "b", None, Some(0.0)),
            ("pc", "c", None, Some(0.0)),
            ("p2", "b", None, Some(3.0)),
            ("p3", "b", Some("fa"), Some(0.0)),
        ],
        "p1 (b has its address) and p2b (p2 took it) dropped; p2 after b's own and fa"
    );
    assert!(Rc::ptr_eq(&next.pins[1], &s.pins[5]), "another space's pin as it was");
    let folders: Vec<(&str, &str, Option<f64>)> = next.folders.iter().map(|f| (&*f.id, &*f.space_id, f.pos)).collect();
    assert_eq!(folders, [("fb", "b", Some(1.0)), ("fa", "b", Some(2.0))]);
    assert_eq!(order::pin_order(&next, "b", None).iter().map(|e| &*e.id).collect::<Vec<_>>(), ["pb", "fb", "fa", "p2"]);
    let k = |id: &str| next.kept.get(id).unwrap().clone();
    assert_eq!((&*k("t-1").space_id, k("t-1").pinned_by.as_deref()), ("b", None), "its pin dropped: unbound");
    assert_eq!((&*k("t-2").space_id, k("t-2").pinned_by.as_deref()), ("b", Some("p2")));
    assert!(Rc::ptr_eq(next.kept.get("t-3").unwrap(), s.kept.get("t-3").unwrap()));
    assert_eq!(next.archive.iter().map(|a| &*a.space_id).collect::<Vec<_>>(), ["b", "c"]);
    assert_eq!(&*next.splits[0].space_id, "b");
    assert_eq!(next.air_traffic.iter().map(|r| &*r.id).collect::<Vec<_>>(), ["atc-2"], "its link rules dropped");
    assert_eq!(next.windows.iter().map(|(w, sp)| (&**w, &**sp)).collect::<Vec<_>>(), [("1", "b"), ("2", "c")]);
    // None to move: the lists made anew all the same, but the link rules and splits when there are none.
    let bare = lib(json!({ "spaces": { "a": {}, "b": {} } }));
    let next = delete_space(&bare, "b");
    assert!(Rc::ptr_eq(&next.air_traffic, &bare.air_traffic) && Rc::ptr_eq(&next.splits, &bare.splits));
    assert!(!Rc::ptr_eq(&next.archive, &bare.archive));
}

#[test]
fn a_space_s_background_set_cleared_or_kept() {
    let s = three();
    let set = |s: &LibState, b: Arg<'_>| {
        update_space(s, "a", Arg::Undefined, Arg::Undefined, Arg::Undefined, Arg::Undefined, b)
    };
    let given = json!({ "colors": ["#F7C7D3"], "amount": 0.47 });
    let next = set(&s, Arg::Value(&given));
    let b = next.spaces[0].background.clone().expect("an object: set");
    assert_eq!(
        (&*b.colors[0], b.amount, b.wheel, b.intensity),
        ("#f7c7d3", 0.45, "analogous", 0.5),
        "as background_of reads it"
    );
    assert_eq!(next.spaces[0].theme, s.spaces[0].theme, "the rest as it was");
    for keep in [json!("x"), json!(5), json!([{ "colors": ["#111111"] }]), json!(true)] {
        assert_eq!(set(&next, Arg::Value(&keep)).spaces[0].background, next.spaces[0].background, "{keep}: kept");
    }
    assert_eq!(set(&next, Arg::Undefined).spaces[0].background, next.spaces[0].background, "left out: kept");
    assert_eq!(set(&next, Arg::Str("{}")).spaces[0].background, next.spaces[0].background, "a string: kept");
    let (null, none) = (json!(null), json!({ "colors": ["nope"] }));
    assert_eq!(set(&next, Arg::Value(&null)).spaces[0].background, None, "null: none, the theme's own");
    assert_eq!(set(&next, Arg::Value(&none)).spaces[0].background, None, "an object with no colour or picture: none");
    let dark = json!({ "colors": [], "appearance": "dark" });
    let alone = set(&next, Arg::Value(&dark)).spaces[0].background.clone().expect("a light or dark alone: set");
    assert_eq!((alone.colors.len(), alone.appearance), (0, "dark"), "its appearance, no colour");
    let made = create_space(&next, "n", Arg::Str("N"), Arg::Undefined, Arg::Undefined, None).unwrap();
    assert_eq!(made.spaces[3].background, None, "a new space: none, whatever the others have");
}

// ---- a background for each theme --------------------------------------------------------------------------------

fn themed(s: &LibState, theme: Option<&str>) -> LibState {
    let theme = theme.map_or(Arg::Value(&Value::Null), Arg::Str);
    update_space(s, "a", Arg::Undefined, Arg::Undefined, Arg::Undefined, theme, Arg::Undefined)
}

fn painted(s: &LibState, color: &str, background: Value) -> LibState {
    let bg = if background.is_null() { Arg::Value(&Value::Null) } else { Arg::Value(&background) };
    update_space(s, "a", Arg::Undefined, Arg::Undefined, Arg::Str(color), Arg::Undefined, bg)
}

/// Space `a`'s first colour in the background, its own colour, the themes it has left.
fn look(s: &LibState) -> (Option<String>, String, Vec<String>) {
    let a = &s.spaces[0];
    let bg = a.background.as_ref().map(|b| b.colors.first().map_or("none", |c| c).to_string());
    (bg, a.color.to_string(), a.looks.iter().map(|l| l.theme.to_string()).collect())
}

#[test]
fn each_theme_of_a_space_has_its_own_background() {
    let some = |s: &str| Some(s.to_string());
    let left = |l: &[&str]| l.iter().map(|x| x.to_string()).collect::<Vec<_>>();
    let s = painted(&three(), "#ff8800", json!({ "colors": ["#ff8800"] }));
    let dots = themed(&s, Some("dots"));
    assert_eq!(
        look(&dots),
        (None, "#ff8800".into(), left(&["pixel"])),
        "a new theme: its own ground, the space's color"
    );
    let dots = painted(&dots, "#0044ff", json!({ "colors": ["#0044ff"], "appearance": "dark" }));
    assert_eq!(look(&dots).2, left(&["pixel"]), "painted in the theme it's in: nothing remembered yet");
    let back = themed(&dots, Some("pixel"));
    assert_eq!(look(&back), (some("#ff8800"), "#ff8800".into(), left(&["dots"])), "back as it was, its color too");
    assert_eq!(look(&themed(&back, Some("dots"))), (some("#0044ff"), "#0044ff".into(), left(&["pixel"])));
    // None there is remembered as none, with the color it had.
    let none = themed(
        &painted(
            &themed(&painted(&three(), "#111111", json!(null)), Some("dots")),
            "#222222",
            json!({ "colors": ["#222222"] }),
        ),
        Some("pixel"),
    );
    assert_eq!(look(&none), (None, "#111111".into(), left(&["dots"])));
    // The same theme again, by its name or by none: nothing changes.
    assert_eq!(themed(&back, Some("pixel")), back);
    let own = LibState { theme: Some("pixel".into()), ..back.clone() };
    let followed = themed(&own, None);
    assert_eq!(
        (look(&followed), followed.spaces[0].theme.as_deref()),
        (look(&back), None),
        "the profile's is the same"
    );
    // Tried and put back: as it was, but for the theme that was tried.
    let tried = themed(&themed(&s, Some("luna")), Some("pixel"));
    assert_eq!((look(&tried).0, look(&tried).1), (look(&s).0, look(&s).1));
}

#[test]
fn a_theme_and_a_background_given_together() {
    let s = painted(&three(), "#ff8800", json!({ "colors": ["#ff8800"] }));
    let bg = json!({ "colors": ["#00aa55"] });
    let next =
        update_space(&s, "a", Arg::Undefined, Arg::Undefined, Arg::Str("#00aa55"), Arg::Str("dots"), Arg::Value(&bg));
    assert_eq!(look(&next), (Some("#00aa55".into()), "#00aa55".into(), vec!["pixel".into()]), "the new theme's");
    assert_eq!(look(&themed(&next, Some("pixel"))).0, Some("#ff8800".into()));
    // The space editor sends the color it opened with: the theme it goes back to has its own all the same.
    let again =
        update_space(&next, "a", Arg::Str("A"), Arg::Undefined, Arg::Str("#00aa55"), Arg::Str("pixel"), Arg::Undefined);
    assert_eq!(look(&again).1, "#ff8800");
}

#[test]
fn a_color_picked_for_a_background_is_not_what_the_next_theme_is_drawn_in() {
    let paint = |s: &LibState| (s.spaces[0].color.to_string(), s.spaces[0].painted);
    let said = |s: &LibState, color: &str, background: Value, painted: bool| {
        let (bg, painted) = (Arg::Value(&background), Value::Bool(painted));
        super::update_space(
            s,
            "a",
            Arg::Undefined,
            Arg::Undefined,
            Arg::Str(color),
            Arg::Undefined,
            bg,
            Arg::Value(&painted),
        )
    };
    let s = painted(&three(), "#ff8800", json!({ "colors": ["#ff8800", "#00aa55"] }));
    assert_eq!(paint(&s), ("#ff8800".into(), false), "shown with that background: the window's");
    let dots = themed(&s, Some("dots"));
    assert_eq!(paint(&dots), ("#ff8800".into(), true), "still known by it, not drawn in it");
    assert!(themed(&dots, Some("luna")).spaces[0].painted, "nor in the one after that");
    assert_eq!(paint(&themed(&dots, Some("pixel"))), ("#ff8800".into(), false), "back as it was");
    // A color of the space's own is what each theme is drawn in, as ever.
    let own = painted(&three(), "#111111", json!(null));
    assert!(!themed(&own, Some("dots")).spaces[0].painted);
    let picture = painted(&three(), "#111111", json!({ "colors": ["#ff8800"] }));
    assert!(!themed(&picture, Some("dots")).spaces[0].painted, "a color that isn't the background's");
    // The background taken away: said, or by what was there.
    assert_eq!(paint(&said(&s, "#ff8800", json!(null), true)), ("#ff8800".into(), true));
    assert_eq!(paint(&painted(&s, "#ff8800", json!(null))), ("#ff8800".into(), true));
    assert_eq!(paint(&said(&s, "#111111", json!(null), false)), ("#111111".into(), false), "the one it had before");
    // A color picked for the space again: its own.
    let same = super::update_space(
        &dots,
        "a",
        Arg::Undefined,
        Arg::Undefined,
        Arg::Str("#ff8800"),
        Arg::Undefined,
        Arg::Undefined,
        Arg::Value(&json!(false)),
    );
    assert_eq!(paint(&same), ("#ff8800".into(), false));
    assert_eq!(paint(&painted(&dots, "#0044ff", json!(null))), ("#0044ff".into(), false));
    let named =
        update_space(&dots, "a", Arg::Str("New"), Arg::Undefined, Arg::Str("#ff8800"), Arg::Undefined, Arg::Undefined);
    assert!(named.spaces[0].painted, "a new name, its color sent with it: nothing changed");
    // Never with a background's colors, whatever's said; with a light or dark alone, as it was.
    assert!(!said(&dots, "#0044ff", json!({ "colors": ["#0044ff"] }), true).spaces[0].painted);
    assert!(said(&dots, "#ff8800", json!({ "colors": [], "appearance": "dark" }), true).spaces[0].painted);
    // Remembered with a theme, as the rest.
    let back = themed(&themed(&dots, Some("luna")), Some("dots"));
    assert!(back.spaces[0].painted && back.spaces[0].looks.iter().any(|l| &*l.theme == "luna" && l.painted));
}

#[test]
fn a_space_that_names_a_theme_margin_hasn_t() {
    let gone = LibState {
        added: Some(Rc::new(["mine".into()].into())),
        ..lib(json!({ "spaces": { "a": { "name": "A", "order": 0, "theme": "gone", "color": "#ff8800",
            "background": { "colors": ["#ff8800"] } } } }))
    };
    assert_eq!(&*gone.theme_of(&gone.spaces[0]), "arcadia", "as it's drawn");
    // Its name changed in the space editor, which sends no theme then.
    let named = update_space(
        &gone,
        "a",
        Arg::Str("New"),
        Arg::Undefined,
        Arg::Str("#ff8800"),
        Arg::Value(&Value::Null),
        Arg::Undefined,
    );
    assert_eq!((look(&named).0, named.spaces[0].theme.as_deref()), (Some("#ff8800".into()), None), "it stays");
    let forgotten = forget_theme(&gone, "gone");
    assert_eq!(look(&forgotten).0, Some("#ff8800".into()), "already gone: keep the fallback's background");
    let back = themed(&themed(&gone, Some("dots")), Some("arcadia"));
    assert_eq!(look(&back).0, Some("#ff8800".into()), "and comes back with the theme it was seen in");
    // Added after all: another theme for the space, with its own ground; gone again, the one before.
    let there = set_added(&gone, Rc::new(["mine".into(), "gone".into()].into()));
    assert_eq!((look(&there).0, &*there.theme_of(&there.spaces[0])), (None, "gone"));
    assert_eq!(look(&set_added(&there, Rc::default())).0, Some("#ff8800".into()));
    assert!(set_added(&gone, Rc::default()).spaces[0].background.is_some(), "one no space names: nothing");
    // The profile's, gone the same way, isn't a space's either.
    let profile = LibState { theme: Some("gone".into()), ..themed(&gone, None) };
    assert_eq!(look(&set_profile_theme(&profile, Some("dots".into()))).2, vec!["arcadia".to_string()]);
}

#[test]
fn the_profile_s_theme_changes_every_space_without_one() {
    let s = lib(json!({
        "settings": { "theme": "luna" },
        "spaces": {
            "a": { "name": "A", "order": 0, "color": "#ff8800", "background": { "colors": ["#ff8800"] } },
            "b": { "name": "B", "order": 1, "theme": "pixel", "background": { "colors": ["#00aa55"] } },
        },
    }));
    assert_eq!(&*s.theme_of(&s.spaces[0]), "luna");
    let next = set_profile_theme(&s, Some("dots".into()));
    assert_eq!((look(&next).0, look(&next).2), (None, vec!["luna".into()]));
    assert!(Rc::ptr_eq(&next.spaces[1], &s.spaces[1]), "one with a theme of its own: as it was");
    assert_eq!(look(&set_profile_theme(&next, Some("luna".into()))).0, Some("#ff8800".into()));
    assert_eq!(look(&set_profile_theme(&next, None)).0, None, "none chosen: Arcadia");
    let none = lib(json!({ "spaces": { "a": { "background": { "colors": ["#ff8800"] } } } }));
    assert!(set_profile_theme(&none, Some("arcadia".into())).same(&none), "Arcadia by name: no other theme");
}

#[test]
fn a_theme_removed_from_margin() {
    let s = painted(&three(), "#ff8800", json!({ "colors": ["#ff8800"] }));
    let next = forget_theme(&s, "pixel");
    assert_eq!((look(&next).0, next.spaces[0].theme.as_deref()), (None, None), "the profile's, with its own ground");
    assert_eq!(look(&themed(&next, Some("pixel"))).0, Some("#ff8800".into()), "added again and chosen: as it was");
    assert!(forget_theme(&s, "luna").same(&s), "no space had it");
}

#[test]
fn remembered_backgrounds_are_read_checked_and_bounded() {
    let look =
        |i: usize| json!({ "theme": format!("t{i}"), "color": "#111111", "background": { "colors": ["#222222"] } });
    let list: Vec<Value> = (0..70).map(look).collect();
    let odd =
        json!([5, { "color": "x" }, { "theme": "Not An Id" }, look(1), look(2), { "theme": "t1", "background": 7 }]);
    let s = lib(
        json!({ "spaces": { "a": { "backgrounds": list }, "b": { "backgrounds": odd }, "c": { "backgrounds": {} } } }),
    );
    let of = |i: usize| s.spaces[i].looks.iter().map(|l| (&*l.theme, l.background.is_some())).collect::<Vec<_>>();
    assert_eq!((of(0).len(), of(0)[0], of(0)[63]), (LOOKS_KEPT, ("t6", true), ("t69", true)), "the last ones left");
    assert_eq!(of(1), [("t2", true), ("t1", false)], "each theme once, its last; anything else dropped");
    assert!(of(2).is_empty(), "not a list: none");
    let next = themed(&themed(&s, Some("pixel")), Some("dots"));
    let themes: Vec<&str> = next.spaces[0].looks.iter().map(|l| &*l.theme).collect();
    assert_eq!(
        (themes.len(), themes[0], &themes[62..]),
        (LOOKS_KEPT, "t8", &["arcadia", "pixel"][..]),
        "the oldest out"
    );
}
