// Bringing in, looking ahead, taking out: on a state, and through the library with its files (every example made up).

use std::collections::BTreeSet;
use std::path::Path;
use std::rc::Rc;
use std::time::Instant;

use serde_json::{Map, Value, json};

use super::apply::{self, Choice, Env, Stayed, untouched};
use super::plan::{
    Closed, Left, LeftWhy, Link, Maker, Part, Plan, PlanFolder, PlanRule, PlanSpace, Profile, Row, Rows,
};
use super::record::{Counts, Run, runs};
use super::*;
use crate::data::library::LibraryStore;
use crate::data::store::DataStore;
use crate::data::testing::temp;
use crate::library::js::CodePointOrder;
use crate::library::state::{LibState, state_of};
use crate::library::values::values_of;
use crate::library::{Library, LibraryHost};
use crate::session::first_run::FIRST_SPACE;

const NOW: f64 = 1_798_550_000_000.0;

// ---- made up ---------------------------------------------------------------------------------------------------------

fn link(key: &str, url: &str) -> Row {
    Row::Link(one(key, url))
}

fn one(key: &str, url: &str) -> Link {
    Link { key: key.into(), url: url.into(), title: format!("Title {key}"), name: None }
}

fn folder(key: &str, name: &str, rows: Vec<Row>) -> Row {
    Row::Folder(PlanFolder { key: key.into(), name: name.into(), emoji: None, rows })
}

fn space(key: &str, name: &str, rows: Vec<Row>) -> PlanSpace {
    PlanSpace {
        key: key.into(),
        name: name.into(),
        emoji: "💼".into(),
        color: Some("#eab200".into()),
        background: None,
        profile: None,
        rows,
        other: Vec::new(),
    }
}

/// Two spaces, a folder in a folder, a favorite, a rule and two open tabs.
fn sidebar() -> Plan {
    let work = vec![
        link("mail", "https://mail.test/"),
        folder(
            "docs",
            "Docs",
            vec![
                link("guide", "https://docs.test/guide"),
                folder("old", "Old", vec![link("v1", "https://docs.test/v1")]),
            ],
        ),
        link("cal", "https://cal.test/"),
    ];
    Plan {
        app: "arc".into(),
        spaces: vec![space("w", "Work", work), space("h", "Home", vec![link("news", "https://news.test/")])],
        favorites: vec![Link { name: Some("Music".into()), ..one("fav", "https://music.test/") }],
        rules: vec![PlanRule { key: "r".into(), pattern: "docs.test".into(), space: "w".into() }],
        archive: vec![
            Closed {
                key: "o1".into(),
                url: "https://a.test/".into(),
                title: "A".into(),
                space: "w".into(),
                at: Some(NOW - 5.0),
            },
            Closed { key: "o2".into(), url: "https://b.test/".into(), title: "B".into(), space: "h".into(), at: None },
        ],
        ..Plan::default()
    }
}

fn library_values(values: &Value) -> LibState {
    state_of(values.as_object().expect("an object"), &CodePointOrder)
}

/// As the first start makes it, with Margin's own page open in it.
fn new_library() -> Value {
    let (name, emoji, color) = FIRST_SPACE;
    json!({
        "spaces": { "sp-1": { "name": name, "emoji": emoji, "color": color, "order": 0, "browser": "safari", "profile": null } },
        "tabs": { "t-set": { "url": "margin://settings", "title": "Settings", "spaceId": "sp-1", "order": 1, "lastUsed": 5,
            "selected": true, "target": { "kind": "margin", "page": "settings" } } },
        "windows": { "1": { "spaceId": "sp-1" } },
    })
}

/// Somebody's library: two spaces, pins, a folder, a favorite, a closed tab.
fn own_library() -> Value {
    json!({
        "spaces": {
            "sp-a": { "name": "Mine", "emoji": "🌱", "color": "#00aa00", "order": 0, "browser": "chrome", "profile": "P1" },
            "sp-b": { "name": "Second", "emoji": "", "color": "#0000aa", "order": 1, "browser": "safari", "profile": null },
        },
        "folders": { "f-1": { "spaceId": "sp-a", "name": "Stuff", "open": true, "pos": 1 } },
        "pins": {
            "p-1": { "spaceId": "sp-a", "url": "https://mail.test", "title": "Mail", "folderId": null, "pos": 0,
                "target": { "kind": "web", "browser": "chrome", "profile": "P1" } },
            "p-2": { "spaceId": "sp-a", "url": "https://x.test/", "title": "X", "folderId": "f-1", "pos": 0 },
        },
        "favorites": { "fav-1": { "scope": "global", "url": "https://own.test/", "title": "Own", "pos": 0 } },
        "airTraffic": { "atc-1": { "pattern": "own.test", "spaceId": "sp-a", "enabled": true, "order": 0 } },
        "archive": { "a-1": { "url": "https://closed.test/", "title": "Closed", "spaceId": "sp-a", "closedAt": 1000 } },
        "windows": { "1": { "spaceId": "sp-a" } },
    })
}

fn env() -> Env<'static> {
    Env { now: NOW, letters: "k3f9", per_profile: false, keep_personal: false }
}

/// A run on a state, its record put with the others.
fn bring(s: &LibState, imports: &mut Map<String, Value>, plan: &Plan, choice: &Choice) -> apply::Done {
    // (A later one's id and time are its own.)
    let letters = format!("k3f{}", 9 + imports.len());
    let env = Env { now: NOW + imports.len() as f64, letters: &letters, ..env() };
    let done = apply::bring(s, imports, plan, choice, &env);
    keep(imports, &done.records);
    done
}

fn keep(imports: &mut Map<String, Value>, records: &[(String, Run)]) {
    imports.extend(records.iter().map(|(id, run)| (id.clone(), run.to_json())));
}

/// A state as it's stored, but for the collections' order.
fn stored(s: &LibState) -> Value {
    Value::Object(values_of(s, &Map::new()))
}

/// A space's pinned area as lines: a folder's name with what's in it under it.
fn area(s: &LibState, space: &str) -> Vec<String> {
    fn level(s: &LibState, space: &str, folder: Option<&str>, deep: usize, out: &mut Vec<String>) {
        use crate::library::model::order::{Kind, pin_order};
        for e in pin_order(s, space, folder) {
            let by = "  ".repeat(deep);
            match e.kind {
                Kind::Pin => out.push(format!("{by}{}", s.pins.iter().find(|p| p.id == e.id).unwrap().url)),
                Kind::Folder => {
                    out.push(format!("{by}[{}]", s.folders.iter().find(|f| f.id == e.id).unwrap().name));
                    level(s, space, Some(&e.id), deep + 1, out);
                }
            }
        }
    }
    let mut out = Vec::new();
    level(s, space, None, 0, &mut out);
    out
}

fn names(s: &LibState) -> Vec<&str> {
    s.spaces.iter().map(|sp| &*sp.name).collect()
}

// ---- bringing in ----------------------------------------------------------------------------------------------------

#[test]
fn everything_comes_behind_the_persons_own() {
    let s = library_values(&own_library());
    let done = bring(&s, &mut Map::new(), &sidebar(), &Choice::all("safari"));
    let after = &done.state;
    assert_eq!(done.new, Counts { spaces: 2, pins: 5, folders: 2, favorites: 1, rules: 1, archive: 2 });
    assert_eq!(names(after), ["Mine", "Second", "Work", "Home"]);
    assert_eq!(
        area(after, "arc:w"),
        [
            "https://mail.test/",
            "[Docs]",
            "  https://docs.test/guide",
            "  [Old]",
            "    https://docs.test/v1",
            "https://cal.test/",
        ]
    );
    assert!(after.folders.iter().filter(|f| f.id.starts_with("arc:")).all(|f| !f.open), "closed");
    let work = &after.spaces[2];
    assert_eq!((&*work.browser, &work.profile, &work.theme), ("safari", &None, &None));
    let fav = after.favorites.last().unwrap();
    assert_eq!((fav.custom_title.as_deref(), fav.pos), (Some("Music"), Some(1.0)), "after the person's own");
    let rule = after.air_traffic.last().unwrap();
    assert_eq!((&*rule.pattern, &*rule.space_id, rule.enabled), ("docs.test", "arc:w", true));
    // None of the person's own changed.
    let (before, now) = (stored(&s), stored(after));
    for (collection, list) in before.as_object().unwrap() {
        for (id, v) in list.as_object().unwrap() {
            assert_eq!(&now[collection][id], v, "{collection} {id}");
        }
    }
    // What's stored is what the rules give back: nothing is left for the next action to change.
    assert_eq!(stored(&library_values(&now)), now);
}

