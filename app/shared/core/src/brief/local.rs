//! On-demand preview. The model sees numbered titles only. Resolve its numbers against the same
//! snapshot on return, even if the window switched spaces or a tab navigated in the meantime.
use super::ai::{self, Answer, Ask, Backend, Choice, Tier};
use crate::library::{
    commands::window_space,
    history,
    state::{LibState, LibTarget},
};
use serde_json::{Value, json};
use std::collections::HashSet;

const LIMIT: usize = 10;

struct Tab<'a> {
    id: &'a str,
    url: &'a str,
    title: String,
}

impl Tab<'_> {
    fn button(&self) -> Value {
        json!({"id": self.id, "title": self.title})
    }
}

fn recent<'a>(state: &'a LibState, space: &str, now: f64) -> Vec<Tab<'a>> {
    let mut tabs: Vec<_> = state
        .kept
        .values()
        .filter(|t| {
            t.space_id.as_ref() == space
                && matches!(t.target, LibTarget::Web { .. })
                && (now - super::schedule::WINDOW_MAX..=now).contains(&t.last_active)
        })
        .collect();
    tabs.sort_unstable_by(|a, b| b.last_active.total_cmp(&a.last_active).then_with(|| a.id.cmp(&b.id)));
    let mut seen = HashSet::new();
    tabs.into_iter()
        .filter_map(|t| {
            let key = history::page_key(&t.url)?;
            let title = super::clean(t.custom_title.as_deref().unwrap_or(&t.title), 100, false);
            if title.is_empty()
                || title.contains("://")
                || history::search_page(&t.url)
                || !seen.insert(super::refs::of_address(&t.url).unwrap_or(key))
            {
                return None;
            }
            Some(Tab { id: &t.id, url: &t.url, title })
        })
        .take(LIMIT)
        .collect()
}

fn ask(tabs: &[Tab<'_>]) -> Ask {
    let titles: Vec<_> = tabs.iter().enumerate().map(|(i, t)| json!({"number":i+1, "title":t.title})).collect();
    Ask {
        name: "tab_groups_v1".into(),
        system: include_str!("prompts/tab-groups-v1.md").into(),
        prompt: Value::Array(titles).to_string(),
        schema: json!({
            "type":"object", "additionalProperties":false, "required":["groups"],
            "properties":{"groups":{"type":"array", "maxItems":3, "items":{
                "type":"object", "additionalProperties":false, "required":["topic","sources"],
                "properties":{
                    "topic":{"type":"string", "maxLength":60, "description":"A short phrase copied from a title in this group"},
                    "sources":{"type":"array", "maxItems":LIMIT, "items":{"type":"integer", "minimum":1, "maximum":tabs.len()}}
                }
            }}}
        }),
        max_tokens: 500,
    }
}

// Reject a whole group with bad citations. Never lose a tab because the model ignored or misread it.
fn groups(tabs: &[Tab<'_>], answer: Option<&Value>) -> (Vec<Value>, bool) {
    let mut out = vec![];
    let mut used = HashSet::new();
    for group in answer.and_then(|a| a["groups"].as_array()).into_iter().flatten() {
        let topic = group["topic"].as_str().unwrap_or("").trim();
        let mut members = vec![];
        for n in group["sources"].as_array().into_iter().flatten() {
            // The schema bounds every number to 1..=tabs.len().
            let i = n.as_u64().unwrap_or_default() as usize;
            if !(1..=tabs.len()).contains(&i) || used.contains(&i) || members.contains(&i) {
                members.clear();
                break;
            }
            members.push(i);
        }
        if members.len() < 2
            || !topic.chars().any(char::is_alphanumeric)
            || !members.iter().any(|&i| tabs[i - 1].title.contains(topic))
        {
            continue;
        }
        let buttons: Vec<_> = members.iter().map(|&i| tabs[i - 1].button()).collect();
        out.push(json!({"topic":topic, "tabs":buttons}));
        used.extend(members);
    }
    let other: Vec<_> =
        tabs.iter().enumerate().filter(|(i, _)| !used.contains(&(i + 1))).map(|(_, t)| t.button()).collect();
    let grouped = !out.is_empty();
    if !other.is_empty() {
        out.push(json!({"topic":if out.is_empty() {"Recent tabs"} else {"Other recent tabs"}, "tabs":other}));
    }
    (out, grouped)
}

/// First call prepares an on-device request or returns an immediate result. The second checks
/// the answer. Neither call writes to the library or Brief stores.
pub fn preview(state: &LibState, window: i64, now: f64, space: &str, stamp: &str, answer: Option<&Value>) -> Value {
    let changed = json!({"mode":"changed"});
    if !super::time_ok(now) || window_space(state, Some(window)).is_none_or(|s| s.id.as_ref() != space) {
        return changed;
    }
    let tabs = recent(state, space, now);
    if tabs.len() < 2 {
        if answer.is_some() {
            return changed;
        }
        let (groups, _) = groups(&tabs, None);
        return json!({"mode": if tabs.is_empty() {"empty"} else {"single"}, "groups":groups});
    }
    let snapshot: Vec<_> = tabs.iter().map(|t| (t.id, t.url, &t.title)).collect();
    let digest = crate::chunks::sha256_hex(json!([space, snapshot]).to_string().as_bytes());
    if answer.is_some() && stamp != digest {
        return changed;
    }
    let choice = Choice::new(Backend::OnDevice);
    let task = ask(&tabs);
    if answer.is_none()
        && let Ok(call) = ai::call(&choice, Tier::Small, &task)
    {
        return json!({"call":call.to_json(), "stamp":digest});
    }
    let checked = answer
        .and_then(Answer::of_json)
        .filter(|a| matches!(a, Answer::OnDevice { .. }))
        .and_then(|a| ai::read(&choice, &task, &a).ok());
    let (groups, grouped) = groups(&tabs, checked.as_ref());
    let mode = if checked.is_none() {
        "failed"
    } else if grouped {
        "grouped"
    } else {
        "recent"
    };
    json!({"mode":mode, "groups":groups})
}

#[cfg(test)]
#[path = "local_tests.rs"]
mod tests;
