//! Margin's first run (moved from the Mac's ShellHostedGlue.swift, 2026-11-30, so Windows' margin.exe starts the same
//! way): a library with no space (nothing imported) gets one to start in, "Personal", and the first Margin window whose
//! page is drawn opens the space's editor on it, once, so the person names it.

use serde_json::{Value, json};

use super::Core;

/// The first space's name, emoji and colour, before the person changes them.
pub const FIRST_SPACE: (&str, &str, &str) = ("Personal", "🏠", "#6c5ce7");

impl Core {
    /// The library just opened: with no space, one made to start in (its editor opened on the first window drawn).
    pub(crate) fn first_run(&self) {
        if !self.spaces().is_empty() {
            return;
        }
        let (name, emoji, color) = FIRST_SPACE;
        let out = self.perform("createSpace", super::object(json!({ "name": name, "emoji": emoji, "color": color })));
        let made = out.ok.then(|| out.result.get("spaceId").and_then(Value::as_str).map(str::to_string)).flatten();
        self.note("the library is empty (nothing imported): a first space made, for the person to name".into());
        self.first_space.replace(made);
    }

    /// A Margin window's page drawn: the first run's space's editor opened in it, the first time only.
    pub(crate) fn first_space_edit(&self, w: i64) {
        let Some(space) = self.first_space.take() else { return };
        let command = json!({ "type": "command", "name": "edit-space", "spaceId": space });
        self.ports.push(w, &command.to_string());
    }
}