#[test]
fn the_archive_takes_the_open_tabs_behind_the_persons_own() {
    let s = library_values(&own_library());
    let after = bring(&s, &mut Map::new(), &sidebar(), &Choice::all("safari")).state;
    let read = library_values(&stored(&after));
    let order: Vec<&str> = read.archive.iter().map(|a| &*a.id).collect();
    assert_eq!(order, ["a-1", "arc:o1", "arc:o2"], "newest first, theirs after");
    assert!(was_open_there("arc:o1") && !was_open_there("a-1") && !was_open_there("chrome:P1:a-1"));
    let empty = bring(&library_values(&new_library()), &mut Map::new(), &sidebar(), &Choice::all("safari")).state;
    assert_eq!(empty.archive[0].closed_at, NOW - 5.0, "with their own date where nothing is in the way");
}

#[test]
fn twice_changes_nothing_and_what_the_person_did_stays() {
    let mut imports = Map::new();
    let choice = Choice::all("safari");
    let first = bring(&library_values(&own_library()), &mut imports, &sidebar(), &choice);
    let again = bring(&first.state, &mut imports, &sidebar(), &choice);
    assert!(again.records.is_empty() && again.id.is_empty() && again.new.is_empty());
    assert_eq!(stored(&again.state), stored(&first.state));
    assert!(again.run.left.is_empty(), "what's there by its own id isn't left behind: {:?}", again.run.left);

    // Renamed, moved, removed.
    let mut v = stored(&first.state);
    v["pins"]["arc:mail"]["customTitle"] = json!("Post");
    v["folders"]["arc:old"]["parentId"] = Value::Null;
    v["folders"]["arc:old"]["spaceId"] = json!("sp-b");
    v["pins"]["arc:v1"]["spaceId"] = json!("sp-b");
    v["pins"].as_object_mut().unwrap().remove("arc:cal");
    v["favorites"].as_object_mut().unwrap().remove("arc:fav");
    v["archive"].as_object_mut().unwrap().remove("arc:o1");
    let changed = library_values(&v);
    let mut plan = sidebar();
    let same = bring(&changed, &mut imports, &plan, &choice);
    assert_eq!(stored(&same.state), stored(&changed));
    assert_eq!(same.run.left.n(LeftWhy::Removed), 2, "the pin and the favorite, said");

    // Something new there: into the folder of last time, wherever the person put it.
    let Row::Folder(docs) = &mut plan.spaces[0].rows[1] else { panic!() };
    let Row::Folder(old) = &mut docs.rows[1] else { panic!() };
    old.rows.push(link("v2", "https://docs.test/v2"));
    let more = apply::bring(&changed, &imports, &plan, &choice, &env());
    assert_eq!(more.new, Counts { pins: 1, ..Counts::default() });
    assert_eq!(area(&more.state, "sp-b"), ["[Old]", "  https://docs.test/v1", "  https://docs.test/v2"]);

    // The folder is gone: made anew with only what's new.
    v["folders"].as_object_mut().unwrap().remove("arc:old");
    v["pins"].as_object_mut().unwrap().remove("arc:v1");
    let anew = bring(&library_values(&v), &mut imports, &plan, &choice);
    assert_eq!(anew.new, Counts { pins: 1, folders: 1, ..Counts::default() });
    assert_eq!(area(&anew.state, "arc:w")[2..], ["  https://docs.test/guide", "  [Old]", "    https://docs.test/v2"]);

    // A whole space removed: what's new in it stays away too, unless it's asked for.
    v["spaces"].as_object_mut().unwrap().remove("arc:w");
    let gone = library_values(&v);
    assert!(bring(&gone, &mut imports, &plan, &choice).records.is_empty());
    let back = bring(&gone, &mut imports, &plan, &Choice { again: true, ..choice });
    assert_eq!(back.new.spaces, 1);
    assert_eq!(back.run.left.n(LeftWhy::Removed), 0);
}

#[test]
fn a_restored_pin_belongs_only_to_the_run_that_brought_it_back() {
    let mut imports = Map::new();
    let first = bring(&library_values(&own_library()), &mut imports, &sidebar(), &Choice::all("safari"));
    let mut v = stored(&first.state);
    v["pins"].as_object_mut().unwrap().remove("arc:mail");
    let again = Choice { again: true, ..Choice::all("safari") };
    let second = bring(&library_values(&v), &mut imports, &sidebar(), &again);
    assert_eq!(second.new, Counts { pins: 1, ..Counts::default() });
    let (after, out) = take_out(&second.state, &mut imports, &first.id);
    assert_eq!(out.counts.pins, 4);
    assert_eq!(area(&after, "arc:w"), ["https://mail.test/"]);
    assert_eq!(take_out(&after, &mut imports, &second.id).1.counts.pins, 1);
}

#[test]
fn an_address_already_pinned_in_that_space_doesnt_come_twice() {
    let mut plan = sidebar();
    plan.spaces[0].rows.push(link("mail2", "https://MAIL.test"));
    plan.spaces[1].rows.push(link("mail3", "https://mail.test/"));
    plan.favorites.push(one("own", "https://own.test/#top"));
    let done = bring(&library_values(&own_library()), &mut Map::new(), &plan, &Choice::all("safari"));
    assert_eq!(done.run.left.n(LeftWhy::There), 2, "the second in Work and the person's own favorite");
    assert_eq!(done.new.pins, 6, "in another space it comes");
}

#[test]
fn favorites_take_the_free_places_and_the_rest_is_pinned_on_top() {
    let list = |n: usize| (0..n).map(|i| one(&format!("f{i}"), &format!("https://f{i}.test/"))).collect::<Vec<_>>();
    let mut plan = Plan { favorites: list(13), ..sidebar() };
    let first = bring(&library_values(&new_library()), &mut Map::new(), &plan, &Choice::all("safari"));
    assert_eq!((first.new.favorites, first.new.pins), (12, 6));
    assert_eq!(first.run.left.n(LeftWhy::Favorites), 1);
    assert_eq!(area(&first.state, "arc:w")[..2], ["https://f12.test/", "https://mail.test/"]);

    // Three places free.
    let mut v = own_library();
    for i in 2..=9 {
        v["favorites"][format!("fav-{i}")] =
            json!({ "scope": "global", "url": format!("https://own{i}.test/"), "title": "", "pos": i });
    }
    plan.favorites = list(13);
    let mut imports = Map::new();
    let done = bring(&library_values(&v), &mut imports, &plan, &Choice::all("safari"));
    assert_eq!((done.new.favorites, done.new.pins), (3, 15), "three, and ten pins beside the five");
    let top = area(&done.state, "arc:w");
    assert_eq!(top[0], "https://f3.test/", "in their order");
    assert_eq!(top[9..11], ["https://f12.test/", "https://mail.test/"]);
    let again = bring(&done.state, &mut imports, &plan, &Choice::all("safari"));
    assert!(again.records.is_empty(), "again: nothing");
    // Per profile: the places of the scope the new spaces show.
    let env = Env { per_profile: true, ..env() };
    let own = apply::bring(&library_values(&v), &Map::new(), &plan, &Choice::all("safari"), &env);
    assert_eq!(own.new.favorites, 12);
    assert!(own.state.favorites.iter().filter(|f| f.id.starts_with("arc:")).all(|f| &*f.scope == "profile:default"));
}

#[test]
fn the_archive_has_two_hundred_places() {
    let mut v = own_library();
    for i in 0..189 {
        v["archive"][format!("a-x{i}")] =
            json!({ "url": format!("https://closed{i}.test/"), "title": "", "spaceId": "sp-a", "closedAt": 2000 + i });
    }
    let mut plan = sidebar();
    plan.archive = (0..30)
        .map(|i| Closed {
            key: format!("o{i}"),
            url: format!("https://o{i}.test/"),
            title: String::new(),
            space: "w".into(),
            at: Some(NOW + 1e9 - f64::from(i)), // (a clock that ran ahead)
        })
        .collect();
    let s = library_values(&v);
    assert_eq!(s.archive.len(), 190);
    let done = bring(&s, &mut Map::new(), &plan, &Choice::all("safari"));
    assert_eq!(done.new.archive, 10);
    assert_eq!(done.run.left.n(LeftWhy::Archive), 20);
    let after = library_values(&stored(&done.state));
    assert!(s.archive.iter().all(|a| after.archive.iter().any(|b| a.id == b.id)), "none of the person's own went");
    assert!(after.archive[..190].iter().all(|a| a.id.starts_with("a-")), "theirs behind all of them");
    assert_eq!(&*after.archive[190].id, "arc:o0", "the newest first");
}

