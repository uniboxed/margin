// Firefox's bookmarks, as rows.

use super::html::{BAR, Html, export};
use super::*;
use crate::bring::plan::LeftWhy;

const ONE: &str = "Profiles/ab12.default-release/places.sqlite";
const TWO: &str = "Profiles/cd34.work/places.sqlite";

fn read(files: &[Given]) -> Result<Plan, Why> {
    super::super::read(Format::FirefoxPlaces, "firefox", files)
}

fn folder(id: i64, parent: i64, guid: &str, title: &str) -> Value {
    json!({ "id": id, "type": 2, "parent": parent, "title": title, "guid": guid, "url": null })
}

fn a(id: i64, parent: i64, title: &str, url: &str) -> Value {
    json!({ "id": id, "type": 1, "parent": parent, "title": title, "guid": format!("g{id}"), "url": url })
}

/// The lists every profile has.
fn roots() -> Vec<Value> {
    vec![
        folder(1, 0, "root________", ""),
        folder(2, 1, "menu________", "menu"),
        folder(3, 1, "toolbar_____", "toolbar"),
        folder(4, 1, "tags________", "tags"),
        folder(5, 1, "unfiled_____", "unfiled"),
        folder(6, 1, "mobile______", "mobile"),
    ]
}

fn usual() -> Value {
    let mut rows = roots();
    rows.extend([
        a(20, 2, "Menu", "https://menu.test/"),
        a(21, 3, "Most Visited", "place:sort=8&maxResults=10"),
        a(22, 3, "Mail", "https://mail.test/"),
        folder(23, 3, "abcdefghijkl", "Docs"),
        json!({ "id": 24, "type": 1, "parent": 3, "title": null, "guid": "g24", "url": "https://icon.test/" }),
        folder(30, 4, "tagtagtagtag", "later"),
        a(31, 5, "Loose", "https://loose.test/"),
        a(32, 6, "Phone", "https://phone.test/"),
        a(40, 23, "Guide", "https://docs.test/guide"),
        a(41, 30, "", "https://docs.test/guide"),
    ]);
    Value::Array(rows)
}

const INI: &str = "[Install4F96D1932A9F858E]\nDefault=Profiles/ab12.default-release\nLocked=1\n\n[Profile1]\nName=default\n\
    IsRelative=1\nPath=Profiles/ab12.default-release\nDefault=1\n\n[Profile0]\nName=Work\r\nIsRelative=1\n\
    Path=Profiles/cd34.work\n\n[General]\nStartWithLastProfile=1\nVersion=2\n";

#[test]
fn a_usual_profile() {
    let plan = read(&[given(ONE, &usual()), bytes("profiles.ini", INI.into())]).expect("a plan");
    sound(&plan);
    let [s] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!(
        (s.key.as_str(), s.name.as_str(), s.profile.as_deref()),
        ("Default", "Personal", Some("ab12.default-release"))
    );
    assert_eq!(
        lines(&s.rows),
        ["Mail https://mail.test/", "[Docs]", "  Guide https://docs.test/guide", "icon.test https://icon.test/",]
    );
    assert_eq!(
        lines(&s.other),
        ["Menu https://menu.test/", "Loose https://loose.test/", "[Mobile Bookmarks]", "  Phone https://phone.test/",]
    );
    assert!(plan.left.is_empty(), "its own searches aren't somebody's bookmarks: {:?}", plan.left);
}

#[test]
fn its_export_gives_the_same_ids() {
    let own = read(&[given(ONE, &usual())]).expect("a plan");
    let file = export(&[
        Html::Link("Menu", "https://menu.test/"),
        Html::Folder(
            "Bookmarks Toolbar",
            BAR,
            vec![
                Html::Link("Mail", "https://mail.test/"),
                Html::Folder("Docs", "", vec![Html::Link("Guide", "https://docs.test/guide")]),
                Html::Link("", "https://icon.test/"),
            ],
        ),
        Html::Folder(
            "Other Bookmarks",
            " UNFILED_BOOKMARKS_FOLDER=\"true\"",
            vec![Html::Link("Loose", "https://loose.test/")],
        ),
        Html::Folder("Mobile Bookmarks", "", vec![Html::Link("Phone", "https://phone.test/")]),
    ]);
    let file = super::super::html::read("firefox", &file).expect("a plan");
    assert_eq!((&own.spaces[0].rows, &own.spaces[0].other), (&file.spaces[0].rows, &file.spaces[0].other));
}

