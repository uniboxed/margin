// Arc's sidebar.

use super::*;
use crate::bring::plan::LeftWhy;

const PATH: &str = "StorableSidebar.json";

fn read(files: &[Given]) -> Result<Plan, Why> {
    super::super::read(Format::ArcSidebar, "arc", files)
}

fn tab(id: &str, parent: &str, name: Option<&str>, title: &str, url: &str) -> Value {
    json!({ "id": id, "parentID": parent, "childrenIds": [], "title": name, "createdAt": 700_000_000.0, "isUnread": false,
        "data": { "tab": { "savedTitle": title, "savedURL": url, "timeLastActiveAt": 720_000_000.5, "savedMuteStatus": "allowAudio" } } })
}

fn list(id: &str, parent: &str, name: Option<&str>, children: &[&str]) -> Value {
    json!({ "id": id, "parentID": parent, "childrenIds": children, "title": name, "createdAt": 700_000_000.0,
        "data": { "list": {} } })
}

fn container(id: &str, children: &[&str]) -> Value {
    json!({ "id": id, "parentID": null, "childrenIds": children, "title": null,
        "data": { "itemContainer": { "containerType": { "spaceItems": { "_0": "S1" } } } } })
}

/// Items as Arc lists them: an id, then its object.
fn items(all: Vec<Value>) -> Value {
    all.into_iter().flat_map(|v| [v["id"].clone(), v]).collect()
}

fn root(spaces: Vec<Value>, all: Vec<Value>) -> Value {
    json!({ "version": 1, "sidebar": { "containers": [
        { "global": {} },
        { "spaces": items(spaces), "items": items(all), "topAppsContainerIDs": [
            { "default": true }, "F1",
            { "custom": { "_0": { "machineID": "M", "directoryBasename": "Profile 1" } } }, "F2",
        ] },
        { "littleArc": {} },
        { "spaces": [], "items": [] },
    ] } })
}

fn colour(r: f64, g: f64, b: f64) -> Value {
    json!({ "red": r, "green": g, "blue": b, "alpha": 1, "colorSpace": "extendedSRGB" })
}

fn usual() -> Value {
    let theme = json!({ "background": { "single": { "_0": {
        "style": { "color": { "_0": { "blendedGradient": { "_0": {
            "translucencyStyle": "light",
            "wheel": { "complimentary": {} },
            "baseColors": [colour(1.0, 0.5, -0.02), colour(0.0, 0.0, 1.2)],
            "modifiers": { "intensityFactor": 0.61, "noiseFactor": 0.3, "overlay": "grain" },
        } } } } },
        "isVibrant": true,
        "contentOverBackgroundAppearance": "dark",
    } } } });
    let work = json!({ "id": "S1", "title": "Work", "profile": { "default": true },
        "customInfo": { "iconType": { "emoji_v2": "💼", "emoji": 128_188 }, "windowTheme": theme },
        "containerIDs": ["pinned", "P1", "unpinned", "U1"],
        "newContainerIDs": [{ "pinned": {} }, "P1", { "unpinned": { "_0": { "shared": {} } } }, "U1"] });
    let home = json!({ "id": "S2", "title": "  ",
        "profile": { "custom": { "_0": { "machineID": "M", "directoryBasename": "Profile 1" } } },
        "customInfo": { "iconType": { "icon": "star-outline" }, "windowTheme": { "background": { "single": { "_0": {
            "style": { "color": { "_0": { "blendedSingleColor": { "_0": {
                "color": colour(0.0, 0.5, 0.0), "modifiers": { "intensityFactor": 5 } } } } } } } } } } },
        // (An older one has only these.)
        "containerIDs": ["unpinned", "U2", "pinned", "P2"] });
    let mut icon = list("L2", "L1", Some("Inner"), &["T3"]);
    icon["customInfo"] = json!({ "iconType": { "emoji": 127_793 } });
    let mut split = list("X1", "P1", None, &["T4", "T5"]);
    split["data"] = json!({ "splitView": { "layoutOrientation": "horizontal", "itemWidthFactors": [0.5, 0.5] } });
    let mut easel = list("E1", "P1", Some("My drawing"), &[]);
    easel["data"] = json!({ "easel": { "easelID": "E", "title": "My drawing" } });
    root(
        vec![work, home],
        vec![
            container("P1", &["T1", "L1", "X1", "E1", "T6"]),
            tab("T1", "P1", Some("Post"), "Mail – Inbox", "https://mail.test/inbox"),
            list("L1", "P1", Some("Docs"), &["T2", "L2", "L3"]),
            tab("T2", "L1", None, "Guide", "https://docs.test/guide"),
            icon,
            tab("T3", "L2", None, "", "https://www.deep.test/a"),
            list("L3", "L1", Some("Empty"), &[]),
            split,
            tab("T4", "X1", None, "Left", "https://left.test/"),
            tab("T5", "X1", None, "Right", "https://right.test/"),
            easel,
            tab("T6", "P1", None, "Mine", "arc://settings"),
            container("U1", &["O1", "O2"]),
            tab("O1", "U1", None, "Older", "https://open1.test/"),
            json!({ "id": "O2", "parentID": "U1", "childrenIds": [], "title": "Newer", "createdAt": 1,
            "data": { "tab": { "savedURL": "https://open2.test/", "savedTitle": "x", "timeLastActiveAt": 730_000_000 } } }),
            container("P2", &["T7"]),
            tab("T7", "P2", None, "News", "https://news.test/"),
            container("U2", &[]),
            container("F1", &["A1"]),
            tab("A1", "F1", Some("Music"), "Player", "https://music.test/"),
            container("F2", &["A2"]),
            tab("A2", "F2", None, "Chat", "https://chat.test/"),
        ],
    )
}

