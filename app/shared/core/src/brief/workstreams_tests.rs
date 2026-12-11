// workstreams.rs: routing held to the bars (the floor, a large workstream's higher one, two backers within the hour);
// links held to theirs (both ends live, no loops, the floor, one per pair, same-effort once, two each, strongest
// first, order-proof); synthesis checked (a title never the slug, a log line only when new); pruning; the file.

use std::collections::BTreeSet;

use super::*;
use crate::brief::testing::{HOUR, NOW};

fn a(event: &str, slug: &str, conf: f64) -> Attach {
    Attach { event: event.into(), slug: slug.into(), conf }
}

fn known(_: &str) -> bool {
    true
}

fn e(from: &str, to: &str, kind: EdgeKind, strength: f64) -> Edge {
    Edge { from: from.into(), to: to.into(), kind, strength }
}

#[test]
fn a_new_workstream_needs_two_backers_within_the_hour() {
    let mut w = Workstreams::in_memory();
    let (r, line) = w.route(&[a("gmail:1", "theme-bridge", 0.9)], known, NOW);
    assert_eq!((r.admitted.len(), r.waiting), (0, 1), "one item alone never makes an effort");
    assert!(line.contains("1 waiting") && !line.contains("theme-bridge"), "counts only: {line}");
    // The same event again doesn't count twice.
    let (r, _) = w.route(&[a("gmail:1", "theme-bridge", 0.95)], known, NOW + 1.0);
    assert!(r.admitted.is_empty());
    let (r, _) = w.route(&[a("slack:C1/1.1", "theme-bridge", 0.8)], known, NOW + HOUR / 2.0);
    assert_eq!(r.admitted, ["theme-bridge"]);
    assert_eq!(r.attached, 2);
    let ws = w.get("theme-bridge").unwrap();
    assert_eq!(ws.members, BTreeSet::from(["gmail:1".to_string(), "slack:C1/1.1".to_string()]));
    assert!(w.pending().is_empty());

    // A proposal older than the hour is forgotten.
    let mut late = Workstreams::in_memory();
    late.route(&[a("gmail:1", "restore-loop", 0.9)], known, NOW);
    let (r, _) = late.route(&[a("gmail:2", "restore-loop", 0.9)], known, NOW + PENDING_FOR + 1.0);
    assert!(r.admitted.is_empty() && r.waiting == 1);
}

#[test]
fn attachments_held_to_the_floor_and_a_large_ones_higher_bar() {
    let mut w = Workstreams::in_memory();
    w.route(&[a("gmail:1", "launch", 0.9), a("gmail:2", "launch", 0.9)], known, NOW);
    let (r, _) = w.route(&[a("gmail:3", "launch", 0.74), a("gmail:4", "launch", 0.75)], known, NOW);
    assert_eq!((r.attached, r.under), (1, 1));
    let many: Vec<Attach> = (5..20).map(|i| a(&format!("gmail:{i}"), "launch", 0.8)).collect();
    w.route(&many, known, NOW);
    let size = w.get("launch").unwrap().members.len();
    assert_eq!(size, LARGE, "attached at 0.8 until it was large, then under its bar");
    let (r, _) = w.route(&[a("gmail:90", "launch", 0.84), a("gmail:91", "launch", 0.85)], known, NOW);
    assert_eq!((r.attached, r.under), (1, 1));

    let (r, _) = w.route(
        &[a("gmail:x", "Not A Slug", 0.9), a("gmail:x", "ok-slug", f64::NAN), a("nope:1", "ok-slug", 0.9)],
        |id| id != "nope:1",
        NOW,
    );
    assert_eq!(r.refused, 3);
    assert!(
        slug_ok("a-b-1")
            && !slug_ok("ab")
            && !slug_ok("a--b")
            && !slug_ok("-ab")
            && !slug_ok(&"a".repeat(SLUG_MAX + 1))
    );
}

