// What every reader's tests share. Each format's own are beside this, in `tests/`: every file in them is made up, in the
// real one's shape.

use std::collections::HashSet;

use serde_json::{Value, json};

use super::{Given, Take, place, wanted};
use crate::bring::plan::{Link, Plan, Row, links_in};
use crate::bring::{ADDRESS_MAX, LINKS_MAX, Why};
use crate::browsers::sources::{Format, SOURCES};

mod arc;
mod ardia;
mod bookmarks_json;
mod cra;
mod duckduckgo;
mod html;
mod places;
mod safari;
mod zen;

pub(super) fn given(path: &str, v: &Value) -> Given {
    bytes(path, v.to_string().into_bytes())
}

pub(super) fn bytes(path: &str, bytes: Vec<u8>) -> Given {
    Given { path: path.into(), bytes, at: 1_798_000_000_000.0 }
}

/// Rows as lines: a folder's name in brackets with what's in it under it, a link as `title url`, with its own name first.
pub(super) fn lines(rows: &[Row]) -> Vec<String> {
    fn level(rows: &[Row], by: &str, out: &mut Vec<String>) {
        for row in rows {
            match row {
                Row::Link(l) => out.push(format!("{by}{}", line(l))),
                Row::Folder(f) => {
                    let emoji = f.emoji.as_deref().map(|e| format!("{e} ")).unwrap_or_default();
                    out.push(format!("{by}[{emoji}{}]", f.name));
                    level(&f.rows, &format!("{by}  "), out);
                }
            }
        }
    }
    let mut out = Vec::new();
    level(rows, "", &mut out);
    out
}

pub(super) fn line(l: &Link) -> String {
    let name = l.name.as_deref().map(|n| format!("{n}: ")).unwrap_or_default();
    format!("{name}{} {}", l.title, l.url)
}

/// Every link's key, in order.
pub(super) fn keys(rows: &[Row]) -> Vec<&str> {
    let mut out = Vec::new();
    for row in rows {
        match row {
            Row::Link(l) => out.push(l.key.as_str()),
            Row::Folder(f) => {
                out.push(&f.key);
                out.extend(keys(&f.rows));
            }
        }
    }
    out
}

pub(super) fn depth(rows: &[Row]) -> usize {
    rows.iter().map(|r| if let Row::Folder(f) = r { 1 + depth(&f.rows) } else { 0 }).max().unwrap_or(0)
}

/// What holds for every plan, whatever the file was.
pub(super) fn sound(plan: &Plan) {
    let one = |l: &Link| {
        assert!(l.url.starts_with("http://") || l.url.starts_with("https://"), "{}", l.url);
        assert!(l.url.len() <= ADDRESS_MAX && !l.url.contains('@'));
        assert!(!l.title.is_empty() && l.title.encode_utf16().count() <= 300);
        assert!(!l.title.chars().any(|c| c.is_control() || ('\u{202a}'..='\u{202e}').contains(&c)));
    };
    fn each(rows: &[Row], f: &dyn Fn(&Link)) {
        for row in rows {
            match row {
                Row::Link(l) => f(l),
                Row::Folder(inner) => {
                    assert!(
                        !inner.name.is_empty() && !inner.rows.is_empty(),
                        "no folder without a name or anything in it"
                    );
                    each(&inner.rows, f);
                }
            }
        }
    }
    let mut links = plan.favorites.len();
    plan.favorites.iter().for_each(one);
    for s in &plan.spaces {
        assert!(!s.key.is_empty() && !s.name.is_empty());
        for rows in [&s.rows, &s.other] {
            each(rows, &one);
            assert!(depth(rows) <= 16);
            links += links_in(rows);
            let all = keys(rows);
            assert_eq!(all.iter().collect::<HashSet<_>>().len(), all.len(), "a key twice");
        }
    }
    assert!(links <= LINKS_MAX);
}