fn rules() -> Value {
    let by = |how: &str, text: &str| json!({ "componentType": { "urlMatch": { "_0": how, "_1": text } }, "id": "C" });
    let to = |space: &str| json!({ "space": { "_0": space } });
    json!({ "version": 1, "rules": [
        "R1", { "id": "R1", "destination": to("S1"), "sourceComponents": [by("contains", "docs.test"), by("contains", "wiki.test/a")] },
        "R2", { "id": "R2", "destination": { "littleArc": {} }, "sourceComponents": [by("contains", "x.test")] },
        "R3", { "id": "R3", "destination": to("S1"), "sourceComponents": [by("contains", "y.test"),
            { "componentType": { "sourceApp": { "_0": "Mail" } } }] },
        "R4", { "id": "R4", "destination": to("S9"), "sourceComponents": [by("contains", "z.test")] },
        "R5", { "id": "R5", "destination": to("S2"), "sourceComponents": [by("equals", "https://q.test/")] },
    ] })
}

fn files() -> Vec<Given> {
    let names = json!({ "profile": { "info_cache": {
        "Default": { "name": "Tilda", "user_name": "tilda@mail.test" }, "Profile 1": { "name": "Side job" } } } });
    vec![given(PATH, &usual()), given("StorableLinkRouting.json", &rules()), given("User Data/Local State", &names)]
}

#[test]
fn a_usual_sidebar() {
    let plan = read(&files()).expect("a plan");
    sound(&plan);
    let [work, home] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!((work.key.as_str(), work.name.as_str(), work.emoji.as_str()), ("S1", "Work", "💼"));
    assert_eq!(
        lines(&work.rows),
        [
            "Post: Mail – Inbox https://mail.test/inbox",
            "[Docs]",
            "  Guide https://docs.test/guide",
            "  [🌱 Inner]",
            "    deep.test https://www.deep.test/a",
            "Left https://left.test/",
            "Right https://right.test/",
        ]
    );
    assert_eq!(keys(&work.rows), ["T1", "L1", "T2", "L2", "T3", "T4", "T5"], "its own ids");
    let back = work.background.as_ref().expect("a background");
    assert_eq!(back["colors"], json!(["#ff8000", "#0000ff"]), "outside of 0 to 1: the nearest");
    assert_eq!((&back["wheel"], &back["appearance"]), (&json!("complementary"), &json!("dark")));
    assert_eq!((&back["intensity"], &back["amount"]), (&json!(0.61), &json!(0.3)));
    assert_eq!(work.color.as_deref(), Some("#ff8000"));
    assert_eq!((home.name.as_str(), home.emoji.as_str(), home.color.as_deref()), ("Space 2", "⭐", Some("#008000")));
    assert_eq!(lines(&home.rows), ["News https://news.test/"]);
    assert_eq!(
        plan.favorites.iter().map(line).collect::<Vec<_>>(),
        ["Music: Player https://music.test/", "Chat https://chat.test/",]
    );
    // Each profile's name, never the mail beside it.
    let profiles: Vec<_> = plan.profiles.iter().map(|p| (p.key.as_str(), p.name.as_str())).collect();
    assert_eq!(profiles, [("Default", "Tilda"), ("Profile 1", "Side job")]);
    assert_eq!((work.profile.as_deref(), home.profile.as_deref()), (Some("Default"), Some("Profile 1")));
    // The open tabs, the newest first, with their own time.
    let open: Vec<_> = plan.archive.iter().map(|a| (a.key.as_str(), a.title.as_str(), a.space.as_str())).collect();
    assert_eq!(open, [("O2", "Newer", "S1"), ("O1", "Older", "S1")]);
    assert_eq!(plan.archive[0].at, Some((730_000_000.0 + 978_307_200.0) * 1000.0));
    // The rules Margin can say.
    let rules: Vec<_> = plan.rules.iter().map(|r| (r.key.as_str(), r.pattern.as_str(), r.space.as_str())).collect();
    assert_eq!(rules, [("R1", "docs.test", "S1"), ("R1:1", "wiki.test/a", "S1")]);
    let left: Vec<_> = plan.left.groups().map(|(w, g)| (w, g.n)).collect();
    assert_eq!(left, [(LeftWhy::NotWeb, 1), (LeftWhy::OnlyThere, 1), (LeftWhy::Rules, 4)]);
}

