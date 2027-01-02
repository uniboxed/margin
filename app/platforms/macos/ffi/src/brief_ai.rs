//! The Brief's AI (margin-core's `brief::ai`) for the Mac app's Swift (BriefAI.swift): one object for the app's run,
//! holding the settings' store (`brief/ai.json` under the app's data folder). The core makes each call and reads each
//! answer; Swift only sends (URLSession with the key from the Keychain, a CLI run, the on-device model). A key never
//! crosses here. One JSON call; nothing panics on what it's given: a bad request is `{"error": …}`.
//!
//! Calls (`type`):
//! - `backends` → `{ backends: [{ id, label, key, needsModel, small, large }] }` (`key`: the Keychain account, or null;
//!   `small`/`large`: the default models, or null)
//! - `settings` → `{ small, large }` (each `{ backend, model?, port? }` or null)
//! - `set` { tier, choice } → `{ ok, settings }` or `{ ok: false, message }` (`choice` null: none)
//! - `test.call` { tier, choice? } → `{ ok, call }` (Settings' Test, for `choice` as given, or the tier's kept one)
//! - `test.read` { tier, choice?, answer } → `{ ok, value }` or `{ ok: false, trouble, message, again }`

use std::path::PathBuf;

use margin_core::brief::ai::{self, AiError, AiStore, Answer, Backend, Choice, Tier, Trouble};
use margin_core::json;
use serde_json::{Value, json};

use crate::data::{answer, text};

pub struct MarginBriefAi {
    store: AiStore,
}

fn refused(message: &str) -> Value {
    json!({ "ok": false, "message": message })
}

impl MarginBriefAi {
    /// The choice a call names (`choice`, as Settings has it before it's kept), else the tier's kept one.
    fn choice(&mut self, o: &json::Object, tier: Tier) -> Result<Choice, AiError> {
        match o.get("choice") {
            Some(v) if v.is_object() => {
                Choice::of_json(v).map_err(|why| AiError::new(Trouble::NotSetUp, capitalized(&why)))
            }
            _ => self
                .store
                .settings()
                .get(tier)
                .cloned()
                .ok_or_else(|| AiError::new(Trouble::NotSetUp, "Choose where the Brief's answers come from.")),
        }
    }

    fn call(&mut self, o: &json::Object) -> Value {
        let kind = json::string(o.get("type")).unwrap_or("");
        let tier = json::string(o.get("tier")).and_then(Tier::of);
        match kind {
            "backends" => json!({
                "backends": Backend::ALL.iter().map(|&b| json!({
                    "id": b.name(),
                    "label": b.label(),
                    "key": b.key_account(),
                    "needsModel": b.needs_model(),
                    "small": b.default_model(Tier::Small),
                    "large": b.default_model(Tier::Large),
                })).collect::<Vec<_>>(),
            }),
            "settings" => self.store.settings().json(),
            "morning.due" => {
                use margin_core::brief::schedule::{Due, Power, Runs, due, local_day};
                let Some(now) = o.get("at").and_then(Value::as_f64) else { return refused("Missing time.") };
                let offset = o.get("offset").and_then(Value::as_i64).unwrap_or_default() as i32;
                let power = o.get("battery").and_then(Value::as_f64).map_or(Power::Unknown, Power::Battery);
                let done = o.get("done").and_then(Value::as_f64);
                let runs = Runs {
                    started: o.get("started").and_then(Value::as_f64),
                    done,
                    morning_day: done.map(|t| local_day(t, offset)),
                    running: false,
                };
                json!({"due":matches!(due(&runs, now, offset, power, false), Due::Run { .. })})
            }
            "set" => {
                let Some(tier) = tier else { return json!({ "error": "bad request: no tier" }) };
                let choice = match o.get("choice") {
                    None | Some(Value::Null) => None,
                    Some(v) => match Choice::of_json(v) {
                        Ok(c) => Some(c),
                        Err(why) => return refused(&capitalized(&why)),
                    },
                };
                if self.store.set(tier, choice).is_err() {
                    return refused(
                        "Margin couldn’t save your Brief settings. Check that Margin can write to its data folder.",
                    );
                }
                json!({ "ok": true, "settings": self.store.settings().json() })
            }
            "test.call" | "test.read" => {
                let Some(tier) = tier else { return json!({ "error": "bad request: no tier" }) };
                let choice = match self.choice(o, tier) {
                    Ok(c) => c,
                    Err(e) => return e.to_json(),
                };
                if kind == "test.call" {
                    return match ai::call(&choice, tier, &ai::test_ask()) {
                        Ok(c) => json!({ "ok": true, "call": c.to_json() }),
                        Err(e) => e.to_json(),
                    };
                }
                let Some(answer) = o.get("answer").and_then(Answer::of_json) else {
                    return json!({ "error": "bad request: no answer" });
                };
                match ai::read_test(&choice, &answer) {
                    Ok(v) => json!({ "ok": true, "value": v }),
                    Err(e) => e.to_json(),
                }
            }
            other => json!({ "error": format!("bad request: no call {other:?}") }),
        }
    }
}

