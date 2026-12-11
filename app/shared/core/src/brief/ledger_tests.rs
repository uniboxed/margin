// ledger.rs: new, changed and the same told apart by id and hash; the later of two in a batch; what's changed since a
// time; bounds (age, count, a batch's size); the file written (its user's only), read back, a bad one left unread; and
// clearing.

use serde_json::json;

use super::*;
use crate::brief::event::Kind;
use crate::brief::testing::{DAY, HOUR, NOW, ev};

#[test]
fn new_changed_and_the_same() {
    let mut l = Ledger::in_memory();
    let (got, line) = l.ingest(vec![ev("gmail:1", Kind::Mail, "hi"), ev("gmail:2", Kind::Mail, "yo")], NOW);
    assert_eq!(got, Ingested { new: vec!["gmail:1".into(), "gmail:2".into()], ..Ingested::default() });
    assert!(line.contains("2 new") && !line.contains("hi"), "counts only: {line}");

    let mut same = ev("gmail:1", Kind::Mail, "hi");
    same.at += HOUR;
    same.salience = 0.9;
    let (got, _) = l.ingest(vec![same, ev("gmail:2", Kind::Mail, "yo, edited")], NOW + HOUR);
    assert_eq!(got.changed, ["gmail:2"]);
    assert_eq!(got.same, 1);
    let k = l.get("gmail:1").unwrap();
    assert_eq!((k.event.at, k.event.salience, k.changed), (NOW, 0.9, NOW), "the same: its time and salience followed");
    assert_eq!(l.get("gmail:2").unwrap().changed, NOW + HOUR);
    let since: Vec<&str> = l.changed_since(NOW + HOUR).iter().map(|e| e.id.as_str()).collect();
    assert_eq!(since, ["gmail:2"]);
    assert_eq!(l.all().len(), 2);
}

#[test]
fn the_later_of_two_in_a_batch() {
    let mut l = Ledger::in_memory();
    let mut later = ev("gmail:1", Kind::Mail, "second");
    later.at += 10.0;
    let (got, _) = l.ingest(vec![later, ev("gmail:1", Kind::Mail, "first")], NOW);
    assert_eq!(got.new, ["gmail:1"]);
    assert_eq!(l.get("gmail:1").unwrap().event.text, "second");
}

#[test]
fn bounded_by_age_count_and_batch() {
    let mut l = Ledger::in_memory();
    l.ingest(vec![ev("gmail:old", Kind::Mail, "old")], NOW);
    let (_, line) = l.ingest(vec![ev("gmail:new", Kind::Mail, "new")], NOW + MAX_AGE + 2.0 * DAY);
    assert!(l.get("gmail:old").is_none() && line.contains("1 old gone"), "{line}");

    let batch: Vec<_> = (0..BATCH_MAX + 3).map(|i| ev(&format!("gmail:b{i}"), Kind::Mail, "x")).collect();
    let (got, line) = l.ingest(batch, NOW + MAX_AGE + 2.0 * DAY);
    assert_eq!((got.new.len(), got.refused), (BATCH_MAX, 3));
    assert!(line.contains("3 refused"), "{line}");

    let mut big = Ledger::in_memory();
    for round in 0..3 {
        let t = NOW + f64::from(round) * HOUR;
        let batch: Vec<_> = (0..BATCH_MAX).map(|i| ev(&format!("gmail:{round}-{i}"), Kind::Mail, "x")).collect();
        big.ingest(batch, t);
    }
    assert_eq!(big.len(), KEEP);
    assert!(big.get("gmail:0-0").is_none() && big.get("gmail:2-0").is_some(), "the ones changed longest ago went");
}

#[test]
fn written_read_back_a_bad_file_left_unread_and_cleared() {
    let dir = tempfile::tempdir().unwrap();
    let mut l = Ledger::beside(dir.path());
    l.ingest(vec![ev("github:acme/app#12", Kind::PullRequest, "Adds the bridge")], NOW);
    let path = dir.path().join(FILE);
    assert!(path.exists());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
    }
    let mut again = Ledger::beside(dir.path());
    let k = again.get("github:acme/app#12").unwrap().clone();
    assert_eq!((k.got, k.changed, k.event.refs.len()), (NOW, NOW, 0));
    // The same again: the same (its hash read back).
    let (got, _) = again.ingest(vec![ev("github:acme/app#12", Kind::PullRequest, "Adds the bridge")], NOW + HOUR);
    assert_eq!(got.same, 1);

    // One that isn't an event is left out; a file that isn't one of these is left unread.
    let mut v: serde_json::Value = serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
    v["events"].as_array_mut().unwrap().push(json!({ "id": "nope:1" }));
    std::fs::write(&path, serde_json::to_vec(&v).unwrap()).unwrap();
    let mut third = Ledger::beside(dir.path());
    let (_, line) = third.ingest(vec![], NOW + HOUR);
    assert!(line.contains("1 event(s) read, 1 left out"), "{line}");
    std::fs::write(&path, b"{\"version\":2}").unwrap();
    let mut fourth = Ledger::beside(dir.path());
    let (_, line) = fourth.ingest(vec![], NOW + HOUR);
    assert!(line.contains("isn't one of Margin's files"), "{line}");

    let line = third.clear();
    assert!(line.contains("cleared (1 event(s))"), "{line}");
    assert!(!path.exists() && !crate::data::store::bak_of(&path).exists());
    assert!(third.is_empty());
}
