//! The closed list of what an AI may ask Margin to do, and the check of each step against it.
//!
//! - One table ([`STEPS`]): a step's fields with what each may hold, its line in the instructions, and how it's taken
//!   back. Nothing that isn't in it can be asked for: an unknown step, field, value or id is refused with one line the AI
//!   can act on, never patched.
//! - What Margin asks the person first is decided here too ([`asks`]), from what the step would do now, in Margin's own
//!   words: an AI can't word the question, press it, or see it.
//! - Every action Margin has, the page's and the library's, has a place ([`PLACES`]): the step that reaches it, or that
//!   it's the person's own hand's only, or never an AI's. A new action without one fails a test.
//! - Never in the list: passwords, cookies, keys and sign-ins, arbitrary page code, submission, sharing,
//!   installing, files, private windows, Margin's own questions, and the AI's own settings.

use std::collections::HashSet;

use serde_json::Value;

use crate::json::{self, Object};
use crate::library::js;

use super::state_text::{Ids, Is, site};
use super::world::World;
use super::{count, cut};

/// Things in one step at most.
pub const THINGS_MAX: usize = 200;
/// More pages closed or put to sleep at once than this: asked first.
pub const CLOSED_UNASKED: usize = 10;
/// More pages opened at once than this: asked first.
pub const OPENED_UNASKED: usize = 8;

/// What a field may hold.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Holds {
    /// Actions for one press of an add-on, checked against STEPS too.
    Actions,
    /// Words, so many signs at most.
    Text(usize),
    /// One of these.
    OneOf(&'static [&'static str]),
    /// One of the browsers Margin works with, by its id in the table.
    Browser,
    /// An id of these kinds.
    Id(&'static [Is]),
    /// A list of them, so many at most.
    Ids(&'static [Is], usize),
    /// A list of texts: how many, how long.
    Texts(usize, usize),
    /// A whole number.
    Whole(i64, i64),
    /// On or off.
    Flag,
    /// An id of one kind, or one of these words.
    Place(&'static [Is], &'static [&'static str]),
}

/// How a step is taken back.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Back {
    /// It changes nothing: it looks, shows, or talks.
    Nothing,
    /// The library's own undo puts it back.
    Library,
    /// By the step's own record: the theme's row, the setting as it was.
    Kept,
    /// By doing the opposite.
    Opposite,
    /// Not at all: always asked first.
    Never,
}

pub struct Step {
    pub name: &'static str,
    /// Its fields: name, what it holds, whether it has to be there.
    pub fields: &'static [(&'static str, Holds, bool)],
    /// As the instructions write it.
    pub line: &'static str,
    pub back: Back,
}

impl Step {
    pub(super) fn available(&self, facts: &super::facts::Facts) -> bool {
        self.name != "add_on" || facts.add_ons
    }

    /// Its line in the instructions.
    pub fn told(&self, app: &str) -> String {
        self.line.replace("{app}", app).replace("{browsers}", &browsers().join("|"))
    }
}

/// The browsers' ids, from their table.
pub fn browsers() -> Vec<&'static str> {
    crate::browsers::ALL.iter().map(|b| b.id).collect()
}

const ANY_ROW: &[Is] = &[Is::Tab, Is::Pin, Is::Favorite];
const MOVED: &[Is] = &[Is::Tab, Is::Pin, Is::Favorite, Is::Folder, Is::Space];
const SPACE: &[Is] = &[Is::Space];

/// The fields a theme's change has that aren't in the table of the theme's own fields (facts.rs `fields`).
pub const THEME_STEPS: [&str; 2] = ["change_theme", "make_theme"];

