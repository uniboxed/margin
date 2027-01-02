//! The Agent Client Protocol (JSON-RPC, a message a line), as Antigravity and Grok speak it. Margin offers nothing in it:
//! no files, no terminal; whatever is asked for is refused. The one thing a program may get is Margin's own step server,
//! where its maker wants it to do the job itself ([`crate::chat::tools`]).

use serde_json::{Value, json};

use super::{Framed, Heard, Launch, Out, Question, Setup, Trouble, Wire};
use crate::chat::usage::{Bar, Span, moment, percent};
use crate::json;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Antigravity,
    Grok,
}

pub struct Acp {
    kind: Kind,
    setup: Setup,
    n: i64,
    asked: Vec<(i64, &'static str)>,
    session: Option<String>,
    pending: Option<String>,
    thinking: Option<String>,
    waiting: Option<Question>,
    /// Something was said in this answer; the first sign of a failure said as if it were one.
    said: bool,
    failed: Option<String>,
    signing: bool,
}

impl Acp {
    pub fn new(kind: Kind, setup: Setup) -> Acp {
        Acp {
            kind,
            setup,
            n: 0,
            asked: vec![],
            session: None,
            pending: None,
            thinking: None,
            waiting: None,
            said: false,
            failed: None,
            signing: false,
        }
    }

    fn call(&mut self, method: &'static str, params: Value) -> Out {
        self.n += 1;
        self.asked.push((self.n, method));
        Out::Line(json!({ "jsonrpc": "2.0", "id": self.n, "method": method, "params": params }).to_string())
    }

    fn prompt(&mut self, q: &Question, session: &str) -> Out {
        (self.said, self.failed) = (false, None);
        self.call("session/prompt", json!({ "sessionId": session, "prompt": [{ "type": "text", "text": q.whole }] }))
    }

    fn ready(&mut self, session: String, out: &mut Vec<Out>) {
        if let Some(q) = self.waiting.take() {
            out.push(self.prompt(&q, &session));
        }
        self.session = Some(session);
    }

    fn session(&mut self) -> Out {
        let servers: Vec<Value> = self
            .setup
            .server
            .iter()
            .map(|(program, args)| json!({ "name": self.setup.app.to_lowercase(), "command": program, "args": args, "env": [] }))
            .collect();
        let mut p = json!({ "cwd": self.setup.dir, "mcpServers": servers });
        if self.kind == Kind::Grok {
            p["_meta"] = json!({ "systemPromptOverride": self.setup.system });
        }
        self.call("session/new", p)
    }
}

/// Antigravity's agent file: a plain chat with nothing of its own.
fn agent(setup: &Setup) -> String {
    format!(
        "---\nname: chat\ndescription: A plain chat without tools\nmainAgent: true\nsubagent: false\ntools: []\n\
         excludeDefaultComponents: true\ninheritMcp: {}\nskills: []\nrules: []\nagents: []\n---\n{}\n",
        setup.server.is_some(),
        setup.system
    )
}

impl Wire for Acp {
    fn launch(&self) -> Option<Launch> {
        let words = |l: &[&str]| l.iter().map(|s| (*s).to_owned()).collect::<Vec<String>>();
        Some(match self.kind {
            Kind::Antigravity => {
                let mut args = words(&[
                    "acp",
                    "--disable-telemetry",
                    "--include-default-customizations=false",
                    "--agent",
                    "chat",
                    "--gemini-dir",
                ]);
                args.push(self.setup.home.clone());
                Launch {
                    args,
                    env: vec![],
                    files: vec![(".agents/agents/chat.md".into(), agent(&self.setup))],
                    framed: Framed::Lines,
                }
            }
            Kind::Grok => {
                let mut env = vec![("GROK_HOME".to_owned(), self.setup.home.clone())];
                for from in ["CLAUDE", "CURSOR", "CODEX"] {
                    for what in ["MCPS", "HOOKS", "RULES", "AGENTS", "SKILLS"] {
                        env.push((format!("GROK_{from}_{what}_ENABLED"), "false".into()));
                    }
                }
                for what in ["GROK_MANAGED_MCPS_ENABLED", "GROK_SUBAGENTS", "GROK_MEMORY", "GROK_WEB_FETCH"] {
                    env.push((what.into(), "false".into()));
                }
                Launch { args: words(&["agent", "--no-leader", "stdio"]), env, files: vec![], framed: Framed::Lines }
            }
        })
    }

