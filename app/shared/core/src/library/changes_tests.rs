// The list of changes: the rules on rows alone (ten thousand random lists), then over a library on disk: a save cut short
// between two files, an older Margin's change, a newer one's rows, the limits, the first start; by hand, by asking and
// Margin's undo meeting the same rows. The themes' fields are the fixture's (fields.rs).

use std::cell::Cell;
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use super::super::actions::Env;
use super::super::fields;
use super::super::object::{Library, LibraryHost, Performed};
use super::super::vectors::AsciiCollation;
use super::*;
use crate::data::library::LibraryStore;
use crate::data::store::DataStore;
use crate::data::testing::temp;
use crate::session::app_settings::{self, THEME_SETTINGS};

pub(crate) const NOW: f64 = 1_798_000_000_000.0;
const MINUTE: f64 = 60_000.0;

/// A library in a folder, a clock that's set by hand, and how often it was told of a change.
pub(crate) struct World {
    pub lib: Library,
    pub now: Rc<Cell<f64>>,
    pub told: Rc<Cell<usize>>,
    root: PathBuf,
    _dir: Option<tempfile::TempDir>,
}

struct Host(Rc<Cell<f64>>, Rc<Cell<usize>>);

impl LibraryHost for Host {
    fn env(&self) -> Env {
        Env { now: self.0.get(), ids: Vec::new() }
    }
    fn now(&self) -> f64 {
        self.0.get()
    }
    fn changed(&self, _: &BTreeSet<String>) {
        self.1.set(self.1.get() + 1);
    }
}

impl World {
    pub fn at(root: &Path, now: f64) -> World {
        let clock = Rc::new(Cell::new(now));
        let told = Rc::new(Cell::new(0));
        let mut store = DataStore::new(root).flat();
        let same = now;
        store.now = Box::new(move || same);
        let host = Box::new(Host(clock.clone(), told.clone()));
        let lib = Library::new(LibraryStore::new(store), host, Box::new(AsciiCollation::new()));
        World { lib, now: clock, told, root: root.into(), _dir: None }
    }

    /// Two spaces (the first without a theme, the second in Luna), a window on the first; the fields known.
    pub fn new() -> World {
        assert!(fields::set(fields::tests::FIXTURE));
        let dir = temp();
        let mut w = World::at(dir.path(), NOW);
        w._dir = Some(dir);
        let put = |c: &str, id: &str, value: Value| json!({ "collection": c, "id": id, "value": value });
        w.lib.apply(
            &[
                put("spaces", "a", json!({ "name": "Home", "order": 0 })),
                put("spaces", "b", json!({ "name": "Work", "order": 1, "theme": "luna" })),
                put("windows", "1", json!({ "spaceId": "a" })),
            ],
            NOW - 1000.0,
        );
        w
    }

    /// Margin quit and opened again over the same files.
    pub fn again(&self) -> World {
        self.lib.flush();
        World::at(&self.root, self.now.get())
    }

    pub fn later(&self, ms: f64) {
        self.now.set(self.now.get() + ms);
    }

    pub fn hand(&self, theme: &str, patch: Value) -> bool {
        let payload = json!({ "themeId": theme, "patch": patch, "windowId": 1 });
        app_settings::perform(&self.lib, "updateThemeSettings", &payload, self.now.get())
    }

    pub fn set(&self, patch: Value) -> bool {
        let payload = json!({ "patch": patch, "windowId": 1 });
        app_settings::perform(&self.lib, "updateSettings", &payload, self.now.get())
    }

    pub fn try_ask(&self, name: &str, mut payload: Value) -> Performed {
        payload["windowId"] = 1.into();
        self.lib.perform(name, &payload)
    }

    pub fn ask(&self, name: &str, payload: Value) -> Value {
        let out = self.try_ask(name, payload);
        assert!(out.outcome.ok, "{name}: {out:?}");
        out.outcome.result
    }

    pub fn list(&self, theme: &str) -> Value {
        self.ask("theme.changes", json!({ "theme": theme }))
    }

    /// Its changes, newest first: the name, crossed out when it's off.
    pub fn names(&self, theme: &str) -> Vec<String> {
        let line = |c: &Value| format!("{}{}", if c["on"] == true { "" } else { "- " }, c["name"].as_str().unwrap());
        self.list(theme)["changes"].as_array().unwrap().iter().map(line).collect()
    }

    pub fn kept(&self, theme: &str) -> Value {
        self.lib.item(THEME_SETTINGS, theme).unwrap_or(Value::Null)
    }

    pub fn undo(&self) -> Value {
        self.lib.perform("undo", &json!({ "windowId": 1 })).outcome.result
    }

    /// What's kept for the theme is what its rows make of it.
    pub fn in_line(&self, theme: &str) {
        let t = fields::now().unwrap();
        let rows = rows_of(&self.lib.live(CHANGES), &format!("{THEME}{theme}"));
        let made = look(&t, &self.lib.base_of(theme), &rows);
        let kept = self.kept(theme).as_object().cloned().unwrap_or_default();
        let kept = kept.into_iter().filter(|(k, _)| t.by_key(&self.lib.base_of(theme), k).is_some()).collect();
        assert!(same_look(&made, &kept), "{theme}: {made:?} / {kept:?}");
    }
}

fn change(w: &World, parts: Value) -> String {
    w.later(2.0 * MINUTE);
    let said = w.ask("theme.change", json!({ "theme": "arcadia", "by": "asked", "parts": parts }));
    said["change"].as_str().unwrap_or_else(|| panic!("nothing changed: {said}")).to_owned()
}

// ---- the rules on rows ----------------------------------------------------------------------------------------------

/// Numbers that are the same at each run.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n.max(1) as u64) as usize
    }
}

const THEMES: [&str; 6] = ["arcadia", "luna", "macintosh", "linear", "dos", "blank"];

fn random_part(t: &Table, base: &str, d: &mut Dice) -> Part {
    let all = t.of(base);
    let f = &all[d.roll(all.len())];
    let mut p = match (f.kind, d.roll(3)) {
        (fields::Kind::Px | fields::Kind::Steps, 0) => {
            Part::to(&f.id, json!(f.min + d.roll((f.max - f.min) as usize + 1) as i64))
        }
        (fields::Kind::Color, 0) => Part::to(&f.id, json!(t.colors[d.roll(t.colors.len())])),
        (fields::Kind::Color, _) | (fields::Kind::Choice, 0) => {
            Part::to(&f.id, json!(f.values[d.roll(f.values.len())].value))
        }
        _ => Part::by(&f.id, [-2, -1, 1, 1, 2][d.roll(5)]),
    };
    // (A few that this version doesn't know.)
    if d.roll(20) == 0 {
        p.what = ["only.sparkle", "glow"][d.roll(2)].into();
    }
    p.on = d.roll(5) > 0;
    p
}

