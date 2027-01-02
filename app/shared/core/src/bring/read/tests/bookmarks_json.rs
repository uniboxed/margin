// Chromium's bookmarks.

use super::html::{BAR, Html, export};
use super::*;
use crate::bring::plan::LeftWhy;

const DAY: f64 = 86_400_000.0;

fn read(files: &[Given]) -> Result<Plan, Why> {
    super::super::read(Format::ChromiumBookmarks, "chrome", files)
}

fn a(name: &str, url: &str) -> Value {
    json!({ "date_added": "13370000000000000", "guid": "0", "id": "7", "name": name, "type": "url", "url": url })
}

fn folder(name: &str, children: Vec<Value>) -> Value {
    json!({ "children": children, "date_added": "0", "guid": "0", "id": "1", "name": name, "type": "folder" })
}

fn roots(bar: Vec<Value>, other: Vec<Value>, phone: Vec<Value>) -> Value {
    json!({ "checksum": "0", "version": 1, "roots": {
        "bookmark_bar": folder("Lesezeichenleiste", bar),
        "other": folder("Weitere Lesezeichen", other),
        "synced": folder("Mobile Lesezeichen", phone),
    } })
}

fn usual() -> Value {
    roots(
        vec![
            a("Mail", "https://mail.test/"),
            folder("Docs", vec![a("Guide", "https://docs.test/guide")]),
            a("", "https://icon.test/"),
        ],
        vec![a("Loose", "https://loose.test/"), folder("Recipes", vec![a("Bread", "https://bread.test/")])],
        vec![a("Phone", "https://phone.test/")],
    )
}

fn state(profiles: &[(&str, &str)]) -> Value {
    let cache: serde_json::Map<String, Value> = profiles
        .iter()
        .map(|(key, name)| {
            ((*key).into(), json!({ "name": name, "user_name": "tilda@mail.test", "gaia_name": "Tilda T" }))
        })
        .collect();
    let order: Vec<&str> = profiles.iter().map(|(key, _)| *key).rev().collect();
    json!({ "profile": { "info_cache": cache, "profiles_order": order } })
}

#[test]
fn a_usual_profile() {
    let plan = read(&[given("Local State", &state(&[("Default", "Tilda")])), given("Default/Bookmarks", &usual())]);
    let plan = plan.expect("a plan");
    sound(&plan);
    let [s] = plan.spaces.as_slice() else { panic!("{:?}", plan.spaces) };
    assert_eq!((s.key.as_str(), s.name.as_str(), s.profile.as_deref()), ("Default", "Personal", Some("Default")));
    assert_eq!(
        lines(&s.rows),
        ["Mail https://mail.test/", "[Docs]", "  Guide https://docs.test/guide", "icon.test https://icon.test/",]
    );
    assert_eq!(
        lines(&s.other),
        [
            "Loose https://loose.test/",
            "[Recipes]",
            "  Bread https://bread.test/",
            "[Mobile Lesezeichen]",
            "  Phone https://phone.test/",
        ]
    );
}

#[test]
fn the_browsers_file_and_its_export_give_the_same_ids() {
    let own = read(&[given("Default/Bookmarks", &usual())]).expect("a plan");
    // (As it writes one: the bar's marked, the others at the top, the phone's a folder there.)
    let file = export(&[
        Html::Folder(
            "Lesezeichenleiste",
            BAR,
            vec![
                Html::Link("Mail", "https://mail.test/"),
                Html::Folder("Docs", "", vec![Html::Link("Guide", "https://docs.test/guide")]),
                Html::Link("", "https://icon.test/"),
            ],
        ),
        Html::Link("Loose", "https://loose.test/"),
        Html::Folder("Recipes", "", vec![Html::Link("Bread", "https://bread.test/")]),
        Html::Folder("Mobile Lesezeichen", "", vec![Html::Link("Phone", "https://phone.test/")]),
    ]);
    let file = super::super::html::read("chrome", &file).expect("a plan");
    assert_eq!((&own.spaces[0].rows, &own.spaces[0].other), (&file.spaces[0].rows, &file.spaces[0].other));
    assert_eq!(own.spaces[0].key, file.spaces[0].key);
}

#[test]
fn a_space_for_every_profile_in_the_browsers_order() {
    let one = |url: &str| roots(vec![a("A", url)], vec![], vec![]);
    let plan = read(&[
        given("Local State", &state(&[("Default", "Work"), ("Profile 1", "Home"), ("Profile 3", "Never used")])),
        given("Default/Bookmarks", &one("https://a.test/")),
        given("Profile 1/Bookmarks", &one("https://b.test/")),
        // (A folder the browser doesn't list any more, or not yet.)
        given("Profile 2/Bookmarks", &one("https://c.test/")),
    ])
    .expect("a plan");
    let names: Vec<_> = plan.spaces.iter().map(|s| (s.key.as_str(), s.name.as_str())).collect();
    assert_eq!(names, [("Profile 1", "Home"), ("Default", "Work"), ("Profile 2", "Profile 2")]);
    assert_eq!(
        plan.profiles.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(),
        ["Never used", "Home", "Work", "Profile 2"]
    );
    assert!(!format!("{plan:?}").contains("tilda@"), "the mail beside the name isn't taken");
}

