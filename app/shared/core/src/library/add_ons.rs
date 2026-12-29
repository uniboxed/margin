//! The person's add-ons, shared across spaces and themes. A window sees only the list. A press looks the
//! add-on up again, so an old button never runs a changed request.
use serde_json::{Value, json};

use super::Library;
use super::actions::Outcome;
use super::values::Change;
use crate::chat::{facts, random_word, state_text::Ids, steps, world::World};
use crate::json::Object;

pub const COLLECTION: &str = "addOns";
pub const LIMIT: usize = 24;
pub const STEPS_MAX: usize = 8;
pub const REQUEST_MAX: usize = 2000;
pub const ICONS: &[&str] = &["bolt", "star", "book", "clock", "globe", "work", "heart", "split"];

fn summary(v: &Value) -> Value {
    let mut out = Object::new();
    for key in ["id", "revision", "kind", "name", "icon", "place", "on", "key"] {
        if let Some(x) = v.get(key) {
            out.insert(key.into(), x.clone());
        }
    }
    Value::Object(out)
}

pub fn list(library: &Library) -> Vec<Value> {
    let mut all: Vec<_> = library.live(COLLECTION).into_values().collect();
    all.sort_by_key(|row| row["at"].as_u64());
    all.iter().map(summary).collect()
}

fn words(value: &Value, max: usize) -> Result<&str, String> {
    value
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.chars().count() <= max && !s.contains('\0'))
        .ok_or_else(|| format!("Use between 1 and {max} characters."))
}

/// Saved references are pairs of kind and library id. Never save or reuse a talk's short names.
pub fn unpack(raw: &Value, ids: &mut Ids) -> Result<Object, String> {
    let mut raw = raw.as_object().cloned().ok_or("Choose an action.")?;
    let name = raw.get("do").and_then(Value::as_str).unwrap_or("");
    let step = steps::step(name).ok_or("Choose an action Margin knows.")?;
    for &(key, holds, _) in step.fields {
        if !steps::points_at(step, key, holds) {
            continue;
        }
        let Some(v) = raw.get_mut(key) else { continue };
        let mut map = |value: &mut Value| -> Result<(), String> {
            if !value.is_object() {
                // Short names belong to one talk. Even alongside a real target they must never bind by accident.
                let text = value.as_str().unwrap_or_default().trim();
                return match holds {
                    steps::Holds::Texts(..) if steps::reach(text, &Ids::default()) != steps::Reach::Nothing => Ok(()),
                    steps::Holds::Place(_, words) if words.contains(&text) => Ok(()),
                    _ => Err("Choose a page or an item from your library.".into()),
                };
            }
            let target = serde_json::from_value(value["target"].clone()).map_err(|_| "Unknown item.")?;
            if value.as_object().is_none_or(|o| o.len() != 2) {
                return Err("Choose an item from your library.".into());
            }
            *value = ids.of(target, words(&value["id"], 255)?).into();
            Ok(())
        };
        if let Some(items) = v.as_array_mut() {
            for item in items {
                map(item)?;
            }
        } else {
            map(v)?;
        }
    }
    Ok(raw)
}

pub fn can_save(name: &str) -> bool {
    !matches!(name, "ask" | "offer" | "undo" | "read_page" | "find" | "help" | "needs_drawing" | "draw_theme")
        && !name.contains("add_on")
}

fn validate(library: &Library, v: &mut Value) -> Result<(), String> {
    v["name"] = words(&v["name"], 40)?.into();
    if v["name"].as_str().is_some_and(|s| s.chars().any(char::is_control)) {
        return Err("Use one line for the name.".into());
    }
    if !v["icon"].as_str().is_some_and(|icon| ICONS.contains(&icon))
        || !matches!(v["place"].as_str(), Some("sidebar" | "command"))
        || !v["on"].is_boolean()
    {
        return Err("Choose an icon and where to show it.".into());
    }
    if !v["key"].is_null() {
        let key = words(&v["key"], 1)?.to_ascii_uppercase();
        if !key.bytes().all(|b| b.is_ascii_uppercase()) {
            return Err("Choose a letter for the shortcut.".into());
        }
        v["key"] = key.into();
    }
    match v["kind"].as_str() {
        Some("steps") => {
            let actions = v["steps"]
                .as_array()
                .filter(|s| (1..=STEPS_MAX).contains(&s.len()))
                .ok_or("Choose between 1 and 8 actions.")?;
            if v["steps"].to_string().len() > 16 * 1024 {
                return Err("Those actions are too long to save together.".into());
            }
            let w = World {
                library,
                facts: &facts::now(),
                window: 0,
                now: 0.,
                live: vec![],
                lists: Object::new(),
                theme: Default::default(),
                language: None,
            };
            for action in actions {
                let mut ids = Ids::default();
                let raw = unpack(action, &mut ids)?;
                let name = raw.get("do").and_then(Value::as_str).unwrap_or("");
                if !can_save(name) {
                    return Err("That action can’t run from an add-on.".into());
                }
                let step = steps::check(&raw, &ids, &w)?;
                if step.name == "open"
                    && (step.list("what").is_empty()
                        || step.list("what").iter().any(|s| steps::reach(s, &ids) == steps::Reach::Nothing))
                {
                    return Err("Choose a page or an item to open.".into());
                }
            }
        }
        Some("ask") => v["request"] = words(&v["request"], REQUEST_MAX)?.into(),
        Some("code") => super::add_on_code::check(&v["code"])?,
        _ => return Err("Choose what the add-on does.".into()),
    }
    Ok(())
}