fn random_rows(t: &Table, base: &str, d: &mut Dice) -> Vec<Row> {
    let row = |(i, parts): (usize, Vec<Part>)| {
        let kind = if i == 0 && base == "blank" { json!("made") } else { json!("") };
        let value = json!({ "of": "theme:x", "by": "hand", "name": format!("{i}"), "kind": kind });
        Row { id: format!("e-{i:03}"), at: i as f64, parts, value: value.as_object().cloned().unwrap() }
    };
    let all: Vec<Vec<Part>> = (0..1 + d.roll(14))
        .map(|_| single(t, base, (0..1 + d.roll(4)).map(|_| random_part(t, base, d)).collect()))
        .collect();
    all.into_iter().filter(|parts| !parts.is_empty()).enumerate().map(row).collect()
}

#[test]
fn in_ten_thousand_random_lists_whats_switched_off_is_as_if_it_never_was() {
    let t = fields::read(fields::tests::FIXTURE).unwrap();
    let mut d = Dice(0x2545_f491_4f6c_dd1d);
    let (mut looks, mut steps) = (BTreeSet::new(), 0);
    for n in 0..10_000 {
        let base = THEMES[d.roll(THEMES.len())];
        let rows = random_rows(&t, base, &mut d);
        let before = look(&t, base, &rows);
        looks.insert(format!("{before:?}"));
        steps += rows.iter().flat_map(|r| &r.parts).filter(|p| p.on && p.by != 0).count();

        // Some rows and some single parts off.
        let mut off = rows.clone();
        let mut refs: Vec<String> = Vec::new();
        for r in &rows {
            if d.roll(3) == 0 {
                refs.push(if d.roll(2) == 0 { r.id.clone() } else { format!("{}/{}", r.id, r.parts[0].what) });
            }
        }
        let (gone, none) = turn(&mut off, &refs, None, false);
        assert!(none.is_empty());
        // The same rows without them, never made.
        let mut never = rows.clone();
        for r in &mut never {
            r.parts.retain(|p| !gone.contains(&format!("{}/{}", r.id, p.what)));
        }
        never.retain(|r| !r.parts.is_empty());
        assert_eq!(look(&t, base, &off), look(&t, base, &never), "{n}: {base} {refs:?} {rows:#?}");
        // Back on: just as it was.
        turn(&mut off, &gone, None, true);
        assert_eq!(off, rows, "{n}");

        // Tidied to a few: it looks the same, and the made look is still there by itself.
        let (mut few, max) = (rows.clone(), 1 + d.roll(6));
        tidy(&t, base, &mut few, max);
        assert!(few.len() <= max.max(2), "{n}: {} rows of {max}", few.len());
        assert!(same_look(&look(&t, base, &few), &before), "{n}: {base} to {max} {rows:#?} {few:#?}");
        assert_eq!(few.iter().filter(|r| r.is_made()).count(), rows.iter().filter(|r| r.is_made()).count());

        // Written and read: the same rows.
        let stored: Map<String, Value> = rows.iter().map(|r| (r.id.clone(), r.json())).collect();
        let read = rows_of(&stored, "theme:x");
        assert_eq!(look(&t, base, &read), before, "{n}");
        assert_eq!(read.len(), rows.len());
        for (a, b) in read.iter().zip(&rows) {
            assert_eq!((&a.id, &a.parts), (&b.id, &b.parts), "{n}: {base}");
        }
    }
    assert!(looks.len() > 5000 && steps > 5000, "lists that are really different: {} {steps}", looks.len());
}

#[test]
fn a_change_is_called_what_it_really_changed() {
    let t = fields::read(fields::tests::FIXTURE).unwrap();
    let name = |parts: &[Part]| name_of(&t, "arcadia", parts);
    let to = |what: &str, v: &str| Part::to(what, json!(v));
    assert_eq!(name(&[Part::by("strength", -1), Part::by("rows", 1)]), "Softer colors, bigger rows");
    assert_eq!(name(&[to("accent", "meadow")]), "Meadow buttons");
    assert_eq!(name(&[to("rows", "normal"), to("ground", "#aabbcc")]), "Row height: Normal, #AABBCC background");
    let four = [Part::by("warmth", 1), Part::by("rows", 1), Part::by("corners", 1), Part::by("text", 1)];
    assert_eq!(name(&four), "Warmer colors, bigger rows and 2 more");
    assert_eq!(name(&four[..3]), "Warmer colors, bigger rows, rounder corners");
    assert_eq!(name(&[Part::to("only.sparkle", json!("much"))]), "Sparkle");
    let long = "Buttons in the color of the space that is on the screen right now";
    let said = said_together(&[long.into(), long.into()]);
    assert!(said.encode_utf16().count() <= NAME_MAX && said.ends_with('\u{2026}'), "{said}");
}

// ---- over a library -------------------------------------------------------------------------------------------------

#[test]
fn an_option_changed_by_hand_is_a_row_and_the_settings_its_result_in_one_save() {
    let w = World::new();
    let rev = w.lib.stored_rev();
    assert!(w.hand("arcadia", json!({ "marginRows": "roomy", "sidebarWidth": 300 })));
    assert_eq!(w.kept("arcadia"), json!({ "marginRows": "roomy", "sidebarWidth": 300 }));
    assert_ne!(w.lib.stored_rev(), rev);
    let list = w.list("arcadia");
    assert_eq!(list["changes"].as_array().unwrap().len(), 1);
    let row = &list["changes"][0];
    assert_eq!((&row["name"], &row["by"], &row["on"]), (&json!("Bigger rows"), &json!("hand"), &json!(true)));
    assert_eq!(
        row["parts"],
        json!([{ "what": "rows", "to": "roomy", "on": true, "was": "normal", "name": "Bigger rows" }])
    );
    assert_eq!(list["fields"]["rows"], "roomy");
    assert_eq!(list["spaces"], json!([{ "id": "a", "name": "Home" }]), "the space without a theme of its own");
    assert_eq!((&list["original"], &list["base"]), (&json!(false), &json!("arcadia")));

    // The same value again, or one the option hasn't: nothing.
    let rev = w.lib.stored_rev();
    assert!(!w.hand("arcadia", json!({ "marginRows": "roomy" })));
    assert!(!w.hand("arcadia", json!({ "marginRows": "gigantic" })));
    assert_eq!(w.lib.stored_rev(), rev, "nothing written");
    // Its own value: no key is kept, so the theme's updates show.
    w.later(2.0 * MINUTE);
    assert!(w.hand("arcadia", json!({ "marginRows": null })));
    assert_eq!(w.kept("arcadia"), json!({ "sidebarWidth": 300 }));
    assert_eq!(w.names("arcadia"), ["Row height: Normal", "Bigger rows"]);
    // The width is where things are, not the look: no row.
    assert!(w.hand("arcadia", json!({ "sidebarWidth": 320 })));
    assert_eq!(w.names("arcadia").len(), 2);
}

