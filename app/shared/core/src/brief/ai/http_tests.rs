// http.rs: each provider's request (address, headers, body, the key named, never held) and each one's answers: the
// text, a refusal, a cut-off, a provider's error in its own words with keys cut out.

use serde_json::json;

use super::*;
use crate::brief::ai::{Answer, Choice, LOCAL_PORT, read, test_ask};

fn sent(b: Backend, model: &str) -> (Request, Option<&'static str>, &'static str, &'static str, Value) {
    match request(b, model, LOCAL_PORT, &test_ask(), 60).unwrap() {
        Call::Http { request, key, auth_header, auth_prefix, .. } => {
            let body: Value = serde_json::from_slice(&request.body).unwrap();
            (request, key, auth_header, auth_prefix, body)
        }
        other => panic!("not an HTTP call: {other:?}"),
    }
}

fn header<'a>(r: &'a Request, name: &str) -> Option<&'a str> {
    r.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}

#[test]
fn anthropic() {
    let (r, key, h, p, body) = sent(Backend::Anthropic, "claude-haiku-5-5");
    assert_eq!((r.method, r.url.as_str()), ("POST", "https://api.anthropic.com/v1/messages"));
    assert_eq!((key, h, p), (Some("anthropic"), "x-api-key", ""));
    assert_eq!(header(&r, "anthropic-version"), Some(ANTHROPIC_VERSION));
    assert_eq!(body["model"], "claude-haiku-5-5");
    assert_eq!(body["output_config"]["format"]["type"], "json_schema");
    assert!(!body["output_config"]["format"]["schema"].to_string().contains("maxLength"));
    assert_eq!(body["messages"][0]["role"], "user");
    for gone in ["temperature", "top_p", "top_k", "thinking"] {
        assert!(body.get(gone).is_none(), "{gone} is refused by the API version");
    }
}

#[test]
fn openai_keeps_nothing_there() {
    let (r, key, h, p, body) = sent(Backend::OpenAi, "gpt-6-luna");
    assert_eq!(r.url, "https://api.openai.com/v1/responses");
    assert_eq!((key, h, p), (Some("openai"), "Authorization", "Bearer "));
    assert_eq!(body["store"], json!(false));
    assert_eq!(body["text"]["format"]["strict"], json!(true));
    assert_eq!(body["text"]["format"]["type"], "json_schema");
    assert!(body["instructions"].as_str().unwrap().contains("JSON"));
}

