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

#[test]
fn each_value_goes_to_a_text_field_on_its_form() {
    for (problem, form) in [
        (false, include_str!("../../../../../.github/ISSUE_TEMPLATE/feature.yml")),
        (true, include_str!("../../../../../.github/ISSUE_TEMPLATE/bug.yml")),
    ] {
        let draft = Draft { problem, title: "A & B".into(), what: "First line\nSecond".into(), why: "For this".into() };
        let page = url::Url::parse(&draft.address(&[], "1.0")).unwrap();
        let fields: std::collections::HashMap<_, _> = page.query_pairs().into_owned().collect();
        assert_eq!(fields[if problem { "steps" } else { "why" }], "For this");
        assert_eq!(fields["what"], draft.what);
        assert_eq!(fields["versions"], "1.0");
        for key in fields.keys().filter(|k| !matches!(k.as_str(), "template" | "title")) {
            let matches = form.lines().filter(|line| line.trim() == format!("id: {key}")).count();
            assert_eq!(matches, 1, "Missing or repeated {key} in {}", fields["template"]);
        }
    }
}

#[test]
fn even_two_long_answers_fit_and_both_keep_their_start() {
    let draft =
        Draft { title: "🌕".repeat(80), what: "🌑".repeat(1200), why: "🌒".repeat(600), ..Draft::default() };
    let link = draft.address(&[], "1.0");
    assert!(link.len() <= ADDRESS_MAX);
    let page = url::Url::parse(&link).unwrap();
    let fields: std::collections::HashMap<_, _> = page.query_pairs().into_owned().collect();
    assert_eq!(fields["title"], draft.title);
    assert!(fields["what"].starts_with('🌑') && fields["why"].starts_with('🌒'));
}

#[test]
fn a_letter_that_changes_length_cannot_expose_another_name() {
    assert_eq!(clean("İstanbul and My Trip", &["My Trip".into()]), "İstanbul and …");
}
