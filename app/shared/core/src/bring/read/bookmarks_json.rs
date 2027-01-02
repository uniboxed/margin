//! Bookmarks as every browser built on Chromium keeps them: `Bookmarks`, a JSON file in each profile's folder, and beside
//! it `AccountBookmarks` for somebody signed in without sync. The roots go by their keys, since their names are in the
//! browser's language.

use serde_json::Value;

use super::{Bookmarks, Given, ONLY, Take, Wanted, When, at, json, text};
use crate::bring::Why;
use crate::bring::plan::{LeftWhy, Maker, Part, Plan, Profile, Rows, clean};

const NAMES: &str = "Local State";
const FILE: &str = "*/Bookmarks";
const ACCOUNT: &str = "*/AccountBookmarks";
const COPY: &str = "*/Bookmarks.bak";
/// Written beside those by newer versions, packed with a key only the browser has. Later ones write only these.
const LOCKED: &str = "*/EncryptedBookmarks2";
const ACCOUNT_LOCKED: &str = "*/EncryptedAccountBookmarks2";
/// Some have the only profile's files in the folder itself.
const LONE: &str = "Bookmarks";

pub(super) const WANTED: &[Wanted] = &[
    Wanted { path: NAMES, take: Take::Bytes, when: When::Always },
    Wanted { path: FILE, take: Take::Bytes, when: When::Always },
    Wanted { path: ACCOUNT, take: Take::Bytes, when: When::Always },
    Wanted { path: LONE, take: Take::Bytes, when: When::Always },
    Wanted { path: LOCKED, take: Take::Facts, when: When::Always },
    Wanted { path: ACCOUNT_LOCKED, take: Take::Facts, when: When::Always },
    Wanted { path: COPY, take: Take::Bytes, when: When::Spare },
];

/// A plain file this much older than the locked one may not be written any more.
const GIVEN_UP: f64 = 24.0 * 3_600_000.0;

/// Whether only the locked file is kept up to date. Its time alone doesn't say so: the first version that has it writes
/// it once, whatever the plain one's age, so a person who bookmarks little has a plain file months older and still the
/// same. The lengths tell: packing puts 3 bytes before the text and fills its last 16 up.
fn given_up(plain: Option<&Given>, locked: Option<&Given>) -> bool {
    let Some(locked) = locked else { return false };
    let size: Option<usize> = std::str::from_utf8(&locked.bytes).ok().and_then(|n| n.parse().ok());
    plain.is_none_or(|p| locked.at - p.at > GIVEN_UP && size != Some(3 + 16 * (p.bytes.len() / 16 + 1)))
}

