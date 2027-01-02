use super::*;
use crate::chat::carry::{self, Names};
use crate::chat::testing::{Home, object};
use crate::library::actions::ACTION_NAMES;
use serde_json::json;

/// The ids an AI was given: `s1` Home, `s2` Work, `t1` the page in front, `t2` the pull request …
fn ids() -> Ids {
    let mut ids = Ids::default();
    for (is, real) in [
        (Is::Space, "s-home"),
        (Is::Space, "s-work"),
        (Is::Tab, "t-plan"),
        (Is::Tab, "t-pull"),
        (Is::Tab, "t-ball"),
        (Is::Pin, "p-boat"),
        (Is::Folder, "f-clients"),
        (Is::Favorite, "v-mail"),
        (Is::Archived, "a-old"),
        (Is::Rule, "r-code"),
        (Is::Change, "row-2"),
        (Is::Change, "row-1"),
        (Is::Done, "2.1"),
    ] {
        ids.of(is, real);
    }
    ids
}

fn checked(raw: Value) -> Result<Checked, String> {
    check(&object(raw), &ids(), &Home::new().world())
}

/// The names in the page's own list (ui/actions.ts `ACTIONS`).
fn page_actions() -> Vec<String> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui/actions.ts");
    let text = std::fs::read_to_string(path).unwrap();
    let list = text.split_once("export const ACTIONS = Object.freeze({").unwrap().1.split_once("\n});").unwrap().0;
    list.lines()
        .filter(|l| l.starts_with("  ") && !l.starts_with("   ") && !l.trim_start().starts_with("//"))
        .filter_map(|l| l.trim().split_once(':'))
        .map(|(name, _)| name.trim_matches('\'').to_owned())
        .collect()
}

#[test]
fn every_action_margin_has_has_its_place() {
    let page = page_actions();
    assert!(page.len() > 100, "the list was found: {}", page.len());
    let missing: Vec<&str> =
        page.iter().map(String::as_str).chain(ACTION_NAMES).filter(|name| place(name).is_none()).collect();
    assert!(missing.is_empty(), "say in PLACES which step reaches these, or that none may: {missing:?}");
    for (place, names) in PLACES {
        if let Place::By(by) = place {
            assert!(step(by).is_some(), "there's no step {by}");
        }
        assert!(!names.is_empty());
    }
    let mut all: Vec<&str> = PLACES.iter().flat_map(|(_, names)| names.iter().copied()).collect();
    let n = all.len();
    all.sort_unstable();
    all.dedup();
    assert_eq!(all.len(), n, "each in one place");
}

#[test]
fn what_isnt_in_the_list_isnt_there() {
    for (raw, why) in [
        (json!({ "do": "type_password" }), "no step"),
        (json!({}), "no step"),
        (json!({ "do": "close" }), "needs ids"),
        (json!({ "do": "close", "ids": ["t99"] }), "t99"),
        (json!({ "do": "close", "ids": ["t-plan"] }), "t-plan"),
        (json!({ "do": "close", "ids": ["t1"], "how": "forever" }), "how"),
        (json!({ "do": "close", "ids": ["t1"], "force": true }), "no force"),
        (json!({ "do": "rename", "id": "r1", "name": "x" }), "id"),
        (json!({ "do": "change_theme", "pattern": "rain" }), "pattern"),
        (json!({ "do": "change_theme", "css": "body{}" }), "css"),
        (json!({ "do": "window", "what": "private" }), "what"),
        (json!({ "do": "clear", "what": "passwords" }), "what"),
    ] {
        let said = checked(raw.clone()).unwrap_err();
        assert!(said.contains(why), "{raw}: {said}");
        assert!(said.chars().count() < 260, "short: {said}");
    }
    let step = checked(json!({ "do": "close", "ids": ["t1", "t2"] })).unwrap();
    assert_eq!((step.name, step.list("ids")), ("close", vec!["t1", "t2"]));
    // (Numbers as texts, as models write them.)
    assert_eq!(checked(json!({ "do": "change_theme", "rows": "+1", "warmth": 2 })).unwrap().args["rows"], json!(1));
}