#[test]
fn only_what_was_chosen_comes() {
    let s = library_values(&own_library());
    let choice = Choice::from_json(&json!({ "spaces": ["h"], "favorites": false }), "edge");
    let done = bring(&s, &mut Map::new(), &sidebar(), &choice);
    assert_eq!(names(&done.state), ["Mine", "Second", "Home"]);
    assert_eq!(done.new, Counts { spaces: 1, pins: 1, archive: 1, ..Counts::default() });
    assert_eq!(done.run.left.n(LeftWhy::Rules), 1, "the rule's space didn't come");
    assert_eq!(&*done.state.spaces[2].browser, "edge");
    let odd = Choice::from_json(&json!([1, { "spaces": 5 }]), "netscape");
    assert_eq!(odd, Choice::all("netscape"), "nothing said: everything");
    assert_eq!(bring(&s, &mut Map::new(), &sidebar(), &odd).run.opens_in, "safari", "no such browser");
}

// ---- Margin's own first space ----------------------------------------------------------------------------------------

#[test]
fn the_untouched_first_space_goes_and_margins_page_is_in_the_first_new_one() {
    let s = library_values(&new_library());
    assert!(untouched(&s));
    let done = bring(&s, &mut Map::new(), &sidebar(), &Choice::all("safari"));
    assert_eq!(names(&done.state), ["Work", "Home"]);
    assert_eq!(&*done.state.kept.get("t-set").unwrap().space_id, "arc:w");
    assert_eq!(&**done.state.windows.get("1").unwrap(), "arc:w");
    assert_eq!(done.run.went.as_ref().map(|w| &*w.id), Some("sp-1"));
    // Only the favorites chosen: no new space, so it stays.
    let few = Choice { spaces: Some(Vec::new()), ..Choice::all("safari") };
    assert_eq!(names(&bring(&s, &mut Map::new(), &sidebar(), &few).state), ["Personal"]);

    // Anything of the person's in it: it stays.
    let touched: [(&str, &str, Value); 5] = [
        ("pins", "p", json!({ "spaceId": "sp-1", "url": "https://x.test/", "pos": 0 })),
        ("folders", "f", json!({ "spaceId": "sp-1", "name": "F", "pos": 0 })),
        ("favorites", "x", json!({ "url": "https://x.test/", "pos": 0 })),
        ("tabs", "t-web", json!({ "spaceId": "sp-1", "url": "https://x.test/", "target": { "kind": "web" } })),
        ("spaces", "sp-2", json!({ "name": "Two" })),
    ];
    for (collection, id, value) in touched {
        let mut v = new_library();
        v[collection][id] = value;
        let s = library_values(&v);
        assert!(!untouched(&s), "{collection}");
        assert_eq!(names(&bring(&s, &mut Map::new(), &sidebar(), &Choice::all("safari")).state)[0], "Personal");
    }
    for (key, value) in [("name", "Mine"), ("emoji", "🌱"), ("color", "#000000"), ("theme", "arcadia")] {
        let mut v = new_library();
        v["spaces"]["sp-1"][key] = json!(value);
        assert!(!untouched(&library_values(&v)), "{key}");
    }
}

#[test]
fn empty_tabs_follow_set_up_but_a_chosen_profile_keeps_personal() {
    let mut v = new_library();
    v["tabs"]["t-blank"] = json!({ "spaceId": "sp-1", "url": "about:blank" });
    let s = library_values(&v);
    assert!(untouched(&s));
    let mut imports = Map::new();
    let done = bring(&s, &mut imports, &sidebar(), &Choice::all("safari"));
    assert_eq!(&*done.state.kept.get("t-blank").unwrap().space_id, "arc:w");
    let (restored, _) = take_out(&done.state, &mut imports, &done.id);
    assert_eq!(stored(&restored), stored(&s));
    for (key, value) in [
        ("profile", json!("work")),
        ("profiles", json!({ "chrome": "work" })),
        ("backgrounds", json!([{ "theme": "luna", "color": "#abcdef", "background": { "colors": ["#abcdef"] } }])),
    ] {
        let mut v = new_library();
        v["spaces"]["sp-1"][key] = value;
        assert!(!untouched(&library_values(&v)), "{key}");
    }
}

// ---- taking out ------------------------------------------------------------------------------------------------------

fn take_out(s: &LibState, imports: &mut Map<String, Value>, id: &str) -> (LibState, apply::TakenOut) {
    let run = runs(imports).into_iter().find(|(i, _)| i == id).expect("the run").1;
    let (next, run, out) = apply::take_out(s, id, &run, NOW + 1.0, "abcd");
    keep(imports, &[(id.to_owned(), run)]);
    (next, out)
}

#[test]
fn brought_and_taken_out_leaves_the_library_as_it_was() {
    for own in [own_library(), new_library()] {
        let s = library_values(&own);
        let mut imports = Map::new();
        let done = bring(&s, &mut imports, &sidebar(), &Choice::all("firefox"));
        // (Read back from what's stored, as after a restart.)
        let (after, out) = take_out(&library_values(&stored(&done.state)), &mut imports, &done.id);
        assert_eq!(stored(&after), stored(&s));
        assert_eq!((out.counts, out.stayed), (done.new, Stayed::default()));
        // Undone isn't deleted by hand: all of it can come again.
        let again = bring(&after, &mut imports, &sidebar(), &Choice::all("firefox"));
        assert_eq!(again.new, done.new);
    }
}

#[test]
fn the_persons_own_things_stay_where_they_make_sense() {
    let mut imports = Map::new();
    let done = bring(&library_values(&own_library()), &mut imports, &sidebar(), &Choice::all("safari"));
    let mut v = stored(&done.state);
    // An own pin in Docs › Old, an own folder in Docs with a pin of theirs and one that came; Work renamed.
    v["pins"]["p-own"] = json!({ "spaceId": "arc:w", "url": "https://own1.test/", "folderId": "arc:old", "pos": 5 });
    v["folders"]["f-own"] = json!({ "spaceId": "arc:w", "name": "Keep", "parentId": "arc:docs", "pos": 9 });
    v["pins"]["p-in"] = json!({ "spaceId": "arc:w", "url": "https://own2.test/", "folderId": "f-own", "pos": 1 });
    v["pins"]["arc:cal"]["folderId"] = json!("f-own");
    v["spaces"]["arc:w"]["name"] = json!("Job");
    // A page of an imported pin is open, in the person's own space.
    v["tabs"] = json!({ "t-open": { "spaceId": "sp-a", "url": "https://news.test/", "title": "News", "order": 1,
        "pinnedBy": "arc:news", "target": { "kind": "web", "browser": "safari" } } });
    // Something closed in a space that goes, and an own rule into it.
    v["archive"]["a-9"] = json!({ "url": "https://c.test/", "title": "C", "spaceId": "arc:h", "closedAt": 5000 });
    v["windows"]["2"] = json!({ "spaceId": "arc:h" });
    let (after, out) = take_out(&library_values(&v), &mut imports, &done.id);
    assert_eq!(names(&after), ["Mine", "Second", "Job"]);
    assert_eq!(area(&after, "arc:w"), ["https://own1.test/", "[Keep]", "  https://own2.test/"], "moved up, in order");
    assert_eq!(out.stayed, Stayed { n: 3, spaces: vec!["arc:w".into()] });
    assert_eq!((out.counts.spaces, out.counts.pins), (1, 5));
    let open = after.kept.get("t-open").unwrap();
    assert_eq!((open.pinned_by.as_deref(), &*open.url), (None, "https://news.test/"), "open, a normal tab");
    assert_eq!(&*after.archive.iter().find(|a| &*a.id == "a-9").unwrap().space_id, "sp-a");
    assert_eq!(&**after.windows.get("2").unwrap(), "sp-a");
    let own = stored(&after);
    for (id, pin) in own_library()["pins"].as_object().unwrap() {
        assert_eq!(own["pins"][id]["pos"], pin["pos"], "the person's own order isn't touched");
    }
    assert_eq!(stored(&library_values(&own)), own);
}