fn capitalized(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(f) => format!("{}{}.", f.to_uppercase(), c.as_str()),
        None => String::new(),
    }
}

/// The object for this run. `root`: the app's data folder (`~/Library/Application Support/Margin/data/app`).
///
/// # Safety
/// `root` points to `root_len` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_brief_ai_new(root: *const u8, root_len: usize) -> *mut MarginBriefAi {
    let Some(root) = text(root, root_len).filter(|t| !t.is_empty()).map(PathBuf::from) else {
        return std::ptr::null_mut();
    };
    Box::into_raw(Box::new(MarginBriefAi { store: AiStore::beside(&root) }))
}

/// # Safety
/// `client` from [`margin_brief_ai_new`], not freed yet (or null).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_brief_ai_free(client: *mut MarginBriefAi) {
    if !client.is_null() {
        // SAFETY: made by Box::into_raw in margin_brief_ai_new and not freed (the caller's contract).
        drop(unsafe { Box::from_raw(client) });
    }
}

/// One call → its answer (UTF-8 JSON, freed with `margin_buffer_free`).
///
/// # Safety
/// `client` from [`margin_brief_ai_new`], not freed; `request` points to `len` readable bytes; one call at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_brief_ai_call(
    client: *mut MarginBriefAi,
    request: *const u8,
    len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    // SAFETY: from margin_brief_ai_new and not freed (the caller's contract); one call at a time.
    let Some(c) = (!client.is_null()).then(|| unsafe { &mut *client }) else {
        return answer(&json!({ "error": "no brief AI object" }), out_len);
    };
    let Some(req) = text(request, len).and_then(|t| serde_json::from_str::<Value>(t).ok()) else {
        return answer(&json!({ "error": "bad request: not JSON" }), out_len);
    };
    let Some(o) = req.as_object() else { return answer(&json!({ "error": "bad request: not an object" }), out_len) };
    answer(&c.call(o), out_len)
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;

    fn ask(c: &mut MarginBriefAi, v: Value) -> Value {
        c.call(v.as_object().unwrap())
    }

    #[test]
    fn settings_kept_and_the_test_made_and_read() {
        let dir = tempfile::tempdir().unwrap();
        let mut c = MarginBriefAi { store: AiStore::beside(dir.path()) };
        let backends = ask(&mut c, json!({ "type": "backends" }));
        assert_eq!(backends["backends"].as_array().unwrap().len(), Backend::ALL.len());
        assert_eq!(backends["backends"][2]["key"], "anthropic");
        assert_eq!(ask(&mut c, json!({ "type": "settings" })), json!({ "small": null, "large": null }));

        let e = ask(&mut c, json!({ "type": "test.call", "tier": "small" }));
        assert_eq!(
            (e["trouble"].as_str(), e["message"].as_str()),
            (Some("not-set-up"), Some("Choose where the Brief's answers come from."))
        );
        assert_eq!(
            ask(&mut c, json!({ "type": "set", "tier": "small", "choice": { "backend": "local" } }))["message"],
            "Name the model to use."
        );
        let set = ask(&mut c, json!({ "type": "set", "tier": "small", "choice": { "backend": "codex" } }));
        assert_eq!(set["settings"]["small"], json!({ "backend": "codex" }));

        let made = ask(&mut c, json!({ "type": "test.call", "tier": "small" }));
        assert_eq!(made["call"]["program"], "codex");
        // A choice not kept yet is tested as given.
        let made = ask(&mut c, json!({ "type": "test.call", "tier": "large", "choice": { "backend": "anthropic" } }));
        assert_eq!(made["call"]["key"], "anthropic");

        let b64 = |s: &str| base64::engine::general_purpose::STANDARD.encode(s);
        let good = json!({ "kind": "cli", "exit": 0, "stdout": "", "output": b64(r#"{"ok":true,"word":"ready"}"#) });
        let read = ask(&mut c, json!({ "type": "test.read", "tier": "small", "answer": good }));
        assert_eq!(read, json!({ "ok": true, "value": { "ok": true, "word": "ready" } }));
        let bad = json!({ "kind": "failed", "why": "not-installed", "detail": "" });
        let read = ask(&mut c, json!({ "type": "test.read", "tier": "small", "answer": bad }));
        assert_eq!(read["trouble"], "not-installed");
        assert!(ask(&mut c, json!({ "type": "test.read", "tier": "small" }))["error"].is_string());
        assert!(ask(&mut c, json!({ "type": "nope" }))["error"].is_string());
        assert!(dir.path().join(ai::FILE).exists());
    }
}
