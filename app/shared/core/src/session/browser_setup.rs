//! What a browser needs, from a link Margin remembers, the OS and our own connector alone.
use crate::json::Object;
use serde_json::{Value, json};

pub fn state(facts: &Object) -> Value {
    let yes = |key: &str| facts.get(key).and_then(Value::as_bool) == Some(true);
    let word = |key: &str| facts.get(key).and_then(Value::as_str);
    let measured = facts.contains_key("sites");
    let answered = word("extension") == Some("on") || !measured && yes("linked");
    let mut steps = Vec::new();
    if !answered || word("stage") == Some("silent") {
        steps.push(if measured { "on" } else { "add" });
    }
    if measured && !yes("sites") {
        steps.push("sites");
    }
    if yes("outside") {
        steps.push("quit");
    }
    let state = if !yes("installed") {
        "gone"
    } else if word("stage") == Some("quitting") {
        "closing"
    } else if word("stage") == Some("asking") {
        "asking"
    } else if word("hostFile") == Some("other") {
        "elsewhere"
    } else if word("hostFile") == Some("missing") {
        "unconnected"
    } else if word("stage") == Some("silent") {
        "silent"
    } else if !answered && !yes("begun") {
        "new"
    } else if answered && yes("outside") && steps.len() == 1 {
        "outside"
    } else if !steps.is_empty() {
        "steps"
    } else {
        "ready"
    };
    json!({"state":state,"steps":steps})
}

/// How Margin gets into a browser that takes it from a folder: from the Chrome Web Store (`store`: it has an extension that works
/// with this app, and the browser takes one from there), else from this copy's folder (`folder`). Who has the folder keeps
/// it (`linked` once, and `from` what the copy said last; nothing said: before the store was offered), and so does who has it
/// open to drag it over (`open`): the two are one extension to the browser, which never takes both.
pub fn way(facts: &Object) -> &'static str {
    let yes = |key: &str| facts.get(key).and_then(Value::as_bool) == Some(true);
    let has_folder = yes("linked") && facts.get("from").and_then(Value::as_str) != Some("store");
    if yes("store") && !has_folder && !yes("open") {
        "store"
    } else if yes("folder") {
        "folder"
    } else {
        "absent"
    }
}

#[test]
fn the_store_is_offered_to_who_doesnt_have_the_folder() {
    for (facts, want) in [
        (json!({"folder":true}), "folder"),
        (json!({}), "absent"),
        (json!({"store":true,"folder":true}), "store"),
        (json!({"store":true}), "store"),
        (json!({"store":true,"folder":true,"open":true}), "folder"),
        (json!({"store":true,"folder":true,"linked":true}), "folder"),
        (json!({"store":true,"folder":true,"linked":true,"from":"folder"}), "folder"),
        (json!({"store":true,"folder":true,"linked":true,"from":"store"}), "store"),
        (json!({"folder":true,"linked":true,"from":"store"}), "folder"),
    ] {
        assert_eq!(way(facts.as_object().unwrap()), want, "{facts}");
    }
}

#[test]
fn browser_setup_state_keeps_an_earlier_hello_and_never_guesses_from_a_running_app() {
    for (extra, want) in [
        (json!({"installed":false}), "gone"),
        (json!({}), "new"),
        (json!({"running":true}), "new"),
        (json!({"begun":true}), "steps"),
        (json!({"hostFile":"missing"}), "unconnected"),
        (json!({"hostFile":"other"}), "elsewhere"),
        (json!({"stage":"quitting"}), "closing"),
        (json!({"stage":"asking"}), "asking"),
        (json!({"stage":"silent","extension":"on"}), "silent"),
        (json!({"extension":"on","outside":true}), "outside"),
        (json!({"extension":"on","sites":false}), "steps"),
        (json!({"extension":"on","running":false,"linked":false}), "ready"),
        (json!({"linked":true}), "ready"),
    ] {
        let mut facts = json!({"installed":true});
        facts.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        assert_eq!(state(facts.as_object().unwrap())["state"], want, "{facts}");
    }
}
