//! The fixed questions through the real lookup, and scripted answers through the real chat. The same invented
//! library as the other turn tests, made afresh for each wish. No program is run and no account is needed.

use super::*;
use crate::chat::facts::{self, Facts, Kind};

fn wishes() -> Value {
    serde_json::from_str(include_str!("../../../../../tests/fixtures/wishes.json")).unwrap()
}

// Cargo alone has no built app. With the app built, read the file it actually hands over at startup.
fn built() -> Option<Facts> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../dist/app/facts.json");
    if !path.exists() {
        eprintln!("No built page. Build before testing the lookup against the fixed questions.");
        return None;
    }
    let bytes = std::fs::read(path).unwrap();
    let file: Value = serde_json::from_slice(&bytes).unwrap();
    if file["os"] == "windows" {
        return None; // The fixed questions are the Mac's.
    }
    Some(facts::read(&bytes).unwrap())
}

#[test]
fn questions_find_their_answer_in_the_built_app() {
    let Some(facts) = built() else { return };
    let wishes = wishes();
    let mut missed = vec![];
    for q in wishes["questions"].as_array().unwrap() {
        let ask = q["ask"].as_str().unwrap();
        let id = q["fact"].as_str().unwrap();
        let found: Vec<&str> =
            facts.find_now(ask, 5, &Object::new(), "arcadia").into_iter().map(|f| f.id.as_str()).collect();
        if !found.contains(&id) {
            missed.push(format!("{ask} needs {id}, got {found:?}"));
        }
        let fact = facts.all.iter().find(|f| f.id == id).expect(id);
        let mut s = Stage::ready();
        s.home.facts = facts.clone();
        s.send(ask);
        if s.questions() > 0 {
            let answer = if fact.kind == Kind::Setting { format!("See [{id}].") } else { fact.name.clone() };
            s.answer(&answer);
            assert!(s.last_text().contains(&fact.name), "{ask}: {}", s.last_text());
        }
    }
    assert!(missed.is_empty(), "{} misses:\n{}", missed.len(), missed.join("\n"));
}

#[test]
fn fixed_wishes_go_through_the_chat_and_can_be_taken_back() {
    let Some(facts) = built() else { return };
    let wishes = wishes();
    let mut failed = vec![];
    for row in wishes["themes"].as_array().unwrap().iter().chain(wishes["other"].as_array().unwrap()) {
        if steps::THEME_STEPS.contains(&row["step"]["do"].as_str().unwrap_or_default())
            && facts.of(Kind::Field).next().is_none()
        {
            continue;
        }
        // Report all the wishes that broke, even when an early one failed. Each gets a fresh library.
        if std::panic::catch_unwind(|| play(&facts, row, &wishes["other"][0])).is_err() {
            failed.push(row["ask"].as_str().unwrap());
        }
    }
    assert!(failed.is_empty(), "Check these wishes: {failed:?}");
}

// The invented library starts with sparse rows. The first edit writes out defaults too, and a
// collection that has been emptied still has a file. Compare all live values in the library's own
// format, including the settings and easels that are separate from the tab model.
fn snapshot(home: &Home) -> Object {
    let mut live = home.library.values();
    live.extend(crate::library::values::values_of(&home.library.state(), &home.library.live("imports")));
    live.retain(|_, v| v.as_object().is_none_or(|rows| !rows.is_empty()));
    live
}