#[test]
fn folders_in_a_circle_are_no_trap() {
    let mut imports = Map::new();
    let done = bring(&library_values(&own_library()), &mut imports, &sidebar(), &Choice::all("safari"));
    let mut v = stored(&done.state);
    v["folders"]["arc:docs"]["parentId"] = json!("arc:old");
    v["pins"]["p-own"] = json!({ "spaceId": "arc:w", "url": "https://own1.test/", "folderId": "arc:old", "pos": 5 });
    let (after, _) = take_out(&library_values(&v), &mut imports, &done.id);
    assert_eq!(area(&after, "arc:w"), ["https://own1.test/"]);
}

// ---- choosing again, another browser, the others --------------------------------------------------------------------

#[test]
fn a_new_choice_stands_in_for_the_run_before() {
    let mut imports = Map::new();
    let s = library_values(&new_library());
    let first = bring(&s, &mut imports, &sidebar(), &Choice::all("safari"));
    let mut v = stored(&first.state);
    v["pins"]["arc:news"]["customTitle"] = json!("Mine now");
    v["tabs"]["t-news"] = json!({ "spaceId": "arc:h", "url": "https://news.test/", "title": "", "order": 2,
        "pinnedBy": "arc:news", "target": { "kind": "web", "browser": "safari" } });
    v["windows"]["1"] = json!({ "spaceId": "arc:h" });
    let choice = Choice {
        spaces: Some(vec!["h".into()]),
        favorites: false,
        instead: Some(first.id.clone()),
        ..Choice::all("firefox")
    };
    let env = Env { now: NOW + 9.0, letters: "zzzz", ..env() };
    let next = apply::bring(&library_values(&v), &imports, &sidebar(), &choice, &env);
    keep(&mut imports, &next.records);
    assert_eq!(names(&next.state), ["Home"], "and not Margin's own first in between");
    let news = next.state.pins.iter().find(|p| &*p.id == "arc:news").unwrap();
    assert_eq!(news.custom_title.as_deref(), Some("Mine now"), "what stays is as the person has it");
    assert_eq!(news.target, Some(crate::library::state::LibTarget::web("firefox", None)));
    assert_eq!(next.state.kept.get("t-news").unwrap().pinned_by.as_deref(), Some("arc:news"), "still its open page");
    assert!(next.state.favorites.is_empty() && next.state.air_traffic.is_empty());
    assert_eq!(next.state.archive.len(), 1);
    let all = runs(&imports);
    assert_eq!(all.iter().filter(|(_, r)| r.undone.is_none()).map(|(id, _)| id).collect::<Vec<_>>(), [&next.id]);
    assert_eq!(next.run.made.spaces, ["arc:h"]);
    assert!(all.iter().find(|(id, _)| id == &first.id).unwrap().1.made.is_empty());
    // Try the same undo with the page open and closed. Each needs the record from before the undo.
    let mut open = imports.clone();
    let (after, _) = take_out(&next.state, &mut open, &next.id);
    assert_eq!(names(&after), ["Home"], "the open page is the person's: that space stays with it");
    let (again, _) = take_out(&after, &mut open, &next.id);
    assert_eq!(stored(&again), stored(&after), "nothing more goes on a second undo");
    let mut v = stored(&next.state);
    v["tabs"].as_object_mut().unwrap().remove("t-news");
    let (after, _) = take_out(&library_values(&v), &mut imports, &next.id);
    assert_eq!(names(&after), ["Personal"]);
    assert_eq!(&*after.spaces[0].id, "sp-1");
    assert_eq!(&*after.kept.get("t-set").unwrap().space_id, "sp-1");
}

#[test]
fn one_press_changes_the_browser_of_all_of_a_run_and_nothing_else() {
    let mut plan = sidebar();
    plan.spaces.extend((0..23).map(|i| {
        space(&format!("s{i}"), &format!("S{i}"), vec![link(&format!("p{i}"), &format!("https://p{i}.test/"))])
    }));
    let s = library_values(&own_library());
    let done = bring(&s, &mut Map::new(), &plan, &Choice::all("safari"));
    let (after, run) = apply::opens(&done.state, &done.run, "brave");
    assert_eq!(run.opens_in, "brave");
    let v = stored(&after);
    let mut n = 0;
    for (id, x) in v["spaces"].as_object().unwrap() {
        assert_eq!(x["browser"] == "brave", id.starts_with("arc:"), "{id}");
        n += usize::from(id.starts_with("arc:"));
    }
    assert_eq!(n, 25);
    for collection in ["pins", "favorites", "archive"] {
        for (id, x) in v[collection].as_object().unwrap() {
            assert_eq!(x["target"]["browser"] == "brave", id.starts_with("arc:"), "{collection} {id}");
        }
    }
    let own = stored(&s);
    for id in ["p-1", "p-2"] {
        assert_eq!(v["pins"][id], own["pins"][id]);
    }
}

/// Chrome with two profiles.
fn profiles() -> Plan {
    let mut work = space("Default", "Work", vec![link("a", "https://a.test/")]);
    work.profile = Some("Default".into());
    work.other = vec![folder("x", "Recipes", vec![link("r1", "https://r1.test/")]), link("r2", "https://r2.test/")];
    let mut home = space("Profile 1", "Home", vec![link("b", "https://b.test/")]);
    home.profile = Some("Profile 1".into());
    let named = |key: &str, name: &str| Profile { key: key.into(), name: name.into() };
    let mut left_of_other = Left::default();
    left_of_other.add(LeftWhy::NotWeb, "A script");
    Plan {
        app: "chrome".into(),
        spaces: vec![work, home],
        profiles: vec![named("Default", "Work"), named("Profile 1", "Home")],
        left_of_other,
        ..Plan::default()
    }
}

#[test]
fn a_space_waits_for_its_profile() {
    let mut imports = Map::new();
    let s = library_values(&new_library());
    let done = bring(&s, &mut imports, &profiles(), &Choice::all("chrome"));
    let here = apply::Here::of(&done.id, &done.run, &done.state);
    assert_eq!(
        serde_json::to_value(&here.waits).unwrap(),
        json!({ "chrome:Default": "Default", "chrome:Profile 1": "Profile 1" })
    );
    let (after, records) = apply::linked(&done.state, &imports, "chrome", "Profile 1", "uuid-1");
    keep(&mut imports, &records);
    assert_eq!(after.spaces[1].profile.as_deref(), Some("uuid-1"));
    assert_eq!(after.spaces[0].profile, None);
    assert_eq!(stored(&after)["pins"]["chrome:b"]["target"]["profile"], "uuid-1");
    assert_eq!(records[0].1.waiting().len(), 1);
    assert!(apply::linked(&after, &imports, "chrome", "Profile 1", "uuid-1").1.is_empty(), "once");
    assert!(apply::linked(&after, &imports, "edge", "Default", "uuid-2").1.is_empty());
    // In another browser nothing waits; back in its own, the profile it had is there again.
    let (moved, run) = apply::opens(&after, &records[0].1, "safari");
    assert!(run.waiting().is_empty());
    assert_eq!(moved.spaces[1].profile, None);
    let (back, run) = apply::opens(&moved, &run, "chrome");
    assert_eq!((back.spaces[1].profile.as_deref(), run.waiting().len()), (Some("uuid-1"), 1));
    assert_eq!(stored(&back)["pins"], stored(&after)["pins"]);
    // One profile only: nothing to wait for.
    let mut one = profiles();
    one.profiles.pop();
    assert!(bring(&s, &mut Map::new(), &one, &Choice::all("chrome")).run.waits.is_empty());
}

