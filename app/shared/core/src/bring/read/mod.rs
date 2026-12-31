//! The readers: a browser's files as bytes in, a [`Plan`] out. No file is opened here: [`wanted`] says which ones a format
//! needs, whoever may open files hands them over ([`Given`]).
//!
//! They're strangers' files. A part with another shape than expected is left out and counted, never a stop; a loop, a
//! folder a thousand deep or a size past every reason ends in an answer; nothing in them is run or followed.
//!
//! Each format is a file of its own here and one line in [`READERS`]: leaving one out takes those away.

pub mod arc;
pub mod ardia;
pub mod bookmarks_json;
pub mod cra;
pub mod duckduckgo;
pub mod html;
mod lz4;
pub mod places;
pub mod safari;
pub mod zen;

use serde_json::Value;

use super::apply::OTHER_BOOKMARKS;
use super::plan::{LeftWhy, Link, Maker, Part, Plan, PlanFolder, PlanSpace, Row, Rows};
use super::{FILE_MAX, UNPACKED_MAX, Why};
use crate::browsers::sources::Format;
use crate::library::js;
use crate::library::model::MAX_FOLDER_DEPTH;
use crate::session::first_run::FIRST_SPACE;

/// How a file is handed over.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Take {
    /// As it is.
    Bytes,
    /// A property list, as JSON.
    PropertyList,
    /// This question's rows, as a JSON list of objects by the columns' names. (A database another app has open is
    /// copied first, into a folder of Margin's own that's removed at once.)
    Rows(&'static str),
    /// Not opened: only that it's there, when it last changed, and its size in bytes, in digits.
    Facts,
}

/// When a file is handed over.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum When {
    /// Always, if it's there.
    Always,
    /// Only if [`read`] answered [`Why::Broken`] without it: a copy the browser keeps.
    Spare,
}

/// One of the files a format is in: its place in the source's folder, `*` for a name (or a part of one) that differs.
/// Only regular files, no link that leads out of the folder, none past [`FILE_MAX`].
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Wanted {
    pub path: &'static str,
    pub take: Take,
    pub when: When,
}

/// A file handed over.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Given {
    /// Its place in the source's folder, with `/` between the names.
    pub path: String,
    /// Its bytes, or what [`Take`] asks for instead. None at all: it's there and couldn't be read, which is that part's
    /// trouble and not the others'.
    pub bytes: Vec<u8>,
    /// When it last changed (ms since 1970).
    pub at: f64,
}

struct Reader {
    format: Format,
    wanted: &'static [Wanted],
    read: fn(&str, &[Given]) -> Result<Plan, Why>,
}

const READERS: &[Reader] = &[
    Reader { format: Format::ArcSidebar, wanted: arc::WANTED, read: arc::read },
    Reader { format: Format::ChromiumBookmarks, wanted: bookmarks_json::WANTED, read: bookmarks_json::read },
    Reader { format: Format::SafariBookmarks, wanted: safari::WANTED, read: safari::read },
    Reader { format: Format::FirefoxPlaces, wanted: places::WANTED, read: places::read },
    Reader { format: Format::ZenSession, wanted: zen::WANTED, read: zen::read },
    Reader { format: Format::ArdiaSession, wanted: ardia::WANTED, read: ardia::read },
    Reader { format: Format::CraSidebar, wanted: cra::WANTED, read: cra::read },
    Reader { format: Format::DuckDuckGoBookmarks, wanted: duckduckgo::WANTED, read: duckduckgo::read },
];

/// The files a format is in. None: there's no reader for it, only for a bookmarks file.
pub fn wanted(format: Format) -> &'static [Wanted] {
    READERS.iter().find(|r| r.format == format).map_or(&[], |r| r.wanted)
}

/// What the files have for Margin. `app`: the source's id. [`Why::WrongFolder`]: none of them is one of that browser's.
pub fn read(format: Format, app: &str, files: &[Given]) -> Result<Plan, Why> {
    let reader = READERS.iter().find(|r| r.format == format).ok_or(Why::Unknown)?;
    let max = |f: &Given| match reader.wanted.iter().find(|w| place(w.path, &f.path).is_some()).map(|w| w.take) {
        Some(Take::Rows(_) | Take::PropertyList) => UNPACKED_MAX,
        _ => FILE_MAX,
    };
    if files.iter().any(|f| f.bytes.len() > max(f)) {
        return Err(Why::Broken);
    }
    let plan = (reader.read)(app, files)?;
    if plan.is_empty() { Err(Why::Empty) } else { Ok(plan) }
}

/// What a file's path has where the wanted one has its `*` (nothing, when it has none). None: another file.
fn place<'a>(wanted: &str, path: &'a str) -> Option<&'a str> {
    let Some((before, after)) = wanted.split_once('*') else {
        return (wanted == path).then_some("");
    };
    let part = path.strip_prefix(before)?.strip_suffix(after)?;
    (!part.is_empty() && !part.contains('/')).then_some(part)
}

/// The files at one place, each with what stands for its `*`.
fn at<'a>(files: &'a [Given], wanted: &str) -> Vec<(&'a str, &'a Given)> {
    files.iter().filter_map(|f| Some((place(wanted, &f.path)?, f))).collect()
}