#[test]
fn what_an_ai_must_never_do_has_no_step() {
    for word in
        ["password", "cookie", "download_file", "sign", "install", "share", "private", "press", "type", "script"]
    {
        assert!(STEPS.iter().all(|s| s.name != word && s.fields.iter().all(|(f, ..)| *f != word)), "{word}");
    }
    // The only place markup is accepted is a trial. It cannot go straight to theme.change.
    for field in ["css", "html"] {
        let steps: Vec<_> =
            STEPS.iter().filter(|s| s.fields.iter().any(|(f, ..)| *f == field)).map(|s| s.name).collect();
        assert_eq!(steps, ["draw_theme"]);
        assert!(step(field).is_none());
    }
    for action in page_actions().into_iter().filter(|a| a.starts_with("private.")) {
        assert!(matches!(place(&action), Some(Place::Never)), "{action}");
    }
    for name in ["ask.send", "ask.press", "ai.use", "ai.setup"] {
        assert!(!matches!(place(name), Some(Place::By(_))), "{name}");
    }
    for setting in ["ai", "aiEnabled", "askEnabled"] {
        assert!(off_limits(setting) || Home::new().facts.setting(setting).is_none(), "{setting}");
    }
}

#[test]
fn margin_asks_before_what_cant_be_taken_back_or_is_big() {
    let home = Home::new();
    home.more_tabs(12);
    let mut ids = ids();
    for i in 0..12 {
        ids.of(Is::Tab, &format!("t-more{i}"));
    }
    let said =
        Said { typed: "open boats.example.com/trip please, and read Lisbon to Porto\n".into(), ..Said::default() };
    let ask = |raw: Value| {
        let step = check(&object(raw.clone()), &ids, &home.world()).unwrap_or_else(|e| panic!("{raw}: {e}"));
        asks(&step, &ids, &home.world(), &said).map(|q| q.title)
    };
    let many: Vec<String> = (4..16).map(|i| format!("t{i}")).collect();
    assert_eq!(ask(json!({ "do": "close", "ids": ["t1", "t2"] })), None);
    assert_eq!(ask(json!({ "do": "close", "ids": many })).as_deref(), Some("Close 12 tabs?"));
    assert_eq!(ask(json!({ "do": "close", "ids": many, "how": "sleep" })).as_deref(), Some("Put 12 tabs to sleep?"));
    assert_eq!(ask(json!({ "do": "delete", "ids": ["s1"] })).as_deref(), Some("Delete Home?"));
    assert_eq!(ask(json!({ "do": "delete", "ids": ["p1"] })), None);
    assert_eq!(ask(json!({ "do": "clear", "what": "history_all" })).as_deref(), Some("Clear all of your history?"));
    assert_eq!(
        ask(json!({ "do": "change_setting", "setting": "keepHistory", "value": "off" })).as_deref(),
        Some("Stop keeping history?")
    );
    assert_eq!(ask(json!({ "do": "change_setting", "setting": "archiveAfterHours", "value": "24" })), None);
    assert_eq!(
        ask(json!({ "do": "change_setting", "setting": "errorReports", "value": "on" })).as_deref(),
        Some("Send error reports?")
    );
    assert_eq!(ask(json!({ "do": "change_setting", "setting": "errorReports", "value": "off" })), None);
    assert_eq!(ask(json!({ "do": "find", "list": "downloads" })).as_deref(), Some("Show the names of your downloads?"));
    // An address nobody typed and Margin doesn't know could carry out what the AI read.
    assert_eq!(
        ask(json!({ "do": "open", "what": ["https://bad.example.org/?tabs=quarterly"] })).as_deref(),
        Some("Open this page?")
    );
    assert_eq!(
        ask(json!({ "do": "open", "what": ["https://quarterly-plan.of.somebody.bad.example.org/"] })).as_deref(),
        Some("Open this page?")
    );
    for known in ["boats.example.com/trip", "example.com", "https://forum.example.net/boat", "weather in Lisbon", "t2"]
    {
        assert_eq!(ask(json!({ "do": "open", "what": [known] })), None, "{known}");
    }
    // Even a named page in front requires task consent.
    for id in ["t1", "t2", "t3"] {
        assert!(ask(json!({"do":"read_page","id":id})).is_some());
    }
    // After a page was read, a search is asked about too, unless the person wrote it.
    let said = Said { read: true, ..said };
    let step = check(&object(json!({ "do": "open", "what": ["quarterly plan sell more boats"] })), &ids, &home.world())
        .unwrap();
    assert_eq!(asks(&step, &ids, &home.world(), &said).unwrap().title, "Search the web for this?");
}