#[test]
fn the_other_bookmarks_come_when_asked_for() {
    let mut imports = Map::new();
    let s = library_values(&new_library());
    let done = bring(&s, &mut imports, &profiles(), &Choice::all("chrome"));
    assert_eq!((done.other, done.run.left.is_empty()), (2, true), "counted, not said as left behind");
    let more = bring(&done.state, &mut imports, &profiles(), &Choice::more(&done.id, &done.run));
    assert_eq!((more.id.as_str(), more.other), (done.id.as_str(), 0));
    assert_eq!(more.new, Counts { pins: 2, folders: 2, ..Counts::default() });
    assert_eq!(more.run.left.n(LeftWhy::NotWeb), 1);
    assert_eq!(
        area(&more.state, "chrome:Default"),
        ["https://a.test/", "[Other Bookmarks]", "  [Recipes]", "    https://r1.test/", "  https://r2.test/",]
    );
    assert_eq!(runs(&imports).len(), 1, "that run's record");
    let (after, _) = take_out(&more.state, &mut imports, &done.id);
    assert_eq!(stored(&after), stored(&s));
}

#[test]
fn other_bookmarks_follow_the_chosen_spaces_even_on_a_second_visit() {
    let dir = temp();
    let (lib, _) = with(dir.path(), &own_library());
    let mut plan = profiles();
    let first = lib.import_plan(&plan, &Choice::all("chrome")).unwrap();
    assert_eq!(first.other, 2);
    assert_eq!(lib.import_opens(&first.run, "safari").unwrap().other, 2);
    assert_eq!(lib.import_here(&first.run).unwrap().other, 2);

    plan.spaces[0].rows.push(link("c", "https://c.test/"));
    plan.spaces[0].other.push(link("d", "https://c.test/#same"));
    plan.spaces[1].other.push(link("e", "https://e.test/"));
    let choice = Choice { spaces: Some(vec!["Default".into()]), ..Choice::all("chrome") };
    let second = lib.import_plan(&plan, &choice).unwrap();
    assert_eq!(second.counts, Counts { pins: 1, ..Counts::default() });
    assert_eq!(second.other, 2, "only this space and no doubles");
    plan.spaces[0].rows.push(link("later", "https://later.test/"));
    let more = lib.import_more(&plan, &second.run).unwrap();
    assert_eq!(more.counts, Counts { pins: 3, folders: 2, ..Counts::default() });
    assert_eq!(more.run, second.run);
    assert_eq!(more.other, 0);
    assert_eq!(lib.import_look(&plan, &choice).other, 0, "already brought");
    assert_eq!(lib.import_look(&plan, &Choice::all("chrome")).other, 1, "the other profile");
    assert_eq!(lib.import_look(&plan, &choice).counts.pins, 1, "only other bookmarks came");
    assert_eq!(lib.take_out(&second.run).unwrap().counts, more.counts);
    assert_eq!(lib.import_here(&first.run).unwrap().counts, first.counts);
    assert_eq!(lib.import_look(&plan, &choice).other, 2);
}

#[test]
fn unrelated_bookmarks_files_do_not_share_a_space_or_its_deletions() {
    let file = |urls: &[&str]| {
        let mut html = String::from("<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><H3>Docs</H3><DL>");
        for url in urls {
            html.push_str(&format!("<DT><A HREF=\"https://{url}.test/\">{url}</A>"));
        }
        read::html::read(FROM_FILE, html.as_bytes()).unwrap()
    };
    let (a, b) = (file(&["a"]), file(&["b"]));
    let mut imports = Map::new();
    let choice = Choice::all("safari");
    let first = bring(&library_values(&own_library()), &mut imports, &a, &choice);
    let second = bring(&first.state, &mut imports, &b, &choice);
    assert_eq!(second.new, Counts { spaces: 1, folders: 1, pins: 1, ..Counts::default() });
    let key = &second.run.made.spaces[0];
    assert_eq!(area(&second.state, key), ["[Docs]", "  https://b.test/"]);
    let updated = bring(&second.state, &mut imports, &file(&["c", "b"]), &choice);
    assert_eq!(updated.new, Counts { pins: 1, ..Counts::default() });
    assert_eq!(area(&updated.state, key).len(), 3);
    let mut removed = stored(&first.state);
    removed["spaces"].as_object_mut().unwrap().remove(&first.run.made.spaces[0]);
    let mut imports = Map::new();
    keep(&mut imports, &first.records);
    let other = bring(&library_values(&removed), &mut imports, &b, &choice);
    assert_eq!(other.new.pins, 1);
    assert_eq!(other.run.left.n(LeftWhy::Removed), 0);
}

// ---- the record and the look ----------------------------------------------------------------------------------------

#[test]
fn a_record_holds_ids_and_counts_only() {
    let mut plan = sidebar();
    plan.left.add(LeftWhy::NotWeb, "My secret file");
    let done = bring(&library_values(&new_library()), &mut Map::new(), &plan, &Choice::all("safari"));
    let v = done.run.to_json();
    assert_eq!(done.id, "run:1798550000000-k3f9");
    assert_eq!(v["made"]["spaces"], json!(["arc:w", "arc:h"]));
    assert_eq!(
        (&v["app"], &v["at"], &v["opensIn"], &v["undone"]),
        (&json!("arc"), &json!(1_798_550_000_000_i64), &json!("safari"), &Value::Null)
    );
    assert_eq!(v["left"], json!({ "notWeb": 1 }));
    let text = v.to_string();
    for said in ["http", "secret", "Work", "Title", "docs.test"] {
        assert!(!text.contains(said), "{said}");
    }
    let read = Run::from_json(&v).expect("a record");
    assert_eq!(read.to_json(), v);
    // A later Margin's, or no record: left as it is.
    for odd in [json!(null), json!({ "at": 5, "sets": [] }), json!({ "v": 2, "made": {}, "at": 1 })] {
        assert_eq!(Run::from_json(&odd), None);
    }
    let marks = json!({ "done": { "at": 1 }, "sets": {}, "run:2-b": v, "run:x": 5 });
    assert_eq!(runs(marks.as_object().unwrap()).len(), 1);
}

#[test]
fn a_look_says_what_a_press_brings() {
    let s = library_values(&own_library());
    let choice = Choice::all("safari");
    let mut plan = sidebar();
    plan.spaces[0].other = vec![link("z", "https://z.test/")];
    let look = look::look(&s, &Map::new(), &plan, &choice, &env());
    let done = apply::bring(&s, &Map::new(), &plan, &choice, &env());
    assert_eq!((look.counts, look.other, look.since.is_none()), (done.new, 1, true));
    let v = look.to_json();
    assert_eq!(v["spaces"][0], json!({ "key": "w", "name": "Work", "icon": "💼", "color": "#eab200", "links": 4 }));
    assert_eq!(v["counts"], json!({ "spaces": 2, "pins": 5, "folders": 2, "favorites": 1, "rules": 1, "archive": 2 }));
    assert!(v.get("since").is_none() && v.get("removed").is_none());

    let mut imports = Map::new();
    keep(&mut imports, &done.records);
    let mut now = stored(&done.state);
    now["pins"].as_object_mut().unwrap().remove("arc:cal");
    let look = look::look(&library_values(&now), &imports, &plan, &choice, &env()).to_json();
    assert_eq!((&look["removed"], &look["since"]["run"]), (&json!(1), &json!(done.id)));
    assert_eq!(look["since"]["counts"]["pins"], json!(4), "what of it is there now");
    assert_eq!(look["counts"], Counts::default().to_json());
}

#[test]
fn every_word_for_the_page_is_its_own() {
    let whys: BTreeSet<&str> = Why::ALL.iter().map(|w| w.word()).collect();
    assert_eq!(whys.len(), Why::ALL.len());
    let left: BTreeSet<&str> = LeftWhy::ALL.iter().map(|w| w.word()).collect();
    assert_eq!(left.len(), LeftWhy::ALL.len());
    let mut l = Left::default();
    (0..205).for_each(|i| l.add(LeftWhy::NotWeb, &format!("T{i}\u{202e}")));
    let v = apply::left_groups(&l);
    assert_eq!((&v[0]["why"], &v[0]["n"]), (&json!("notWeb"), &json!(205)));
    assert_eq!(v[0]["titles"].as_array().map(Vec::len), Some(200));
    assert_eq!(v[0]["titles"][0], "T0");
}

// ---- what a reader writes with --------------------------------------------------------------------------------------

