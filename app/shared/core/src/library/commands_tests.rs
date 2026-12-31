// commands.rs: the command bar's catalogue, what a window can run now (given its space and the item in front), each
// command's steps, its capsules and the phrases it's matched by, and the state's `commands` the page draws.

use serde_json::{Value, json};

use super::*;
use crate::library::js::CodePointOrder;
use crate::library::state::state_of;
use crate::shortcuts::AppCommand;

fn lib(v: Value) -> LibState {
    state_of(v.as_object().unwrap(), &CodePointOrder)
}

/// Two spaces (Home, then Work) and a third (Play); in Home a folder open (Reading) and one closed (Later), a pinned
/// item in Reading, a favorite, two plain items (one Margin's Settings page) and a split of two; Work has an item.
fn library() -> LibState {
    lib(json!({
        "spaces": {
            "home": { "name": "Home", "emoji": "🏠", "color": "#3366ff", "order": 0 },
            "work": { "name": "Work", "emoji": "💼", "color": "#ff6633", "order": 1 },
            "play": { "name": "Play", "emoji": "", "color": "#22aa55", "order": 2 },
        },
        "folders": {
            "f-read": { "spaceId": "home", "name": "Reading", "pos": 0 },
            "f-later": { "spaceId": "home", "name": "Later", "pos": 1, "open": false },
            "f-w": { "spaceId": "work", "name": "Projects", "pos": 0 },
        },
        "pins": { "p-news": { "spaceId": "home", "url": "https://news.example/", "title": "News", "folderId": "f-read", "pos": 0 } },
        "favorites": { "fav-mail": { "url": "https://mail.example/", "title": "Mail", "pos": 0 } },
        "tabs": {
            "t-a": { "url": "https://a.example/", "title": "A", "spaceId": "home", "lastUsed": 50 },
            "t-news": { "url": "https://news.example/", "title": "News", "spaceId": "home", "lastUsed": 40, "pinnedBy": "p-news" },
            "t-mail": { "url": "https://mail.example/", "title": "Mail", "spaceId": "home", "lastUsed": 30, "favoriteId": "fav-mail" },
            "t-set": { "url": "margin://settings", "title": "Settings", "spaceId": "home", "lastUsed": 20, "target": { "kind": "margin", "page": "settings" } },
            "t-s1": { "url": "https://s1.example/", "title": "S1", "spaceId": "home", "lastUsed": 10 },
            "t-s2": { "url": "https://s2.example/", "title": "S2", "spaceId": "home", "lastUsed": 9 },
            "t-w": { "url": "https://w.example/", "title": "W", "spaceId": "work", "lastUsed": 5 },
        },
        "splits": { "sp-1": { "spaceId": "home", "panes": ["t-s1", "t-s2"], "ratios": [0.5, 0.5], "axis": "vertical" } },
        "archive": { "a-1": { "url": "https://old.example/", "title": "Old", "spaceId": "home", "closedAt": 1 } },
        "windows": { "1": { "spaceId": "home" } },
    }))
}

fn row(item: &str, number: i64, active: bool) -> LiveRow {
    LiveRow { item: item.into(), number, index: number, active, visible: active, audible: false, muted: false }
}

/// The commands window 1 sees with `front` in front (its row's number 7), none for none.
fn seen(s: &LibState, front: Option<&str>) -> Vec<Command> {
    let rows: Vec<LiveRow> = front.map(|id| row(id, 7, true)).into_iter().collect();
    let pairs: Vec<(&LiveRow, &Item)> = rows.iter().map(|r| (r, &**s.kept.get(&r.item).unwrap())).collect();
    commands(s, Window { id: Some(1), front: front_of(&pairs), rows: &pairs, platform: Platform::default() })
}

fn find<'a>(list: &'a [Command], id: &str) -> &'a Command {
    list.iter().find(|c| c.id == id).unwrap_or_else(|| panic!("no {id} in {:?}", ids(list)))
}

fn ids(list: &[Command]) -> Vec<&str> {
    list.iter().map(|c| c.id.as_str()).collect()
}

