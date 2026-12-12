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

#[path = "writing.rs"]
mod writing;

const LIMIT: usize = 10;

struct Page {
    tab: Option<String>,
    url: String,
    title: String,
    at: f64,
    visits: usize,
}

impl Page {
    // The settings page receives neither a destination URL nor a way to supply one.
    fn source(&self, space: &str) -> String {
        let key = json!([space, self.tab, self.url, self.title, self.at, self.visits]);
        format!("b-{}", crate::chunks::sha256_hex(key.to_string().as_bytes()))
    }

    fn button(&self, digest_space: Option<&str>) -> Value {
        match digest_space {
            Some(space) => json!({"id":self.source(space),"title":self.title,"at":self.at,
                "visits":self.visits,"kept":self.tab.is_some()}),
            None => json!({"id":self.tab,"title":self.title}),
        }
    }
}

fn recent(state: &LibState, space: &str, now: f64) -> Vec<Page> {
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
            Some(Page { tab: Some(t.id.to_string()), url: t.url.to_string(), title, at: t.last_active, visits: 0 })
        })
        .take(LIMIT)
        .collect()
}

// The history store has already coalesced reloads. An open tab adds no invented visit.
fn activity(state: &LibState, history: &mut history::HistoryStore, space: &str, now: f64) -> Vec<Page> {
    let mut pages = recent(state, space, now);
    for h in history.recent_in_space(space, now - super::schedule::WINDOW_MAX, now, LIMIT) {
        let Some(key) = history::page_key(&h.url) else { continue };
        if let Some(p) = pages.iter_mut().find(|p| history::page_key(&p.url).as_ref() == Some(&key)) {
            p.visits = h.visits;
            p.at = p.at.max(h.last);
        } else {
            let title = super::clean(&h.title, 100, false);
            if !title.is_empty() && !title.contains("://") {
                pages.push(Page { tab: None, url: h.url, title, at: h.last, visits: h.visits });
            }
        }
    }
    pages.sort_by(|a, b| b.at.total_cmp(&a.at));
    pages.truncate(LIMIT);
    pages
}