fn play(facts: &Facts, row: &Value, first: &Value) {
    let ask = row["ask"].as_str().unwrap();
    let step = &row["step"];
    let kind = step["do"].as_str().unwrap_or_default();
    let edits = steps::THEME_STEPS.contains(&kind);
    let mut s = Stage::ready();
    s.home.facts = facts.clone();
    // The active page is already in front. Restoring a split also restores that selection.
    let front = s.home.world().front().unwrap().to_owned();
    let mut tab = s.home.library.item("tabs", &front).unwrap();
    tab["selected"] = true.into();
    s.home.library.apply(&[json!({ "collection": "tabs", "id": front, "value": tab })], 2.0);
    let before = snapshot(&s.home);
    if kind == "undo" {
        s.send(first["ask"].as_str().unwrap());
        if s.questions() > 0 {
            let change = &first["step"];
            s.answer(&format!("{{open}}\n{change}\n```"));
        }
        assert_ne!(snapshot(&s.home), before);
    }
    let questions = s.questions();
    s.send(ask);
    if s.questions() > questions {
        if let Some(raw) = step.as_object() {
            steps::check(raw, &s.m.ids, &s.home.world()).unwrap_or_else(|why| panic!("{ask}: {why}"));
            if kind == "offer" {
                s.answer(&format!("{{open}}\n{}\n```", json!({"do":"help","words":ask})));
            }
            s.answer(&format!("{{open}}\n{step}\n```"));
        } else {
            s.answer(row["reply"].as_str().unwrap());
            assert!(s.done.is_empty(), "words alone: {ask}");
        }
    }
    if kind == "draw_theme" {
        assert!(s.other.iter().any(|o| o["page"]["type"] == "ask.draw" && o["page"]["piece"]["part"] == step["part"]));
        assert_eq!(snapshot(&s.home), before);
        return;
    }
    if kind == "undo" {
        assert_eq!(snapshot(&s.home), before, "{ask}");
        return;
    }
    if matches!(kind, "delete" | "clear") || step["list"] == "downloads" || step["setting"] == "defaultBrowser" {
        assert_eq!(s.card("question")["state"], "open", "{ask}");
        assert!(s.done.is_empty(), "{ask}");
        s.press("question", "other".into());
    } else if matches!(kind, "help" | "find" | "read_page") {
        if kind == "read_page" {
            s.press("question", "main".into());
        }
        assert!(s.questions() > questions + 1, "{ask}: {:?}", s.cards);
        let result = s.asked();
        assert!(!result.contains("Not done.") && result.contains(kind), "{ask}: {result}");
        s.answer(row["reply"].as_str().unwrap_or("Here’s what I found."));
    }
    let action = match kind {
        "make_space" => Some("createSpace"),
        "change_space" if step.get("browser").is_some() => Some("setSpaceProfile"),
        "change_space" => Some("renameSpace"),
        "page" if step["what"] == "mute" => Some("muteTab"),
        "page" => Some("mediaControl"),
        "link_rule" => Some("addAirTrafficRule"),
        "site_look" => Some("updateSettings"),
        "split" => Some("createSplit"),
        "make_easel" => Some("easel.save"),
        _ => None,
    };
    if let Some(action) = action {
        assert!(s.did().contains(&action), "{ask} needs {action}, got {:?}", s.did());
    }
    if kind == "show" {
        assert!(s.other.iter().any(|o| o["page"]["type"] == "show"), "{ask}");
    }
    if kind == "ask" {
        assert_eq!(s.card("choice")["title"], step["question"], "{ask}");
    }
    if kind == "offer" {
        let card = s.card("feature");
        assert_eq!(card["fields"][0]["value"], step["title"]);
        assert_eq!(card["fields"][1]["value"], step["text"]);
        assert!(s.opened.is_empty());
    }
    if kind == "change_setting" && step["setting"] != "defaultBrowser" {
        let setting = facts.setting(step["setting"].as_str().unwrap()).unwrap();
        let to = setting.read(step["value"].as_str().unwrap()).unwrap();
        if setting.id == "pageToolbar" {
            assert_eq!(s.did(), ["updateThemeSettings"], "{ask}");
            assert_eq!(
                s.done[0].1["patch"],
                json!({ "marginToolbar": if to == json!(true) { "shown" } else { "hidden" } })
            );
        } else {
            assert_eq!(s.did(), ["updateSettings"], "{ask}");
            assert_eq!(s.done[0].1["patch"][&setting.id], to);
        }
    }
    if edits {
        let (request, payload) = &s.done[0];
        let make = kind == "make_theme";
        assert_eq!(request, if make { "theme.make" } else { "theme.change" }, "{ask}");
        for (key, value) in step.as_object().unwrap() {
            if matches!(key.as_str(), "do" | "name") {
                continue;
            }
            if make {
                assert_eq!(payload["values"][key], *value, "{ask}: {key}");
            } else {
                let parts = payload["parts"].as_array().unwrap();
                let part = parts.iter().find(|p| p["what"] == *key).expect(ask);
                assert_eq!(part[if value.is_number() { "by" } else { "to" }], *value, "{ask}: {key}");
            }
        }
    }
    if s.cards.iter().any(|c| c["kind"] == "done" && c["main"]["words"] == "Undo") {
        s.press("done", "main".into());
        if edits {
            let last = &s.done.last().unwrap().0;
            assert!(matches!(last.as_str(), "theme.turn" | "theme.delete"), "{ask}: {last}");
        }
    } else {
        assert!(!edits, "No Undo for {ask}: {:?}", s.cards);
    }
    let after = snapshot(&s.home);
    let changed: Vec<_> = before.keys().chain(after.keys()).filter(|k| before.get(*k) != after.get(*k)).collect();
    assert!(changed.is_empty(), "after {ask}: {changed:?}");
}
