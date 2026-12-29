//! One policy for the model menu, the size of a theme request and the time it gets.

use super::providers::Provider;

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
}
