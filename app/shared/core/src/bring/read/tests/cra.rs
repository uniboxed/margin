// Cra's sidebar. The rows are in the shape its own model writes them (sidebar.json, version 1).

use super::*;
use crate::bring::plan::LeftWhy;

const DAY: &str = "2026-12-11T14:40:00Z";

fn read(files: &[Given]) -> Result<Plan, Why> {
    super::super::read(Format::CraSidebar, "cra", files)
}

fn item(id: &str, children: &[&str], data: Value, more: Value) -> Value {
    let mut i = json!({ "children": children, "createdAt": DAY, "data": data, "id": id, "isUnread": false });
    for (k, v) in more.as_object().unwrap() {
        i[k] = v.clone();
    }
    i
}

fn container(id: &str, kind: &str, space: &str, children: &[&str]) -> Value {
    item(id, children, json!({ "container": { "_0": { kind: { "spaceID": space } } } }), json!({}))
}

fn tab(id: &str, title: &str, url: &str, more: Value) -> Value {
    let mut t = json!({ "faviconKey": "icons.test", "muted": false, "savedTitle": title, "savedURL": url,
        "timeLastActiveAt": DAY, "url": url });
    let mut own = json!({});
    for (k, v) in more.as_object().unwrap() {
        if k == "title" { own[k] = v.clone() } else { t[k] = v.clone() }
    }
    item(id, &[], json!({ "tab": { "_0": t } }), own)
}

fn space(id: &str, title: &str, emoji: &str, more: Value) -> Value {
    let mut s = json!({ "createdAt": DAY, "emoji": emoji, "favoritesContainerID": format!("{id}-f"), "id": id,
        "pinnedContainerID": format!("{id}-p"), "todayContainerID": format!("{id}-t"), "title": title, "theme": {
            "appearance": "light", "colors": ["#FF8000", "#0000FF"], "intensity": 0.4, "noise": 0.2, "solid": false,
            "vibrant": false, "wheel": "complimentary" } });
    for (k, v) in more.as_object().unwrap() {
        s[k] = v.clone();
    }
    s
}

fn usual() -> Value {
    json!({
        "version": 1, "defaultProfileName": "Everyday", "spaceOrder": ["S1", "S2"],
        "profiles": [{ "id": "P9", "name": "Private" }],
        "profileFavorites": [{ "profileID": "P9", "containerID": "shared" }],
        "spaces": [
            space("S2", "Home", "", json!({ "profileID": "P9", "symbol": "house.fill" })),
            space("S1", "Work", "💼", json!({})),
        ],
        "items": [
            container("S1-f", "favorites", "S1", &["a"]),
            container("S1-p", "pinned", "S1", &["m", "d", "split"]),
            container("S1-t", "today", "S1", &["group", "blank"]),
            container("S2-f", "favorites", "S2", &[]),
            container("S2-p", "pinned", "S2", &["n"]),
            container("S2-t", "today", "S2", &[]),
            container("shared", "favorites", "00000000-0000-0000-0000-000000000000", &["r"]),
            tab("a", "Music", "https://music.test/", json!({})),
            tab("m", "Inbox", "https://mail.test/",
                json!({ "url": "https://mail.test/inbox", "homeTitle": "Mail", "title": "My mail" })),
            item("d", &["g", "o"], json!({ "folder": {} }), json!({ "title": "Docs", "folderSymbol": "leaf", "parentID": "S1-p" })),
            tab("g", "Guide", "https://docs.test/guide", json!({})),
            item("o", &["v"], json!({ "folder": {} }), json!({ "title": "Old", "folderEmoji": "📦", "parentID": "d" })),
            tab("v", "Version 1", "https://docs.test/v1", json!({})),
            item("split", &["x", "y"], json!({ "split": { "_0": { "orientation": "horizontal", "widthFactors": [] } } }), json!({})),
            tab("x", "X", "https://x.test/", json!({})),
            tab("y", "Y", "https://y.test/", json!({})),
            item("group", &["w"], json!({ "folder": {} }), json!({ "title": "Just looking", "tabGroup": true })),
            tab("w", "Open", "https://first.test/", json!({ "url": "https://open.test/" })),
            tab("blank", "", "about:blank", json!({})),
            tab("n", "News", "https://news.test/", json!({})),
            tab("r", "Radio", "https://radio.test/", json!({})),
        ],
    })
}

