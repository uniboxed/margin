//! What an AI is told of what's open: a page of plain text, with a short id for each thing it may name back.
//!
//! - **The ids are the chat's own** (`t3`, `p2`, `s1`), kept as long as the chat, never Margin's: one the AI makes up
//!   names nothing.
//! - **As little as does the job:** titles cut and without mail addresses, sites and never whole addresses, no profile
//!   names, nothing of a space hidden from AI but its name. A private window has no rows at all.
//! - Whatever a page can write into its title is quoted, on one line, with every fence taken out ([`Opening::clean`]).
//! - What changes least comes first, so an AI that keeps the beginning of a question needn't read it again.

use std::collections::HashSet;

use serde_json::Value;

use crate::json;
use crate::library::js;
use crate::library::model::order::{Kind as Entry, pin_order};
use crate::library::state::{Item, LibState, LibTarget};

use super::block::Opening;
use super::world::{Change, World};
use super::{count, cut};

/// What an id stands for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, serde::Serialize, serde::Deserialize)]
pub enum Is {
    Space,
    Tab,
    Pin,
    Favorite,
    Folder,
    Split,
    Archived,
    /// A page in the history (its address).
    Visited,
    Rule,
    /// An app on this Mac (its bundle id).
    App,
    Easel,
    Download,
    /// Something done in this chat (its place in it).
    Done,
    /// A change of the theme.
    Change,
}

impl Is {
    fn sign(self) -> &'static str {
        match self {
            Is::Space => "s",
            Is::Tab => "t",
            Is::Pin => "p",
            Is::Favorite => "v",
            Is::Folder => "f",
            Is::Split => "x",
            Is::Archived => "r",
            Is::Visited => "h",
            Is::Rule => "k",
            Is::App => "a",
            Is::Easel => "e",
            Is::Download => "w",
            Is::Done => "d",
            Is::Change => "c",
        }
    }
}

/// The chat's ids: given once, never to anything else.
#[derive(Clone, Debug, Default)]
pub struct Ids {
    given: Vec<(Is, String)>,
}

impl Ids {
    pub fn of(&mut self, is: Is, real: &str) -> String {
        let mut n = 0;
        for (i, r) in &self.given {
            if *i == is {
                n += 1;
                if r == real {
                    return format!("{}{n}", is.sign());
                }
            }
        }
        self.given.push((is, real.to_owned()));
        format!("{}{}", is.sign(), n + 1)
    }

    /// What an id of the AI's names; none: nothing was ever called that.
    pub fn real(&self, id: &str) -> Option<(Is, &str)> {
        let id = id.trim();
        let digits = id.find(|c: char| c.is_ascii_digit())?;
        let n: usize = id[digits..].parse().ok()?;
        let (is, real) = self.given.iter().filter(|(i, _)| i.sign() == &id[..digits]).nth(n.checked_sub(1)?)?;
        Some((*is, real))
    }
}

/// How much is said.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Form {
    /// For Apple's small model: what's in front, the spaces, twelve tabs.
    Small,
    Usual,
}

impl Form {
    fn title(self) -> usize {
        if self == Form::Small { 28 } else { 60 }
    }
    fn tabs(self) -> usize {
        if self == Form::Small { 12 } else { 60 }
    }
    /// The most signs of the whole.
    fn most(self) -> usize {
        if self == Form::Small { 1_300 } else { 3_600 }
    }
}

/// Everything needed to put the state into words.
pub struct Teller<'a, 'w> {
    pub world: &'a World<'w>,
    pub ids: &'a mut Ids,
    pub opening: &'a Opening,
    /// The spaces the person keeps from AIs.
    pub hidden: &'a HashSet<String>,
    pub app: &'a str,
}

/// A text of somebody else's on one line, quoted, with nothing in it that isn't for eyes, and no mail address.
pub fn quoted(opening: &Opening, text: &str, most: usize) -> String {
    let text = one_line(opening, text);
    format!("\"{}\"", cut(&text.replace(['"', '“', '”'], "'"), most))
}

