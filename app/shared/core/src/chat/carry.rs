//! A step made into requests: the very ones the page sends when a person presses the same thing (session/ui.rs), so
//! nothing an AI asks for goes round a rule that holds for a person, and undo is the same undo.
//!
//! A step can need what a request before it made (a folder's tabs need the folder): such a value stands in the payload as
//! `{ "$": 0, "at": "spaceId" }`, the result of the step's first request, and is filled in when that's done ([`fill`]).
//!
//! Most of these go to `Session::ui_request`; the ones the shell does itself: `window.*`, `pip.open`, `peek.go`, `newWindow`
//! and `page.read` (`{ tabId }`: a page's text back as `{ title, text }`).

use std::collections::HashSet;

use serde_json::{Value, json};

use crate::json::{self, Object};
use crate::library::state::{LibState, LibTarget};
use crate::library::toolbar;

use super::facts::{Facts, Kind, squeezed};
use super::state_text::{Ids, Is, site};
use super::steps::{Checked, Reach, bare_site, off_limits, reach};
use super::world::World;
use super::{count, cut};

/// One request: its name as the page would send it, its payload.
#[derive(Clone, Debug, PartialEq)]
pub struct Request {
    pub kind: String,
    pub payload: Value,
}

/// What a step comes to.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Plan {
    pub requests: Vec<Request>,
    /// What its card says once it's done ("Closed 3 tabs"), and what the AI hears.
    pub say: String,
    /// The things its card can list.
    pub things: Vec<String>,
    /// How it's taken back when the library's own undo doesn't: requests, their values from the results as above.
    pub back: Vec<Request>,
    /// The library's undo does it (every request then carries the turn's group).
    pub undoes: bool,
    /// What the step makes: the kind, and which request's result holds its id.
    pub makes: Option<(Is, Value)>,
    /// A place for the page to open (`{ place, words? }`).
    pub show: Option<Value>,
}

/// The value one of the step's requests gave.
fn result(n: usize, at: &str) -> Value {
    json!({ "$": n, "at": at })
}

/// A payload with the results it waited for in their places.
pub fn fill(payload: &Value, results: &[Value]) -> Value {
    match payload {
        Value::Object(o) => {
            if let Some(n) = json::int(o.get("$")) {
                let whole = usize::try_from(n).ok().and_then(|n| results.get(n)).cloned().unwrap_or(Value::Null);
                let at = json::string(o.get("at")).unwrap_or("");
                return if at.is_empty() { whole } else { whole.get(at).cloned().unwrap_or(Value::Null) };
            }
            Value::Object(o.iter().map(|(k, v)| (k.clone(), fill(v, results))).collect())
        }
        Value::Array(list) => Value::Array(list.iter().map(|v| fill(v, results)).collect()),
        other => other.clone(),
    }
}

/// An id the step may name, and the thing the step before it made for `new`.
pub struct Names<'a> {
    pub ids: &'a Ids,
    pub new: Option<(Is, String)>,
}

impl Names<'_> {
    fn real(&self, id: &str) -> Option<(Is, String)> {
        if id == "new" { self.new.clone() } else { self.ids.real(id).map(|(is, real)| (is, real.to_owned())) }
    }
}

/// The open item of a tab's, pin's or favorite's id.
pub fn item_of(id: &str, ids: &Ids, world: &World) -> Option<String> {
    let (is, real) = ids.real(id)?;
    item(&world.library.state(), is, real)
}

fn item(state: &LibState, is: Is, real: &str) -> Option<String> {
    match is {
        Is::Tab => state.kept.contains_key(real).then(|| real.to_owned()),
        Is::Pin => state.kept.values().find(|k| k.pinned_by.as_deref() == Some(real)).map(|k| k.id.to_string()),
        Is::Favorite => state.kept.values().find(|k| k.favorite_id.as_deref() == Some(real)).map(|k| k.id.to_string()),
        _ => None,
    }
}

/// The open items a `close` is about: a space's id stands for its tabs, a split's for its panes.
pub fn pages(step: &Checked, ids: &Ids, world: &World) -> Vec<String> {
    let state = world.library.state();
    let mut out: Vec<String> = Vec::new();
    let mut seen = HashSet::new();
    for id in step.list("ids") {
        let Some((is, real)) = ids.real(id) else { continue };
        let more: Vec<String> = match is {
            Is::Space => state
                .kept
                .values()
                .filter(|k| *k.space_id == *real && k.pinned_by.is_none() && k.favorite_id.is_none())
                .map(|k| k.id.to_string())
                .collect(),
            Is::Split => state
                .splits
                .iter()
                .find(|s| *s.id == *real)
                .map_or_else(Vec::new, |s| s.panes.iter().map(|p| p.to_string()).collect()),
            _ => item(&state, is, real).into_iter().collect(),
        };
        out.extend(more.into_iter().filter(|i| seen.insert(i.clone())));
    }
    out
}

/// What the person calls a thing.
pub fn name_of(state: &LibState, is: Is, real: &str) -> String {
    let name = match is {
        Is::Space => state.spaces.iter().find(|s| *s.id == *real).map(|s| s.name.to_string()),
        Is::Folder => state.folders.iter().find(|f| *f.id == *real).map(|f| f.name.to_string()),
        Is::Pin => {
            state.pins.iter().find(|p| *p.id == *real).map(|p| p.custom_title.as_deref().unwrap_or(&p.title).to_owned())
        }
        Is::Favorite => state
            .favorites
            .iter()
            .find(|f| *f.id == *real)
            .map(|f| f.custom_title.as_deref().unwrap_or(&f.title).to_owned()),
        Is::Tab => state.kept.get(real).map(|k| k.custom_title.as_deref().unwrap_or(&k.title).to_owned()),
        Is::Archived => state.archive.iter().find(|a| *a.id == *real).map(|a| a.title.to_string()),
        Is::Rule => state.air_traffic.iter().find(|r| *r.id == *real).map(|r| r.pattern.to_string()),
        Is::Visited => Some(site(real)),
        _ => None,
    };
    cut(&name.unwrap_or_default(), 40)
}

pub fn easel_name(world: &World, id: &str) -> String {
    let board = world.library.item("easels", id);
    cut(board.as_ref().and_then(|b| b["title"].as_str()).filter(|t| !t.is_empty()).unwrap_or("Untitled"), 40)
}

/// The looks the person gave web sites (extension/shared/boosts.ts), as they're kept.
pub fn looks(settings: &Object) -> Vec<Object> {
    json::array(settings.get("siteBoosts"))
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter_map(|s| serde_json::from_str::<Value>(s).ok())
        .filter_map(|v| v.as_object().cloned())
        .collect()
}

