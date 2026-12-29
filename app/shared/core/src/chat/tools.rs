//! The steps as tools, for an AI whose maker wants its program to do the job itself: the same closed list, checked and
//! asked about in the same way ([`super::steps`]), only handed over one by one while the AI goes on.
//!
//! Its program is started with Margin's own step server beside it (the connector's second mode), which knows nothing: it
//! asks for the list with the pass it was given, and hands each use on as `{ "tool": <id>, "pass", "name", "args" }`; the
//! machine answers `{ "tool": <id>, "text" }`. The pass is good for one process of one talk, and only while a turn runs.

use serde_json::{Map, Value, json};

use super::facts::{Facts, Kind};
use super::steps::{Holds, STEPS, Step, THEME_STEPS, browsers};

/// The arguments the step server is started with, after the app's own path of it.
pub fn server_args(pass: &str) -> Vec<String> {
    vec!["steps".into(), "--pass".into(), pass.into()]
}

/// The tools: `{ name, description, inputSchema }`.
pub fn list(app: &str, facts: &Facts) -> Vec<Value> {
    STEPS
        .iter()
        .filter(|s| s.available(facts))
        .map(|s| {
            let mut fields = Map::new();
            for (name, holds, _) in s.fields {
                fields.insert((*name).to_owned(), schema(*holds));
            }
            if THEME_STEPS.contains(&s.name) {
                for f in facts.of(Kind::Field) {
                    let words: Vec<&str> = f.values.iter().map(|v| v.id.as_str()).collect();
                    let holds = match f.form.as_str() {
                        "steps" if !words.is_empty() => json!({ "description": f.help, "anyOf": [
                            { "type": "integer", "enum": [-2, -1, 1, 2] }, { "type": "string", "enum": words }
                        ] }),
                        "steps" => json!({ "type": "integer", "enum": [-2, -1, 1, 2], "description": f.help }),
                        "color" => json!({ "type": "string", "description": format!("#rrggbb. {}", f.help) }),
                        _ if words.is_empty() => json!({ "type": "string", "description": f.help }),
                        _ => json!({ "type": "string", "enum": words, "description": f.help }),
                    };
                    fields.insert(f.id.clone(), holds);
                }
            }
            let needed: Vec<&str> = s.fields.iter().filter(|(.., needed)| *needed).map(|(name, ..)| *name).collect();
            json!({
                "name": s.name, "description": said(s, app),
                "inputSchema": { "type": "object", "properties": fields, "required": needed, "additionalProperties": false },
            })
        })
        .collect()
}

/// A step's own line without its JSON, which the schema says.
fn said(s: &Step, app: &str) -> String {
    let line = s.told(app);
    let more = line.rsplit_once("}   ").map_or("", |(_, rest)| rest.trim());
    let name = s.name.replace('_', " ");
    if more.is_empty() { format!("{name} in {app}") } else { format!("{name} in {app}: {more}") }
}

fn schema(holds: Holds) -> Value {
    match holds {
        Holds::Actions => {
            json!({"type":"array","items":{"type":"object"},"minItems":1,"maxItems":crate::library::add_ons::STEPS_MAX})
        }
        Holds::Text(most) => json!({ "type": "string", "maxLength": most }),
        Holds::OneOf(words) => json!({ "type": "string", "enum": words }),
        Holds::Browser => json!({ "type": "string", "enum": browsers() }),
        Holds::Id(_) => json!({ "type": "string", "description": "an id from the state" }),
        Holds::Ids(_, most) => json!({ "type": "array", "items": { "type": "string" }, "maxItems": most }),
        Holds::Texts(most, long) => {
            json!({ "type": "array", "items": { "type": "string", "maxLength": long }, "maxItems": most })
        }
        Holds::Whole(least, most) => json!({ "type": "integer", "minimum": least, "maximum": most }),
        Holds::Flag => json!({ "type": "boolean" }),
        Holds::Place(_, words) => json!({ "type": "string", "description": format!("{} or an id", words.join(", ")) }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_step_is_one_tool_with_its_fields() {
        let facts = crate::chat::testing::facts();
        let tools = list("Another App", &facts);
        assert_eq!(tools.len(), STEPS.len());
        let close = tools.iter().find(|t| t["name"] == "close").unwrap();
        assert_eq!(close["inputSchema"]["required"], json!(["ids"]));
        assert_eq!(close["inputSchema"]["properties"]["how"]["enum"], json!(["close", "sleep"]));
        assert!(!Value::Array(tools).to_string().contains("{app}"));
    }
}
