// links.rs against air-traffic.ts and model.ts M:1594-1624: tests/air-traffic.test.ts's cases, js.json's `patterns` and
// `url.matches` (the browsers' answers, Node with a URL; `jscUrl`, JavaScriptCore's, which had none). The shared
// vectors' steps of the actions these rules carry run through the real actions (actions_tests.rs). The generated states and
// sequences against model.ts are the scratch harness's, counted in DECISIONS.md.

use serde_json::{Value, json};

use super::*;
use crate::library::js::{CodePointOrder, url_parts};
use crate::library::state::state_of;
use crate::library::vectors;

fn lib(rules: Value) -> LibState {
    let v = json!({
        "spaces": { "personal": { "name": "P", "order": 0 }, "work": { "name": "W", "order": 1 }, "design": { "name": "D", "order": 2 } },
        "airTraffic": rules,
    });
    state_of(v.as_object().unwrap(), &CodePointOrder)
}

fn patterns(s: &LibState) -> Vec<(String, String, bool, f64)> {
    s.air_traffic
        .iter()
        .map(|r| (r.id.to_string(), r.pattern.to_string(), r.enabled, r.order.unwrap_or(f64::NAN)))
        .collect()
}

/// The URL path alone (`js::url_parts`), past the rules' switch.
fn parsed(pattern: &str, url: &str) -> bool {
    url_parts(url).is_some_and(|u| pattern_matches_parts(pattern, &u))
}

#[test]
fn patterns_as_air_traffic_test_normalises_them() {
    let n = |p: &str| normalize_pattern(p).map(|c| c.into_owned());
    assert_eq!(n("https://Linear.App/").as_deref(), Some("linear.app"));
    assert_eq!(n("*.Figma.com").as_deref(), Some("*.figma.com"));
    assert_eq!(n("github.com/my-org/*").as_deref(), Some("github.com/my-org/*"));
    assert_eq!(n("not a domain"), None);
    assert_eq!(n("localhost"), None);
    // The rest from model.ts in Node (probe.ts), each a branch of AT:18-34.
    for (p, want) in [
        ("HTTPS://a.com//x///y**", Some("a.com/x/y*")),
        (" \u{212a}a.com ", Some("ka.com")),
        ("\u{130}.com", None),
        ("a.com/", Some("a.com")),
        ("a.com/*", Some("a.com")),
        ("a.com/**", Some("a.com/*")),
        ("a.com//", Some("a.com/")),
        ("a.b", Some("a.b")),
        ("a-.com", None),
        ("-a.com", None),
        ("a.c-m", Some("a.c-m")),
        ("a_b.com", None),
        ("x.y_z", None),
        ("*.com", None),
        ("*.*.a.com", None),
        ("a..com", None),
        ("a.com\u{a0}", Some("a.com")),
        ("\u{feff}a.com", Some("a.com")),
        ("a.com\u{85}", None),
        ("a.com/x\u{85}", Some("a.com/x\u{85}")),
        ("a.com/x y", None),
        ("a.com/\u{7f}", None),
        ("httpS://x.y/a", Some("x.y/a")),
        ("http://https://x.y", None),
        ("http:/aa.b.com", None),
        (" https://a.com ", Some("a.com")),
        ("https:// a.com", None),
        ("https:/aa.b.com", None),
        ("ftp://x.y", None),
        ("x.y/é", Some("x.y/é")),
        ("X.Y/AbC", Some("x.y/AbC")),
        ("", None),
        ("   ", None),
        ("https://", None),
    ] {
        assert_eq!(n(p).as_deref(), want, "{p:?}");
    }
    let label = |len: usize| format!("{}.com", "a".repeat(len));
    assert_eq!(n(&label(63)), Some(label(63)));
    assert_eq!(n(&label(64)), None);
    // 200 units after the scheme, at most: an emoji is two.
    let long = format!("a.com/{}", "x".repeat(194));
    assert_eq!(n(&long).as_deref(), Some(&*long));
    assert_eq!(n(&format!("https://{long}")).as_deref(), Some(&*long));
    assert_eq!(n(&format!("{long}x")), None);
    assert_eq!(n(&format!("a.com/{}😀", "x".repeat(193))), None);
    let wide = format!("a.com/{}", "é".repeat(150)); // 156 units, 306 bytes
    assert_eq!(n(&wide).as_deref(), Some(&*wide));
    // Already a rule's: borrowed.
    assert!(matches!(normalize_pattern("github.com/my-org/*"), Some(Cow::Borrowed(_))));
    assert!(matches!(normalize_pattern("Github.com"), Some(Cow::Owned(_))));
}