/// The colors by name: what people say, so an AI that knows no numbers can say one too.
pub const COLORS: [(&str, &str); 55] = [
    ("white", "#ffffff"),
    ("snow", "#f7f9fb"),
    ("ivory", "#fbf7ec"),
    ("cream", "#f6ecd4"),
    ("butter", "#fbe7a1"),
    ("sand", "#e3d2b0"),
    ("stone", "#b8b2a7"),
    ("silver", "#c5cad1"),
    ("gray", "#8b9097"),
    ("slate", "#64707f"),
    ("charcoal", "#33383f"),
    ("ink", "#15181d"),
    ("black", "#000000"),
    ("coffee", "#4a3428"),
    ("chocolate", "#5c3317"),
    ("walnut", "#7a5230"),
    ("caramel", "#b9773c"),
    ("honey", "#e0a02e"),
    ("mustard", "#c99a12"),
    ("yellow", "#f7cf1d"),
    ("apricot", "#f6b483"),
    ("orange", "#f0761e"),
    ("terracotta", "#cf6a4b"),
    ("rust", "#a8431d"),
    ("brick", "#9c3a2c"),
    ("red", "#d92a2a"),
    ("cherry", "#b0122f"),
    ("burgundy", "#6d1330"),
    ("blush", "#f4d3d3"),
    ("rose", "#dd7f93"),
    ("pink", "#f06fa8"),
    ("hot pink", "#ee2f8b"),
    ("lilac", "#cdb5e6"),
    ("lavender", "#b9ade8"),
    ("purple", "#8347c9"),
    ("plum", "#6b2f66"),
    ("aubergine", "#3b1d3c"),
    ("ice", "#dbeff7"),
    ("powder blue", "#a9cbe6"),
    ("sky", "#6db7ec"),
    ("blue", "#2b6be0"),
    ("denim", "#3d5f8f"),
    ("navy", "#1b2a55"),
    ("midnight", "#121a33"),
    ("teal", "#0f8584"),
    ("sea green", "#3fa58c"),
    ("mint", "#b5e6cc"),
    ("sage", "#a3b293"),
    ("olive", "#7c7c33"),
    ("moss", "#5e7236"),
    ("meadow", "#7bb34f"),
    ("green", "#2f9e4a"),
    ("emerald", "#118a5a"),
    ("forest", "#1f4d35"),
    ("lime", "#aee035"),
];

/// Words people and models use for one of these.
const ALSO: &[(&str, &str)] = &[
    ("brown", "walnut"),
    ("dark brown", "chocolate"),
    ("light brown", "caramel"),
    ("amber", "honey"),
    ("gold", "honey"),
    ("ochre", "mustard"),
    ("copper", "terracotta"),
    ("dark green", "forest"),
    ("light green", "mint"),
    ("light blue", "powder blue"),
    ("dark blue", "navy"),
    ("sky blue", "sky"),
    ("turquoise", "teal"),
    ("grey", "gray"),
    ("light gray", "silver"),
    ("dark gray", "charcoal"),
    ("violet", "purple"),
    ("magenta", "hot pink"),
    ("crimson", "cherry"),
    ("wine", "burgundy"),
    ("beige", "sand"),
    ("peach", "apricot"),
    ("indigo", "midnight"),
    ("coral", "terracotta"),
    ("salmon", "apricot"),
    ("maroon", "burgundy"),
];

/// A color by its name or as `#rrggbb` (`#rgb` too).
pub fn color(said: &str) -> Option<String> {
    let said = said.trim().to_lowercase();
    if let Some(hex) = said.strip_prefix('#') {
        let ok = hex.bytes().all(|b| b.is_ascii_hexdigit());
        return match hex.len() {
            6 if ok => Some(said),
            3 if ok => Some(format!("#{}", hex.chars().flat_map(|c| [c, c]).collect::<String>())),
            _ => None,
        };
    }
    let name = said.replace(['-', '_'], " ");
    let name = ALSO.iter().find(|(n, _)| *n == name).map_or(name.as_str(), |(_, is)| *is);
    COLORS.iter().find(|(n, _)| squeezed(n) == squeezed(name)).map(|(_, hex)| (*hex).to_owned())
}

/// One of the theme's own fields, from the table in the facts: a step (`+1`), a color, or one of its values.
pub fn field(key: &str, value: &Value, facts: &Facts) -> Result<Value, String> {
    let known = || {
        let all: Vec<&str> = facts.of(Kind::Field).map(|f| f.id.as_str()).collect();
        format!(
            "There's no field {}. There are {}.",
            cut(&key.replace(|c: char| !c.is_alphanumeric(), ""), 30),
            all.join(", ")
        )
    };
    let f = facts.field(key).ok_or_else(known)?;
    let said = match value {
        Value::String(s) => s.trim().to_owned(),
        Value::Number(n) => n.to_string(),
        _ => return Err(format!("{key} has to be one value.")),
    };
    let names = || f.values.iter().map(|c| c.id.as_str()).collect::<Vec<_>>().join(", ");
    match f.form.as_str() {
        "color" => {
            if let Some(c) = f.values.iter().find(|c| c.id == said.to_lowercase()) {
                return Ok(c.id.clone().into());
            }
            facts
                .recipes
                .color(&said)
                .or_else(|| color(&said))
                .map(Value::from)
                .ok_or_else(|| format!("{key} has to be a color, like #2b6be0."))
        }
        "steps" => {
            // (`+1`, `1` as a number, or one of the values by name.)
            if let Some(c) = f.values.iter().find(|c| c.id == said.to_lowercase()) {
                return Ok(c.id.clone().into());
            }
            let n: i64 = said
                .trim_start_matches('+')
                .parse()
                .map_err(|_| format!("{key} can be +1, +2, -1, -2 or {}.", names()))?;
            if n == 0 || n.abs() > 3 {
                return Err(format!("{key} can be +1, +2, -1 or -2."));
            }
            Ok(n.into())
        }
        _ => f
            .values
            .iter()
            .find(|c| c.id.eq_ignore_ascii_case(&said) || c.name.eq_ignore_ascii_case(&said))
            .map(|c| Value::from(c.id.clone()))
            .ok_or_else(|| {
                format!("{key} can be {}, not {}.", names(), cut(&said.replace(|c: char| !c.is_alphanumeric(), ""), 30))
            }),
    }
}

/// A theme's change as its list keeps it: `to` sets a value, `by` steps from what's there.
fn parts(step: &Checked) -> Vec<Value> {
    step.args
        .iter()
        .filter(|(k, _)| !matches!(k.as_str(), "name" | "from"))
        .map(|(k, v)| if v.is_number() { json!({ "what": k, "by": v }) } else { json!({ "what": k, "to": v }) })
        .collect()
}

