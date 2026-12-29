//! One policy for the model menu, the size of a theme request and the time it gets.

use super::providers::Provider;
use crate::brief::ai::{Backend, Tier, model_ok};
use crate::json;
use serde_json::{Value, json};

/// A maker's model, with the exact values the maker accepts for Thinking.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Model {
    pub id: String,
    pub name: String,
    pub thinking: Vec<String>,
    pub images: bool,
}

/// Room for one answer, including checking the drawing and correcting it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Limits {
    pub full_theme: bool,
    pub rounds: u32,
    pub turn_ms: f64,
    pub silent_ms: f64,
    pub output_tokens: u32,
}

pub const USUAL: Limits =
    Limits { full_theme: false, rounds: 6, turn_ms: 180_000.0, silent_ms: 60_000.0, output_tokens: 4096 };
pub const DRAWING: Limits =
    Limits { full_theme: true, rounds: 9, turn_ms: 600_000.0, silent_ms: 180_000.0, output_tokens: 32768 };

/// Unknown families get the short description. The model list itself always comes from the connection.
pub fn can_draw(p: &Provider, model: &str) -> bool {
    if p.id == "mac" || model.is_empty() {
        return false;
    }
    let lower = model.to_ascii_lowercase();
    let id = lower.rsplit('/').next().unwrap_or("");
    let has = |word: &str| id.split(['-', '_', ':', ' ']).any(|part| part == word);
    if ["mini", "nano", "lite", "small", "haiku", "luna", "hydrogen"].into_iter().any(has) {
        return false;
    }
    let family = id.strip_prefix("claude-").unwrap_or(id);
    ["sonnet", "opus", "fable"].into_iter().any(|name| family == name || family.starts_with(&format!("{name}-")))
        || id.starts_with("claude-") && (has("sonnet") || has("opus"))
        || id.starts_with("gpt-") && matches!(id.as_bytes().get(4), Some(b'5' | b'6'))
        || id.starts_with("gemini-") && (has("pro") || has("neon") || has("carbon") || has("helium"))
        || id.starts_with("grok-") && matches!(id.as_bytes().get(5), Some(b'4' | b'5'))
}

pub fn theme_limits(p: &Provider, model: &str) -> Limits {
    if can_draw(p, model) { DRAWING } else { USUAL }
}

impl Default for Limits {
    fn default() -> Self {
        USUAL
    }
}

fn value<'a>(o: &'a Value, fields: &[&str]) -> Option<&'a str> {
    fields.iter().find_map(|key| json::string(o.get(*key)).filter(|s| !s.trim().is_empty()))
}

/// Only use the fields advertised by the connection. Neither ids nor level names come from the page.
pub fn listed(list: Option<&Value>) -> Vec<Model> {
    let mut seen = std::collections::HashSet::new();
    json::array(list)
        .into_iter()
        .flatten()
        .filter_map(|m| {
            if json::boolean(m.get("hidden")) == Some(true)
                || json::boolean(m.get("enabled")) == Some(false)
                || json::array(m.get("supportedGenerationMethods"))
                    .is_some_and(|a| !a.iter().any(|v| v == "generateContent"))
            {
                return None;
            }
            let id = value(m, &["modelId", "model", "value", "id", "name"]).or_else(|| m.as_str())?;
            if !model_ok(id) || !seen.insert(id) {
                return None;
            }
            let name = value(m, &["displayName", "display_name", "name"]).unwrap_or(id);
            let name = super::cut(&name.split_whitespace().collect::<Vec<_>>().join(" "), 120);
            let mut thinking = vec![];
            let levels = ["supportedReasoningEfforts", "supportedEffortLevels", "effortLevels", "reasoningEfforts"]
                .into_iter()
                .find_map(|key| json::array(m.get(key)))
                .or_else(|| json::array(m.pointer("/capabilities/supportedReasoningEfforts")));
            for v in levels.into_iter().flatten() {
                let Some(level) = v.as_str().or_else(|| value(v, &["reasoningEffort", "effort", "value", "id"])) else {
                    continue;
                };
                if effort_ok(level) && !thinking.iter().any(|t| t == level) {
                    thinking.push(level.to_owned());
                }
            }
            let images = json::array(m.get("inputModalities").or(m.pointer("/architecture/input_modalities")))
                .is_some_and(|a| a.iter().any(|s| s == "image"))
                || json::boolean(m.pointer("/capabilities/supports/vision")) == Some(true)
                || json::boolean(m.get("supportsImages")) == Some(true);
            Some(Model { id: id.into(), name, thinking, images })
        })
        .collect()
}

impl Model {
    pub fn to_json(&self) -> Value {
        json!({ "id": self.id, "name": self.name, "thinking": self.thinking, "images": self.images })
    }
}

pub fn effort_ok(s: &str) -> bool {
    (1..=40).contains(&s.len())
        && s.starts_with(|c: char| c.is_ascii_alphanumeric())
        && s.bytes().all(|c| c.is_ascii_alphanumeric() || b"_-.".contains(&c))
}

