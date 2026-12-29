//! Safari's bookmarks (`Bookmarks.plist`, handed over as JSON): a tree of lists and leaves. What Safari calls Favorites is
//! the bar. The Reading List stays there, and nothing else of its folder is asked for (its history lies beside it).

use serde_json::Value;

use super::{Bookmarks, Given, ONLY, Take, Wanted, When, at, json, text};
use crate::bring::Why;
use crate::bring::plan::{LeftWhy, Maker, Part, Plan, Rows};

const FILE: &str = "Bookmarks.plist";

pub(super) const WANTED: &[Wanted] = &[Wanted { path: FILE, take: Take::PropertyList, when: When::Always }];

/// Its own lists at the top, by names that are the same in every language.
const BAR: &str = "BookmarksBar";
const MENU: &str = "BookmarksMenu";
const READING_LIST: &str = "com.apple.ReadingList";

pub(super) fn read(app: &str, files: &[Given]) -> Result<Plan, Why> {
    let files = at(files, FILE);
    let (_, file) = files.first().ok_or(Why::WrongFolder)?;
    let root = json(file)?;
    let lists = root.get("Children").and_then(Value::as_array).ok_or(Why::Unknown)?;
    let mut maker = Maker::new();
    let mut all = Bookmarks::new(ONLY);
    for v in lists {
        match text(v.get("Title")) {
            READING_LIST => {}
            BAR => children(v, all.part(&mut maker, Part::Bar), &mut maker),
            MENU => children(v, all.part(&mut maker, Part::Other), &mut maker),
            _ => one(v, all.part(&mut maker, Part::Other), &mut maker),
        }
    }
    let mut plan = Plan::new(app);
    plan.spaces.extend(all.space(None, None, true, &mut maker));
    Ok(super::bookmarks(maker, plan))
}

/// (No deeper than the JSON's own 128 levels.)
fn children(list: &Value, rows: &mut Rows, maker: &mut Maker) {
    for v in list.get("Children").and_then(Value::as_array).into_iter().flatten() {
        one(v, rows, maker);
    }
}

fn one(v: &Value, rows: &mut Rows, maker: &mut Maker) {
    match text(v.get("WebBookmarkType")) {
        "WebBookmarkTypeLeaf" => {
            let title = text(v.pointer("/URIDictionary/title"));
            rows.link(maker.link("", text(v.get("URLString")), title, None));
        }
        "WebBookmarkTypeList" => {
            rows.open("", text(v.get("Title")), None);
            children(v, rows, maker);
            rows.close();
        }
        "WebBookmarkTypeProxy" => {} // (the history's place in the menu)
        _ => maker.leave(LeftWhy::Unreadable, text(v.get("Title"))),
    }
}
