//! Claude, through Claude Code: a program of the person's own that stays open and takes a JSON object a line, as its
//! maker documents it (`-p` with `stream-json` in and out). It's started with no tools, no servers, none of the person's
//! own settings, instructions or commands, and keeps nothing of what's asked here.

use serde_json::{Value, json};

use super::{Framed, Heard, Launch, Out, Question, Setup, Trouble, Wire};
use crate::chat::usage::{Bar, Span, moment, percent};
use crate::json;

pub struct Claude {
    setup: Setup,
    asked: u32,
    ready: bool,
    waiting: Option<Question>,
    /// The answer's words came in pieces (else they're read from the whole one).
    pieces: bool,
    /// What the answer's own message said went wrong.
    wrong: Option<Trouble>,
    limit: Option<f64>,
}

impl Claude {
    pub fn new(setup: Setup) -> Claude {
        Claude { setup, asked: 0, ready: false, waiting: None, pieces: false, wrong: None, limit: None }
    }

    fn control(&mut self, request: Value) -> Out {
        self.asked += 1;
        let kind = json::string(request.get("subtype")).unwrap_or("").to_owned();
        Out::Line(
            json!({ "type": "control_request", "request_id": format!("{kind}-{}", self.asked), "request": request })
                .to_string(),
        )
    }
}

impl Wire for Claude {
    fn launch(&self) -> Option<Launch> {
        let mut args: Vec<String> = [
            "-p",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--tools",
            "",
            "--strict-mcp-config",
            "--setting-sources",
            "",
            "--settings",
            r#"{"crossSessionInbound":"refuse"}"#,
            "--disable-slash-commands",
            "--no-session-persistence",
            "--permission-prompts",
            "none",
            "--no-chrome",
        ]
        .map(String::from)
        .to_vec();
        if !self.setup.model.is_empty() {
            args.extend(["--model".into(), self.setup.model.clone()]);
        }
        if !self.setup.thinking.is_empty() {
            args.extend(["--effort".into(), self.setup.thinking.clone()]);
        }
        args.extend(["--system-prompt".into(), self.setup.system.clone()]);
        Some(Launch { args, env: vec![], files: vec![], framed: Framed::Lines })
    }

    fn begin(&mut self) -> Vec<Out> {
        vec![self.control(json!({ "subtype": "initialize" }))]
    }

    fn ask(&mut self, q: &Question) -> Vec<Out> {
        if !self.ready {
            self.waiting = Some(q.clone());
            return vec![];
        }
        (self.pieces, self.wrong, self.limit) = (false, None, None);
        let line = json!({
            "type": "user",
            "message": { "role": "user", "content": [{ "type": "text", "text": q.whole }] },
            "parent_tool_use_id": null,
            "session_id": "",
        });
        vec![Out::Line(line.to_string())]
    }

    fn stop(&mut self) -> Vec<Out> {
        self.waiting = None;
        vec![self.control(json!({ "subtype": "interrupt" }))]
    }

    fn usage(&mut self) -> Vec<Out> {
        // (Without the switch it reads through the person's own conversations for it.)
        vec![self.control(json!({ "subtype": "get_usage", "skip_behaviors": true }))]
    }

