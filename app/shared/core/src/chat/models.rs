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

/// A request to change the layout. Merely asking about a tab must still get an ordinary answer.
pub fn drawing_requested(wish: &str) -> bool {
    matches!(job(wish), Job::Drawing)
}

/// Words that want an answer, not something done: "why can't you do that?", but not "how about hiding it?".
pub fn is_question(wish: &str) -> bool {
    let lower = wish.trim().to_lowercase().replace('’', "'");
    let lower = ["ok, ", "ok ", "but ", "so ", "and ", "wait ", "wait, ", "huh, "]
        .iter()
        .fold(lower.as_str(), |rest, start| rest.strip_prefix(start).unwrap_or(rest));
    [
        "why",
        "how come",
        "how do ",
        "how can i ",
        "how to ",
        "what is ",
        "what's ",
        "what do you mean",
        "what does ",
        "what can ",
        "where ",
        "who ",
        "when ",
        "explain ",
    ]
    .iter()
    .any(|start| lower.starts_with(start))
}

/// Whether words right after a worn design go on from it. "Open my mail" doesn't, "a bit wider" does. A guess made too often
/// costs one more question: what isn't about looks is asked again as any other (turn.rs `step`).
pub fn goes_on(wish: &str) -> bool {
    let lower = wish.to_lowercase();
    let words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric()).collect();
    let has = |all: &[&str]| all.iter().any(|s| words.contains(s));
    if is_question(wish)
        || only_toolbar(&words)
        || lower.trim_start().starts_with("what ")
        || has(&["open", "close", "search", "find", "summarize", "translate", "undo", "email", "timer", "remind"])
    {
        return false;
    }
    drawing_requested(wish)
        || has(&[
            "wider",
            "narrower",
            "bigger",
            "smaller",
            "larger",
            "taller",
            "shorter",
            "thinner",
            "thicker",
            "darker",
            "lighter",
            "brighter",
            "softer",
            "bolder",
            "rounder",
            "rounded",
            "round",
            "square",
            "sharper",
            "closer",
            "further",
            "tighter",
            "looser",
            "color",
            "colors",
            "colour",
            "colours",
            "gap",
            "space",
            "spacing",
            "padding",
            "border",
            "borders",
            "corner",
            "corners",
            "shadow",
            "shadows",
            "font",
            "text",
            "icon",
            "icons",
            "gradient",
            "glass",
            "blur",
            "transparent",
            "hover",
            "sidebar",
            "toolbar",
            "tabs",
            "circles",
            "page",
            "background",
            "look",
            "looks",
            "style",
            "ugly",
            "wrong",
            "broken",
            "overlap",
            "overlapping",
            "cut",
            "weird",
            "align",
            "aligned",
            "center",
            "centered",
            "instead",
            "too",
            "more",
            "less",
            "move",
            "hide",
            "remove",
            "red",
            "blue",
            "green",
            "black",
            "white",
            "pink",
            "purple",
            "orange",
            "yellow",
            "gray",
        ])
}

/// The toolbar shown or hidden, and nothing else: a setting (library/toolbar.rs), no drawing of it.
fn only_toolbar(words: &[&str]) -> bool {
    const REST: [&str; 27] = [
        "", "the", "my", "a", "this", "that", "in", "for", "here", "now", "again", "back", "please", "can", "could",
        "you", "want", "i", "to", "just", "theme", "page", "pages", "above", "at", "top", "s",
    ];
    const VERBS: [&str; 9] = ["show", "hide", "toggle", "remove", "bring", "turn", "on", "off", "get"];
    words.contains(&"toolbar")
        && words.iter().any(|w| VERBS.contains(w))
        && words.iter().all(|w| matches!(*w, "toolbar" | "rid" | "of") || REST.contains(w) || VERBS.contains(w))
}

enum Job {
    Usual,
    Drawing,
    AddOn,
}