pub const STEPS: &[Step] = &[
    Step {
        name: "add_on",
        fields: &[
            ("id", Holds::Text(64), false),
            ("name", Holds::Text(40), false),
            ("icon", Holds::OneOf(crate::library::add_ons::ICONS), false),
            ("steps", Holds::Actions, false),
            ("request", Holds::Text(crate::library::add_ons::REQUEST_MAX), false),
            ("place", Holds::OneOf(&["sidebar", "command"]), false),
            ("key", Holds::Text(4), false),
            ("on", Holds::Flag, false),
            ("remove", Holds::Flag, false),
        ],
        line: r#"{"do":"add_on","id":"existing id"?,"name":"Work"?,"icon":"work"?,"steps":[{"do":"open","what":["s2"]}]?,"request":"Translate this page"?,"key":"W"?,"place":"sidebar|command"?,"on":true?,"remove":true?}   Save a personal button. Prefer up to 8 ordinary steps. Only for work needing AI each time, give a request instead. For edits give id and changed fields only. key: letter or none."#,
        back: Back::Library,
    },
    Step {
        name: "find",
        fields: &[
            (
                "list",
                Holds::OneOf(&[
                    "tabs",
                    "open_tabs",
                    "other_copies",
                    "before_link",
                    "pins",
                    "favorites",
                    "folders",
                    "splits",
                    "archive",
                    "history",
                    "downloads",
                    "apps",
                    "link_rules",
                    "easels",
                    "site_looks",
                    "media",
                    "windows",
                ]),
                true,
            ),
            ("words", Holds::Text(100), false),
            ("space", Holds::Id(SPACE), false),
            ("unused_hours", Holds::Whole(0, 8760), false),
            ("limit", Holds::Whole(1, 200), false),
        ],
        line: r#"{"do":"find","list":"tabs|open_tabs|other_copies|before_link|pins|favorites|folders|splits|archive|history|downloads|apps|easels|link_rules|site_looks|media|windows","words":"…"?,"space":"s2"?,"unused_hours":24?}"#,
        back: Back::Nothing,
    },
    Step {
        name: "help",
        fields: &[("words", Holds::Text(200), true)],
        line: r#"{"do":"help","words":"…"}   settings, keys and features of {app}"#,
        back: Back::Nothing,
    },
    Step {
        name: "read_page",
        fields: &[
            ("id", Holds::Id(ANY_ROW), true),
            ("mode", Holds::OneOf(&["text", "outline", "selection", "table", "controls", "picture", "draft"]), false),
        ],
        line: r#"{"do":"read_page","id":"t4","mode":"text|outline|selection|table|controls|picture|draft"?}   First identify all tabs. Cite each source. picture is local OCR, draft a flag. Only approved page steps after reading."#,
        back: Back::Nothing,
    },
    Step {
        name: "act",
        fields: &[
            ("id", Holds::Id(ANY_ROW), true),
            ("op", Holds::OneOf(&["up", "down", "press", "fill", "choose"]), true),
            ("ref", Holds::Text(8), false),
            ("value", Holds::Text(200), false),
        ],
        line: r#"{"do":"act","id":"t4","op":"up|down|press|fill|choose","ref":"r1"?,"value":"…"?}   Inspect controls before each. Scroll without ref. Fill only user words. Never submit."#,
        back: Back::Never,
    },
    Step {
        name: "quote",
        fields: &[("id", Holds::Id(ANY_ROW), true), ("words", Holds::Text(400), true)],
        line: r#"{"do":"quote","id":"t4","words":"…"}   Check exact words in an excerpt before citing a deciding clause."#,
        back: Back::Nothing,
    },
    Step {
        name: "open",
        fields: &[
            ("what", Holds::Texts(20, 2048), true),
            ("where", Holds::OneOf(&["front", "background", "beside", "small", "new_window"]), false),
            ("space", Holds::Id(SPACE), false),
        ],
        line: r#"{"do":"open","what":["t4","https://…","words to search"],"where":"front|background|beside|small|new_window"?,"space":"s2"?}"#,
        back: Back::Opposite,
    },
    Step {
        name: "close",
        fields: &[
            ("ids", Holds::Ids(&[Is::Tab, Is::Pin, Is::Favorite, Is::Split, Is::Space], THINGS_MAX), true),
            ("how", Holds::OneOf(&["close", "sleep"]), false),
        ],
        line: r#"{"do":"close","ids":[],"how":"close|sleep"?}   an id of a space: all of its tabs"#,
        back: Back::Library,
    },
    Step {
        name: "move",
        fields: &[
            ("ids", Holds::Ids(MOVED, THINGS_MAX), true),
            ("to", Holds::Place(&[Is::Space, Is::Folder, Is::Tab], &["pins", "favorites", "tabs", "spaces"]), true),
            ("before", Holds::Id(MOVED), false),
        ],
        line: r#"{"do":"move","ids":[],"to":"pins|favorites|tabs|s2|f2","before":"t9"?}"#,
        back: Back::Library,
    },
    Step {
        name: "rename",
        fields: &[("id", Holds::Id(MOVED), true), ("name", Holds::Text(40), false), ("icon", Holds::Text(16), false)],
        line: r#"{"do":"rename","id":"t4","name":"…"?,"icon":"one emoji"?}"#,
        back: Back::Library,
    },
    Step {
        name: "make_folder",
        fields: &[
            ("name", Holds::Text(40), true),
            ("icon", Holds::Text(16), false),
            ("ids", Holds::Ids(&[Is::Tab, Is::Pin, Is::Favorite, Is::Folder], THINGS_MAX), false),
            ("space", Holds::Id(SPACE), false),
            ("inside", Holds::Id(&[Is::Folder]), false),
        ],
        line: r#"{"do":"make_folder","name":"…","ids":[],"space":"s2"?,"inside":"f2"?}"#,
        back: Back::Library,
    },
    Step {
        name: "make_space",
        fields: &[
            ("name", Holds::Text(40), true),
            ("icon", Holds::Text(16), false),
            ("color", Holds::Text(10), false),
            ("theme", Holds::Text(40), false),
            ("browser", Holds::Browser, false),
            ("open", Holds::Texts(20, 2048), false),
        ],
        line: r#"{"do":"make_space","name":"…","color":"…"?,"theme":"…"?,"browser":"{browsers}"?,"open":[]?}"#,
        back: Back::Library,
    },
    Step {
        name: "change_space",
        fields: &[
            ("space", Holds::Id(SPACE), true),
            ("name", Holds::Text(40), false),
            ("icon", Holds::Text(16), false),
            ("color", Holds::Text(10), false),
            ("theme", Holds::Text(40), false),
            ("browser", Holds::Browser, false),
        ],
        line: r#"{"do":"change_space","space":"s2","name":"…"?,"color":"…"?,"theme":"…"?,"browser":"…"?}"#,
        back: Back::Library,
    },
    Step {
        name: "split",
        fields: &[
            (
                "ids",
                Holds::Ids(
                    &[Is::Tab, Is::Pin, Is::Favorite, Is::App, Is::Split],
                    crate::library::state::MAX_SPLIT_PANES,
                ),
                true,
            ),
            ("shape", Holds::OneOf(&["columns", "rows", "grid", "main", "apart", "keep"]), false),
        ],
        line: r#"{"do":"split","ids":["t4","t9"],"shape":"columns|rows|grid|main|apart|keep"}   keep: first tab stays, replace only the opposite side with second tab"#,
        back: Back::Library,
    },
    Step {
        name: "page",
        fields: &[
            (
                "what",
                Holds::OneOf(&[
                    "back",
                    "forward",
                    "reload",
                    "stop",
                    "mute",
                    "unmute",
                    "play_pause",
                    "next_track",
                    "previous_track",
                    "picture_in_picture",
                    "copy_address",
                    "copy_as_markdown",
                    "duplicate",
                    "back_to_pinned",
                    "preview",
                ]),
                true,
            ),
            ("id", Holds::Id(ANY_ROW), false),
        ],
        line: r#"{"do":"page","what":"back|forward|reload|stop|mute|unmute|play_pause|next_track|previous_track|picture_in_picture|copy_address|copy_as_markdown|duplicate|back_to_pinned|preview","id":"t4"?}"#,
        back: Back::Nothing,
    },
    Step {
        name: "window",
        fields: &[(
            "what",
            Holds::OneOf(&["new", "close", "minimize", "full_page", "show_sidebar", "hide_sidebar"]),
            true,
        )],
        line: r#"{"do":"window","what":"new|close|minimize|full_page|show_sidebar|hide_sidebar"}"#,
        back: Back::Nothing,
    },
    Step {
        name: "delete",
        fields: &[(
            "ids",
            Holds::Ids(
                &[Is::Space, Is::Folder, Is::Favorite, Is::Pin, Is::Rule, Is::Archived, Is::Easel, Is::Visited],
                THINGS_MAX,
            ),
            true,
        )],
        line: r#"{"do":"delete","ids":[]}   spaces, folders, pins, favorites, archived tabs, easels, link rules"#,
        back: Back::Library,
    },
    Step {
        name: "bring_back",
        fields: &[("ids", Holds::Ids(&[Is::Archived], 50), false)],
        line: r#"{"do":"bring_back","ids":["r7"]?}   closed tabs; no ids: the last one"#,
        back: Back::Opposite,
    },
    Step {
        name: "change_setting",
        fields: &[("setting", Holds::Text(60), true), ("value", Holds::Text(500), false)],
        line: r#"{"do":"change_setting","setting":"its id","value":"…"}   no value: back to the default"#,
        back: Back::Kept,
    },
    Step {
        name: "link_rule",
        fields: &[("site", Holds::Text(200), true), ("space", Holds::Place(SPACE, &["none"]), true)],
        line: r#"{"do":"link_rule","site":"example.com","space":"s2|none"}   its links always open in that space"#,
        back: Back::Library,
    },
    Step {
        name: "site_look",
        fields: &[
            ("site", Holds::Text(253), true),
            ("colors", Holds::OneOf(&["original", "sepia", "cool", "gray", "vivid", "dimmer", "contrast"]), false),
            ("size", Holds::OneOf(&["80", "90", "100", "110", "125", "150", "175", "200"]), false),
            ("font", Holds::OneOf(&["default", "sans", "serif", "mono", "rounded"]), false),
            ("less_motion", Holds::Flag, false),
            ("hide_pictures", Holds::Flag, false),
        ],
        line: r#"{"do":"site_look","site":"example.com","colors":"original|sepia|cool|gray|vivid|dimmer|contrast"?,"size":"80|90|100|110|125|150|175|200"?,"font":"default|sans|serif|mono|rounded"?,"less_motion":true?,"hide_pictures":true?}   how one web site looks"#,
        back: Back::Kept,
    },
    Step {
        name: "show",
        fields: &[
            (
                "place",
                Holds::OneOf(&[
                    "settings",
                    "themes",
                    "history",
                    "archive",
                    "downloads",
                    "media",
                    "easels",
                    "site_looks",
                    "link_rules",
                    "spaces",
                    "brief",
                ]),
                true,
            ),
            ("words", Holds::Text(100), false),
        ],
        line: r#"{"do":"show","place":"settings|themes|history|archive|downloads|media|easels|spaces","words":"…"?}"#,
        back: Back::Nothing,
    },
    Step {
        name: "clear",
        fields: &[(
            "what",
            Holds::OneOf(&["history_last_hour", "history_today", "history_all", "command_bar", "archive"]),
            true,
        )],
        line: r#"{"do":"clear","what":"history_last_hour|history_today|history_all|command_bar|archive"}"#,
        back: Back::Never,
    },
    Step {
        name: "make_easel",
        fields: &[
            ("name", Holds::Text(40), true),
            ("ids", Holds::Ids(ANY_ROW, 60), false),
            ("note", Holds::Text(2000), false),
        ],
        line: r#"{"do":"make_easel","name":"…","ids":[],"note":"…"?}   a board with links to tabs"#,
        back: Back::Opposite,
    },
    Step {
        name: "draw_theme",
        fields: &[
            ("part", Holds::Text(120), true),
            ("name", Holds::Text(60), false),
            ("html", Holds::Text(49152), false),
            ("css", Holds::Text(24 * 1024), false),
            ("remove", Holds::Texts(24, 60), false),
        ],
        line: r#"{"do":"draw_theme","part":"…","name":"…"?,"html":"…"?,"css":"…"?,"remove":[]?}   hides, moves, adds or restyles anything drawn in the window: a bar, section, button, clock, icon. For a change to the window that no other step makes, however small, use this first and alone, before saying it can't be done. part alone asks for its template. Then the same part with changes and a short plain name."#,
        back: Back::Kept,
    },
    Step {
        name: "needs_drawing",
        fields: &[],
        line: r#"{"do":"needs_drawing"}   if the layout or button they ask for is beyond your theme steps, use this alone, first"#,
        back: Back::Nothing,
    },
    Step {
        name: "change_theme",
        fields: &[],
        line: r#"{"do":"change_theme", one or more of the fields under "The theme's fields"}   changes the theme they're on"#,
        back: Back::Kept,
    },
    Step {
        name: "make_theme",
        fields: &[("name", Holds::Text(40), true), ("from", Holds::Text(40), false)],
        line: r#"{"do":"make_theme","name":"…","from":"one of the themes"?, and the fields}   a new theme beside the ones they have"#,
        back: Back::Kept,
    },
    Step {
        name: "take_back",
        fields: &[
            ("changes", Holds::Texts(50, 20), false),
            ("to", Holds::Id(&[Is::Change]), false),
            ("keep", Holds::Texts(20, 30), false),
        ],
        line: "{\"do\":\"take_back\",\"changes\":[\"c3\"],\"keep\":[\"accent\"]?}   from the list of changes; [\"all\"] is the original\n{\"do\":\"take_back\",\"to\":\"c3\"}   everything after c3",
        back: Back::Kept,
    },
    Step {
        name: "put_back",
        fields: &[("changes", Holds::Ids(&[Is::Change], 50), true)],
        line: r#"{"do":"put_back","changes":["c3"]}"#,
        back: Back::Kept,
    },
    Step {
        name: "undo",
        fields: &[("id", Holds::Id(&[Is::Done]), false)],
        line: r#"{"do":"undo","id":"d1"?}   something else done in this chat"#,
        back: Back::Nothing,
    },
    Step {
        name: "ask",
        fields: &[("question", Holds::Text(120), true), ("choices", Holds::Texts(4, 60), true)],
        line: r#"{"do":"ask","question":"…","choices":["…","…"]}   only when a wish can really mean two things"#,
        back: Back::Nothing,
    },
    Step {
        name: "offer",
        fields: &[
            ("card", Holds::OneOf(&["feature", "problem", "set_up_browser", "allow_access", "default_browser"]), true),
            ("title", Holds::Text(80), false),
            ("text", Holds::Text(1200), false),
            ("why", Holds::Text(240), false),
            ("browser", Holds::Browser, false),
        ],
        line: r#"{"do":"offer","card":"feature|problem","title":"…","text":"…","why":"…"}   only when no other step can do even a part of it: a card to write to {app}'s makers; no names or addresses in it. why tells the person in one plain sentence what is missing and what comes closest"#,
        back: Back::Nothing,
    },
];