#[test]
fn without_the_fields_the_options_are_kept_as_they_always_were() {
    let dir = temp();
    let w = World::at(dir.path(), NOW);
    assert!(fields::now().is_none());
    assert!(w.hand("arcadia", json!({ "marginRows": "roomy" })) && !app_settings::start(&w.lib));
    assert_eq!(w.kept("arcadia"), json!({ "marginRows": "roomy" }));
    assert!(w.lib.live(CHANGES).is_empty() && w.undo().is_null());
    assert!(!w.try_ask("theme.changes", json!({})).outcome.ok);
}

#[test]
fn a_dragged_slider_is_one_change_and_back_where_it_began_none() {
    let w = World::new();
    for px in [9, 12, 17, 20] {
        w.later(400.0);
        assert!(w.hand("arcadia", json!({ "marginGap": px })));
    }
    assert_eq!(w.names("arcadia"), ["Space around the page: 20"]);
    assert_eq!(w.list("arcadia")["changes"][0]["parts"][0]["was"], 8, "as it was before the drag");
    // Another thing in between, or a minute: a change of its own.
    assert!(w.hand("arcadia", json!({ "marginText": "large" })));
    assert!(w.hand("arcadia", json!({ "marginGap": 21 })));
    w.later(MINUTE + 1.0);
    assert!(w.hand("arcadia", json!({ "marginGap": 22 })));
    assert_eq!(w.names("arcadia").len(), 4);
    // To where it began, within the minute: as if it hadn't been touched.
    assert!(w.hand("arcadia", json!({ "marginGap": 21 })));
    assert_eq!(w.names("arcadia").len(), 3);
    assert_eq!(w.kept("arcadia")["marginGap"], 21);
    w.in_line("arcadia");
}

#[test]
fn the_same_way_the_same_row_by_hand_by_a_step_and_by_asking() {
    let same_parts = |w: &World| {
        let row = w.list("arcadia")["changes"][0].clone();
        let parts: Vec<Value> =
            row["parts"].as_array().unwrap().iter().map(|p| json!([p["what"], p["on"], p["was"], p["name"]])).collect();
        (row["name"].clone(), parts, w.kept("arcadia"))
    };
    let hand = World::new();
    assert!(hand.hand("arcadia", json!({ "marginRows": "roomy" })));
    let quick = World::new();
    quick.ask("theme.change", json!({ "parts": [{ "what": "rows", "by": 1 }] }));
    let asked = World::new();
    let said = asked.ask(
        "theme.change",
        json!({ "theme": "arcadia", "parts": [{ "what": "rows", "to": "roomy" }], "by": "asked", "wish": "  bigger\n rows ", "chat": "c-1:2" }),
    );
    assert_eq!(same_parts(&hand), same_parts(&quick));
    assert_eq!(same_parts(&hand), same_parts(&asked));
    assert_eq!((&said["name"], &said["theme"]), (&json!("Bigger rows"), &json!("arcadia")));
    assert_eq!(said["spaces"], json!([{ "id": "a", "name": "Home" }]));
    let row = asked.list("arcadia")["changes"][0].clone();
    assert_eq!((&row["by"], &row["wish"], &row["chat"]), (&json!("asked"), &json!("bigger rows"), &json!("c-1:2")));
}

#[test]
fn steps_of_the_same_wish_make_one_row_and_the_next_wish_its_own() {
    let w = World::new();
    let step = |chat: &str, what: &str| {
        w.ask("theme.change", json!({ "by": "asked", "chat": chat, "parts": [{ "what": what, "by": 1 }] }))["change"]
            .clone()
    };
    let first = step("c-1:2", "warmth");
    assert_eq!(step("c-1:2", "rows"), first);
    assert_eq!(step("c-1:2", "warmth"), first);
    assert_eq!(w.names("arcadia").len(), 1);
    assert_eq!(w.kept("arcadia"), json!({ "marginWarmth": 2, "marginRows": "roomy" }));
    assert_ne!(step("c-1:3", "text"), first);
    assert_eq!(w.names("arcadia").len(), 2);
    w.undo();
    w.undo();
    assert_eq!(w.kept("arcadia"), Value::Null);
    assert!(w.undo().is_null());
}

#[test]
fn two_steps_the_first_taken_back_leave_one() {
    let w = World::new();
    let first = change(&w, json!([{ "what": "warmth", "by": 1 }]));
    let second = change(&w, json!([{ "what": "warmth", "by": 1 }, { "what": "rows", "by": 1 }]));
    assert_eq!(w.kept("arcadia"), json!({ "marginWarmth": 2, "marginRows": "roomy" }));
    // A look ahead changes nothing.
    let ahead = w.ask("theme.look", json!({ "theme": "arcadia", "without": [first] }));
    assert_eq!(ahead["values"], json!({ "marginWarmth": 1, "marginRows": "roomy" }));
    assert_eq!(w.ask("theme.look", json!({ "only": [first] }))["values"], json!({ "marginWarmth": 1 }));
    assert_eq!(w.ask("theme.look", json!({ "only": [] }))["values"], json!({}));
    assert_eq!(w.kept("arcadia")["marginWarmth"], 2);

    let said = w.ask("theme.turn", json!({ "rows": [first], "on": false }));
    assert_eq!((&said["name"], &said["off"]), (&json!("Warmer colors"), &json!(1)));
    assert_eq!(w.kept("arcadia"), json!({ "marginWarmth": 1, "marginRows": "roomy" }));
    // "Take back the bigger rows but keep the colors."
    w.ask("theme.turn", json!({ "rows": [second], "parts": ["rows"], "on": false }));
    assert_eq!(w.kept("arcadia"), json!({ "marginWarmth": 1 }));
    assert_eq!(w.names("arcadia"), ["Warmer colors, bigger rows", "- Warmer colors"], "a row is on while a part is");
    // Undone by its own id: just that part again.
    let turned = w.ask("theme.turn", json!({ "rows": [format!("{second}/warmth")], "on": false }));
    w.ask("theme.turn", json!({ "rows": [turned["change"]], "on": false }));
    assert_eq!(w.kept("arcadia"), json!({ "marginWarmth": 1 }));
    assert_eq!(
        w.ask("theme.turn", json!({ "rows": [first], "on": false })),
        json!({ "change": null, "same": true, "theme": "arcadia" })
    );
    assert!(!w.try_ask("theme.turn", json!({ "rows": ["e-nothing"], "on": false })).outcome.ok);
    w.in_line("arcadia");
}