/// A step's requests. `wish`: the person's words, `chat`: the talk and turn (both go with a theme's or a setting's change,
/// for its list). An error is one line for the AI.
pub fn plan(step: &Checked, names: &Names, world: &World, wish: &str, chat: &str) -> Result<Plan, String> {
    let state = world.library.state();
    let w = world.window;
    let mut p = Plan { undoes: step.back() == super::steps::Back::Library, ..Plan::default() };
    let mut send = |kind: &str, payload: Value| p.requests.push(Request { kind: kind.into(), payload });
    let gone = |id: &str| format!("{id} isn't there any more.");
    let item_for = |id: &str| -> Result<String, String> {
        let (is, real) = names.real(id).ok_or_else(|| gone(id))?;
        item(&state, is, &real).ok_or_else(|| match is {
            Is::Pin | Is::Favorite => format!("{id} isn't open. Open it first."),
            _ => gone(id),
        })
    };
    let space_for = |key: &str| -> Result<Option<String>, String> {
        let Some(id) = step.text(key) else { return Ok(None) };
        match names.real(id) {
            Some((Is::Space, real)) if state.spaces.iter().any(|s| *s.id == *real) || id == "new" => Ok(Some(real)),
            _ => Err(gone(id)),
        }
    };
    let title = |is: Is, real: &str| name_of(&state, is, real);
    match step.name {
        "add_on" => {
            let (action, payload, words) = super::add_ons::edit(step, world)?;
            send(action, payload);
            p.say = words;
        }
        "open" => {
            let space = space_for("space")?;
            let place = step.text("where").unwrap_or("front");
            let what = step.list("what");
            let mut opened: Vec<String> = Vec::new();
            for (i, one) in what.iter().enumerate() {
                // (Several in front: the last one is what's seen, the rest open behind it.)
                let behind = place == "background" || (place == "front" && i + 1 < what.len());
                let mut page = |url: &str, title: &str, opened: &mut Vec<String>| {
                    match place {
                        "small" => send("peek.go", json!({ "windowId": w, "url": url })),
                        "new_window" => send("newWindow", json!({ "windowId": w, "url": url })),
                        _ => send(
                            "newTab",
                            json!({ "windowId": w, "url": url, "title": title, "spaceId": space, "background": behind, "split": place == "beside" }),
                        ),
                    }
                    opened.push(if title.is_empty() { site(url) } else { cut(title, 40) });
                };
                match reach(one, names.ids) {
                    Reach::Address(url) => page(&url, "", &mut opened),
                    Reach::Search if place == "small" => {
                        send("peek.go", json!({ "windowId": w, "query": one }));
                        opened.push(format!("a search for “{}”", cut(one, 40)));
                    }
                    Reach::Search => {
                        send(
                            "search",
                            json!({ "windowId": w, "query": one, "background": behind, "split": place == "beside" }),
                        );
                        opened.push(format!("a search for “{}”", cut(one, 40)));
                    }
                    Reach::Nothing => return Err(format!("{} isn't something that can be opened.", cut(one, 40))),
                    Reach::New | Reach::Id(..) => {
                        let (is, real) = names.real(one).ok_or_else(|| gone(one))?;
                        let name = title(is, &real);
                        match is {
                            Is::Tab | Is::Pin | Is::Favorite if place == "beside" => match item(&state, is, &real) {
                                Some(item) => {
                                    send("addToSplit", json!({ "windowId": w, "tabId": item, "nextTo": world.front() }))
                                }
                                None => {
                                    let url = state.pins.iter().find(|p| *p.id == *real).map(|p| p.url.to_string());
                                    let url = url.or_else(|| {
                                        state.favorites.iter().find(|f| *f.id == *real).map(|f| f.url.to_string())
                                    });
                                    let url = url.ok_or_else(|| gone(one))?;
                                    send("newTab", json!({ "windowId": w, "url": url, "title": name, "split": true }));
                                }
                            },
                            Is::Tab if !state.kept.contains_key(&real) => return Err(gone(one)),
                            Is::Tab | Is::Pin | Is::Favorite if place == "small" => {
                                let url = address(&state, is, &real).ok_or_else(|| gone(one))?;
                                send("peek.go", json!({ "windowId": w, "url": url }));
                            }
                            // (Behind what's in front, a tab already is.)
                            Is::Tab if behind => {}
                            Is::Tab => send("activateTab", json!({ "windowId": w, "tabId": real })),
                            Is::Pin => send("openPin", json!({ "windowId": w, "pinId": real, "background": behind })),
                            Is::Favorite => {
                                send("openFavorite", json!({ "windowId": w, "favoriteId": real, "background": behind }))
                            }
                            Is::Space => send("setSpace", json!({ "windowId": w, "spaceId": real })),
                            Is::Split => send("openSplit", json!({ "windowId": w, "splitId": real })),
                            Is::Archived => send("restoreArchive", json!({ "windowId": w, "archiveId": real })),
                            Is::App => send("app.open", json!({ "windowId": w, "bundleId": real })),
                            Is::Visited => {
                                page(&real, "", &mut opened);
                                continue;
                            }
                            Is::Folder => {
                                for pin in
                                    state.pins.iter().filter(|p| p.folder_id.as_deref() == Some(real.as_str())).take(20)
                                {
                                    send("openPin", json!({ "windowId": w, "pinId": &*pin.id, "background": true }));
                                }
                            }
                            Is::Easel => p.show = Some(json!({ "place": "easels", "id": real })),
                            Is::Rule | Is::Download | Is::Done | Is::Change => {
                                return Err(format!("{one} can't be opened."));
                            }
                        }
                        opened.push(if is == Is::Easel { easel_name(world, &real) } else { name });
                    }
                }
            }
            p.back = p
                .requests
                .iter()
                .enumerate()
                .filter(|(_, r)| matches!(r.kind.as_str(), "newTab" | "search" | "restoreArchive"))
                .map(|(i, _)| Request {
                    kind: "closeTab".into(),
                    payload: json!({ "windowId": w, "tabId": result(i, "tabId") }),
                })
                .collect();
            p.makes = p
                .requests
                .iter()
                .position(|r| matches!(r.kind.as_str(), "newTab" | "search"))
                .map(|i| (Is::Tab, result(i, "tabId")));
            p.say = if opened.len() == 1 {
                format!("Opened {}", opened[0])
            } else {
                format!("Opened {}", count(opened.len(), "page", "pages"))
            };
            p.things = opened;
        }
        "close" => {
            let items = pages(step, names.ids, world);
            if items.is_empty() {
                return Err("None of these is open.".into());
            }
            let sleep = step.text("how") == Some("sleep");
            for i in &items {
                send(if sleep { "unloadTab" } else { "closeTab" }, json!({ "windowId": w, "tabId": i }));
                p.things.push(title(Is::Tab, i));
            }
            let n = count(items.len(), "tab", "tabs");
            p.say = if sleep { format!("Put {n} to sleep") } else { format!("Closed {n}") };
            // (Sleeping loses nothing, and there's nothing to put back.)
            p.undoes = !sleep;
        }
        "move" => {
            let to = step.text("to").unwrap_or("");
            let before = step.text("before").map(|b| names.real(b).ok_or_else(|| gone(b))).transpose()?;
            let before_id = before.as_ref().map(|(_, id)| id.clone());
            let target = names.real(to);
            let there = match (to, &target) {
                ("pins" | "favorites" | "tabs" | "spaces", _) => to.to_owned(),
                (_, Some((is, real))) => title(*is, real),
                _ => return Err(gone(to)),
            };
            if to == "spaces" {
                let mut order: Vec<String> = state.spaces.iter().map(|s| s.id.to_string()).collect();
                for id in step.list("ids") {
                    let Some((Is::Space, real)) = names.real(id) else { return Err(format!("{id} isn't a space.")) };
                    order.retain(|s| *s != real);
                    let at = before_id.as_ref().and_then(|b| order.iter().position(|s| s == b)).unwrap_or(order.len());
                    order.insert(at, real.clone());
                    p.things.push(title(Is::Space, &real));
                }
                send("orderSpaces", json!({ "windowId": w, "spaceIds": order }));
            } else {
                for id in step.list("ids") {
                    let (is, real) = names.real(id).ok_or_else(|| gone(id))?;
                    let wrong = || Err(format!("{id} can't go there."));
                    let folder = matches!(&target, Some((Is::Folder, _)))
                        .then(|| target.as_ref().map(|t| t.1.clone()))
                        .flatten();
                    let (kind, payload) = match (is, to, &target) {
                        (Is::Tab, "pins", _) | (Is::Tab, _, Some((Is::Folder, _))) => (
                            "pinTab",
                            json!({ "windowId": w, "tabId": real, "folderId": folder, "beforeId": before_id }),
                        ),
                        (Is::Pin, "pins", _) | (Is::Pin, _, Some((Is::Folder, _))) => (
                            "movePin",
                            json!({ "windowId": w, "pinId": real, "folderId": folder, "beforeId": before_id }),
                        ),
                        (Is::Favorite, "pins", _) | (Is::Favorite, _, Some((Is::Folder, _))) => (
                            "pinFavorite",
                            json!({ "windowId": w, "favoriteId": real, "folderId": folder, "beforeId": before_id }),
                        ),
                        (Is::Folder, "pins", _) | (Is::Folder, _, Some((Is::Folder, _))) => (
                            "nestFolder",
                            json!({ "windowId": w, "folderId": real, "parentId": folder, "beforeId": before_id }),
                        ),
                        (Is::Tab, "favorites", _) => {
                            ("addFavorite", json!({ "windowId": w, "tabId": real, "beforeId": before_id }))
                        }
                        (Is::Pin, "favorites", _) => {
                            ("addFavorite", json!({ "windowId": w, "pinId": real, "beforeId": before_id }))
                        }
                        (Is::Favorite, "favorites", _) => {
                            ("moveFavorite", json!({ "windowId": w, "favoriteId": real, "beforeId": before_id }))
                        }
                        (Is::Pin, "tabs", _) => ("unpin", json!({ "windowId": w, "pinId": real, "keep": true })),
                        (Is::Favorite, "tabs", _) => {
                            ("removeFavorite", json!({ "windowId": w, "favoriteId": real, "keep": true }))
                        }
                        (Is::Tab, _, Some((Is::Space, space))) => {
                            ("moveTabToSpace", json!({ "windowId": w, "tabId": real, "spaceId": space }))
                        }
                        (Is::Pin, _, Some((Is::Space, space))) => {
                            ("moveToSpace", json!({ "windowId": w, "pinId": real, "spaceId": space }))
                        }
                        (Is::Folder, _, Some((Is::Space, space))) => {
                            ("moveToSpace", json!({ "windowId": w, "folderId": real, "spaceId": space }))
                        }
                        (Is::Tab, _, Some((Is::Tab, next))) => {
                            ("moveTab", json!({ "windowId": w, "tabId": real, "nextTo": next, "side": "after" }))
                        }
                        (Is::Tab, "tabs", _) => return Err(format!("{id} is one of the tabs already.")),
                        _ => return wrong(),
                    };
                    p.things.push(title(is, &real));
                    send(kind, payload);
                }
            }
            let what =
                if let [one] = p.things.as_slice() { one.clone() } else { count(p.things.len(), "thing", "things") };
            p.say = match to {
                "spaces" => format!("Moved {what}"),
                "pins" => format!("Pinned {what}"),
                "favorites" => format!("Added {what} to Favorites"),
                "tabs" => format!("Moved {what} to the tabs"),
                _ => format!("Moved {what} to {there}"),
            };
        }
        "rename" => {
            let id = step.text("id").unwrap_or("");
            let (is, real) = names.real(id).ok_or_else(|| gone(id))?;
            let (name, icon) = (step.text("name"), step.text("icon"));
            let was = title(is, &real);
            if icon.is_some() && !matches!(is, Is::Folder | Is::Space) {
                return Err("Only a folder or a space has an icon that can be changed.".into());
            }
            match is {
                Is::Tab => send("renameTab", json!({ "windowId": w, "tabId": real, "title": name })),
                Is::Pin => send("renamePin", json!({ "windowId": w, "pinId": real, "title": name })),
                Is::Favorite => send("renameFavorite", json!({ "windowId": w, "favoriteId": real, "title": name })),
                Is::Space => {
                    let mut o = json!({ "windowId": w, "spaceId": real });
                    for (k, v) in [("name", name), ("emoji", icon)] {
                        if let Some(v) = v {
                            o[k] = v.into();
                        }
                    }
                    send("renameSpace", o);
                }
                Is::Folder => {
                    if name.is_some() {
                        send("renameFolder", json!({ "windowId": w, "folderId": real, "name": name }));
                    }
                    if icon.is_some() {
                        send("setFolderIcon", json!({ "windowId": w, "folderId": real, "emoji": icon }));
                    }
                }
                _ => return Err(format!("{id} can't be renamed.")),
            }
            p.say = name.map_or_else(|| format!("Changed the icon of {was}"), |n| format!("Renamed {was} to {n}"));
        }
        "make_folder" => {
            let space = space_for("space")?.unwrap_or_else(|| world.space());
            let inside =
                step.text("inside").map(|id| names.real(id).ok_or_else(|| gone(id))).transpose()?.map(|(_, real)| real);
            let name = step.text("name").unwrap_or("Folder");
            send("createFolder", json!({ "windowId": w, "spaceId": space, "name": name, "parentId": inside }));
            if let Some(icon) = step.text("icon") {
                send("setFolderIcon", json!({ "windowId": w, "folderId": result(0, ""), "emoji": icon }));
            }
            for id in step.list("ids") {
                let (is, real) = names.real(id).ok_or_else(|| gone(id))?;
                let folder = result(0, "");
                match is {
                    Is::Tab => send("pinTab", json!({ "windowId": w, "tabId": real, "folderId": folder })),
                    Is::Pin => send("movePin", json!({ "windowId": w, "pinId": real, "folderId": folder })),
                    Is::Favorite => {
                        send("pinFavorite", json!({ "windowId": w, "favoriteId": real, "folderId": folder }))
                    }
                    Is::Folder => send("nestFolder", json!({ "windowId": w, "folderId": real, "parentId": folder })),
                    _ => return Err(format!("{id} can't go into a folder.")),
                }
                p.things.push(title(is, &real));
            }
            p.makes = Some((Is::Folder, result(0, "")));
            p.say = if p.things.is_empty() {
                format!("Made the folder {name}")
            } else {
                format!("Made the folder {name} with {}", count(p.things.len(), "thing", "things"))
            };
        }
        "make_space" => {
            let name = step.text("name").unwrap_or("Space");
            let mut o = json!({ "windowId": w, "name": name, "emoji": step.text("icon").unwrap_or("") });
            if let Some(c) = step.text("color").and_then(color) {
                o["color"] = c.into();
            }
            if let Some((id, _)) = step.text("theme").and_then(|t| world.theme_called(t)) {
                o["theme"] = id.into();
            }
            if let Some(b) = step.text("browser") {
                o["browser"] = b.into();
                o["ownBrowser"] = true.into();
            }
            send("createSpace", o);
            for one in step.list("open") {
                let url = match reach(one, names.ids) {
                    Reach::Address(url) => url,
                    Reach::Search => {
                        send("search", json!({ "windowId": w, "query": one, "background": true }));
                        continue;
                    }
                    Reach::Id(is, real) => {
                        if is == Is::Tab {
                            send(
                                "moveTabToSpace",
                                json!({ "windowId": w, "tabId": real, "spaceId": result(0, "spaceId") }),
                            );
                            continue;
                        }
                        address(&state, is, &real).ok_or_else(|| gone(one))?
                    }
                    _ => return Err(format!("{} isn't something that can be opened.", cut(one, 40))),
                };
                send(
                    "newTab",
                    json!({ "windowId": w, "url": url, "title": "", "spaceId": result(0, "spaceId"), "background": true }),
                );
            }
            p.makes = Some((Is::Space, result(0, "spaceId")));
            p.say = format!("Made the space {name}");
        }
        "change_space" => {
            let space = space_for("space")?.unwrap_or_default();
            let was = title(Is::Space, &space);
            let mut o = json!({ "windowId": w, "spaceId": space });
            let mut said = Vec::new();
            if let Some(n) = step.text("name") {
                o["name"] = n.into();
                said.push(format!("name {n}"));
            }
            if let Some(i) = step.text("icon") {
                o["emoji"] = i.into();
                said.push("icon".into());
            }
            if let Some(c) = step.text("color").and_then(color) {
                o["color"] = c.into();
                said.push("color".into());
            }
            if let Some((id, name)) = step.text("theme").and_then(|t| world.theme_called(t)) {
                o["theme"] = id.into();
                said.push(format!("theme {name}"));
            }
            if !said.is_empty() {
                send("renameSpace", o);
            }
            if let Some(b) = step.text("browser") {
                send(
                    "setSpaceProfile",
                    json!({ "windowId": w, "spaceId": space, "browser": b, "profile": null, "ownBrowser": true }),
                );
                said.push(format!("new tabs in {}", crate::browsers::name(b)));
            }
            p.say = format!("Changed {was}: {}", said.join(", "));
        }
        "split" => {
            let shape = step.text("shape").unwrap_or("columns");
            let ids = step.list("ids");
            if shape == "keep" {
                let keep = item_for(ids[0])?;
                let next = item_for(ids[1])?;
                if next == keep
                    || [&keep, &next].iter().any(|id| {
                        state.kept.get(id.as_str()).is_none_or(|k| {
                            *k.space_id != world.space() || k.pinned_by.is_some() || k.favorite_id.is_some()
                        })
                    })
                {
                    return Err("Choose two different, unpinned tabs in this space.".into());
                }
                if state.splits.iter().any(|g| g.panes.iter().any(|p| **p == next)) {
                    return Err("That second tab already belongs to a split.".into());
                }
                if let Some(group) = state.splits.iter().find(|g| g.panes.iter().any(|p| **p == keep)) {
                    if group.panes.len() != 2 {
                        return Err("Choose a two-pane split.".into());
                    }
                    let replace = group.panes.iter().find(|p| ***p != keep).ok_or("Missing second pane.")?;
                    send(
                        "addToSplit",
                        json!({"windowId":w,"splitId":&*group.id,"tabId":next,"nextTo":keep,"replace":&**replace}),
                    );
                } else {
                    send(
                        "createSplit",
                        json!({"windowId":w,"panes":[keep,next],"spaceId":world.space(),"axis":"horizontal","focus":keep}),
                    );
                }
                p.say = format!("Kept {} beside {}", title(Is::Tab, &keep), title(Is::Tab, &next));
                return Ok(p);
            }
            let whole = ids.iter().find_map(|id| match names.real(id) {
                Some((Is::Split, real)) => state.splits.iter().find(|s| *s.id == *real).cloned(),
                Some((is, real)) if shape == "apart" => {
                    let item = item(&state, is, &real)?;
                    state.splits.iter().find(|s| s.panes.iter().any(|p| **p == *item)).cloned()
                }
                _ => None,
            });
            if shape == "apart" {
                let split = whole.ok_or("There's no split to take apart.")?;
                let first = split.panes.first().map(|p| p.to_string()).unwrap_or_default();
                send("breakOutSplit", json!({ "windowId": w, "tabId": first, "all": true }));
                p.say = "Took the split apart".into();
            } else if let Some(split) = whole {
                for id in ids.iter().filter(|id| !matches!(names.real(id), Some((Is::Split, _)))) {
                    send(
                        "addToSplit",
                        json!({ "windowId": w, "tabId": item_for(id)?, "nextTo": split.panes.last().map(|p| p.to_string()) }),
                    );
                }
                send("arrangeSplit", json!({ "windowId": w, "splitId": &*split.id, "preset": shape }));
                p.say = "Arranged the split".into();
            } else {
                let mut panes = Vec::new();
                for id in &ids {
                    let item = item_for(id)?;
                    p.things.push(title(Is::Tab, &item));
                    panes.push(item);
                }
                send(
                    "createSplit",
                    json!({ "windowId": w, "panes": panes, "spaceId": world.space(), "axis": if shape == "rows" { "vertical" } else { "horizontal" }, "focus": panes[0] }),
                );
                if matches!(shape, "grid" | "main") {
                    send(
                        "arrangeSplit",
                        json!({ "windowId": w, "splitId": result(0, "splitId"), "preset": shape, "main": panes[0] }),
                    );
                }
                p.makes = Some((Is::Split, result(0, "splitId")));
                p.say = format!("Put {} side by side", p.things.join(" and "));
            }
        }
        "page" => {
            let what = step.text("what").unwrap_or("");
            let front = world.front().map(str::to_owned);
            let playing = || world.live.iter().find(|r| r.audible).map(|r| r.item.clone());
            let item = match step.text("id") {
                Some(id) if what == "back_to_pinned" => {
                    let (is, real) = names.real(id).ok_or_else(|| gone(id))?;
                    let (kind, key) =
                        if is == Is::Favorite { ("resetFavorite", "favoriteId") } else { ("resetPin", "pinId") };
                    let mut o = json!({ "windowId": w });
                    o[key] = real.clone().into();
                    send(kind, o);
                    p.say = format!("Back to the pinned page of {}", title(is, &real));
                    return Ok(p);
                }
                Some(id) => item_for(id)?,
                None if matches!(what, "play_pause" | "next_track" | "previous_track" | "mute" | "unmute") => {
                    playing().or(front.clone()).ok_or("Nothing is playing.")?
                }
                None => front.clone().ok_or("There's no page in front.")?,
            };
            let only_front = matches!(what, "back" | "forward" | "reload" | "stop" | "picture_in_picture");
            if only_front && front.as_deref() != Some(item.as_str()) {
                return Err("Only the page in front can do that. Open it first.".into());
            }
            let page = state.kept.get(item.as_str()).cloned().ok_or("That page isn't open any more.")?;
            let name = title(Is::Tab, &item);
            let here = json!({ "windowId": w });
            let muted = world.live.iter().any(|r| r.item == item && r.muted);
            p.say = match what {
                "back" | "forward" => {
                    send(if what == "back" { "goBack" } else { "goForward" }, here);
                    format!("Went {what}")
                }
                "reload" | "stop" => {
                    send(what, here);
                    if what == "stop" { "Stopped loading".into() } else { format!("Reloaded {name}") }
                }
                "mute" | "unmute" => {
                    // (The page's button turns it over: pressed only when it isn't so already.)
                    if muted != (what == "mute") {
                        send("muteTab", json!({ "windowId": w, "tabId": item }));
                    }
                    format!("{} {name}", if what == "mute" { "Muted" } else { "Unmuted" })
                }
                "play_pause" | "next_track" | "previous_track" => {
                    let command = if what == "play_pause" {
                        "toggle"
                    } else if what == "next_track" {
                        "next"
                    } else {
                        "prev"
                    };
                    send("mediaControl", json!({ "windowId": w, "tabId": item, "command": command }));
                    if what == "play_pause" {
                        format!("Play or pause in {name}")
                    } else {
                        format!("Another track in {name}")
                    }
                }
                "picture_in_picture" => {
                    send("pip.open", here);
                    "Opened picture in picture".into()
                }
                "copy_address" => {
                    send("copyUrl", json!({ "windowId": w, "url": &*page.url }));
                    format!("Copied the address of {name}")
                }
                "copy_as_markdown" => {
                    let text = page.title.replace(['[', ']'], "");
                    send("copyUrl", json!({ "windowId": w, "url": format!("[{}]({})", text.trim(), page.url) }));
                    format!("Copied {name} as Markdown")
                }
                "duplicate" => {
                    send("duplicateTab", json!({ "windowId": w, "tabId": item }));
                    format!("Duplicated {name}")
                }
                "preview" => {
                    send("peek.go", json!({ "windowId": w, "url": &*page.url }));
                    format!("Showed {name} in a small window")
                }
                _ => return Err("Only a pin or a favorite has a pinned page.".into()),
            };
        }
        "window" => {
            let what = step.text("what").unwrap_or("");
            let here = json!({ "windowId": w });
            p.say = match what {
                "new" => {
                    send("newWindow", here);
                    "Opened a new window"
                }
                "close" => {
                    send("window.close", here);
                    "Closed the window"
                }
                "minimize" => {
                    send("window.minimize", here);
                    "Minimized the window"
                }
                "full_page" => {
                    send("window.fullscreen", here);
                    "Went to full screen"
                }
                _ => {
                    let show = what == "show_sidebar";
                    send("updateSettings", json!({ "windowId": w, "patch": { "sidebarPinnedOpen": show } }));
                    if show { "Showed the sidebar" } else { "Hid the sidebar" }
                }
            }
            .into();
        }
        "delete" => {
            for id in step.list("ids") {
                let (is, real) = names.real(id).ok_or_else(|| gone(id))?;
                let name = if is == Is::Easel { easel_name(world, &real) } else { title(is, &real) };
                match is {
                    Is::Space if state.spaces.len() < 2 => return Err("The last space can't be deleted.".into()),
                    Is::Space => send("deleteSpace", json!({ "windowId": w, "spaceId": real })),
                    Is::Folder => send("deleteFolder", json!({ "windowId": w, "folderId": real })),
                    Is::Pin => send("unpin", json!({ "windowId": w, "pinId": real })),
                    Is::Favorite => send("removeFavorite", json!({ "windowId": w, "favoriteId": real })),
                    Is::Rule => send("removeAirTrafficRule", json!({ "windowId": w, "ruleId": real })),
                    Is::Archived => send("removeArchive", json!({ "windowId": w, "archiveId": real })),
                    Is::Easel => {
                        let revision = world
                            .library
                            .item("easels", &real)
                            .map(|b| b["revision"].clone())
                            .ok_or_else(|| gone(id))?;
                        send("easel.delete", json!({ "id": real, "revision": revision }));
                        p.undoes = false;
                    }
                    Is::Visited => {
                        send("historyDelete", json!({ "url": real }));
                        p.undoes = false;
                    }
                    _ => return Err(format!("{id} can't be deleted.")),
                }
                p.things.push(name);
            }
            p.say = if let [one] = p.things.as_slice() {
                format!("Deleted {one}")
            } else {
                format!("Deleted {} things", p.things.len())
            };
        }
        "bring_back" => {
            let ids = step.list("ids");
            if ids.is_empty() {
                let last = state.archive.first().ok_or("There's nothing in the archive.")?;
                p.things.push(cut(&last.title, 40));
                send("restoreLastArchive", json!({ "windowId": w }));
            }
            for id in ids {
                let Some((Is::Archived, real)) = names.real(id) else { return Err(gone(id)) };
                if !state.archive.iter().any(|a| *a.id == *real) {
                    return Err(gone(id));
                }
                p.things.push(title(Is::Archived, &real));
                send("restoreArchive", json!({ "windowId": w, "archiveId": real }));
            }
            p.back = (0..p.requests.len())
                .map(|i| Request {
                    kind: "closeTab".into(),
                    payload: json!({ "windowId": w, "tabId": result(i, "tabId") }),
                })
                .collect();
            p.say = if let [one] = p.things.as_slice() {
                format!("Brought back {one}")
            } else {
                format!("Brought back {} tabs", p.things.len())
            };
        }
        "change_setting" => {
            let id = step.text("setting").unwrap_or("").trim_matches(['[', ']']);
            let setting = world.facts.setting(id).filter(|f| !off_limits(&f.id)).ok_or("There's no such setting.")?;
            let settings = world.settings();
            let value = step.text("value").and_then(|v| setting.read(v)).unwrap_or(Value::Null);
            let was = setting.value(&settings).clone();
            // (The toolbar is each theme's own, and so is how it comes.)
            let theme = Some(&world.theme.id).filter(|t| setting.id == toolbar::SETTING && !t.is_empty());
            let comes = theme.map_or_else(|| setting.default.clone(), |t| world.library.toolbar_starts(t).into());
            let shown = if value.is_null() { &comes } else { &value };
            if was == *shown {
                return Err(format!("[{}] is {} already.", setting.id, setting.named(&was)));
            }
            if let Some(theme) = theme {
                let (now, had) = (toolbar::choice(value.as_bool()), world.library.toolbar_choice(theme));
                let to =
                    |v: &Value| json!({ "windowId": w, "themeId": theme, "patch": { toolbar::KEY: v }, "chat": chat });
                let (mut change, mut back) = (to(&now), to(&had));
                (change["by"], change["wish"]) = ("asked".into(), wish.into());
                back["after"] = json!({ toolbar::KEY: now });
                send("updateThemeSettings", change);
                p.back = vec![Request { kind: "updateThemeSettings".into(), payload: back }];
                p.say = if *shown == json!(true) { "Toolbar shown" } else { "Toolbar hidden" }.into();
                return Ok(p);
            }
            let patch = setting.patch(&value, &settings);
            let before: Object =
                patch.keys().map(|k| (k.clone(), settings.get(k).cloned().unwrap_or(Value::Null))).collect();
            send("updateSettings", json!({ "windowId": w, "patch": patch, "by": "asked", "wish": wish, "chat": chat }));
            p.back = vec![Request {
                kind: "updateSettings".into(),
                payload: json!({ "windowId": w, "patch": before, "after": patch, "chat": chat }),
            }];
            p.say = format!("{}: {}", setting.name, setting.named(shown));
        }
        "link_rule" => {
            let said = step.text("site").unwrap_or("");
            let pattern = said
                .trim()
                .trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches('/')
                .to_owned();
            let name = bare_site(&pattern).ok_or("That isn't a site, like example.com.")?;
            let had: Vec<_> =
                state.air_traffic.iter().filter(|r| r.pattern.trim_end_matches('/') == pattern).cloned().collect();
            for r in &had {
                send("removeAirTrafficRule", json!({ "windowId": w, "ruleId": &*r.id }));
            }
            if step.text("space") == Some("none") {
                if had.is_empty() {
                    return Err(format!("There's no rule for {name}."));
                }
                p.say = format!("Links of {name} open where you are again");
            } else {
                let space = space_for("space")?.unwrap_or_default();
                send("addAirTrafficRule", json!({ "windowId": w, "pattern": pattern, "spaceId": space }));
                p.say = format!("Links of {name} open in {}", title(Is::Space, &space));
            }
        }
        "site_look" => {
            let name = bare_site(step.text("site").unwrap_or("")).ok_or("That isn't a site, like example.com.")?;
            let settings = world.settings();
            let mut all = looks(&settings);
            let was = all
                .iter()
                .position(|l| json::string(l.get("site")).is_some_and(|s| s.trim_start_matches("www.") == name));
            let mut look = was.map(|i| all[i].clone()).unwrap_or_else(|| {
                let fresh = json!({ "site": name, "tone": "Original", "font": "Default", "size": 100, "still": false, "hideImages": false, "enabled": true });
                fresh.as_object().cloned().unwrap_or_default()
            });
            let mut said: Vec<String> = Vec::new();
            if let Some(c) = step.text("colors").filter(|c| *c != "same") {
                let tone = match c {
                    "sepia" => "Warm",
                    "cool" => "Cool",
                    "gray" => "Mono",
                    "vivid" => "Vivid",
                    "dimmer" => "Dim",
                    "contrast" => "Contrast",
                    _ => "Original",
                };
                look.insert("tone".into(), tone.into());
                said.push(format!("{c} colors"));
            }
            if let Some(size) = step.text("size").and_then(|s| s.parse::<i64>().ok()) {
                look.insert("size".into(), size.into());
                said.push(format!("{size}%"));
            }
            if let Some(font) = step.text("font") {
                let mut name = font.to_owned();
                name[..1].make_ascii_uppercase();
                said.push(if name == "Default" { "its own font".into() } else { format!("{font} letters") });
                look.insert("font".into(), name.into());
            }
            for (key, field, on, off) in [
                ("less_motion", "still", "less motion", "motion"),
                ("hide_pictures", "hideImages", "no pictures", "pictures"),
            ] {
                if let Some(v) = json::boolean(step.args.get(key)) {
                    look.insert(field.into(), v.into());
                    said.push(if v { on } else { off }.into());
                }
            }
            look.insert("enabled".into(), true.into());
            match was {
                Some(i) => all[i] = look,
                None => all.push(look),
            }
            let list: Vec<Value> = all.iter().map(|l| Value::String(Value::Object(l.clone()).to_string())).collect();
            send(
                "updateSettings",
                json!({ "windowId": w, "patch": { "siteBoosts": list }, "by": "asked", "wish": wish, "chat": chat }),
            );
            let before = settings.get("siteBoosts").cloned().unwrap_or(Value::Null);
            p.back = vec![Request {
                kind: "updateSettings".into(),
                payload: json!({ "windowId": w, "patch": { "siteBoosts": before }, "after": { "siteBoosts": list }, "chat": chat }),
            }];
            p.say = format!("{name}: {}", said.join(", "));
        }
        "show" => {
            let place = step.text("place").unwrap_or("settings");
            match (place, step.text("words")) {
                ("settings" | "themes" | "brief", None) => {
                    send("openMarginPage", json!({ "windowId": w, "page": place }))
                }
                (_, words) => p.show = Some(json!({ "place": place, "words": words })),
            }
            p.say = format!("Opened {}", shown_place(place));
        }
        "clear" => {
            let (kind, payload, say) = match step.text("what").unwrap_or("") {
                "history_last_hour" => ("historyClear", json!({ "range": "hour" }), "Cleared the last hour of history"),
                "history_today" => (
                    "historyClear",
                    json!({ "range": "today", "since": today(world.now, &world.lists) }),
                    "Cleared today's history",
                ),
                "history_all" => ("historyClear", json!({ "range": "all" }), "Cleared the history"),
                "command_bar" => ("paletteForget", json!({}), "Cleared what the command bar learned"),
                _ => ("removeArchive", json!({ "windowId": w, "all": true }), "Cleared the archive"),
            };
            send(kind, payload);
            p.say = say.into();
        }
        "make_easel" => {
            let name = step.text("name").unwrap_or("Easel");
            let mut urls = Vec::new();
            for id in step.list("ids") {
                let (is, real) = names.real(id).ok_or_else(|| gone(id))?;
                urls.push(address(&state, is, &real).ok_or_else(|| gone(id))?);
                p.things.push(title(is, &real));
            }
            let across = (1..).find(|n| n * n >= urls.len().max(1)).unwrap_or(1);
            let mut cards: Vec<Value> = urls
                .iter()
                .enumerate()
                .map(|(i, url)| json!({ "kind": "link", "text": url, "x": (i % across) * 252, "y": (i / across) * 184, "color": i % 5 }))
                .collect();
            if let Some(note) = step.text("note") {
                cards.push(json!({ "kind": "note", "text": note, "x": 0, "y": (urls.len().div_ceil(across)) * 184, "color": 0 }));
            }
            let id = format!("ask-{}", super::random_word(12));
            send("easel.save", json!({ "id": id, "revision": 0, "title": name, "cards": cards }));
            p.back = vec![Request { kind: "easel.delete".into(), payload: json!({ "id": id, "revision": 1 }) }];
            p.makes = Some((Is::Easel, id.into()));
            p.say = format!("Made the easel {name}");
        }
        "change_theme" => {
            let parts = parts(step);
            send(
                "theme.change",
                json!({ "windowId": w, "theme": world.theme.id, "parts": parts, "by": "asked", "wish": wish, "chat": chat }),
            );
            p.back = vec![Request {
                kind: "theme.turn".into(),
                payload: json!({ "windowId": w, "theme": world.theme.id, "rows": [result(0, "change")], "on": false }),
            }];
            p.makes = Some((Is::Change, result(0, "change")));
            p.say = said_of_parts(&parts);
        }
        "make_theme" => {
            let name = step.text("name").unwrap_or("My Theme");
            let base = step.text("from").and_then(|t| world.theme_called(t)).map(|(id, _)| id);
            let mut values = Object::new();
            for part in parts(step) {
                if let Some(what) = json::string(part.get("what")) {
                    values.insert(
                        what.to_owned(),
                        part.get("to").or_else(|| part.get("by")).cloned().unwrap_or(Value::Null),
                    );
                }
            }
            if base.is_none() {
                world.facts.recipes.complete(name, wish, &mut values);
            }
            if let Some(base) = base {
                // (As it is now, with what they changed in it, and then the rest.)
                send(
                    "theme.make",
                    json!({ "windowId": w, "space": world.space(), "copy": base, "name": name, "by": "asked", "wish": wish, "chat": chat }),
                );
                let parts = parts(step);
                if !parts.is_empty() {
                    send(
                        "theme.change",
                        json!({ "windowId": w, "theme": result(0, "theme"), "parts": parts, "by": "asked", "wish": wish, "chat": chat }),
                    );
                }
            } else {
                send(
                    "theme.make",
                    json!({ "windowId": w, "space": world.space(), "base": null, "values": values, "name": name, "by": "asked", "wish": wish, "chat": chat }),
                );
            }
            p.back = vec![Request {
                kind: "theme.delete".into(),
                payload: json!({ "windowId": w, "theme": result(0, "theme") }),
            }];
            p.say = format!("Made the theme {name}");
        }
        "take_back" | "put_back" => {
            let on = step.name == "put_back";
            let theme = &world.theme;
            if theme.changes.is_empty() {
                return Err("This theme has no changes to take back.".into());
            }
            if let Some(to) = step.text("to") {
                let (_, row) = names.real(to).ok_or_else(|| gone(to))?;
                send("theme.back", json!({ "windowId": w, "theme": theme.id, "to": row }));
                p.say = "Went back to an earlier look".into();
            } else {
                let changes = step.list("changes");
                let keep = step.list("keep");
                if changes == ["all"] && keep.is_empty() {
                    send("theme.back", json!({ "windowId": w, "theme": theme.id, "to": "original" }));
                    p.say = format!("Back to the original {}", cut(&theme.name, 40));
                } else {
                    let mut rows = Vec::new();
                    for id in &changes {
                        if *id == "all" {
                            rows.extend(theme.changes.iter().filter(|c| c.on != on).map(|c| c.id.clone()));
                            continue;
                        }
                        match names.real(id) {
                            Some((Is::Change, row)) if theme.changes.iter().any(|c| c.id == row) => rows.push(row),
                            _ => return Err(gone(id)),
                        }
                    }
                    p.things =
                        theme.changes.iter().filter(|c| rows.contains(&c.id)).map(|c| cut(&c.name, 60)).collect();
                    // (Only some parts of a wish stay: the others by name.)
                    let mut payload = json!({ "windowId": w, "theme": theme.id, "rows": rows, "on": on });
                    if !keep.is_empty() {
                        let parts: Vec<&str> = theme
                            .changes
                            .iter()
                            .filter(|c| rows.contains(&c.id))
                            .flat_map(|c| c.parts.iter().map(String::as_str))
                            .filter(|part| !keep.contains(part))
                            .collect::<HashSet<_>>()
                            .into_iter()
                            .collect();
                        let mut parts = parts;
                        parts.sort_unstable();
                        if parts.is_empty() {
                            return Err("Nothing would be left to take back.".into());
                        }
                        payload["parts"] = json!(parts);
                    }
                    send("theme.turn", payload);
                    let what = if let [one] = p.things.as_slice() {
                        format!("“{one}”")
                    } else {
                        count(rows.len(), "change", "changes")
                    };
                    p.say = if on { format!("Put back {what}") } else { format!("Took back {what}") };
                }
            }
            p.back = vec![Request {
                kind: "theme.turn".into(),
                payload: json!({ "windowId": w, "theme": theme.id, "rows": [result(0, "change")], "on": false }),
            }];
        }
        _ => return Err(format!("{} isn't something to carry out.", step.name)),
    }
    if p.undoes {
        for r in &mut p.requests {
            r.payload["undo"] = json!({ "words": cut(&p.say, 140) });
        }
    }
    Ok(p)
}