#[test]
fn links_held_to_their_rules() {
    let live: BTreeSet<String> = ["a", "b", "c", "d", "e"].into_iter().map(str::to_string).collect();
    let kept = edges_kept(
        vec![
            e("a", "zz", EdgeKind::DependsOn, 0.9),  // an end not live
            e("a", "a", EdgeKind::References, 0.9),  // a loop
            e("a", "b", EdgeKind::Blocks, 0.7),      // under the floor
            e("b", "a", EdgeKind::SameEffort, 0.95), // written once, a first
            e("a", "b", EdgeKind::SameEffort, 0.8),  // the same pair, weaker
            e("a", "b", EdgeKind::DependsOn, 0.9),   // one relation per pair: the strongest wins
            e("a", "c", EdgeKind::PartOf, 0.85),
            e("a", "d", EdgeKind::References, 0.8), // a's third: dropped
            e("d", "e", EdgeKind::Follows, 1.7),    // strength capped
        ],
        &live,
    );
    assert_eq!(
        kept,
        vec![
            e("d", "e", EdgeKind::Follows, 1.0),
            e("a", "b", EdgeKind::SameEffort, 0.95),
            e("a", "c", EdgeKind::PartOf, 0.85),
        ]
    );
    // The same answer whatever order they're proposed in.
    let ties = vec![
        e("a", "b", EdgeKind::Follows, 0.8),
        e("a", "b", EdgeKind::DependsOn, 0.8),
        e("c", "a", EdgeKind::Blocks, 0.8),
    ];
    let mut rev = ties.clone();
    rev.reverse();
    assert_eq!(edges_kept(ties, &live), edges_kept(rev, &live));
}

#[test]
fn synthesis_checked() {
    let mut w = Workstreams::in_memory();
    w.route(&[a("gmail:1", "theme-bridge", 0.9), a("gmail:2", "theme-bridge", 0.9)], known, NOW);
    w.revise("theme-bridge", "Theme Bridge", "An overview.", "Opened PR #12.", NOW).unwrap();
    let ws = w.get("theme-bridge").unwrap();
    assert_eq!(ws.title, "", "a title that's the slug's words isn't one");
    assert_eq!((ws.overview.as_str(), ws.log.len()), ("An overview.", 1));
    let line = w.revise("theme-bridge", "Mac theme bridge", "", " opened PR #12 ", NOW + 1.0).unwrap();
    assert!(line.contains("no new log line"), "{line}");
    let ws = w.get("theme-bridge").unwrap();
    assert_eq!((ws.title.as_str(), ws.overview.as_str(), ws.log.len()), ("Mac theme bridge", "An overview.", 1));
    for i in 0..LOG_MAX + 5 {
        w.revise("theme-bridge", "", "", &format!("step {i}"), NOW).unwrap();
    }
    assert_eq!(w.get("theme-bridge").unwrap().log.len(), LOG_MAX);
    assert!(w.revise("nope", "", "", "", NOW).is_err());
}

#[test]
fn pruned_with_the_ledger_and_the_file_read_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut w = Workstreams::beside(dir.path());
    w.route(
        &[
            a("gmail:1", "one", 0.9),
            a("gmail:2", "one", 0.9),
            a("gmail:3", "two", 0.9),
            a("gmail:4", "two", 0.9),
            a("gmail:5", "three", 0.9),
        ],
        known,
        NOW,
    );
    w.set_edges(vec![e("one", "two", EdgeKind::DependsOn, 0.9)]);
    w.revise("one", "The first effort", "Where it stands.", "Started.", NOW).unwrap();

    let mut back = Workstreams::beside(dir.path());
    assert_eq!(back.all().len(), 2);
    assert_eq!(back.get("one").unwrap().log[0].text, "Started.");
    assert_eq!(back.edges().len(), 1);
    assert_eq!(back.pending().len(), 1);

    // gmail:3 and gmail:4 gone from the ledger: "two" goes, and its link.
    let gone = back.prune(|id| !matches!(id, "gmail:3" | "gmail:4"), NOW + 1.0);
    assert_eq!(gone, 1);
    assert!(back.get("two").is_none() && back.edges().is_empty());
    let mut third = Workstreams::beside(dir.path());
    assert_eq!(third.all().len(), 1, "written");

    let line = third.clear();
    assert!(line.contains("cleared (1)"), "{line}");
    assert!(!dir.path().join(FILE).exists());
}
