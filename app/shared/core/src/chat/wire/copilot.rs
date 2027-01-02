//! Copilot, through the server its own program has: messages with their length before them. It's started with no tools,
//! its own folder of Margin's for settings and logs, and never sends its chats to the person's account
//! (`--sync-session=off`, each time).

use serde_json::{Value, json};

use super::{Framed, Heard, Launch, Out, Question, Setup, Trouble, Wire, framed};
use crate::chat::usage::{Bar, Span, moment, percent};
use crate::json;

pub struct Copilot {
    setup: Setup,
    n: i64,
    asked: Vec<(i64, &'static str)>,
    session: String,
    ready: bool,
    waiting: Option<Question>,
    /// How much is used was asked for before there was a chat to ask it in.
    look: bool,
}

impl Copilot {
    pub fn new(setup: Setup) -> Copilot {
        let w = |n| crate::chat::random_word(n);
        let session = format!("{}-{}-{}", w(8), w(4), w(12));
        Copilot { setup, n: 0, asked: vec![], session, ready: false, waiting: None, look: false }
    }

    fn call(&mut self, method: &'static str, params: Value) -> Out {
        self.n += 1;
        self.asked.push((self.n, method));
        framed(&json!({ "jsonrpc": "2.0", "id": self.n, "method": method, "params": params }))
    }

    fn prompt(&mut self, q: &Question) -> Out {
        let session = self.session.clone();
        self.call("session.send", json!({ "sessionId": session, "prompt": q.whole }))
    }
}

impl Wire for Copilot {
    fn launch(&self) -> Option<Launch> {
        let mut args: Vec<String> =
            ["--headless", "--no-auto-update", "--stdio", "--sync-session=off", "--log-dir"].map(String::from).to_vec();
        args.push(self.setup.dir.clone());
        Some(Launch { args, env: vec![], files: vec![], framed: Framed::Length })
    }

    fn begin(&mut self) -> Vec<Out> {
        vec![self.call("connect", json!({}))]
    }

    fn ask(&mut self, q: &Question) -> Vec<Out> {
        if self.ready {
            return vec![self.prompt(q)];
        }
        self.waiting = Some(q.clone());
        vec![]
    }

    fn stop(&mut self) -> Vec<Out> {
        self.waiting = None;
        let session = self.session.clone();
        if self.ready { vec![self.call("session.abort", json!({ "sessionId": session }))] } else { vec![] }
    }

    fn usage(&mut self) -> Vec<Out> {
        if !self.ready {
            self.look = true;
            return vec![];
        }
        let session = self.session.clone();
        vec![self.call("session.quota.refresh", json!({ "sessionId": session }))]
    }