/// Spend more on building a theme or add-on, never just for mentioning one.
pub fn tier(wish: &str) -> Tier {
    let lower = wish.to_lowercase();
    if ["how do ", "how can i ", "how to ", "what ", "where ", "why ", "explain ", "can i "]
        .iter()
        .any(|start| lower.trim_start().starts_with(start))
    {
        return Tier::Small;
    }
    let words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric()).collect();
    let has = |all: &[&str]| all.iter().any(|s| words.contains(s));
    let building = has(&[
        "make", "create", "build", "design", "write", "redesign", "rebuild", "remake", "generate", "craft", "develop",
    ]);
    let large =
        has(&["redesign", "overhaul", "rebuild", "remake", "completely", "entire", "whole", "layout", "css", "html"]);
    let theme = has(&["theme", "themes", "look", "skin"]);
    let add_on = lower.contains("add-on") || lower.contains("add on") || has(&["addon", "extension", "plugin"]);
    let small = has(&["warmer", "cooler", "darker", "lighter", "quieter", "smaller", "bigger", "larger", "brighter"]);
    if (building && add_on) || (theme && (large || building && !small)) || has(&["sidebar", "window", "tabs"]) && large
    {
        Tier::Large
    } else {
        Tier::Small
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Pick {
    pub id: String,
    pub name: String,
    pub thinking: String,
    pub limits: Limits,
    pub chosen: bool,
    pub missed: bool,
}

/// A named choice always wins. A failed choice stays saved, but is left out for this one retry.
pub fn pick(
    p: &Provider,
    list: &[Model],
    saved: Option<&str>,
    thinking: Option<&str>,
    wish: &str,
    retry: bool,
) -> Pick {
    let tier = tier(wish);
    let find = |id: &str| list.iter().find(|m| m.id == id);
    let chosen = saved.filter(|id| !retry && (list.is_empty() || find(id).is_some()));
    let missed = saved.is_some() && chosen.is_none();
    let usable = |m: &&Model| !missed || Some(m.id.as_str()) != saved;
    let automatic = || {
        let quick = p.quick_model();
        let usual = if tier == Tier::Large {
            match p.id {
                "claude" => "sonnet",
                "chatgpt" => Backend::OpenAi.default_model(tier).unwrap_or(quick),
                _ => p.backend().and_then(|b| b.default_model(tier)).unwrap_or(quick),
            }
        } else {
            quick
        };
        if list.is_empty() {
            if missed && Some(usual) == saved {
                return if Some(quick) == saved { String::new() } else { quick.into() };
            }
            return usual.to_owned();
        }
        let mut available = list.iter().filter(usable);
        let matches = |m: &&Model| can_draw(p, &m.id) == (tier == Tier::Large);
        available
            .clone()
            .find(|m| m.id == usual && matches(m))
            .or_else(|| available.clone().find(matches))
            .or_else(|| available.next())
            .map(|m| m.id.clone())
            .unwrap_or_default()
    };
    let id = chosen.map(str::to_owned).unwrap_or_else(automatic);
    let model = find(&id);
    let name = model.map(|m| m.name.clone()).unwrap_or_else(|| id.clone());
    let thinking = thinking
        .filter(|v| chosen.is_some() && effort_ok(v) && model.is_none_or(|m| m.thinking.iter().any(|s| s == v)))
        .unwrap_or("")
        .to_owned();
    let limits = if tier == Tier::Large { theme_limits(p, &id) } else { USUAL };
    Pick { id, name, thinking, limits, chosen: chosen.is_some(), missed }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::providers::provider;

    #[test]
    fn a_large_drawing_has_room_for_corrections() {
        let p = provider("claude").unwrap();
        assert!(can_draw(p, "sonnet"));
        assert!(can_draw(p, "claude-opus-5-6"));
        assert!(theme_limits(p, "opus").turn_ms > USUAL.turn_ms);
        for id in ["", "auto", "unknown", "haiku", "gpt-6-luna", "gpt-5-mini"] {
            assert_eq!(theme_limits(p, id), USUAL);
        }
    }
    #[test]
    fn only_the_makers_models_and_options() {
        let list = listed(Some(&json!([
            {"model":"alpha","displayName":"Alpha","supportedReasoningEfforts":[{"reasoningEffort":"low"},{"reasoningEffort":"high"}],"inputModalities":["text","image"]},
            {"id":"beta","name":"Beta"},
            {"id":"alpha"}, {"id":"hidden","hidden":true}, {"id":"bad id"},
            {"name":"models/a","supportedGenerationMethods":["embedContent"]}
        ])));
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].to_json(), json!({"id":"alpha","name":"Alpha","thinking":["low","high"],"images":true}));
        assert!(list[1].thinking.is_empty());
        assert!(listed(None).is_empty());
        assert!(listed(Some(&json!([]))).is_empty());
    }

    #[test]
    fn automatic_uses_the_wish_and_a_named_choice_wins() {
        let p = provider("claude").unwrap();
        let list =
            listed(Some(&json!([{"value":"sonnet","displayName":"Sonnet","supportedEffortLevels":["high"]},"haiku"])));
        let auto = |wish| pick(p, &list, None, None, wish, false);
        for small in ["Which tabs did I open?", "Make my theme darker", "How do I build a theme?"] {
            assert_eq!(auto(small).id, "haiku");
        }
        for large in ["Design a new theme", "Completely redesign my sidebar", "Write an add-on to count tabs"] {
            assert_eq!(auto(large).id, "sonnet");
            assert_eq!(auto(large).limits, DRAWING);
            let cheap = pick(p, &list, Some("haiku"), Some("high"), large, false);
            assert!(cheap.chosen && cheap.thinking.is_empty());
            assert_eq!(cheap.limits, USUAL);
            assert_eq!(cheap.id, "haiku");
        }
        let named = pick(p, &list, Some("sonnet"), Some("high"), "Hello", false);
        assert_eq!((named.name.as_str(), named.thinking.as_str()), ("Sonnet", "high"));
        assert_eq!(named.limits, USUAL);
        let old = pick(p, &list, Some("retired"), Some("high"), "Hello", false);
        assert!(old.missed && old.thinking.is_empty());
        assert_eq!(old.id, "haiku");
        let unknown = pick(p, &[], Some("brand-new"), None, "Hello", false);
        assert!(unknown.chosen && !unknown.missed);
        assert_eq!(unknown.id, "brand-new");
    }
}
