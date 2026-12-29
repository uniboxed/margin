// Zen's sidebar.

use super::*;
use crate::bring::plan::LeftWhy;

const PATH: &str = "Profiles/ab12.Default (release)/zen-sessions.jsonlz4";
const COPY: &str = "Profiles/ab12.Default (release)/zen-sessions-backup/clean.jsonlz4";

fn read(files: &[Given]) -> Result<Plan, Why> {
    super::super::read(Format::ZenSession, "zen", files)
}

/// Packed the plainest way: all of it as it is, in one piece. (Real packing: `read/lz4.rs`.)
fn pack(v: &Value) -> Vec<u8> {
    let text = v.to_string().into_bytes();
    let mut out = b"mozLz40\0".to_vec();
    out.extend(u32::try_from(text.len()).unwrap().to_le_bytes());
    if text.len() < 15 {
        out.push((text.len() as u8) << 4);
    } else {
        out.push(0xf0);
        let mut rest = text.len() - 15;
        while rest >= 255 {
            out.push(255);
            rest -= 255;
        }
        out.push(rest as u8);
    }
    out.extend(text);
    out
}

fn file(v: &Value) -> Given {
    bytes(PATH, pack(v))
}

fn tab(id: &str, space: &str, title: &str, url: &str, more: Value) -> Value {
    let mut t = json!({ "entries": [{ "url": "https://before.test/", "title": "Before" }, { "url": url, "title": title }],
        "index": 2, "lastAccessed": 1_797_000_000_000_i64, "pinned": true, "zenWorkspace": space, "zenSyncId": id,
        "zenEssential": false, "zenIsEmpty": false, "zenIsGlance": false, "groupId": null });
    for (k, v) in more.as_object().unwrap() {
        t[k] = v.clone();
    }
    t
}

fn empty(id: &str, folder: &str) -> Value {
    tab(id, "{1}", "", "", json!({ "zenIsEmpty": true, "groupId": folder, "entries": [] }))
}

fn usual() -> Value {
    json!({
        "spaces": [
            { "uuid": "{1}", "name": "Work", "icon": "💼", "theme": { "type": "gradient", "opacity": 0.4, "texture": 0.2,
                "gradientColors": [{ "c": [0, 0, 255], "isPrimary": false }, { "c": [255, 128, 0], "isPrimary": true }] } },
            { "uuid": "{2}", "name": "Home", "icon": "chrome://browser/skin/zen-icons/selectable/star.svg", "theme": null },
        ],
        "folders": [
            { "id": "f1", "name": "Docs", "parentId": null, "collapsed": true, "userIcon": "" },
            { "id": "f2", "name": "Old", "parentId": "f1", "collapsed": false,
                "userIcon": "chrome://browser/skin/zen-icons/selectable/leaf.svg" },
            { "id": "f3", "name": "Nothing in it", "parentId": null },
        ],
        "tabs": [
            tab("e1", "{1}", "Music", "https://music.test/", json!({ "zenEssential": true })),
            tab("t1", "{1}", "Mail", "https://mail.test/inbox",
                json!({ "_zenPinnedInitialState": { "entry": { "url": "https://mail.test/", "title": "Mail" } } })),
            empty("x1", "f1"),
            tab("t2", "{1}", "Guide", "https://docs.test/guide", json!({ "groupId": "f1" })),
            empty("x2", "f2"),
            tab("t3", "{1}", "Version 1", "https://docs.test/v1", json!({ "groupId": "f2" })),
            empty("x3", "f3"),
            tab("t4", "{1}", "Calendar", "https://cal.test/", json!({ "groupId": "a split's" })),
            tab("t5", "{2}", "News", "https://news.test/", json!({})),
            tab("g1", "{2}", "A glance", "https://glance.test/", json!({ "zenIsGlance": true })),
            tab("o1", "{2}", "Open", "https://open.test/", json!({ "pinned": false })),
            tab("o2", "{2}", "Newer", "https://open2.test/", json!({ "pinned": false, "lastAccessed": 1_797_000_000_005_i64 })),
        ],
    })
}

#[test]
fn a_usual_session() {
    let plan = read(&[file(&usual())]).expect("a plan");
    sound(&plan);
    let [work, home] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!((work.key.as_str(), work.name.as_str(), work.emoji.as_str()), ("{1}", "Work", "💼"));
    assert_eq!(
        lines(&work.rows),
        [
            "Mail https://mail.test/",
            "[Docs]",
            "  Guide https://docs.test/guide",
            "  [🍃 Old]",
            "    Version 1 https://docs.test/v1",
            "Calendar https://cal.test/",
        ]
    );
    assert_eq!(keys(&work.rows), ["t1", "f1", "t2", "f2", "t3", "t4"]);
    let back = work.background.as_ref().expect("a background");
    assert_eq!(back["colors"], json!(["#ff8000", "#0000ff"]), "the first is the space's own");
    assert_eq!((work.color.as_deref(), &back["intensity"]), (Some("#ff8000"), &json!(0.4)));
    assert_eq!((home.emoji.as_str(), &home.color, &home.background), ("⭐", &None, &None));
    assert_eq!(lines(&home.rows), ["News https://news.test/"]);
    assert_eq!(plan.favorites.iter().map(line).collect::<Vec<_>>(), ["Music https://music.test/"]);
    let open: Vec<_> = plan.archive.iter().map(|a| (a.key.as_str(), a.space.as_str())).collect();
    assert_eq!(open, [("o2", "{2}"), ("o1", "{2}")]);
    assert!(plan.left.is_empty(), "{:?}", plan.left);
}