fn on(list: &[Command], id: &str) -> bool {
    find(list, id).on
}

#[test]
fn the_catalogue() {
    let mut seen_ids: Vec<&str> = Vec::new();
    for spec in CATALOGUE {
        assert!(!seen_ids.contains(&spec.id), "{} twice", spec.id);
        seen_ids.push(spec.id);
        let param = spec.title.contains("{}");
        assert!(
            spec.aliases.iter().all(|a| a.contains("{}") == param),
            "{}: its aliases name the capsule as its title does",
            spec.id
        );
        assert!(!spec.aliases.is_empty(), "{}: aliases", spec.id);
        if let Some(key) = spec.key {
            let named = if key == "space-{}" { "space-1".to_owned() } else { key.to_owned() };
            assert!(AppCommand::parse(&named).is_some(), "{}: its key {key} is one of Margin's", spec.id);
        }
        // (None of the features' first names in the product.)
        for text in std::iter::once(&spec.title).chain(spec.aliases) {
            let t = text.to_lowercase();
            assert!(!["little arc", "peek", "air traffic", "top apps", "arc "].iter().any(|n| t.contains(n)), "{text}");
        }
    }
    assert_eq!(spec_of("focus-space").map(|s| s.icon), Some("space"));
    assert!(spec_of("nope").is_none());
}

#[test]
fn nothing_in_front() {
    let s = library();
    let list = seen(&s, None);
    // Every command on an item is drawn greyed, and runs nothing.
    for id in [
        "pin",
        "favorite",
        "rename-tab",
        "duplicate-tab",
        "copy-url",
        "reload",
        "go-back",
        "go-forward",
        "reset-tab",
        "close-tab",
        "add-split",
        "flip-split",
        "close-pane",
        "separate-pane",
    ] {
        let c = find(&list, id);
        assert!(!c.on && c.run.is_empty(), "{id}: greyed");
    }
    assert!(
        !ids(&list).iter().any(|id| id.starts_with("move-to-space") || id.starts_with("pin-to-folder")),
        "no item: none of its moves"
    );
    // The spaces but the one shown; the shown space's closed folder; the rest as ever.
    assert_eq!(
        ids(&list).iter().filter(|id| id.starts_with("focus-space:")).copied().collect::<Vec<_>>(),
        ["focus-space:work", "focus-space:play"]
    );
    assert_eq!(
        ids(&list).iter().filter(|id| id.starts_with("open-folder:")).copied().collect::<Vec<_>>(),
        ["open-folder:f-later"]
    );
    for id in [
        "new-folder",
        "collapse-folders",
        "expand-folders",
        "reopen-closed",
        "clear-today",
        "toggle-sidebar",
        "toggle-toolbar",
        "quick-tab",
        "private-window",
        "settings",
        "edit-shortcuts",
        "link-rules",
    ] {
        assert!(on(&list, id), "{id}");
    }
    assert!(!on(&list, "mute-all") && !on(&list, "unmute-all"), "nothing plays");
}

