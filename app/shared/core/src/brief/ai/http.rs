//! The API backends' requests and answers (each provider's documented shape, 2026-12): Anthropic's Messages API with
//! `output_config.format`, OpenAI's Responses API with a strict `json_schema` (`store: false`: nothing kept there),
//! Gemini's `generateContent` with `responseFormat`, and the OpenAI-shaped Chat Completions of OpenRouter and of a
//! local server (Ollama, LM Studio) with `response_format`. The key is never here: the request names the Keychain
//! account and the header, and the platform puts it in.

use serde_json::{Value, json};

use super::{AiError, Ask, Backend, Call, Text, Trouble, their_words};
use crate::data::theme_store::Request;
use crate::json;

/// Anthropic's API version (its `anthropic-version` header).
pub const ANTHROPIC_VERSION: &str = "2026-10-21";

/// The schema's name where a provider asks for one.
const SCHEMA_NAME: &str = "margin_answer";

fn post(url: String, body: &Value) -> Request {
    Request {
        method: "POST",
        url,
        headers: vec![("Content-Type".into(), "application/json".into())],
        body: body.to_string().into_bytes(),
    }
}

/// Gemini's model ids go in the address: letters, digits, `.` and `-` only (a `models/` prefix taken off).
fn google_model(m: &str) -> Option<&str> {
    let m = m.strip_prefix("models/").unwrap_or(m);
    (!m.is_empty() && m.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-'))
        .then_some(m)
}

/// The request for `ask` on an API backend (`port`: a local server's).
pub fn request(backend: Backend, model: &str, port: u16, ask: &Ask, timeout_s: u32) -> Result<Call, AiError> {
    let schema = super::schema::sendable(&ask.schema);
    let chat = |url: String, model: &str| {
        post(
            url,
            &json!({
                "model": model,
                "messages": [
                    { "role": "system", "content": ask.system },
                    { "role": "user", "content": ask.prompt },
                ],
                "response_format": {
                    "type": "json_schema",
                    "json_schema": { "name": SCHEMA_NAME, "strict": true, "schema": schema },
                },
                "max_tokens": ask.max_tokens,
                "stream": false,
            }),
        )
    };
    let (request, header, prefix) = match backend {
        Backend::Anthropic => {
            let mut r = post(
                "https://api.anthropic.com/v1/messages".into(),
                &json!({
                    "model": model,
                    "max_tokens": ask.max_tokens,
                    "system": ask.system,
                    "messages": [{ "role": "user", "content": ask.prompt }],
                    "output_config": { "format": { "type": "json_schema", "schema": schema } },
                }),
            );
            r.headers.push(("anthropic-version".into(), ANTHROPIC_VERSION.into()));
            (r, "x-api-key", "")
        }
        Backend::OpenAi => (
            post(
                "https://api.openai.com/v1/responses".into(),
                &json!({
                    "model": model,
                    "instructions": ask.system,
                    "input": ask.prompt,
                    "text": { "format": { "type": "json_schema", "name": SCHEMA_NAME, "schema": schema, "strict": true } },
                    "max_output_tokens": ask.max_tokens,
                    "store": false,
                }),
            ),
            "Authorization",
            "Bearer ",
        ),
        Backend::Google => {
            let Some(m) = google_model(model) else {
                return Err(AiError::new(Trouble::NotSetUp, "That isn't a Gemini model's name."));
            };
            (
                post(
                    format!("https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent"),
                    &json!({
                        "systemInstruction": { "parts": [{ "text": ask.system }] },
                        "contents": [{ "role": "user", "parts": [{ "text": ask.prompt }] }],
                        "generationConfig": {
                            "responseFormat": { "text": { "mimeType": "APPLICATION_JSON", "schema": schema } },
                            "maxOutputTokens": ask.max_tokens,
                        },
                    }),
                ),
                "x-goog-api-key",
                "",
            )
        }
        Backend::OpenRouter => {
            (chat("https://openrouter.ai/api/v1/chat/completions".into(), model), "Authorization", "Bearer ")
        }
        Backend::Local => {
            // This machine only, by its loopback address: never a name, never another host.
            let r = chat(format!("http://127.0.0.1:{port}/v1/chat/completions"), model);
            return Ok(Call::Http { request: r, key: None, auth_header: "", auth_prefix: "", timeout_s });
        }
        other => return Err(AiError::new(Trouble::Other, format!("{} isn't an API.", other.label()))),
    };
    Ok(Call::Http { request, key: backend.key_account(), auth_header: header, auth_prefix: prefix, timeout_s })
}

/// The provider's own error message, where its body has one (`error.message`, or `error` as a string).
fn their_message(v: Option<&Value>) -> Option<String> {
    let v = v?;
    let m = json::string(v.pointer("/error/message"))
        .or_else(|| json::string(v.get("error")))
        .or_else(|| json::string(v.get("message")))?;
    let w = their_words(m);
    (!w.is_empty()).then_some(w)
}

/// What a status that isn't a 2xx means.
fn status_error(b: Backend, status: u16, v: Option<&Value>) -> AiError {
    let label = b.label();
    let theirs = their_message(v);
    let with = |s: String| match &theirs {
        Some(t) => format!("{s} ({t})"),
        None => s,
    };
    match status {
        400 if theirs.as_deref().is_some_and(|t| t.to_lowercase().contains("model")) => {
            AiError::new(Trouble::NoModel, with(format!("{label} didn't take that model.")))
        }
        401 | 403 => AiError::new(Trouble::SignIn, with(format!("{label} didn't accept the key."))),
        404 => AiError::new(Trouble::NoModel, with(format!("{label} has no such model."))),
        408 | 504 => AiError::new(Trouble::Timeout, with(format!("{label} took too long to answer."))),
        429 => AiError::new(Trouble::RateLimited, with(format!("{label} says to slow down: try again later."))),
        500..=599 => AiError::new(Trouble::Unavailable, with(format!("{label} isn't working right now."))),
        _ => AiError::new(Trouble::Other, with(format!("{label} refused the request ({status})."))),
    }
}

/// The answer's text from a provider's body, or what went wrong.
pub fn answer_text(b: Backend, status: u16, body: &[u8]) -> Result<Text, AiError> {
    let v: Option<Value> = serde_json::from_slice(body).ok();
    if !(200..300).contains(&status) {
        return Err(status_error(b, status, v.as_ref()));
    }
    let label = b.label();
    let v =
        v.ok_or_else(|| AiError::new(Trouble::Other, format!("{label} answered with something Margin doesn't read.")))?;
    let refused = || AiError::new(Trouble::Refused, format!("{label} declined to answer this."));
    let too_long = || AiError::new(Trouble::TooLong, format!("{label}'s answer ran past its length."));
    let text = match b {
        Backend::Anthropic => {
            match json::string(v.get("stop_reason")) {
                Some("refusal") => return Err(refused()),
                Some("max_tokens") => return Err(too_long()),
                // (The newest models: the answer never matched the schema; asking again can work.)
                Some("schema_enforcement_failed") => {
                    return Err(AiError::new(
                        Trouble::Shape,
                        format!("{label} couldn't answer in the shape asked for."),
                    ));
                }
                _ => {}
            }
            texts(v.get("content"), |c| json::string(c.get("type")) == Some("text"), "text")
        }
        Backend::OpenAi => {
            if json::string(v.get("status")) == Some("incomplete") {
                return Err(match json::string(v.pointer("/incomplete_details/reason")) {
                    Some("content_filter") => refused(),
                    _ => too_long(),
                });
            }
            let parts: Vec<&Value> = json::array(v.get("output"))
                .into_iter()
                .flatten()
                .filter(|o| json::string(o.get("type")) == Some("message"))
                .flat_map(|o| json::array(o.get("content")).into_iter().flatten())
                .collect();
            if parts.iter().any(|p| json::string(p.get("type")) == Some("refusal")) {
                return Err(refused());
            }
            parts
                .iter()
                .filter(|p| json::string(p.get("type")) == Some("output_text"))
                .filter_map(|p| json::string(p.get("text")))
                .collect()
        }
        Backend::Google => {
            if v.pointer("/promptFeedback/blockReason").is_some() {
                return Err(refused());
            }
            let first = v.pointer("/candidates/0");
            match first.and_then(|c| json::string(c.get("finishReason"))) {
                Some("MAX_TOKENS") => return Err(too_long()),
                Some("SAFETY" | "PROHIBITED_CONTENT" | "BLOCKLIST" | "SPII" | "RECITATION") => return Err(refused()),
                _ => {}
            }
            texts(
                first.and_then(|c| c.pointer("/content/parts")),
                |p| json::boolean(p.get("thought")) != Some(true),
                "text",
            )
        }
        Backend::OpenRouter | Backend::Local => {
            let choice = v.pointer("/choices/0");
            match choice.and_then(|c| json::string(c.get("finish_reason"))) {
                Some("length") => return Err(too_long()),
                Some("content_filter") => return Err(refused()),
                _ => {}
            }
            let message = choice.and_then(|c| c.get("message"));
            if message.and_then(|m| json::string(m.get("refusal"))).is_some_and(|r| !r.is_empty()) {
                return Err(refused());
            }
            message.and_then(|m| json::string(m.get("content"))).unwrap_or("").to_string()
        }
        other => return Err(AiError::new(Trouble::Other, format!("{} isn't an API.", other.label()))),
    };
    if text.trim().is_empty() {
        return Err(AiError::new(Trouble::NotJson, format!("{label} gave an empty answer.")));
    }
    Ok(Text::Plain(text))
}

/// The `field` of each part that `keep` keeps, joined.
fn texts(parts: Option<&Value>, keep: impl Fn(&Value) -> bool, field: &str) -> String {
    json::array(parts).into_iter().flatten().filter(|p| keep(p)).filter_map(|p| json::string(p.get(field))).collect()
}

#[cfg(test)]
#[path = "http_tests.rs"]
mod tests;