pub fn step(name: &str) -> Option<&'static Step> {
    STEPS.iter().find(|s| s.name == name)
}

/// A step that's in order: its row and its fields, as the AI wrote them, each one checked.
#[derive(Clone, Debug, PartialEq)]
pub struct Checked {
    pub name: &'static str,
    pub args: Object,
}

impl Checked {
    pub fn text(&self, key: &str) -> Option<&str> {
        json::string(self.args.get(key))
    }

    pub fn list(&self, key: &str) -> Vec<&str> {
        json::array(self.args.get(key)).into_iter().flatten().filter_map(Value::as_str).collect()
    }

    pub fn back(&self) -> Back {
        step(self.name).map_or(Back::Nothing, |s| s.back)
    }

    /// It only looks something up: its answer goes to the AI, the person sees no card.
    pub fn looks(&self) -> bool {
        matches!(self.name, "find" | "help" | "read_page")
    }
}

pub(crate) fn points_at(row: &Step, key: &str, holds: Holds) -> bool {
    matches!(holds, Holds::Id(_) | Holds::Ids(..) | Holds::Place(..))
        || matches!((row.name, key), ("open", "what") | ("make_space", "open"))
}

/// A row can have moved since its id was given out. Check again when the step would use it.
pub fn hidden(step: &Checked, ids: &Ids, w: &World, spaces: &[String]) -> bool {
    if spaces.is_empty() {
        return false;
    }
    let Some(row) = self::step(step.name) else { return true };
    if step.name == "add_on"
        && let Some(list) = step.args.get("steps").and_then(Value::as_array)
    {
        return list.iter().any(|raw| {
            let mut stored = Ids::default();
            crate::library::add_ons::unpack(raw, &mut stored)
                .and_then(|a| check(&a, &stored, w))
                .map_or(true, |step| hidden(&step, &stored, w, spaces))
        });
    }
    let state = w.library.state();
    let hidden = |id: &str| spaces.iter().any(|s| s == id);
    let tab = |id: &str| state.kept.get(id).is_some_and(|k| hidden(&k.space_id));
    if hidden(&w.space())
        && (THEME_STEPS.contains(&step.name)
            || matches!(step.name, "split" | "make_folder" | "draw_theme")
            || step.name == "open" && step.text("where") == Some("beside"))
    {
        return true;
    }
    if step.name == "page" && step.text("id").is_none() {
        let media =
            matches!(step.text("what"), Some("play_pause" | "next_track" | "previous_track" | "mute" | "unmute"));
        let playing = w.live.iter().find(|r| media && r.audible).map(|r| r.item.as_str());
        if playing.or_else(|| w.front()).is_some_and(tab) {
            return true;
        }
    }
    let private = |id: &str| match ids.real(id) {
        Some((Is::Space, real)) => hidden(real),
        Some((Is::Tab, real)) => tab(real),
        Some((Is::Pin, real)) => state.pins.iter().any(|p| *p.id == *real && hidden(&p.space_id)),
        Some((Is::Favorite, real)) => {
            state.kept.values().any(|k| k.favorite_id.as_deref() == Some(real) && hidden(&k.space_id))
        }
        Some((Is::Folder, real)) => state.folders.iter().any(|f| *f.id == *real && hidden(&f.space_id)),
        Some((Is::Split, real)) => state.splits.iter().any(|s| *s.id == *real && hidden(&s.space_id)),
        Some((Is::Archived, real)) => state.archive.iter().any(|a| *a.id == *real && hidden(&a.space_id)),
        Some((Is::Rule, real)) => state.air_traffic.iter().any(|r| *r.id == *real && hidden(&r.space_id)),
        Some((Is::Visited, real)) => {
            state.kept.values().any(|k| hidden(&k.space_id) && site(&k.url) == site(real))
                || state.pins.iter().any(|p| hidden(&p.space_id) && site(&p.url) == site(real))
        }
        _ => false,
    };
    row.fields.iter().any(|&(key, holds, _)| {
        points_at(row, key, holds) && (step.text(key).is_some_and(private) || step.list(key).into_iter().any(private))
    })
}