/// A file's JSON. (Deeper than the parser goes, 128 levels, is broken too: nobody's file is.)
fn json(f: &Given) -> Result<Value, Why> {
    serde_json::from_slice(f.bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&f.bytes)).map_err(|_| Why::Broken)
}

/// A file's JSON, or that of the newest of its `copies` that has what's looked for. (Why not: what the file itself said
/// counts, not its copies.)
fn whole(files: &[Given], file: &str, copies: &[&str], has: impl Fn(&Value) -> bool) -> Result<Value, Why> {
    let mut spare: Vec<&Given> = copies.iter().flat_map(|c| at(files, c)).map(|(_, f)| f).collect();
    spare.sort_by(|a, b| b.at.total_cmp(&a.at).then_with(|| b.path.cmp(&a.path)));
    let mut why = Why::WrongFolder;
    for f in at(files, file).into_iter().map(|(_, f)| f).chain(spare) {
        match json(f).and_then(|v| if has(&v) { Ok(v) } else { Err(Why::Unknown) }) {
            Ok(v) => return Ok(v),
            Err(e) if why == Why::WrongFolder => why = e,
            Err(_) => {}
        }
    }
    Err(why)
}

fn text(v: Option<&Value>) -> &str {
    v.and_then(Value::as_str).unwrap_or_default()
}

fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key).and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

/// One more favorite, for a browser that has a list of them for each space or profile: Margin has one, so a page comes
/// once.
fn favorite(link: Option<Link>, list: &mut Vec<Link>, maker: &mut Maker) {
    let Some(link) = link else { return };
    if list.iter().any(|f| js::normalize_url(&f.url) == js::normalize_url(&link.url)) {
        maker.leave(LeftWhy::There, link.name.as_deref().unwrap_or(&link.title));
    } else {
        list.push(link);
    }
}

/// A colour from three parts, each 0 to 1 (outside of that: the nearest).
fn hex([r, g, b]: [f64; 3]) -> String {
    let part = |x: f64| if x.is_finite() { (x.clamp(0.0, 1.0) * 255.0).round() as u8 } else { 0 };
    format!("#{:02x}{:02x}{:02x}", part(r), part(g), part(b))
}

/// The key of the profile there's only one of, and of a bookmarks file, which doesn't say its own: so both give the same
/// ids.
const ONLY: &str = "Default";

/// A profile's bookmarks as they're walked: the bar's and the others.
struct Bookmarks {
    /// The profile's key in the ids.
    key: String,
    bar: Rows,
    other: Rows,
}

impl Bookmarks {
    fn new(key: &str) -> Bookmarks {
        Bookmarks { key: key.to_owned(), bar: Rows::by_path(key, "bar"), other: Rows::by_path(key, "other") }
    }

    /// Where a part's things go.
    fn part(&mut self, maker: &mut Maker, part: Part) -> &mut Rows {
        maker.part(part);
        match part {
            Part::Bar => &mut self.bar,
            Part::Other => &mut self.other,
        }
    }

    /// The space they make, named after the profile (the only one: as Margin's own first space). `bar`: the file says
    /// which of them is the bar; if not, all of it comes. None: no bookmarks at all.
    fn space(self, name: Option<&str>, profile: Option<&str>, bar: bool, maker: &mut Maker) -> Option<PlanSpace> {
        maker.part(Part::Bar);
        let mut rows = self.bar.finish(maker);
        maker.part(Part::Other);
        let mut other = self.other.finish(maker);
        if !bar {
            rows.append(&mut other);
        }
        if rows.is_empty() && other.is_empty() {
            return None;
        }
        Some(PlanSpace {
            key: self.key,
            name: name.filter(|n| !n.trim().is_empty()).unwrap_or(FIRST_SPACE.0).to_owned(),
            emoji: String::new(),
            color: None,
            background: None,
            profile: profile.map(str::to_owned),
            rows,
            other,
        })
    }
}

/// Apply the shared limit before promoting the other bookmarks of a profile with an empty bar.
fn bookmarks(maker: Maker, plan: Plan) -> Plan {
    // Leave one level for the enclosing Other Bookmarks folder.
    fn nest(rows: &mut Vec<Row>, depth: usize) {
        if depth == MAX_FOLDER_DEPTH {
            *rows = std::mem::take(rows)
                .into_iter()
                .flat_map(|r| match r {
                    Row::Folder(f) => f.rows,
                    link => vec![link],
                })
                .collect();
        } else {
            for row in rows {
                if let Row::Folder(f) = row {
                    nest(&mut f.rows, depth + 1);
                }
            }
        }
    }

    let mut plan = maker.finish(plan);
    plan.spaces.retain(|sp| !sp.rows.is_empty() || !sp.other.is_empty());
    for sp in &mut plan.spaces {
        nest(&mut sp.other, 1);
        if sp.rows.is_empty() {
            sp.rows.push(Row::Folder(PlanFolder {
                key: format!("{}:other", sp.key),
                name: OTHER_BOOKMARKS.to_owned(),
                emoji: None,
                rows: std::mem::take(&mut sp.other),
            }));
        }
    }
    if plan.spaces.iter().all(|sp| sp.other.is_empty()) {
        plan.left.add_all(&std::mem::take(&mut plan.left_of_other));
    }
    plan
}

#[cfg(test)]
mod tests;
