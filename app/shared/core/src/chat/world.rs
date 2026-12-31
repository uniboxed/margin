//! What the machine sees of Margin at one moment: the library, the window it's asked from, the facts. Given with each
//! call and never kept, so nothing in the chat can grow old.

use serde_json::Value;

use crate::json::{self, Object};
use crate::library::{Library, toolbar};
use crate::session::LiveRow;
use crate::session::app_settings::SETTINGS;

use super::facts::{Facts, Kind, squeezed};

pub struct World<'a> {
    pub library: &'a Library,
    pub facts: &'a Facts,
    /// The window it's asked from.
    pub window: i64,
    /// Its open rows, as its sidebar has them.
    pub live: Vec<LiveRow>,
    pub now: f64,
    /// The theme that window wears, as the page says it: null: not said.
    pub theme: Theme,
    /// The language the person writes in, by the system's own finder ("English"); none: not known.
    pub language: Option<String>,
    /// Things only the app knows, for the lists `downloads`, `apps` and `media`: rows as `{ id, name, … }`.
    pub lists: Object,
}

/// The theme worn and what was changed about it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Theme {
    pub id: String,
    pub name: String,
    /// Its fields now, in the table's order.
    pub fields: Vec<(String, String)>,
    pub changes: Vec<Change>,
}

/// One row of its changes.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Change {
    pub id: String,
    pub name: String,
    /// What its parts change (`rows`, `accent`).
    pub parts: Vec<String>,
    pub by_hand: bool,
    pub at: f64,
    pub on: bool,
}

impl Theme {
    /// `{ id, name, fields: { rows: "roomy" }, changes: [{ id, name, parts: ["rows"], by: "hand", at, on }] }`.
    pub fn from_json(v: Option<&Value>) -> Theme {
        let Some(o) = json::object(v) else { return Theme::default() };
        let text = |o: &Object, k: &str| json::string(o.get(k)).unwrap_or("").to_owned();
        let part = |v: &Value| match v {
            Value::String(s) => Some(s.clone()),
            Value::Object(p) => json::string(p.get("what")).map(str::to_owned),
            _ => None,
        };
        Theme {
            id: text(o, "id"),
            name: text(o, "name"),
            fields: json::object(o.get("fields"))
                .into_iter()
                .flatten()
                .map(|(k, v)| (k.clone(), v.as_str().map_or_else(|| v.to_string(), str::to_owned)))
                .collect(),
            changes: json::array(o.get("changes"))
                .into_iter()
                .flatten()
                .filter_map(Value::as_object)
                // A made theme's first row is its original look. Ask can only offer to undo later edits.
                .filter(|c| json::boolean(c.get("fixed")) != Some(true))
                .map(|c| Change {
                    id: text(c, "id"),
                    name: text(c, "name"),
                    parts: json::array(c.get("parts")).into_iter().flatten().filter_map(part).collect(),
                    by_hand: json::string(c.get("by")) == Some("hand"),
                    at: json::num(c.get("at")).unwrap_or(0.0),
                    on: json::boolean(c.get("on")) != Some(false),
                })
                .filter(|c| !c.id.is_empty())
                .collect(),
        }
    }
}

impl World<'_> {
    /// The space its window shows.
    pub fn space(&self) -> String {
        let state = self.library.state();
        let shown = state.windows.get(&self.window.to_string()).map(|s| s.to_string());
        shown
            .filter(|id| state.spaces.iter().any(|s| *s.id == **id))
            .or_else(|| state.spaces.first().map(|s| s.id.to_string()))
            .unwrap_or_default()
    }

    /// The item in front of it.
    pub fn front(&self) -> Option<&str> {
        self.live.iter().find(|r| r.active).map(|r| r.item.as_str())
    }

    pub fn is_open(&self, item: &str) -> bool {
        self.live.iter().any(|r| r.item == item)
    }

    /// The theme called that, one of the person's own first: its id and its name.
    pub fn theme_called(&self, name: &str) -> Option<(String, String)> {
        let asked = squeezed(name);
        let own = self.own_themes().find(|(id, name)| squeezed(name) == asked || *id == name.trim());
        own.or_else(|| self.facts.theme(name).map(|t| (t.id.clone(), t.name.clone())))
    }

    /// What the themes there are are called, the person's own first.
    pub fn theme_names(&self) -> Vec<String> {
        self.own_themes().map(|(_, name)| name).chain(self.facts.of(Kind::Theme).map(|t| t.name.clone())).collect()
    }

    fn own_themes(&self) -> impl Iterator<Item = (String, String)> {
        crate::library::made_themes::listed(self.library)
            .into_iter()
            .filter_map(|v| Some((v.get("id")?.as_str()?.to_owned(), v.get("name")?.as_str()?.to_owned())))
    }

    /// The person's settings (only what isn't as it comes), the toolbar's as it is in the theme in front (library/toolbar.rs).
    pub fn settings(&self) -> Object {
        let mut settings = self.library.live(SETTINGS);
        if !self.theme.id.is_empty() {
            settings.insert(toolbar::SETTING.into(), self.library.toolbar_shown(&self.theme.id).into());
        }
        settings
    }
}