/// Resolve "new" before checking the id's kind, counting affected pages or asking for permission.
pub fn resolve_new(raw: &mut Object, id: &str) {
    let Some(row) = json::string(raw.get("do")).and_then(step) else { return };
    for &(key, holds, _) in row.fields {
        if !points_at(row, key, holds) {
            continue;
        }
        let Some(value) = raw.get_mut(key) else { continue };
        let replace = |v: &mut Value| {
            if v.as_str().is_some_and(|s| s.trim() == "new") {
                *v = id.into();
            }
        };
        if let Some(list) = value.as_array_mut() {
            list.iter_mut().for_each(replace);
        } else {
            replace(value);
        }
    }
}

/// A step the AI wrote, against the table: in order, or why not, in one line for it.
pub fn check(raw: &Object, ids: &Ids, world: &World) -> Result<Checked, String> {
    let name = json::string(raw.get("do")).unwrap_or("");
    let Some(row) = step(name).filter(|s| s.available(world.facts)) else {
        return Err(format!("There's no step called {}.", cut(&plain(name), 30)));
    };
    let theme = THEME_STEPS.contains(&row.name);
    let mut args = Object::new();
    for (key, value) in raw {
        if key == "do" || value.is_null() {
            continue;
        }
        let holds = row.fields.iter().find(|(k, ..)| k == key).map(|(_, holds, _)| *holds);
        let value = match holds {
            Some(Holds::Actions) => super::add_ons::pack(value, ids, world)?,
            Some(holds) => held(holds, value, ids).map_err(|why| format!("{name}: {key} {why}"))?,
            None if theme => super::carry::field(key, value, world.facts).map_err(|why| format!("{name}: {why}"))?,
            None => return Err(format!("{name} has no {}.", cut(&plain(key), 30))),
        };
        args.insert(key.clone(), value);
    }
    if let Some((key, ..)) = row.fields.iter().find(|(k, _, needed)| *needed && !args.contains_key(*k)) {
        return Err(format!("{name} needs {key}."));
    }
    let step = Checked { name: row.name, args };
    whole(&step, world)?;
    Ok(step)
}

/// What one field says that another has to agree with.
fn whole(step: &Checked, world: &World) -> Result<(), String> {
    let some = |keys: &[&str]| keys.iter().any(|k| step.args.contains_key(*k));
    match step.name {
        "add_on" => super::add_ons::edit(step, world).map(|_| ()),
        "act"
            if some(&["ref"]) != matches!(step.text("op"), Some("press" | "fill" | "choose"))
                || some(&["value"]) != matches!(step.text("op"), Some("fill" | "choose")) =>
        {
            Err("Wrong fields for this page operation.".into())
        }
        "rename" if !some(&["name", "icon"]) => Err("rename needs a name or an icon.".into()),
        "change_space" if step.args.len() < 2 => Err("change_space needs something to change.".into()),
        "change_theme" if step.args.is_empty() => Err("change_theme needs at least one of the theme's fields.".into()),
        "site_look" if !some(&["colors", "size", "font", "less_motion", "hide_pictures"]) => {
            Err("site_look needs something to change.".into())
        }
        "take_back" if !some(&["changes", "to"]) => Err("take_back needs changes, or to.".into()),
        "split" if step.text("shape") == Some("keep") && step.list("ids").len() != 2 => {
            Err("Keep takes two tabs.".into())
        }
        "split" if step.text("shape") != Some("apart") && step.list("ids").len() < 2 => {
            Err("split needs two things or more.".into())
        }
        "ask" if step.list("choices").len() < 2 => Err("ask needs two choices or more.".into()),
        "offer" if matches!(step.text("card"), Some("feature" | "problem")) && step.text("title").is_none() => {
            Err("offer needs a title.".into())
        }
        "change_setting" => {
            let id = step.text("setting").unwrap_or("").trim_matches(['[', ']']);
            let Some(setting) = world.facts.setting(id).filter(|f| !off_limits(&f.id)) else {
                return Err(format!("There's no setting {}. help lists them.", cut(&plain(id), 40)));
            };
            match step.text("value") {
                Some(v) if setting.read(v).is_none() => {
                    let line = setting.line(&world.settings());
                    Err(format!("{} isn't one of its values. {line}", cut(&plain(v), 40)))
                }
                _ => Ok(()),
            }
        }
        "make_space" | "change_space" | "make_theme" => {
            for key in ["theme", "from"] {
                if let Some(name) = step.text(key)
                    && world.theme_called(name).is_none()
                {
                    return Err(format!(
                        "There's no theme called {}. There are: {}. If none is it, ask which they mean.",
                        cut(&plain(name), 40),
                        world.theme_names().join(", ")
                    ));
                }
            }
            if let Some(color) = step.text("color")
                && super::carry::color(color).is_none()
            {
                return Err(format!(
                    "{} isn't a color {} knows. Write it as #rrggbb.",
                    cut(&plain(color), 20),
                    super::APP_NAME
                ));
            }
            Ok(())
        }
        _ => Ok(()),
    }
}

