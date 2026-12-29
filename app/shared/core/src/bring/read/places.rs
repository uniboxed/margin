//! Firefox's bookmarks: the rows of its `places.sqlite`, handed over as JSON (the core opens no database). The same file
//! holds the person's whole history: the one question asked of it ([`ROWS`]) is of the bookmarks' table, and of the
//! other only the addresses those name.

use std::collections::{HashMap, HashSet};

use serde_json::Value;

use super::{Bookmarks, Given, ONLY, Take, Wanted, When, at, json, text};
use crate::bring::Why;
use crate::bring::plan::{LeftWhy, Maker, Part, Plan, Profile, clean};

/// The bookmarks (`type` 1) and folders (2), in their order.
pub const ROWS: &str = "SELECT b.id, b.type, b.parent, b.title, b.guid, p.url FROM moz_bookmarks b \
                        LEFT JOIN moz_places p ON p.id = b.fk WHERE b.type IN (1, 2) ORDER BY b.parent, b.position";
/// The names people see for their profiles, where there are any.
const GROUP_ROWS: &str = "SELECT path, name FROM Profiles";

const FILE: &str = "Profiles/*/places.sqlite";
const INI: &str = "profiles.ini";
const GROUPS: &str = "Profile Groups/*.sqlite";

pub(super) const WANTED: &[Wanted] = &[
    Wanted { path: INI, take: Take::Bytes, when: When::Always },
    Wanted { path: GROUPS, take: Take::Rows(GROUP_ROWS), when: When::Always },
    Wanted { path: FILE, take: Take::Rows(ROWS), when: When::Always },
];

pub(super) fn read(app: &str, files: &[Given]) -> Result<Plan, Why> {
    let ini = at(files, INI).first().map(|(_, f)| String::from_utf8_lossy(&f.bytes).into_owned());
    let places = at(files, FILE);
    if places.is_empty() {
        return Err(if ini.is_some() { Why::Empty } else { Why::WrongFolder });
    }
    let (mut names, first) = names(ini.as_deref().unwrap_or_default());
    for (_, f) in at(files, GROUPS) {
        for row in json(f).ok().as_ref().and_then(Value::as_array).into_iter().flatten() {
            let folder = text(row.get("path")).rsplit('/').next().unwrap_or_default();
            if !text(row.get("name")).is_empty() {
                names.insert(folder.to_owned(), text(row.get("name")).to_owned());
            }
        }
    }
    let mut maker = Maker::new();
    let mut plan = Plan::new(app);
    let mut why = None;
    for (folder, f) in &places {
        let name = clean(names.get(*folder).map_or(*folder, String::as_str), 200);
        plan.profiles.push(Profile { key: (*folder).to_owned(), name: name.clone() });
        let rows = json(f).and_then(|v| match v {
            Value::Array(rows) => Ok(rows),
            _ => Err(Why::Unknown),
        });
        let rows = match rows {
            Ok(rows) => rows,
            Err(e) => {
                why = why.or(Some(e));
                maker.part(Part::Bar);
                maker.leave(LeftWhy::Unreadable, &name);
                continue;
            }
        };
        // (The one a bookmarks file would be of has that file's key.)
        let key = if places.len() == 1 || first.as_deref() == Some(*folder) { ONLY } else { folder };
        let mut all = Bookmarks::new(key);
        profile(&rows, &mut all, &mut maker);
        let name = (places.len() > 1).then_some(name.as_str());
        plan.spaces.extend(all.space(name, Some(folder), true, &mut maker));
    }
    let plan = super::bookmarks(maker, plan);
    match why {
        Some(why) if plan.is_empty() => Err(why),
        _ => Ok(plan),
    }
}

/// `profiles.ini`: each profile's name by its folder's, and the folder of the one that's opened by itself.
fn names(ini: &str) -> (HashMap<String, String>, Option<String>) {
    let folder = |path: &str| path.rsplit('/').next().unwrap_or_default().to_owned();
    let mut names = HashMap::new();
    let mut first = None;
    let mut section = "";
    let (mut name, mut path) = (String::new(), String::new());
    for line in ini.lines().chain(["[end]"]) {
        let line = line.trim();
        if line.starts_with('[') {
            if section.starts_with("[Profile") && !path.is_empty() && !name.is_empty() {
                names.insert(folder(&path), std::mem::take(&mut name));
            }
            (name, path) = (String::new(), String::new());
            section = line;
        } else if let Some((key, value)) = line.split_once('=') {
            match (key, section) {
                ("Name", _) => name = value.to_owned(),
                ("Path", _) => path = value.to_owned(),
                ("Default", s) if s.starts_with("[Install") => first = Some(folder(value)),
                _ => {}
            }
        }
    }
    (names, first)
}

fn profile(rows: &[Value], all: &mut Bookmarks, maker: &mut Maker) {
    let mut under: HashMap<i64, Vec<&Value>> = HashMap::new();
    let mut roots: HashMap<&str, i64> = HashMap::new();
    for row in rows {
        let id = row.get("id").and_then(Value::as_i64);
        if let Some(parent) = row.get("parent").and_then(Value::as_i64) {
            under.entry(parent).or_default().push(row);
        }
        if let Some(id) = id {
            roots.insert(text(row.get("guid")), id);
        }
    }
    // (Each folder is walked once, whatever the rows say.)
    let mut seen: HashSet<i64> = HashSet::new();
    for (root, part, own) in [
        ("toolbar_____", Part::Bar, false),
        ("menu________", Part::Other, false),
        ("unfiled_____", Part::Other, false),
        ("mobile______", Part::Other, true),
    ] {
        let Some(&id) = roots.get(root) else { continue };
        let into = all.part(maker, part);
        if own {
            into.open("", "Mobile Bookmarks", None);
        }
        let mut todo: Vec<Option<&Value>> = Vec::new();
        let steps = |id: i64| under.get(&id).into_iter().flat_map(|l| l.iter().rev().map(|v| Some(*v)));
        if seen.insert(id) {
            todo.extend(steps(id));
        }
        while let Some(step) = todo.pop() {
            let Some(row) = step else {
                into.close();
                continue;
            };
            let title = text(row.get("title"));
            match (row.get("type").and_then(Value::as_i64), row.get("id").and_then(Value::as_i64)) {
                (Some(1), _) => {
                    let url = text(row.get("url"));
                    // (Its own searches, dressed as bookmarks.)
                    if !url.starts_with("place:") {
                        into.link(maker.link("", url, title, None));
                    }
                }
                (Some(2), Some(id)) => {
                    if seen.insert(id) {
                        into.open("", title, None);
                        todo.push(None);
                        todo.extend(steps(id));
                    }
                }
                _ => maker.leave(LeftWhy::Unreadable, title),
            }
        }
        if own {
            into.close();
        }
    }
}