#[test]
fn original_and_my_changes_back() {
    let w = World::new();
    let rows = change(&w, json!([{ "what": "rows", "to": "roomy" }]));
    let text = change(&w, json!([{ "what": "text", "to": "large" }]));
    let ground = change(&w, json!([{ "what": "ground", "to": "ivory" }, { "what": "gap", "to": 12 }]));
    w.ask("theme.turn", json!({ "rows": [text], "on": false }));
    let before = w.kept("arcadia");

    w.later(MINUTE);
    let said = w.ask("theme.back", json!({ "theme": "arcadia", "to": "original" }));
    assert_eq!((&said["name"], &said["off"]), (&json!("Original"), &json!(3)));
    assert_eq!(w.kept("arcadia"), Value::Null);
    let list = w.list("arcadia");
    assert_eq!(list["original"], true);
    assert_eq!(list["turns"].as_array().unwrap().len(), 1, "one line at the top, the single switch isn't one");
    assert_eq!((&list["turns"][0]["why"], &list["turns"][0]["back"]), (&json!("original"), &json!(3)));
    // "The original, but with the colors."
    w.ask("theme.turn", json!({ "rows": [ground], "parts": ["ground"], "on": true }));
    assert_eq!(w.kept("arcadia"), json!({ "marginGround": "ivory" }));
    // Put My Changes Back: the same ones and nothing else (the text was off before).
    w.ask("theme.turn", json!({ "rows": [said["change"]], "on": false }));
    assert_eq!(w.kept("arcadia"), before);
    assert_eq!(w.names("arcadia"), ["Ivory background, space around the page: 12", "- Larger text", "Bigger rows"]);
    assert_eq!(w.list("arcadia")["turns"], json!([]), "nothing left to put back: its line is gone");

    // Go Back to Here: all that's newer goes off, and comes back the same way.
    let back = w.ask("theme.back", json!({ "theme": "arcadia", "to": rows }));
    assert_eq!((&back["name"], w.kept("arcadia")), (&json!("Back to Bigger rows"), json!({ "marginRows": "roomy" })));
    w.ask("theme.turn", json!({ "rows": [back["change"]], "on": false }));
    assert_eq!(w.kept("arcadia"), before);
    assert_eq!(w.ask("theme.back", json!({ "theme": "arcadia", "to": ground }))["same"], true);
    assert!(!w.try_ask("theme.back", json!({ "theme": "arcadia", "to": "e-nothing" })).outcome.ok);
    w.in_line("arcadia");
}

#[test]
fn a_row_says_what_covers_it_and_what_the_space_hides() {
    let w = World::new();
    let first = change(&w, json!([{ "what": "accent", "to": "meadow" }, { "what": "ground", "to": "ivory" }]));
    let second = change(&w, json!([{ "what": "accent", "to": "rust" }]));
    let list = w.list("arcadia");
    let old = &list["changes"][1];
    assert_eq!(old["parts"][0]["covered"], json!({ "row": second, "name": "Rust buttons" }));
    assert!(old["parts"][1].get("covered").is_none() && old.get("covered").is_none(), "a part of it still shows");
    // Switched off and on under the other: nothing looks different, and it says so.
    let said = w.ask("theme.turn", json!({ "rows": [format!("{first}/accent")], "on": false }));
    assert_eq!((said["same"].clone(), said["change"].is_string()), (json!(true), true));
    // A space's own background lies over the theme's.
    let own = json!({ "name": "Home", "order": 0, "background": { "colors": ["#aa3355"] } });
    w.lib.apply(&[json!({ "collection": "spaces", "id": "a", "value": own })], w.now.get());
    let hides = w.lib.state().spaces[0].background.is_some();
    assert_eq!(w.list("arcadia")["changes"][1]["parts"][1].get("behind").is_some(), hides);
    assert!(hides, "the space has one");
    // A step on top doesn't cover what it goes on from.
    let warm = change(&w, json!([{ "what": "warmth", "to": 1 }]));
    change(&w, json!([{ "what": "warmth", "by": 1 }]));
    let list = w.list("arcadia");
    let row = list["changes"].as_array().unwrap().iter().find(|c| c["id"] == *warm).unwrap();
    assert!(row.get("covered").is_none());
}

#[test]
fn whats_asked_for_and_not_in_the_theme_is_left_out_and_said() {
    let w = World::new();
    let parts = json!([{ "what": "ground", "to": "ivory" }, { "what": "warmth", "by": 1 }, { "what": "rows", "to": "tall" }, { "what": "accent", "by": 1 }, 7]);
    let said = w.ask("theme.change", json!({ "theme": "luna", "parts": parts, "by": "asked" }));
    assert_eq!(said["left"], json!(["ground", "rows", "accent"]), "Luna has no ground of its own to change");
    assert_eq!(w.kept("luna"), json!({ "marginWarmth": 1 }));
    assert_eq!(said["spaces"], json!([{ "id": "b", "name": "Work" }]));
    assert!(
        !w.try_ask("theme.change", json!({ "theme": "luna", "parts": [{ "what": "ground", "to": "ivory" }] }))
            .outcome
            .ok
    );
    for theme in [json!("made-nothing1"), json!("../x"), json!(7)] {
        assert!(
            !w.try_ask("theme.change", json!({ "theme": theme, "parts": [{ "what": "warmth", "by": 1 }] })).outcome.ok,
            "{theme}"
        );
    }
}

#[test]
fn margins_undo_meets_the_same_rows() {
    let w = World::new();
    for px in [9, 14, 20] {
        w.later(300.0);
        w.hand("arcadia", json!({ "marginGap": px }));
    }
    let rows = change(&w, json!([{ "what": "rows", "by": 1 }]));
    w.later(2.0 * MINUTE);
    w.ask("theme.back", json!({ "theme": "arcadia", "to": "original" }));
    assert_eq!(w.kept("arcadia"), Value::Null);
    // Original taken back, then the rows, then the whole drag at once.
    assert!(w.undo()["id"].is_u64());
    assert_eq!(w.kept("arcadia"), json!({ "marginGap": 20, "marginRows": "roomy" }));
    w.undo();
    assert_eq!(
        w.names("arcadia"),
        ["- Bigger rows", "Space around the page: 20"],
        "off, not gone: the list can bring it back"
    );
    w.ask("theme.turn", json!({ "rows": [rows], "on": true }));
    w.undo();
    assert_eq!(w.kept("arcadia"), json!({ "marginGap": 20 }));
    w.undo();
    assert_eq!(w.kept("arcadia"), Value::Null);
    assert!(w.undo().is_null(), "nothing left to undo");
    // One switched off in the list meanwhile is passed over; the sidebar's width has no row and is undone all the same.
    w.later(2.0 * MINUTE);
    w.hand("arcadia", json!({ "sidebarWidth": 300 }));
    let row = change(&w, json!([{ "what": "text", "by": 1 }]));
    let all = w.lib.live(CHANGES);
    let mut off = all[&row].clone();
    off["parts"][0]["on"] = false.into();
    let mut mark = all["mark-arcadia"].clone();
    mark["is"] = json!({});
    let put = |c: &str, id: &str, value: &Value| json!({ "collection": c, "id": id, "value": value });
    let width = json!({ "sidebarWidth": 300 });
    let entries =
        [put(CHANGES, &row, &off), put(CHANGES, "mark-arcadia", &mark), put(THEME_SETTINGS, "arcadia", &width)];
    w.lib.apply(&entries, w.now.get());
    w.undo();
    assert_eq!(w.kept("arcadia"), Value::Null);
    w.in_line("arcadia");
}