/// A word of the AI's own, for a line that goes back to it: no signs that could mean something else there.
fn plain(word: &str) -> String {
    word.chars().filter(|c| c.is_alphanumeric() || " _-.#".contains(*c)).collect()
}

fn held(holds: Holds, value: &Value, ids: &Ids) -> Result<Value, String> {
    let one_id = |v: &Value, kinds: &[Is]| -> Result<Value, String> {
        let id = v.as_str().map(str::trim).ok_or("isn't an id.")?;
        match ids.real(id) {
            Some((is, _)) if kinds.contains(&is) => Ok(id.into()),
            Some(_) => Err(format!("can't be {id}.")),
            None => Err(format!("names {}, which doesn't exist.", cut(&plain(id), 20))),
        }
    };
    let as_text = |v: &Value| match v {
        Value::String(s) => Some(s.trim().to_owned()),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    };
    // (One thing where a list is wanted is a list of one.)
    let as_list = |v: &Value| v.as_array().cloned().unwrap_or_else(|| vec![v.clone()]);
    match holds {
        Holds::Actions => Err("needs a list of actions.".into()),
        Holds::Text(most) => {
            let text = as_text(value).filter(|t| !t.is_empty()).ok_or("has to be a text.")?;
            if text.chars().count() > most {
                return Err(format!("is longer than {most} signs."));
            }
            Ok(text.into())
        }
        Holds::OneOf(words) => {
            let said = as_text(value).ok_or("has to be one of its words.")?.to_lowercase();
            words
                .iter()
                .find(|w| **w == said)
                .map(|w| Value::from(*w))
                .ok_or_else(|| format!("can be {}, not {}.", words.join(", "), cut(&plain(&said), 30)))
        }
        Holds::Browser => {
            let said = as_text(value).ok_or("has to be one of its words.")?.to_lowercase();
            let known = crate::browsers::get(&said).map(|b| Value::from(b.id));
            known.ok_or_else(|| format!("can be {}, not {}.", browsers().join(", "), cut(&plain(&said), 30)))
        }
        Holds::Id(kinds) => one_id(value, kinds),
        Holds::Ids(kinds, most) => {
            let mut out: Vec<Value> = Vec::new();
            for v in as_list(value) {
                let id = one_id(&v, kinds)?;
                if !out.contains(&id) {
                    out.push(id);
                }
            }
            if out.len() > most {
                return Err(format!("has more than {most} things."));
            }
            Ok(Value::Array(out))
        }
        Holds::Texts(most, long) => {
            let list = as_list(value);
            if list.len() > most {
                return Err(format!("has more than {most} things."));
            }
            let mut out = Vec::new();
            for v in &list {
                let text = as_text(v).filter(|t| !t.is_empty()).ok_or("has to be a list of texts.")?;
                if text.chars().count() > long {
                    return Err(format!("has one longer than {long} signs."));
                }
                out.push(text.into());
            }
            Ok(Value::Array(out))
        }
        Holds::Whole(least, most) => {
            let n = json::int(Some(value)).or_else(|| value.as_str().and_then(|s| s.trim().parse().ok()));
            n.filter(|n| (least..=most).contains(n))
                .map(Value::from)
                .ok_or_else(|| format!("has to be a number from {least} to {most}."))
        }
        Holds::Flag => value.as_bool().map(Value::from).ok_or_else(|| "has to be true or false.".into()),
        Holds::Place(kinds, words) => {
            let said = as_text(value).unwrap_or_default();
            match words.iter().find(|w| **w == said) {
                Some(word) => Ok((*word).into()),
                None => one_id(value, kinds).map_err(|why| format!("{why} It can be {} or an id.", words.join(", "))),
            }
        }
    }
}

// ---- what Margin asks first ------------------------------------------------------------------------------------------

/// A question of Margin's to the person before a step: its words, what it's about, the button that does it.
#[derive(Clone, Debug, PartialEq)]
pub struct Question {
    pub title: String,
    pub text: String,
    pub yes: String,
}

/// What the chat knows that decides whether something has to be asked.
#[derive(Default)]
pub struct Said {
    /// The words and rows the person gave us for this question.
    pub typed: String,
    pub about: HashSet<String>,
    /// A page was read in this chat: what's in it may be behind the AI's next search.
    pub read: bool,
    /// Count across steps so a large change split into small steps still asks first.
    pub opened: usize,
    pub closed: usize,
    pub moved: usize,
    pub deleted: usize,
}

