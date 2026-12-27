//! The JSON schemas Margin asks every model to answer in, and the check of each answer against its schema.
//!
//! One subset of JSON Schema, the one every backend takes as a strict output format (Anthropic's `output_config.format`,
//! OpenAI's strict `json_schema`, Gemini's, Codex's `--output-schema`, Claude Code's `--json-schema`, a local server's
//! `response_format`): `type` (one, or one and `"null"`), `properties` with every property `required` and
//! `additionalProperties: false`, `items`, `enum`, `description`. Margin's own bounds sit in the same schema
//! (`maxLength`, `maxItems`, `minimum`, `maximum`): most backends refuse them in an output format, so [`sendable`] takes
//! them out of what's sent and [`check`] holds the answer to them here. A model's answer is never trusted for its
//! shape: it is checked whole, and an answer that doesn't fit is refused with the place it went wrong (`stories[2].
//! headline`), never patched.

use serde_json::{Map, Value};

/// The bounds Margin keeps to itself (not sent to a backend).
const OURS: [&str; 4] = ["maxLength", "maxItems", "minimum", "maximum"];

/// The keywords a schema of Margin's may use; [`strict_ok`] refuses any other.
const KNOWN: [&str; 11] = [
    "type",
    "properties",
    "required",
    "additionalProperties",
    "items",
    "enum",
    "description",
    "maxLength",
    "maxItems",
    "minimum",
    "maximum",
];

/// How deep a schema or an answer may nest (a bound on the walk, far past any of Margin's).
const DEPTH_MAX: usize = 32;

/// The schema as a backend is sent it: Margin's bounds taken out, all else as written.
pub fn sendable(schema: &Value) -> Value {
    match schema {
        Value::Object(o) => {
            let mut out = Map::new();
            for (k, v) in o {
                if OURS.contains(&k.as_str()) {
                    continue;
                }
                let v = match k.as_str() {
                    "properties" => match v {
                        Value::Object(props) => {
                            Value::Object(props.iter().map(|(name, s)| (name.clone(), sendable(s))).collect())
                        }
                        other => other.clone(),
                    },
                    "items" => sendable(v),
                    _ => v.clone(),
                };
                out.insert(k.clone(), v);
            }
            Value::Object(out)
        }
        other => other.clone(),
    }
}

/// The types a schema allows (`"string"`, or `["string", "null"]`).
fn types(schema: &Map<String, Value>) -> Vec<&str> {
    match schema.get("type") {
        Some(Value::String(t)) => vec![t.as_str()],
        Some(Value::Array(l)) => l.iter().filter_map(Value::as_str).collect(),
        _ => Vec::new(),
    }
}

