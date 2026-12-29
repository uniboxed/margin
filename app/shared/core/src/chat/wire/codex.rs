//! ChatGPT, through Codex's own server (`codex app-server`): one message a line, asked and answered by number. The chat
//! it's given is kept nowhere (`ephemeral`), reads and writes nothing, and has no tools: that's asked for and looked at in
//! its answer, so a version that does it otherwise isn't used.

use serde_json::{Value, json};

use super::{Framed, Heard, Launch, Out, Question, Setup, Trouble, Wire};
use crate::chat::usage::{Bar, Span, moment, percent};
use crate::json;

pub struct Codex {
    setup: Setup,
    n: i64,
    /// What each number asked was.
    asked: Vec<(i64, &'static str)>,
    thread: Option<String>,
    turn: Option<String>,
    waiting: Option<Question>,
    plan: Option<String>,
    models: Vec<crate::chat::models::Model>,
    pages: usize,
    /// Only signing in: no chat is started.
    signing: bool,
    login: Option<String>,
}

impl Codex {
    pub fn new(setup: Setup) -> Codex {
        Codex {
            setup,
            n: 0,
            asked: vec![],
            thread: None,
            turn: None,
            waiting: None,
            plan: None,
            models: vec![],
            pages: 0,
            signing: false,
            login: None,
        }
    }

    fn call(&mut self, method: &'static str, params: Value) -> Out {
        self.n += 1;
        self.asked.push((self.n, method));
        Out::Line(json!({ "id": self.n, "method": method, "params": params }).to_string())
    }

    fn turn(&mut self, q: &Question, thread: &str) -> Out {
        let text = json!([{ "type": "text", "text": q.whole }]);
        let mut args = json!({ "threadId": thread, "input": text });
        if !self.setup.thinking.is_empty() {
            args["effort"] = self.setup.thinking.clone().into();
        } else if !self.setup.chosen && !self.setup.limits.full_theme {
            args["effort"] = "low".into();
        }
        self.call("turn/start", args)
    }

    fn trouble(&self, error: Option<&Value>) -> Trouble {
        let said = json::string(error.and_then(|e| e.get("message"))).unwrap_or("");
        let kind = error.and_then(|e| e.get("codexErrorInfo")).map(|k| match k {
            Value::String(s) => s.clone(),
            Value::Object(o) => o.keys().next().cloned().unwrap_or_default(),
            _ => String::new(),
        });
        match kind.as_deref() {
            Some("usageLimitExceeded") => Trouble::UsedUp { until: None },
            Some("modelNotFound") => Trouble::ModelGone,
            Some("rateLimitExceeded" | "serverOverloaded" | "internalServerError") => Trouble::Busy,
            Some("unauthorized") => Trouble::SignedOut,
            Some("httpConnectionFailed" | "responseStreamConnectionFailed" | "responseStreamDisconnected") => {
                Trouble::Offline
            }
            _ => Trouble::from_words(said),
        }
    }
}

impl Wire for Codex {
    fn launch(&self) -> Option<Launch> {
        Some(Launch {
            args: vec![
                "app-server".into(),
                "-c".into(),
                "notify=[]".into(),
                "--log-dir".into(),
                self.setup.dir.clone(),
            ],
            env: vec![],
            files: vec![],
            framed: Framed::Lines,
        })
    }

    fn begin(&mut self) -> Vec<Out> {
        let who =
            json!({ "name": self.setup.app.to_lowercase(), "title": self.setup.app, "version": self.setup.version });
        let hello = self.call("initialize", json!({ "clientInfo": who, "capabilities": { "experimentalApi": true } }));
        vec![hello]
    }

    fn ask(&mut self, q: &Question) -> Vec<Out> {
        match self.thread.clone() {
            Some(thread) => vec![self.turn(q, &thread)],
            None => {
                self.waiting = Some(q.clone());
                vec![]
            }
        }
    }