pub(super) fn read(app: &str, files: &[Given]) -> Result<Plan, Why> {
    let names = at(files, NAMES).first().and_then(|(_, f)| json(f).ok()).unwrap_or_default();
    let known = names.pointer("/profile/info_cache").and_then(Value::as_object);
    // The profiles: the folders with bookmarks in them and those the browser lists, in its order.
    let mut folders: Vec<&str> =
        [FILE, ACCOUNT, LOCKED, ACCOUNT_LOCKED].iter().flat_map(|p| at(files, p)).map(|(f, _)| f).collect();
    folders.sort_unstable();
    folders.dedup();
    let lone = at(files, LONE).first().filter(|_| !folders.contains(&ONLY)).map(|(_, f)| *f);
    if folders.is_empty() && lone.is_none() {
        // (Its folder, with no bookmarks in it, or another folder.)
        return Err(if known.is_some() { Why::Empty } else { Why::WrongFolder });
    }
    let mut profiles: Vec<Profile> = Vec::new();
    let order = names.pointer("/profile/profiles_order").and_then(Value::as_array).into_iter().flatten();
    let listed = known.into_iter().flat_map(|k| k.keys().map(String::as_str));
    for key in order.filter_map(Value::as_str).chain(lone.map(|_| ONLY)).chain(folders.iter().copied()).chain(listed) {
        let there =
            known.is_some_and(|k| k.contains_key(key)) || folders.contains(&key) || (lone.is_some() && key == ONLY);
        if there && !profiles.iter().any(|p| p.key == key) {
            // (Its name only: the same place has the person's mail.)
            let name = clean(text(known.and_then(|k| k.get(key)?.get("name"))), 200);
            profiles.push(Profile { key: key.to_owned(), name: if name.is_empty() { key.to_owned() } else { name } });
        }
    }

    let mut maker = Maker::new();
    let mut plan = Plan::new(app);
    let mut why = None;
    let mut gone = false;
    for p in &profiles {
        let of = |pattern: &str| at(files, pattern).into_iter().find(|(folder, _)| *folder == p.key).map(|(_, f)| f);
        let mut file = of(FILE);
        if p.key == ONLY {
            file = file.or(lone);
        }
        let (old, account_old) = (given_up(file, of(LOCKED)), given_up(of(ACCOUNT), of(ACCOUNT_LOCKED)));
        gone |= old || account_old;
        let mut all = Bookmarks::new(&p.key);
        let mut whole = !old && !account_old;
        // (Both files' bars are one bar, and so on: the same address in the same folder comes once.)
        for f in file.filter(|_| !old).into_iter().chain(of(ACCOUNT).filter(|_| !account_old)) {
            let read = json(f).or_else(|e| of(COPY).filter(|_| Some(f) == file).map_or(Err(e), json));
            let read =
                read.and_then(|v| if v.get("roots").is_some_and(Value::is_object) { Ok(v) } else { Err(Why::Unknown) });
            match read {
                Ok(v) => profile(&v["roots"], &mut all, &mut maker),
                Err(e) => {
                    whole = false;
                    why = why.or(Some(e));
                }
            }
        }
        if !whole {
            maker.part(Part::Bar);
            maker.leave(LeftWhy::Unreadable, &p.name);
        }
        let name = (profiles.len() > 1).then_some(p.name.as_str());
        plan.spaces.extend(all.space(name, Some(&p.key), true, &mut maker));
    }
    plan.profiles = profiles;
    let plan = super::bookmarks(maker, plan);
    match (plan.is_empty(), gone, why) {
        (true, true, _) => Err(Why::NoBookmarks),
        (true, false, Some(why)) => Err(why),
        _ => Ok(plan),
    }
}

fn profile(roots: &Value, all: &mut Bookmarks, maker: &mut Maker) {
    children(roots.get("bookmark_bar"), all.part(maker, Part::Bar), maker);
    let other = all.part(maker, Part::Other);
    children(roots.get("other"), other, maker);
    // The phone's: a folder of its own, as in the browser's bookmarks file.
    if let Some(phone) = roots.get("synced") {
        other.open("", text(phone.get("name")), None);
        children(Some(phone), other, maker);
        other.close();
    }
    // One of them keeps most of a person's under a root of its own (its bin too, which stays there).
    let Some(own) = roots.get("custom_root") else { return };
    children(own.get("unsorted"), other, maker);
    children(own.get("userRoot"), other, maker);
    for (key, name) in [("speedDial", "Speed Dial"), ("pinboard", "Pinboard"), ("unsyncedPinboard", "Pinboard")] {
        if let Some(list) = own.get(key) {
            other.open("", name, None);
            children(Some(list), other, maker);
            other.close();
        }
    }
}

/// (No deeper than the JSON's own 128 levels.)
fn children(folder: Option<&Value>, rows: &mut Rows, maker: &mut Maker) {
    for v in folder.and_then(|f| f.get("children")).and_then(Value::as_array).into_iter().flatten() {
        let name = text(v.get("name"));
        match text(v.get("type")) {
            "url" => rows.link(maker.link("", text(v.get("url")), name, None)),
            "folder" => {
                rows.open("", name, None);
                children(Some(v), rows, maker);
                rows.close();
            }
            _ => maker.leave(LeftWhy::Unreadable, name),
        }
    }
}
