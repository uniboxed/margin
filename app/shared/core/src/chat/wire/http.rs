//! An AI asked straight at its maker's address with a key of the person's, or a server on this Mac: the request goes out
//! whole, the words come back in pieces. What was said before goes along each time, as nothing is kept on the other side.
//! The key is never here: the request names where the platform finds it, as the Brief's do (brief/ai/http.rs).

use serde_json::{Value, json};

use super::{Framed, Heard, Launch, Messages, Out, Question, Setup, Trouble, Wire};
use crate::brief::ai::Backend;
use crate::brief::ai::http::ANTHROPIC_VERSION;
use crate::data::theme_store::Request;
use crate::json;

/// An answer's length at most, in the makers' own counting.
const LONGEST: u32 = 4096;
/// No sign of life for so long: over.
const TIMEOUT_S: u32 = 60;

pub struct Http {
    backend: Backend,
    setup: Setup,
    /// What was said, the person's and the AI's in turn.
    said: Vec<(bool, String)>,
    answer: String,
    lines: Messages,
    done: bool,
    status: u16,
    body: String,
}

impl Http {
    pub fn new(backend: Backend, setup: Setup) -> Http {
        Http {
            backend,
            setup,
            said: vec![],
            answer: String::new(),
            lines: Messages::new(Framed::Lines),
            done: true,
            status: 200,
            body: String::new(),
        }
    }

    fn request(&self) -> Option<Value> {
        let (system, model) = (self.setup.system.as_str(), self.setup.model.as_str());
        let turns = |ai: &str| -> Vec<Value> {
            self.said
                .iter()
                .map(|(theirs, t)| json!({ "role": if *theirs { ai } else { "user" }, "content": t }))
                .collect()
        };
        let chat = || {
            let mut all = vec![json!({ "role": "system", "content": system })];
            all.extend(turns("assistant"));
            json!({ "model": model, "messages": all, "max_tokens": LONGEST, "stream": true })
        };
        let mut headers = vec![
            ("Content-Type".to_owned(), "application/json".to_owned()),
            ("Accept".to_owned(), "text/event-stream".to_owned()),
        ];
        let (url, body, header, prefix) = match self.backend {
            Backend::Anthropic => {
                headers.push(("anthropic-version".into(), ANTHROPIC_VERSION.into()));
                let body = json!({ "model": model, "max_tokens": LONGEST, "system": system, "messages": turns("assistant"), "stream": true });
                ("https://api.anthropic.com/v1/messages".to_owned(), body, "x-api-key", "")
            }
            Backend::OpenAi => {
                let body = json!({ "model": model, "instructions": system, "input": turns("assistant"), "max_output_tokens": LONGEST, "store": false, "stream": true });
                ("https://api.openai.com/v1/responses".to_owned(), body, "Authorization", "Bearer ")
            }
            Backend::Google => {
                let m = model.strip_prefix("models/").unwrap_or(model);
                if m.is_empty()
                    || !m.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
                {
                    return None;
                }
                let turns: Vec<Value> = self
                    .said
                    .iter()
                    .map(|(theirs, t)| json!({ "role": if *theirs { "model" } else { "user" }, "parts": [{ "text": t }] }))
                    .collect();
                let body = json!({ "systemInstruction": { "parts": [{ "text": system }] }, "contents": turns, "generationConfig": { "maxOutputTokens": LONGEST } });
                (
                    format!(
                        "https://generativelanguage.googleapis.com/v1beta/models/{m}:streamGenerateContent?alt=sse"
                    ),
                    body,
                    "x-goog-api-key",
                    "",
                )
            }
            Backend::OpenRouter => {
                ("https://openrouter.ai/api/v1/chat/completions".to_owned(), chat(), "Authorization", "Bearer ")
            }
            // This machine only, by its loopback address: never a name, never another host.
            Backend::Local => (format!("http://127.0.0.1:{}/v1/chat/completions", self.setup.port), chat(), "", ""),
            _ => return None,
        };
        let request = Request { method: "POST", url, headers, body: body.to_string().into_bytes() };
        Some(json!({
            "request": request.to_json(), "key": self.backend.key_account(), "authHeader": header, "authPrefix": prefix, "timeout": TIMEOUT_S,
        }))
    }