fn ask(tabs: &[Page]) -> Ask {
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

// Reject a whole group with bad citations. Never lose a page because the model ignored or misread it.
fn groups(pages: &[Page], answer: Option<&Value>, digest_space: Option<&str>) -> (Vec<Value>, bool) {
    let mut accepted = Vec::new();
    let mut used: HashSet<usize> = HashSet::new();
    for group in answer.and_then(|a| a["groups"].as_array()).into_iter().flatten() {
        let topic = group["topic"].as_str().unwrap_or("").trim();
        let mut members = vec![];
        for n in group["sources"].as_array().into_iter().flatten() {
            let i = n.as_u64().unwrap_or_default() as usize;
            if !(1..=pages.len()).contains(&i) || used.contains(&i) || members.contains(&i) {
                members.clear();
                break;
            }
            members.push(i);
        }
        // The recap makes a claim about a shared subject. Require that phrase on each cited page.
        if digest_space.is_some() {
            let phrase = topic.to_lowercase();
            members.retain(|&i| pages[i - 1].title.to_lowercase().contains(&phrase));
        }
        if members.len() < 2
            || !topic.chars().any(char::is_alphanumeric)
            || !members.iter().any(|&i| pages[i - 1].title.contains(topic))
        {
            continue;
        }
        members.sort_unstable();
        used.extend(&members);
        accepted.push((topic, members));
    }
    let grouped = !accepted.is_empty();
    if digest_space.is_some() {
        // Revisited topics first, then the newest. The model never decides visit counts or timing.
        accepted.sort_by_key(|(_, ns)| {
            let returns: usize = ns.iter().map(|&n| pages[n - 1].visits.saturating_sub(1)).sum();
            (std::cmp::Reverse(returns), ns[0])
        });
    }
    let other: Vec<_> = (1..=pages.len()).filter(|i| !used.contains(i)).collect();
    if !other.is_empty() {
        let topic = match (digest_space.is_some(), grouped) {
            (true, true) => "Other recent pages",
            (true, false) => "Recent pages",
            (false, true) => "Other recent tabs",
            (false, false) => "Recent tabs",
        };
        accepted.push((topic, other));
    }
    let out = accepted
        .into_iter()
        .map(|(topic, ns)| {
            let buttons: Vec<_> = ns.into_iter().map(|n| pages[n - 1].button(digest_space)).collect();
            json!({"topic":topic,"tabs":buttons})
        })
        .collect();
    (out, grouped)
}

fn current(state: &LibState, window: i64, space: &str, now: f64) -> bool {
    super::time_ok(now)
        && !space.is_empty()
        && window_space(state, Some(window)).is_some_and(|s| s.id.as_ref() == space)
}

/// A local Brief reads history only on request. A source click resolves again against the same
/// space. A page removed from history or a tab that navigated can no longer be opened by its old id.
pub(crate) fn digest(
    state: &LibState,
    history: &mut history::HistoryStore,
    window: i64,
    now: f64,
    request: &Value,
) -> Value {
    let space = request["space"].as_str().unwrap_or("");
    if !current(state, window, space, now) {
        return json!({"mode":"changed"});
    }
    let pages = activity(state, history, space, now);
    if request["type"] == "brief.source" {
        let id = request["source"].as_str().unwrap_or("");
        return match pages.iter().find(|p| p.source(space) == id) {
            Some(p) => match &p.tab {
                Some(tab) => json!({"tabId":tab}),
                None => json!({"url":p.url,"title":p.title}),
            },
            None => json!({"mode":"changed"}),
        };
    }
    let stamp = request["stamp"].as_str().unwrap_or("");
    let result = run(&pages, space, stamp, request.get("answer"), true, request["onDevice"] == true);
    if request["write"] == true && result["mode"] == "grouped" {
        return writing::summarize(result, stamp, request.get("writing"));
    }
    result
}

/// First call prepares an on-device request or returns an immediate result. The second checks
/// the answer. Neither call writes to the library or Brief stores.
pub fn preview(state: &LibState, window: i64, now: f64, space: &str, stamp: &str, answer: Option<&Value>) -> Value {
    if !current(state, window, space, now) {
        return json!({"mode":"changed"});
    }
    run(&recent(state, space, now), space, stamp, answer, false, true)
}

fn run(tabs: &[Page], space: &str, stamp: &str, answer: Option<&Value>, digest: bool, on_device: bool) -> Value {
    let changed = json!({"mode":"changed"});
    let digest_space = digest.then_some(space);
    if tabs.len() < 2 {
        if answer.is_some() {
            return changed;
        }
        let (groups, _) = groups(tabs, None, digest_space);
        return json!({"mode": if tabs.is_empty() {"empty"} else {"single"}, "groups":groups});
    }
    let snapshot: Vec<_> = tabs.iter().map(|t| (&t.tab, &t.url, &t.title, t.at, t.visits)).collect();
    let fingerprint = crate::chunks::sha256_hex(json!([space, digest, snapshot]).to_string().as_bytes());
    if answer.is_some() && stamp != fingerprint {
        return changed;
    }
    let choice = Choice::new(Backend::OnDevice);
    if !on_device && answer.is_none() {
        let (groups, _) = groups(tabs, None, digest_space);
        return json!({"mode":"local","groups":groups});
    }
    let task = ask(tabs);
    if answer.is_none()
        && let Ok(call) = ai::call(&choice, Tier::Small, &task)
    {
        return json!({"call":call.to_json(), "stamp":fingerprint});
    }
    let checked = answer
        .and_then(Answer::of_json)
        .filter(|a| matches!(a, Answer::OnDevice { .. }))
        .and_then(|a| ai::read(&choice, &task, &a).ok());
    let (groups, grouped) = groups(tabs, checked.as_ref(), digest_space);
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
