use super::*;
use crate::library::{js::CodePointOrder, state::state_of};

const NOW: f64 = 1_790_000_000_000.0;

fn library(tabs: Value) -> LibState {
    let data = json!({"spaces":{"a":{}, "b":{}}, "windows":{"1":{"spaceId":"b"}}, "tabs":tabs});
    state_of(data.as_object().unwrap(), &CodePointOrder)
}

fn sample() -> Value {
    json!({
        "t-a":{"url":"https://example.test/one?private=1","title":"Orchard harvest calendar","spaceId":"b","lastUsed":NOW},
        "t-b":{"url":"https://example.test/two","title":"Orchard harvest checklist","spaceId":"b","lastUsed":NOW-1.0},
        "t-c":{"url":"https://example.test/three","title":"Bike shop","spaceId":"b","lastUsed":NOW-2.0}
    })
}

#[test]
fn only_recent_distinct_web_titles_in_this_space() {
    let mut data = sample();
    data["t-z"] = json!({"url":"https://example.test/two#duplicate","title":"Older","spaceId":"b","lastUsed":NOW-3.0});
    data["t-d"] = json!({"url":"https://example.test/four","title":"Elsewhere","spaceId":"a","lastUsed":NOW});
    data["t-e"] = json!({"url":"https://example.test/five","title":"Expired","spaceId":"b","lastUsed":NOW-super::super::schedule::WINDOW_MAX-1.0});
    data["t-f"] =
        json!({"url":"https://www.google.com/search?q=private","title":"Search","spaceId":"b","lastUsed":NOW});
    data["t-g"] = json!({"url":"file:///local","title":"File","spaceId":"b","lastUsed":NOW});
    data["t-h"] = json!({"url":"https://example.test/app","target":{"kind":"margin","page":"settings"},"title":"App","spaceId":"b","lastUsed":NOW});
    let state = library(data);
    ai::schema::strict_ok(&ask(&recent(&state, "b", NOW)).schema).unwrap();
    let plan = preview(&state, 1, NOW, "b", "", None);
    assert_eq!(plan["call"]["kind"], "on-device");
    assert_eq!(
        serde_json::from_str::<Value>(plan["call"]["prompt"].as_str().unwrap()).unwrap(),
        json!([
            {"number":1,"title":"Orchard harvest calendar"},{"number":2,"title":"Orchard harvest checklist"},{"number":3,"title":"Bike shop"}
        ])
    );
    assert_eq!(preview(&state, 1, NOW, "a", "", None)["mode"], "changed");
}

#[test]
fn no_request_for_one_or_no_tabs_and_at_most_ten() {
    let mut data = json!({});
    assert_eq!(preview(&library(data.clone()), 1, NOW, "b", "", None)["mode"], "empty");
    data["t-a"] = sample()["t-a"].clone();
    assert_eq!(preview(&library(data.clone()), 1, NOW, "b", "", None)["mode"], "single");
    for i in 0..15 {
        data[format!("t-{i}")] =
            json!({"url":format!("https://example.test/{i}"),"title":"Page","spaceId":"b","lastUsed":NOW-10.0});
    }
    assert_eq!(recent(&library(data), "b", NOW).len(), LIMIT);
}

#[test]
fn each_source_once_and_only_the_original_titles() {
    let state = library(sample());
    let plan = preview(&state, 1, NOW, "b", "", None);
    let done = |groups: Value| {
        let reply = json!({"kind":"on-device","text":json!({"groups":groups}).to_string()});
        preview(&state, 1, NOW, "b", plan["stamp"].as_str().unwrap(), Some(&reply))
    };
    let result = done(json!([{"topic":"Orchard harvest","sources":[1,2]},{"topic":"Bike","sources":[2,3]}]));
    assert_eq!(result["mode"], "grouped");
    assert_eq!(result["groups"][0]["topic"], "Orchard harvest");
    assert_eq!(result["groups"][0]["tabs"][0], json!({"id":"t-a","title":"Orchard harvest calendar"}));
    assert_eq!(result["groups"][1]["tabs"], json!([{"id":"t-c","title":"Bike shop"}]));
    for sources in [json!([1, 1]), json!([1]), json!([0, 1]), json!([1, 4]), json!([1, "2"])] {
        let fallback = done(json!([{"topic":"Orchard","sources":sources}]));
        assert_eq!(fallback["groups"][0]["tabs"].as_array().unwrap().len(), 3);
    }
    // The on-device model can echo one singleton per title. Keep those in recency order.
    let echoed = done(
        json!([{"topic":"Orchard harvest calendar","sources":[1]}, {"topic":"Orchard harvest checklist","sources":[2]}]),
    );
    assert_eq!(echoed["mode"], "recent");
    assert_eq!(echoed["groups"][0]["tabs"][2]["id"], "t-c");
    assert_eq!(done(json!([{"topic":"Invented","sources":[1,2]}]))["mode"], "recent");
    assert_eq!(done(json!([{"topic":"Bike","sources":[1,2]}]))["mode"], "recent");
    assert_eq!(done(json!([{"topic":"Orchard","sources":[1,2],"url":"https://wrong.test"}]))["mode"], "failed");
}