#[test]
fn texts_and_addresses_are_cleaned() {
    use super::plan::{address, clean, emoji, site_of};
    assert_eq!(clean("  a\t\n b\u{0}\u{202e}c\u{2066}\u{200f} ", 80), "a bc");
    assert_eq!(clean("👩‍💻 ok", 80), "👩‍💻 ok", "an emoji's joiner stays");
    assert_eq!(clean(&"é".repeat(500), 300).chars().count(), 300);
    assert_eq!(
        address("HTTPS://user:pass@Example.test/a b?q=1#x").as_deref(),
        Some("https://example.test/a%20b?q=1#x")
    );
    let long = format!("https://a.test/{}", "x".repeat(3_000));
    for bad in [
        "javascript:alert(1)",
        "file:///etc/passwd",
        "chrome://settings",
        "about:blank",
        "data:text/html,x",
        "",
        "a.test",
        "https://",
        "ftp://a.test/",
        "place:sort=8",
        long.as_str(),
    ] {
        assert_eq!(address(bad), None, "{bad:.40}");
    }
    let mut maker = Maker::new();
    assert!(maker.link("long", &long, "Report", None).is_none());
    assert!(maker.closed("open", &long, "Report", "w", None).is_none());
    let plan = maker.finish(Plan::new(FROM_FILE));
    assert_eq!(plan.left.n(LeftWhy::NotWeb), 0, "a long web address is still a web address");
    assert_eq!(plan.left.n(LeftWhy::Unreadable), 2);
    assert_eq!(site_of("https://www.example.test/x"), "example.test");
    assert_eq!(site_of("https://www./"), "www.");
    assert_eq!(emoji(" 🏳️‍🌈 ").as_deref(), Some("🏳️‍🌈"));
    assert_eq!(emoji("🅰️").as_deref(), Some("🅰️"));
    for no in ["", "leaf", "é", "ab🏠", "\u{202e}", "🏠🏠🏠🏠🏠🏠🏠🏠🏠"] {
        assert_eq!(emoji(no), None, "{no}");
    }
}

#[test]
fn rows_hold_every_limit() {
    let mut m = Maker::new();
    let mut r = Rows::by_id();
    for i in 0..40 {
        r.open(&format!("f{i}"), &format!("Level {i}"), None);
        r.link(m.link(&format!("l{i}"), &format!("https://l{i}.test/"), "", None));
    }
    let rows = r.finish(&mut m);
    fn deep(rows: &[Row]) -> (usize, usize) {
        let under = rows.iter().filter_map(|r| if let Row::Folder(f) = r { Some(deep(&f.rows)) } else { None }).max();
        under.map_or((0, rows.len()), |(d, last)| (d + 1, last))
    }
    assert_eq!(deep(&rows), (16, 25), "the sixteenth has the links of all below");
    assert_eq!(super::plan::links_in(&rows), 40, "none lost");

    let mut r = Rows::by_id();
    r.close();
    r.open("a", "\u{202e}", None);
    r.close();
    r.open("b", &"n".repeat(60), None);
    r.link(m.link("x", "https://x.test/", "", Some("  ")));
    r.close();
    r.close();
    r.link(m.link("y", "javascript:1", "Bookmarklet", None));
    let rows = r.finish(&mut m);
    let [Row::Folder(b)] = rows.as_slice() else { panic!("{rows:?}") };
    assert_eq!(b.name.len(), 40);
    assert_eq!(
        b.rows,
        [Row::Link(Link { key: "x".into(), url: "https://x.test/".into(), title: "x.test".into(), name: None })]
    );
    m.part(Part::Other);
    let mut too_many = 0;
    for i in 0..5_001 {
        too_many += usize::from(m.link("k", &format!("https://n{i}.test/"), "", None).is_none());
    }
    let plan = m.finish(Plan::new("file"));
    assert_eq!((plan.left.n(LeftWhy::NotWeb), plan.left.n(LeftWhy::TooMany)), (1, too_many));
    assert_eq!(too_many, 5_001 + 41 - LINKS_MAX);
}

#[test]
fn bookmarks_go_by_their_folders_and_address() {
    let mut m = Maker::new();
    let mut key = |names: &[&str], url: &str| {
        let mut r = Rows::by_path("Default", "bar");
        names.iter().for_each(|n| r.open("their own", n, None));
        r.link(m.link("7", url, "T", None));
        let mut rows = r.finish(&mut m);
        loop {
            match rows.remove(0) {
                Row::Link(l) => return l.key,
                Row::Folder(f) => rows = f.rows,
            }
        }
    };
    let a = key(&["A"], "https://x.test/");
    assert_eq!(a, key(&["A"], "https://X.test"), "the same address");
    assert_eq!(a, key(&[" A\u{200f}"], "https://x.test/#s"));
    assert_ne!(a, key(&[], "https://x.test/"));
    assert_ne!(a, key(&["B"], "https://x.test/"));
    assert_ne!(key(&["A", "B"], "https://x.test/"), key(&["A B"], "https://x.test/"));
    assert_eq!(a.len(), "Default:".len() + 20);
    // Two folders of one name at one place are one, as the first is.
    let mut r = Rows::by_path("Default", "bar");
    for url in ["https://1.test/", "https://2.test/", "https://1.test"] {
        r.open("", "Same", None);
        r.link(m.link("", url, "", None));
        r.close();
    }
    let rows = r.finish(&mut m);
    let [Row::Folder(f)] = rows.as_slice() else { panic!("{rows:?}") };
    assert_eq!(f.rows.len(), 2);
}

#[test]
fn an_id_fits_the_store() {
    assert_eq!(apply::id_of("arc", "5B1C"), "arc:5B1C");
    for odd in ["", "a\nb", &"x".repeat(300)] {
        let id = apply::id_of("arc", odd);
        assert_eq!((id.len(), &id), (24, &apply::id_of("arc", odd)));
    }
}

// ---- through the library, with its files -----------------------------------------------------------------------------

struct Host {
    told: Rc<std::cell::RefCell<Vec<BTreeSet<String>>>>,
}

impl LibraryHost for Host {
    fn env(&self) -> crate::library::actions::Env {
        crate::library::actions::Env { now: NOW, ids: Vec::new() }
    }
    fn now(&self) -> f64 {
        NOW
    }
    fn changed(&self, collections: &BTreeSet<String>) {
        self.told.borrow_mut().push(collections.clone());
    }
}

type Told = Rc<std::cell::RefCell<Vec<BTreeSet<String>>>>;

/// A library over the files in a folder, with a writer of its own as the app's.
fn open(root: &Path) -> (Library, Told) {
    let store = DataStore::background(root, || {}).gathering(std::time::Duration::from_secs(60)).flat();
    let told = Told::default();
    (Library::new(LibraryStore::new(store), Box::new(Host { told: told.clone() }), Box::new(CodePointOrder)), told)
}

fn with(root: &Path, values: &Value) -> (Library, Told) {
    let (lib, told) = open(root);
    let entries: Vec<Value> = values
        .as_object()
        .unwrap()
        .iter()
        .flat_map(|(c, list)| {
            list.as_object().unwrap().iter().map(move |(id, v)| json!({ "collection": c, "id": id, "value": v }))
        })
        .collect();
    lib.apply(&entries, 1.0);
    (lib, told)
}