/// Titles, reports of a change and text copied from a page can themselves contain a whole address.
pub fn one_line(opening: &Opening, text: &str) -> String {
    opening
        .clean(text)
        .split(|c: char| c.is_whitespace() || c.is_control())
        .filter(|w| !w.is_empty())
        .map(|w| {
            if is_mail(w) {
                return "(mail)".into();
            }
            if w.contains("/Users/") || w.contains(":\\Users\\") || w.starts_with("~/") {
                return "(file)".into();
            }
            if w.contains("://") {
                let host = site(w.trim_start_matches(|c: char| !c.is_alphanumeric()));
                return if host.is_empty() { "(address)".into() } else { host };
            }
            w.to_owned()
        })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn is_mail(word: &str) -> bool {
    let word = word.trim_matches(|c: char| !c.is_alphanumeric());
    word.split_once('@').is_some_and(|(a, b)| !a.is_empty() && b.contains('.'))
}

/// An address's site, without its `www.`; one of the app's own pages: its name.
pub fn site(url: &str) -> String {
    let Some(parts) = js::url_parts(url).filter(|_| js::is_web_page(url)) else { return String::new() };
    parts.hostname.strip_prefix("www.").unwrap_or(&parts.hostname).to_owned()
}

/// "now", "4m", "3h", "2d".
pub fn ago(now: f64, at: f64) -> String {
    if !at.is_finite() || at <= 0.0 {
        return "long ago".into();
    }
    match (now - at) / 60_000.0 {
        m if m < 1.0 => "now".into(),
        m if m < 60.0 => format!("{}m", m as i64),
        m if m < 48.0 * 60.0 => format!("{}h", (m / 60.0) as i64),
        m => format!("{}d", (m / 1440.0) as i64),
    }
}

impl Teller<'_, '_> {
    pub fn title(&self, text: &str, form: Form) -> String {
        quoted(self.opening, text, form.title())
    }

    fn seen(&self, space: &str) -> bool {
        !self.hidden.contains(space)
    }

    /// The id a person would name an open item by: its pin's or favorite's, when it's one's page.
    pub fn item_id(&mut self, item: &Item) -> String {
        if let Some(pin) = &item.pinned_by {
            return self.ids.of(Is::Pin, pin);
        }
        if let Some(favorite) = &item.favorite_id {
            return self.ids.of(Is::Favorite, favorite);
        }
        self.ids.of(Is::Tab, &item.id)
    }

    pub fn item_row(&mut self, item: &Item, form: Form) -> String {
        let id = self.item_id(item);
        let title = self.title(item.custom_title.as_deref().unwrap_or(&item.title), form);
        match &item.target {
            LibTarget::App { name, .. } => format!("{id} {} app", quoted(self.opening, name, form.title())),
            LibTarget::Margin { .. } => format!("{id} {title} {}'s own page", self.app),
            LibTarget::Web { .. } => format!("{id} {title} {}", site(&item.url)).trim_end().to_owned(),
        }
    }

    fn space_name(&self, name: &str) -> String {
        let name = quoted(self.opening, name, 40);
        name.trim_matches('"').to_owned()
    }

    /// The whole of it, for one question.
    pub fn text(&mut self, form: Form, done: &[(String, String)], meanwhile: &[String]) -> String {
        let state = self.world.library.state();
        let here = self.world.space();
        let mut out = vec!["Now in ".to_owned() + self.app];
        if let Some(language) = &self.world.language {
            out.push(format!("They write in: {}", cut(language, 30)));
        }
        // (A hidden one isn't named either: a name can say it all.)
        let hidden = self.hidden;
        let spaces: Vec<String> = state
            .spaces
            .iter()
            .filter(|s| !hidden.contains(&*s.id))
            .map(|s| {
                let id = self.ids.of(Is::Space, &s.id);
                let mark = if *s.id == *here { " (here)" } else { "" };
                format!("{id} {}{mark}", self.space_name(&s.name))
            })
            .collect();
        out.push(format!("Spaces: {}.", spaces.join(", ")));
        if self.world.facts.add_ons {
            let add_ons = crate::library::add_ons::list(self.world.library);
            let names = add_ons
                .iter()
                .map(|r| {
                    format!(
                        "{} {}{}",
                        r["id"].as_str().unwrap_or(""),
                        quoted(self.opening, r["name"].as_str().unwrap_or(""), 40),
                        if r["on"] == false { " off" } else { "" }
                    )
                })
                .collect::<Vec<_>>();
            if !names.is_empty() {
                out.push(format!("Add-ons: {}", names.join(", ")));
            }
        }
        let shown = self.seen(&here);
        if form == Form::Usual && shown {
            self.pins(&state, &here, &mut out);
        }
        self.settings(form, &mut out);
        if shown {
            self.theme(form, &mut out);
            self.tabs(&state, &here, form, &mut out);
        } else {
            out.push("This space is hidden from you: nothing in it can be read or named.".into());
        }
        if !done.is_empty() {
            let rows: Vec<String> =
                done.iter().rev().take(8).map(|(id, say)| format!("{id} {}", one_line(self.opening, say))).collect();
            out.push(format!("Done in this chat, newest first: {}.", rows.join("; ")));
        }
        if shown && !meanwhile.is_empty() {
            out.push(format!("Meanwhile: {}.", one_line(self.opening, &meanwhile.join("; "))));
        }
        self.opening.clean(&out.join("\n"))
    }

    fn pins(&mut self, state: &LibState, here: &str, out: &mut Vec<String>) {
        let favorites: Vec<String> = state
            .favorites
            .iter()
            .take(24)
            .map(|f| {
                let id = self.ids.of(Is::Favorite, &f.id);
                format!(
                    "{id} {} {}",
                    self.title(f.custom_title.as_deref().unwrap_or(&f.title), Form::Small),
                    site(&f.url)
                )
                .trim_end()
                .to_owned()
            })
            .collect();
        if !favorites.is_empty() {
            out.push(format!("Favorites: {}.", favorites.join("; ")));
        }
        let mut rows = Vec::new();
        self.level(state, here, None, 0, &mut rows);
        if rows.is_empty() {
            return;
        }
        let all = rows.len();
        rows.truncate(50);
        let more =
            if all > rows.len() { format!("; {} more, find lists them", all - rows.len()) } else { String::new() };
        out.push(format!("Pins here: {}{more}.", rows.join("; ")));
    }

    fn level(&mut self, state: &LibState, space: &str, folder: Option<&str>, depth: usize, rows: &mut Vec<String>) {
        if depth > 8 {
            return;
        }
        for e in pin_order(state, space, folder) {
            match e.kind {
                Entry::Folder => {
                    let Some(f) = state.folders.iter().find(|f| f.id == e.id) else { continue };
                    let id = self.ids.of(Is::Folder, &f.id);
                    rows.push(format!("{id} {}/", self.space_name(&f.name)));
                    self.level(state, space, Some(&f.id), depth + 1, rows);
                }
                Entry::Pin => {
                    let Some(p) = state.pins.iter().find(|p| p.id == e.id) else { continue };
                    let id = self.ids.of(Is::Pin, &p.id);
                    let title = self.title(p.custom_title.as_deref().unwrap_or(&p.title), Form::Small);
                    let inside = folder
                        .and_then(|f| state.folders.iter().find(|x| *x.id == *f))
                        .map_or(String::new(), |f| format!(" in {}", self.ids.of(Is::Folder, &f.id)));
                    rows.push(format!("{id} {title} {}{inside}", site(&p.url)));
                }
            }
        }
    }

    /// Only what isn't as it comes.
    fn settings(&mut self, form: Form, out: &mut Vec<String>) {
        let settings = self.world.settings();
        let mut rows: Vec<String> = Vec::new();
        for f in self.world.facts.of(super::facts::Kind::Setting) {
            if super::steps::off_limits(&f.id) {
                continue;
            }
            let now = f.value(&settings);
            // (A list holds sites of the person's: how many, not which.)
            let said = if f.form == "list" {
                count(now.as_array().map_or(0, Vec::len), "entry", "entries")
            } else {
                one_line(self.opening, &f.named(now))
            };
            if *now != f.default && !(f.form == "list" && now.as_array().is_none_or(Vec::is_empty)) {
                rows.push(format!("{}={said}", f.id));
            }
        }
        rows.truncate(if form == Form::Small { 6 } else { 20 });
        if !rows.is_empty() {
            out.push(format!("Settings changed: {}.", rows.join(", ")));
        }
    }

    fn theme(&mut self, form: Form, out: &mut Vec<String>) {
        let theme = &self.world.theme;
        if theme.name.is_empty() {
            return;
        }
        let fields: Vec<String> = theme.fields.iter().map(|(k, v)| format!("{}={}", cut(k, 30), cut(v, 30))).collect();
        let name = self.space_name(&theme.name);
        out.push(if form == Form::Small || fields.is_empty() {
            format!("Theme here: {name}.")
        } else {
            format!("Theme here: {name}. {}.", fields.join(", "))
        });
        if form == Form::Usual && !theme.changes.is_empty() {
            let rows: Vec<String> = theme.changes.iter().take(12).map(|c| self.change(c)).collect();
            out.push(format!("Its changes, newest first: {}.", rows.join("; ")));
        }
    }

    fn change(&mut self, c: &Change) -> String {
        let id = self.ids.of(Is::Change, &c.id);
        let who = if c.by_hand { "by hand" } else { "asked" };
        let off = if c.on { "" } else { ", taken back" };
        format!(
            "{id} {} ({}), {who} {} ago{off}",
            quoted(self.opening, &c.name, 50),
            c.parts.join(", "),
            ago(self.world.now, c.at)
        )
        .replace("now ago", "now")
    }

    fn tabs(&mut self, state: &LibState, here: &str, form: Form, out: &mut Vec<String>) {
        let mut open: Vec<_> = state
            .kept
            .values()
            .filter(|k| *k.space_id == *here && k.pinned_by.is_none() && k.favorite_id.is_none())
            .collect();
        open.sort_by(|a, b| b.last_active.total_cmp(&a.last_active).then(a.id.cmp(&b.id)));
        let all = open.len();
        let used: usize = out.iter().map(|l| l.chars().count() + 1).sum();
        let mut room = form.most().saturating_sub(used).max(400);
        let mut rows = Vec::new();
        for k in open.into_iter().take(form.tabs()) {
            let row = format!("{}, {}", self.item_row(k, form), ago(self.world.now, k.last_active));
            let long = row.chars().count() + 2;
            if long > room {
                break;
            }
            room -= long;
            rows.push(row);
        }
        if all > 0 {
            let more =
                if all > rows.len() { format!("; {} more, find lists them", all - rows.len()) } else { String::new() };
            out.push(format!("Tabs here (last used): {}{more}.", rows.join("; ")));
        }
        for s in state.splits.iter().filter(|s| *s.space_id == *here).take(4) {
            let panes: Vec<String> =
                s.panes.iter().filter_map(|p| state.kept.get(p).cloned()).map(|k| self.item_id(&k)).collect();
            out.push(format!("Split: {} of {}.", self.ids.of(Is::Split, &s.id), panes.join(", ")));
        }
        let playing: Vec<_> =
            self.world.live.iter().filter(|r| r.audible).filter_map(|r| state.kept.get(&r.item).cloned()).collect();
        let hidden = self.hidden;
        for k in playing.iter().filter(|k| !hidden.contains(&*k.space_id)).take(3) {
            out.push(format!("Playing: {}.", self.item_row(k, form)));
        }
        if let Some(k) = self.world.front().and_then(|i| state.kept.get(i)).filter(|k| self.seen(&k.space_id)) {
            out.push(format!("In front: {}.", self.item_row(k, form)));
        }
    }

    /// The rows of a `find`: what's asked for, one a line, and the ids of what found no room.
    pub fn find(&mut self, step: &json::Object) -> String {
        let text = |k: &str| json::string(step.get(k)).unwrap_or("");
        let list = text("list");
        let words: Vec<String> = text("words").to_lowercase().split_whitespace().map(str::to_owned).collect();
        let fits = |parts: &[&str]| words.iter().all(|w| parts.iter().any(|p| p.to_lowercase().contains(w.as_str())));
        let limit = json::int(step.get("limit")).unwrap_or(40).clamp(1, 200) as usize;
        let unused = json::num(step.get("unused_hours")).map(|h| self.world.now - h.clamp(0.0, 8760.0) * 3_600_000.0);
        let space = match text("space") {
            "" => None,
            id => match self.ids.real(id) {
                Some((Is::Space, real)) => Some(real.to_owned()),
                _ => return format!("There's no space {}.", cut(id, 20)),
            },
        };
        let state = self.world.library.state();
        let now = self.world.now;
        let (hidden, world) = (self.hidden, self.world);
        let within = |id: &str| !hidden.contains(id) && space.as_deref().is_none_or(|s| s == id);
        let mut rows: Vec<String> = Vec::new();
        match list {
            "before_link" => {
                if let Some(item) = world
                    .lists
                    .get("beforeLink")
                    .and_then(Value::as_str)
                    .and_then(|id| state.kept.get(id))
                    .filter(|item| within(&item.space_id))
                {
                    rows.push(format!(
                        "{} before the last outside link. Open this ID to return to its current layout.",
                        self.item_row(item, Form::Usual)
                    ));
                }
            }
            "tabs" | "open_tabs" | "other_copies" => {
                let current = world
                    .front()
                    .and_then(|id| state.kept.get(id))
                    .filter(|k| !hidden.contains(&*k.space_id) && matches!(k.target, LibTarget::Web { .. }));

                let mut found: Vec<_> = state
                    .kept
                    .values()
                    .filter(|k| within(&k.space_id))
                    .filter(|k| list == "tabs" || world.is_open(&k.id))
                    .filter(|k| {
                        list != "other_copies"
                            || current.is_some_and(|front| {
                                front.id != k.id && front.url == k.url && matches!(k.target, LibTarget::Web { .. })
                            })
                    })
                    .filter(|k| unused.is_none_or(|t| k.last_active < t && world.front() != Some(&*k.id)))
                    .filter(|k| fits(&[&k.title, k.custom_title.as_deref().unwrap_or(""), &k.url]))
                    .cloned()
                    .collect();
                found.sort_by(|a, b| b.last_active.total_cmp(&a.last_active).then(a.id.cmp(&b.id)));
                for k in found {
                    let there = self.ids.of(Is::Space, &k.space_id);
                    let browser = match &k.target {
                        LibTarget::Web { browser, .. } if list == "other_copies" => format!(", {browser}"),
                        _ => String::new(),
                    };
                    rows.push(format!(
                        "{}, {there}{browser}, {}",
                        self.item_row(&k, Form::Usual),
                        ago(now, k.last_active)
                    ));
                }
            }
            "pins" => {
                for p in state.pins.iter().filter(|p| within(&p.space_id)) {
                    let name = p.custom_title.as_deref().unwrap_or(&p.title);
                    if fits(&[name, &p.title, &p.url]) {
                        let (id, there) = (self.ids.of(Is::Pin, &p.id), self.ids.of(Is::Space, &p.space_id));
                        let inside = p
                            .folder_id
                            .as_ref()
                            .map_or(String::new(), |f| format!(", in {}", self.ids.of(Is::Folder, f)));
                        rows.push(format!("{id} {} {}, {there}{inside}", self.title(name, Form::Usual), site(&p.url)));
                    }
                }
            }
            "favorites" => {
                for f in state.favorites.iter() {
                    let name = f.custom_title.as_deref().unwrap_or(&f.title);
                    if fits(&[name, &f.title, &f.url]) {
                        rows.push(format!(
                            "{} {} {}",
                            self.ids.of(Is::Favorite, &f.id),
                            self.title(name, Form::Usual),
                            site(&f.url)
                        ));
                    }
                }
            }
            "folders" => {
                for f in state.folders.iter().filter(|f| within(&f.space_id) && fits(&[&f.name])) {
                    let n = state.pins.iter().filter(|p| p.folder_id == Some(f.id.clone())).count();
                    let (id, there) = (self.ids.of(Is::Folder, &f.id), self.ids.of(Is::Space, &f.space_id));
                    rows.push(format!(
                        "{id} {}, {there}, {}",
                        self.title(&f.name, Form::Usual),
                        count(n, "pin", "pins")
                    ));
                }
            }
            "splits" => {
                for s in state.splits.iter().filter(|s| within(&s.space_id)) {
                    let panes: Vec<String> = s
                        .panes
                        .iter()
                        .filter_map(|p| state.kept.get(p).cloned())
                        .map(|k| self.item_row(&k, Form::Small))
                        .collect();
                    rows.push(format!("{} of {}", self.ids.of(Is::Split, &s.id), panes.join(" and ")));
                }
            }
            "archive" => {
                for a in state.archive.iter().filter(|a| within(&a.space_id) && fits(&[&a.title, &a.url])) {
                    let id = self.ids.of(Is::Archived, &a.id);
                    rows.push(format!(
                        "{id} {} {}, closed {}",
                        self.title(&a.title, Form::Usual),
                        site(&a.url),
                        ago(now, a.closed_at)
                    ));
                    if rows.len() > limit {
                        break;
                    }
                }
            }
            "history" => {
                let asked = serde_json::json!({ "query": words.join(" ") });
                if words.is_empty() {
                    return "Say which words to look for in the history.".into();
                }
                // (The history doesn't say from which space a page is: sites open or pinned in a hidden one stay out.)
                let theirs: HashSet<String> = state
                    .kept
                    .values()
                    .filter(|k| hidden.contains(&*k.space_id))
                    .map(|k| site(&k.url))
                    .chain(state.pins.iter().filter(|p| hidden.contains(&*p.space_id)).map(|p| site(&p.url)))
                    .collect();
                let found = self.world.library.perform(crate::library::object::HISTORY_SEARCH, &asked);
                for r in json::array(found.outcome.result.get("rows")).into_iter().flatten() {
                    let url = json::string(r.get("url")).unwrap_or("");
                    if theirs.contains(&site(url)) {
                        continue;
                    }
                    let id = self.ids.of(Is::Visited, url);
                    let title = self.title(json::string(r.get("title")).unwrap_or(""), Form::Usual);
                    let last = ago(now, json::num(r.get("last")).unwrap_or(0.0));
                    rows.push(format!("{id} {title} {}, {last}", site(url)));
                }
            }
            "link_rules" => {
                for r in state.air_traffic.iter().filter(|r| !hidden.contains(&*r.space_id)) {
                    let (id, there) = (self.ids.of(Is::Rule, &r.id), self.ids.of(Is::Space, &r.space_id));
                    rows.push(format!(
                        "{id} {} opens in {there}{}",
                        cut(&r.pattern, 80),
                        if r.enabled { "" } else { " (off)" }
                    ));
                }
            }
            "easels" => {
                let found = self.world.library.perform("easel.list", &Value::Null);
                for r in found.outcome.result.as_array().into_iter().flatten() {
                    let (Some(id), title) = (json::string(r.get("id")), json::string(r.get("title")).unwrap_or(""))
                    else {
                        continue;
                    };
                    if fits(&[title]) {
                        rows.push(format!("{} {}", self.ids.of(Is::Easel, id), self.title(title, Form::Usual)));
                    }
                }
            }
            "media" => {
                for r in self.world.live.iter().filter(|r| r.audible) {
                    if let Some(k) = state.kept.get(&r.item).cloned().filter(|k| self.seen(&k.space_id)) {
                        rows.push(format!(
                            "{}{}",
                            self.item_row(&k, Form::Usual),
                            if r.muted { ", muted" } else { "" }
                        ));
                    }
                }
            }
            "apps" | "downloads" => {
                let is = if list == "apps" { Is::App } else { Is::Download };
                for r in json::array(self.world.lists.get(list)).into_iter().flatten() {
                    let (Some(id), name) = (json::string(r.get("id")), json::string(r.get("name")).unwrap_or(""))
                    else {
                        continue;
                    };
                    if fits(&[name]) {
                        rows.push(format!("{} {}", self.ids.of(is, id), self.title(name, Form::Usual)));
                    }
                }
            }
            "site_looks" => {
                for look in super::carry::looks(&self.world.settings()) {
                    if let Some(site) = json::string(look.get("site")).filter(|s| fits(&[s])) {
                        rows.push(site.to_owned());
                    }
                }
            }
            "windows" => rows.push(count(state.windows.len(), "window", "windows")),
            _ => return "There's no such list.".into(),
        }
        self.opening.clean(&self.listed(rows, limit))
    }

    fn listed(&self, rows: Vec<String>, limit: usize) -> String {
        if rows.is_empty() {
            return "Nothing found.".into();
        }
        let all = rows.len();
        let (mut out, mut room, mut ids) = (Vec::new(), 4_000usize, Vec::new());
        for row in rows.iter().take(limit) {
            let long = row.chars().count() + 1;
            if ids.is_empty() && long <= room {
                room -= long;
                out.push(row.clone());
            } else {
                ids.push(row.split(' ').next().unwrap_or("").to_owned());
            }
        }
        if !ids.is_empty() {
            out.push(format!("And without their titles: {}", ids.join(" ")));
        }
        if all > limit {
            out.push(format!("({} of {all})", limit));
        }
        out.join("\n")
    }
}

#[cfg(test)]
#[path = "state_text_tests.rs"]
mod tests;