#[test]
fn a_row_can_be_given_a_name_and_keeps_it() {
    let w = World::new();
    w.hand("arcadia", json!({ "marginGap": 12 }));
    let id = w.list("arcadia")["changes"][0]["id"].clone();
    w.ask("theme.name", json!({ "row": id, "name": "  More   air " }));
    w.hand("arcadia", json!({ "marginGap": 16 }));
    assert_eq!(w.names("arcadia"), ["Space around the page: 16", "More air"], "a named row isn't gone on with");
    w.undo();
    w.undo();
    assert_eq!(w.names("arcadia"), ["- Space around the page: 16", "Space around the page: 12"]);
    assert!(!w.try_ask("theme.name", json!({ "row": id, "name": " " })).outcome.ok);
    assert!(
        !w.try_ask("theme.name", json!({ "theme": "arcadia", "name": "Mine" })).outcome.ok,
        "a built-in has its own"
    );
}

// ---- what's on disk -------------------------------------------------------------------------------------------------

/// The files of one collection under a root.
fn files(root: &Path, name: &str) -> Vec<PathBuf> {
    let items = root.join("items");
    let all = fs::read_dir(items).unwrap().map(|e| e.unwrap().path());
    let mut out: Vec<PathBuf> = all
        .filter(|p| p.file_name().unwrap().to_string_lossy().trim_start_matches("x-").starts_with(&name[..5]))
        .collect();
    out.sort();
    assert!(!out.is_empty(), "{name}'s file");
    out
}

fn copied(from: &Path) -> tempfile::TempDir {
    let to = temp();
    fn copy(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for e in fs::read_dir(from).unwrap() {
            let p = e.unwrap().path();
            let there = to.join(p.file_name().unwrap());
            if p.is_dir() {
                copy(&p, &there);
            } else {
                fs::copy(&p, &there).unwrap();
            }
        }
    }
    copy(from, to.path());
    to
}

/// `collection`'s files as they were in `from`, put into `to`.
fn swapped(from: &Path, to: &Path, collection: &str) {
    for f in fs::read_dir(to.join("items")).unwrap().map(|e| e.unwrap().path()) {
        if f.file_name().unwrap().to_string_lossy().trim_start_matches("x-").starts_with(&collection[..5]) {
            fs::remove_file(f).unwrap();
        }
    }
    for f in files(from, collection) {
        fs::copy(&f, to.join("items").join(f.file_name().unwrap())).unwrap();
    }
}

#[test]
fn a_save_cut_short_between_the_two_files_is_put_right_at_the_next_start() {
    let w = World::new();
    change(&w, json!([{ "what": "rows", "by": 1 }]));
    w.lib.flush();
    let old = copied(&w.root);
    let was = w.kept("arcadia");
    change(&w, json!([{ "what": "warmth", "by": 1 }]));
    w.lib.flush();
    let new = copied(&w.root);
    let now = w.kept("arcadia");
    assert_ne!(was, now);

    // The list written, the settings not yet: the list wins.
    let cut = copied(new.path());
    swapped(old.path(), cut.path(), THEME_SETTINGS);
    let again = World::at(cut.path(), w.now.get() + MINUTE);
    assert_eq!(again.kept("arcadia"), was);
    assert!(app_settings::start(&again.lib));
    assert_eq!((again.kept("arcadia"), again.names("arcadia").len()), (now.clone(), 2));
    assert!(again.told.get() > 0, "Margin's windows draw it");
    assert!(!app_settings::start(&again.lib), "once");

    // The settings written, the list's file broken and its copy read: nothing looks different, and it's in the list.
    let cut = copied(new.path());
    swapped(old.path(), cut.path(), CHANGES);
    let again = World::at(cut.path(), w.now.get() + MINUTE);
    app_settings::start(&again.lib);
    assert_eq!(
        (again.kept("arcadia"), again.names("arcadia")),
        (now.clone(), vec!["Warmer colors".into(), "Bigger rows".to_owned()])
    );

    // Both copies of the list broken: the look is there, as one row.
    let cut = copied(new.path());
    for f in files(cut.path(), CHANGES) {
        fs::write(f, b"{ half a fi").unwrap();
    }
    let again = World::at(cut.path(), w.now.get() + MINUTE);
    app_settings::start(&again.lib);
    assert_eq!((again.kept("arcadia"), again.names("arcadia")), (now, vec![BEFORE.to_owned()]));
}

#[test]
fn what_was_changed_before_there_was_a_list_is_its_first_row_and_nothing_looks_different() {
    let w = World::new();
    let old = json!({ "marginRows": "roomy", "marginScheme": "dark", "marginGap": 14, "sidebarWidth": 300, "marginText": "huge" });
    w.lib.apply(
        &[
            json!({ "collection": THEME_SETTINGS, "id": "arcadia", "value": old }),
            json!({ "collection": THEME_SETTINGS, "id": "someones-own", "value": { "sparkle": "much", "marginRows": "roomy" } }),
            json!({ "collection": THEME_SETTINGS, "id": "luna", "value": { "sidebarWidth": 200 } }),
        ],
        NOW - 5000.0,
    );
    let w = w.again();
    assert!(app_settings::start(&w.lib));
    assert_eq!(w.kept("arcadia"), old, "just as it was, a value nobody knows too");
    assert_eq!(
        (w.names("arcadia"), w.names("someones-own"), w.names("luna").len()),
        (vec![BEFORE.into()], vec![BEFORE.to_owned()], 0)
    );
    let row = w.list("arcadia")["changes"][0].clone();
    assert_eq!(
        (&row["kind"], &row["at"], row["parts"].as_array().unwrap().len()),
        (&json!("start"), &json!(NOW as i64 - 5000), 4)
    );
    assert!(!app_settings::start(&w.lib), "once");
    // It's switched off like any other.
    w.ask("theme.turn", json!({ "rows": [row["id"]], "on": false }));
    assert_eq!(w.kept("arcadia"), json!({ "sidebarWidth": 300 }));
    assert_eq!(w.kept("someones-own"), json!({ "sparkle": "much", "marginRows": "roomy" }));
}

#[test]
fn an_older_margins_change_is_taken_into_the_list() {
    let w = World::new();
    change(&w, json!([{ "what": "rows", "by": 1 }, { "what": "gap", "to": 12 }]));
    // An older Margin keeps the list it doesn't know, and changes the settings alone.
    w.later(86_400_000.0);
    let theirs = json!({ "marginGap": 20, "marginText": "large", "sidebarWidth": 310 });
    w.lib.apply(&[json!({ "collection": THEME_SETTINGS, "id": "arcadia", "value": theirs })], w.now.get());
    w.later(86_400_000.0);
    let w = w.again();
    app_settings::start(&w.lib);
    assert_eq!(w.kept("arcadia"), theirs, "nothing looks different");
    let names = w.names("arcadia");
    assert_eq!(names.len(), 2, "{names:?}");
    w.in_line("arcadia");
    // Reset to its own there: that's a change too.
    w.later(1000.0);
    w.lib.apply(&[json!({ "collection": THEME_SETTINGS, "id": "arcadia", "deleted": true })], w.now.get());
    let w = w.again();
    app_settings::start(&w.lib);
    assert_eq!((w.kept("arcadia"), w.names("arcadia").len()), (Value::Null, 3));
    // The width alone, dragged after the last change: not the list's, nothing to take in.
    w.later(1000.0);
    w.hand("arcadia", json!({ "sidebarWidth": 280 }));
    assert!(!app_settings::start(&w.again().lib));
}

