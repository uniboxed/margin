//! An add-on made by asking is data, never a raw request. Only fields the step table says name an item
//! are bound to its permanent id. A title or a search containing the same letters stays text.
use super::state_text::{Ids, Is};
use super::steps::{self, Checked};
use super::world::World;
use crate::library::add_ons::{self, COLLECTION};
use serde_json::{Value, json};

pub fn pack(value: &Value, ids: &Ids, world: &World) -> Result<Value, String> {
    let rows = value
        .as_array()
        .filter(|a| (1..=add_ons::STEPS_MAX).contains(&a.len()))
        .ok_or("Choose between 1 and 8 actions.")?;
    let mut saved = Vec::new();
    for row in rows {
        let raw = row.as_object().ok_or("Give each action its own step.")?;
        let name = raw.get("do").and_then(Value::as_str).unwrap_or("");
        if !add_ons::can_save(name) {
            return Err("An add-on can’t do that.".into());
        }
        let step = steps::check(raw, ids, world)?;
        saved.push(bind(&step, ids)?);
    }
    Ok(Value::Array(saved))
}

pub fn bind(step: &Checked, ids: &Ids) -> Result<Value, String> {
    let mut args = step.args.clone();
    let row = steps::step(step.name).ok_or("Unknown action.")?;
    for &(key, holds, _) in row.fields {
        if !steps::points_at(row, key, holds) {
            continue;
        }
        let Some(v) = args.get_mut(key) else { continue };
        let bind = |v: &mut Value| -> Result<(), String> {
            if let Some((target, id)) = v.as_str().and_then(|id| ids.real(id)) {
                if matches!(target, Is::Visited | Is::Download | Is::Done | Is::Change) {
                    return Err("That item can’t be saved in an add-on.".into());
                }
                *v = json!({"target":target,"id":id});
            }
            Ok(())
        };
        if let Some(list) = v.as_array_mut() {
            for v in list {
                bind(v)?;
            }
        } else {
            bind(v)?;
        }
    }
    args.insert("do".into(), step.name.into());
    Ok(Value::Object(args))
}

/// The id for a change must be one of the person's actual add-ons. A failed lookup never becomes a new one.
pub fn edit(step: &Checked, world: &World) -> Result<(&'static str, Value, String), String> {
    let mut p = json!({"windowId":world.window});
    let old = if let Some(id) = step.text("id") {
        let v = world.library.item(COLLECTION, id).ok_or("That add-on isn’t there any more.")?;
        p["id"] = id.into();
        p["revision"] = v["revision"].clone();
        Some(v)
    } else {
        None
    };
    let before = old.as_ref().and_then(|r| r["name"].as_str());
    if step.args.get("remove") == Some(&Value::Bool(true)) {
        let name = before.ok_or("Which add-on should go?")?;
        return Ok(("addOn.remove", p, format!("Removed {name}")));
    }
    let mut patch = step.args.clone();
    patch.remove("id");
    patch.remove("remove");
    if patch.is_empty() {
        return Err("What should change?".into());
    }
    let name = step.text("name").or(before).ok_or("Give the add-on a name.")?;
    let say = if old.is_none() { "Added" } else { "Changed" };
    let mut note = format!("{say} {name}");
    match (patch.contains_key("steps"), patch.contains_key("request")) {
        (true, true) => return Err("Use actions or a saved request, not both.".into()),
        (false, false) if old.is_none() => return Err("Say what the add-on should do.".into()),
        (true, false) => {
            patch.insert("kind".into(), "steps".into());
        }
        (false, true) => {
            patch.insert("kind".into(), "ask".into());
            if old.as_ref().is_none_or(|r| r["kind"] != "ask") {
                note.push_str(". This uses your AI each time.");
            }
        }
        _ => {}
    }
    if patch.get("key").is_some_and(|k| k == "none") {
        patch.insert("key".into(), Value::Null);
    }
    p["patch"] = Value::Object(patch);
    Ok(("addOn.save", p, note))
}

pub fn current(world: &World, id: &str, revision: Option<&Value>, kind: &str) -> Result<Value, &'static str> {
    let v = world.library.item(COLLECTION, id).ok_or("That add-on isn’t there any more.")?;
    if v["kind"] != kind || Some(&v["revision"]) != revision || v["on"] != true {
        return Err("That add-on changed. Open it again.");
    }
    Ok(v)
}

/// Check everything a saved action names again at the press. Never search for a vanished id or
/// fall through to the current tab, default space, or a different installed app.
pub fn present(raw: &Value, w: &World) -> Result<(), String> {
    let state = w.library.state();
    for field in raw.as_object().into_iter().flat_map(|o| o.values()) {
        for v in field.as_array().map_or_else(|| std::slice::from_ref(field), Vec::as_slice) {
            if !v.is_object() {
                continue;
            }
            let id = v["id"].as_str().unwrap_or_default();
            let (what, here) = match serde_json::from_value(v["target"].clone()).ok() {
                Some(Is::Tab) => ("tab", state.kept.contains_key(id)),
                Some(Is::Space) => ("space", state.spaces.iter().any(|s| &*s.id == id)),
                Some(Is::Folder) => ("folder", state.folders.iter().any(|s| &*s.id == id)),
                Some(Is::Pin) => ("pin", state.pins.iter().any(|s| &*s.id == id)),
                Some(Is::Favorite) => ("favorite", state.favorites.iter().any(|s| &*s.id == id)),
                Some(Is::Split) => ("split", state.splits.iter().any(|s| &*s.id == id)),
                Some(Is::Archived) => ("archived tab", state.archive.iter().any(|s| &*s.id == id)),
                Some(Is::Rule) => ("link rule", state.air_traffic.iter().any(|s| &*s.id == id)),
                Some(Is::Easel) => ("easel", w.library.item("easels", id).is_some()),
                Some(Is::App) => (
                    "app",
                    w.lists
                        .get("apps")
                        .and_then(Value::as_array)
                        .is_some_and(|rows| rows.iter().any(|a| a["id"] == id || a["bundleId"] == id)),
                ),
                _ => ("item", false),
            };
            if !here {
                return Err(format!("That {what} isn’t there any more. Change the add-on to choose another."));
            }
        }
    }
    Ok(())
}