/// Whether Margin asks the person before this step, and how. Never softer than a press of the same thing by hand.
pub fn asks(step: &Checked, ids: &Ids, world: &World, said: &Said) -> Option<Question> {
    let state = world.library.state();
    let ask = |title: String, text: &str, yes: &str| Some(Question { title, text: text.into(), yes: yes.into() });
    let named = |id: &str| ids.real(id).map(|(is, real)| super::carry::name_of(&state, is, real)).unwrap_or_default();
    match step.name {
        "close" => {
            let items = super::carry::pages(step, ids, world);
            let sleep = step.text("how") == Some("sleep");
            let mut apps: Vec<String> = items
                .iter()
                .filter_map(|i| state.kept.get(i.as_str()))
                .filter(|k| matches!(k.target, crate::library::state::LibTarget::App { .. }) && world.is_open(&k.id))
                .map(|k| cut(&k.title, 40))
                .collect();
            apps.dedup();
            if said.closed + items.len() > CLOSED_UNASKED {
                let titles: Vec<String> = items
                    .iter()
                    .take(4)
                    .filter_map(|i| state.kept.get(i.as_str()))
                    .map(|k| cut(&k.title, 40))
                    .collect();
                let mut text = titles.join(", ");
                if items.len() > titles.len() {
                    text.push_str(&format!(", and {} more.", items.len() - titles.len()));
                }
                if !apps.is_empty() {
                    text.push_str(&format!(" This also quits {}.", apps.join(" and ")));
                }
                let tabs = count(items.len(), "tab", "tabs");
                let button = count(items.len(), "Tab", "Tabs");
                let (title, yes) = if sleep {
                    (format!("Put {tabs} to sleep?"), format!("Put {button} to Sleep"))
                } else {
                    (format!("Close {tabs}?"), format!("Close {button}"))
                };
                return ask(title, &text, &yes);
            }
            match apps.as_slice() {
                [] => None,
                [one] => ask(format!("Quit {one}?"), "Its window closes too.", &format!("Quit {one}")),
                more => ask(format!("Quit {}?", more.join(" and ")), "Their windows close too.", "Quit Them"),
            }
        }
        "open" | "make_space" => {
            let what = if step.name == "open" { step.list("what") } else { step.list("open") };
            let pages = opened(step, ids, world);
            let mut review = Vec::new();
            for w in what {
                match reach(w, ids) {
                    Reach::Address(url) if !known(&url, said, world) => review.push((url, false)),
                    Reach::Search if said.read => {
                        review.push((w.to_owned(), true));
                    }
                    _ => {}
                }
            }
            if pages == 1
                && let Some((text, search)) = review.first()
            {
                return if *search {
                    ask("Search the web for this?".into(), text, "Search")
                } else {
                    ask("Open this page?".into(), text, "Open It")
                };
            }
            if !review.is_empty() || said.opened + pages > OPENED_UNASKED {
                let text = review
                    .into_iter()
                    .map(|(s, search)| if search { format!("Search for “{s}”") } else { s })
                    .collect::<Vec<_>>()
                    .join("\n");
                let pages = count(pages, "page", "pages");
                return ask(format!("Open {pages}?"), &text, "Open");
            }
            None
        }
        "move" | "make_folder" => {
            let list = step.list("ids");
            if said.moved + list.len() <= CLOSED_UNASKED || list.is_empty() {
                return None;
            }
            let things = count(list.len(), "thing", "things");
            let names = list.iter().take(4).map(|id| named(id)).collect::<Vec<_>>().join(", ");
            ask(format!("Move {things}?"), &names, "Move")
        }
        "clear" => {
            let (what, yes) = match step.text("what") {
                Some("history_last_hour") => ("the last hour of your history", "Clear the Last Hour"),
                Some("history_today") => ("today's history", "Clear Today"),
                Some("history_all") => ("all of your history", "Clear All History"),
                Some("command_bar") => ("what the command bar learned", "Clear What It Learned"),
                _ => ("the whole archive", "Clear the Archive"),
            };
            ask(format!("Clear {what}?"), "This can't be taken back.", yes)
        }
        "delete" => {
            let of = |kind: Is| {
                step.list("ids").into_iter().filter(move |id| ids.real(id).is_some_and(|(is, _)| is == kind))
            };
            let targets = step.list("ids");
            if targets.len() > 1 && [Is::Space, Is::Easel, Is::Visited].into_iter().any(|k| of(k).next().is_some()) {
                let lines = targets
                    .iter()
                    .map(|id| match ids.real(id) {
                        Some((Is::Easel, real)) => format!("Easel “{}”", super::carry::easel_name(world, real)),
                        Some((Is::Visited, _)) => format!("History for {}", named(id)),
                        Some((Is::Space, _)) => format!("Space “{}”", named(id)),
                        _ => named(id),
                    })
                    .collect::<Vec<_>>();
                return ask(format!("Delete {} things?", targets.len()), &lines.join("\n"), "Delete");
            }
            if let Some(space) = of(Is::Space).next() {
                let name = named(space);
                let real = ids.real(space).map(|(_, r)| r.to_owned()).unwrap_or_default();
                let pins = state.pins.iter().filter(|p| *p.space_id == *real).count();
                let tabs = state.kept.values().filter(|k| *k.space_id == *real && k.pinned_by.is_none()).count();
                let to = state.spaces.iter().find(|s| *s.id != *real).map_or(String::new(), |s| s.name.to_string());
                let text = format!(
                    "Its {} and {} go to {}.",
                    count(pins, "pin", "pins"),
                    count(tabs, "tab", "tabs"),
                    cut(&to, 40)
                );
                return ask(format!("Delete {name}?"), &text, &format!("Delete {name}"));
            }
            if let Some(easel) = of(Is::Easel).next() {
                let name = ids.real(easel).map(|(_, id)| super::carry::easel_name(world, id)).unwrap_or_default();
                return ask(format!("Delete the easel “{name}”?"), "This can't be taken back.", "Delete Easel");
            }
            if let Some(page) = of(Is::Visited).next() {
                let site = named(page);
                return ask(format!("Take {site} out of your history?"), "This can't be taken back.", "Take It Out");
            }
            let n = step.list("ids").len();
            (said.deleted + n > CLOSED_UNASKED).then(|| Question {
                title: format!("Delete {}?", count(n, "thing", "things")),
                text: step
                    .list("ids")
                    .iter()
                    .take(4)
                    .map(|id| named(id))
                    .filter(|n| !n.is_empty())
                    .collect::<Vec<_>>()
                    .join(", "),
                yes: format!("Delete {n}"),
            })
        }
        // turn::pages binds the approval to the actual document and operation.
        "read_page" | "act" => ask("Allow page access?".into(), "Review the current page first.", "Review"),
        "find" if step.text("list") == Some("downloads") => {
            ask("Show the names of your downloads?".into(), "They go to the AI you chose.", "Show Them")
        }
        "change_setting" => {
            let id = step.text("setting").unwrap_or("").trim_matches(['[', ']']);
            match (id, step.text("value")) {
                ("keepHistory", Some(v))
                    if world.facts.setting(id).and_then(|s| s.read(v)) == Some(Value::Bool(false)) =>
                {
                    ask(
                        "Stop keeping history?".into(),
                        "Pages you visit from now on aren't kept.",
                        "Stop Keeping History",
                    )
                }
                ("defaultBrowser", _) => {
                    ask("Change what opens your links?".into(), "macOS asks you too.", "Change It")
                }
                ("openAtSignIn", _) => ask("Change what opens when you sign in?".into(), "", "Change It"),
                ("updateChannel", Some(v)) if v.eq_ignore_ascii_case("nightly") => ask(
                    "Get a new version most nights?".into(),
                    "They have the newest work, and some of it may break.",
                    "Get Nightlies",
                ),
                ("errorReports", Some(v))
                    if world.facts.setting(id).and_then(|s| s.read(v)) == Some(Value::Bool(true)) =>
                {
                    ask(
                        "Send error reports?".into(),
                        "Only where in Margin's code it was, and which Margin and macOS you have.",
                        "Send Them",
                    )
                }
                _ => None,
            }
        }
        _ => None,
    }
}