#[test]
fn signed_in_without_sync_both_files_are_one() {
    let account = roots(
        vec![a("Mail", "https://mail.test/"), folder("Docs", vec![a("New", "https://docs.test/new")])],
        vec![],
        vec![],
    );
    let files = [given("Default/Bookmarks", &usual()), given("Default/AccountBookmarks", &account)];
    let plan = read(&files).expect("a plan");
    sound(&plan);
    assert_eq!(
        lines(&plan.spaces[0].rows),
        [
            "Mail https://mail.test/",
            "[Docs]",
            "  Guide https://docs.test/guide",
            "  New https://docs.test/new",
            "icon.test https://icon.test/",
        ]
    );
    assert_eq!(read(&files[1..]).expect("only the account's").spaces.len(), 1);
}

#[test]
fn one_that_keeps_its_only_profile_in_the_folder_itself() {
    let plan = read(&[given("Bookmarks", &usual())]).expect("a plan");
    assert_eq!((plan.spaces[0].key.as_str(), plan.spaces[0].rows.len()), ("Default", 3));
}

#[test]
fn a_browser_that_no_longer_writes_them_says_so() {
    let at = |path: &str, at: f64| Given { path: path.into(), at, ..given("", &usual()) };
    let locked = |t: f64| Given { path: "Default/EncryptedBookmarks2".into(), at: t, bytes: Vec::new() };
    assert_eq!(read(&[at("Default/Bookmarks", 0.0), locked(2.0 * DAY)]), Err(Why::NoBookmarks), "an old copy");
    assert_eq!(read(&[locked(DAY)]), Err(Why::NoBookmarks));
    assert!(read(&[at("Default/Bookmarks", 10.0 * DAY), locked(10.2 * DAY)]).is_ok(), "both are written");
    // Another profile that still does: its things, the first named as unread.
    let plan =
        read(&[at("Default/Bookmarks", 0.0), locked(2.0 * DAY), at("Profile 1/Bookmarks", 2.0 * DAY)]).expect("one");
    assert_eq!((plan.spaces.len(), plan.left.n(LeftWhy::Unreadable)), (1, 1));
}

#[test]
fn a_locked_file_that_has_the_same_in_it_gives_nothing_up() {
    // What a real one is like: written once by a newer version, months after the last bookmark.
    let plain = Given { at: 0.0, ..given("Default/Bookmarks", &usual()) };
    let packed = |bytes: usize| 3 + 16 * (bytes / 16 + 1);
    let locked =
        |path: &str, bytes: usize| Given { path: path.into(), at: 200.0 * DAY, bytes: bytes.to_string().into_bytes() };
    let same = locked("Default/EncryptedBookmarks2", packed(plain.bytes.len()));
    assert!(read(&[plain.clone(), same]).expect("a plan").left.is_empty());
    let more = locked("Default/EncryptedBookmarks2", packed(plain.bytes.len() + 400));
    assert_eq!(read(&[plain.clone(), more]), Err(Why::NoBookmarks), "bookmarks were added since");
    // The one of somebody signed in goes the same way, on its own.
    let account = locked("Default/EncryptedAccountBookmarks2", 900);
    let plan = read(&[plain, account]).expect("the other file");
    assert_eq!((plan.spaces.len(), plan.left.n(LeftWhy::Unreadable)), (1, 1));
}

#[test]
fn lists_in_a_root_of_its_own_come_with_the_others() {
    let mut v = roots(vec![a("Mail", "https://mail.test/")], vec![], vec![]);
    v["roots"]["custom_root"] = json!({
        "speedDial": folder("Speed Dial", vec![a("Music", "https://music.test/"), folder("This Mac", vec![])]),
        "unsorted": folder("Unsorted", vec![a("Loose", "https://loose.test/")]),
        "userRoot": folder("Mine", vec![folder("Recipes", vec![a("Bread", "https://bread.test/")])]),
        "pinboard": folder("Pinboard", vec![a("Pin", "https://pin.test/")]),
        "trash": folder("Trash", vec![a("Gone", "https://gone.test/")]),
    });
    let plan = read(&[given("Default/Bookmarks", &v)]).expect("a plan");
    sound(&plan);
    assert_eq!(lines(&plan.spaces[0].rows), ["Mail https://mail.test/"]);
    assert_eq!(
        lines(&plan.spaces[0].other),
        [
            "Loose https://loose.test/",
            "[Recipes]",
            "  Bread https://bread.test/",
            "[Speed Dial]",
            "  Music https://music.test/",
            "[Pinboard]",
            "  Pin https://pin.test/",
        ]
    );
}

