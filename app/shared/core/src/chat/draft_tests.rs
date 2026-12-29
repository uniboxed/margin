use super::*;
use crate::chat::testing::Home;

#[test]
fn whats_the_persons_is_taken_out() {
    let home = Home::new();
    home.library
        .perform("createFolder", &serde_json::json!({ "windowId": 1, "spaceId": "s-work", "name": "Zoë Wedding" }));
    let private = private(&home.library.state());
    let said = "Close Quarterly plan on docs.example.com for zoë wedding, mail mia.stone@example.com, see https://x.example.org/a?b=c and \
                /Users/mia/Desktop/a.txt. Tabs in Work.";
    let clean = clean(said, &private);
    for word in ["Quarterly", "docs.example", "edding", "mia", "https", "Users"] {
        assert!(!clean.contains(word), "{word} in {clean}");
    }
    assert!(clean.contains("Tabs in Work"), "words everybody uses stay: {clean}");
}

#[test]
fn a_part_of_a_word_isnt_a_name() {
    assert_eq!(clean("The planets and a plan", &["plan".into()]), "The planets and a …");
    assert!(!clean("İstanbul İSTANBUL", &["istanbul".into()]).is_empty());
    assert_eq!(clean("a … b", &["… b x".into()]), "a … b");
}

#[test]
fn the_page_is_filled_in_and_never_too_long() {
    let d = Draft {
        problem: false,
        title: "Rows that scroll by themselves & more".into(),
        what: "é ".repeat(4_000),
        why: "Because".into(),
    };
    let address = d.address(&[], "Margin 1.2, macOS 27");
    assert!(address.len() <= ADDRESS_MAX, "{}", address.len());
    let url = url::Url::parse(&address).unwrap();
    assert_eq!((url.host_str(), url.path()), (Some("github.com"), "/uniboxed/margin/issues/new"));
    let has: std::collections::HashMap<String, String> = url.query_pairs().into_owned().collect();
    assert_eq!(has["template"], "feature.yml");
    assert_eq!(has["title"], "Rows that scroll by themselves & more");
    assert_eq!((has["why"].as_str(), has["versions"].as_str()), ("Because", "Margin 1.2, macOS 27"));
    assert!(has["what"].starts_with("é é"));
    let bug = Draft { problem: true, ..d };
    assert!(bug.address(&[], "").contains("template=bug.yml"));
    assert!(bug.search(&["scroll".into()]).starts_with("https://github.com/uniboxed/margin/issues?q=is%3Aissue+Rows"));
    assert!(!bug.search(&["scroll".into()]).contains("scroll"));
}

#[test]
fn a_letter_that_changes_length_does_not_expose_other_names() {
    let home = Home::new();
    home.library.perform("renameTab", &serde_json::json!({ "tabId": "t-pull", "title": "Harbor schedule" }));
    let names = private(&home.library.state());
    assert_eq!(clean("İstanbul HARBOR schedule in Quarterly plan", &names), "İstanbul … in …");
    assert_eq!(clean("See İZMİR", &["İzmir".into()]), "See …");
    let draft = Draft { title: "A title".into(), why: "🌑".repeat(600), ..Draft::default() };
    assert!(draft.address(&[], "1").len() <= ADDRESS_MAX);
}