#[test]
fn patterns_as_javascriptcore_normalises_them() {
    let js = vectors::js();
    let cases = js["cases"]["patterns"].as_array().expect("js.json's patterns");
    for c in cases {
        let (raw, want) = (c[0].as_str().expect("a pattern"), c[1].as_str());
        assert_eq!(normalize_pattern(raw).as_deref(), want, "{raw:?}");
    }
    assert!(cases.len() >= 18, "{} patterns", cases.len());
}

#[test]
fn addresses_match_as_the_browsers() {
    // Tirth's answer 11 (js::RULES_PARSE_URLS): the rules parse addresses, so link rules route as in the browsers'
    // copies (js.json `url`: Node with a URL), and in Margin.app since the switch. Its JSContext had none before (js.json
    // `jscUrl`): no pattern matched.
    const { assert!(js::RULES_PARSE_URLS) };
    let js = vectors::js();
    assert_eq!((&js["url"]["hasUrl"], &js["jscUrl"]["hasUrl"]), (&json!(true), &json!(false)));
    let matches = js["url"]["matches"].as_array().expect("js.json's url matches");
    assert!(matches.iter().filter(|m| m[2] == json!(true)).count() >= 4, "some match");
    for m in matches {
        let (p, u, want) = (m[0].as_str().unwrap(), m[1].as_str().unwrap(), m[2].as_bool().unwrap());
        assert_eq!(pattern_matches_url(p, u), want, "{p} {u}");
        assert_eq!(pattern_matches_url(p, u), parsed(p, u), "{p} {u}");
    }
    for m in js["jscUrl"]["matches"].as_array().expect("js.json's jscUrl matches") {
        assert_eq!(m[2], json!(false), "{m:?}");
    }
    assert!(pattern_matches_url("linear.app", "https://linear.app/inbox"));
    assert!(!pattern_matches_url("linear.app", "https://sub.linear.app/inbox"));
    let s = lib(json!({ "r1": { "pattern": "github.com", "spaceId": "work", "order": 0 } }));
    let found = match_air_traffic_rule("https://github.com/x", &s.air_traffic, Some(&s.spaces));
    assert_eq!(found.map(|r| &*r.id), Some("r1"));
    assert!(match_air_traffic_rule("https://gitlab.com/x", &s.air_traffic, Some(&s.spaces)).is_none());
}