#[test]
fn broken_empty_and_another() {
    let cut = bytes("Default/Bookmarks", b"{\"roots\":{\"bookm".to_vec());
    assert_eq!(read(std::slice::from_ref(&cut)), Err(Why::Broken));
    let spare = given("Default/Bookmarks.bak", &usual());
    assert_eq!(read(&[cut.clone(), spare]).expect("its copy").spaces.len(), 1);
    let plan = read(&[cut, given("Profile 1/Bookmarks", &usual())]).expect("the other profile");
    assert_eq!((plan.spaces.len(), plan.left.n(LeftWhy::Unreadable)), (1, 1));
    assert_eq!(read(&[given("Default/Bookmarks", &json!({ "a": 1 }))]), Err(Why::Unknown));
    assert_eq!(read(&[given("Default/Bookmarks", &roots(vec![], vec![], vec![]))]), Err(Why::Empty));
    assert_eq!(
        read(&[given("Local State", &state(&[("Default", "T")]))]),
        Err(Why::Empty),
        "nothing was ever bookmarked"
    );
}

#[test]
fn deep_many_and_strange() {
    let mut deep = vec![a("Last", "https://last.test/")];
    for i in 0..40 {
        deep = vec![a("L", &format!("https://l{i}.test/")), folder(&format!("F{i}"), deep)];
    }
    let plan = read(&[given("Default/Bookmarks", &roots(deep, vec![], vec![]))]).expect("a plan");
    sound(&plan);
    assert_eq!((depth(&plan.spaces[0].rows), links_in(&plan.spaces[0].rows)), (16, 41));
    let many = (0..=LINKS_MAX).map(|i| a("N", &format!("https://n{i}.test/"))).collect();
    let plan = read(&[given("Default/Bookmarks", &roots(many, vec![], vec![]))]).expect("a plan");
    assert_eq!((links_in(&plan.spaces[0].rows), plan.left.n(LeftWhy::TooMany)), (LINKS_MAX, 1));
    let odd = vec![
        a("\u{202e}evil\n", "https://tilda:secret@a.test/"),
        a("Script", "javascript:void(0)"),
        a("File", "file:///etc/hosts"),
        a("Own", "chrome://settings/"),
    ];
    let plan = read(&[given("Default/Bookmarks", &roots(odd, vec![], vec![]))]).expect("a plan");
    assert_eq!(lines(&plan.spaces[0].rows), ["evil https://a.test/"]);
    assert_eq!(plan.left.n(LeftWhy::NotWeb), 3);
}

#[test]
fn whatever_the_files_say_there_is_an_answer() {
    let names = state(&[("Default", "Work"), ("Profile 1", "Home")]);
    let files = [given("Default/Bookmarks", &usual()), given("Local State", &names)];
    (0..2).for_each(|which| cut_off(&files, which, &read));
    wrong_types(&files, 0, &plain, &usual(), &read);
    wrong_types(&files, 1, &plain, &names, &read);
}

#[test]
fn another_profiles_bar_has_room_before_the_optional_bookmarks() {
    let many = (0..LINKS_MAX).map(|i| a("More", &format!("https://m{i}.test/"))).collect();
    let plan = read(&[
        given("Default/Bookmarks", &roots(vec![a("Bar", "https://bar.test/")], many, vec![])),
        given("Profile 1/Bookmarks", &roots(vec![a("Work", "https://work.test/")], vec![], vec![])),
    ])
    .unwrap();
    sound(&plan);
    assert_eq!(plan.spaces.len(), 2);
    assert_eq!(lines(&plan.spaces[1].rows), ["Work https://work.test/"]);
    assert_eq!(links_in(&plan.spaces[0].other), LINKS_MAX - 2);
    assert_eq!(plan.left_of_other.n(LeftWhy::TooMany), 2);
    assert!(plan.left.is_empty());
}

#[test]
fn links_combined_by_address_are_counted_and_long_folder_names_stay_apart() {
    let same = "a".repeat(40);
    let bar = vec![
        a("One", "https://mail.test/#one"),
        a("Two", "https://mail.test/#two"),
        folder(&format!("{same}1"), vec![a("A", "https://a.test/")]),
        folder(&format!("{same}2"), vec![a("B", "https://b.test/")]),
    ];
    let plan = read(&[given("Default/Bookmarks", &roots(bar, vec![], vec![]))]).unwrap();
    sound(&plan);
    assert_eq!(plan.left.n(LeftWhy::There), 1);
    assert_eq!(plan.spaces[0].rows.len(), 3);
}
