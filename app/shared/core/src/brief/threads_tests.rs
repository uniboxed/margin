// threads.rs: a PR, the Slack message that links it and the mail about it are one thread; a page everyone links joins
// nothing; a bare ticket key joins only its one known ticket; a chain joins through; order is stable.

use super::*;
use crate::brief::event::{Event, Kind};
use crate::brief::testing::{HOUR, draft, ev};

fn ids(t: &Thread) -> Vec<&str> {
    t.events.iter().map(String::as_str).collect()
}

fn at(mut e: Event, hours_ago: f64) -> Event {
    e.at -= hours_ago * HOUR;
    e
}

#[test]
fn one_thing_across_apps_is_one_thread() {
    let pr = at(ev("github:acme/app#12", Kind::PullRequest, "Adds the theme bridge"), 5.0);
    let slack = at(ev("slack:C1/1.1", Kind::Message, "can someone review https://github.com/acme/app/pull/12"), 3.0);
    let mail = at(ev("gmail:m1", Kind::Mail, "[acme/app] Adds the theme bridge (acme/app#12)"), 2.0);
    let other = at(ev("gmail:m2", Kind::Mail, "lunch?"), 1.0);
    let events = [&mail, &other, &pr, &slack];
    let t = threads(&events);
    assert_eq!(t.len(), 2);
    assert_eq!(ids(&t[0]), ["github:acme/app#12", "slack:C1/1.1", "gmail:m1"], "oldest first");
    assert_eq!(t[0].refs, ["github:acme/app#12"]);
    assert_eq!(ids(&t[1]), ["gmail:m2"]);
    assert!(t[1].refs.is_empty());
}

#[test]
fn a_page_everyone_links_joins_nothing() {
    let sig = "https://wiki.acme.com/home/team";
    let events: Vec<Event> =
        (0..=HUB).map(|i| ev(&format!("gmail:{i}"), Kind::Mail, &format!("note {i}\n--\nTeam wiki: {sig}"))).collect();
    let refs: Vec<&Event> = events.iter().collect();
    assert_eq!(threads(&refs).len(), HUB + 1, "named by more than HUB events: no thread");
    let few: Vec<&Event> = events.iter().take(HUB).collect();
    assert_eq!(threads(&few).len(), 1, "named by HUB or fewer: one thread");
}

#[test]
fn a_bare_key_joins_its_one_known_ticket() {
    let issue = ev("linear:ENG-142", Kind::Issue, "Fix the restore loop");
    let msg = ev("slack:C1/2.2", Kind::Message, "ENG-142 is ready for review");
    let iso = ev("slack:C1/3.3", Kind::Message, "dates are ISO-8601");
    let unknown = ev("slack:C1/4.4", Kind::Message, "OPS-9 needs an owner");
    let t = threads(&[&issue, &msg, &iso, &unknown]);
    assert_eq!(t.len(), 3);
    assert!(t.iter().any(|t| ids(t) == ["linear:ENG-142", "slack:C1/2.2"]));
    // Two tickets with one key (two Jira sites): a bare key joins neither.
    let jira = |id: &str, site: &str| {
        let mut d = draft(id, Kind::Issue, "x");
        d.url = Some(format!("https://{site}.atlassian.net/browse/OPS-9"));
        Event::new(d).unwrap()
    };
    let (a, b) = (jira("atlassian:acme/OPS-9", "acme"), jira("atlassian:other/OPS-9", "other"));
    assert_eq!(a.refs, ["jira:acme:OPS-9"], "a Jira issue's ref, from its address");
    assert_eq!(threads(&[&a, &b, &unknown]).len(), 3);
}

#[test]
fn a_chain_joins_through() {
    let a =
        at(ev("slack:C1/1.1", Kind::Message, "see https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUv"), 3.0);
    let b = at(
        ev("gmail:x", Kind::Mail, "doc https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUv/edit and acme/app#3"),
        2.0,
    );
    let c = at(ev("github:acme/app#3", Kind::PullRequest, "implements it"), 1.0);
    let t = threads(&[&c, &a, &b]);
    assert_eq!(t.len(), 1);
    assert_eq!(ids(&t[0]), ["slack:C1/1.1", "gmail:x", "github:acme/app#3"]);
    assert_eq!(t[0].refs, ["github:acme/app#3", "google:1AbCdEfGhIjKlMnOpQrStUv"]);
    assert!(threads(&[]).is_empty());
}
