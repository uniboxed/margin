// Safari's bookmarks.

use super::*;
use crate::bring::plan::LeftWhy;

fn read(files: &[Given]) -> Result<Plan, Why> {
    super::super::read(Format::SafariBookmarks, "safari", files)
}

fn a(title: &str, url: &str) -> Value {
    json!({ "WebBookmarkType": "WebBookmarkTypeLeaf", "WebBookmarkUUID": "U", "URLString": url,
        "URIDictionary": { "title": title } })
}

fn list(title: &str, children: Vec<Value>) -> Value {
    json!({ "WebBookmarkType": "WebBookmarkTypeList", "WebBookmarkUUID": "U", "Title": title, "Children": children })
}

fn root(children: Vec<Value>) -> Value {
    json!({ "WebBookmarkFileVersion": 1, "WebBookmarkType": "WebBookmarkTypeList", "Title": "", "Children": children })
}

fn usual() -> Value {
    root(vec![
        json!({ "WebBookmarkType": "WebBookmarkTypeProxy", "WebBookmarkIdentifier": "History", "Title": "History" }),
        list(
            "BookmarksBar",
            vec![a("Mail", "https://mail.test/"), list("Docs", vec![a("Guide", "https://docs.test/guide")])],
        ),
        list("BookmarksMenu", vec![a("Menu", "https://menu.test/")]),
        a("Loose", "https://loose.test/"),
        list("Recipes", vec![a("Bread", "https://bread.test/")]),
        list("com.apple.ReadingList", vec![a("Later", "https://later.test/")]),
    ])
}

#[test]
fn a_usual_file() {
    let plan = read(&[given("Bookmarks.plist", &usual())]).expect("a plan");
    sound(&plan);
    let [s] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!((s.key.as_str(), s.name.as_str(), &s.profile), ("Default", "Personal", &None));
    assert_eq!(lines(&s.rows), ["Mail https://mail.test/", "[Docs]", "  Guide https://docs.test/guide"]);
    assert_eq!(
        lines(&s.other),
        ["Menu https://menu.test/", "Loose https://loose.test/", "[Recipes]", "  Bread https://bread.test/",]
    );
}

#[test]
fn its_export_gives_the_same_ids() {
    let own = read(&[given("Bookmarks.plist", &usual())]).expect("a plan");
    let file = "<!DOCTYPE NETSCAPE-Bookmark-file-1><HTML><H1>Bookmarks</H1><DT><H3 FOLDED>Favorites</H3><DL><p>\
        <DT><A HREF=\"https://mail.test/\">Mail</A><DT><H3 FOLDED>Docs</H3><DL><p>\
        <DT><A HREF=\"https://docs.test/guide\">Guide</A></DL><p></DL><p>\
        <DT><H3 FOLDED>Bookmarks Menu</H3><DL><p><DT><A HREF=\"https://menu.test/\">Menu</A></DL><p>\
        <DT><A HREF=\"https://loose.test/\">Loose</A><DT><H3 FOLDED>Recipes</H3><DL><p>\
        <DT><A HREF=\"https://bread.test/\">Bread</A></DL><p></HTML>";
    let file = super::super::html::read("safari", file.as_bytes()).expect("a plan");
    assert_eq!((&own.spaces[0].rows, &own.spaces[0].other), (&file.spaces[0].rows, &file.spaces[0].other));
}

#[test]
fn broken_empty_and_another() {
    assert_eq!(read(&[bytes("Bookmarks.plist", b"{".to_vec())]), Err(Why::Broken));
    assert_eq!(read(&[given("Bookmarks.plist", &json!({ "Children": 5 }))]), Err(Why::Unknown));
    assert_eq!(read(&[given("Bookmarks.plist", &root(vec![list("BookmarksBar", vec![])]))]), Err(Why::Empty));
    let only_later = root(vec![list("com.apple.ReadingList", vec![a("Later", "https://later.test/")])]);
    assert_eq!(read(&[given("Bookmarks.plist", &only_later)]), Err(Why::Empty));
}

#[test]
fn deep_many_and_strange() {
    let mut deep = vec![a("Last", "https://last.test/")];
    for i in 0..40 {
        deep = vec![list(&format!("F{i}"), deep)];
    }
    let bar = |rows: Vec<Value>| read(&[given("Bookmarks.plist", &root(vec![list("BookmarksBar", rows)]))]);
    let plan = bar(deep).expect("a plan");
    assert_eq!((depth(&plan.spaces[0].rows), links_in(&plan.spaces[0].rows)), (16, 1));
    let plan = bar((0..=LINKS_MAX).map(|i| a("N", &format!("https://n{i}.test/"))).collect()).expect("a plan");
    assert_eq!((links_in(&plan.spaces[0].rows), plan.left.n(LeftWhy::TooMany)), (LINKS_MAX, 1));
    let plan =
        bar(vec![a("\u{200f}evil", "https://tilda:secret@a.test/"), a("S", "javascript:1"), a("F", "file:///x")]);
    let plan = plan.expect("a plan");
    assert_eq!(
        (lines(&plan.spaces[0].rows), plan.left.n(LeftWhy::NotWeb)),
        (vec!["evil https://a.test/".to_string()], 2)
    );
}

#[test]
fn whatever_the_file_says_there_is_an_answer() {
    let files = [given("Bookmarks.plist", &usual())];
    cut_off(&files, 0, &read);
    wrong_types(&files, 0, &plain, &usual(), &read);
}