#[test]
fn a_themes_update_shows_under_the_changes() {
    let w = World::new();
    change(&w, json!([{ "what": "gap", "by": 1 }, { "what": "rows", "by": 1 }]));
    w.later(1000.0);
    w.hand("arcadia", json!({ "sidebarWidth": 280 }));
    assert_eq!(w.kept("arcadia")["marginGap"], 12);
    // Arcadia's own space is 10 in the next version, and it has no rows to choose.
    let mut file: Value = serde_json::from_slice(fields::tests::FIXTURE).unwrap();
    let theme = &mut file["themeFields"]["themes"]["arcadia"]["fields"];
    theme["gap"]["own"] = 10.into();
    let rows = theme.as_object_mut().unwrap().shift_remove("rows").unwrap();
    assert!(fields::set(file.to_string().as_bytes()));
    let w = w.again();
    app_settings::start(&w.lib);
    assert_eq!(w.kept("arcadia")["marginGap"], 14, "a step goes on from the theme's new one");
    assert_eq!(w.names("arcadia").len(), 1, "nobody changed anything: no row more");
    let part = w.list("arcadia")["changes"][0]["parts"][1].clone();
    assert_eq!((&part["gone"], &part["on"]), (&json!(true), &json!(true)), "it stays, and does nothing");
    // And back in the version after.
    file["themeFields"]["themes"]["arcadia"]["fields"]["rows"] = rows;
    assert!(fields::set(file.to_string().as_bytes()));
    let w = w.again();
    app_settings::start(&w.lib);
    assert_eq!(w.kept("arcadia")["marginRows"], "roomy");
}

#[test]
fn a_newer_margins_rows_are_left_as_they_are() {
    let w = World::new();
    let theirs = json!({
        "of": "theme:arcadia", "at": NOW as i64 - 100, "by": "asked", "name": "Newer", "kind": "season", "flag": [1, 2],
        "parts": [{ "what": "rows", "to": "gigantic", "on": true, "ease": "slow" }, { "blend": 3 }, { "what": "glow", "by": 2, "on": true }],
    });
    let other = json!({ "of": "page:example", "at": 1, "parts": [{ "what": "ink", "to": "blue", "on": true }] });
    w.lib.apply(
        &[
            json!({ "collection": CHANGES, "id": "e-newer", "value": theirs }),
            json!({ "collection": CHANGES, "id": "e-other", "value": other }),
            json!({ "collection": THEME_SETTINGS, "id": "arcadia", "value": { "marginRows": "gigantic" } }),
        ],
        NOW - 100.0,
    );
    let w = w.again();
    app_settings::start(&w.lib);
    w.hand("arcadia", json!({ "marginText": "large" }));
    assert_eq!(w.kept("arcadia"), json!({ "marginRows": "gigantic", "marginText": "large" }), "its value waits for it");
    assert_eq!(w.lib.item(CHANGES, "e-newer"), Some(theirs.clone()));
    // Switched off and on: only that is changed in it.
    w.ask("theme.turn", json!({ "rows": ["e-newer"], "on": false }));
    assert_eq!(w.kept("arcadia"), json!({ "marginText": "large" }));
    w.ask("theme.turn", json!({ "rows": ["e-newer"], "on": true }));
    assert_eq!(w.lib.item(CHANGES, "e-newer"), Some(theirs));
    assert_eq!(w.lib.item(CHANGES, "e-other"), Some(other));
}

#[test]
fn two_hundred_and_one_rows_and_what_goes() {
    let w = World::new();
    let mut ids = Vec::new();
    for n in 0..ROWS_MAX {
        ids.push(change(
            &w,
            json!([{ "what": "gap", "to": 9 + n % 2 }, { "what": "warmth", "to": (n % 3) as i64 - 1 }]),
        ));
    }
    w.ask("theme.turn", json!({ "rows": [ids[3], ids[5]], "on": false }));
    let before = w.kept("arcadia");
    let count = |w: &World| w.names("arcadia").len();
    assert_eq!(count(&w), ROWS_MAX);
    // The oldest that's off goes, then the other, then the two oldest are put together.
    let last = change(&w, json!([{ "what": "text", "by": 1 }]));
    assert!(w.lib.item(CHANGES, &ids[3]).is_none() && w.lib.item(CHANGES, &ids[5]).is_some());
    w.ask("theme.turn", json!({ "rows": [last], "on": false }));
    assert_eq!(w.kept("arcadia"), before);
    change(&w, json!([{ "what": "tiles", "by": 1 }]));
    assert!(w.lib.item(CHANGES, &ids[5]).is_none());
    change(&w, json!([{ "what": "corners", "by": 1 }]));
    change(&w, json!([{ "what": "shadow", "by": -1 }]));
    let names = w.names("arcadia");
    assert_eq!((names.len(), names.last().unwrap().as_str()), (ROWS_MAX, EARLIER));
    let mut then = before;
    (then["marginTiles"], then["marginCorners"], then["marginShadow"]) = ("large".into(), "more".into(), "soft".into());
    assert_eq!(w.kept("arcadia"), then, "what's in force is never changed by tidying up");
    w.in_line("arcadia");
    // Original with a full list: all of them come back.
    let original = w.ask("theme.back", json!({ "to": "original" }));
    assert_eq!(w.kept("arcadia"), Value::Null);
    w.ask("theme.turn", json!({ "rows": [original["change"]], "on": false }));
    assert_eq!(w.kept("arcadia"), then);
}