#[test]
fn navigation_while_waiting_discards_the_answer() {
    let mut data = sample();
    let plan = preview(&library(data.clone()), 1, NOW, "b", "", None);
    let stamp = plan["stamp"].as_str().unwrap();
    let failed = json!({"kind":"failed","why":"timeout"});
    assert_eq!(preview(&library(data.clone()), 1, NOW, "b", stamp, Some(&failed))["mode"], "failed");
    data["t-a"]["url"] = json!("https://other.test/");
    assert_eq!(preview(&library(data), 1, NOW, "b", stamp, Some(&failed)), json!({"mode":"changed"}));
}

const HOUR: f64 = 3_600_000.;

fn visit(store: &mut history::HistoryStore, url: &str, title: &str, space: &str, at: f64) {
    store.seen(
        &history::Seen { url: url.into(), title: title.into(), space: Some(space.into()), item: None, load: true },
        at,
    );
}

#[test]
fn local_brief_counts_only_this_spaces_visits_and_keeps_urls_native() {
    let mut h = history::HistoryStore::in_memory();
    let state = library(sample());
    let url = "https://example.test/one?private=1";
    visit(&mut h, url, "Old", "b", NOW - 73. * HOUR);
    visit(&mut h, url, "Orchard calendar", "b", NOW - 72. * HOUR);
    visit(&mut h, url, "Orchard calendar", "b", NOW - HOUR);
    visit(&mut h, url, "Reload", "b", NOW - HOUR + 100.);
    visit(&mut h, "https://example.test/secret", "Other space", "a", NOW - HOUR);
    visit(&mut h, "https://example.test/secret", "Shared page", "b", NOW);
    visit(&mut h, "https://example.test/else", "Elsewhere", "a", NOW);
    visit(&mut h, "https://example.test/future", "Later", "b", NOW + 1.);
    visit(&mut h, "https://example.test/old", "Stale", "b", NOW - 73. * HOUR);
    visit(&mut h, "https://www.google.com/search?q=no", "Search results", "b", NOW);
    let closed = "https://example.test/closed?token=private";
    visit(&mut h, closed, "Closed page", "b", NOW - HOUR);
    let req = json!({"type":"brief.digest","space":"b","onDevice":false});
    let result = digest(&state, &mut h, 1, NOW, &req);
    assert_eq!(result["mode"], "local");
    let pages = result["groups"][0]["tabs"].as_array().unwrap();
    assert_eq!(pages.len(), 4);
    assert_eq!(pages[0]["title"], "Orchard harvest calendar");
    assert_eq!(pages[0]["visits"], 2);
    assert_eq!(pages[1]["visits"], 0);
    assert_eq!(pages[3]["title"], "Closed page");
    assert_eq!(pages[3]["kept"], false);
    assert!(!result.to_string().contains("private"));
    let open = |i: usize| json!({"type":"brief.source","source":pages[i]["id"],"space":"b"});
    assert_eq!(digest(&state, &mut h, 1, NOW, &open(0)), json!({"tabId":"t-a"}));
    assert_eq!(digest(&state, &mut h, 1, NOW, &open(3))["url"], closed);
    assert_eq!(
        digest(&state, &mut h, 1, NOW, &json!({"type":"brief.source","source":closed,"space":"b"}))["mode"],
        "changed"
    );
    h.clear(None, NOW);
    for i in [0, 3] {
        assert_eq!(digest(&state, &mut h, 1, NOW, &open(i)), json!({"mode":"changed"}));
    }
}

#[test]
fn topics_ranked_by_returns_and_only_grounded_pages_in_each() {
    let state = library(sample());
    let mut h = history::HistoryStore::in_memory();
    let url = "https://example.test/ride";
    visit(&mut h, url, "Bike trip", "b", NOW - 3. * HOUR);
    visit(&mut h, url, "Bike trip", "b", NOW - HOUR);
    let mut req = json!({"type":"brief.digest","space":"b","onDevice":true});
    let plan = digest(&state, &mut h, 1, NOW, &req);
    assert_eq!(plan["call"]["kind"], "on-device");
    let prompt = plan["call"]["prompt"].as_str().unwrap();
    assert!(prompt.contains("Bike trip"));
    assert!(!prompt.contains("example.test") && !prompt.contains("visits") && !prompt.contains("t-a"));
    req["stamp"] = plan["stamp"].clone();
    req["answer"] = json!({"kind":"on-device","text": r#"{"groups":[{"topic":"Orchard harvest","sources":[1,2,3]},{"topic":"Bike","sources":[3,4]}]}"#});
    let result = digest(&state, &mut h, 1, NOW, &req);
    assert_eq!(result["groups"][0]["topic"], "Bike");
    assert_eq!(result["groups"][1]["tabs"].as_array().unwrap().len(), 2);
    h.delete(url, NOW);
    assert_eq!(digest(&state, &mut h, 1, NOW, &req), json!({"mode":"changed"}));
}

#[test]
fn local_brief_caps_the_combined_list_before_asking() {
    let mut h = history::HistoryStore::in_memory();
    for i in 1..=24 {
        visit(&mut h, &format!("https://example.test/item/{i}"), &format!("Page {i}"), "b", NOW - f64::from(i) * HOUR);
    }
    let state = library(sample());
    let pages = activity(&state, &mut h, "b", NOW);
    assert_eq!(pages.len(), LIMIT);
    assert_eq!(pages.last().unwrap().title, "Page 7");
    let wrong = json!({"type":"brief.digest","space":"a","onDevice":true});
    assert_eq!(digest(&state, &mut h, 1, NOW, &wrong), json!({"mode":"changed"}));
}
