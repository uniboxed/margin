//! What's to bring, the same whatever it came from ([`Plan`]), and what the readers write it with ([`Maker`], [`Rows`]):
//! every text and address of a stranger's file is cleaned here, every limit held here, and what can't come is counted
//! here ([`Left`]). A plan stays in the app: the page gets names and counts.

use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap, HashSet};

use sha2::{Digest, Sha256};

use super::{ADDRESS_MAX, LINKS_MAX};
use crate::library::js;
use crate::library::model::order::CUSTOM_TITLE_MAX;
use crate::library::model::{FOLDER_NAME_MAX, MAX_FOLDER_DEPTH};

/// The titles kept of what stayed behind, a group.
const TITLES_KEPT: usize = 200;
/// A space's name, at most (the library's).
const SPACE_NAME_MAX: usize = 200;
/// A page's title, at most: a stranger's file has no say in how big the library gets.
const TITLE_MAX: usize = 300;
/// A folder without a name (the library's own word).
const NO_NAME: &str = "New Folder";
/// Folders deeper than this are read as if they were this deep.
const LEVELS_READ: usize = 32;
/// Folders in one space, at most: the next ones' links go into the one that's open. (Nobody has this many; a file made to
/// fill the memory would.)
const FOLDERS_MAX: usize = 10_000;

/// Everything a source has for Margin, cleaned and within every limit.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Plan {
    /// The source's id (`browsers::sources`), or [`super::FROM_FILE`].
    pub app: String,
    pub spaces: Vec<PlanSpace>,
    /// In their order, more than Margin has room for too.
    pub favorites: Vec<Link>,
    pub rules: Vec<PlanRule>,
    /// The profiles its spaces are of, by their folders' names.
    pub profiles: Vec<Profile>,
    /// Tabs left open there, newest first.
    pub archive: Vec<Closed>,
    pub left: Left,
    /// What stayed behind of the other bookmarks: said only when they come too.
    pub left_of_other: Left,
}

#[derive(Clone, Debug, PartialEq)]
pub struct PlanSpace {
    /// The same at every import.
    pub key: String,
    pub name: String,
    /// Empty: none (the space shows its name's first letter).
    pub emoji: String,
    /// `#rrggbb`; None: Margin's own first.
    pub color: Option<String>,
    /// The library's normalized background value. Its in-memory Background uses Rc and stays on the library thread.
    pub background: Option<serde_json::Value>,
    /// Its profile ([`Profile::key`]).
    pub profile: Option<String>,
    pub rows: Vec<Row>,
    /// Its other bookmarks (not the bar's): they come only when asked for, in one folder.
    pub other: Vec<Row>,
}

