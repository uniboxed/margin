//! A backend for tests: canned replies by question, wrapped the way each real backend answers, so every test of a
//! later stage also runs the real request builder ([`super::call`]) and the real reader ([`super::read`]).

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::{AiError, Answer, Ask, Backend, Choice, Tier, call, read};

/// What the fake says to one question.
#[derive(Clone, Debug)]
pub(crate) enum Reply {
    /// This JSON, as the backend's answer text.
    Json(Value),
    /// This text, as is (not JSON, or JSON of the wrong shape).
    Text(String),
    /// This answer whole (a status, an exit, a failure).
    Raw(Answer),
}

#[derive(Debug)]
pub(crate) struct Fake {
    pub(crate) choice: Choice,
    replies: BTreeMap<String, Vec<Reply>>,
    /// The questions asked, in order (name, tier).
    pub(crate) asked: Vec<(String, Tier)>,
}

impl Fake {
    pub(crate) fn new(backend: Backend) -> Fake {
        let mut choice = Choice::new(backend);
        if backend.needs_model() {
            choice.model = "test-model".into();
        }
        Fake { choice, replies: BTreeMap::new(), asked: Vec::new() }
    }

    /// The replies to `name`, one per asking, the last kept for any after.
    pub(crate) fn on(mut self, name: &str, replies: Vec<Reply>) -> Fake {
        self.replies.insert(name.to_string(), replies);
        self
    }

    pub(crate) fn ask(&mut self, tier: Tier, ask: &Ask) -> Result<Value, AiError> {
        call(&self.choice, tier, ask)?;
        self.asked.push((ask.name.clone(), tier));
        let list = self.replies.get_mut(&ask.name).unwrap_or_else(|| panic!("the fake has no reply to {:?}", ask.name));
        let reply = if list.len() > 1 { list.remove(0) } else { list[0].clone() };
        let answer = match reply {
            Reply::Json(v) => wrapped(self.choice.backend, &v.to_string()),
            Reply::Text(t) => wrapped(self.choice.backend, &t),
            Reply::Raw(a) => a,
        };
        read(&self.choice, ask, &answer)
    }
}

/// `text` as `backend` sends a good answer.
pub(crate) fn wrapped(backend: Backend, text: &str) -> Answer {
    let http = |v: Value| Answer::Http { status: 200, body: v.to_string().into_bytes() };
    match backend {
        Backend::Anthropic => http(json!({
            "type": "message", "role": "assistant", "stop_reason": "end_turn",
            "content": [{ "type": "thinking", "thinking": "" }, { "type": "text", "text": text }],
        })),
        Backend::OpenAi => http(json!({
            "status": "completed",
            "output": [
                { "type": "reasoning", "summary": [] },
                { "type": "message", "content": [{ "type": "output_text", "text": text }] },
            ],
        })),
        Backend::Google => http(json!({
            "candidates": [{ "finishReason": "STOP", "content": { "parts": [{ "text": "plan", "thought": true }, { "text": text }] } }],
        })),
        Backend::OpenRouter | Backend::Local => http(json!({
            "choices": [{ "finish_reason": "stop", "message": { "role": "assistant", "content": text, "refusal": null } }],
        })),
        Backend::ClaudeCode => {
            let structured = serde_json::from_str::<Value>(text).ok().filter(Value::is_object);
            let mut v = json!({ "type": "result", "subtype": "success", "is_error": false, "result": text });
            if let Some(s) = structured {
                v["structured_output"] = s;
            }
            Answer::Cli { exit: 0, stdout: v.to_string().into_bytes(), stderr: Vec::new(), output: None }
        }
        Backend::Codex => Answer::Cli {
            exit: 0,
            stdout: text.as_bytes().to_vec(),
            stderr: b"user\nthe material\ncodex\n".to_vec(),
            output: Some(text.as_bytes().to_vec()),
        },
        Backend::OnDevice => Answer::OnDevice { text: text.to_string() },
    }
}