pub(super) type Read = dyn Fn(&[Given]) -> Result<Plan, Why>;

/// A file cut off anywhere: an answer.
pub(super) fn cut_off(files: &[Given], which: usize, read: &Read) {
    let whole = files[which].bytes.len();
    for at in (0..whole).step_by((whole / 200).max(1)) {
        let mut files = files.to_vec();
        files[which].bytes.truncate(at);
        if let Ok(plan) = read(&files) {
            sound(&plan);
        }
    }
}

/// Every value in a JSON file with another type, and taken away: an answer, and what's sound of it.
pub(super) fn wrong_types(files: &[Given], which: usize, pack: &dyn Fn(&Value) -> Vec<u8>, v: &Value, read: &Read) {
    fn places(v: &Value, at: &str, out: &mut Vec<String>) {
        out.push(at.to_owned());
        match v {
            Value::Array(l) => l.iter().enumerate().for_each(|(i, v)| places(v, &format!("{at}/{i}"), out)),
            Value::Object(o) => {
                o.iter()
                    .for_each(|(k, v)| places(v, &format!("{at}/{}", k.replace('~', "~0").replace('/', "~1")), out));
            }
            _ => {}
        }
    }
    let mut all = Vec::new();
    places(v, "", &mut all);
    let others = [
        Value::Null,
        json!(true),
        json!(-1),
        json!(1.5e300),
        json!("x"),
        json!("\u{0}\u{202e}"),
        json!([]),
        json!(["a", { "id": "b" }, 5]),
        json!({}),
        json!({ "id": "a", "tab": 5, "list": [] }),
    ];
    let mut files = files.to_vec();
    for (i, at) in all.iter().enumerate() {
        // (Four of them at each place, others at the next one.)
        for other in others.iter().cycle().skip(i % others.len()).step_by(3).take(4) {
            let mut bad = v.clone();
            *bad.pointer_mut(at).expect("its place") = other.clone();
            files[which].bytes = pack(&bad);
            if let Ok(plan) = read(&files) {
                sound(&plan);
            }
        }
    }
}

pub(super) fn plain(v: &Value) -> Vec<u8> {
    v.to_string().into_bytes()
}

#[test]
fn every_format_says_its_files() {
    for s in SOURCES {
        let files = wanted(s.format);
        if files.is_empty() {
            // (No reader for it: a bookmarks file is the way.)
            assert_eq!(super::read(s.format, s.id, &[]), Err(Why::Unknown), "{}", s.id);
            continue;
        }
        for w in files {
            assert!(!w.path.starts_with(['/', '~']) && !w.path.contains(".."), "{}: {}", s.id, w.path);
            assert!(w.path.matches('*').count() <= 1, "{}: {}", s.id, w.path);
        }
        assert_eq!(super::read(s.format, s.id, &[]), Err(Why::WrongFolder), "{}: nothing handed over", s.id);
        let strange = [bytes("notes.txt", b"hello".to_vec()), bytes("a/b/c", Vec::new())];
        assert_eq!(super::read(s.format, s.id, &strange), Err(Why::WrongFolder), "{}", s.id);
    }
    assert_eq!(place("*/Bookmarks", "Profile 1/Bookmarks"), Some("Profile 1"));
    for other in ["Bookmarks", "/Bookmarks", "a/b/Bookmarks", "Profile 1/Bookmarks.bak"] {
        assert_eq!(place("*/Bookmarks", other), None, "{other}");
    }
}

#[test]
fn a_file_past_every_size_isnt_read() {
    let big = |format: Format, max: usize| {
        let w = wanted(format).iter().find(|w| w.take != Take::Facts).unwrap();
        let path = w.path.replace('*', "a");
        super::read(format, "x", &[bytes(&path, vec![b' '; max + 1])])
    };
    assert_eq!(big(Format::ArcSidebar, crate::bring::FILE_MAX), Err(Why::Broken));
}