#[test]
fn broken_empty_and_another() {
    assert_eq!(read(&[bytes(PATH, b"mozLz40\0".to_vec())]), Err(Why::Broken));
    assert_eq!(read(&[bytes(PATH, b"{}".to_vec())]), Err(Why::Unknown));
    assert_eq!(read(&[file(&json!({ "tabs": [] }))]), Err(Why::Unknown));
    assert_eq!(read(&[file(&json!({ "spaces": [], "tabs": [], "folders": [] }))]), Err(Why::Empty));
    let copy = bytes(COPY, pack(&usual()));
    assert_eq!(read(&[bytes(PATH, Vec::new()), copy]).expect("its copy").spaces.len(), 2);
}

#[test]
fn a_loop_deep_many_and_strange() {
    let space = json!([{ "uuid": "{1}", "name": "S", "icon": "javascript:1" }]);
    let of = |folders: Vec<Value>, tabs: Vec<Value>| {
        read(&[file(&json!({ "spaces": space, "folders": folders, "tabs": tabs }))])
    };
    let f = |id: &str, parent: Value| json!({ "id": id, "name": id, "parentId": parent });
    let looped = of(
        vec![f("a", json!("b")), f("b", json!("a")), f("c", json!("c"))],
        vec![
            tab("1", "{1}", "One", "https://one.test/", json!({ "groupId": "a" })),
            tab("2", "{1}", "Two", "https://two.test/", json!({ "groupId": "b" })),
            tab("3", "{1}", "Three", "https://three.test/", json!({ "groupId": "c" })),
            tab("3", "{1}", "Three again", "https://three.test/", json!({ "groupId": "c" })),
        ],
    )
    .expect("a plan");
    sound(&looped);
    assert_eq!(links_in(&looped.spaces[0].rows), 3, "{:?}", lines(&looped.spaces[0].rows));
    assert_eq!(looped.spaces[0].emoji, "");

    let name = |i: usize| format!("f{i}");
    let folders = (0..40).map(|i| f(&name(i), if i == 0 { Value::Null } else { json!(name(i - 1)) })).collect();
    let tabs = (0..40)
        .map(|i| tab(&format!("t{i}"), "{1}", "T", &format!("https://t{i}.test/"), json!({ "groupId": name(i) })));
    let plan = of(folders, tabs.collect()).expect("a plan");
    sound(&plan);
    assert_eq!((depth(&plan.spaces[0].rows), links_in(&plan.spaces[0].rows)), (16, 40));
    let many = (0..=LINKS_MAX).map(|i| tab(&format!("t{i}"), "{1}", "N", &format!("https://n{i}.test/"), json!({})));
    let plan = of(vec![], many.collect()).expect("a plan");
    assert_eq!((links_in(&plan.spaces[0].rows), plan.left.n(LeftWhy::TooMany)), (LINKS_MAX, 1));
    let plan = of(
        vec![],
        vec![
            tab("1", "{1}", "\u{202e}evil", "https://tilda:secret@a.test/", json!({})),
            tab("2", "{1}", "S", "javascript:1", json!({})),
            tab("3", "{9}", "Of no space", "https://b.test/", json!({})),
            tab("", "{1}", "No id", "https://c.test/", json!({})),
        ],
    )
    .expect("a plan");
    sound(&plan);
    assert_eq!(
        lines(&plan.spaces[0].rows),
        ["evil https://a.test/", "Of no space https://b.test/", "No id https://c.test/",]
    );
    assert_eq!(plan.left.n(LeftWhy::NotWeb), 1);
}

#[test]
fn whatever_the_file_says_there_is_an_answer() {
    let files = [file(&usual())];
    cut_off(&files, 0, &read);
    wrong_types(&files, 0, &pack, &usual(), &read);
}

#[test]
fn custom_names_and_colors_come_with_the_tabs_and_a_split_needs_no_folder() {
    let session = json!({
        "spaces": [{ "uuid": "w", "name": "Work", "theme": {
            "gradientColors": [{ "isPrimary": true, "isCustom": true, "c": "#AA5522" }]
        }}],
        "folders": [
            { "id": "docs", "name": "Docs" },
            { "id": "pair", "splitViewGroup": true, "parentId": "docs" }
        ],
        "tabs": [
            tab("a", "w", "Start", "https://a.test/", json!({ "zenStaticLabel": "My guide", "groupId": "pair" })),
            tab("b", "w", "End", "https://b.test/", json!({ "groupId": "pair" })),
            tab("c", "w", "Mail", "https://c.test/", json!({ "zenStaticLabel": "Inbox", "zenEssential": true })),
        ]
    });
    let plan = read(&[file(&session)]).unwrap();
    let work = &plan.spaces[0];
    assert_eq!(work.color.as_deref(), Some("#aa5522"));
    assert_eq!(lines(&work.rows), ["[Docs]", "  My guide: Start https://a.test/", "  End https://b.test/"]);
    assert_eq!(plan.favorites[0].name.as_deref(), Some("Inbox"));
}