#[test]
fn an_import_is_one_save_and_one_round_of_observers() {
    let dir = temp();
    let (lib, told) = with(dir.path(), &new_library());
    let look = lib.import_look(&sidebar(), &Choice::all("safari"));
    assert!(told.borrow().is_empty() && lib.live("imports").is_empty(), "a look writes nothing");
    let rev = |lib: &Library| lib.stored_rev().unwrap().split('-').next().unwrap().parse::<u32>().unwrap();
    let before = rev(&lib);
    let here = lib.import_first(&sidebar(), "safari").expect("brought");
    assert_eq!((here.counts, here.spaces.as_slice()), (look.counts, &["arc:w".to_string(), "arc:h".to_string()][..]));
    assert!(here.alone, "nobody had a space: the app's own browser follows");
    assert_eq!((told.borrow().len(), rev(&lib)), (1, before + 1));
    assert_eq!(here.to_json()["counts"]["pins"], json!(5));
    // On disk as it answers (nothing is waited for here).
    let again = open(dir.path()).0;
    assert_eq!(names(&again.state()), ["Work", "Home"]);
    assert_eq!(again.import_here(&here.run).as_ref(), Some(&here));
    assert_eq!(again.import_since("arc").map(|s| s.run), Some(here.run.clone()));
    assert_eq!(again.import_since("zen"), None);
    // Not new any more.
    assert_eq!(lib.import_first(&sidebar(), "safari"), Err(Why::NotNew));
    let twice = lib.import_plan(&sidebar(), &Choice::all("safari")).expect("nothing new");
    assert_eq!((twice.run.as_str(), told.borrow().len(), rev(&lib)), ("", 1, before + 1));

    let here = lib.import_opens(&here.run, "firefox").expect("changed");
    assert_eq!((here.opens_in.as_str(), told.borrow().len(), rev(&lib)), ("firefox", 2, before + 2));
    let out = lib.take_out(&here.run).expect("out");
    assert_eq!((out.counts.pins, rev(&lib)), (5, before + 3));
    assert_eq!(names(&lib.state()), ["Personal"]);
    assert_eq!(lib.take_out(&here.run).map(|o| o.counts), Ok(Counts::default()), "out already");
    let taken = runs(&lib.live("imports")).pop().unwrap().1;
    assert!(taken.undone.is_some() && taken.made.is_empty() && taken.chosen.is_empty());
    assert_eq!(lib.import_opens(&here.run, "safari"), Err(Why::Unknown));
    assert_eq!(lib.take_out("run:1-none"), Err(Why::Unknown));
    // The log: counts, no title, no address.
    let log: String = lib.take_log().iter().map(|n| format!("{n:?}\n")).collect();
    assert!(log.contains("brought from arc: spaces 2, pins 5"), "{log}");
    for said in ["Work", "Title", ".test", "Music"] {
        assert!(!log.contains(said), "{said} in {log}");
    }
}

#[test]
fn an_import_after_a_restart_is_taken_out_whole() {
    let dir = temp();
    let (lib, _) = with(dir.path(), &own_library());
    let before = stored(&lib.state());
    let run = lib.import_plan(&profiles(), &Choice::all("chrome")).expect("brought").run;
    drop(lib);
    let lib = open(dir.path()).0;
    assert_eq!(lib.import_linked("chrome", "Default", "uuid-1"), Ok(1));
    assert_eq!(lib.import_more(&profiles(), &run).map(|h| h.counts.pins), Ok(4));
    drop(lib);
    let lib = open(dir.path()).0;
    assert_eq!(lib.take_out(&run).map(|o| o.counts.pins), Ok(4));
    assert_eq!(stored(&lib.state()), before);
}

#[test]
fn a_save_that_fails_leaves_nothing_of_the_import() {
    let dir = temp();
    let (lib, told) = with(dir.path(), &own_library());
    lib.flush();
    let before = stored(&lib.state());
    // The pins' file can't take its place: a folder is in it. (The folders' and favorites' come before it.)
    let pins = dir.path().join("items/pins.json");
    let own = std::fs::read(&pins).expect("written");
    std::fs::remove_file(&pins).unwrap();
    std::fs::create_dir_all(pins.join("x")).unwrap();
    let result = lib.import_plan(&sidebar(), &Choice::all("safari"));
    std::fs::remove_dir_all(&pins).unwrap();
    std::fs::write(&pins, own).unwrap();
    assert_eq!(result, Err(Why::Save));
    assert!(told.borrow().is_empty(), "nobody was told of anything");
    assert_eq!(stored(&lib.state()), before, "in memory");
    assert!(lib.live("imports").is_empty());
    let after = open(dir.path()).0;
    assert_eq!(stored(&after.state()), before, "after a restart");
    assert!(after.live("imports").is_empty());
    // And it can be tried again.
    assert_eq!(lib.import_plan(&sidebar(), &Choice::all("safari")).map(|h| h.counts.pins), Ok(5));
}

#[test]
fn stopping_between_files_never_leaves_half_an_import() {
    for n in 0..16 {
        let dir = temp();
        let (before, _) = with(dir.path(), &own_library());
        before.flush();
        let expected = stored(&before.state());
        drop(before);
        let mut store = DataStore::new(dir.path()).flat();
        store.crash_after_writes = Some(n);
        let lib =
            Library::new(LibraryStore::new(store), Box::new(Host { told: Told::default() }), Box::new(CodePointOrder));
        let result = lib.import_plan(&sidebar(), &Choice::all("safari"));
        drop(lib);
        let after = open(dir.path()).0;
        if let Ok(here) = result {
            assert_eq!(after.import_here(&here.run), Some(here));
            return;
        }
        assert_eq!(result, Err(Why::Save));
        assert_eq!(stored(&after.state()), expected, "after {n} files");
        assert!(after.live("imports").is_empty(), "after {n} files");
        let again = after.import_plan(&sidebar(), &Choice::all("safari")).unwrap();
        assert_eq!(again.counts.pins, 5, "a retry after {n} files");
        after.take_out(&again.run).unwrap();
        assert_eq!(stored(&after.state()), expected);
    }
    panic!("the save never finished");
}

#[test]
fn reopen_closed_tab_brings_back_the_one_the_person_closed() {
    let dir = temp();
    let (lib, _) = with(dir.path(), &own_library());
    lib.import_plan(&sidebar(), &Choice::all("safari")).expect("brought");
    // The window shows a space that came, with only tabs open there in its Archive.
    lib.perform("setActiveSpace", &json!({ "windowId": "1", "spaceId": "arc:w" }));
    let urls = |lib: &Library| lib.state().kept.values().map(|k| k.url.to_string()).collect::<Vec<_>>();
    assert!(lib.perform("restoreLastArchive", &json!({ "windowId": "1" })).outcome.ok);
    assert_eq!(urls(&lib), ["https://closed.test/"]);
    // Nothing closed here any more: then those.
    assert!(lib.perform("restoreLastArchive", &json!({ "windowId": "1" })).outcome.ok);
    assert_eq!(urls(&lib).len(), 2);
    assert!(urls(&lib).contains(&"https://a.test/".to_string()));
}

#[test]
fn a_profiles_later_bookmarks_open_in_the_right_account() {
    let mut imports = Map::new();
    let mut plan = profiles();
    let choice = Choice::all("chrome");
    let first = bring(&library_values(&own_library()), &mut imports, &plan, &choice);
    plan.spaces[0].rows.push(link("early", "https://early.test/"));
    let early = bring(&first.state, &mut imports, &plan, &choice);
    let (linked, records) = apply::linked(&early.state, &imports, "chrome", "Default", "work-id");
    keep(&mut imports, &records);
    let more = bring(&linked, &mut imports, &plan, &Choice::more(&first.id, &first.run));
    plan.spaces[0].rows.push(link("late", "https://late.test/"));
    let late = bring(&more.state, &mut imports, &plan, &choice);
    let v = stored(&late.state);
    for key in ["chrome:a", "chrome:early", "chrome:r1", "chrome:r2", "chrome:late"] {
        assert_eq!(v["pins"][key]["target"]["profile"], "work-id", "{key}");
    }
    assert_eq!(v["pins"]["chrome:b"]["target"]["profile"], Value::Null);
    assert_eq!(v["pins"]["p-1"]["target"]["profile"], "P1");
}

#[test]
fn favorites_chosen_alone_still_keep_the_overflow() {
    let s = library_values(&new_library());
    let mut plan = sidebar();
    plan.favorites = (0..17).map(|i| one(&format!("f{i}"), &format!("https://f{i}.test/"))).collect();
    let choice = Choice { spaces: Some(vec![]), ..Choice::all("safari") };
    let mut imports = Map::new();
    let done = bring(&s, &mut imports, &plan, &choice);
    assert_eq!(done.new, Counts { pins: 5, favorites: 12, ..Counts::default() });
    assert_eq!(done.run.left.n(LeftWhy::Favorites), 5);
    assert_eq!(area(&done.state, "sp-1")[0], "https://f12.test/");
    assert_eq!(stored(&take_out(&done.state, &mut imports, &done.id).0), stored(&s));
}

#[test]
fn taking_out_an_import_keeps_a_rule_the_person_added() {
    let mut imports = Map::new();
    let first = bring(&library_values(&own_library()), &mut imports, &sidebar(), &Choice::all("safari"));
    let mut v = stored(&first.state);
    v["airTraffic"]["mine"] = json!({ "spaceId": "arc:h", "pattern": "home.test", "enabled": true, "order": 3 });
    let (after, out) = take_out(&library_values(&v), &mut imports, &first.id);
    assert_eq!(out.stayed.spaces, ["arc:h"]);
    assert_eq!(stored(&after)["airTraffic"]["mine"]["spaceId"], "arc:h");
    assert_eq!(names(&after), ["Mine", "Second", "Home"]);
}

