// Ardia's sidebar. The rows are in the shape of the ones its own tests keep (session.json, version 11).

use super::*;
use crate::bring::plan::LeftWhy;

fn read(files: &[Given]) -> Result<Plan, Why> {
    super::super::read(Format::ArdiaSession, "ardia", files)
}

fn tab(id: &str, profile: &str, title: &str, url: &str, more: Value) -> Value {
    let mut t = json!({ "createdAt": 1_797_000_000_000_i64, "customIcon": null, "customTitle": null, "engine": "chromium",
        "favicon": "https://icons.test/favicon.ico", "id": id, "lastActiveAt": 1_797_000_000_001_i64, "muted": false,
        "openerId": null, "page": { "kind": "idle" }, "pin": null, "pinnedUrl": null, "profileId": profile, "title": title,
        "url": url, "windowId": "w1", "zoom": 1 });
    for (k, v) in more.as_object().unwrap() {
        t[k] = v.clone();
    }
    t
}

fn group(id: &str, name: &str, tabs: &[&str], more: Value) -> Value {
    let mut g = json!({ "collapsed": true, "color": null, "createdAt": 1, "icon": null, "id": id, "name": name,
        "pinned": true, "profileId": "default", "tabIds": tabs, "windowId": "w1" });
    for (k, v) in more.as_object().unwrap() {
        g[k] = v.clone();
    }
    g
}

fn usual() -> Value {
    let tile = json!({ "pin": { "as": "tile" }, "pinnedUrl": "https://music.test/" });
    json!({
        "version": 11, "focusedWindowId": "w1", "windowOrder": ["w1"], "parkedPins": {}, "splits": [], "closedTabs": [],
        "profileOrder": ["default", "p-2"],
        "profiles": {
            "p-2": { "color": "blue", "createdAt": 2, "icon": "symbol:house.fill", "id": "p-2", "name": "Home" },
            "default": { "color": "plum", "createdAt": 0, "icon": "💼", "id": "default", "name": "Work", "theme": {
                "angle": 5, "grain": 1, "intensity": 0.8, "mode": "dark", "texture": "sand", "translucency": 1, "stops": [
                    { "color": { "a": 1, "r": 1.0, "g": 0.5, "b": 0.0 }, "x": 0.7, "y": 0.7 },
                    { "color": { "a": 1, "r": 0.0, "g": 0.0, "b": 1.2 }, "x": 0.8, "y": 0.3 }] } },
        },
        "windows": [{ "activeTabIds": {}, "createdAt": 1, "frame": [0, 90, 1512, 859], "id": "w1", "kind": "main",
            "profileId": "default", "tabIds": ["t1", "m1", "g1", "g2", "g3", "c1", "o1", "n1", "h1"] }],
        "groups": [
            group("f1", "Docs", &["g1", "g2", "g3"], json!({ "icon": "symbol:book.closed" })),
            group("f2", "Old", &["g2"], json!({ "parentId": "f1" })),
            group("f3", "Just looking", &["o1"], json!({ "pinned": false })),
        ],
        "tabs": [
            tab("t1", "default", "Music", "https://music.test/now", tile),
            tab("m1", "default", "Inbox", "https://mail.test/inbox",
                json!({ "pin": { "as": "row" }, "pinnedUrl": "https://mail.test/", "customTitle": "My mail" })),
            tab("g1", "default", "Guide", "https://docs.test/guide", json!({ "pinnedUrl": "https://docs.test/guide" })),
            tab("g2", "default", "Version 1", "https://docs.test/v1", json!({})),
            tab("g3", "default", "Version 2", "https://docs.test/v2", json!({})),
            tab("c1", "default", "Calendar", "https://cal.test/", json!({ "pin": { "as": "row" } })),
            tab("o1", "default", "Open", "https://open.test/", json!({})),
            tab("n1", "default", "New Tab", "chrome://newtab/", json!({})),
            tab("h1", "p-2", "News", "https://news.test/", json!({ "pin": { "as": "row" } })),
        ],
    })
}

fn file(v: &Value) -> Given {
    given("session.json", v)
}

#[test]
fn a_usual_sidebar() {
    let plan = read(&[file(&usual())]).expect("a plan");
    sound(&plan);
    let [work, home] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!((work.key.as_str(), work.name.as_str(), work.emoji.as_str()), ("default", "Work", "💼"));
    assert_eq!(
        lines(&work.rows),
        [
            "My mail: Inbox https://mail.test/",
            "[📖 Docs]",
            "  Guide https://docs.test/guide",
            "  [Old]",
            "    Version 1 https://docs.test/v1",
            "  Version 2 https://docs.test/v2",
            "Calendar https://cal.test/",
        ]
    );
    let look = work.background.as_ref().expect("its colours");
    assert_eq!(look["colors"], json!(["#ff8000", "#0000ff"]), "the nearest a screen shows");
    assert_eq!((&look["texture"], &look["appearance"]), (&json!("sand"), &json!("dark")));
    assert_eq!((home.name.as_str(), home.emoji.as_str(), home.color.as_deref()), ("Home", "🏠", Some("#4691c3")));
    assert_eq!(lines(&home.rows), ["News https://news.test/"]);
    assert_eq!(plan.favorites.iter().map(line).collect::<Vec<_>>(), ["Music https://music.test/"]);
    let open: Vec<_> = plan.archive.iter().map(|t| (t.title.as_str(), t.space.as_str(), t.at)).collect();
    assert_eq!(open, [("Open", "default", Some(1_797_000_000_001.0))], "a new tab has nothing in it");
    let folders: Vec<_> = plan.profiles.iter().map(|p| (p.key.as_str(), p.name.as_str())).collect();
    assert_eq!(folders, [("Default", "Work"), ("Profile p-2", "Home")]);
    assert!(plan.left.is_empty(), "{:?}", plan.left);
}