#[test]
fn spaces_their_capsules_keys_and_words() {
    let s = library();
    let list = seen(&s, Some("t-a"));
    let work = find(&list, "focus-space:work");
    assert_eq!(
        work.title,
        [
            Part::Text("Focus on".into()),
            Part::Space { name: "Work".into(), emoji: "💼".into(), color: "#ff6633".into() }
        ]
    );
    assert_eq!(work.run, [("space.switch", json!("work"))]);
    assert_eq!(work.key.as_deref(), Some("space-2"), "its key: the space's number");
    assert_eq!(find(&list, "focus-space:play").key.as_deref(), Some("space-3"));
    for w in ["focus on work", "switch to work", "go to work", "open work", "work space"] {
        assert!(work.words.iter().any(|x| x == w), "{w} in {:?}", work.words);
    }
    let moved = find(&list, "move-to-space-switch:play");
    assert_eq!(
        moved.title,
        [
            Part::Text("Move to".into()),
            Part::Space { name: "Play".into(), emoji: String::new(), color: "#22aa55".into() },
            Part::Text("and Switch There".into()),
        ]
    );
    assert_eq!(moved.run, [("tab.moveToSpace", json!({ "tab": 7, "space": "play" })), ("space.switch", json!("play"))]);
    assert_eq!(find(&list, "move-to-space:work").run, [("tab.moveToSpace", json!({ "tab": 7, "space": "work" }))]);
    assert!(!ids(&list).contains(&"move-to-space:home"), "never to its own space");
    assert!(moved.words.contains(&"move to play and switch there".to_owned()));
    // The tenth space has no key.
    let mut many = json!({});
    for i in 0..11 {
        many[format!("s{i:02}")] = json!({ "name": format!("S{i}"), "order": i });
    }
    let s = lib(json!({ "spaces": many, "windows": { "1": { "spaceId": "s00" } } }));
    let list = seen(&s, None);
    assert_eq!(find(&list, "focus-space:s08").key.as_deref(), Some("space-9"));
    assert_eq!(find(&list, "focus-space:s09").key, None);
}

#[test]
fn a_plain_item_in_front() {
    let s = library();
    let list = seen(&s, Some("t-a"));
    assert_eq!(find(&list, "pin").run, [("tab.pin", json!(7))]);
    assert_eq!(find(&list, "pin").key.as_deref(), Some("toggle-pin"));
    assert!(!ids(&list).contains(&"unpin") && !ids(&list).contains(&"unfavorite"));
    assert_eq!(find(&list, "favorite").run, [("favorite.add", json!(7))]);
    let reading = find(&list, "pin-to-folder:f-read");
    assert_eq!(reading.title, [Part::Text("Pin to".into()), Part::Folder { name: "Reading".into() }]);
    assert_eq!(reading.run, [("tab.pinAt", json!({ "tab": 7, "folder": "f-read", "before": null }))]);
    assert!(
        reading.words.contains(&"move to reading".to_owned()) && reading.words.contains(&"pin to reading".to_owned())
    );
    assert!(ids(&list).contains(&"pin-to-folder:f-later"), "a closed folder takes pins too");
    assert!(!ids(&list).contains(&"pin-to-folder:f-w"), "only its own space's folders");
    assert_eq!(find(&list, "rename-tab").run, [("tab.rename", json!(7))]);
    assert_eq!(find(&list, "duplicate-tab").run, [("tab.duplicate", json!(7))]);
    assert_eq!(find(&list, "copy-url").run, [("tab.copyUrl", json!(7))]);
    assert_eq!(find(&list, "reload").run, [("nav.reload", Value::Null)]);
    assert_eq!(find(&list, "go-back").run, [("nav.back", Value::Null)]);
    assert_eq!(find(&list, "go-forward").run, [("nav.forward", Value::Null)]);
    assert!(!on(&list, "reset-tab"), "not a pin's");
    assert_eq!(find(&list, "close-tab").run, [("tab.close", json!(7))]);
    // The ones that close something say so (ranking.rs: never first for a few letters).
    let closing: Vec<&str> = list.iter().filter(|c| c.closes).map(|c| c.id.as_str()).collect();
    assert_eq!(closing, ["close-tab", "clear-today", "close-pane", "close-window"]);
    assert_eq!(command_json(find(&list, "close-tab"))["closes"], json!(true));
    assert_eq!(command_json(find(&list, "pin")).get("closes"), None);
    assert_eq!(find(&list, "add-split").run, [("split.new", Value::Null)]);
    assert!(!on(&list, "flip-split") && !on(&list, "close-pane"), "not in a split");
    assert_eq!(find(&list, "reopen-closed").run, [("archive.restoreLast", Value::Null)]);
    assert_eq!(find(&list, "archive").run, [("library.section", json!("archive")), ("library.open", Value::Null)]);
    assert_eq!(
        find(&list, "link-rules").run,
        [("settings.category", json!("browsing")), ("settings.open", Value::Null)]
    );
    assert_eq!(find(&list, "link-rules").category, Some("browsing"));
    assert_eq!(find(&list, "settings-themes").run, [("themes.open", Value::Null)], "the theme store, not Settings");
    assert_eq!(find(&list, "settings-themes").category, None);
    assert_eq!(find(&list, "settings").category, None);
}