    fn begin(&mut self) -> Vec<Out> {
        let who = json!({ "name": self.setup.app.to_lowercase(), "version": self.setup.version });
        let can = json!({ "fs": { "readTextFile": false, "writeTextFile": false }, "terminal": false });
        vec![self.call("initialize", json!({ "protocolVersion": 1, "clientCapabilities": can, "clientInfo": who }))]
    }

    fn ask(&mut self, q: &Question) -> Vec<Out> {
        match self.session.clone() {
            Some(s) => vec![self.prompt(q, &s)],
            None => {
                self.waiting = Some(q.clone());
                vec![]
            }
        }
    }

    fn stop(&mut self) -> Vec<Out> {
        self.waiting = None;
        self.session
            .iter()
            .map(|s| {
                Out::Line(
                    json!({ "jsonrpc": "2.0", "method": "session/cancel", "params": { "sessionId": s } }).to_string(),
                )
            })
            .collect()
    }

    fn sign_in(&mut self) -> Vec<Out> {
        self.signing = true;
        self.begin()
    }

    fn heard(&mut self, message: &str, out: &mut Vec<Out>) -> Vec<Heard> {
        let Ok(v) = serde_json::from_str::<Value>(message) else { return vec![] };
        if let Some(method) = json::string(v.get("method")) {
            let params = v.get("params").cloned().unwrap_or_default();
            if let Some(id) = v.get("id") {
                let answer = if method == "session/request_permission" {
                    let refusal = json::array(params.get("options"))
                        .into_iter()
                        .flatten()
                        .find(|o| json::string(o.get("kind")).is_some_and(|k| k.starts_with("reject")))
                        .and_then(|o| json::string(o.get("optionId")));
                    let outcome = match refusal {
                        Some(option) => json!({ "outcome": "selected", "optionId": option }),
                        None => json!({ "outcome": "cancelled" }),
                    };
                    json!({ "jsonrpc": "2.0", "id": id, "result": { "outcome": outcome } })
                } else {
                    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Not supported" } })
                };
                out.push(Out::Line(answer.to_string()));
                return vec![];
            }
            let update = params.get("update").cloned().unwrap_or_default();
            if method == "session/update" && json::string(update.get("sessionUpdate")) == Some("agent_message_chunk") {
                let text = json::string(update.pointer("/content/text")).unwrap_or("");
                // (A failure comes as if it were the answer, with this sign before it.)
                if json::string(params.get("sessionId")) != self.session.as_deref() {
                    return vec![];
                }
                if !self.said && (text.trim_start().starts_with('\u{26A0}') || self.failed.is_some()) {
                    self.failed.get_or_insert_default().push_str(text);
                    return vec![];
                }
                if text.is_empty() {
                    return vec![];
                }
                self.said = true;
                return vec![Heard::Words(text.to_owned())];
            }
            return vec![];
        }
        let id = json::int(v.get("id")).unwrap_or(0);
        let Some(at) = self.asked.iter().position(|(n, _)| *n == id) else { return vec![] };
        let (_, what) = self.asked.remove(at);
        let result = v.get("result").cloned().unwrap_or_default();
        if let Some(error) = v.get("error") {
            let said = json::string(error.get("message")).unwrap_or("");
            let trouble = if json::int(error.get("code")) == Some(-32000) {
                Trouble::SignedOut
            } else {
                Trouble::from_words(said)
            };
            return vec![Heard::Trouble(trouble)];
        }
        match what {
            "initialize" if json::int(result.get("protocolVersion")) != Some(1) => {
                vec![Heard::Trouble(Trouble::TooOld)]
            }
            "initialize" if self.signing => {
                let method = json::array(result.get("authMethods"))
                    .into_iter()
                    .flatten()
                    .filter_map(|m| json::string(m.get("id")));
                let method = method
                    .into_iter()
                    .find(|m| matches!(*m, "oauth-personal" | "grok.com"))
                    .unwrap_or("oauth-personal")
                    .to_owned();
                out.push(self.call("authenticate", json!({ "methodId": method })));
                vec![]
            }
            "initialize" => {
                out.push(self.session());
                vec![]
            }
            "authenticate" => vec![Heard::SignedIn],
            "session/new" => {
                let Some(session) = json::string(result.get("sessionId")).map(str::to_owned) else {
                    return vec![Heard::Trouble(Trouble::TooOld)];
                };
                let option = |kind: &str| {
                    json::array(result.get("configOptions"))
                        .into_iter()
                        .flatten()
                        .find(|o| o["category"] == kind && o["type"] == "select" && json::string(o.get("id")).is_some())
                };
                let model_option = option("model");
                let mut models = crate::chat::models::listed(
                    result.pointer("/models/availableModels").or_else(|| model_option.and_then(|o| o.get("options"))),
                );
                // Only a control this session actually offers can change its thinking.
                let control = option("thought_level");
                let offered: Vec<String> = json::array(control.and_then(|o| o.get("options")))
                    .into_iter()
                    .flatten()
                    .filter_map(|v| json::string(v.get("value")))
                    .filter(|s| crate::chat::models::effort_ok(s))
                    .map(str::to_owned)
                    .collect();
                for m in &mut models {
                    if m.thinking.is_empty() {
                        m.thinking.clone_from(&offered);
                    } else {
                        m.thinking.retain(|v| offered.contains(v));
                    }
                }
                if self.setup.listing {
                    return vec![Heard::Ready { plan: None, models }];
                }
                // (Antigravity answers without the internet too, with no models then.)
                if self.kind == Kind::Antigravity && models.is_empty() {
                    return vec![Heard::Trouble(Trouble::Offline)];
                }
                let available = models.iter().any(|m| m.id == self.setup.model);
                if self.setup.chosen && !available {
                    return vec![Heard::Ready { plan: None, models }, Heard::Trouble(Trouble::ModelGone)];
                }
                if !self.setup.model.is_empty() && available {
                    self.pending = Some(session.clone());
                    if models.iter().any(|m| m.id == self.setup.model && m.thinking.contains(&self.setup.thinking)) {
                        self.thinking = control.and_then(|o| json::string(o.get("id"))).map(str::to_owned);
                    }
                    if result.pointer("/models/availableModels").is_none()
                        && let Some(option) = model_option
                    {
                        out.push(self.call(
                            "session/set_config_option",
                            json!({
                                "sessionId":session, "configId":option["id"],"value":self.setup.model
                            }),
                        ));
                    } else {
                        out.push(
                            self.call(
                                "session/set_model",
                                json!({ "sessionId": session, "modelId": self.setup.model }),
                            ),
                        );
                    }
                } else {
                    self.ready(session, out);
                }
                let plan = json::string(result.pointer("/_meta/antigravity/tier/name")).map(str::to_owned);
                vec![Heard::Ready { plan, models }]
            }
            "session/set_model" | "session/set_config_option" => {
                if let Some(session) = self.pending.take() {
                    if let Some(key) = self.thinking.take() {
                        out.push(self.call(
                            "session/set_config_option",
                            json!({
                                "sessionId": session, "configId":key, "value": self.setup.thinking
                            }),
                        ));
                        self.pending = Some(session);
                    } else {
                        self.ready(session, out);
                    }
                }
                vec![]
            }
            "session/prompt" => {
                if let Some(failed) = self.failed.take() {
                    return vec![Heard::Trouble(Trouble::from_words(&failed))];
                }
                match json::string(result.get("stopReason")) {
                    Some("cancelled") => vec![Heard::Stopped],
                    Some("refusal") => vec![Heard::Trouble(Trouble::Refused)],
                    _ => vec![Heard::Finished],
                }
            }
            _ => vec![],
        }
    }
}

/// What `agy usage --json` printed: what's left of each group of models, for five hours and for a week.
pub fn antigravity_usage(printed: &str) -> Option<Vec<Bar>> {
    let v: Value = serde_json::from_str(printed.trim()).ok()?;
    let groups = json::array(v.pointer("/command/data/groups"))?;
    let mut out = Vec::new();
    for g in groups {
        let models = json::string(g.get("name")).map(str::to_owned);
        for b in json::array(g.get("buckets")).into_iter().flatten() {
            let span = match json::string(b.get("window")) {
                Some("5h") => Span::FiveHours,
                Some("weekly") => Span::Week,
                _ => continue,
            };
            if let Some(left) = percent(b.get("remaining_fraction"), true) {
                out.push(Bar { span, models: models.clone(), used: 100.0 - left, resets: moment(b.get("reset_time")) });
            }
        }
    }
    Some(out)
}
