// refs.rs: each service's addresses to one ref (case, extra path, query and fragment aside), other pages to their
// page key without tracking parameters, a site's home to nothing; refs in text (addresses in Slack's <url|label> and
// markdown, owner/repo#n), bare ticket keys as candidates only.

use super::*;

#[test]
fn each_service_named_one_way() {
    let cases = [
        ("https://github.com/Acme/App/pull/12", "github:acme/app#12"),
        ("https://github.com/acme/app/pull/12/files#diff-1", "github:acme/app#12"),
        ("https://www.github.com/acme/app/issues/12", "github:acme/app#12"),
        ("https://github.com/acme/app/commit/ABCDEF1234", "github:acme/app@abcdef1234"),
        ("https://linear.app/acme/issue/eng-142/fix-the-thing", "linear:ENG-142"),
        ("https://acme.atlassian.net/browse/OPS-7", "jira:acme:OPS-7"),
        ("https://acme.atlassian.net/jira/software/projects/OPS/boards/1?selectedIssue=OPS-7", "jira:acme:OPS-7"),
        ("https://acme.atlassian.net/wiki/spaces/ENG/pages/123456/Design", "confluence:acme:123456"),
        ("https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUv/edit?tab=t.0", "google:1AbCdEfGhIjKlMnOpQrStUv"),
        ("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUv/", "google:1AbCdEfGhIjKlMnOpQrStUv"),
        ("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view", "google:1AbCdEfGhIjKlMnOpQrStUv"),
        ("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUv", "google:1AbCdEfGhIjKlMnOpQrStUv"),
        (
            "https://www.notion.so/acme/Launch-Plan-0123456789abcdef0123456789ABCDEF",
            "notion:0123456789abcdef0123456789abcdef",
        ),
        ("https://acme.notion.site/0123456789abcdef0123456789abcdef", "notion:0123456789abcdef0123456789abcdef"),
        ("https://www.figma.com/design/AbC123xyz/Home?node-id=1-2", "figma:AbC123xyz"),
        ("https://acme.slack.com/archives/c024be91l/p1712345678000200", "slack:C024BE91L/1712345678.000200"),
        (
            "https://acme.slack.com/archives/C024BE91L/p1712345679000300?thread_ts=1712345678.000200&cid=C024BE91L",
            "slack:C024BE91L/1712345678.000200",
        ),
        ("https://example.com/blog/post?utm_source=x&id=4&fbclid=y", "url:https://example.com/blog/post?id=4"),
        ("https://example.com/blog/post/?utm_source=x", "url:https://example.com/blog/post"),
        ("https://github.com/acme/app", "url:https://github.com/acme/app"),
    ];
    for (url, want) in cases {
        assert_eq!(of_address(url).as_deref(), Some(want), "{url}");
    }
}

#[test]
fn nothing_for_homes_and_what_isnt_a_page() {
    for url in [
        "https://example.com",
        "https://example.com/",
        "https://github.com/",
        "mailto:a@b.co",
        "file:///etc",
        "not a url",
    ] {
        assert_eq!(of_address(url), None, "{url}");
    }
    // A service's address that isn't one of its things is a plain page.
    assert_eq!(of_address("https://linear.app/acme/team/ENG").as_deref(), Some("url:https://linear.app/acme/team/ENG"));
    assert_eq!(
        of_address("https://docs.google.com/document/d/short/edit").as_deref(),
        Some("url:https://docs.google.com/document/d/short/edit")
    );
}

#[test]
fn refs_in_text() {
    let text = "Ship it? <https://github.com/acme/app/pull/12|#12> and (see https://example.com/doc.) \
                also acme/app#9, Acme/App#12 again, `https://linear.app/a/issue/ENG-4`";
    assert_eq!(
        in_text(text),
        ["github:acme/app#12", "url:https://example.com/doc", "github:acme/app#9", "linear:ENG-4"]
    );
    assert!(in_text("version 1.2#3, a/b#0, ./x#1, #12, a/b#").is_empty());
}

#[test]
fn bare_keys_are_candidates() {
    assert_eq!(
        keys_in("ENG-142 and OPS-7, ISO-8601; eng-9 ENG-142 x-1 A-1 TOOLONGKEYXX-1"),
        ["ENG-142", "OPS-7", "ISO-8601"]
    );
    assert_eq!(key_of("linear:ENG-142"), Some("ENG-142"));
    assert_eq!(key_of("jira:acme:OPS-7"), Some("OPS-7"));
    assert_eq!(key_of("github:acme/app#1"), None);
}

#[test]
fn an_events_refs_its_own_first_each_once_bounded() {
    let refs = of_event(Some("https://github.com/acme/app/pull/12"), "acme/app#12", "acme/app#9 acme/app#12");
    assert_eq!(refs, ["github:acme/app#12", "github:acme/app#9"]);
    let many: String = (1..100).map(|n| format!("acme/app#{n} ")).collect();
    assert_eq!(of_event(None, "", &many).len(), REFS_MAX);
    assert!(is_generic("url:https://x.y/z") && !is_generic("github:a/b#1"));
}