fn file(v: &Value) -> Given {
    given("sidebar.json", v)
}

#[test]
fn a_usual_sidebar() {
    let plan = read(&[file(&usual())]).expect("a plan");
    sound(&plan);
    let [work, home] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!((work.key.as_str(), work.name.as_str(), work.emoji.as_str()), ("S1", "Work", "💼"), "in their order");
    assert_eq!(
        lines(&work.rows),
        [
            "My mail: Mail https://mail.test/",
            "[🍃 Docs]",
            "  Guide https://docs.test/guide",
            "  [📦 Old]",
            "    Version 1 https://docs.test/v1",
            "X https://x.test/",
            "Y https://y.test/",
        ]
    );
    let look = work.background.as_ref().expect("its colours");
    assert_eq!((&look["colors"], &look["wheel"]), (&json!(["#ff8000", "#0000ff"]), &json!("complementary")));
    assert_eq!((&look["appearance"], work.color.as_deref()), (&json!("light"), Some("#ff8000")));
    assert_eq!((home.name.as_str(), home.emoji.as_str()), ("Home", "🏠"));
    assert_eq!(lines(&home.rows), ["News https://news.test/"]);
    let favorites: Vec<_> = plan.favorites.iter().map(line).collect();
    assert_eq!(favorites, ["Music https://music.test/", "Radio https://radio.test/"]);
    let open: Vec<_> = plan.archive.iter().map(|t| (t.url.as_str(), t.space.as_str(), t.at)).collect();
    assert_eq!(open, [("https://open.test/", "S1", Some(1_797_000_000_000.0))], "where it is now, not where it began");
    let folders: Vec<_> = plan.profiles.iter().map(|p| (p.key.as_str(), p.name.as_str())).collect();
    assert_eq!(folders, [("Default", "Everyday"), ("Profile P9", "Private")]);
    assert!(plan.left.is_empty(), "{:?}", plan.left);
}

#[test]
fn a_locked_space_stays_and_a_window_of_its_own_is_no_space() {
    let mut v = usual();
    v["spaces"][0]["locked"] = json!(true);
    v["spaces"].as_array_mut().unwrap().push(space("S3", "", "", json!({ "standaloneWindowID": "W1" })));
    v["items"].as_array_mut().unwrap().extend([
        container("S3-t", "today", "S3", &["alone"]),
        tab("alone", "Alone", "https://alone.test/", json!({})),
    ]);
    let plan = read(&[file(&v)]).expect("a plan");
    sound(&plan);
    assert_eq!(plan.spaces.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["Work"]);
    assert_eq!(plan.left.n(LeftWhy::OnlyThere), 1);
    assert_eq!(plan.archive.iter().filter(|t| t.space == "S1").count(), 2);
    assert!(!format!("{plan:?}").contains("news.test"), "nothing of the locked one");
}

#[test]
fn favorites_each_space_has_come_once_and_a_copy_is_there_when_the_file_is_broken() {
    let mut v = usual();
    let items = v["items"].as_array_mut().unwrap();
    items[3] = container("S2-f", "favorites", "S2", &["same"]);
    items.push(tab("same", "Music", "https://music.test/", json!({})));
    let plan = read(&[file(&v)]).expect("a plan");
    assert_eq!((plan.favorites.len(), plan.left.n(LeftWhy::There)), (2, 1));

    let cut = bytes("sidebar.json", b"{\"spaces\":".to_vec());
    assert_eq!(read(std::slice::from_ref(&cut)), Err(Why::Broken));
    assert_eq!(read(&[cut, given("sidebar.json.bak", &usual())]).expect("its copy").spaces.len(), 2);
    assert_eq!(read(&[file(&json!({ "version": 9 }))]), Err(Why::Unknown));
}

#[test]
fn whatever_the_file_says_there_is_an_answer() {
    let mut circle = usual();
    circle["items"][11]["children"] = json!(["d", "v"]);
    sound(&read(&[file(&circle)]).expect("a circle is cut"));
    cut_off(&[file(&usual())], 0, &read);
    wrong_types(&[file(&usual())], 0, &plain, &usual(), &read);
}
