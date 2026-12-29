use super::*;
use crate::chat::testing::facts;
use serde_json::json;

fn steps(wish: &str) -> Option<Value> {
    understood(wish, &facts()).map(|s| Value::Array(s.into_iter().map(Value::Object).collect()))
}

/// Facts with every field and value a small change has.
fn whole() -> Facts {
    let mut fields: Vec<(&str, Vec<&str>)> = Vec::new();
    for s in SMALL {
        for (field, to) in s.fields {
            let at = fields.iter().position(|f| f.0 == *field).unwrap_or_else(|| {
                fields.push((field, vec![]));
                fields.len() - 1
            });
            if let To::Is(word) = to {
                fields[at].1.push(word);
            }
        }
    }
    let rows: Vec<Value> = fields
        .iter()
        .map(|(id, values)| json!({ "id": id, "kind": "field", "form": "steps", "values": values }))
        .collect();
    Facts::from_json(json!({ "lines": rows }).as_object().unwrap())
}

#[test]
fn every_small_change_is_understood_by_each_of_its_names() {
    let facts = whole();
    let mut names: Vec<&str> = Vec::new();
    for s in SMALL {
        for name in std::iter::once(&s.name).chain(s.also) {
            assert_eq!(understood(name, &facts), Some(vec![s.step()]), "{name}");
            assert_eq!(understood(&format!("Make it {name}, please."), &facts), Some(vec![s.step()]), "{name}");
            names.push(name);
        }
        for word in ["CSS", "px", "sidebar's"] {
            assert!(!s.name.contains(word));
        }
    }
    let n = names.len();
    names.sort_unstable();
    names.dedup();
    assert_eq!(names.len(), n, "no name twice");
}

#[test]
fn wishes_as_people_write_them() {
    let rows = json!([{ "do": "change_theme", "rows": 1 }]);
    for wish in [
        "bigger rows",
        "Bigger rows!",
        "make the rows bigger",
        "can you make the rows a bit bigger please",
        "I want bigger rows",
    ] {
        assert_eq!(steps(wish), Some(rows.clone()), "{wish}");
    }
    assert_eq!(steps("warmer and larger text"), Some(json!([{ "do": "change_theme", "warmth": 1, "text": 1 }])));
    assert_eq!(steps("Undo that"), Some(json!([{ "do": "undo" }])));
    assert_eq!(steps("back to the original"), Some(json!([{ "do": "take_back", "changes": ["all"] }])));
}

#[test]
fn a_word_more_goes_to_the_ai() {
    for wish in [
        "bigger rows in the archive",
        "bigger",
        "undo the last three",
        "close bigger rows",
        "warmer and cooler",
        "why is the text larger?",
        "make it like a rainy evening",
        "",
        "   ",
    ] {
        assert_eq!(steps(wish), None, "{wish}");
    }
    // (This version's themes have no stripes.)
    assert_eq!(steps("stripes"), None);
}
