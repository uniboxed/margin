use super::*;
use crate::chat::testing::{facts, object};
use serde_json::json;

fn checked(text: &str) -> Checked {
    check(text, &facts(), &object(json!({ "archiveAfterHours": 24 })))
}

#[test]
fn a_setting_in_brackets_is_looked_up() {
    let c = checked("Tabs go to the archive after a while: [archiveAfterHours]. You can change that.");
    assert_eq!(c.text, "Tabs go to the archive after a while: Archive unused tabs. You can change that.");
    assert_eq!(
        c.settings,
        [
            json!({ "id": "archiveAfterHours", "name": "Archive unused tabs", "place": "Settings › Tabs", "now": "After 24 hours" })
        ]
    );
    assert!(c.wrong.is_empty());
}

#[test]
fn nobody_sees_an_id_not_even_while_it_comes() {
    let text = "It’s [archiveAfterHours], and [1] or [the page](https://example.com/a) or an array[b] and [";
    for long in [1, 3, 7, 400] {
        let (mut held, mut shown) = (String::new(), String::new());
        for part in text.chars().collect::<Vec<_>>().chunks(long) {
            shown.push_str(&pour(&mut held, &part.iter().collect::<String>(), &facts()));
            assert!(!shown.contains("[arch"), "{shown}");
        }
        assert_eq!(
            shown + &held,
            "It’s Archive unused tabs, and [1] or [the page](https://example.com/a) or an array[b] and [",
        );
    }
}

#[test]
fn what_doesnt_exist_is_taken_out_and_the_rest_stays() {
    let c =
        checked("Yes, it can. Switch on [autoSync] for that. Press ⌃⌥Q to do it.\nCopy an address with ⇧⌘C, or ⌘⇧C.");
    assert_eq!(c.text, "Yes, it can.\nCopy an address with ⇧⌘C, or ⌘⇧C.");
    assert_eq!(c.wrong, ["Switch on [autoSync] for that.", "Press ⌃⌥Q to do it."]);
    let c = checked("It's in Settings › Secret Things. Tabs are in Settings › Tabs › Archive unused tabs.");
    assert_eq!(c.text, "Tabs are in Settings › Tabs › Archive unused tabs.");
}

#[test]
fn a_link_and_a_number_in_brackets_are_no_settings() {
    for fine in ["Read [the page](https://example.com/a) first.", "It has three steps [1].", "Écoute [Ça] là."] {
        assert_eq!(checked(fine).text, fine);
    }
    // (No facts handed over yet: nothing can be held to them.)
    let c = check("Switch on [autoSync].", &Facts::default(), &Object::new());
    assert_eq!((c.text.as_str(), c.wrong.len()), ("Switch on [autoSync].", 0));
}

#[test]
fn words_that_say_it_was_done() {
    for said in ["I closed them.", "I’ve moved it to Work.", "All done!", "Done.", "Your theme has been changed."] {
        assert!(says_done(said), "{said}");
    }
    for said in ["Closing the two.", "Should I close them?", "Hi closed-door fans", "You can do that in Settings."] {
        assert!(!says_done(said), "{said}");
    }
}

#[test]
fn each_part_of_a_path_must_be_in_the_right_place() {
    for fine in [
        "Open Settings › Tabs › [archiveAfterHours].",
        "Use Settings > Privacy > Keep history to turn it off.",
        "In Settings › Tabs, look for the setting.",
    ] {
        assert!(checked(fine).wrong.is_empty(), "{fine}");
    }
    for wrong in ["Settings › Tabs › Secret Things.", "Settings > Tabs > Keep history.", "Settings › TabsPlus."] {
        assert_eq!(checked(wrong).wrong, [wrong]);
    }
    assert_eq!(combos("⌘, or ⌘. or ⌥Space or ⌃F10."), ["⌘,", "⌘.", "⌥Space", "⌃F10"]);
}