    fn stop(&mut self) -> Vec<Out> {
        self.waiting = None;
        match (self.thread.clone(), self.turn.clone()) {
            (Some(thread), Some(turn)) => {
                vec![self.call("turn/interrupt", json!({ "threadId": thread, "turnId": turn }))]
            }
            _ => vec![],
        }
    }

    fn usage(&mut self) -> Vec<Out> {
        // (What's left of its gifts isn't asked for, and never used up from here.)
        vec![self.call("account/rateLimits/read", json!({ "excludeResetCreditDetails": true }))]
    }

    fn sign_in(&mut self) -> Vec<Out> {
        self.signing = true;
        self.begin()
    }

    fn heard(&mut self, message: &str, out: &mut Vec<Out>) -> Vec<Heard> {
        let Ok(v) = serde_json::from_str::<Value>(message) else { return vec![] };
        let method = json::string(v.get("method"));
        let params = v.get("params").cloned().unwrap_or_default();
        if let Some(method) = method {
            if let Some(id) = v.get("id") {
                // (It asks to do something: nothing is allowed.)
                out.push(Out::Line(
                    json!({ "id": id, "error": { "code": -32601, "message": "Not supported" } }).to_string(),
                ));
                return vec![];
            }
            if let Some(thread) = json::string(params.get("threadId"))
                && Some(thread) != self.thread.as_deref()
            {
                return vec![];
            }
            if matches!(method, "item/agentMessage/delta" | "turn/completed")
                && let (Some(active), Some(turn)) =
                    (self.turn.as_deref(), json::string(params.get("turnId").or(params.pointer("/turn/id"))))
                && turn != active
            {
                return vec![];
            }
            return match method {
                "item/agentMessage/delta" => {
                    json::string(params.get("delta")).map(|t| Heard::Words(t.to_owned())).into_iter().collect()
                }
                "turn/started" => {
                    self.turn = json::string(params.pointer("/turn/id")).map(str::to_owned);
                    vec![]
                }
                "turn/completed" => {
                    self.turn = None;
                    match json::string(params.pointer("/turn/status")) {
                        Some("interrupted") => vec![Heard::Stopped],
                        Some("failed") => vec![Heard::Trouble(self.trouble(params.pointer("/turn/error")))],
                        _ => vec![Heard::Finished],
                    }
                }
                "account/rateLimits/updated" => vec![Heard::Usage(limits(params.get("rateLimits")))],
                "account/login/completed" => {
                    if json::boolean(params.get("success")) == Some(true) {
                        vec![Heard::SignedIn]
                    } else {
                        vec![Heard::Trouble(Trouble::SignedOut)]
                    }
                }
                _ => vec![],
            };
        }
        let id = json::int(v.get("id")).unwrap_or(0);
        let Some(at) = self.asked.iter().position(|(n, _)| *n == id) else { return vec![] };
        let (_, what) = self.asked.remove(at);
        let result = v.get("result").cloned().unwrap_or_default();
        if let Some(error) = v.get("error") {
            return match what {
                "model/list" if self.setup.listing => vec![Heard::Ready { plan: self.plan.clone(), models: vec![] }],
                // (An answer that says nothing isn't a trouble of the chat.)
                "account/rateLimits/read" | "turn/interrupt" | "model/list" | "account/login/cancel" => vec![],
                "initialize" => vec![Heard::Trouble(Trouble::TooOld)],
                _ => vec![Heard::Trouble(self.trouble(Some(error)))],
            };
        }
        match what {
            "initialize" => {
                out.push(Out::Line(json!({ "method": "initialized" }).to_string()));
                out.push(self.call("account/read", json!({ "refreshToken": false })));
                vec![]
            }
            "account/read" => {
                // (Its kind and its plan are read, never whose it is.)
                let account = result.get("account").filter(|a| json::string(a.get("type")) == Some("chatgpt"));
                self.plan = account.and_then(|a| json::string(a.get("planType"))).map(str::to_owned);
                if self.signing {
                    if account.is_some() {
                        return vec![Heard::SignedIn];
                    }
                    out.push(self.call("account/login/start", json!({ "type": "chatgpt" })));
                    return vec![];
                }
                if account.is_none() {
                    return vec![Heard::Trouble(Trouble::SignedOut)];
                }
                if self.setup.listing {
                    out.push(self.call("model/list", json!({})));
                    return vec![];
                }
                let mut p = json!({
                    "cwd": self.setup.dir, "ephemeral": true, "approvalPolicy": "never", "sandbox": "read-only",
                    "baseInstructions": self.setup.system, "developerInstructions": "", "environments": [],
                    "isolatedDynamicTools": true, "dynamicTools": [],
                });
                if !self.setup.model.is_empty() {
                    p["model"] = self.setup.model.clone().into();
                }
                out.push(self.call("thread/start", p));
                vec![]
            }
            "account/login/start" => {
                self.login = json::string(result.get("loginId")).map(str::to_owned);
                let page = json::string(result.get("authUrl")).or(json::string(result.get("verificationUrl")));
                let code = json::string(result.get("userCode")).map(str::to_owned);
                match page.filter(|p| p.starts_with("https://")) {
                    Some(page) => vec![Heard::SignIn { page: page.to_owned(), code }],
                    None => vec![Heard::Trouble(Trouble::TooOld)],
                }
            }
            "thread/start" => {
                // (Its tools are off only if it says so: a version that doesn't know the switch would have them all.)
                let isolated = result.get("isolatedDynamicTools").or(result.pointer("/thread/isolatedDynamicTools"));
                if json::boolean(isolated) != Some(true)
                    || result.pointer("/thread/path").is_some_and(|v| !v.is_null())
                    || json::boolean(result.pointer("/thread/ephemeral")) == Some(false)
                {
                    return vec![Heard::Trouble(Trouble::TooOld)];
                }
                let Some(thread) = json::string(result.pointer("/thread/id")).map(str::to_owned) else {
                    return vec![Heard::Trouble(Trouble::TooOld)];
                };
                self.thread = Some(thread.clone());
                out.push(self.call("model/list", json!({})));
                if let Some(q) = self.waiting.take() {
                    out.push(self.turn(&q, &thread));
                }
                let mut ready = vec![Heard::Ready { plan: self.plan.clone(), models: vec![] }];
                ready.extend(super::reported(result.get("model")));
                ready
            }
            "model/list" => {
                let list = result.get("data").or(result.get("models"));
                self.models.extend(crate::chat::models::listed(list));
                self.pages += 1;
                if let Some(cursor) = json::string(result.get("nextCursor"))
                    .filter(|s| !s.is_empty() && s.len() <= 2048 && self.pages < 32)
                {
                    out.push(self.call("model/list", json!({"cursor":cursor})));
                    return vec![];
                }
                vec![Heard::Ready { plan: self.plan.clone(), models: std::mem::take(&mut self.models) }]
            }
            "turn/start" => {
                if let Some(turn) = json::string(result.pointer("/turn/id")) {
                    self.turn = Some(turn.to_owned());
                }
                vec![]
            }
            "account/rateLimits/read" => vec![Heard::Usage(limits(result.get("rateLimits").or(Some(&result))))],
            _ => vec![],
        }
    }
}

/// `{ primary, secondary }`, either null; what a window is stands in its minutes, not in its name.
fn limits(v: Option<&Value>) -> Vec<Bar> {
    ["primary", "secondary"]
        .iter()
        .filter_map(|k| v?.get(k))
        .filter_map(|w| {
            Some(Bar {
                span: Span::of_minutes(json::int(w.get("windowDurationMins"))?),
                models: None,
                used: percent(w.get("usedPercent"), false)?,
                resets: moment(w.get("resetsAt")),
            })
        })
        .collect()
}