/// 2,000 pins in 100 folders, through the library with its files.
fn big() -> Plan {
    let rows = (0..100)
        .map(|f| {
            let links =
                (0..20).map(|i| link(&format!("p{f}-{i}"), &format!("https://site{f}.test/page/{i}"))).collect();
            folder(&format!("f{f}"), &format!("Folder {f}"), links)
        })
        .collect();
    Plan { app: "arc".into(), spaces: vec![space("w", "Work", rows)], ..Plan::default() }
}

#[test]
fn two_thousand_pins_come_at_once() {
    let dir = temp();
    let (lib, _) = with(dir.path(), &new_library());
    let plan = big();
    let t = Instant::now();
    let here = lib.import_first(&plan, "safari").expect("brought");
    assert_eq!((here.counts.pins, here.counts.folders), (2_000, 100));
    assert_eq!(lib.import_plan(&plan, &Choice::all("safari")).map(|h| h.run), Ok(String::new()));
    lib.take_out(&here.run).expect("out");
    // (Built without optimising, on a Mac that may be busy: only that it ends. What it costs: `bring_costs`.)
    assert!(t.elapsed().as_secs() < 60, "{:?}", t.elapsed());
}

/// `cargo test --release -p margin-core bring_costs -- --ignored --nocapture`: under 200 ms for the import.
#[test]
#[ignore = "a release build's times"]
fn bring_costs() {
    for round in 0..3 {
        let dir = temp();
        let (lib, _) = with(dir.path(), &new_library());
        lib.flush();
        let plan = big();
        let ms = |t: Instant| t.elapsed().as_secs_f64() * 1000.0;
        let t = Instant::now();
        lib.import_look(&plan, &Choice::all("safari"));
        let look = ms(t);
        let t = Instant::now();
        let here = lib.import_first(&plan, "safari").expect("brought");
        let brought = ms(t);
        let t = Instant::now();
        lib.take_out(&here.run).expect("out");
        eprintln!(
            "round {round}: 2,000 pins: look {look:.1} ms, brought and on disk {brought:.1} ms, out {:.1} ms",
            ms(t)
        );
        assert!(brought < 200.0, "{brought}");
    }
}

#[test]
fn set_up_takes_only_its_own_look_and_the_first_press_checks_the_mark_and_the_library() {
    use crate::session::bring::Bring;
    let dir = temp();
    let (lib, _) = with(dir.path(), &new_library());
    let mut b = Bring::default();
    assert_eq!(b.look(&lib, sidebar(), true, "safari", NOW), Err(Why::NotNew));
    lib.apply(&[json!({"collection":"settings", "id":"firstStart","value":{"is":"open"}})], NOW);
    let found = b.look(&lib, sidebar(), false, "safari", NOW).unwrap();
    let run = json!({"look":found["look"],"opensIn":"safari"});
    assert_eq!(b.request(&lib, "import.run", &run, NOW + 600_000.), Err(Why::Unknown));
    assert!(lib.live("imports").is_empty());
    let here = b.look(&lib, sidebar(), true, "safari", NOW).unwrap();
    assert_eq!(here["step"], "here");
    assert_eq!(b.request(&lib, "import.run", &run, NOW), Err(Why::Unknown));
    let choice =
        json!({"look":here["found"]["look"], "instead":here["run"],"opensIn":"safari","take":{"spaces":["w"]}});
    let changed = b.request(&lib, "import.run", &choice, NOW).unwrap();
    assert_eq!(changed["counts"]["spaces"], 1);
    assert_eq!(b.look(&lib, sidebar(), true, "safari", NOW), Err(Why::NotNew));
    assert_eq!(b.request(&lib, "import.undo", &changed, NOW).unwrap()["step"], "undone");
    assert!(untouched(&lib.state()));
}

#[test]
fn first_start_anybody_with_a_space_never_gets_a_welcome() {
    for values in [new_library(), own_library()] {
        for bg in [false, true] {
            let dir = temp();
            let (lib, _) = with(dir.path(), &values);
            let spaces = lib.live("spaces");
            let mark = lib.first_start(bg, NOW, "1").unwrap();
            assert_eq!(mark["is"], "before");
            assert_eq!(lib.live("spaces"), spaces);
            assert_eq!(lib.first_start(false, NOW + 1., "2").unwrap(), mark);
            assert!(!lib.live("tabs").values().any(|v| v["target"]["page"] == "start"));
            assert_eq!(lib.import_first(&sidebar(), "safari"), Err(Why::NotNew));
            assert_eq!(lib.live("spaces"), spaces);
            // Import from File still works. Even a space that looks exactly like Personal belongs to the person.
            lib.import_plan(&sidebar(), &Choice::all("safari")).unwrap();
            assert!(spaces.keys().all(|id| lib.item("spaces", id).is_some()));
        }
    }
}

#[test]
fn first_start_open_or_wait_untouched_or_used() {
    for bg in [false, true] {
        let dir = temp();
        let (lib, told) = open(dir.path());
        let first = lib.first_start(bg, NOW, "1").unwrap();
        assert_eq!(first["is"], if bg { "waiting" } else { "open" });
        assert_eq!(lib.live("spaces").len(), 1);
        assert_eq!(lib.live("tabs").len(), usize::from(!bg));
        assert_eq!(told.borrow().len(), 1);
        assert_eq!(lib.first_start(bg, NOW + 1., "1").unwrap(), first);
        assert_eq!(lib.first_start(false, NOW + 2., "2").unwrap()["is"], "open");
        assert!(crate::session::bring::first_allowed(&lib));
        let tab = lib.live("tabs").into_values().next().unwrap();
        assert_eq!(tab["target"]["page"], "start");
        assert_eq!(tab["selected"], true);
        crate::session::app_settings::perform(
            &lib,
            "updateSettings",
            &json!({"patch":{"theme":"example","firstStart":false}}),
            NOW + 3.,
        );
        assert_eq!(lib.item("settings", "firstStart").unwrap()["is"], "open");
        crate::session::bring::mark(&lib, "start.empty", "").unwrap();
        assert_eq!(lib.item("settings", "sidebarPinnedOpen"), Some(true.into()));
        assert!(!crate::session::bring::first_allowed(&lib));
        crate::session::bring::mark(&lib, "start.close", "").unwrap();
        assert_eq!(lib.first_start(false, NOW + 4., "3").unwrap()["is"], "skipped");
    }
    let dir = temp();
    let (lib, _) = open(dir.path());
    lib.first_start(true, NOW, "1").unwrap();
    lib.apply(&[json!({"collection":"spaces","id":"second","value":{"name":"Work","order":1}})], NOW + 1.);
    assert_eq!(lib.first_start(false, NOW + 2., "1").unwrap()["is"], "before");
    assert!(lib.live("tabs").is_empty());
}

#[test]
fn first_start_damaged_library_or_later_format_is_left_alone() {
    use std::fs;
    let root = temp();
    let rollback = root.path().join(".import-rollback");
    fs::create_dir(&rollback).unwrap();
    fs::write(rollback.join("set.json"), "old").unwrap();
    let (lib, told) = open(root.path());
    assert_eq!(lib.first_start(false, NOW, "1"), Err(Why::Broken));
    assert!(told.borrow().is_empty());
    assert!(!root.path().join("set.json").exists());
    for (manifest, spaces) in
        [(None, "{}"), (Some("bad"), "{}"), (Some(r#"{"format":1}"#), "bad"), (Some(r#"{"format":2}"#), "{}")]
    {
        let dir = temp();
        let items = dir.path().join("items");
        fs::create_dir_all(&items).unwrap();
        if let Some(m) = manifest {
            fs::write(dir.path().join("set.json"), m).unwrap();
        }
        fs::write(items.join("spaces.json"), spaces).unwrap();
        fs::write(items.join("spaces.json.bak"), "bad").unwrap();
        let (lib, told) = open(dir.path());
        assert_eq!(lib.first_start(false, NOW, "1"), Err(Why::Broken));
        assert_eq!(fs::read_to_string(items.join("spaces.json")).unwrap(), spaces);
        assert!(told.borrow().is_empty());
    }
}