/// The start of today, as the app says it (`lists.today`), or a day at most ago.
fn today(now: f64, lists: &Object) -> Value {
    let said = json::num(lists.get("today")).filter(|t| *t <= now && now - *t <= 25.0 * 3_600_000.0);
    crate::protocol::number(said.unwrap_or(now - 12.0 * 3_600_000.0)).unwrap_or(Value::Null)
}

/// The address behind a tab, pin, favorite, archived or visited page; an app has none.
fn address(state: &LibState, is: Is, real: &str) -> Option<String> {
    match is {
        Is::Tab => {
            state.kept.get(real).filter(|k| matches!(k.target, LibTarget::Web { .. })).map(|k| k.url.to_string())
        }
        Is::Pin => state.pins.iter().find(|p| *p.id == *real).map(|p| p.url.to_string()),
        Is::Favorite => state.favorites.iter().find(|f| *f.id == *real).map(|f| f.url.to_string()),
        Is::Archived => state.archive.iter().find(|a| *a.id == *real).map(|a| a.url.to_string()),
        Is::Visited => Some(real.to_owned()),
        _ => None,
    }
    .filter(|u| crate::library::js::is_web_page(u))
}

fn shown_place(place: &str) -> &str {
    match place {
        "settings" => "Settings",
        "themes" => "Themes",
        "history" => "History",
        "archive" => "the archive",
        "downloads" => "Downloads",
        "media" => "Media",
        "easels" => "Easels",
        "site_looks" => "Boosts",
        "link_rules" => "Link Rules",
        "spaces" => "Spaces",
        _ => "the Brief",
    }
}