#[test]
fn several_profiles_by_the_names_people_see() {
    let groups = json!([{ "path": "Profiles/cd34.work", "name": "The office" }, { "path": 5, "name": null }]);
    let files = [
        given(ONE, &usual()),
        given(TWO, &usual()),
        bytes("profiles.ini", INI.into()),
        given("Profile Groups/a1.sqlite", &groups),
    ];
    let of = |files: &[Given]| -> Vec<(String, String)> {
        read(files).expect("a plan").spaces.into_iter().map(|s| (s.key, s.name)).collect()
    };
    let said = |key: &str, name: &str| (key.to_string(), name.to_string());
    // The one a bookmarks file would be of has that file's key.
    assert_eq!(of(&files), [said("Default", "default"), said("cd34.work", "The office")]);
    assert_eq!(of(&files[..3])[1], said("cd34.work", "Work"));
    assert_eq!(of(&files[..2])[1], said("cd34.work", "cd34.work"));
}

#[test]
fn broken_empty_and_another() {
    let ini = bytes("profiles.ini", INI.into());
    assert_eq!(read(std::slice::from_ref(&ini)), Err(Why::Empty), "Firefox, with nothing in it");
    assert_eq!(read(&[bytes(ONE, b"[{".to_vec())]), Err(Why::Broken));
    assert_eq!(read(&[given(ONE, &json!({}))]), Err(Why::Unknown));
    assert_eq!(read(&[given(ONE, &Value::Array(roots()))]), Err(Why::Empty));
    let plan = read(&[bytes(ONE, b"[{".to_vec()), given(TWO, &usual())]).expect("the other");
    assert_eq!((plan.spaces.len(), plan.left.n(LeftWhy::Unreadable)), (1, 1));
}

#[test]
fn a_loop_deep_many_and_strange() {
    let of = |more: Vec<Value>| read(&[given(ONE, &roots().into_iter().chain(more).collect())]);
    // Two folders in each other hang at none of the lists; one that says a list is in it, and itself.
    let plan = of(vec![
        folder(50, 51, "a", "A"),
        folder(51, 50, "b", "B"),
        a(52, 50, "Lost", "https://lost.test/"),
        folder(53, 3, "c", "C"),
        folder(3, 53, "toolbar_____", "toolbar"),
        folder(53, 53, "c", "C"),
        a(54, 53, "In", "https://in.test/"),
    ])
    .expect("a plan");
    assert_eq!(lines(&plan.spaces[0].rows), ["[C]", "  In https://in.test/"]);

    let deep = (0..40).flat_map(|i| {
        let id = 100 + i;
        let parent = if i == 0 { 3 } else { id - 1 };
        [folder(id, parent, &format!("d{i}"), &format!("F{i}")), a(1_000 + i, id, "L", &format!("https://l{i}.test/"))]
    });
    let plan = of(deep.collect()).expect("a plan");
    sound(&plan);
    assert_eq!((depth(&plan.spaces[0].rows), links_in(&plan.spaces[0].rows)), (16, 40));
    let most = LINKS_MAX as i64;
    let plan = of((0..=most).map(|i| a(100 + i, 3, "N", &format!("https://n{i}.test/"))).collect()).expect("a plan");
    assert_eq!((links_in(&plan.spaces[0].rows), plan.left.n(LeftWhy::TooMany)), (LINKS_MAX, 1));
    let plan = of(vec![
        a(60, 3, "\u{2066}evil", "https://tilda:secret@a.test/"),
        a(61, 3, "S", "javascript:1"),
        a(62, 3, "F", "file:///x"),
    ]);
    let plan = plan.expect("a plan");
    assert_eq!(
        (lines(&plan.spaces[0].rows), plan.left.n(LeftWhy::NotWeb)),
        (vec!["evil https://a.test/".to_string()], 2)
    );
}

#[test]
fn whatever_the_rows_say_there_is_an_answer() {
    let files = [given(ONE, &usual()), bytes("profiles.ini", INI.into())];
    (0..2).for_each(|which| cut_off(&files, which, &read));
    wrong_types(&files, 0, &plain, &usual(), &read);
}

#[test]
fn only_the_bookmarks_are_asked_for() {
    use super::super::places::ROWS;
    assert!(ROWS.starts_with("SELECT") && ROWS.contains("FROM moz_bookmarks b LEFT JOIN moz_places p ON p.id = b.fk"));
    assert!(!ROWS.contains("historyvisits") && !ROWS.contains(';'));
}

#[test]
fn a_profile_whose_file_couldnt_be_read_is_one_part_left() {
    let files = [given(ONE, &usual()), bytes(TWO, Vec::new()), bytes("profiles.ini", INI.into())];
    let plan = read(&files).expect("the other profile");
    sound(&plan);
    assert_eq!((plan.spaces.len(), plan.left.n(LeftWhy::Unreadable)), (1, 1));
    assert_eq!(read(&files[1..]), Err(Why::Broken));
}
