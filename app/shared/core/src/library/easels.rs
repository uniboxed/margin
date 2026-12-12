//! Local boards. Only an explicit read returns a drawing. No board data travels with a tab snapshot.
use super::{BTreeSet, Change, Library, Outcome, Performed, Value};
use serde_json::json;

const COLLECTION: &str = "easels";
const LIMIT: usize = 128;

fn response(result: Value) -> Performed {
    Performed {
        outcome: Outcome { ok: true, result, changes: vec![], requests: vec![], error: None },
        changed: BTreeSet::new(),
    }
}

fn valid_card(card: &Value) -> bool {
    let number = |v: &Value| v.as_f64().is_some_and(|n| n.abs() <= 100_000.0);
    if !number(&card["x"]) || !number(&card["y"]) || !card["color"].as_u64().is_some_and(|c| c < 5) {
        return false;
    }
    match card["kind"].as_str() {
        Some("image") => {
            let side = |k: &str| card[k].as_u64().is_some_and(|n| (1..=1280).contains(&n));
            side("w")
                && side("h")
                && card["src"].as_str().is_some_and(|s| {
                    s.strip_prefix("data:image/jpeg;base64,").is_some_and(|data| {
                        data.len() <= 2_000_000
                            && data.starts_with("/9j/")
                            && data.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
                    })
                })
        }
        Some("ink") => card["points"]
            .as_array()
            .is_some_and(|p| (4..=4096).contains(&p.len()) && p.len() % 2 == 0 && p.iter().all(number)),
        Some("note" | "link") => card["text"].as_str().is_some_and(|v| v.chars().count() <= 4096),
        _ => false,
    }
}

impl Library {
    pub(super) fn easel(&self, action: &str, payload: &Value) -> Performed {
        if action == "easel.list" {
            let mut rows: Vec<_> = self
                .live(COLLECTION)
                .into_iter()
                .map(|(id, b)| {
                    json!({"id": id, "title": b["title"], "revision": b["revision"], "updated": b["updated"],
                    "count": b["cards"].as_array().map_or(0, Vec::len)})
                })
                .collect();
            rows.sort_by(|a, b| {
                b["updated"].as_f64().partial_cmp(&a["updated"].as_f64()).unwrap_or(std::cmp::Ordering::Equal)
            });
            return response(Value::Array(rows));
        }
        let invalid = || response(json!({"error":"invalid"}));
        let Some(id) = payload["id"]
            .as_str()
            .filter(|id| (8..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
        else {
            return invalid();
        };
        let old = self.item(COLLECTION, id);
        if action == "easel.read" {
            return response(old.unwrap_or(Value::Null));
        }
        // A late save can't replace a newer edit in another window, or resurrect a deleted board.
        let revision = old.as_ref().and_then(|b| b["revision"].as_u64()).unwrap_or(0);
        if payload["revision"].as_u64() != Some(revision) || (old.is_none() && self.item_time(COLLECTION, id).is_some())
        {
            return response(json!({"error":"conflict"}));
        }
        let change = if action == "easel.delete" {
            if old.is_none() {
                return invalid();
            }
            Change::Deleted { collection: COLLECTION, id: id.into() }
        } else {
            if old.is_none() && self.live(COLLECTION).len() >= LIMIT {
                return response(json!({"error":"full"}));
            }
            let Some(title) = payload["title"].as_str().filter(|t| t.chars().count() <= 100) else { return invalid() };
            let Some(cards) = payload["cards"].as_array() else { return invalid() };
            if cards.len() > 200 || payload.to_string().len() > 4 * 1024 * 1024 || !cards.iter().all(valid_card) {
                return invalid();
            }
            let value =
                json!({"id": id, "revision": revision + 1, "updated": self.host.now(), "title": title, "cards": cards});
            Change::Set { collection: COLLECTION, id: id.into(), value }
        };
        let changes = vec![change];
        let changed = self.commit(&changes);
        if !changed.contains(COLLECTION) {
            return response(json!({"error":"save"}));
        }
        let mut out = response(json!({"revision": revision + 1}));
        out.changed = changed;
        out.outcome.changes = changes;
        out
    }
}