#[test]
fn sixty_themes_with_changes_each_keep_their_own_and_two_thousand_rows_in_all() {
    let w = World::new();
    let theme = |n: usize| format!("theirs-{n:02}");
    let row = |n: usize, k: usize| {
        let value = json!({ "of": format!("theme:{}", theme(n)), "at": NOW - 1e6 + (n * 100 + k) as f64, "by": "hand", "name": "x",
            "parts": [{ "what": "gap", "to": 1 + k % 20, "on": true }] });
        json!({ "collection": CHANGES, "id": format!("e-{n:02}-{k:03}"), "value": value })
    };
    let rows: Vec<Value> =
        (0..60).flat_map(|n| (0..ALL_MAX / 60 + 1).map(move |k| (n, k))).map(|(n, k)| row(n, k)).collect();
    assert!(rows.len() > ALL_MAX);
    w.lib.apply(&rows, NOW - 1000.0);
    let began = std::time::Instant::now();
    app_settings::start(&w.lib);
    eprintln!("a start with {} rows of 60 themes: {:?}", rows.len(), began.elapsed());
    let kept: Vec<Value> = (0..60).map(|n| w.kept(&theme(n))).collect();
    assert!(kept.iter().all(|k| *k == json!({ "marginGap": 14 })), "{kept:?}");
    let rows = |w: &World| w.lib.live(CHANGES).values().filter(|v| !is_mark(v)).count();
    assert!(rows(&w) <= ALL_MAX, "{}", rows(&w));
    let began = std::time::Instant::now();
    for px in 0..20 {
        w.later(16.0);
        assert!(w.hand("arcadia", json!({ "marginGap": 1 + px % 7 })));
    }
    eprintln!("a slider's step beside {} rows: {:?}", rows(&w), began.elapsed() / 20);
    assert!(rows(&w) <= ALL_MAX);
    assert_eq!((0..60).map(|n| w.kept(&theme(n))).collect::<Vec<_>>(), kept, "no theme's look is another's price");
}

#[test]
fn six_hundred_changes_at_random_and_the_settings_are_always_what_the_list_makes() {
    let w = World::new();
    let t = fields::now().unwrap();
    let mut d = Dice(77);
    for n in 0..600 {
        w.later([500.0, 70_000.0][d.roll(2)]);
        let base = ["arcadia", "luna"][d.roll(2)];
        let ids: Vec<String> =
            rows_of(&w.lib.live(CHANGES), &format!("{THEME}{base}")).iter().map(|r| r.id.clone()).collect();
        let told = w.told.get();
        match d.roll(8) {
            0..=2 => {
                let p = random_part(&t, base, &mut d);
                let to =
                    p.to.clone().unwrap_or_else(|| t.field(base, &p.what).map_or(json!("x"), |f| f.step(None, p.by)));
                w.hand(base, json!({ t.key(base, &p.what): to }));
            }
            3 | 4 => {
                let parts: Vec<Value> = (0..2).map(|_| random_part(&t, base, &mut d).json()).collect();
                drop(w.try_ask("theme.change", json!({ "theme": base, "parts": parts, "by": "asked" })));
                assert!(w.told.get() <= told + 1, "one save, told once");
            }
            5 | 6 if !ids.is_empty() => {
                drop(w.ask("theme.turn", json!({ "rows": [ids[d.roll(ids.len())]], "on": d.roll(2) == 0 })));
                assert!(w.told.get() <= told + 1, "one save, told once");
            }
            7 if d.roll(6) == 0 => drop(w.ask("theme.back", json!({ "theme": base, "to": "original" }))),
            _ => drop(w.undo()),
        }
        if n % 10 == 0 {
            w.in_line("arcadia");
            w.in_line("luna");
        }
    }
    let kept = (w.kept("arcadia"), w.kept("luna"));
    let w = w.again();
    app_settings::start(&w.lib);
    assert_eq!((w.kept("arcadia"), w.kept("luna")), kept);
}

// ---- settings -------------------------------------------------------------------------------------------------------

#[test]
fn a_setting_has_its_row_and_goes_back_if_nobody_changed_it_since() {
    let w = World::new();
    let list = |w: &World| w.ask("theme.changes", json!({ "of": "settings" }))["changes"].clone();
    let line = |c: &Value| (c["name"].as_str().unwrap().to_owned(), c["on"] == true);
    assert!(w.set(json!({ "sidebarSide": "right" })));
    assert!(w.set(json!({ "somethingElse": 3, "sidebarPinnedOpen": true })));
    assert_eq!(list(&w).as_array().unwrap().len(), 1, "what Settings hasn't has no row by hand");
    assert_eq!(line(&list(&w)[0]), ("Sidebar side: Right".into(), true));
    w.later(2.0 * MINUTE);
    let payload =
        json!({ "patch": { "archiveAfter": 24, "newTabHint": false }, "by": "asked", "wish": "keep tabs longer" });
    assert!(app_settings::perform(&w.lib, "updateSettings", &payload, w.now.get()));
    let asked = list(&w)[0].clone();
    assert_eq!(asked["name"], "Archive tabs after: 24 hours, hint in a new tab: Off");
    assert_eq!(asked["wish"], "keep tabs longer");
    // One of the two changed since: only the other goes back.
    w.later(2.0 * MINUTE);
    assert!(w.set(json!({ "archiveAfter": 12 })));
    w.ask("theme.turn", json!({ "rows": [asked["id"]], "on": false }));
    let kept = w.lib.live("settings");
    assert_eq!((kept.get("archiveAfter"), kept.get("newTabHint")), (Some(&json!(12)), None));
    // Asked to take it back: Ask sends the old value, and the row it came from is off.
    w.later(2.0 * MINUTE);
    let payload = json!({ "patch": { "archiveAfter": 24 }, "by": "asked" });
    assert!(app_settings::perform(&w.lib, "updateSettings", &payload, w.now.get()));
    assert_eq!((list(&w).as_array().unwrap().len(), line(&list(&w)[0]).1), (3, false), "no row about a row");
}

#[test]
fn a_card_undo_leaves_newer_settings_and_turns_off_only_its_own_parts() {
    let w = World::new();
    let patch = json!({ "archiveAfter": 24, "newTabHint": false });
    let sent = json!({ "patch": patch, "by": "asked", "chat": "c-1" });
    let back = json!({ "patch": { "archiveAfter": null, "newTabHint": null }, "after": patch, "chat": "c-1" });
    assert!(app_settings::perform(&w.lib, "updateSettings", &sent, w.now.get()));
    assert!(w.set(json!({ "archiveAfter": 12 })));
    assert!(w.set(json!({ "sidebarSide": "right" })));
    assert!(app_settings::perform(&w.lib, "updateSettings", &back, w.now.get()));
    assert_eq!(
        w.lib.live("settings"),
        json!({ "archiveAfter": 12, "sidebarSide": "right" }).as_object().unwrap().clone()
    );
    let list = w.ask("theme.changes", json!({ "of": "settings" }));
    let rows = list["changes"].as_array().unwrap();
    assert_eq!(rows.len(), 3);
    let parts = rows[2]["parts"].as_array().unwrap();
    assert!(parts.iter().any(|s| s["what"] == "newTabHint" && s["on"] == false));
    assert!(parts.iter().any(|s| s["what"] == "archiveAfter" && s["on"] == true));
    assert!(!app_settings::perform(&w.lib, "updateSettings", &back, w.now.get()));
    w.undo();
    assert_eq!(w.lib.item("settings", "newTabHint"), Some(json!(false)));
    assert_eq!(w.lib.item("settings", "archiveAfter"), Some(json!(12)));
}

