// event.rs: an event checked (its id names a source, its time real, its words cleaned and cut, its address kept only as
// history keeps one, its state a token, its salience in 0…1, its refs worked out), its hash (what changes it, what
// doesn't), and its file form read back.

use super::*;
use crate::brief::testing::{NOW, draft, ev, person};

#[test]
fn an_id_names_a_known_source() {
    assert_eq!(source_of_id("github:acme/app#12"), Some(Source::Github));
    assert_eq!(source_of_id("slack:C024BE91L/1712345678.000200"), Some(Source::Slack));
    for bad in ["", "github", "github:", "nope:1", "gmail:a b", "gmail:a\nb", &format!("gmail:{}", "x".repeat(ID_MAX))]
    {
        assert_eq!(source_of_id(bad), None, "{bad:?}");
    }
    assert_eq!(Event::new(draft("nope:1", Kind::Mail, "hi")).unwrap_err(), Refused::Id);
}

#[test]
fn a_draft_refused_without_a_kind_a_real_time_or_words() {
    let mut d = draft("gmail:1", Kind::Mail, "hi");
    d.kind = None;
    assert_eq!(Event::new(d).unwrap_err(), Refused::Kind);
    for at in [f64::NAN, 0.0, 9e15] {
        let mut d = draft("gmail:1", Kind::Mail, "hi");
        d.at = at;
        assert_eq!(Event::new(d).unwrap_err(), Refused::Time, "{at}");
    }
    let mut d = draft("gmail:1", Kind::Mail, " \u{0007} ");
    d.title = "\n".into();
    assert_eq!(Event::new(d).unwrap_err(), Refused::Empty);
}

#[test]
fn words_cleaned_and_cut_the_rest_checked() {
    let mut d = draft("gmail:1", Kind::Mail, &format!("line one\r\nline\u{0000} two\u{2028}{}", "x".repeat(TEXT_MAX)));
    d.title = format!("  Re:\tlaunch\nplan {}", "y".repeat(TITLE_MAX));
    d.url = Some("https://user:pw@example.com/a".into());
    d.state = Some(" Needs_Review ".into());
    d.salience = 7.0;
    let e = Event::new(d).unwrap();
    assert!(e.text.starts_with("line one\nline two\nxx"), "a line break kept, controls gone: {:?}", &e.text[..20]);
    assert_eq!(e.text.chars().count(), TEXT_MAX);
    assert!(e.title.starts_with("Re:launchplan"), "one line: {}", &e.title[..14]);
    assert_eq!(e.title.chars().count(), TITLE_MAX);
    assert_eq!(e.url, None, "an address with a password isn't kept");
    assert_eq!(e.state.as_deref(), Some("needs_review"));
    assert_eq!(e.salience, 1.0);

    let mut d = draft("gmail:2", Kind::Mail, "x");
    d.state = Some("in review!".into());
    d.salience = f64::NAN;
    d.url = Some("https://Example.com:443/a#frag".into());
    let e = Event::new(d).unwrap();
    assert_eq!(e.state, None, "not a token");
    assert_eq!(e.salience, 0.0);
    assert_eq!(e.url.as_deref(), Some("https://example.com/a"));
}

#[test]
fn people_checked_and_the_ones_aimed_at_once_each() {
    assert_eq!(PersonRef::checked("  ", None, Some(" ")), None);
    let p = PersonRef::checked("Priya Shah", Some(" Priya@Acme.COM "), Some("@priya")).unwrap();
    assert_eq!((p.email.as_deref(), p.handle.as_deref()), (Some("priya@acme.com"), Some("priya")));
    assert_eq!(PersonRef::checked("Sam", Some("not-an-email"), Some("two words")).unwrap().email, None);
    assert!(!email_ok("a@b") && !email_ok("@b.c") && !email_ok("a@.c") && !email_ok("a@b@c.d") && email_ok("a@b.co"));

    let mut d = draft("slack:C1/1.1", Kind::Message, "ping");
    let sam = person("Sam Lee", None, Some("U1"));
    d.to = vec![sam.clone(); TO_MAX + 5];
    d.to.extend((0..TO_MAX + 5).map(|i| person(&format!("P {i}"), None, None)));
    let e = Event::new(d).unwrap();
    assert_eq!(e.to.len(), TO_MAX);
    assert_eq!(e.to.iter().filter(|p| **p == sam).count(), 1);
}

#[test]
fn refs_worked_out_from_the_address_and_words() {
    let mut d =
        draft("slack:C1/1.1", Kind::Message, "can you look at acme/app#12 and https://linear.app/acme/issue/ENG-4/x?");
    d.url = Some("https://acme.slack.com/archives/C1/p1712345678000200".into());
    let e = Event::new(d).unwrap();
    assert_eq!(e.refs, ["slack:C1/1712345678.000200", "github:acme/app#12", "linear:ENG-4"]);
}

#[test]
fn the_hash_changes_with_what_matters_only() {
    let a = ev("github:acme/app#12", Kind::PullRequest, "Adds the bridge");
    let mut b = a.clone();
    b.at += 1000.0;
    b.salience = 0.9;
    assert_eq!(a.hash(), b.hash(), "time and salience aren't a change");
    assert_eq!(a.hash().len(), 16);
    for change in [
        |e: &mut Event| e.state = Some("merged".into()),
        |e: &mut Event| e.text.push('!'),
        |e: &mut Event| e.title.push('!'),
        |e: &mut Event| e.turn = Some(Turn::Decision),
        |e: &mut Event| e.to.push(PersonRef { name: "Ana Ruiz".into(), email: None, handle: None }),
    ] {
        let mut c = a.clone();
        change(&mut c);
        assert_ne!(a.hash(), c.hash());
    }
}

#[test]
fn read_back_as_written_and_checked_again() {
    let mut d = draft("github:acme/app#12", Kind::PullRequest, "Adds the bridge, see acme/app#9");
    d.url = Some("https://github.com/acme/app/pull/12".into());
    d.author = Some(person("Maya Chen", Some("maya@acme.com"), Some("mayac")));
    d.to = vec![person("Tirth Patel", None, Some("tirth"))];
    d.turn = Some(Turn::Request);
    d.state = Some("open".into());
    d.at = NOW;
    let e = Event::new(d).unwrap();
    let v = e.json();
    assert_eq!(Event::of_json(&v), Some(e.clone()));
    let mut bad = v.clone();
    bad["id"] = serde_json::json!("nope:1");
    assert_eq!(Event::of_json(&bad), None);
    let mut refs_given = v;
    refs_given["refs"] = serde_json::json!(["url:https://evil.example"]);
    assert_eq!(Event::of_json(&refs_given).unwrap().refs, e.refs, "refs are worked out, never read");
}

#[test]
fn every_name_reads_back() {
    for s in Source::ALL {
        assert_eq!(Source::of(s.name()), Some(s));
    }
    for k in Kind::ALL {
        assert_eq!(Kind::of(k.name()), Some(k));
    }
    for t in Turn::ALL {
        assert_eq!(Turn::of(t.name()), Some(t));
    }
}