fn job(wish: &str) -> Job {
    let lower = wish.to_lowercase();
    if ["how do ", "how can i ", "how to ", "what ", "where ", "why ", "explain ", "can i "]
        .iter()
        .any(|start| lower.trim_start().starts_with(start))
    {
        return Job::Usual;
    }
    let words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric()).collect();
    if only_toolbar(&words) {
        return Job::Usual;
    }
    let has = |all: &[&str]| all.iter().any(|s| words.contains(s));
    let building = has(&[
        "make", "create", "build", "design", "write", "redesign", "rebuild", "remake", "generate", "craft", "develop",
    ]);
    if lower.contains("add-on") || lower.contains("add on ") || has(&["addon", "extension", "plugin"]) {
        return if building { Job::AddOn } else { Job::Usual };
    }
    let large =
        has(&["redesign", "overhaul", "rebuild", "remake", "completely", "entire", "whole", "layout", "css", "html"]);
    let theme = has(&["theme", "themes", "look", "skin"]);
    let small = has(&["warmer", "cooler", "darker", "lighter", "quieter", "smaller", "bigger", "larger", "brighter"]);
    // A personal button has work to do. Keep it out of the theme-only turn, where
    // ordinary steps and saved questions are deliberately unavailable.
    if has(&["button"])
        && (building || has(&["add"]))
        && !theme
        && !large
        && !small
        && (has(&["open", "opens", "translate", "translates", "close", "closes", "run", "runs", "launch", "launches"])
            || !has(&[
                "sidebar",
                "toolbar",
                "forward",
                "back",
                "arrow",
                "player",
                "navigation",
                "bar",
                "theme",
                "color",
                "shape",
                "round",
            ]))
    {
        return Job::AddOn;
    }
    let place = has(&[
        "top",
        "bottom",
        "beside",
        "under",
        "above",
        "below",
        "beneath",
        "alongside",
        "left",
        "right",
        "next",
        "across",
        "inside",
        "outside",
        "horizontal",
        "vertical",
    ]);
    let moving = ["move", "put", "place", "reposition", "shift", "dock", "relocate", "swap", "align", "arrange", "pin"];
    let changing = ["add", "remove", "hide", "show", "replace", "drop", "insert", "delete", "lose", "omit"];
    // “Take it back” and “move the tab back” are ordinary requests. Back and Forward
    // on their own name controls only as the direct object of a layout change.
    let mut previous = "";
    let navigation = words.iter().copied().filter(|word| !matches!(*word, "" | "the")).any(|word| {
        let verb = std::mem::replace(&mut previous, word);
        matches!(word, "back" | "forward") && (changing.contains(&verb) || place && moving.contains(&verb))
    });
    let control = navigation
        || has(&["button", "buttons", "control", "controls", "arrow", "arrows", "player", "toolbar", "navigation"]);
    let part = control || has(&["sidebar", "window", "tabs", "tab", "bar", "address", "favorites", "spaces", "rows"]);
    // What a theme draws round the tabs and pages. Nothing in the library is called this.
    let piece = has(&[
        "section",
        "sections",
        "clock",
        "label",
        "labels",
        "logo",
        "badge",
        "badges",
        "divider",
        "header",
        "footer",
        "taskbar",
        "statusbar",
        "widget",
        "widgets",
        "corners",
        "gap",
        "spacing",
        "shadow",
    ]) || lower.contains("visib")
        || lower.contains("status bar")
        || lower.contains("bottom bar")
        || lower.contains("start button");
    let move_part = has(&moving);
    let change_control = has(&changing) || lower.contains("take away") || lower.contains("take out");
    if theme && (large || building && !small)
        || part && (large || move_part && place)
        || control && (change_control || move_part || building && !small)
        || piece && (change_control || move_part || has(&["change", "make", "turn", "set"]))
    {
        Job::Drawing
    } else {
        Job::Usual
    }
}

/// Intent is a first pass only. Automatic can also act on a request for a drawing from the quick model.
pub fn tier(wish: &str) -> Tier {
    match job(wish) {
        Job::Usual => Tier::Small,
        Job::Drawing | Job::AddOn => Tier::Large,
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
    pick_at(p, list, saved, thinking, tier(wish), retry)
}

pub(super) fn pick_at(
    p: &Provider,
    list: &[Model],
    saved: Option<&str>,
    thinking: Option<&str>,
    tier: Tier,
    retry: bool,
) -> Pick {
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
    let limits = if chosen.is_some() || tier == Tier::Large { theme_limits(p, &id) } else { USUAL };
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
        assert_eq!(named.limits, DRAWING);
        let old = pick(p, &list, Some("retired"), Some("high"), "Hello", false);
        assert!(old.missed && old.thinking.is_empty());
        assert_eq!(old.id, "haiku");
        let unknown = pick(p, &[], Some("brand-new"), None, "Hello", false);
        assert!(unknown.chosen && !unknown.missed);
        assert_eq!(unknown.id, "brand-new");
    }

    #[test]
    fn layout_changes_get_a_drawing_and_a_named_model_keeps_its_capability() {
        let p = provider("claude").unwrap();
        let list = listed(Some(&json!(["haiku", "sonnet"])));
        for wish in [
            "put tabs at the top",
            "move the player beside the spaces",
            "remove Forward",
            "Hide the Back",
            "add a sidebar button",
            "dock the controls beneath the address bar",
            "hide the back arrow",
            "hide the toolbar buttons",
            "put the toolbar at the bottom",
        ] {
            assert!(drawing_requested(wish), "{wish}");
            assert_eq!(tier(wish), Tier::Large);
            assert_eq!(pick(p, &list, None, None, wish, false).id, "sonnet");
            assert!(!pick(p, &list, Some("haiku"), None, wish, false).limits.full_theme);
        }
        for wish in [
            "Tell me about tabs",
            "Help me with this",
            "Where is the Forward button?",
            "Move these tabs to Work",
            "My pinned tab went to another page, take it back",
            "Take that back",
            "Move the tab back to Work",
            "Go forward a page",
            "Move forward a page",
            "Hide the toolbar",
            "Can you show the toolbar in this theme",
            "get rid of the toolbar",
        ] {
            assert!(!drawing_requested(wish), "{wish}");
            assert!(!wish.contains("toolbar") || !goes_on(wish), "{wish}");
            assert_eq!(tier(wish), Tier::Small);
            assert!(pick(p, &list, Some("sonnet"), None, wish, false).limits.full_theme);
        }
        for personal in [
            "Write a new extension with a toolbar button",
            "Make a Work button",
            "Add a button to translate the page",
            "Add a sidebar button that opens my calendar",
        ] {
            assert!(!drawing_requested(personal), "{personal}");
        }
    }
}
