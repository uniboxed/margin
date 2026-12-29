use std::collections::BTreeSet;

use base64::Engine;
use serde_json::json;

use super::*;
use crate::data::library::LibraryStore;
use crate::data::store::DataStore;
use crate::data::testing::temp;
use crate::library::object::LibraryHost;
use crate::library::vectors::AsciiCollation;

struct Quiet;

impl LibraryHost for Quiet {
    fn env(&self) -> crate::library::actions::Env {
        crate::library::actions::Env { now: 1.0, ids: Vec::new() }
    }
    fn now(&self) -> f64 {
        1.0
    }
    fn changed(&self, _: &BTreeSet<String>) {}
}

fn library(root: &std::path::Path) -> Library {
    // (The store's clock near the tests' times: its saves keep deletions newer than its retention.)
    let mut store = DataStore::new(root).flat();
    store.now = Box::new(|| 1000.0);
    Library::new(LibraryStore::new(store), Box::new(Quiet), Box::new(AsciiCollation::new()))
}

fn obj(v: Value) -> Object {
    v.as_object().cloned().unwrap_or_default()
}

fn png(extra: usize) -> String {
    let mut bytes = vec![0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    bytes.resize(8 + extra, 7);
    format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))
}

fn icon(data: &str, at: f64) -> Value {
    json!({ "data": data, "href": "https://a.test/favicon.ico", "at": at })
}

#[test]
fn a_window_draws_the_stores_settings_alone_each_themes_under_themes_last() {
    let dir = temp();
    let lib = library(dir.path());
    assert_eq!(Value::Object(drawn(&lib)), json!({ "themes": {} }), "nothing kept: the UI's defaults");
    lib.apply(
        &[
            json!({ "collection": "settings", "id": "theme", "value": "pixel" }),
            json!({ "collection": "settings", "id": "archiveAfterHours", "value": 6 }),
            json!({ "collection": "themeSettings", "id": "arcadia", "value": { "sidebarWidth": 300 } }),
        ],
        10.0,
    );
    let text = tail(&lib, &obj(json!({ "defaultBrowser": "safari" })));
    assert_eq!(
        text,
        r#""settings":{"archiveAfterHours":6,"theme":"pixel","themes":{"arcadia":{"sidebarWidth":300}},"defaultBrowser":"safari"},"favicons":{}"#,
        "in their names' order, themes after them, what the platform reports last"
    );
    assert_eq!(tail(&lib, &Object::new()), tail(&lib, &Object::new()), "the same text each time");
}

#[test]
fn a_change_writes_only_what_changed_and_a_dropped_setting_is_deleted_so_its_drawn_as_its_default() {
    let dir = temp();
    let lib = library(dir.path());
    assert!(perform(&lib, "updateSettings", &json!({ "patch": { "archiveAfterHours": 6, "theme": "pixel" } }), 10.0));
    assert_eq!(lib.live("settings"), obj(json!({ "archiveAfterHours": 6, "theme": "pixel" })));
    assert!(!perform(&lib, "updateSettings", &json!({ "patch": { "theme": "pixel" } }), 11.0), "nothing changed");
    assert_eq!(lib.item_time("settings", "theme"), Some(10.0), "an unchanged setting isn't written again");
    // A null (or a value past the rules' limits): deleted, so the window draws the UI's default.
    assert!(perform(&lib, "updateSettings", &json!({ "patch": { "archiveAfterHours": null } }), 12.0));
    assert_eq!(lib.live("settings"), obj(json!({ "theme": "pixel" })));
    assert!(lib.item_time("settings", "archiveAfterHours").is_some(), "its deletion kept");
    assert_eq!(drawn(&lib).get("archiveAfterHours"), None, "drawn as the default");
    // Never kept: the default browser (the Mac reports it), `themes` (each theme's are their own).
    assert!(!perform(&lib, "updateSettings", &json!({ "patch": { "defaultBrowser": "chrome", "themes": {} } }), 13.0));
    let os = json!({ "patch": { "openAtSignIn": true, "openAtSignInTurnedOff": false } });
    assert!(!perform(&lib, "updateSettings", &os, 13.0), "opening at sign-in: the OS's, never kept");
    assert_eq!(lib.live("settings"), obj(json!({ "theme": "pixel" })));
    // A theme's own.
    let theme = |p: Value| json!({ "themeId": "arcadia", "patch": p });
    assert!(perform(&lib, "updateThemeSettings", &theme(json!({ "sidebarWidth": 280 })), 14.0));
    assert!(perform(&lib, "updateThemeSettings", &theme(json!({ "tint": "blue" })), 15.0));
    assert_eq!(lib.live("themeSettings"), obj(json!({ "arcadia": { "sidebarWidth": 280, "tint": "blue" } })));
    assert!(!perform(&lib, "updateThemeSettings", &json!({ "patch": { "a": 1 } }), 16.0), "no theme: nothing");
    assert!(!perform(&lib, "somethingElse", &json!({ "patch": { "a": 1 } }), 16.0));
}

