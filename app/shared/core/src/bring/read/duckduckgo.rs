//! DuckDuckGo's bookmarks: the rows of its `Bookmarks.sqlite`, handed over as JSON. One list of folders and bookmarks;
//! its favorites are bookmarks too, marked, so they come with the others.

use std::collections::{HashMap, HashSet};

use serde_json::Value;

use super::{Bookmarks, Given, ONLY, Take, Wanted, When, at, json, text};
use crate::bring::Why;
use crate::bring::plan::{Maker, Part, Plan};

/// Everything the person sees there, in its order: what's on its way out, or stands for something another device has,
/// isn't. (The table is one its system makes from the browser's model, hence the names.)
pub const ROWS: &str = "SELECT Z_PK AS id, ZPARENT AS parent, ZISFOLDER AS folder, ZTITLE AS title, ZURL AS url, \
                        ZUUID AS uuid FROM ZBOOKMARKENTITY WHERE COALESCE(ZISPENDINGDELETION, 0) = 0 \
                        AND COALESCE(ZISSTUB, 0) = 0 ORDER BY ZPARENT, Z_FOK_PARENT, Z_PK";
const FILE: &str = "Bookmarks.sqlite";
/// The folder all the others are in.
const TOP: &str = "bookmarks_root";

pub(super) const WANTED: &[Wanted] = &[Wanted { path: FILE, take: Take::Rows(ROWS), when: When::Always }];

pub(super) fn read(app: &str, files: &[Given]) -> Result<Plan, Why> {
    let file = *at(files, FILE).first().map(|(_, f)| f).ok_or(Why::WrongFolder)?;
    let all = json(file)?;
    let rows = all.as_array().ok_or(Why::Unknown)?;
    let number = |r: &Value, key: &str| r.get(key).and_then(Value::as_i64);
    let mut under: HashMap<i64, Vec<&Value>> = HashMap::new();
    for row in rows {
        if let Some(parent) = number(row, "parent") {
            under.entry(parent).or_default().push(row);
        }
    }
    let top = rows.iter().find(|r| text(r.get("uuid")) == TOP).and_then(|r| number(r, "id")).ok_or(Why::Unknown)?;
    let mut maker = Maker::new();
    let mut plan = Plan::new(app);
    let mut found = Bookmarks::new(ONLY);
    let into = found.part(&mut maker, Part::Bar);
    // (Each folder is walked once, whatever the rows say.)
    let mut seen = HashSet::from([top]);
    let steps = |id: i64| under.get(&id).into_iter().flat_map(|l| l.iter().rev().map(|r| Some(*r)));
    let mut todo: Vec<Option<&Value>> = steps(top).collect();
    while let Some(step) = todo.pop() {
        let Some(row) = step else {
            into.close();
            continue;
        };
        let title = text(row.get("title"));
        if number(row, "folder") != Some(1) {
            into.link(maker.link("", text(row.get("url")), title, None));
        } else if let Some(id) = number(row, "id").filter(|id| seen.insert(*id)) {
            into.open("", title, None);
            todo.push(None);
            todo.extend(steps(id));
        }
    }
    plan.spaces.extend(found.space(None, None, true, &mut maker));
    Ok(super::bookmarks(maker, plan))
}