    fn heard(&mut self, message: &str, out: &mut Vec<Out>) -> Vec<Heard> {
        let Ok(v) = serde_json::from_str::<Value>(message) else { return vec![] };
        if let Some(method) = json::string(v.get("method")) {
            if let Some(id) = v.get("id") {
                out.push(framed(
                    &json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Not supported" } }),
                ));
                return vec![];
            }
            if method != "session.event" {
                return vec![];
            }
            if json::string(v.pointer("/params/sessionId")).is_some_and(|id| id != self.session) {
                return vec![];
            }
            let event = v.pointer("/params/event").cloned().unwrap_or_default();
            let data = event.get("data").cloned().unwrap_or_default();
            return match json::string(event.get("type")) {
                Some("assistant.message_delta") => json::string(data.get("deltaContent"))
                    .filter(|t| !t.is_empty())
                    .map(|t| Heard::Words(t.to_owned()))
                    .into_iter()
                    .collect(),
                Some("session.error") => {
                    vec![Heard::Trouble(Trouble::from_words(json::string(data.get("message")).unwrap_or("")))]
                }
                Some("session.idle") => vec![if json::boolean(data.get("aborted")) == Some(true) {
                    Heard::Stopped
                } else {
                    Heard::Finished
                }],
                _ => vec![],
            };
        }
        let id = json::int(v.get("id")).unwrap_or(0);
        let Some(at) = self.asked.iter().position(|(n, _)| *n == id) else { return vec![] };
        let (_, what) = self.asked.remove(at);
        let result = v.get("result").cloned().unwrap_or_default();
        if let Some(error) = v.get("error") {
            return match what {
                "session.quota.refresh" | "session.abort" => vec![],
                "connect" => vec![Heard::Trouble(Trouble::TooOld)],
                _ => vec![Heard::Trouble(Trouble::from_words(json::string(error.get("message")).unwrap_or("")))],
            };
        }
        match what {
            "connect" if json::boolean(result.get("ok")) != Some(true) => vec![Heard::Trouble(Trouble::TooOld)],
            "connect" => {
                out.push(self.call("auth.getStatus", json!({})));
                vec![]
            }
            // (Whether, never who.)
            "auth.getStatus" if json::boolean(result.get("isAuthenticated")) != Some(true) => {
                vec![Heard::Trouble(Trouble::SignedOut)]
            }
            "auth.getStatus" if self.setup.listing => {
                out.push(self.call("models.list", json!({})));
                vec![]
            }
            "models.list" => {
                let models = crate::chat::models::listed(result.get("models").or(Some(&result)));
                vec![Heard::Ready { plan: None, models }]
            }
            "auth.getStatus" => {
                let model = if self.setup.model.is_empty() { "auto" } else { &self.setup.model };
                let mut p = json!({
                    "sessionId": self.session, "model": model, "clientName": self.setup.app.to_lowercase(),
                    "systemMessage": { "mode": "replace", "content": self.setup.system },
                    "configDir": self.setup.home, "workingDirectory": self.setup.dir,
                    "tools": { "availableTools": [] }, "availableTools": [], "events": { "streaming": true }, "streaming": true,
                    "permissions": { "request": true }, "enableConfigDiscovery": false, "enableSessionStore": false,
                    "enableSkills": false, "enableFileHooks": false, "enableHostGitOperations": false,
                    "infiniteSessions": { "enabled": false }, "memory": { "enabled": false },
                    "skipEmbeddingRetrieval": true, "envValueMode": "direct", "requestPermission": true,
                    "skills": { "enabled": false }, "mcp": { "servers": {}, "disabledServers": ["github-mcp-server", "githubiq"] },
                });
                if !self.setup.thinking.is_empty() {
                    p["reasoningEffort"] = self.setup.thinking.clone().into();
                }
                out.push(self.call("session.create", p));
                vec![]
            }
            "session.create" => {
                let Some(id) = json::string(result.get("sessionId")).filter(|id| !id.is_empty()) else {
                    return vec![Heard::Trouble(Trouble::TooOld)];
                };
                self.session = id.into();
                self.ready = true;
                if let Some(q) = self.waiting.take() {
                    out.push(self.prompt(&q));
                }
                if std::mem::take(&mut self.look) {
                    out.append(&mut self.usage());
                }
                let mut ready = vec![Heard::Ready { plan: None, models: vec![] }];
                ready.extend(super::reported(result.get("model")));
                ready
            }
            "session.quota.refresh" => vec![Heard::Usage(limits(&result))],
            _ => vec![],
        }
    }
}

/// What's left of each allowance; one without a limit isn't shown.
fn limits(v: &Value) -> Vec<Bar> {
    let all = v.get("snapshots").or(v.get("quotaSnapshots")).unwrap_or(v);
    json::object(Some(all))
        .into_iter()
        .flatten()
        .filter(|(_, q)| json::boolean(q.get("hasQuota")) == Some(true))
        .filter(|(_, q)| json::boolean(q.get("isUnlimitedEntitlement")) != Some(true))
        .filter_map(|(name, q)| {
            let left = percent(q.get("remainingPercentage"), false)?;
            let resets = moment(q.get("resetDateEpochMs").or(q.get("resetDate")));
            Some(Bar { span: Span::Month, models: Some(name.replace('_', " ")), used: 100.0 - left, resets })
        })
        .collect()
}
