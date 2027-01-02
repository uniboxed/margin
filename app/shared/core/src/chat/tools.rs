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

/// Public entry points for a single, authenticated Ask turn. The operation
/// catalogue above is also the source of the argument schemas returned by how.
pub(super) fn entry_points(facts: &Facts, draw: bool) -> Vec<Value> {
    let actions: Vec<_> = STEPS
        .iter()
        .filter(|s| s.available(facts) && s.name != super::prompt::unavailable_step(draw))
        .map(|s| s.name)
        .collect();
    let mut look = list("", facts).into_iter().find(|v| v["name"] == "find").unwrap();
    look["name"] = "look".into();
    look["description"] = "Look up visible rows and current IDs. Omit list for a snapshot.".into();
    look["inputSchema"]["required"] = json!([]);
    vec![
        look,
        json!({"name":"how","description":"Find actions, arguments, settings and current values. Give an action name for its exact schema.",
            "inputSchema":{"type":"object","properties":{"words":{"type":"string","maxLength":200}},"required":["words"],"additionalProperties":false}}),
        json!({"name":"do","description":"Run one checked action. See how for arguments, or ask directly for a template with draw_theme. Preview only plans a local change.",
            "inputSchema":{"type":"object","properties":{"action":{"type":"string","enum":actions},"args":{"type":"object"},"preview":{"type":"boolean"}},"required":["action","args"],"additionalProperties":false}}),
        json!({"name":"check","description":"Read the latest outcome and fresh visible state. Supply a setting ID to check its current value.",
            "inputSchema":{"type":"object","properties":{"setting":{"type":"string","maxLength":100}},"additionalProperties":false}}),
    ]
}

/// Both a fenced line and a tool call end up at steps::check. Never merge
/// envelope fields into operation arguments or accept a nested dispatch.
pub(super) fn unpack(raw: &mut Map<String, Value>) -> Result<bool, &'static str> {
    let Some(name) = raw.get("tool").and_then(Value::as_str).map(str::to_owned) else { return Ok(false) };
    if raw.len() != 2 {
        return Err("A tool takes only args.");
    }
    let Some(Value::Object(mut args)) = raw.remove("args") else { return Err("Give an object of arguments.") };
    let mut preview = false;
    let action = match name.as_str() {
        "look" if args.is_empty() => "snapshot".into(),
        "look" => "find".into(),
        "how" => "help".into(),
        "check" => "check".into(),
        "do" => {
            let Some(Value::String(action)) = args.remove("action") else { return Err("Give an action from how.") };
            preview = match args.remove("preview") {
                None => false,
                Some(Value::Bool(b)) => b,
                _ => return Err("preview must be true or false."),
            };
            let Some(Value::Object(fields)) = args.remove("args") else { return Err("Give the action's args.") };
            if !args.is_empty() || super::steps::step(&action).is_none() {
                return Err("Unknown action or extra fields. Use how.");
            }
            args = fields;
            action
        }
        _ => return Err("Use look, how, do or check."),
    };
    if args.contains_key("do") || args.contains_key("tool") {
        return Err("A tool cannot replace its action.");
    }
    args.insert("do".into(), action.into());
    *raw = args;
    Ok(preview)
}

/// Exact names get the full contract. Free text gets short examples, leaving
/// room for live Settings facts, which often avoid an expensive new design.
pub(super) fn discover(app: &str, facts: &Facts, draw: bool, words: &str) -> String {
    let q = words.to_lowercase().replace(' ', "_");
    let available = |s: &&Step| s.available(facts) && s.name != super::prompt::unavailable_step(draw);
    if let Some(s) = STEPS.iter().filter(available).find(|s| s.name == q) {
        let schema = list(app, facts).into_iter().find(|v| v["name"] == s.name).unwrap();
        return format!("{}\nArguments for {}: {}\nUndo: {:?}", s.told(app), s.name, schema["inputSchema"], s.back);
    }
    let mut hits: Vec<_> = STEPS
        .iter()
        .filter(available)
        .filter_map(|s| {
            let line = s.told(app);
            let lower = line.to_lowercase();
            let score = q.split('_').filter(|word| word.len() > 2 && lower.contains(word)).count();
            (score > 0).then_some((score, line))
        })
        .collect();
    hits.sort_by_key(|h| std::cmp::Reverse(h.0));
    hits.into_iter().take(5).map(|(_, s)| s).collect::<Vec<_>>().join("\n")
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