#[test]
fn a_pinned_item_a_favorite_and_margins_own_page() {
    let s = library();
    let list = seen(&s, Some("t-news"));
    assert_eq!(find(&list, "unpin").run, [("tab.unpin", json!("p-news"))]);
    assert!(!ids(&list).contains(&"pin"));
    assert_eq!(
        find(&list, "favorite").run,
        [("favorite.addPin", json!("p-news"))],
        "a pin made a favorite (the sidebar's)"
    );
    assert!(!ids(&list).contains(&"pin-to-folder:f-read"), "not to the folder it's in");
    let later = find(&list, "pin-to-folder:f-later");
    assert_eq!(later.title, [Part::Text("Move to".into()), Part::Folder { name: "Later".into() }]);
    assert_eq!(later.run, [("pin.move", json!({ "pin": "p-news", "folder": "f-later", "before": null }))]);
    assert!(!ids(&list).iter().any(|id| id.starts_with("move-to-space")), "a pin stays in its space");
    assert_eq!(find(&list, "rename-tab").run, [("pin.rename", json!("p-news"))]);

    let list = seen(&s, Some("t-mail"));
    assert_eq!(find(&list, "unfavorite").run, [("favorite.remove", json!("fav-mail"))]);
    assert!(!on(&list, "pin"), "a favorite isn't pinned");
    assert!(!ids(&list).iter().any(|id| id.starts_with("pin-to-folder") || id.starts_with("move-to-space")));
    assert_eq!(find(&list, "rename-tab").run, [("favorite.rename", json!("fav-mail"))]);

    // Their own page shown: nothing to reset; gone elsewhere: back to it.
    for (front, url, title, run) in [
        ("t-news", "https://news.example/story", "Reset Pinned Tab", ("pin.reset", json!("p-news"))),
        ("t-mail", "https://mail.example/inbox", "Reset Favorite", ("favorite.reset", json!("fav-mail"))),
    ] {
        assert!(!on(&seen(&s, Some(front)), "reset-tab"), "{front}: at its own page");
        let mut gone = s.clone();
        let k = gone.kept.get(front).unwrap().clone();
        Rc::make_mut(&mut gone.kept).insert(front.into(), Rc::new(Item { url: url.into(), ..(*k).clone() }));
        let list = seen(&gone, Some(front));
        let reset = find(&list, "reset-tab");
        assert_eq!((reset.title.clone(), reset.run.clone()), (vec![Part::Text(title.into())], vec![run]));
        assert!(reset.words.contains(&"reset tab".to_owned()), "{:?}", reset.words);
    }

    let list = seen(&s, Some("t-set"));
    for id in ["pin", "favorite", "duplicate-tab", "copy-url", "add-split", "reload", "go-back", "go-forward"] {
        assert!(!on(&list, id), "{id}: not for Margin's Settings");
    }
    assert!(on(&list, "close-tab") && on(&list, "rename-tab"));
    assert!(!ids(&list).iter().any(|id| id.starts_with("move-to-space") || id.starts_with("pin-to-folder")));
}