#[test]
fn settings_and_margins_undo() {
    let w = World::new();
    w.set(json!({ "sidebarSide": "right" }));
    w.later(500.0);
    w.set(json!({ "sidebarSide": "left" }));
    w.later(500.0);
    w.set(json!({ "sidebarSide": "right" }));
    w.later(2.0 * MINUTE);
    w.set(json!({ "sharedSidebarWidth": 300 }));
    w.set(json!({ "sidebarPinnedOpen": true }));
    assert!(w.undo()["id"].is_u64());
    let kept = |w: &World, key: &str| w.lib.item("settings", key).unwrap_or(Value::Null);
    assert_eq!((kept(&w, "sharedSidebarWidth"), kept(&w, "sidebarPinnedOpen")), (Value::Null, json!(true)));
    w.undo();
    assert_ne!(kept(&w, "sidebarSide"), "right");
    while !w.undo().is_null() {}
    assert_eq!(kept(&w, "sidebarSide"), Value::Null);
}

#[test]
fn settings_rows_are_kept_a_month_and_a_hundred() {
    let w = World::new();
    let rows = |w: &World| rows_of(&w.lib.live(CHANGES), SETTINGS).len();
    for n in 0..110 {
        w.later(2.0 * MINUTE);
        assert!(w.set(json!({ "archiveAfter": 1 + n })));
    }
    assert_eq!(rows(&w), 100);
    w.later(31.0 * 86_400_000.0);
    w.set(json!({ "archiveAfter": 500 }));
    app_settings::start(&w.lib);
    assert_eq!(rows(&w), 1);
}

#[test]
fn whats_asked_of_the_list_goes_to_the_library() {
    let payload = json!({ "theme": "arcadia" }).as_object().cloned().unwrap();
    for name in NAMES {
        let to = asked(name, &payload, Some(3));
        assert_eq!(to, json!({ "route": "perform", "action": name, "payload": { "theme": "arcadia", "windowId": 3 } }));
    }
}

#[test]
fn undo_puts_back_exactly_the_settings_parts_turned_together() {
    let w = World::new();
    w.set(json!({ "archiveAfter": 24, "newTabHint": false }));
    w.set(json!({ "sidebarSide": "right" }));
    let list = || w.ask("theme.changes", json!({ "of": "settings" }))["changes"].clone();
    let (first, second) = (list()[1]["id"].clone(), list()[0]["id"].clone());
    w.ask("theme.turn", json!({ "rows": [first], "parts": ["newTabHint"], "on": false }));
    w.ask("theme.turn", json!({ "rows": [first, second], "on": false }));
    assert!(w.lib.live("settings").is_empty());
    w.undo();
    assert_eq!(
        w.lib.live("settings"),
        json!({ "archiveAfter": 24, "sidebarSide": "right" }).as_object().unwrap().clone()
    );
    assert_eq!(list()[1]["parts"].as_array().unwrap().iter().filter(|p| p["on"] == true).count(), 1);
    w.undo();
    assert_eq!(w.lib.item("settings", "newTabHint"), Some(json!(false)));
}

#[test]
fn undo_of_a_patch_with_both_options_and_width_is_one_change() {
    let w = World::new();
    w.hand("arcadia", json!({ "sidebarWidth": 250 }));
    w.hand("arcadia", json!({ "marginRows": "roomy", "sidebarWidth": 315 }));
    w.undo();
    assert_eq!(w.kept("arcadia"), json!({ "sidebarWidth": 250 }));
    assert_eq!(w.names("arcadia"), ["- Bigger rows"]);
    w.undo();
    assert!(w.kept("arcadia").is_null());
}

#[test]
fn a_covered_row_only_names_a_change_that_covers_every_part() {
    let w = World::new();
    change(&w, json!([{ "what": "accent", "to": "meadow" }, { "what": "ground", "to": "ivory" }]));
    change(&w, json!([{ "what": "accent", "to": "rust" }]));
    change(&w, json!([{ "what": "ground", "to": "ice" }]));
    let old = &w.list("arcadia")["changes"][2];
    assert!(old.get("covered").is_none());
    assert!(old["parts"].as_array().unwrap().iter().all(|p| p["covered"]["row"].is_string()));
}

#[test]
fn theme_drawings_are_named_rows_and_switch_independently_even_in_one_turn() {
    let w = World::new();
    let drawing = |name: &str, color: &str| {
        let text = json!({"part": "tab", "css": format!(".tab{{color:{color}}}"), "html": " ".repeat(300)});
        json!({"theme": "arcadia", "by": "asked", "chat": "chat:42", "name": name, "wish": "color my tabs",
            "parts": [{"what": "drawing", "to": text.to_string()}]})
    };
    let a = w.ask("theme.change", drawing("Red tabs", "red"));
    w.ask("theme.change", drawing("Blue tabs", "blue"));
    let w = w.again();
    assert_eq!(w.names("arcadia"), ["Blue tabs", "Red tabs"]);
    assert!(!w.list("arcadia").to_string().contains(".tab{"));
    assert_eq!(w.kept("arcadia").as_object().unwrap().len(), 2);
    w.ask("theme.turn", json!({"rows": [a["change"]], "on": false}));
    assert!(!w.kept("arcadia").to_string().contains("color:red"));
    assert!(w.kept("arcadia").to_string().contains("color:blue"));
    w.ask("theme.back", json!({"theme":"arcadia", "to":"original"}));
    assert!(w.kept("arcadia").is_null());
    w.undo();
    assert!(w.kept("arcadia").to_string().contains("color:blue"));
    assert!(!w.try_ask("theme.change", drawing("Too long", &"x".repeat(65536))).outcome.ok);
    assert!(!w.hand("arcadia", json!({"marginDrawing1798000000010":"arbitrary"})));
}

#[test]
fn theme_drawings_survive_the_made_theme_and_ignore_ordinary_field_support() {
    let w = World::new();
    let made = w.ask("theme.make", json!({"name":"Cut Paper","base":null,"values":{"ground":"slate"}}));
    let rounder = json!({"part":"tab","css":".tab{border-radius:8px}"}).to_string();
    // (Parts taken out, with nothing else: a whole change too.)
    let without = json!({"part":"spaces","remove":["spaces"],"wish":"hide the spaces buttons"}).to_string();
    let themes = ["luna", "macintosh", "dos", made["theme"].as_str().unwrap()];
    for (theme, text) in themes.iter().flat_map(|t| [(*t, &rounder), (*t, &without)]) {
        let ask = json!({"theme": theme, "by":"asked","name":"Round tabs","wish":"round the tabs",
            "parts":[{"what":"drawing","to":text}]});
        let row = w.ask("theme.change", ask);
        let list = w.list(theme);
        let part = &list["changes"][0]["parts"][0];
        assert!(part.get("gone").is_none());
        assert_eq!(part["to"], true);
        let values = w.kept(theme);
        assert!(values.as_object().unwrap().iter().any(|(k, v)| k.starts_with("marginDrawing") && v == text));
        w.ask("theme.turn", json!({"rows":[row["change"]],"on":false}));
        assert!(!w.kept(theme).to_string().contains("marginDrawing"));
    }
}
