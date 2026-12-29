//! The cards the chat shows: one shape for all of them, worded by Margin from what happened, never by an AI.
//!
//! `{ id, kind, title, text?, items?, fields?, main?, other?, link?, until?, state: "open" | "done" | "gone", said? }`
//!
//! - `kind`: `done` (what was done, with its Undo), `question` (Margin asks before a step), `address` (the same for a page
//!   to open), `choice` (the AI asks, or "Who should answer?"), `setting` (where a setting is), `feature` and `report` (for
//!   Margin's makers), `connect` (setting an AI up: the card is [`super::setup::card`]'s, in the row), `permission` (what
//!   goes to an AI on the web), `limit`, `trouble`.
//! - `main`, `other`, `link`: `{ words }`, or with a `does`, a message the page sends as it stands. Without one the page
//!   says `ask.press { card, button: "main" | "other" | "link" | 0…, fields? }`.
//! - A text with `{until}` in it: the page writes the moment `until` there, as the person's clock has it.

use serde_json::{Value, json};

use super::count;
use super::log::Did;
use super::providers::{PROVIDERS, Provider, Speaks};
use super::steps::Question;
use super::wire::Trouble;

fn words(w: &str) -> Value {
    json!({ "words": w })
}

fn card(id: &str, kind: &str, title: &str, text: &str) -> Value {
    json!({ "id": id, "kind": kind, "title": title, "text": text, "state": "open" })
}

/// What was done in a turn: one card, whatever the number of steps, with one Undo.
pub fn done(turn: u64, did: &[Did], can_undo: bool) -> Option<Value> {
    let did: Vec<&Did> = did.iter().filter(|d| matches!(d.state.as_str(), "done" | "undone")).collect();
    let first = did.first()?;
    let title = if did.len() == 1 { first.say.clone() } else { count(did.len(), "change", "changes") };
    let mut c = card(&format!("done-{turn}"), "done", &title, "");
    // A page can offer Edit and Only Here for the theme the action actually touched. Never send the undo request.
    if let Some(change) = did.iter().find(|d| matches!(d.step.as_str(), "change_theme" | "make_theme"))
        && let Some((kind, payload)) = change.back.first()
        && let Some(theme) = payload["theme"].as_str()
    {
        c["theme"] = theme.into();
        if kind == "theme.turn" {
            c["row"] = payload["rows"][0].clone();
        } else if kind == "theme.delete" {
            c["made"] = true.into();
        }
    }
    if did.len() > 1 || !first.things.is_empty() {
        c["items"] = did
            .iter()
            .map(|d| json!({ "id": d.id, "text": d.say, "things": d.things, "undone": d.state == "undone" }))
            .collect();
    }
    if did.iter().all(|d| d.state == "undone") {
        c["state"] = "gone".into();
        c["said"] = "Undone".into();
    } else if can_undo {
        c["main"] = words("Undo");
    }
    Some(c)
}

/// Margin asks the person before a step.
pub fn question(id: &str, step: &str, q: &Question) -> Value {
    let mut c = card(id, if step == "open" { "address" } else { "question" }, &q.title, &q.text);
    c["main"] = words(&q.yes);
    c["other"] = words("No");
    c
}

/// A question of the AI's, with its answers to press.
pub fn choice(id: &str, title: &str, choices: &[&str]) -> Value {
    let mut c = card(id, "choice", title, "");
    c["items"] = choices.iter().map(|w| json!({ "text": w })).collect();
    c
}

/// For Margin's makers: two fields, filled in, the person's to change and to send.
pub fn offer(id: &str, problem: bool, title: &str, what: &str) -> Value {
    let mut c = if problem {
        card(id, "report", "Report this problem?", "It opens on GitHub, filled in. You send it there.")
    } else {
        card(id, "feature", "Ask for this feature?", "It opens on GitHub, filled in. You send it there.")
    };
    c["fields"] = json!([
        { "id": "title", "words": if problem { "The problem" } else { "What you want" }, "value": title },
        { "id": "what", "words": "In more words", "value": what },
    ]);
    c["main"] = words(if problem { "Report a Problem…" } else { "Ask for This Feature…" });
    c["link"] = words("See If Someone Asked");
    c
}

/// Agreed to once for each AI on the web.
pub fn permission(id: &str, p: &Provider) -> Value {
    let title = if p.plan.is_empty() { format!("Use {}?", p.name) } else { format!("Use your {} plan?", p.name) };
    let title = if p.id == "copilot" { "Use your GitHub account?".into() } else { title };
    let text = format!(
        "{} gets what you ask, the names of your spaces, and the titles and sites of the tabs in this one. Never whole addresses, never private windows.",
        p.name
    );
    let mut c = card(id, "permission", &title, &text);
    if let Some(before) = p.before {
        c["note"] = before.into();
    }
    c["main"] = words(&format!("Use {}", p.name));
    c["other"] = words("Another AI");
    c["link"] = json!({ "words": "See What’s Sent", "does": { "type": "ask.sent" } });
    c
}

/// Some are signed in, none is chosen.
pub fn who(id: &str, ready: &[&Provider]) -> Value {
    let mut c = card(id, "choice", "Who should answer?", "");
    c["items"] = ready.iter().map(|p| json!({ "id": p.id, "text": p.name, "line": p.with })).collect();
    c["link"] = words("Another AI");
    c
}

