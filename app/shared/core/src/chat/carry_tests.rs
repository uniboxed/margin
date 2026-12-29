use super::*;
use crate::chat::steps::check;
use crate::chat::testing::{Home, object};
use serde_json::json;

fn planned(home: &Home, raw: Value) -> Result<Plan, String> {
    let mut ids = Ids::default();
    for (is, real) in [
        (Is::Space, "s-home"),
        (Is::Space, "s-work"),
        (Is::Tab, "t-plan"),
        (Is::Tab, "t-pull"),
        (Is::Tab, "t-ball"),
        (Is::Pin, "p-boat"),
        (Is::Folder, "f-clients"),
        (Is::Change, "row-2"),
        (Is::Change, "row-1"),
    ] {
        ids.of(is, real);
    }
    let world = home.world();
    plan(&check(&object(raw), &ids, &world)?, &Names { ids: &ids, new: None }, &world, "a wish", "c-1")
}

#[test]
fn a_folder_that_isnt_there_yet_is_waited_for() {
    let p = planned(&Home::new(), json!({ "do": "make_folder", "name": "Trips", "ids": ["t2", "p1"] })).unwrap();
    let kinds: Vec<&str> = p.requests.iter().map(|r| r.kind.as_str()).collect();
    assert_eq!(kinds, ["createFolder", "pinTab", "movePin"]);
    assert_eq!(p.requests[1].payload["folderId"], json!({ "$": 0, "at": "" }));
    assert_eq!(fill(&p.requests[1].payload, &["f-new".into()])["folderId"], "f-new");
    assert_eq!((p.say.as_str(), p.undoes), ("Made the folder Trips with 2 things", true));
    assert!(p.requests.iter().all(|r| r.payload["undo"]["words"] == "Made the folder Trips with 2 things"));
}

#[test]
fn a_setting_comes_back_as_it_was() {
    let home = Home::new();
    let p =
        planned(&home, json!({ "do": "change_setting", "setting": "archiveAfterHours", "value": "Never" })).unwrap();
    assert_eq!(p.requests[0].payload["patch"], json!({ "archiveAfterHours": 0 }));
    assert_eq!(p.back[0].payload["patch"], json!({ "archiveAfterHours": null }), "it was as it comes");
    assert_eq!(p.back[0].payload["after"], p.requests[0].payload["patch"]);
    assert_eq!(p.back[0].payload["chat"], "c-1");
    let site = planned(&home, json!({ "do": "site_look", "site": "news.example", "colors": "sepia" })).unwrap();
    assert_eq!(site.back[0].payload["after"], site.requests[0].payload["patch"]);
    assert_eq!(p.say, "Archive unused tabs: Never");
    assert!(
        planned(&home, json!({ "do": "change_setting", "setting": "archiveAfterHours", "value": "After 12 hours" }))
            .unwrap_err()
            .contains("already")
    );
    assert!(
        planned(&home, json!({ "do": "change_setting", "setting": "archiveAfterHours", "value": "soon" })).is_err()
    );
}

#[test]
fn a_theme_changes_by_steps_and_words_not_css() {
    let home = Home::new();
    let p = planned(&home, json!({ "do": "change_theme", "rows": "+1", "font": "serif" })).unwrap();
    assert_eq!(p.requests[0].payload["parts"], json!([{ "what": "rows", "by": 1 }, { "what": "font", "to": "serif" }]));
    assert_eq!(p.back[0].kind, "theme.turn");
    let p = planned(&home, json!({ "do": "take_back", "changes": ["all"] })).unwrap();
    assert_eq!((p.requests[0].kind.as_str(), &p.requests[0].payload["to"]), ("theme.back", &json!("original")));
    let p = planned(&home, json!({ "do": "take_back", "changes": ["c1"] })).unwrap();
    assert_eq!(p.requests[0].payload["rows"], json!(["row-2"]));
}

#[test]
fn colors_by_name_and_by_number() {
    assert_eq!(color("#ABCDEF").as_deref(), Some("#abcdef"));
    assert!(color("teal").is_some_and(|c| c.starts_with('#') && c.len() == 7));
    assert_eq!(color("url(x)"), None);
    assert_eq!(color("#12"), None);
}

#[test]
fn the_pages_a_space_stands_for_are_its_tabs() {
    let home = Home::new();
    let mut ids = Ids::default();
    ids.of(Is::Space, "s-work");
    let world = home.world();
    let step = check(&object(json!({ "do": "close", "ids": ["s1"] })), &ids, &world).unwrap();
    let mut all = pages(&step, &ids, &world);
    all.sort();
    assert_eq!(all, ["t-ball", "t-letter", "t-plan", "t-pull"]);
}