#[test]
fn pins_and_favorites_that_cant_be() {
    // An item at an address the space has a pin for (not bound to it): no second pin, nor into a folder.
    let mut v = json!({
        "spaces": { "home": { "name": "Home", "order": 0 } },
        "folders": { "f": { "spaceId": "home", "name": "F" } },
        "pins": { "p": { "spaceId": "home", "url": "https://x.example/", "title": "X" } },
        "tabs": { "t-t": { "url": "https://x.example/", "spaceId": "home" } },
    });
    let list = seen(&lib(v.clone()), Some("t-t"));
    assert!(!on(&list, "pin"));
    assert!(!ids(&list).contains(&"pin-to-folder:f"));
    // A full scope of favorites, or one with its address: no favorite.
    let favs: serde_json::Map<String, Value> =
        (0..12).map(|i| (format!("f{i}"), json!({ "url": format!("https://f{i}.example/"), "pos": i }))).collect();
    v["favorites"] = Value::Object(favs);
    v["tabs"] = json!({ "t-t": { "url": "https://y.example/", "spaceId": "home" } });
    assert!(!on(&seen(&lib(v.clone()), Some("t-t")), "favorite"), "full");
    v["favorites"] = json!({ "f": { "url": "https://y.example/" } });
    assert!(!on(&seen(&lib(v.clone()), Some("t-t")), "favorite"), "its address is one already");
    // An address no favorite can have: off either way.
    let mut bad = v.clone();
    bad["tabs"] = json!({ "t-t": { "url": "file:///x", "spaceId": "home" } });
    let fav = find(&seen(&lib(bad), Some("t-t")), "favorite").clone();
    assert_eq!((fav.on, fav.on_per_profile, fav.run.is_empty()), (false, None, true));
    // Which scope it joins is the favorites setting's: both said, the page reads its own. Everyone's full, its
    // profile's not: off, on per profile, its step kept.
    let fav = find(&seen(&lib(v.clone()), Some("t-t")), "favorite").clone();
    assert_eq!((fav.on, fav.on_per_profile), (false, Some(true)), "everyone's has its address, its profile's not");
    let favs: serde_json::Map<String, Value> =
        (0..12).map(|i| (format!("f{i}"), json!({ "url": format!("https://f{i}.example/"), "pos": i }))).collect();
    v["favorites"] = Value::Object(favs);
    let fav = find(&seen(&lib(v.clone()), Some("t-t")), "favorite").clone();
    assert_eq!((fav.on, fav.on_per_profile), (false, Some(true)));
    assert_eq!(fav.run, [("favorite.add", json!(7))], "kept: it can run per profile");
    assert_eq!(command_json(&fav)["onPerProfile"], json!(true));
    v["favorites"] = json!({ "f": { "url": "https://y.example/", "scope": "profile:default" } });
    let fav = find(&seen(&lib(v), Some("t-t")), "favorite").clone();
    assert_eq!((fav.on, fav.on_per_profile), (true, Some(false)), "its profile's has it");
}

#[test]
fn a_split() {
    let s = library();
    let list = seen(&s, Some("t-s1"));
    let flip = find(&list, "flip-split");
    assert_eq!(flip.title, [Part::Text("Flip Split View to Side by Side".into())], "stacked now");
    assert_eq!(flip.run, [("split.toggleAxis", json!("sp-1"))]);
    assert!(flip.words.contains(&"flip split view".to_owned()), "its catalogue title matches too");
    assert_eq!(find(&list, "close-pane").run, [("split.closePane", json!(7))]);
    assert_eq!(find(&list, "separate-pane").run, [("split.breakOut", json!(7))]);
    assert!(on(&list, "add-split"));
    // Side by side: flipped to stacked; a split of the most panes takes no more.
    let panes: Vec<String> = (0..MAX_SPLIT_PANES).map(|i| format!("t-{i}")).collect();
    let tabs: serde_json::Map<String, Value> = panes
        .iter()
        .map(|p| (p.clone(), json!({ "url": format!("https://{p}.example/"), "spaceId": "home" })))
        .collect();
    let s = lib(json!({
        "spaces": { "home": { "name": "Home", "order": 0 } }, "tabs": tabs,
        "splits": { "g": { "spaceId": "home", "panes": panes } },
    }));
    let list = seen(&s, Some("t-0"));
    assert_eq!(find(&list, "flip-split").title, [Part::Text("Flip Split View to Stacked".into())]);
    assert!(!on(&list, "add-split"), "no room for another pane");
}

