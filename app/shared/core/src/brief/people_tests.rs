// people.rs: one person by email, by handle on one source, by full name when only one has it; never by a single word,
// never across two handles on one source or two emails; two found to be one merged; the fullest name kept; ids
// stable for the same events.

use super::*;
use crate::brief::event::{Kind, Source};
use crate::brief::testing::{ev, person};

#[test]
fn joined_by_email_and_by_handle_on_one_source() {
    let mut p = People::default();
    let a = p.resolve(Source::Gmail, &person("Priya Shah", Some("priya@acme.com"), None));
    let b = p.resolve(Source::Outlook, &person("", Some("priya@acme.com"), None));
    let c = p.resolve(Source::Slack, &person("priya", None, Some("U024")));
    let d = p.resolve(Source::Slack, &person("Priya S.", None, Some("u024")));
    assert_eq!(a, b, "the same email");
    assert_eq!(c, d, "the same handle on one source, case aside");
    assert_ne!(a, c, "a single word never joins");
    // The same handle on another source is someone else.
    let e = p.resolve(Source::Github, &person("", None, Some("U024")));
    assert_ne!(c, e);
}

#[test]
fn joined_by_full_name_only_when_its_safe() {
    let mut p = People::default();
    let gh = p.resolve(Source::Github, &person("Maya Chen", None, Some("mayac")));
    let slack = p.resolve(Source::Slack, &person("maya  chen", None, Some("U1")));
    assert_eq!(gh, slack, "one full name, one person");
    // A second handle on the same source with that name is someone else.
    let other = p.resolve(Source::Slack, &person("Maya Chen", None, Some("U2")));
    assert_ne!(other, slack);
    // Now two people have it: a name alone joins neither.
    let mail = p.resolve(Source::Gmail, &person("Maya Chen", None, None));
    assert!(mail != gh && mail != other);

    let mut q = People::default();
    let a = q.resolve(Source::Gmail, &person("Sam Lee", Some("sam@acme.com"), None));
    let b = q.resolve(Source::Outlook, &person("Sam Lee", Some("sam.lee@other.org"), None));
    assert_ne!(a, b, "two emails and one name: two people");
    let c = q.resolve(Source::Granola, &person("sam lee", None, None));
    assert!(c != a && c != b, "two people have the name now: it joins neither");
    assert_eq!(q.len(), 3);
}

#[test]
fn two_found_to_be_one_are_merged() {
    let mut p = People::default();
    let by_mail = p.resolve(Source::Gmail, &person("Ana", Some("ana@acme.com"), None));
    let by_handle = p.resolve(Source::Github, &person("Ana", None, Some("anar")));
    assert_ne!(by_mail, by_handle);
    let both = p.resolve(Source::Github, &person("Ana Ruiz", Some("ana@acme.com"), Some("anar")));
    assert_eq!(both, by_mail, "the first made keeps its id");
    assert_eq!(p.len(), 1);
    let ana = p.get(&by_handle).unwrap();
    assert_eq!(ana.id, by_mail, "a merged id leads to who they became");
    assert_eq!(ana.name, "Ana Ruiz", "the fullest name");
    assert!(ana.emails.contains("ana@acme.com") && ana.handles.contains(&(Source::Github, "anar".into())));
    assert_eq!(p.find(Source::Github, &person("", None, Some("ANAR"))).map(|x| x.id.clone()), Some(by_mail));
}

#[test]
fn ids_stable_for_the_same_events() {
    let make = || {
        let mut a = ev("github:acme/app#12", Kind::PullRequest, "x");
        a.author = Some(person("Maya Chen", Some("maya@acme.com"), Some("mayac")));
        a.to = vec![person("Tirth Patel", None, Some("tirth"))];
        let mut b = ev("slack:C1/1.1", Kind::Message, "y");
        b.author = Some(person("Maya Chen", None, Some("U9")));
        vec![a, b]
    };
    let (one, two) = (make(), make());
    let p1 = People::of_events(&one);
    let p2 = People::of_events(&two);
    let ids = |p: &People| p.all().map(|x| x.id.clone()).collect::<Vec<_>>();
    assert_eq!(ids(&p1), ids(&p2));
    assert_eq!(p1.len(), 2, "Maya once (by full name), Tirth once");
    assert!(ids(&p1).iter().all(|id| id.starts_with("p:") && id.len() == 14));
    assert_eq!(name_key("  Maya   CHEN. "), Some("maya chen".into()));
    assert_eq!(name_key("Maya"), None);
}