/// A theme's change in a few words, until its own list has named it.
fn said_of_parts(parts: &[Value]) -> String {
    let words: Vec<String> = parts
        .iter()
        .map(|p| {
            let what = p["what"].as_str().unwrap_or("");
            match json::int(p.get("by")) {
                Some(n) => {
                    let up = n > 0;
                    match what {
                        "warmth" => if up { "warmer colors" } else { "cooler colors" }.into(),
                        "strength" => if up { "stronger colors" } else { "softer colors" }.into(),
                        "depth" => if up { "darker" } else { "lighter" }.into(),
                        "text" => if up { "larger text" } else { "smaller text" }.into(),
                        "rows" => if up { "higher rows" } else { "lower rows" }.into(),
                        "corners" => if up { "rounder corners" } else { "sharper corners" }.into(),
                        "shadow" => if up { "deeper shadow" } else { "less shadow" }.into(),
                        other => format!("{} {other}", if up { "more" } else { "less" }),
                    }
                }
                None => {
                    let to = p["to"].as_str().unwrap_or("");
                    match what {
                        "ground" => "another background color".into(),
                        "accent" => "another accent color".into(),
                        "less" => format!("less {to}"),
                        _ => format!("{what} {to}"),
                    }
                }
            }
        })
        .collect();
    let mut all = words.join(", ");
    if let Some(first) = all.get(..1).map(str::to_uppercase) {
        all.replace_range(..1, &first);
    }
    cut(&all, 80)
}

#[cfg(test)]
#[path = "carry_tests.rs"]
mod tests;
