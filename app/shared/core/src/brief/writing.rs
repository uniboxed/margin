//! A short extractive sentence for each checked topic. The second pass has no access to
//! uncited pages, URLs, visit counts or calendar data. Never substitute model text for a link.
use super::*;

fn task(groups: &[Value]) -> Ask {
    let input: Vec<_> = groups
        .iter()
        .enumerate()
        .filter(|(_, g)| g["topic"] != "Other recent pages")
        .map(|(i, g)| {
            let titles: Vec<_> = g["tabs"]
                .as_array()
                .into_iter()
                .flatten()
                .enumerate()
                .map(|(j, t)| json!({"number":j+1,"title":t["title"]}))
                .collect();
            json!({"group":i+1, "topic":g["topic"], "titles":titles})
        })
        .collect();
    Ask {
        name: "local_stories_v1".into(),
        system: include_str!("prompts/local-stories-v1.md").into(),
        prompt: Value::Array(input).to_string(),
        schema: json!({"type":"object","additionalProperties":false,"required":["stories"],
        "properties":{"stories":{"type":"array","maxItems":3,"items":{
            "type":"object","additionalProperties":false,"required":["group","sentence","sources"],
            "properties":{"group":{"type":"integer","minimum":1,"maximum":3},
                "sentence":{"type":"string","maxLength":200},
                "sources":{"type":"array","maxItems":2,"items":{"type":"integer","minimum":1,"maximum":LIMIT}}
            }
        }}}}),
        max_tokens: 400,
    }
}

// Check whole words, so "20" in "2026" or "paid" in "unpaid" cannot support a claim.
fn excerpt(title: &str, part: &str) -> bool {
    !part.is_empty()
        && part.trim() == part
        && part.chars().any(char::is_alphanumeric)
        && part.chars().all(|c| c.is_alphanumeric() || " -’'".contains(c))
        && title.match_indices(part).any(|(i, _)| {
            !title[..i].ends_with(char::is_alphanumeric) && !title[i + part.len()..].starts_with(char::is_alphanumeric)
        })
}

fn checked(group: &Value, story: &Value) -> Option<Value> {
    let topic = group["topic"].as_str()?;
    let [one, two] = story["sources"].as_array()?.as_slice() else { return None };
    if one == two || topic == "Other recent pages" {
        return None;
    }
    let title = |n: &Value| group["tabs"].get(n.as_u64()?.checked_sub(1)? as usize)?["title"].as_str();
    let (first, second) = (title(one)?, title(two)?);
    let line = story["sentence"].as_str()?;
    let body = line.strip_prefix("Recent pages cover ")?.strip_suffix('.')?;
    for (at, _) in body.match_indices(" and ") {
        let (a, b) = (&body[..at], &body[at + 5..]);
        if excerpt(first, a) && excerpt(second, b) && excerpt(a, topic) && !excerpt(first, b) && !excerpt(second, a) {
            return Some(json!({"summary":line,"citations":[one,two]}));
        }
    }
    None
}

pub(super) fn summarize(mut result: Value, stamp: &str, writing: Option<&Value>) -> Value {
    let Some(groups) = result["groups"].as_array_mut() else { return result };
    let ask = task(groups);
    let choice = Choice::new(Backend::OnDevice);
    if writing.is_none()
        && let Ok(call) = ai::call(&choice, Tier::Small, &ask)
    {
        return json!({"call":call.to_json(),"stamp":stamp});
    }
    let Some(value) = writing
        .and_then(Answer::of_json)
        .filter(|a| matches!(a, Answer::OnDevice { .. }))
        .and_then(|a| ai::read(&choice, &ask, &a).ok())
    else {
        return result;
    };
    for story in value["stories"].as_array().into_iter().flatten() {
        if let Some(index) = story["group"].as_u64().and_then(|n| n.checked_sub(1))
            && let Some(group) = groups.get_mut(index as usize)
            && group["summary"].is_null()
            && let Some(text) = checked(group, story)
        {
            group["summary"] = text["summary"].clone();
            group["citations"] = text["citations"].clone();
        }
    }
    result
}

#[test]
fn only_print_checked_sentences() {
    let data = json!({"groups":[{"topic":"Orchard harvest","tabs":[
        {"title":"Orchard harvest calendar","id":"secret"},{"title":"Orchard harvest checklist"}]}]});
    let ask = task(data["groups"].as_array().unwrap());
    ai::schema::strict_ok(&ask.schema).unwrap();
    assert!(!ask.prompt.contains("secret"));
    let line = "Recent pages cover Orchard harvest calendar and checklist.";
    let write = |sentence: &str, sources: Value| {
        let answer = json!({"kind":"on-device","text":json!({"stories":[{"group":1,"sentence":sentence,"sources":sources}]}).to_string()});
        summarize(data.clone(), "stamp", Some(&answer))
    };
    assert_eq!(write(line, json!([1, 2]))["groups"][0]["summary"], line);
    for sources in [json!([1, 1]), json!([1, 3]), json!([2, 1])] {
        assert_eq!(write(line, sources), data);
    }
    assert_eq!(write("Recent pages cover Orchard harvest calendar and plans for 2030.", json!([1, 2])), data);
    assert!(!excerpt("unpaid 2026", "paid"));
    assert!(!excerpt("unpaid 2026", "20"));
}