#[test]
fn google_model_in_the_address_checked() {
    let (r, key, h, _, body) = sent(Backend::Google, "models/gemini-3.5-flash-lite");
    assert_eq!(r.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
    assert_eq!((key, h), (Some("google"), "x-goog-api-key"));
    assert_eq!(body["generationConfig"]["responseFormat"]["text"]["mimeType"], "APPLICATION_JSON");
    assert!(body["systemInstruction"]["parts"][0]["text"].is_string());
    for bad in ["gemini/../../x", "Gemini", "a?b", ""] {
        assert!(request(Backend::Google, bad, LOCAL_PORT, &test_ask(), 60).is_err(), "{bad}");
    }
}

#[test]
fn openrouter_and_a_local_server() {
    let (r, key, _, p, body) = sent(Backend::OpenRouter, "anthropic/claude-haiku-5-5");
    assert_eq!(r.url, "https://openrouter.ai/api/v1/chat/completions");
    assert_eq!((key, p), (Some("openrouter"), "Bearer "));
    assert_eq!(body["response_format"]["json_schema"]["strict"], json!(true));
    assert_eq!(body["messages"][0]["role"], "system");
    let Call::Http { request, key, .. } = request(Backend::Local, "llama3.3:70b", 1234, &test_ask(), 60).unwrap()
    else {
        panic!("not an HTTP call")
    };
    assert_eq!(request.url, "http://127.0.0.1:1234/v1/chat/completions");
    assert_eq!(key, None, "no key for this machine's own server");
}

fn body(v: Value) -> Vec<u8> {
    v.to_string().into_bytes()
}

#[test]
fn answers_read_per_provider() {
    let text = r#"{"ok":true,"word":"ready"}"#;
    let cases = [
        (Backend::Anthropic, json!({ "stop_reason": "end_turn", "content": [{ "type": "text", "text": text }] })),
        (
            Backend::OpenAi,
            json!({ "status": "completed", "output": [{ "type": "message", "content": [{ "type": "output_text", "text": text }] }] }),
        ),
        (
            Backend::Google,
            json!({ "candidates": [{ "finishReason": "STOP", "content": { "parts": [{ "text": text }] } }] }),
        ),
        (Backend::Local, json!({ "choices": [{ "finish_reason": "stop", "message": { "content": text } }] })),
    ];
    for (b, v) in cases {
        let mut choice = Choice::new(b);
        choice.model = "m".into();
        let got = read(&choice, &test_ask(), &Answer::Http { status: 200, body: body(v) });
        assert_eq!(got, Ok(json!({ "ok": true, "word": "ready" })), "{b:?}");
    }
}

#[test]
fn refusals_and_cut_offs() {
    let refused = [
        (Backend::Anthropic, json!({ "stop_reason": "refusal", "content": [] })),
        (
            Backend::OpenAi,
            json!({ "status": "completed", "output": [{ "type": "message", "content": [{ "type": "refusal", "refusal": "no" }] }] }),
        ),
        (Backend::OpenAi, json!({ "status": "incomplete", "incomplete_details": { "reason": "content_filter" } })),
        (Backend::Google, json!({ "promptFeedback": { "blockReason": "SAFETY" } })),
        (Backend::Google, json!({ "candidates": [{ "finishReason": "SAFETY" }] })),
        (
            Backend::OpenRouter,
            json!({ "choices": [{ "finish_reason": "stop", "message": { "content": null, "refusal": "no" } }] }),
        ),
    ];
    for (b, v) in refused {
        assert_eq!(answer_text(b, 200, &body(v)).unwrap_err().trouble, Trouble::Refused, "{b:?}");
    }
    let long = [
        (Backend::Anthropic, json!({ "stop_reason": "max_tokens", "content": [{ "type": "text", "text": "{\"a\"" }] })),
        (Backend::OpenAi, json!({ "status": "incomplete", "incomplete_details": { "reason": "max_output_tokens" } })),
        (Backend::Google, json!({ "candidates": [{ "finishReason": "MAX_TOKENS" }] })),
        (Backend::Local, json!({ "choices": [{ "finish_reason": "length", "message": { "content": "{" } }] })),
    ];
    for (b, v) in long {
        assert_eq!(answer_text(b, 200, &body(v)).unwrap_err().trouble, Trouble::TooLong, "{b:?}");
    }
    let off = json!({ "stop_reason": "schema_enforcement_failed", "content": [{ "type": "text", "text": "{" }] });
    assert_eq!(answer_text(Backend::Anthropic, 200, &body(off)).unwrap_err().trouble, Trouble::Shape);
    let empty = answer_text(Backend::Anthropic, 200, &body(json!({ "stop_reason": "end_turn", "content": [] })));
    assert_eq!(empty.unwrap_err().trouble, Trouble::NotJson);
    assert_eq!(answer_text(Backend::Anthropic, 200, b"<html>").unwrap_err().trouble, Trouble::Other);
}

#[test]
fn errors_in_the_providers_words_keys_cut_out() {
    let e = answer_text(
        Backend::OpenAi,
        401,
        &body(json!({ "error": { "message": "Incorrect API key provided: sk-proj-abc123XYZ. You can find your key at https://platform.openai.com." } })),
    )
    .unwrap_err();
    assert_eq!(e.trouble, Trouble::SignIn);
    assert!(e.message.starts_with("OpenAI API didn't accept the key."), "{}", e.message);
    assert!(!e.message.contains("sk-proj"), "{}", e.message);
    let cases = [
        (404, json!({}), Trouble::NoModel),
        (400, json!({ "error": { "message": "model: not_found_error" } }), Trouble::NoModel),
        (400, json!({ "error": { "message": "bad request" } }), Trouble::Other),
        (429, json!({ "error": "slow down" }), Trouble::RateLimited),
        (
            529,
            json!({ "type": "error", "error": { "type": "overloaded_error", "message": "Overloaded" } }),
            Trouble::Unavailable,
        ),
        (504, json!({}), Trouble::Timeout),
    ];
    for (status, v, want) in cases {
        let e = answer_text(Backend::Anthropic, status, &body(v)).unwrap_err();
        assert_eq!(e.trouble, want, "{status}: {}", e.message);
    }
    let google = answer_text(
        Backend::Google,
        400,
        &body(json!({ "error": { "message": "API key not valid. AIzaSyD-abcdefghijklmnopqrstu" } })),
    );
    assert!(!google.unwrap_err().message.contains("AIza"));
}