#[test]
fn the_rules_or_names_missing_or_broken_stop_nothing() {
    let all = files();
    let plan = read(&all[..1]).expect("a plan");
    assert!(plan.rules.is_empty() && plan.left.n(LeftWhy::Rules) == 0);
    assert_eq!(plan.profiles[1].name, "Profile 1");
    let broken = [
        all[0].clone(),
        bytes("StorableLinkRouting.json", b"{\"rules".to_vec()),
        bytes("User Data/Local State", b"?".to_vec()),
    ];
    let plan = read(&broken).expect("a plan");
    assert_eq!((plan.spaces.len(), plan.left.n(LeftWhy::Unreadable)), (2, 1));
}

#[test]
fn a_broken_file_gives_way_to_its_newest_copy() {
    let copy = |name: &str, at: f64, v: &Value| Given { at, ..given(name, v) };
    let mut old = usual();
    old["sidebar"]["containers"][1]["spaces"][1]["title"] = json!("Old");
    let mut files = vec![
        bytes(PATH, b"{\"sidebar\":".to_vec()),
        copy("StorableSidebar.2026-12-01.json", 1.0, &old),
        copy("StorableSidebar.2026-12-20.json", 3.0, &usual()),
        copy("StorableSidebar.2026-12-21.json", 5.0, &json!({})),
    ];
    assert_eq!(read(&files).expect("the copy").spaces[0].name, "Work");
    files.truncate(1);
    assert_eq!(read(&files), Err(Why::Broken), "without them: broken, so they're asked for");
}

#[test]
fn what_isnt_a_sidebar_is_said_as_that() {
    let one = |v: Value| read(&[given(PATH, &v)]);
    assert_eq!(one(json!({})), Err(Why::Unknown));
    assert_eq!(one(json!([1, 2])), Err(Why::Unknown));
    assert_eq!(one(json!({ "sidebar": { "containers": [{ "global": {} }] } })), Err(Why::Unknown));
    assert_eq!(read(&[bytes(PATH, Vec::new())]), Err(Why::Broken));
    assert_eq!(one(root(Vec::new(), Vec::new())), Err(Why::Empty));
}

#[test]
fn a_loop_and_a_folder_forty_deep_end() {
    let space = json!({ "id": "S1", "title": "S", "containerIDs": ["pinned", "P1"] });
    // Two folders in each other, one in itself, and a tab listed twice.
    let looped = root(
        vec![space.clone()],
        vec![
            container("P1", &["A", "C", "T", "T", "P1"]),
            list("A", "P1", Some("A"), &["B", "T"]),
            list("B", "A", Some("B"), &["A", "T9"]),
            list("C", "C", Some("C"), &["C", "T8"]),
            tab("T", "A", None, "T", "https://t.test/"),
            tab("T8", "C", None, "T8", "https://t8.test/"),
            tab("T9", "B", None, "T9", "https://t9.test/"),
        ],
    );
    let plan = read(&[given(PATH, &looped)]).expect("a plan");
    assert_eq!(
        lines(&plan.spaces[0].rows),
        ["[A]", "  [B]", "    T9 https://t9.test/", "  T https://t.test/", "[C]", "  T8 https://t8.test/",]
    );

    let mut all = vec![container("P1", &["L0"])];
    for i in 0..40 {
        let (id, next, t) = (format!("L{i}"), format!("L{}", i + 1), format!("T{i}"));
        let parent = if i == 0 { "P1".into() } else { format!("L{}", i - 1) };
        all.push(list(&id, &parent, Some(&id), &[&t, &next]));
        all.push(tab(&t, &id, None, &t, &format!("https://t{i}.test/")));
    }
    let plan = read(&[given(PATH, &root(vec![space], all))]).expect("a plan");
    sound(&plan);
    assert_eq!((depth(&plan.spaces[0].rows), links_in(&plan.spaces[0].rows)), (16, 40), "flat from there, none lost");
    assert_eq!(plan.left.n(LeftWhy::Unreadable), 1, "the forty-first is named and isn't there");
}

