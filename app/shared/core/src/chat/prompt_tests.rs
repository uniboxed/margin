use super::*;
use crate::chat::testing::facts;

#[test]
fn the_instructions_hold_every_step_and_one_name() {
    let opening = Opening::with("Harbor", "abc234");
    let text = system("Harbor", &opening, &facts(), false);
    let short = for_model("Harbor", &opening, &facts(), false, false);
    assert!(!short.contains("draw_theme") && short.contains("change_theme") && short.contains("make_theme"));
    assert!(!text.contains("needs_drawing") && short.contains("needs_drawing"));
    for s in STEPS {
        let instructions = if s.name == "needs_drawing" { &short } else { &text };
        assert!(instructions.contains(&format!("\"do\":\"{}\"", s.name)), "{}", s.name);
    }
    for f in facts().of(Kind::Field) {
        assert!(text.contains(&format!("\n{}: ", f.id)), "{}", f.id);
    }
    for instructions in [&text, &system("Harbor", &opening, &facts(), true)] {
        assert!(instructions.contains("How do I") && instructions.contains("without changing"));
        assert!(instructions.contains("find") && instructions.contains("media"));
    }
    assert!(text.contains("themes: Arcadia, Luna") && text.contains(opening.text()));
    assert!(!text.contains("{app}") && !text.to_lowercase().contains("margin"), "the app's name comes from one place");
    assert!(text.chars().count() < 11_000, "{}", text.chars().count());
}

#[test]
fn an_ai_that_works_itself_writes_no_block() {
    let text = system("Harbor", &Opening::with("Harbor", "abc234"), &facts(), true);
    assert!(!text.contains("abc234") && !text.contains("```") && text.contains("use its tools"));
}

#[test]
fn a_question_in_its_order() {
    let q = question("Harbor", "The person: hi", "Now in Harbor", &["[a] | A".into()], "", "close them");
    assert_eq!(
        q,
        "What was said before\nThe person: hi\nNow in Harbor\nWhat Harbor says\n[a] | A\nThe person says\nclose them"
    );
    assert_eq!(question("Harbor", "", "Now", &[], "", "x"), "Now\nThe person says\nx");
    assert!(answers("Harbor", &["1 ok".into()], &["Closed Bread".into()], true).ends_with("No block."));
}

#[test]
fn what_was_said_before_fits() {
    let long: Vec<(bool, String)> = (0..40).map(|i| (i % 2 == 0, format!("{i} {}", "word ".repeat(400)))).collect();
    let text = before(&long);
    assert!(text.chars().count() <= 4_000, "{}", text.chars().count());
    assert!(text.contains("You: 39 "), "the newest is in");
    assert_eq!(before(&[(true, "a\n b".into()), (false, "c".into())]), "The person: a b\nYou: c");
    assert_eq!(before(&[]), "");
}