#[test]
fn a_pin_is_one_however_many_windows_show_it() {
    let mut v = usual();
    // The same pins again, told by a key of their own; and a window whose pins have none.
    for t in v["tabs"].as_array_mut().unwrap() {
        t["pinKey"] = json!(format!("k-{}", t["id"].as_str().unwrap()));
    }
    v["groups"][0]["pinKey"] = json!("k-f1");
    let more = [
        tab(
            "x1",
            "default",
            "Music",
            "https://music.test/",
            json!({ "pin": { "as": "tile" }, "pinKey": "k-t1", "windowId": "w2" }),
        ),
        tab("x2", "default", "Guide", "https://docs.test/guide", json!({ "pinKey": "k-g1", "windowId": "w2" })),
        tab("x3", "default", "Version 3", "https://docs.test/v3", json!({ "windowId": "w2" })),
        tab("x4", "default", "Calendar", "https://cal.test/", json!({ "pin": { "as": "row" }, "windowId": "w2" })),
        tab("x5", "default", "Second", "https://second.test/", json!({ "windowId": "w2" })),
        tab("x6", "default", "Private", "https://private.test/", json!({ "windowId": "w3" })),
    ];
    v["tabs"].as_array_mut().unwrap().extend(more);
    v["groups"].as_array_mut().unwrap().push(group(
        "y1",
        "Docs",
        &["x2", "x3"],
        json!({ "pinKey": "k-f1", "windowId": "w2" }),
    ));
    let windows = v["windows"].as_array_mut().unwrap();
    windows.insert(0, json!({ "id": "w2", "tabIds": ["x1", "x2", "x3", "x4", "x5"] }));
    windows.push(json!({ "id": "w3", "tabIds": ["x6"], "incognito": true }));
    let plan = read(&[file(&v)]).expect("a plan");
    sound(&plan);
    let all = lines(&plan.spaces[0].rows);
    assert_eq!(all.len(), 8, "{all:?}");
    assert_eq!(all[5..7], ["  Version 2 https://docs.test/v2", "  Version 3 https://docs.test/v3"]);
    assert_eq!((plan.favorites.len(), plan.archive.len()), (1, 2), "nothing of a private window");
}

#[test]
fn pins_no_window_shows_tables_and_copies() {
    let mut v = usual();
    v["parkedPins"] = json!({ "p-2": {
        "groups": [{ "id": "q1", "name": "Trips", "icon": "✈️", "parentId": null }],
        "tabs": [tab("z1", "p-2", "Trains", "https://trains.test/", json!({ "groupId": "q1" })),
            tab("z2", "p-2", "Radio", "https://radio.test/", json!({ "pin": { "as": "tile" } }))] } });
    // Rows filed by their ids, as another version has them.
    for key in ["tabs", "windows", "groups"] {
        let rows =
            v[key].as_array().unwrap().iter().map(|r| (r["id"].as_str().unwrap().to_owned(), r.clone())).collect();
        v[key] = Value::Object(rows);
    }
    let plan = read(&[file(&v)]).expect("a plan");
    assert_eq!(lines(&plan.spaces[1].rows), ["News https://news.test/", "[✈️ Trips]", "  Trains https://trains.test/"]);
    assert_eq!((plan.spaces[0].rows.len(), plan.favorites.len()), (3, 2));

    let copy = |n: u32, t: f64| Given {
        at: t,
        ..given(&format!("session-backup-{n}.json"), &json!({ "backupAt": 1, "session": usual() }))
    };
    let cut = bytes("session.json", b"{\"profiles\":".to_vec());
    assert_eq!(read(std::slice::from_ref(&cut)), Err(Why::Broken));
    assert_eq!(read(&[cut, copy(1, 1.0), copy(2, 2.0)]).expect("a copy").spaces.len(), 2);
    assert_eq!(read(&[given("session.json", &json!({ "version": 99 }))]), Err(Why::Unknown));
}

#[test]
fn one_page_among_the_favorites_of_two_profiles_comes_once() {
    let mut v = usual();
    let same = tab("t2", "p-2", "Music", "https://music.test/", json!({ "pin": { "as": "tile" } }));
    v["tabs"].as_array_mut().unwrap().push(same);
    let plan = read(&[file(&v)]).expect("a plan");
    assert_eq!((plan.favorites.len(), plan.left.n(LeftWhy::There)), (1, 1));
}

#[test]
fn whatever_the_file_says_there_is_an_answer() {
    let mut circle = usual();
    circle["groups"][0]["parentId"] = json!("f2");
    sound(&read(&[file(&circle)]).expect("a circle is cut"));
    cut_off(&[file(&usual())], 0, &read);
    wrong_types(&[file(&usual())], 0, &plain, &usual(), &read);
}