#[test]
fn children_are_found_by_their_parent_too() {
    let space = json!({ "id": "S1", "title": "S", "containerIDs": ["pinned", "P1"] });
    let bare = |id: &str, parent: Value, data: Value| json!({ "id": id, "parentID": parent, "data": data });
    let link = json!({ "tab": { "savedURL": "https://a.test/", "savedTitle": "A" } });
    let v = root(
        vec![space],
        vec![
            bare("P1", Value::Null, json!({ "itemContainer": {} })),
            bare("L", json!("P1"), json!({ "list": {} })),
            bare("T", json!("L"), link),
        ],
    );
    assert_eq!(
        lines(&read(&[given(PATH, &v)]).expect("a plan").spaces[0].rows),
        ["[New Folder]", "  A https://a.test/"]
    );
}

#[test]
fn links_past_the_most_are_counted() {
    let space = json!({ "id": "S1", "title": "S", "containerIDs": ["pinned", "P1"] });
    let ids: Vec<String> = (0..=LINKS_MAX).map(|i| format!("T{i}")).collect();
    let mut all = vec![container("P1", &ids.iter().map(String::as_str).collect::<Vec<_>>())];
    all.extend(ids.iter().map(|id| tab(id, "P1", None, "T", &format!("https://{id}.test/"))));
    let plan = read(&[given(PATH, &root(vec![space], all))]).expect("a plan");
    assert_eq!((links_in(&plan.spaces[0].rows), plan.left.n(LeftWhy::TooMany)), (LINKS_MAX, 1));
}

#[test]
fn a_strangers_words_are_words() {
    let space = json!({ "id": "S1", "title": "W\u{202e}or\u{0}k\nOne", "containerIDs": ["pinned", "P1"],
        "customInfo": { "iconType": { "emoji_v2": "<img>", "icon": "../../x" } } });
    let v = root(
        vec![space],
        vec![
            container("P1", &["T1", "T2", "T3", "T4"]),
            tab("T1", "P1", Some("\u{202e}\u{200f}"), "a\u{7}\u{202e}b", "https://tilda:secret@a.test/x"),
            tab("T2", "P1", None, "Script", "javascript:alert(1)"),
            tab("T3", "P1", None, "File", "file:///etc/hosts"),
            tab("T4", "P1", None, "Bold <b>", "https://b.test/"),
        ],
    );
    let plan = read(&[given(PATH, &v)]).expect("a plan");
    sound(&plan);
    assert_eq!((plan.spaces[0].name.as_str(), plan.spaces[0].emoji.as_str()), ("Work One", ""));
    assert_eq!(lines(&plan.spaces[0].rows), ["ab https://a.test/x", "Bold <b> https://b.test/"]);
    assert_eq!(plan.left.n(LeftWhy::NotWeb), 2);
}

#[test]
fn whatever_the_file_says_there_is_an_answer() {
    let all = files();
    (0..3).for_each(|which| cut_off(&all, which, &read));
    wrong_types(&all[..1], 0, &plain, &usual(), &read);
    wrong_types(&all[..2], 1, &plain, &rules(), &read);
}

#[test]
fn a_plan_can_come_from_the_thread_that_read_it() {
    let plan = std::thread::spawn(|| read(&files()).unwrap()).join().unwrap();
    let s = crate::library::state::LibState::default();
    let env = crate::bring::apply::Env { now: 1.0, letters: "abc", per_profile: false, keep_personal: false };
    let choice = crate::bring::Choice::all("safari");
    let done = crate::bring::apply::bring(&s, &Default::default(), &plan, &choice, &env);
    let back = done.state.spaces[0].background.as_ref().unwrap();
    assert_eq!(Some(back.value()), plan.spaces[0].background);
}