#[test]
fn addresses_once_parsed_match_as_the_browsers() {
    // air-traffic.test.ts's (Node has a URL: the browsers' copies).
    assert!(parsed("linear.app", "https://linear.app/inbox"));
    assert!(!parsed("linear.app", "https://sub.linear.app/inbox"));
    assert!(parsed("*.figma.com", "https://www.figma.com/file/123"));
    assert!(parsed("*.figma.com", "https://figma.com/"));
    assert!(parsed("github.com/my-org/*", "https://github.com/my-org/repo/pull/1"));
    assert!(!parsed("github.com/my-org/*", "https://github.com/other-org/repo"));
    // Each branch of AT:40-61.
    assert!(parsed("github.com/my-org/*", "https://github.com/my-org"), "a /* pattern takes its folder");
    assert!(!parsed("github.com/my-org/*", "https://github.com/my-orgx"));
    assert!(parsed("github.com/my-org", "https://github.com/my-org/repo"));
    assert!(parsed("github.com/my-org/", "https://github.com/my-org/repo"));
    assert!(!parsed("github.com/my-org", "https://github.com/my-orgx"));
    assert!(parsed("a.com/x*", "https://a.com/xyz"));
    assert!(!parsed("*.figma.com", "https://xfigma.com/"));
    assert!(parsed("A.COM", "HTTP://a.com"));
    assert!(!parsed("a.com", "ftp://a.com/"));
    assert!(!parsed("a.com", "file:///a.com"));
    assert!(!parsed("a.com", "file://a.com/x"), "a host, but not http");
    assert!(!parsed("a.com", "ws://a.com/"));
    assert!(parsed("a.com", "https://a.com"), "and https");
    assert!(!parsed("not a pattern", "https://a.com/"));
    assert!(!parsed("a.com", "not a url"));
    assert!(parsed("a.com/%7E", "https://a.com/%7E"));
    // The rules: the most exact enabled one, of a space there is.
    let s = lib(json!({
        "r1": { "pattern": "github.com/my-org/*", "spaceId": "work", "enabled": true, "order": 0 },
        "r2": { "pattern": "github.com", "spaceId": "personal", "enabled": true, "order": 1 },
        "r3": { "pattern": "*.figma.com", "spaceId": "design", "enabled": false, "order": 2 },
    }));
    let found = |url: &str, spaces: Option<&[Rc<Space>]>| {
        match_air_traffic_rule_with(url, &s.air_traffic, spaces, url_parts).map(|r| r.space_id.to_string())
    };
    assert_eq!(found("https://github.com/my-org/app", Some(&s.spaces)).as_deref(), Some("work"));
    assert_eq!(found("https://github.com/torvalds/linux", Some(&s.spaces)).as_deref(), Some("personal"));
    assert_eq!(found("https://www.figma.com/file/1", Some(&s.spaces)), None, "disabled rule skipped");
    let personal: Vec<Rc<Space>> = s.spaces.iter().filter(|sp| *sp.id == *"personal").cloned().collect();
    assert_eq!(
        found("https://github.com/my-org/app", Some(&personal)).as_deref(),
        Some("personal"),
        "a gone space skipped"
    );
    assert_eq!(found("https://github.com/my-org/app", None).as_deref(), Some("work"));
    assert_eq!(found("", Some(&s.spaces)), None);
    // Out of order: a stable sort by `Number(order) || 0`.
    let mut shuffled = s.air_traffic.to_vec();
    shuffled.reverse();
    let mut r3 = (*shuffled[0]).clone();
    r3.enabled = true;
    shuffled[0] = Rc::new(r3);
    let mut none = (*shuffled[2]).clone();
    none.order = None; // r1, as 0
    shuffled[2] = Rc::new(none);
    let first = match_air_traffic_rule_with("https://github.com/my-org/x", &shuffled, None, url_parts);
    assert_eq!(first.map(|r| &*r.id), Some("r1"));
}

#[test]
fn the_most_exact_rule_wins() {
    // tests/air-traffic.test.ts's.
    let s = lib(json!({
        "wide": { "pattern": "*.google.com", "spaceId": "work", "order": 0 },
        "docs": { "pattern": "docs.google.com", "spaceId": "personal", "order": 1 },
        "deep": { "pattern": "*.corp.google.com", "spaceId": "design", "order": 2 },
        "gh": { "pattern": "github.com", "spaceId": "personal", "order": 3 },
        "org": { "pattern": "github.com/my-org", "spaceId": "work", "order": 4 },
        "repo": { "pattern": "github.com/my-org/app/*", "spaceId": "design", "order": 5 },
    }));
    let wins = |s: &LibState, url: &str| {
        match_air_traffic_rule_with(url, &s.air_traffic, Some(&s.spaces), url_parts).map(|r| r.id.to_string())
    };
    assert_eq!(wins(&s, "https://docs.google.com/d/1").as_deref(), Some("docs"));
    assert_eq!(wins(&s, "https://mail.google.com/").as_deref(), Some("wide"));
    assert_eq!(wins(&s, "https://x.corp.google.com/").as_deref(), Some("deep"));
    assert_eq!(wins(&s, "https://github.com/my-org/app/pull/1").as_deref(), Some("repo"));
    assert_eq!(wins(&s, "https://github.com/my-org/other").as_deref(), Some("org"));
    assert_eq!(wins(&s, "https://github.com/torvalds").as_deref(), Some("gh"));
    let off = toggle_air_traffic_rule(&s, "docs", Some(false));
    assert_eq!(wins(&off, "https://docs.google.com/d/1").as_deref(), Some("wide"), "one turned off never wins");
    let even = lib(json!({
        "b": { "pattern": "a.com/x/*", "spaceId": "work", "order": 1 },
        "a": { "pattern": "a.com/x", "spaceId": "work", "order": 0 },
    }));
    assert_eq!(wins(&even, "https://a.com/x/y").as_deref(), Some("a"), "as exact: the first in their order");
}

