// DuckDuckGo's bookmarks, as rows.

use super::*;

fn read(files: &[Given]) -> Result<Plan, Why> {
    super::super::read(Format::DuckDuckGoBookmarks, "duckduckgo", files)
}

fn row(id: i64, parent: Option<i64>, folder: bool, title: &str, url: Option<&str>) -> Value {
    json!({ "id": id, "parent": parent, "folder": i32::from(folder), "title": title, "url": url, "uuid": format!("U{id}") })
}

fn root(id: i64, uuid: &str) -> Value {
    json!({ "id": id, "folder": 1, "title": uuid, "uuid": uuid })
}

fn usual() -> Value {
    json!([
        root(1, "bookmarks_root"),
        root(2, "favorites_root"),
        root(3, "desktop_favorites_root"),
        root(4, "mobile_favorites_root"),
        row(5, Some(1), false, "Mail", Some("https://mail.test/")),
        row(6, Some(1), true, "Docs", None),
        row(7, Some(1), true, "Nothing in it", None),
        row(8, Some(6), false, "Guide", Some("https://docs.test/guide")),
        row(9, Some(6), true, "Old", None),
        row(10, Some(9), false, "Version 1", Some("https://docs.test/v1")),
        row(11, Some(99), false, "Its folder is gone", Some("https://gone.test/")),
    ])
}

#[test]
fn a_usual_list() {
    let plan = read(&[given("Bookmarks.sqlite", &usual())]).expect("a plan");
    sound(&plan);
    let [s] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!((s.key.as_str(), s.name.as_str()), ("Default", "Personal"));
    assert_eq!(
        lines(&s.rows),
        [
            "Mail https://mail.test/",
            "[Docs]",
            "  Guide https://docs.test/guide",
            "  [Old]",
            "    Version 1 https://docs.test/v1"
        ]
    );
    assert!(s.other.is_empty() && plan.left.is_empty());
}

#[test]
fn nothing_in_it_another_shape_and_circles() {
    let roots: Vec<Value> = usual().as_array().unwrap()[..4].to_vec();
    assert_eq!(read(&[given("Bookmarks.sqlite", &json!(roots))]), Err(Why::Empty));
    assert_eq!(read(&[given("Bookmarks.sqlite", &json!([]))]), Err(Why::Unknown));
    assert_eq!(read(&[bytes("Bookmarks.sqlite", vec![])]), Err(Why::Broken));
    let circle = json!([
        root(1, "bookmarks_root"),
        row(2, Some(1), true, "A", None),
        row(3, Some(2), false, "In", Some("https://in.test/")),
        row(2, Some(2), true, "A", None),
        row(1, Some(2), true, "Top", None),
    ]);
    sound(&read(&[given("Bookmarks.sqlite", &circle)]).expect("a plan"));
    wrong_types(&[given("Bookmarks.sqlite", &usual())], 0, &plain, &usual(), &read);
}
