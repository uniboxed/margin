// brief/mod.rs: the Brief's files under brief/ beside the library, all cleared at once; text cleaned; times checked.

use super::*;
use crate::brief::event::Kind;
use crate::brief::testing::{NOW, ev};
use crate::brief::workstreams::Attach;

#[test]
fn everything_in_its_folder_and_cleared_at_once() {
    let dir = tempfile::tempdir().unwrap();
    let mut b = Brief::beside(dir.path());
    b.ledger.ingest(vec![ev("gmail:1", Kind::Mail, "a"), ev("gmail:2", Kind::Mail, "b")], NOW);
    let attach = |e: &str| Attach { event: e.into(), slug: "one-thing".into(), conf: 0.9 };
    b.workstreams.route(&[attach("gmail:1"), attach("gmail:2")], |_| true, NOW);
    b.runs.start(NOW);
    let folder = dir.path().join(DIR);
    let mut names: Vec<String> =
        std::fs::read_dir(&folder).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    names.sort();
    assert!(
        names.contains(&"ledger.json".into())
            && names.contains(&"workstreams.json".into())
            && names.contains(&"runs.json".into()),
        "{names:?}"
    );

    let line = b.clear();
    assert!(
        line.contains("2 event(s)") && line.contains("workstreams cleared (1)") && line.contains("runs cleared"),
        "{line}"
    );
    let left: Vec<_> = std::fs::read_dir(&folder).unwrap().map(|e| e.unwrap().file_name()).collect();
    assert!(left.is_empty(), "nothing left, no backups: {left:?}");
    let mut again = Brief::beside(dir.path());
    assert!(again.ledger.is_empty() && again.workstreams.all().is_empty());
    assert!(Brief::in_memory().ledger.is_empty());
}

#[test]
fn text_cleaned_and_times_checked() {
    assert_eq!(clean("  a\tb\nc\u{2028}d  ", 100, false), "abcd");
    assert_eq!(clean("  a\tb\nc\u{2028}d  ", 100, true), "ab\nc\nd");
    assert_eq!(clean("héllo wörld", 5, false), "héllo");
    assert!(time_ok(NOW) && !time_ok(0.0) && !time_ok(f64::INFINITY) && !time_ok(-1.0));
}