    /// One `data:` of the answer: its words, or its end.
    fn event(&mut self, v: &Value) -> Vec<Heard> {
        let kind = json::string(v.get("type")).unwrap_or("");
        let mut words = |text: &str| -> Vec<Heard> {
            if text.is_empty() {
                return vec![];
            }
            self.answer.push_str(text);
            vec![Heard::Words(text.to_owned())]
        };
        if let Some(error) = v.get("error").filter(|e| !e.is_null()) {
            let said = json::string(error.get("message")).or(error.as_str()).unwrap_or("");
            return self.end(Some(Trouble::from_words(said)));
        }
        match self.backend {
            Backend::Anthropic => match kind {
                "content_block_delta" => words(json::string(v.pointer("/delta/text")).unwrap_or("")),
                "message_delta" if json::string(v.pointer("/delta/stop_reason")) == Some("refusal") => {
                    self.end(Some(Trouble::Refused))
                }
                "message_delta" if json::string(v.pointer("/delta/stop_reason")) == Some("max_tokens") => {
                    self.end(Some(incomplete()))
                }
                "message_stop" => self.end(None),
                _ => vec![],
            },
            Backend::OpenAi => match kind {
                "response.output_text.delta" => words(json::string(v.get("delta")).unwrap_or("")),
                "response.refusal.done" => self.end(Some(Trouble::Refused)),
                "response.completed" => self.end(None),
                "response.incomplete" => self.end(Some(incomplete())),
                "response.failed" => {
                    let said = json::string(v.pointer("/response/error/message")).unwrap_or("").to_owned();
                    self.end(Some(Trouble::from_words(&said)))
                }
                _ => vec![],
            },
            Backend::Google => {
                let parts = json::array(v.pointer("/candidates/0/content/parts"));
                let text: String = parts
                    .into_iter()
                    .flatten()
                    .filter(|p| json::boolean(p.get("thought")) != Some(true))
                    .filter_map(|p| json::string(p.get("text")))
                    .collect();
                let mut out = words(&text);
                let blocked = v.pointer("/promptFeedback/blockReason").is_some();
                match json::string(v.pointer("/candidates/0/finishReason")) {
                    Some("SAFETY" | "PROHIBITED_CONTENT" | "BLOCKLIST" | "SPII" | "RECITATION") => {
                        out.extend(self.end(Some(Trouble::Refused)))
                    }
                    Some("MAX_TOKENS") => out.extend(self.end(Some(incomplete()))),
                    Some(_) => out.extend(self.end(None)),
                    None if blocked => out.extend(self.end(Some(Trouble::Refused))),
                    None => {}
                }
                out
            }
            _ => {
                let mut out = words(json::string(v.pointer("/choices/0/delta/content")).unwrap_or(""));
                match json::string(v.pointer("/choices/0/finish_reason")) {
                    Some("content_filter") => out.extend(self.end(Some(Trouble::Refused))),
                    Some("length") => out.extend(self.end(Some(incomplete()))),
                    Some(_) => out.extend(self.end(None)),
                    None => {}
                }
                out
            }
        }
    }

    fn end(&mut self, trouble: Option<Trouble>) -> Vec<Heard> {
        if self.done {
            return vec![];
        }
        self.done = true;
        match trouble {
            None => {
                self.said.push((true, std::mem::take(&mut self.answer)));
                vec![Heard::Finished]
            }
            Some(t) => {
                // (A question that wasn't answered isn't said again with the next one.)
                self.said.pop();
                self.answer.clear();
                vec![Heard::Trouble(t)]
            }
        }
    }
}

fn incomplete() -> Trouble {
    Trouble::Other("The answer ended early.".into())
}

impl Wire for Http {
    fn launch(&self) -> Option<Launch> {
        None
    }

    fn begin(&mut self) -> Vec<Out> {
        vec![]
    }

    fn ask(&mut self, q: &Question) -> Vec<Out> {
        self.said.push((false, q.whole.clone()));
        self.answer.clear();
        self.lines = Messages::new(Framed::Lines);
        (self.done, self.status) = (false, 200);
        self.body.clear();
        self.request().map(Out::Http).into_iter().collect()
    }

    fn stop(&mut self) -> Vec<Out> {
        if self.done {
            return vec![];
        }
        self.done = true;
        // (What was said until then stays known.)
        self.said.push((true, std::mem::take(&mut self.answer)));
        vec![Out::Drop]
    }

    /// `{ status?, piece?, done?, failed? }`, as the platform hears it.
    fn heard(&mut self, message: &str, _: &mut Vec<Out>) -> Vec<Heard> {
        let Ok(v) = serde_json::from_str::<Value>(message) else { return vec![] };
        if self.done {
            return vec![];
        }
        if let Some(status) = json::int(v.get("status")) {
            self.status = u16::try_from(status).unwrap_or(0);
        }
        let mut out = Vec::new();
        let ok = (200..300).contains(&self.status);
        let done = json::boolean(v.get("done")) == Some(true);
        let piece = json::string(v.get("piece")).unwrap_or("");
        if ok {
            let mut lines = self.lines.push(piece);
            if done {
                // The last message can end with the connection instead of a newline.
                lines.extend(self.lines.push("\n"));
            }
            for line in lines {
                if self.done {
                    break;
                }
                let Some(data) = line.strip_prefix("data:").map(str::trim) else { continue };
                if data == "[DONE]" {
                    out.extend(self.end(None));
                } else if let Ok(event) = serde_json::from_str::<Value>(data) {
                    out.extend(self.event(&event));
                }
            }
        } else if self.body.len() < 8192 {
            self.body.push_str(&piece[..piece.floor_char_boundary((8192 - self.body.len()).min(piece.len()))]);
        }
        match json::string(v.get("failed")) {
            Some("no-key") => out.extend(self.end(Some(Trouble::SignedOut))),
            Some(_) => out.extend(self.end(Some(Trouble::Offline))),
            None => {}
        }
        if done && !self.done {
            let trouble = match self.status {
                200..=299 => Some(incomplete()),
                401 | 403 => Some(Trouble::SignedOut),
                404 => Some(Trouble::ModelGone),
                402 | 429 => Some(Trouble::UsedUp { until: None }),
                500..=599 => Some(Trouble::Busy),
                _ => Some(Trouble::from_words(&self.body)),
            };
            out.extend(self.end(trouble));
        }
        out
    }
}