/// One of a space's pinned tabs or folders.
#[derive(Clone, Debug, PartialEq)]
pub enum Row {
    Link(Link),
    Folder(PlanFolder),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Link {
    pub key: String,
    pub url: String,
    pub title: String,
    /// The name the person gave it.
    pub name: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct PlanFolder {
    pub key: String,
    pub name: String,
    pub emoji: Option<String>,
    pub rows: Vec<Row>,
}

/// A link rule: addresses that match go to that space.
#[derive(Clone, Debug, PartialEq)]
pub struct PlanRule {
    pub key: String,
    pub pattern: String,
    /// The space's key.
    pub space: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Profile {
    /// Its folder's name.
    pub key: String,
    /// The name people see.
    pub name: String,
}

/// A tab that was open there.
#[derive(Clone, Debug, PartialEq)]
pub struct Closed {
    pub key: String,
    pub url: String,
    pub title: String,
    /// The space's key.
    pub space: String,
    /// When it was used last (ms since 1970), if the file says.
    pub at: Option<f64>,
}

impl Plan {
    pub fn new(app: &str) -> Plan {
        Plan { app: app.into(), ..Plan::default() }
    }

    /// Whether there's nothing in it to bring.
    pub fn is_empty(&self) -> bool {
        self.favorites.is_empty()
            && self.archive.is_empty()
            && self.spaces.iter().all(|s| s.rows.is_empty() && s.other.is_empty())
    }
}

/// The links under some rows.
pub fn links_in(rows: &[Row]) -> usize {
    rows.iter()
        .map(|r| match r {
            Row::Link(_) => 1,
            Row::Folder(f) => links_in(&f.rows),
        })
        .sum()
}

// ---- what stayed behind ----------------------------------------------------------------------------------------------

/// Why something wasn't brought (or not to its place), in the order it's shown.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum LeftWhy {
    /// No web page: a file, a browser's own page, a script.
    NotWeb,
    /// Something only that browser can open (Arc's easels).
    OnlyThere,
    /// A favorite Margin had no room for: pinned instead, so not lost.
    Favorites,
    /// A tab open there that the Archive had no free place for.
    Archive,
    /// A link rule Margin's own can't say, or whose space didn't come.
    Rules,
    /// That address is pinned in that space already.
    There,
    /// Brought once, removed by the person since.
    Removed,
    /// Past the most links an import takes.
    TooMany,
    /// A part of the file that couldn't be read.
    Unreadable,
}

impl LeftWhy {
    pub const ALL: [LeftWhy; 9] = [
        LeftWhy::NotWeb,
        LeftWhy::OnlyThere,
        LeftWhy::Favorites,
        LeftWhy::Archive,
        LeftWhy::Rules,
        LeftWhy::There,
        LeftWhy::Removed,
        LeftWhy::TooMany,
        LeftWhy::Unreadable,
    ];

    /// Its name in the record and for the page.
    pub const fn word(self) -> &'static str {
        match self {
            LeftWhy::NotWeb => "notWeb",
            LeftWhy::OnlyThere => "onlyThere",
            LeftWhy::Favorites => "favorites",
            LeftWhy::Archive => "archive",
            LeftWhy::Rules => "rules",
            LeftWhy::There => "there",
            LeftWhy::Removed => "removed",
            LeftWhy::TooMany => "tooMany",
            LeftWhy::Unreadable => "unreadable",
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct LeftGroup {
    pub n: usize,
    /// The first of their titles (no address): in memory only, never in the record or the log.
    pub titles: Vec<String>,
}

/// What stayed behind, by why.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Left(BTreeMap<LeftWhy, LeftGroup>);

impl Left {
    pub fn add(&mut self, why: LeftWhy, title: &str) {
        let g = self.0.entry(why).or_default();
        g.n += 1;
        if g.titles.len() < TITLES_KEPT {
            let title = clean(title, TITLE_MAX);
            if !title.is_empty() {
                g.titles.push(title);
            }
        }
    }

    /// Of a record: its count alone.
    pub(crate) fn count(&mut self, why: LeftWhy, n: usize) {
        if n > 0 {
            self.0.entry(why).or_default().n += n;
        }
    }

    pub fn add_all(&mut self, other: &Left) {
        for (why, g) in &other.0 {
            let mine = self.0.entry(*why).or_default();
            mine.n += g.n;
            let room = TITLES_KEPT.saturating_sub(mine.titles.len());
            mine.titles.extend(g.titles.iter().take(room).cloned());
        }
    }

    pub fn n(&self, why: LeftWhy) -> usize {
        self.0.get(&why).map_or(0, |g| g.n)
    }

    pub fn is_empty(&self) -> bool {
        self.0.values().all(|g| g.n == 0)
    }

    pub fn groups(&self) -> impl Iterator<Item = (LeftWhy, &LeftGroup)> {
        self.0.iter().filter(|(_, g)| g.n > 0).map(|(why, g)| (*why, g))
    }
}

// ---- texts and addresses ---------------------------------------------------------------------------------------------

/// Marks that steer how a text is shown and could make one name look like another. (The joiners emoji and some scripts
/// are written with stay.)
fn steers(c: char) -> bool {
    matches!(c, '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{61c}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}')
}

/// A stranger's text made one line without control or direction marks, cut at `max` UTF-16 units.
pub fn clean(text: &str, max: usize) -> String {
    // (Far more than is kept is never walked: a title can be megabytes long.)
    let text = js::slice16(text, max.saturating_mul(8).max(4_096));
    let plain = !text.chars().any(|c| c.is_control() || steers(c));
    let text: Cow<'_, str> = if plain {
        Cow::Borrowed(text)
    } else {
        Cow::Owned(
            text.chars()
                .map(|c| if js::is_space(c) { ' ' } else { c })
                .filter(|c| !c.is_control() && !steers(*c))
                .collect(),
        )
    };
    js::trim(js::slice16(js::trim(&js::squash_spaces(&text)), max)).to_owned()
}

/// A page's address as Margin keeps one from outside: http or https with a host, no name and password in it, not too long.
pub fn address(raw: &str) -> Option<String> {
    checked_address(raw).ok()
}

fn checked_address(raw: &str) -> Result<String, LeftWhy> {
    let raw = js::trim(raw);
    if raw.len() > 4 * ADDRESS_MAX {
        return Err(LeftWhy::Unreadable);
    }
    let mut u = url::Url::parse(raw).map_err(|_| LeftWhy::NotWeb)?;
    if !matches!(u.scheme(), "http" | "https") || u.host_str().is_none_or(str::is_empty) {
        return Err(LeftWhy::NotWeb);
    }
    if !u.username().is_empty() {
        u.set_username("").map_err(|_| LeftWhy::Unreadable)?;
    }
    if u.password().is_some() {
        u.set_password(None).map_err(|_| LeftWhy::Unreadable)?;
    }
    let s: String = u.into();
    (s.len() <= ADDRESS_MAX).then_some(s).ok_or(LeftWhy::Unreadable)
}

/// The site's name: what a link without words is called (many people's bars have only icons).
pub fn site_of(url: &str) -> String {
    let host = url::Url::parse(url).ok().and_then(|u| u.host_str().map(str::to_owned)).unwrap_or_default();
    clean(host.strip_prefix("www.").filter(|h| !h.is_empty()).unwrap_or(&host), TITLE_MAX)
}

/// An emoji as it's written there, if it's one: short, no letters (a drawing's name isn't an emoji), no marks.
pub fn emoji(text: &str) -> Option<String> {
    let text = js::trim(text);
    // (Circled and squared letters are letters to Unicode and emoji to people.)
    let letter = |c: char| c.is_alphabetic() && !matches!(c, 'Ⓜ' | '\u{1f100}'..='\u{1f1ff}');
    let ok = !text.is_empty()
        && js::len16(text) <= 16
        && text.chars().count() <= 8
        && !text.is_ascii()
        && !text.chars().any(|c| letter(c) || c.is_control() || js::is_space(c) || steers(c));
    ok.then(|| text.to_owned())
}

/// A text's own number, long enough that two never share one: the ids are made with it, so it never changes.
pub(crate) fn digest(text: &str) -> String {
    hex::encode(&Sha256::digest(text.as_bytes())[..10])
}

// ---- what the readers write with -------------------------------------------------------------------------------------

/// Where a reader is: the bar's (a sidebar's) or the other bookmarks, which stay behind unless they're asked for.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Part {
    #[default]
    Bar,
    Other,
}

/// One import's limits and counts, whichever reader fills the plan.
pub(crate) struct Maker {
    links: usize,
    other: usize,
    left: Left,
    left_of_other: Left,
    part: Part,
}

impl Maker {
    pub(crate) fn new() -> Maker {
        Maker { links: 0, other: 0, left: Left::default(), left_of_other: Left::default(), part: Part::Bar }
    }

    /// What's written from here on is this part's.
    pub(crate) fn part(&mut self, part: Part) {
        self.part = part;
    }

    pub(crate) fn leave(&mut self, why: LeftWhy, title: &str) {
        match self.part {
            Part::Bar => self.left.add(why, title),
            Part::Other => self.left_of_other.add(why, title),
        }
    }

    /// A link cleaned and counted; None: left behind, and counted as that. An empty key: made by who holds it.
    pub(crate) fn link(&mut self, key: &str, url: &str, title: &str, name: Option<&str>) -> Option<Link> {
        let said = name.filter(|n| !js::trim(n).is_empty()).unwrap_or(title);
        let url = checked_address(url).map_err(|why| self.leave(why, said)).ok()?;
        // A menu can precede the toolbar in an export, or the next profile's bar in a folder.
        // Reserve the full allowance for bars. At the end only the remaining room goes to the others.
        if self.links >= LINKS_MAX || (self.part == Part::Other && self.links + self.other >= LINKS_MAX) {
            self.leave(LeftWhy::TooMany, said);
            return None;
        }
        match self.part {
            Part::Bar => self.links += 1,
            Part::Other => self.other += 1,
        }
        let mut title = clean(title, TITLE_MAX);
        if title.is_empty() {
            title = site_of(&url);
        }
        let name = name.map(|n| clean(n, CUSTOM_TITLE_MAX)).filter(|n| !n.is_empty() && *n != title);
        Some(Link { key: key.to_owned(), url, title, name })
    }

    /// A tab left open there. (They aren't counted among the links: the Archive has a limit of its own.)
    pub(crate) fn closed(&mut self, key: &str, url: &str, title: &str, space: &str, at: Option<f64>) -> Option<Closed> {
        let url = checked_address(url).map_err(|why| self.leave(why, title)).ok()?;
        let mut title = clean(title, TITLE_MAX);
        if title.is_empty() {
            title = site_of(&url);
        }
        let at = at.filter(|t| t.is_finite() && *t > 0.0);
        Some(Closed { key: key.to_owned(), url, title, space: space.to_owned(), at })
    }

    /// The plan with what stayed behind, the open tabs newest first (those without a date last).
    pub(crate) fn finish(mut self, mut plan: Plan) -> Plan {
        fn fit(rows: &mut Vec<Row>, room: &mut usize, left: &mut Left) {
            rows.retain_mut(|row| match row {
                Row::Link(l) if *room == 0 => {
                    left.add(LeftWhy::TooMany, &l.title);
                    false
                }
                Row::Link(_) => {
                    *room -= 1;
                    true
                }
                Row::Folder(f) => {
                    fit(&mut f.rows, room, left);
                    !f.rows.is_empty()
                }
            });
        }
        if self.other + self.links > LINKS_MAX {
            let mut room = LINKS_MAX;
            for s in &mut plan.spaces {
                fit(&mut s.rows, &mut room, &mut self.left);
            }
            for s in &mut plan.spaces {
                fit(&mut s.other, &mut room, &mut self.left_of_other);
            }
        }
        plan.archive.sort_by(|a, b| b.at.unwrap_or(0.0).total_cmp(&a.at.unwrap_or(0.0)));
        plan.left.add_all(&self.left);
        // (No others that stay behind: what was among them is said with the rest.)
        let others = plan.spaces.iter().any(|s| !s.other.is_empty());
        if others { &mut plan.left_of_other } else { &mut plan.left }.add_all(&self.left_of_other);
        for s in &mut plan.spaces {
            s.name = clean(&s.name, SPACE_NAME_MAX);
        }
        plan
    }
}

/// A space's rows as a reader walks them: open a folder, put links in, close it. Folders deeper than Margin's go flat
/// into the last one that fits, empty ones are left out, and two of one key become one.
pub(crate) struct Rows {
    /// The open folders, the space itself first.
    open: Vec<PlanFolder>,
    /// Folders open that aren't ones of their own here.
    past: usize,
    folders: usize,
    /// The names down to here, the part's first: a bookmark's key is made of them ([`Rows::by_path`]).
    path: Option<Path>,
}

struct Path {
    profile: String,
    names: Vec<String>,
    /// Folders open below the last name.
    below: usize,
}

impl Rows {
    /// For things with ids of their own.
    pub(crate) fn by_id() -> Rows {
        Rows { open: vec![Rows::folder(String::new(), String::new(), None)], past: 0, folders: 0, path: None }
    }

    /// For bookmarks: a folder goes by the names down to it, a link by those and its address, whatever way they came.
    /// `profile`: its folder's name. `part`: `bar` or `other`.
    pub(crate) fn by_path(profile: &str, part: &str) -> Rows {
        let path = Path { profile: profile.to_owned(), names: vec![part.to_owned()], below: 0 };
        Rows { path: Some(path), ..Rows::by_id() }
    }

    fn folder(key: String, name: String, emoji: Option<String>) -> PlanFolder {
        PlanFolder { key, name, emoji, rows: Vec::new() }
    }

    fn key_of(&self, url: Option<&str>) -> Option<String> {
        let Path { profile, names, .. } = self.path.as_ref()?;
        // (A line break can't be in a name: `clean` took them out.)
        let folder = names.join("\n");
        Some(match url {
            Some(url) => format!("{profile}:{}", digest(&format!("{folder}\n\n{}", js::normalize_url(url)))),
            None => format!("{profile}:f{}", digest(&folder)),
        })
    }

    pub(crate) fn open(&mut self, key: &str, name: &str, emoji: Option<String>) {
        // Two long names may look the same once cut to fit and still name different folders.
        let mut name = clean(name, TITLE_MAX);
        if name.is_empty() {
            name = NO_NAME.to_owned();
        }
        if let Some(path) = &mut self.path {
            if path.names.len() > LEVELS_READ {
                path.below += 1;
            } else {
                path.names.push(name.clone());
            }
        }
        if self.past > 0 || self.open.len() > MAX_FOLDER_DEPTH || self.folders >= FOLDERS_MAX {
            self.past += 1;
            return;
        }
        self.folders += 1;
        let key = self.key_of(None).unwrap_or_else(|| key.to_owned());
        self.open.push(Rows::folder(key, clean(&name, FOLDER_NAME_MAX), emoji));
    }

    /// The innermost open folder closed. (More closed than opened: nothing.)
    pub(crate) fn close(&mut self) {
        if self.open.len() == 1 && self.past == 0 {
            return;
        }
        if let Some(path) = &mut self.path {
            if path.below > 0 {
                path.below -= 1;
            } else {
                path.names.pop();
            }
        }
        if self.past > 0 {
            self.past -= 1;
            return;
        }
        if let (Some(folder), Some(into)) = (self.open.pop(), self.open.last_mut()) {
            into.rows.push(Row::Folder(folder));
        }
    }

    pub(crate) fn link(&mut self, link: Option<Link>) {
        let Some(mut link) = link else { return };
        if let Some(key) = self.key_of(Some(&link.url)) {
            link.key = key;
        }
        if let Some(into) = self.open.last_mut() {
            into.rows.push(Row::Link(link));
        }
    }

    /// Everything still open closed (a file cut off), and the rows.
    pub(crate) fn finish(mut self, maker: &mut Maker) -> Vec<Row> {
        while self.open.len() > 1 || self.past > 0 {
            self.close();
        }
        self.open.pop().map(|top| tidy(top.rows, maker)).unwrap_or_default()
    }
}

/// Rows with every key once: folders of one key made one where the first is, a link that's there already dropped, a
/// folder with nothing in it left out.
fn tidy(rows: Vec<Row>, maker: &mut Maker) -> Vec<Row> {
    let mut out: Vec<Option<Row>> = Vec::with_capacity(rows.len());
    let mut folders: HashMap<String, usize> = HashMap::new();
    let mut links: HashSet<String> = HashSet::new();
    for row in rows {
        match row {
            Row::Link(l) => {
                if links.insert(l.key.clone()) {
                    out.push(Some(Row::Link(l)));
                } else {
                    maker.leave(LeftWhy::There, &l.title);
                }
            }
            Row::Folder(f) => match folders.get(&f.key).and_then(|at| out[*at].as_mut()) {
                Some(Row::Folder(first)) => first.rows.extend(f.rows),
                _ => {
                    folders.insert(f.key.clone(), out.len());
                    out.push(Some(Row::Folder(f)));
                }
            },
        }
    }
    out.into_iter()
        .flatten()
        .filter_map(|row| match row {
            Row::Folder(f) => {
                let rows = tidy(f.rows, maker);
                (!rows.is_empty()).then_some(Row::Folder(PlanFolder { rows, ..f }))
            }
            link => Some(link),
        })
        .collect()
}