#[test]
fn rules_added_replaced_capped() {
    let s = lib(json!({}));
    assert!(add_air_traffic_rule(&s, "atc-1", "not a pattern", "work", true).same(&s), "bad pattern");
    assert!(add_air_traffic_rule(&s, "atc-1", "a.com", "nowhere", true).same(&s), "no such space");
    let s1 = add_air_traffic_rule(&s, "atc-1", "https://A.com/", "work", true);
    let s2 = add_air_traffic_rule(&s1, "atc-2", "b.com", "personal", false);
    assert_eq!(
        patterns(&s2),
        [("atc-1".into(), "a.com".into(), true, 0.0), ("atc-2".into(), "b.com".into(), false, 1.0)]
    );
    assert!(Rc::ptr_eq(&s2.air_traffic[0], &s1.air_traffic[0]), "a rule in its place stays the same");
    // The same pattern again: the old one goes, the new one last.
    let s3 = add_air_traffic_rule(&s2, "atc-3", "a.com/", "design", true);
    assert_eq!(
        patterns(&s3),
        [("atc-2".into(), "b.com".into(), false, 0.0), ("atc-3".into(), "a.com".into(), true, 1.0)]
    );
    // At the cap: refused, but a replacement still goes in.
    let mut full = s.clone();
    for i in 0..AIR_TRAFFIC_CAP {
        full = add_air_traffic_rule(&full, &format!("atc-{i}"), &format!("h{i}.com"), "work", true);
    }
    assert_eq!(full.air_traffic.len(), 100);
    assert!(add_air_traffic_rule(&full, "atc-x", "new.com", "work", true).same(&full), "a 101st");
    let replaced = add_air_traffic_rule(&full, "atc-x", "H5.com", "personal", true);
    assert_eq!(replaced.air_traffic.len(), 100);
    assert_eq!(&*replaced.air_traffic[99].id, "atc-x");
    assert_eq!(replaced.air_traffic[5].id.as_ref(), "atc-6");
    // A stored pattern that isn't one (cut, or old) is never the same pattern.
    let odd = lib(json!({ "r1": { "pattern": "not one", "spaceId": "work", "order": 0 } }));
    assert_eq!(add_air_traffic_rule(&odd, "atc-1", "a.com", "work", true).air_traffic.len(), 2);
}

#[test]
fn rules_removed_and_toggled() {
    let s = lib(json!({
        "r1": { "pattern": "a.com", "spaceId": "work", "order": 0 },
        "r2": { "pattern": "b.com", "spaceId": "work", "order": 1, "enabled": false },
        "r3": { "pattern": "c.com", "spaceId": "work", "order": 2 },
    }));
    assert!(remove_air_traffic_rule(&s, "nope").same(&s));
    let r = remove_air_traffic_rule(&s, "r2");
    assert_eq!(patterns(&r), [("r1".into(), "a.com".into(), true, 0.0), ("r3".into(), "c.com".into(), true, 1.0)]);
    assert!(Rc::ptr_eq(&r.air_traffic[0], &s.air_traffic[0]));
    assert!(toggle_air_traffic_rule(&s, "nope", None).same(&s));
    let t = toggle_air_traffic_rule(&s, "r2", None);
    assert!(t.air_traffic[1].enabled, "flipped");
    let t = toggle_air_traffic_rule(&t, "r1", None);
    assert!(!t.air_traffic[0].enabled);
    let t2 = toggle_air_traffic_rule(&t, "r1", Some(false));
    assert!(!t2.air_traffic[0].enabled && !t2.same(&t), "as given, a new state even when equal (M spreads)");
    assert!(Rc::ptr_eq(&t2.air_traffic[2], &s.air_traffic[2]));
}