#[test]
fn folders_of_the_space_shown() {
    let s = library();
    let list = seen(&s, None);
    assert_eq!(find(&list, "open-folder:f-later").run, [("folder.toggle", json!("f-later"))]);
    assert!(!ids(&list).contains(&"open-folder:f-read"), "open already");
    assert_eq!(find(&list, "collapse-folders").run, [("folder.toggle", json!("f-read"))]);
    assert_eq!(find(&list, "expand-folders").run, [("folder.toggle", json!("f-later"))]);
    assert_eq!(find(&list, "new-folder").run, [("folder.new", Value::Null)]);
    // A space with no folders: collapse and expand greyed; nothing archived: no restore.
    let s = lib(json!({ "spaces": { "a": { "name": "A", "order": 0 } } }));
    let list = seen(&s, None);
    assert!(!on(&list, "collapse-folders") && !on(&list, "expand-folders") && !on(&list, "reopen-closed"));
    assert!(!on(&list, "clear-today"), "no items to clear");
    // No spaces at all: no new folder either.
    assert!(!on(&seen(&lib(json!({})), None), "new-folder"));
}

#[test]
fn sound_of_the_open_rows() {
    let s = library();
    let mut a = row("t-a", 3, true);
    a.audible = true;
    let mut b = row("t-s1", 4, false);
    b.muted = true;
    let mut set = row("t-set", 5, false);
    set.audible = true;
    let rows = [a, b, set];
    let pairs: Vec<(&LiveRow, &Item)> = rows.iter().map(|r| (r, &**s.kept.get(&r.item).unwrap())).collect();
    let list =
        commands(&s, Window { id: Some(1), front: front_of(&pairs), rows: &pairs, platform: Platform::default() });
    assert_eq!(find(&list, "mute-all").run, [("tab.mute", json!(3))], "the web rows that play (not Margin's own page)");
    assert_eq!(find(&list, "unmute-all").run, [("tab.mute", json!(4))]);
    assert_eq!(find(&list, "pin").run, [("tab.pin", json!(3))], "the row in front's number");
}

#[test]
fn the_window_shown_and_its_text() {
    let s = library();
    // Window 2 has no space of its own: the first one's.
    assert_eq!(window_space(&s, Some(2)).map(|sp| &*sp.id), Some("home"));
    let s2 = lib(
        json!({ "spaces": { "a": { "name": "A", "order": 0 }, "b": { "name": "B", "order": 1 } }, "windows": { "1": { "spaceId": "b" } } }),
    );
    assert_eq!(window_space(&s2, Some(1)).map(|sp| &*sp.id), Some("b"));
    assert_eq!(
        ids(&seen(&s2, None)).iter().filter(|id| id.starts_with("focus-space")).copied().collect::<Vec<_>>(),
        ["focus-space:a"]
    );

    let r = row("t-a", 7, true);
    let k = s.kept.get("t-a").unwrap().clone();
    let text = text(&s, Some(1), &[(&r, &k)]);
    assert!(text.starts_with("\"commands\":{"), "{text}");
    let v: Value = serde_json::from_str(&format!("{{{text}}}")).unwrap();
    let c = &v["commands"];
    assert_eq!((c["item"].clone(), c["row"].clone()), (json!("t-a"), json!(7)));
    let pin = c["list"].as_array().unwrap().iter().find(|x| x["id"] == "pin").unwrap();
    assert_eq!(
        pin,
        &json!({ "id": "pin", "command": "pin", "title": [{ "text": "Pin Tab" }], "words": ["pin tab", "pin", "pin current tab", "save"],
                 "icon": "pin", "key": "toggle-pin", "on": true, "run": [["tab.pin", 7]], "front": true })
    );
    let library = c["list"].as_array().unwrap().iter().find(|x| x["id"] == "library").unwrap();
    assert_eq!(library.get("front"), None, "not on the item in front: no `front`");
    let work = c["list"].as_array().unwrap().iter().find(|x| x["id"] == "focus-space:work").unwrap();
    assert_eq!(
        work["title"],
        json!([{ "text": "Focus on" }, { "space": { "name": "Work", "emoji": "💼", "color": "#ff6633" } }])
    );
    let rules = c["list"].as_array().unwrap().iter().find(|x| x["id"] == "link-rules").unwrap();
    assert_eq!(rules["category"], json!("browsing"));
    for (id, category) in [("settings-browsing", "browsing"), ("settings-brief", "brief")] {
        let found = c["list"].as_array().unwrap().iter().find(|x| x["id"] == id).unwrap();
        assert_eq!(found["category"], json!(category), "{id}");
    }
    // Nothing in front: none named.
    let v: Value = serde_json::from_str(&format!("{{{}}}", super::text(&s, Some(1), &[]))).unwrap();
    assert_eq!((v["commands"]["item"].clone(), v["commands"]["row"].clone()), (Value::Null, Value::Null));
}

