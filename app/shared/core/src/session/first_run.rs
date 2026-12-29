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

use super::app_settings::SETTINGS;
use crate::bring::{Why, apply};
use crate::library::{Library, js, values::Change};

impl Library {
    /// Called on a Mac after the old sets have been imported, before a window or a permission check.
    /// Once a library had a space, the absence of a version marker can never make it a new library.
    pub fn first_start(&self, background: bool, at: f64, app: &str) -> Result<Value, Why> {
        if !self.readable() {
            return Err(Why::Broken);
        }
        let old = self.item(SETTINGS, "firstStart");
        if let Some(m) = &old
            && m["is"] != "waiting"
        {
            if m["is"] == "open" && self.live("tabs").values().all(|t| t["target"]["page"] != "start") {
                return super::bring::mark(self, "start.close", "");
            }
            return Ok(m.clone());
        }
        let state = self.state();
        let existing = !self.live("spaces").is_empty();
        let before = if old.is_some() { !apply::untouched(&state) } else { existing };
        if !before
            && background
            && let Some(m) = old
        {
            return Ok(m);
        }
        let is = if before {
            "before"
        } else if background {
            "waiting"
        } else {
            "open"
        };
        let mark = json!({"v":1, "is":is, "at":at, "app":app, "asked":false});
        let mut changes = vec![Change::Set { collection: SETTINGS, id: "firstStart".into(), value: mark.clone() }];
        if !before {
            let space = if let Some(sp) = state.spaces.first() {
                sp.id.to_string()
            } else {
                let sp = format!("sp-{}", js::random_letters(10));
                let (name, emoji, color) = FIRST_SPACE;
                changes.push(Change::Set { collection:"spaces",id:sp.clone(),value:json!({
                    "name":name,"emoji":emoji,"color":color,"order":0,"browser":crate::browsers::DEFAULT,"profile":null
                })});
                sp
            };
            if !background {
                let tabs = self.live("tabs");
                let mut order = 0.;
                for (id, mut tab) in tabs {
                    if tab["spaceId"] != space {
                        continue;
                    }
                    order = f64::max(order, tab["order"].as_f64().unwrap_or_default());
                    if tab["selected"] == true {
                        tab["selected"] = false.into();
                        changes.push(Change::Set { collection: "tabs", id, value: tab });
                    }
                }
                changes.push(Change::Set {
                    collection: "tabs",
                    id: format!("t-{}", js::random_letters(10)),
                    value: json!({
                        "url":"margin://start", "title":"Set Up", "spaceId":space, "order":order+1., "lastUsed":at,
                        "selected":true, "target":{"kind":"margin","page":"start"}
                    }),
                });
                changes.push(Change::Set { collection: "windows", id: "1".into(), value: json!({"spaceId":space}) });
            }
        }
        self.commit_saved(&changes).map_err(|_| Why::Save)?;
        Ok(mark)
    }
}