/// What one entry of `open` names.
#[derive(Clone, Debug, PartialEq)]
pub enum Reach {
    Id(Is, String),
    New,
    Address(String),
    Search,
    /// An id that was never given, or an address that isn't the web's.
    Nothing,
}

pub fn reach(what: &str, ids: &Ids) -> Reach {
    let what = what.trim();
    if what == "new" {
        return Reach::New;
    }
    if let Some((is, real)) = ids.real(what) {
        return Reach::Id(is, real.to_owned());
    }
    let short_id = what.len() <= 5
        && what.starts_with(|c: char| c.is_ascii_lowercase())
        && what[1..].bytes().all(|b| b.is_ascii_digit())
        && what.len() > 1;
    if short_id {
        return Reach::Nothing;
    }
    let low = what.to_ascii_lowercase();
    if low.starts_with("http://") || low.starts_with("https://") {
        return js::url_parts(what).map_or(Reach::Nothing, |_| Reach::Address(what.to_owned()));
    }
    // (Any other kind of address, a file's or a script's, is never opened.)
    if what.contains("://")
        || ["javascript:", "data:", "file:", "about:", "margin:", "mailto:", "tel:"].iter().any(|k| low.starts_with(k))
    {
        return Reach::Nothing;
    }
    let host = what.split(['/', '?', '#']).next().unwrap_or("");
    // (A colon there is a port's, or of an address of some app: never one of a site.)
    let port = host.split_once(':').is_none_or(|(_, p)| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()));
    if !what.contains(char::is_whitespace)
        && port
        && host.contains('.')
        && !host.ends_with('.')
        && !host.starts_with('.')
    {
        let url = format!("https://{what}");
        if js::url_parts(&url).is_some_and(|p| !p.hostname.is_empty()) {
            return Reach::Address(url);
        }
    }
    Reach::Search
}

/// A folder stands for as many pages as this step opens from it.
pub fn opened(step: &Checked, ids: &Ids, world: &World) -> usize {
    let key = match step.name {
        "open" => "what",
        "make_space" => "open",
        _ => return 0,
    };
    let state = world.library.state();
    step.list(key)
        .iter()
        .map(|one| match ids.real(one) {
            Some((Is::Folder, real)) => {
                state.pins.iter().filter(|p| p.folder_id.as_deref() == Some(real)).take(20).count()
            }
            _ => 1,
        })
        .sum()
}

/// An address that opens by itself: the person typed it, Margin has it, or it's a bare site (nothing can be carried out
/// in one).
fn known(url: &str, said: &Said, world: &World) -> bool {
    let Some(parts) = js::url_parts(url) else { return false };
    let bare = matches!(parts.pathname.as_str(), "" | "/") && parts.search.is_empty() && !url.contains(['#', '@']);
    // (A name before the site can carry words too: only a short one is bare.)
    if !said.read && bare && parts.hostname.split('.').count() <= 4 && parts.hostname.len() <= 60 {
        return true;
    }
    // A page identity drops credentials and the fragment. Here both can carry private words.
    let Ok(asked) = url::Url::parse(url) else { return false };
    let same = |u: &str| url::Url::parse(u).is_ok_and(|v| v == asked);
    if said.typed.split_whitespace().any(|w| {
        let w = w.trim_matches(|c: char| "\"'“”()<>,".contains(c)).trim_end_matches('.');
        same(w) || (!w.contains("://") && same(&format!("https://{w}")))
    }) {
        return true;
    }
    let state = world.library.state();
    state.kept.values().any(|k| same(&k.url))
        || state.pins.iter().any(|p| same(&p.url))
        || state.favorites.iter().any(|f| same(&f.url))
        || state.archive.iter().any(|a| same(&a.url))
}

/// The bare site of a `link_rule` or a `site_look`.
pub fn bare_site(said: &str) -> Option<String> {
    let said = said.trim().trim_end_matches('/');
    let url = if said.contains("://") { said.to_owned() } else { format!("https://{said}") };
    let parts = js::url_parts(&url)?;
    let host = site(&url);
    (host.contains('.') && !host.contains('*') && !parts.hostname.is_empty()).then_some(host)
}

// ---- a place for every action ------------------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Place {
    /// The step that reaches it.
    By(&'static str),
    /// Only the person's own hand: it opens, closes or fills a menu, a field or a panel.
    Hand,
    /// Never an AI's: it answers a question Margin asks the person, starts the AI itself, or is the app's own.
    Never,
}