/// None is here: the ones people have, first.
pub fn which(id: &str, app: &str, mac: bool) -> Value {
    let mut c = card(id, "connect", "Which AI do you use?", &format!("{app} works with the one you already have."));
    let rows = |more: bool| -> Vec<Value> {
        PROVIDERS
            .iter()
            .filter(|p| p.on && p.more == more && p.speaks != Speaks::Apple)
            .map(|p| json!({ "id": p.id, "text": p.name, "line": p.with, "key": p.takes_a_key() }))
            .collect()
    };
    c["items"] = rows(false).into();
    c["more"] = rows(true).into();
    if mac {
        c["other"] = words("I don’t have one: use the one on this Mac");
    }
    c
}

/// An AI has to be set up before it can answer: the row's own card, in the chat.
pub fn connect(id: &str, p: &Provider) -> Value {
    json!({ "id": id, "kind": "connect", "ai": p.id, "title": "", "state": "open" })
}

/// Something is wrong: what, what became of the message, and one way on. `kept`: changes made before it; `other`: an AI
/// that could answer instead.
pub fn trouble(id: &str, t: &Trouble, p: Option<&Provider>, kept: usize, other: Option<&Provider>) -> Value {
    let name = p.map_or("The AI", |p| p.name);
    let tool = p.and_then(|p| p.tool.as_ref()).map_or(name, |t| t.name);
    let retry = |c: &mut Value| c["main"] = words("Try Again");
    let setup = |c: &mut Value, w: &str, step: &str| {
        if let Some(p) = p {
            c["main"] = json!({ "words": w, "does": { "type": "ai.setup", "ai": p.id, "step": step } });
        }
    };
    let mut c = card(id, "trouble", "", "");
    let title = match t {
        Trouble::SignedOut => {
            setup(&mut c, "Sign In", "sign_in");
            format!("You’ve been signed out of {name}. Your message is kept.")
        }
        Trouble::UsedUp { until } => {
            c["kind"] = "limit".into();
            if let Some(other) = other {
                c["main"] = words(&format!("Ask {}", other.name));
            }
            if let Some(until) = until {
                c["until"] = crate::protocol::number(*until).unwrap_or(Value::Null);
            }
            match (p.map(|p| p.plan.is_empty()), until) {
                (Some(true), _) => format!("{name} has nothing left to use. Your message is kept."),
                (_, Some(_)) => format!("Your {name} plan is used up. It’s back {{until}}. Your message is kept."),
                _ => format!("Your {name} plan is used up for now. Your message is kept."),
            }
        }
        Trouble::Offline => {
            match other {
                Some(other) => c["main"] = words(&format!("Use {}", other.name)),
                None => retry(&mut c),
            }
            "You’re offline. Your message is kept.".into()
        }
        Trouble::TooOld => {
            setup(&mut c, "Update", "get");
            format!("{tool} needs an update.")
        }
        Trouble::ModelGone => {
            retry(&mut c);
            format!("{name} doesn’t have that model any more. Margin uses its usual one.")
        }
        Trouble::NoPlan => {
            setup(&mut c, "See Plans", "plans");
            format!("This account’s plan doesn’t include {tool}.")
        }
        Trouble::Refused => format!("{name} won’t help with this one."),
        Trouble::Busy | Trouble::Other(_) => {
            retry(&mut c);
            format!("{name} isn’t answering. Your message is kept.")
        }
    };
    c["title"] = title.into();
    c["trouble"] = t.name().into();
    if kept > 0 {
        c["text"] = kept_words(kept).into();
    }
    // (Its own words, small, for whoever wants to know more.)
    if let Trouble::Other(said) = t
        && !said.trim().is_empty()
    {
        c["more"] = super::cut(said, 300).into();
    }
    c
}

/// An answer that couldn't be used, even asked for again.
pub fn no_use(id: &str) -> Value {
    let mut c = card(id, "trouble", "That didn’t work out. Nothing was changed.", "");
    c["main"] = words("Try Again");
    c
}

/// Margin's own words with one press, or none.
pub fn plain(id: &str, title: &str, main: Option<&str>) -> Value {
    let mut c = card(id, "trouble", title, "");
    if let Some(w) = main {
        c["main"] = words(w);
    }
    c
}

/// Margin ended in the middle of a turn.
pub fn quit(id: &str, kept: usize, can_undo: bool) -> Value {
    let title =
        if kept == 0 { "Margin quit here.".to_owned() } else { format!("Margin quit here. {}", kept_words(kept)) };
    let mut c = card(id, "trouble", &title, "");
    c["main"] = words("Go On");
    if kept > 0 && can_undo {
        c["other"] = words("Undo");
    }
    c
}

/// "2 changes were kept."
pub fn kept_words(n: usize) -> String {
    if n == 1 { "1 change was kept.".into() } else { format!("{n} changes were kept.") }
}

/// Where a setting an answer names is, and what it is now.
pub fn setting(n: u64, row: &Value) -> Value {
    let mut c = card(
        &format!("setting-{n}-{}", row["id"].as_str().unwrap_or("")),
        "setting",
        row["name"].as_str().unwrap_or(""),
        "",
    );
    c["text"] = row["now"].clone();
    c["place"] = row["place"].clone();
    c["setting"] = row["id"].clone();
    c["main"] = words("Show in Settings");
    c
}

/// A card that was answered: folded, with what was said.
pub fn answered(card: &mut Value, said: &str) {
    card["state"] = "done".into();
    card["said"] = said.into();
    if let Some(o) = card.as_object_mut() {
        for key in ["main", "other", "link"] {
            o.remove(key);
        }
    }
}