#[test]
fn icons_are_sniffed_by_their_bytes_and_capped() {
    assert_eq!(sniff(&[0x89, 0x50, 0x4e, 0x47, 1]), Some("image/png"));
    assert_eq!(sniff(&[0, 0, 1, 0, 9]), Some("image/x-icon"));
    assert_eq!(sniff(b"GIF89a"), Some("image/gif"));
    assert_eq!(sniff(&[0xff, 0xd8, 0xff, 0xe0]), Some("image/jpeg"));
    assert_eq!(sniff(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
    assert_eq!(sniff(b"\xef\xbb\xbf  <svg xmlns='x'/>"), Some("image/svg+xml"));
    assert_eq!(sniff(b"<?xml version='1.0'?><svg/>"), Some("image/svg+xml"));
    assert_eq!(sniff(b"<!doctype html><title>404</title>"), None);
    let dir = temp();
    let lib = library(dir.path());
    let html = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode("<html>404"));
    let icons = obj(json!({
        "https://a.test": icon(&png(100), 5.0),
        "https://svg.test": icon("data:image/svg+xml,%3Csvg%20xmlns%3D%22x%22%2F%3E", 5.0),
        "https://html.test": icon(&html, 5.0),
        "https://big.test": icon(&png(ICON_BYTES), 5.0),
        "https://text.test": icon("data:text/plain;base64,iVBORw0KGgo=", 5.0),
        "https://notime.test": { "data": png(10) },
        "https://a.test/path": icon(&png(10), 5.0),
        "file://x": icon(&png(10), 5.0),
    }));
    assert_eq!(merge_icons(&lib, &icons, 100.0), 2, "only images by their bytes, within 24 KB, at a site's origin");
    let kept = lib.live("siteIcons");
    assert_eq!(kept.keys().collect::<Vec<_>>(), ["https://a.test", "https://svg.test"]);
    assert_eq!(kept["https://a.test"], icon(&png(100), 5.0), "kept as {{ data, href, at }}");
}

#[test]
fn an_icon_is_taken_when_newer_and_the_oldest_go_past_the_budget() {
    let dir = temp();
    let lib = library(dir.path());
    let one = |origin: &str, data: &str, at: f64| obj(json!({ origin: icon(data, at) }));
    assert_eq!(merge_icons(&lib, &one("https://a.test", &png(10), 50.0), 100.0), 1);
    assert_eq!(merge_icons(&lib, &one("https://a.test", &png(20), 40.0), 101.0), 0, "an older one: not taken");
    assert_eq!(merge_icons(&lib, &one("https://a.test", &png(30), 60.0), 102.0), 1, "a newer one");
    assert_eq!(lib.live("siteIcons")["https://a.test"]["at"], json!(60.0));
    // Past 4 MB together: the oldest (`at`) out first, deleted; an icon fetched before its deletion never comes back.
    let big = png(ICON_BYTES - 64);
    let per = big.len();
    let fit = ICONS_BUDGET / per;
    let mut many = Map::new();
    for n in 0..fit + 2 {
        many.insert(format!("https://s{n:04}.test"), icon(&big, 1000.0 + n as f64));
    }
    merge_icons(&lib, &many, 200.0);
    let kept = lib.live("siteIcons");
    let total: usize = kept.values().map(|v| v["data"].as_str().map_or(0, str::len)).sum();
    assert!(total <= ICONS_BUDGET, "{total}");
    assert!(!kept.contains_key("https://a.test"), "the oldest out first");
    assert!(!kept.contains_key("https://s0000.test"));
    assert!(kept.contains_key(&format!("https://s{:04}.test", fit + 1)), "the newest kept");
    assert!(lib.item_time("siteIcons", "https://a.test").is_some(), "deleted, its tombstone kept");
    assert_eq!(merge_icons(&lib, &one("https://a.test", &png(30), 60.0), 300.0), 0, "the same one again: not taken");
}

#[test]
fn the_seed_takes_the_picked_sets_settings_with_margins_changes_over_them_once() {
    let dir = temp();
    let lib = library(dir.path());
    let settings =
        obj(json!({ "theme": "pixel", "archiveAfterHours": 6, "sleepAfterHours": 2, "defaultBrowser": "x" }));
    let theme_settings = obj(json!({ "arcadia": { "sidebarWidth": 300, "tint": "red" } }));
    let ui = obj(json!({ "archiveAfterHours": 24 }));
    let ui_themes = obj(json!({ "arcadia": { "sidebarWidth": 280 } }));
    let icons =
        [obj(json!({ "https://a.test": icon(&png(10), 5.0) })), obj(json!({ "https://a.test": icon(&png(20), 9.0) }))];
    // The set not read yet: nothing seeded, no marker, so a later start still seeds.
    assert_eq!(seed_once(&lib, Picked::Loading, &ui, &ui_themes, &icons, 10.0), None);
    assert!(!is_seeded(&lib));
    assert!(lib.live("settings").is_empty());
    // Read: the set's, Margin's changes over them, as a window drew them; every set's icons, the newest.
    let picked = Picked::Loaded { settings: &settings, theme_settings: &theme_settings };
    let seeded = seed_once(&lib, picked, &ui, &ui_themes, &icons, 20.0);
    assert_eq!(seeded, Some(Seeded { settings: 3, themes: 1, icons: 2 }));
    assert_eq!(lib.live("settings"), obj(json!({ "archiveAfterHours": 24, "sleepAfterHours": 2, "theme": "pixel" })));
    assert_eq!(lib.live("themeSettings"), obj(json!({ "arcadia": { "sidebarWidth": 280, "tint": "red" } })));
    assert_eq!(lib.live("siteIcons")["https://a.test"]["at"], json!(9.0));
    assert!(is_seeded(&lib));
    assert_eq!(lib.item("imports", "settings").map(|v| v["from"].clone()), Some(json!("set")));
    assert!(!lib.is_imported(), "the import's own marker untouched");
    // Once.
    let other = obj(json!({ "theme": "material" }));
    let again = Picked::Loaded { settings: &other, theme_settings: &Object::new() };
    assert_eq!(seed_once(&lib, again, &Object::new(), &Map::new(), &[], 30.0), None);
    assert_eq!(lib.live("settings")["theme"], json!("pixel"));
}

#[test]
fn with_no_set_the_seed_is_margins_changes_alone_and_never_over_what_the_store_had() {
    let dir = temp();
    let lib = library(dir.path());
    // Changed in Margin before the seed (the Mac's set still loading): kept; one deleted then: never brought back.
    perform(&lib, "updateSettings", &json!({ "patch": { "theme": "material", "sleepAfterHours": 3 } }), 5.0);
    perform(&lib, "updateSettings", &json!({ "patch": { "sleepAfterHours": null } }), 6.0);
    let ui = obj(json!({ "theme": "pixel", "sleepAfterHours": 8, "archiveAfterHours": 24 }));
    let ui_themes = obj(json!({ "arcadia": { "sidebarWidth": 280 } }));
    let seeded = seed_once(&lib, Picked::None, &ui, &ui_themes, &[], 10.0);
    assert_eq!(seeded, Some(Seeded { settings: 1, themes: 1, icons: 0 }));
    assert_eq!(lib.live("settings"), obj(json!({ "archiveAfterHours": 24, "theme": "material" })));
    assert_eq!(drawn(&lib).get("sleepAfterHours"), None, "its deletion stays: drawn as the default");
    assert_eq!(lib.item("imports", "settings").map(|v| v["from"].clone()), Some(json!("none")));
    assert!(is_seeded(&lib));
}

#[test]
fn the_seed_keeps_the_rules_limits() {
    let dir = temp();
    let lib = library(dir.path());
    let long = "x".repeat(501);
    let settings = obj(json!({ "ok": true, "long": long, "nested": { "a": 1 }, "shortcuts": { "nextTab": "Ctrl+J" } }));
    let picked = Picked::Loaded { settings: &settings, theme_settings: &Object::new() };
    seed_once(&lib, picked, &Object::new(), &Map::new(), &[], 10.0);
    assert_eq!(lib.live("settings"), obj(json!({ "ok": true, "shortcuts": { "nextTab": "Ctrl+J" } })));
}

#[test]
fn the_seed_reads_the_picked_set_from_the_platforms_store_and_every_sets_icons() {
    use crate::data::set::{DataChange, DataItem, DataSet};
    use crate::data::store::{DataProfile, Stored};
    let dir = temp();
    let lib = library(&dir.path().join("app"));
    let mut sets = DataStore::new(dir.path().join("data"));
    sets.now = Box::new(|| 1000.0);
    let save = |sets: &mut DataStore, p: &DataProfile, items: &[(&str, &str, Value)]| {
        let mut set = DataSet::new();
        let changes: Vec<DataChange> =
            items.iter().map(|(c, id, v)| DataChange::new(*c, *id, DataItem::live(5.0, v.clone()))).collect();
        set.merge(&changes);
        sets.save(p, Stored::new(set, 0.0), None).expect("saved");
    };
    let work = DataProfile::new("edge", "p-work");
    let home = DataProfile::new("chrome", "p-home");
    save(
        &mut sets,
        &work,
        &[("settings", "theme", json!("pixel")), ("siteIcons", "https://a.test", icon(&png(10), 5.0))],
    );
    save(
        &mut sets,
        &home,
        &[("settings", "theme", json!("material")), ("siteIcons", "https://b.test", icon(&png(10), 6.0))],
    );
    // A picked set that can't be read now: nothing, no marker.
    let gone = DataProfile::new("edge", "p-gone");
    assert_eq!(seed_from_sets(&lib, &mut sets, Some(&gone), &Object::new(), &Map::new(), 10.0), None);
    assert!(!is_seeded(&lib));
    let seeded = seed_from_sets(&lib, &mut sets, Some(&work), &Object::new(), &Map::new(), 20.0);
    assert_eq!(seeded, Some(Seeded { settings: 1, themes: 0, icons: 2 }));
    assert_eq!(lib.live("settings")["theme"], json!("pixel"), "the picked set's, not another's");
    assert_eq!(
        lib.live("siteIcons").keys().collect::<Vec<_>>(),
        ["https://a.test", "https://b.test"],
        "every set's icons"
    );
    assert_eq!(seed_from_sets(&lib, &mut sets, Some(&home), &Object::new(), &Map::new(), 30.0), None, "once");
}

#[test]
fn another_theme_for_the_profile_changes_the_spaces_without_one_of_their_own_in_the_same_save() {
    let dir = temp();
    let lib = library(dir.path());
    let space = |id: &str, value: Value| json!({ "collection": "spaces", "id": id, "value": value });
    let orange = json!({ "colors": ["#ff8800"] });
    lib.apply(
        &[
            space("a", json!({ "name": "A", "order": 0, "color": "#ff8800", "background": orange })),
            space("b", json!({ "name": "B", "order": 1, "theme": "pixel", "background": orange })),
        ],
        1.0,
    );
    let drawn = |lib: &Library| lib.state().spaces.iter().map(|s| s.background.is_some()).collect::<Vec<_>>();
    let set = |theme: Value, at: f64| perform(&lib, "updateSettings", &json!({ "patch": { "theme": theme } }), at);
    assert!(set(json!("arcadia"), 2.0) && drawn(&lib) == [true, true], "the theme it had by default, named");
    assert!(set(json!("luna"), 3.0) && drawn(&lib) == [false, true]);
    assert_eq!(lib.item_time("spaces", "b"), Some(1.0), "a space with a theme of its own isn't written");
    assert!(set(Value::Null, 4.0) && drawn(&lib) == [true, true], "back to none: Arcadia's again");
    assert!(perform(&lib, "updateSettings", &json!({ "patch": { "archiveAfterHours": 6 } }), 5.0));
    assert_eq!(lib.item_time("spaces", "a"), Some(4.0), "another setting: no space written");
}