fn type_of(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(n) if n.is_i64() || n.is_u64() => "integer",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

fn fits_type(v: &Value, allowed: &[&str]) -> bool {
    let t = type_of(v);
    allowed.iter().any(|&a| a == t || (a == "number" && t == "integer"))
}

fn join(path: &str, key: &str) -> String {
    if path.is_empty() { key.to_string() } else { format!("{path}.{key}") }
}

/// Whether a schema of Margin's is one every backend takes strictly: each object closed (`additionalProperties:
/// false`) with every property required, each array with its `items`, only the known keywords, one real type (and
/// `"null"` at most besides). Held by the tests of every prompt's schema.
pub fn strict_ok(schema: &Value) -> Result<(), String> {
    strict_at(schema, "", 0)
}

fn strict_at(schema: &Value, path: &str, depth: usize) -> Result<(), String> {
    let at = if path.is_empty() { "the top" } else { path };
    if depth > DEPTH_MAX {
        return Err(format!("{at}: nested too deep"));
    }
    let Value::Object(o) = schema else { return Err(format!("{at}: not a schema")) };
    if let Some(k) = o.keys().find(|k| !KNOWN.contains(&k.as_str())) {
        return Err(format!("{at}: {k} isn't a keyword Margin sends"));
    }
    let ts = types(o);
    let real: Vec<&str> = ts.iter().copied().filter(|&t| t != "null").collect();
    if real.len() != 1 || ts.len() > 2 {
        return Err(format!("{at}: one type (and null at most) is needed"));
    }
    match real[0] {
        "object" => {
            let Some(Value::Object(props)) = o.get("properties") else {
                return Err(format!("{at}: an object needs its properties"));
            };
            if o.get("additionalProperties") != Some(&Value::Bool(false)) {
                return Err(format!("{at}: an object needs additionalProperties: false"));
            }
            let required: Vec<&str> = o
                .get("required")
                .and_then(Value::as_array)
                .map(|l| l.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            if props.keys().any(|k| !required.contains(&k.as_str())) || required.len() != props.len() {
                return Err(format!("{at}: every property must be required (null where it may be missing)"));
            }
            for (name, s) in props {
                strict_at(s, &join(path, name), depth + 1)?;
            }
        }
        "array" => {
            let Some(items) = o.get("items") else { return Err(format!("{at}: an array needs its items")) };
            strict_at(items, &format!("{path}[]"), depth + 1)?;
        }
        "string" | "integer" | "number" | "boolean" => {}
        other => return Err(format!("{at}: {other} isn't a type Margin uses")),
    }
    Ok(())
}

/// An answer held to its schema, Margin's bounds included. `Err`: where it doesn't fit, and how, in words for the log
/// and the Test button (never the answer's own text).
pub fn check(answer: &Value, schema: &Value) -> Result<(), String> {
    check_at(answer, schema, "", 0)
}

fn check_at(v: &Value, schema: &Value, path: &str, depth: usize) -> Result<(), String> {
    let at = if path.is_empty() { "the answer" } else { path };
    if depth > DEPTH_MAX {
        return Err(format!("{at} is nested too deep"));
    }
    let Value::Object(s) = schema else { return Ok(()) };
    let ts = types(s);
    if !ts.is_empty() && !fits_type(v, &ts) {
        return Err(format!("{at} is {}, not {}", type_of(v), ts.join(" or ")));
    }
    if let Some(Value::Array(allowed)) = s.get("enum")
        && !allowed.contains(v)
    {
        return Err(format!("{at} isn't one of the values allowed"));
    }
    match v {
        Value::String(text) => {
            if let Some(max) = s.get("maxLength").and_then(Value::as_u64)
                && text.chars().count() as u64 > max
            {
                return Err(format!("{at} is longer than {max} characters"));
            }
        }
        Value::Number(n) => {
            let x = n.as_f64().unwrap_or(f64::NAN);
            if !x.is_finite() {
                return Err(format!("{at} isn't a number Margin reads"));
            }
            if let Some(min) = s.get("minimum").and_then(Value::as_f64)
                && x < min
            {
                return Err(format!("{at} is below {min}"));
            }
            if let Some(max) = s.get("maximum").and_then(Value::as_f64)
                && x > max
            {
                return Err(format!("{at} is above {max}"));
            }
        }
        Value::Array(items) => {
            if let Some(max) = s.get("maxItems").and_then(Value::as_u64)
                && items.len() as u64 > max
            {
                return Err(format!("{at} has more than {max} items"));
            }
            if let Some(item) = s.get("items") {
                for (i, x) in items.iter().enumerate() {
                    check_at(x, item, &format!("{path}[{i}]"), depth + 1)?;
                }
            }
        }
        Value::Object(o) => {
            let props = s.get("properties").and_then(Value::as_object);
            if let Some(Value::Array(required)) = s.get("required") {
                for name in required.iter().filter_map(Value::as_str) {
                    // Left out where it may be null is null (the on-device model leaves an optional field out).
                    let nullable = props
                        .and_then(|p| p.get(name))
                        .and_then(Value::as_object)
                        .is_some_and(|ps| types(ps).contains(&"null"));
                    if !o.contains_key(name) && !nullable {
                        return Err(format!("{} is missing", join(path, name)));
                    }
                }
            }
            for (k, x) in o {
                match props.and_then(|p| p.get(k)) {
                    Some(ps) => check_at(x, ps, &join(path, k), depth + 1)?,
                    None if s.get("additionalProperties") == Some(&Value::Bool(false)) => {
                        return Err(format!("{at} has a field Margin didn't ask for"));
                    }
                    None => {}
                }
            }
        }
        _ => {}
    }
    Ok(())
}

/// The text of an answer read as JSON: the whole text, or else the one JSON object inside a fence (```json … ```),
/// for a backend that wraps it. Nothing else is dug out of prose.
pub fn parse(text: &str) -> Option<Value> {
    let t = text.trim();
    if let Ok(v) = serde_json::from_str::<Value>(t) {
        return Some(v);
    }
    let inner = t.strip_prefix("```json").or_else(|| t.strip_prefix("```"))?.strip_suffix("```")?;
    serde_json::from_str(inner.trim()).ok()
}

#[cfg(test)]
#[path = "schema_tests.rs"]
mod tests;
