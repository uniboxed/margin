// schema.rs: Margin's bounds kept out of what's sent and held here; the strict shape every backend takes; answers
// checked whole with the place they go wrong; JSON read from a fence only.

use serde_json::json;

use super::*;

fn story() -> Value {
    json!({
        "type": "object",
        "properties": {
            "headline": { "type": "string", "maxLength": 20 },
            "score": { "type": "number", "minimum": 0, "maximum": 1 },
            "kind": { "type": "string", "enum": ["pr", "mail"] },
            "note": { "type": ["string", "null"] },
            "sources": { "type": "array", "maxItems": 2, "items": { "type": "string" } }
        },
        "required": ["headline", "score", "kind", "note", "sources"],
        "additionalProperties": false
    })
}

#[test]
fn bounds_kept_out_of_what_is_sent() {
    let sent = sendable(&story());
    let text = sent.to_string();
    for k in ["maxLength", "maxItems", "minimum", "maximum"] {
        assert!(!text.contains(k), "{k} sent");
    }
    assert_eq!(sent["properties"]["kind"]["enum"], json!(["pr", "mail"]));
    assert_eq!(sent["additionalProperties"], json!(false));
    // A property named like a bound is a property, not a bound.
    let named = json!({ "type": "object", "properties": { "maxItems": { "type": "integer" } }, "required": ["maxItems"], "additionalProperties": false });
    assert_eq!(sendable(&named)["properties"]["maxItems"], json!({ "type": "integer" }));
}

#[test]
fn strict_shape() {
    assert_eq!(strict_ok(&story()), Ok(()));
    let mut open = story();
    open["additionalProperties"] = json!(true);
    assert!(strict_ok(&open).unwrap_err().contains("additionalProperties"));
    let mut optional = story();
    optional["required"] = json!(["headline"]);
    assert!(strict_ok(&optional).unwrap_err().contains("required"));
    let mut unknown = story();
    unknown["properties"]["headline"]["pattern"] = json!("^a");
    assert_eq!(strict_ok(&unknown).unwrap_err(), "headline: pattern isn't a keyword Margin sends");
    assert!(strict_ok(&json!({ "type": "array" })).is_err());
    assert!(strict_ok(&json!({ "type": ["string", "integer"] })).is_err());
}

#[test]
fn answers_checked_whole() {
    let good = json!({ "headline": "Ship it", "score": 0.5, "kind": "pr", "note": null, "sources": ["a"] });
    assert_eq!(check(&good, &story()), Ok(()));
    let wrong = |patch: Value| {
        let mut v = good.clone();
        for (k, x) in patch.as_object().unwrap() {
            v[k] = x.clone();
        }
        check(&v, &story()).unwrap_err()
    };
    assert_eq!(wrong(json!({ "headline": "x".repeat(21) })), "headline is longer than 20 characters");
    assert_eq!(wrong(json!({ "score": 1.5 })), "score is above 1");
    assert_eq!(wrong(json!({ "score": "high" })), "score is string, not number");
    assert_eq!(wrong(json!({ "kind": "slack" })), "kind isn't one of the values allowed");
    assert_eq!(wrong(json!({ "sources": ["a", "b", "c"] })), "sources has more than 2 items");
    assert_eq!(wrong(json!({ "sources": ["a", 2] })), "sources[1] is integer, not string");
    assert_eq!(wrong(json!({ "extra": 1 })), "the answer has a field Margin didn't ask for");
    let mut missing = good.clone();
    missing.as_object_mut().unwrap().remove("headline");
    assert_eq!(check(&missing, &story()).unwrap_err(), "headline is missing");
    // Left out where it may be null: null.
    let mut no_note = good.clone();
    no_note.as_object_mut().unwrap().remove("note");
    assert_eq!(check(&no_note, &story()), Ok(()));
    assert_eq!(check(&json!([1]), &story()).unwrap_err(), "the answer is array, not object");
    // An integer is a number; a number isn't an integer.
    assert!(check(&json!(3), &json!({ "type": "number" })).is_ok());
    assert!(check(&json!(3.5), &json!({ "type": "integer" })).is_err());
    // Counted in characters, not bytes.
    assert!(check(&json!("é".repeat(20)), &json!({ "type": "string", "maxLength": 20 })).is_ok());
}

#[test]
fn json_read_whole_or_from_a_fence_only() {
    assert_eq!(parse(" {\"a\":1} "), Some(json!({ "a": 1 })));
    assert_eq!(parse("```json\n{\"a\":1}\n```"), Some(json!({ "a": 1 })));
    assert_eq!(parse("```\n[1]\n```"), Some(json!([1])));
    assert_eq!(parse("Here you go: {\"a\":1}"), None);
    assert_eq!(parse(""), None);
}