/// The commands the page's tests draw (tests/fixtures/commands.json): this library's, window 1 with `t-a` in front
/// (row 7, playing), as the state says them. `MARGIN_WRITE_FIXTURES=1` writes it again.
#[test]
fn the_shared_fixture_is_the_cores() {
    let s = library();
    let mut r = row("t-a", 7, true);
    r.audible = true;
    let k = s.kept.get("t-a").unwrap().clone();
    let v: Value = serde_json::from_str(&format!("{{{}}}", text(&s, Some(1), &[(&r, &k)]))).unwrap();
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../tests/fixtures/commands.json");
    if std::env::var("MARGIN_WRITE_FIXTURES").as_deref() == Ok("1") {
        std::fs::write(&path, format!("{}\n", serde_json::to_string_pretty(&v["commands"]).unwrap())).unwrap();
    }
    let fixture: Value =
        serde_json::from_str(&std::fs::read_to_string(&path).expect("the shared fixture")).expect("its JSON");
    assert_eq!(fixture, v["commands"], "tests/fixtures/commands.json is what the core says (MARGIN_WRITE_FIXTURES=1)");
}

/// New Window: a Margin window of its own, as ⌘N (its key's command `new-window`), where the platform can open one
/// (the Mac); greyed where it can't (Windows: one Margin window yet), nothing to run.
#[test]
fn new_window_where_the_platform_opens_one() {
    let s = library();
    let mac = find(&seen(&s, None), "new-window").clone();
    assert_eq!(
        (mac.on, mac.run.clone(), mac.key.as_deref()),
        (true, vec![("window.new", Value::Null)], Some("new-window"))
    );
    assert_eq!(mac.words, ["new window", "open new window", "window", "new margin window"]);
    let one = Platform { new_windows: false, page_alone: false, private_windows: false };
    let list = commands(&s, Window { id: Some(1), front: None, rows: &[], platform: one });
    assert!(!on(&list, "private-window"));
    let close = find(&seen(&s, None), "close-window").clone();
    assert_eq!((close.on, close.run), (true, vec![("window.close", Value::Null)]));
    assert!(!find(&list, "close-window").on);
    let win = find(&list, "new-window");
    assert_eq!((win.on, win.run.is_empty()), (false, true));
    let text: Value = serde_json::from_str(&format!("{{{}}}", text_for(&s, Some(1), &[], one))).unwrap();
    let said = text["commands"]["list"].as_array().unwrap().iter().find(|c| c["id"] == "new-window").cloned().unwrap();
    assert_eq!((said["on"].clone(), said["run"].clone()), (json!(false), json!([])));
    // Where the window can be in full screen its row is called that, and found by the same words.
    let title = |c: &Command| (c.title.clone(), c.words.first().cloned(), c.run.clone());
    let run = vec![("window.fullscreen", Value::Null)];
    let at = |s: &str, w: &str| (vec![Part::Text(s.into())], Some(w.into()), run.clone());
    assert_eq!(title(find(&seen(&s, None), "full-page")), at("Full Page", "full page"));
    assert_eq!(title(find(&list, "full-page")), at("Full Screen", "full screen"));
    assert!(find(&list, "full-page").words.contains(&"full page".into()));
}