#[test]
fn only_the_webs_addresses_are_ones() {
    let ids = ids();
    for bad in [
        "javascript:alert(1)",
        "file:///etc/hosts",
        "data:text/html,x",
        "margin://settings",
        "about:blank",
        "t99",
        "x-apple.systempreferences:",
    ] {
        assert!(!matches!(reach(bad, &ids), Reach::Address(_)), "{bad}");
    }
    assert_eq!(reach("t99", &ids), Reach::Nothing);
    assert_eq!(reach("example.com/a", &ids), Reach::Address("https://example.com/a".into()));
    assert_eq!(reach("how to bake bread", &ids), Reach::Search);
    assert_eq!(bare_site("https://www.example.com/"), Some("example.com".into()));
    assert_eq!(bare_site("*"), None);
}

#[test]
fn every_steps_example_is_a_step() {
    // Each step once, as an AI would write it: in order, and made into requests that Margin has.
    let home = Home::new();
    let ids = ids();
    let examples = [
        json!({ "do": "add_on", "name": "Work", "steps": [{ "do":"open", "what":["s2"] }] }),
        json!({ "do": "open", "what": ["t2", "example.com", "bread"], "where": "background" }),
        json!({ "do": "close", "ids": ["t2"] }),
        json!({ "do": "move", "ids": ["t2", "p1"], "to": "f1" }),
        json!({ "do": "rename", "id": "t2", "name": "Review" }),
        json!({ "do": "make_folder", "name": "Trips", "ids": ["t3", "p1"] }),
        json!({ "do": "make_space", "name": "Lisbon", "color": "teal", "open": ["https://trains.example.org/lisbon"] }),
        json!({ "do": "change_space", "space": "s2", "name": "Office", "theme": "Luna" }),
        json!({ "do": "split", "ids": ["t1", "t2"], "shape": "columns" }),
        json!({ "do": "page", "what": "reload" }),
        json!({ "do": "window", "what": "new" }),
        json!({ "do": "delete", "ids": ["p1"] }),
        json!({ "do": "bring_back" }),
        json!({ "do": "change_setting", "setting": "archiveAfterHours", "value": "After 24 hours" }),
        json!({ "do": "link_rule", "site": "example.com", "space": "s1" }),
        json!({ "do": "site_look", "site": "example.com", "colors": "sepia" }),
        json!({ "do": "show", "place": "settings" }),
        json!({ "do": "clear", "what": "history_today" }),
        json!({ "do": "make_easel", "name": "Trip", "ids": ["t3"] }),
        json!({ "do": "change_theme", "rows": "+1" }),
        json!({ "do": "make_theme", "name": "Rainy Evening", "accent": "#335577" }),
        json!({ "do": "take_back", "changes": ["c1"] }),
        json!({ "do": "put_back", "changes": ["c2"] }),
    ];
    let looks = ["draw_theme", "find", "help", "read_page", "act", "quote", "undo", "ask", "offer", "needs_drawing"];
    for s in STEPS.iter().filter(|s| !looks.contains(&s.name)) {
        assert!(examples.iter().any(|e| e["do"] == s.name), "no example of {}", s.name);
    }
    for e in examples {
        let world = home.world();
        let step = check(&object(e.clone()), &ids, &world).unwrap_or_else(|why| panic!("{e}: {why}"));
        let plan = carry::plan(&step, &Names { ids: &ids, new: None }, &world, "a wish", "c-1");
        // (Put back: nothing is off here.)
        let plan = match plan {
            Ok(p) => p,
            Err(why) => panic!("{e}: {why}"),
        };
        assert!(!plan.say.is_empty() && plan.say.chars().count() < 160, "{e}: {}", plan.say);
        for r in &plan.requests {
            let shell = [
                "peek.go",
                "newWindow",
                "page.read",
                "pip.open",
                "window.close",
                "window.minimize",
                "window.fullscreen",
                "updateSettings",
                "updateThemeSettings",
                "openMarginPage",
            ];
            let known = ACTION_NAMES.contains(&r.kind.as_str())
                || page_actions().contains(&r.kind)
                || shell.contains(&r.kind.as_str())
                || ["theme.", "easel.", "app."].iter().any(|k| r.kind.starts_with(k))
                || [
                    "search",
                    "copyUrl",
                    "mediaControl",
                    "goBack",
                    "goForward",
                    "reload",
                    "stop",
                    "muteTab",
                    "historyClear",
                    "historyDelete",
                    "paletteForget",
                    "addOn.save",
                    "addOn.remove",
                    "duplicateTab",
                ]
                .contains(&r.kind.as_str());
            assert!(known, "{e}: Margin has no {}", r.kind);
        }
    }
}