fn edit(library: &Library, action: &str, p: &Value, now: f64) -> Result<(Value, Vec<Change>), String> {
    // The hand editor offers page commands from the same table that checks them on every press.
    if action == "addOn.choices" {
        let choices = steps::step("page")
            .and_then(|step| {
                step.fields.iter().find_map(|field| match field {
                    ("what", steps::Holds::OneOf(values), _) => Some(*values),
                    _ => None,
                })
            })
            .unwrap_or_default();
        return Ok((json!({"page":choices}), vec![]));
    }
    let other = "This add-on changed. Open it again.";
    let id = p.get("id").map(|v| words(v, 64)).transpose()?;
    let old = id.and_then(|id| library.item(COLLECTION, id));
    if id.is_some() && old.is_none() || id.is_none() && action != "addOn.save" {
        return Err("That add-on isn’t there any more.".into());
    }
    if action == "addOn.read" {
        let mut v = old.unwrap_or_default();
        if let Some(o) = v.as_object_mut() {
            o.remove("code");
        }
        return Ok((v, vec![]));
    }
    if let Some(before) = &old
        && before["revision"] != p["revision"]
    {
        return Err(other.into());
    }
    if action == "addOn.remove" {
        return Ok((json!(true), vec![Change::Deleted { collection: COLLECTION, id: id.unwrap_or_default().into() }]));
    }
    let all = list(library);
    if old.is_none() && all.len() >= LIMIT {
        return Err(format!("There’s room for {LIMIT} add-ons. Remove one first."));
    }
    let id = id.map(str::to_owned).unwrap_or_else(|| format!("add-{}", random_word(12)));
    let mut v =
        old.unwrap_or_else(|| json!({"id":id,"revision":0,"at":now as u64,"on":true,"place":"sidebar","icon":"bolt"}));
    let patch = p["patch"].as_object().filter(|o| !o.is_empty()).ok_or("Choose what to change.")?;
    if let Some(kind) = patch.get("kind")
        && kind != &v["kind"]
        && let Some(o) = v.as_object_mut()
    {
        for key in ["request", "steps", "code"] {
            o.remove(key);
        }
    }
    for (key, value) in patch {
        let kind = patch.get("kind").unwrap_or(&v["kind"]).as_str();
        if !matches!(key.as_str(), "name" | "icon" | "kind" | "place" | "on" | "key")
            && !matches!(
                (key.as_str(), kind),
                ("steps", Some("steps")) | ("request", Some("ask")) | ("code", Some("code"))
            )
        {
            return Err("That isn’t part of this add-on.".into());
        }
        v[key] = value.clone();
    }
    validate(library, &mut v)?;
    if !v["key"].is_null() && all.iter().any(|a| a["id"] != id && a["key"] == v["key"]) {
        return Err("Another add-on uses that shortcut.".into());
    }
    v["revision"] = (v["revision"].as_u64().unwrap_or(0) + 1).into();
    Ok((summary(&v), vec![Change::Set { collection: COLLECTION, id, value: v }]))
}

pub(super) fn perform(library: &Library, action: &str, p: &Value, now: f64) -> Outcome {
    match edit(library, action, p, now) {
        Ok((result, changes)) => Outcome { ok: true, result, error: None, changes, requests: vec![] },
        Err(error) => Outcome { ok: false, result: Value::Null, error: Some(error), changes: vec![], requests: vec![] },
    }
}