/// Every action of the page (ui/actions.ts `ACTIONS`) and of the library (`ACTION_NAMES`), by its place.
pub const PLACES: &[(Place, &[&str])] = &[
    (
        Place::By("open"),
        &[
            "tab.activate",
            "tab.new",
            "pin.open",
            "favorite.open",
            "space.switch",
            "space.new",
            "preview.openIn",
            "preview.split",
            "newSpace.open",
            "media.focus",
            "preview.expand",
            "preview.setSpace",
            "quickTab.open",
            "quickBar.open",
            "quickBar.openIn",
            "split.open",
            "split.focus",
            "activateTab",
            "newTab",
            "openFavorite",
            "openMarginPage",
            "openPin",
            "openSplit",
            "setSpace",
        ],
    ),
    (
        Place::By("close"),
        &[
            "tab.close",
            "tab.unload",
            "today.clear",
            "media.dismiss",
            "preview.close",
            "quickBar.close",
            "clearToday",
            "closeTab",
            "unloadTab",
        ],
    ),
    (
        Place::By("move"),
        &[
            "tab.pin",
            "tab.unpin",
            "tab.moveToSpace",
            "tab.nest",
            "tab.move",
            "tab.pinAt",
            "pin.move",
            "pin.moveToSpace",
            "pin.toTabs",
            "pin.toTabsAt",
            "favorite.add",
            "favorite.addPin",
            "favorite.addAt",
            "favorite.addPinAt",
            "favorite.pinAt",
            "favorite.toTabs",
            "favorite.toTabsAt",
            "favorite.move",
            "folder.move",
            "folder.nest",
            "folder.moveToSpace",
            "space.move",
            "addFavorite",
            "moveFavorite",
            "moveFolder",
            "movePin",
            "moveTab",
            "moveTabToSpace",
            "moveToSpace",
            "nestFolder",
            "orderSpaces",
            "pinFavorite",
            "pinTab",
            "unpin",
        ],
    ),
    (
        Place::By("rename"),
        &[
            "tab.setTitle",
            "pin.setTitle",
            "favorite.setTitle",
            "folder.setIcon",
            "folder.setName",
            "space.setName",
            "renameFavorite",
            "renameFolder",
            "renamePin",
            "renameSpace",
            "renameTab",
            "setFolderIcon",
        ],
    ),
    (
        Place::By("make_folder"),
        &["folder.new", "folder.newIn", "folder.newWithTab", "folder.newWithPin", "createFolder"],
    ),
    (Place::By("make_space"), &["newSpace.create", "createSpace"]),
    (
        Place::By("change_space"),
        &[
            "space.update",
            "space.setTheme",
            "space.setBackground",
            "space.setProfile",
            "setSpaceProfile",
            "setSpaceTheme",
        ],
    ),
    (
        Place::By("split"),
        &[
            "pin.separate",
            "split.add",
            "split.addPin",
            "split.addFavorite",
            "split.addPane",
            "split.drop",
            "split.dropPin",
            "split.dropFavorite",
            "split.new",
            "split.breakOut",
            "split.separate",
            "split.remove",
            "split.closePane",
            "split.swap",
            "split.toggleAxis",
            "split.swapPanes",
            "split.arrange",
            "addToSplit",
            "arrangeSplit",
            "breakOutSplit",
            "createSplit",
            "removeFromSplit",
            "separatePin",
            "swapSplit",
            "toggleSplitAxis",
        ],
    ),
    (
        Place::By("page"),
        &[
            "tab.copyUrl",
            "tab.markdown",
            "tab.preview",
            "tab.duplicate",
            "tab.mute",
            "pin.reset",
            "pin.copyUrl",
            "favorite.reset",
            "favorite.copyUrl",
            "nav.back",
            "nav.forward",
            "nav.reload",
            "nav.stop",
            "nav.reloadOrStop",
            "folder.copyLinks",
            "media.toggle",
            "media.prev",
            "media.next",
            "media.mute",
            "preview.copyUrl",
            "preview.back",
            "preview.forward",
            "preview.reload",
            "pip.open",
            "quickBar.copy",
            "duplicateTab",
            "mediaControl",
            "muteTab",
            "navigateTab",
            "resetFavorite",
            "resetPin",
        ],
    ),
    (
        Place::By("delete"),
        &[
            "favorite.remove",
            "folder.delete",
            "space.askDelete",
            "space.delete",
            "archive.remove",
            "palette.forget",
            "deleteFolder",
            "deleteSpace",
            "removeArchive",
            "removeFavorite",
        ],
    ),
    (Place::By("bring_back"), &["archive.restore", "archive.restoreLast", "restoreArchive", "restoreLastArchive"]),
    (
        Place::By("link_rule"),
        &[
            "linkRules.addHost",
            "linkRules.remove",
            "linkRules.toggle",
            "addAirTrafficRule",
            "removeAirTrafficRule",
            "toggleAirTrafficRule",
        ],
    ),
    (Place::By("change_setting"), &["toolbar.toggle"]),
    (
        Place::By("window"),
        &[
            "sidebar.toggle",
            "quickBar.minimize",
            "quickBar.zoom",
            "window.close",
            "window.minimize",
            "window.minimise",
            "window.fullscreen",
            "window.new",
        ],
    ),
    (
        Place::By("show"),
        &[
            "palette.open",
            "archive.open",
            "activity.history",
            "activity.media",
            "activity.downloads",
            "boost.gallery",
            "boost.open",
            "easel.open",
            "library.open",
            "library.section",
            "library.searchHistory",
            "settings.open",
            "themes.open",
            "import.open",
            "setup.open",
            "settings.category",
            "settings.show",
        ],
    ),
    (Place::By("clear"), &["archive.clear"]),
    (Place::By("make_easel"), &["tab.easel", "easel.new", "folder.easel"]),
    (Place::By("undo"), &["toast.run", "undo"]),
    (
        Place::Hand,
        &[
            "site.controls",
            "tab.keepOpen",
            "library.filter",
            "tab.rename",
            "pin.rename",
            "favorite.rename",
            "folder.toggle",
            "folder.rename",
            "folder.icon",
            "space.edit",
            "space.rename",
            "space.icon",
            "space.editBackground",
            "picker.run",
            "space.menu",
            "palette.close",
            "palette.run",
            "palette.scope",
            "menu.open",
            "menu.run",
            "menu.close",
            "editor.save",
            "editor.cancel",
            "editor.delete",
            "editor.color",
            "editor.theme",
            "editor.profile",
            "pins.toggle",
            "quickTab.pick",
            "library.close",
            "newSpace.cancel",
            "newSpace.theme",
            "newSpace.color",
            "newSpace.profile",
            "quickBar.menu",
            "split.resize",
            "notice.close",
            "launcher.more",
            "resizeSplit",
            "setFolderOpen",
        ],
    ),
    (
        Place::Never,
        &[
            "tab.ask",
            // Opening, showing and closing a private window all stay with the person.
            "private.new",
            "private.show",
            "private.close",
            "private.tab",
            "private.pin",
            "private.favorite",
            "private.archived",
            "private.preview",
            "notice.run",
            "prompt.run",
            "prompt.close",
            "settings.run",
            // (It ends Margin, and what's under way in it.)
            "update.restart",
            "update.notes",
            "update.hide",
            "addItem",
            "updateItem",
            "itemClosed",
            "removeItem",
            "forgetWindow",
            "forgetTheme",
            "routeUrl",
            // (The chat's own and the theme editor's: an AI neither opens nor closes what it's asked in.)
            "ask.toggle",
            "theme.edit",
            "theme.changes",
        ],
    ),
];

pub fn place(action: &str) -> Option<Place> {
    PLACES.iter().find(|(_, names)| names.contains(&action)).map(|(p, _)| *p)
}

/// The settings an AI may never change, whatever the facts say: which AI it is and what it may do.
pub fn off_limits(setting: &str) -> bool {
    let low = setting.to_lowercase();
    if low == "askbeforequit" {
        return false;
    }
    ["ask", "ai.", "brief", "intelligence", "smart"].iter().any(|k| low.starts_with(k))
        || low == "ai"
        || setting.strip_prefix("ai").is_some_and(|s| s.starts_with(char::is_uppercase))
}

#[cfg(test)]
#[path = "steps_tests.rs"]
mod tests;