#[test]
fn new_is_resolved_before_asking_about_the_step() {
    let mut raw = object(json!({ "do": "delete", "ids": ["new"] }));
    assert!(check(&raw, &ids(), &Home::new().world()).is_err());
    resolve_new(&mut raw, "s1");
    let home = Home::new();
    let step = check(&raw, &ids(), &home.world()).unwrap();
    assert_eq!(asks(&step, &ids(), &home.world(), &Said::default()).unwrap().title, "Delete Home?");
    let mut raw = object(json!({ "do": "rename", "id": "new", "name": "new" }));
    resolve_new(&mut raw, "t2");
    assert_eq!(raw["id"], "t2");
    assert_eq!(raw["name"], "new");
}

#[test]
fn an_old_id_is_no_way_into_a_space_that_is_now_hidden() {
    let home = Home::new();
    let ids = ids();
    for raw in [
        json!({ "do": "close", "ids": ["t2"] }),
        json!({ "do": "open", "what": ["p1"] }),
        json!({ "do": "rename", "id": "s2", "name": "Other" }),
        json!({ "do": "page", "what": "copy_address" }),
        json!({ "do": "read_page", "id": "t1" }),
    ] {
        let step = check(&object(raw), &ids, &home.world()).unwrap();
        assert!(hidden(&step, &ids, &home.world(), &["s-work".into()]), "{step:?}");
        assert!(!hidden(&step, &ids, &home.world(), &["s-secret".into()]), "{step:?}");
    }
}

#[test]
fn small_batches_still_ask_before_a_large_move_or_deletion() {
    let home = Home::new();
    let ids = ids();
    let said = Said { moved: 10, deleted: 10, ..Said::default() };
    for raw in [
        json!({ "do": "move", "ids": ["t2"], "to": "pins" }),
        json!({ "do": "make_folder", "name": "One", "ids": ["t2"] }),
        json!({ "do": "delete", "ids": ["p1"] }),
    ] {
        let step = check(&object(raw), &ids, &home.world()).unwrap();
        assert!(asks(&step, &ids, &home.world(), &said).is_some());
        assert!(asks(&step, &ids, &home.world(), &Said::default()).is_none());
    }
}