    fn heard(&mut self, message: &str, out: &mut Vec<Out>) -> Vec<Heard> {
        let Ok(v) = serde_json::from_str::<Value>(message) else { return vec![] };
        match json::string(v.get("type")) {
            Some("system") if v["subtype"] == "init" => super::reported(v.get("model")).into_iter().collect(),
            Some("control_response") => {
                let r = v.get("response").cloned().unwrap_or_default();
                let id = json::string(r.get("request_id")).unwrap_or("");
                if id == "initialize-1" {
                    if json::string(r.get("subtype")) == Some("error") {
                        return vec![Heard::Trouble(Trouble::from_words(json::string(r.get("error")).unwrap_or("")))];
                    }
                    let said = r.get("response").cloned().unwrap_or_default();
                    if json::string(r.get("subtype")) != Some("success") || !said.is_object() {
                        return vec![Heard::Trouble(Trouble::TooOld)];
                    }
                    if json::boolean(said.get("remote_control_auto_enable")) == Some(true) {
                        return vec![Heard::Trouble(Trouble::Other(
                            "Remote control is on. Turn it off before asking here.".into(),
                        ))];
                    }
                    let plan = json::string(said.pointer("/account/subscriptionType")).map(str::to_owned);
                    let models = crate::chat::models::listed(said.get("models"));
                    if self.setup.chosen && !models.is_empty() && !models.iter().any(|m| m.id == self.setup.model) {
                        return vec![Heard::Ready { plan, models }, Heard::Trouble(Trouble::ModelGone)];
                    }
                    self.ready = true;
                    if let Some(q) = self.waiting.take() {
                        out.extend(self.ask(&q));
                    }
                    return vec![Heard::Ready { plan, models }];
                }
                if id.starts_with("get_usage") {
                    return vec![Heard::Usage(limits(r.pointer("/response/rate_limits")))];
                }
                vec![]
            }
            // (It asks nothing of us that's ever allowed.)
            Some("control_request") => {
                let id = v.get("request_id").cloned().unwrap_or(Value::Null);
                out.push(Out::Line(
                    json!({ "type": "control_response", "response": { "subtype": "error", "request_id": id, "error": "Not supported" } }).to_string(),
                ));
                vec![]
            }
            Some("stream_event") => {
                let event = v.get("event").cloned().unwrap_or_default();
                let delta = event.get("delta");
                if json::string(event.get("type")) == Some("content_block_delta")
                    && json::string(delta.and_then(|d| d.get("type"))) == Some("text_delta")
                    && let Some(text) = json::string(delta.and_then(|d| d.get("text")))
                {
                    self.pieces = true;
                    return vec![Heard::Words(text.to_owned())];
                }
                vec![]
            }
            Some("assistant") => {
                let text: String = json::array(v.pointer("/message/content"))
                    .into_iter()
                    .flatten()
                    .filter(|c| json::string(c.get("type")) == Some("text"))
                    .filter_map(|c| json::string(c.get("text")))
                    .collect();
                if let Some(error) = json::string(v.get("error")) {
                    self.wrong = Some(match error {
                        "authentication_failed" => Trouble::SignedOut,
                        "model_not_found" => Trouble::ModelGone,
                        "rate_limit" | "billing_error" => Trouble::UsedUp { until: self.limit },
                        "overloaded" => Trouble::Busy,
                        other => Trouble::from_words(&format!("{other} {text}")),
                    });
                    return vec![];
                }
                if json::string(v.pointer("/message/stop_reason")) == Some("refusal") {
                    self.wrong = Some(Trouble::Refused);
                    return vec![];
                }
                // (No pieces came, by a switch of an older version: the whole words are here.)
                if !self.pieces && !text.is_empty() {
                    return vec![Heard::Words(text)];
                }
                vec![]
            }
            Some("rate_limit_event") => {
                let info = v.get("rate_limit_info").cloned().unwrap_or_else(|| v.clone());
                let resets = moment(info.get("resetsAt"));
                if json::string(info.get("status")) == Some("rejected") {
                    self.limit = resets;
                    self.wrong = Some(Trouble::UsedUp { until: resets });
                }
                let Some(used) = percent(info.get("utilization"), true) else { return vec![] };
                let Some((span, models)) = span(json::string(info.get("rateLimitType")).unwrap_or("")) else {
                    return vec![];
                };
                vec![Heard::Usage(vec![Bar { span, models, used, resets }])]
            }
            Some("result") => {
                // (Its `subtype` says success even when it's none.)
                if json::string(v.get("terminal_reason")) == Some("aborted_streaming") {
                    return vec![Heard::Stopped];
                }
                if json::boolean(v.get("is_error")) == Some(true) {
                    let said = json::string(v.get("result")).unwrap_or("");
                    return vec![Heard::Trouble(self.wrong.take().unwrap_or_else(|| Trouble::from_words(said)))];
                }
                match self.wrong.take() {
                    Some(t @ (Trouble::Refused | Trouble::SignedOut)) => vec![Heard::Trouble(t)],
                    _ => vec![Heard::Finished],
                }
            }
            _ => vec![],
        }
    }
}

fn span(name: &str) -> Option<(Span, Option<String>)> {
    match name {
        "five_hour" => Some((Span::FiveHours, None)),
        "seven_day" => Some((Span::Week, None)),
        other => other.strip_prefix("seven_day_").map(|m| {
            let mut m = m.to_owned();
            if let Some(first) = m.get_mut(..1) {
                first.make_ascii_uppercase();
            }
            (Span::Week, Some(m))
        }),
    }
}

/// The windows of a `get_usage`: each may be null, and new ones may stand beside them.
fn limits(v: Option<&Value>) -> Vec<Bar> {
    let mut out = Vec::new();
    for (name, w) in json::object(v).into_iter().flatten() {
        if let (Some((span, models)), Some(used)) = (span(name), percent(w.get("utilization"), false)) {
            out.push(Bar { span, models, used, resets: moment(w.get("resets_at")) });
        }
    }
    for w in json::array(v.and_then(|v| v.get("model_scoped"))).into_iter().flatten() {
        if let (Some(name), Some(used)) = (json::string(w.get("display_name")), percent(w.get("utilization"), false)) {
            out.push(Bar { span: Span::Week, models: Some(name.to_owned()), used, resets: moment(w.get("resets_at")) });
        }
    }
    out
}
