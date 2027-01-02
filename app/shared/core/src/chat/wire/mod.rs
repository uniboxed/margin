//! How each AI is spoken to: one file for each way, one shape for the machine. A wire is told what to say and gives what
//! has to be written; it's given what came and says what that means. It starts nothing, waits for nothing and knows
//! nothing of the chat.
//!
//! What a line holds that nobody wrote down is passed over: every tool sends kinds its maker never named, and a new
//! version sends more.

pub mod acp;
pub mod apple;
pub mod claude;
pub mod codex;
pub mod copilot;
pub mod http;

use serde_json::Value;

use crate::brief::ai::their_words;

use super::providers::{Provider, Speaks};
use super::usage::Bar;

/// One question for an AI.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Question {
    /// All of it, as a big model reads it.
    pub whole: String,
    /// The person's own words, and the lines about Margin that fit them: what a small model is asked with. Empty when
    /// it's only what came of its steps.
    pub wish: String,
    pub lines: Vec<String>,
    /// The state, short.
    pub state: String,
    /// The theme's changes, by id and name.
    pub changes: Vec<(String, String)>,
}

/// What the platform is to do for a wire.
#[derive(Clone, Debug, PartialEq)]
pub enum Out {
    /// Written to the program as it is, with a line's end.
    Line(String),
    /// Written as it is.
    Raw(String),
    /// A request sent; its answer comes back in pieces. As `Call::to_json` has it (`request`, `key`, `authHeader` …).
    Http(Value),
    /// The request under way dropped.
    Drop,
    /// The system's own model asked: `{ system, prompt, schema }`.
    Apple(Value),
}

/// What came, understood.
#[derive(Clone, Debug, PartialEq)]
pub enum Heard {
    Ready {
        plan: Option<String>,
        models: Vec<super::models::Model>,
    },
    /// The actual model behind an alias or an automatic choice.
    Model(String),
    Words(String),
    Usage(Vec<Bar>),
    /// The answer is at its end, by itself.
    Finished,
    Stopped,
    /// A page to open for signing in, and the code to type there, if there's one.
    SignIn {
        page: String,
        code: Option<String>,
    },
    SignedIn,
    Trouble(Trouble),
}

pub(super) fn reported(id: Option<&Value>) -> Option<Heard> {
    id.and_then(Value::as_str)
        .filter(|s| crate::brief::ai::model_ok(s) && *s != "auto")
        .map(|model| Heard::Model(model.into()))
}

#[derive(Clone, Debug, PartialEq)]
pub enum Trouble {
    SignedOut,
    /// Nothing left of the plan, until then (ms), if it's said.
    UsedUp {
        until: Option<f64>,
    },
    Offline,
    TooOld,
    ModelGone,
    NoPlan,
    /// The AI declined.
    Refused,
    /// Its maker's side has trouble.
    Busy,
    /// Its own words, cleaned.
    Other(String),
}

impl Trouble {
    pub fn name(&self) -> &'static str {
        match self {
            Trouble::SignedOut => "signed_out",
            Trouble::UsedUp { .. } => "used_up",
            Trouble::Offline => "offline",
            Trouble::TooOld => "too_old",
            Trouble::ModelGone => "model_gone",
            Trouble::NoPlan => "no_plan",
            Trouble::Refused => "refused",
            Trouble::Busy => "busy",
            Trouble::Other(_) => "other",
        }
    }

    /// A trouble from a program's own words, when nothing better is said: no kind of trouble is made up from words that
    /// could be the answer's.
    pub fn from_words(said: &str) -> Trouble {
        let low = said.to_lowercase();
        let has = |words: &[&str]| words.iter().any(|w| low.contains(w));
        if has(&[
            "not logged in",
            "/login",
            "authentication_failed",
            "authentication required",
            "not authenticated",
            "not signed in",
            "invalid api key",
            "401",
        ]) {
            Trouble::SignedOut
        } else if has(&[
            "usage limit",
            "limit reached",
            "usagelimitexceeded",
            "quota",
            "hit your limit",
            "out of credits",
        ]) {
            Trouble::UsedUp { until: None }
        } else if has(&[
            "econnrefused",
            "enotfound",
            "connection refused",
            "network",
            "fetch failed",
            "unable to connect",
            "timed out",
            "offline",
            "connection error",
            "dns",
        ]) {
            Trouble::Offline
        } else if has(&[
            "model_not_found",
            "model not found",
            "modelnotfound",
            "no such model",
            "unknown model",
            "issue with the selected model",
            "model is not available",
            "model isn't available",
            "model is not supported",
            "model is not included",
            "unsupported_model",
            "model_not_available",
        ]) || low.contains("model")
            && has(&[
                "not available for",
                "not available on",
                "not supported when",
                "do not have access",
                "does not have access",
                "not included in",
            ])
        {
            Trouble::ModelGone
        } else if has(&["overloaded", "server_error", "internal server error", "503", "529", "rate limit", "ratelimit"])
        {
            Trouble::Busy
        } else if has(&[
            "please update",
            "needs an update",
            "upgrade to",
            "unsupported version",
            "unknown option",
            "unexpected argument",
        ]) {
            Trouble::TooOld
        } else {
            Trouble::Other(their_words(said))
        }
    }
}

/// How a program is started.
#[derive(Clone, Debug, PartialEq)]
pub struct Launch {
    pub args: Vec<String>,
    /// Surroundings beside the ones every program gets.
    pub env: Vec<(String, String)>,
    /// Files it needs in Margin's folder for it, written before.
    pub files: Vec<(String, String)>,
    pub framed: Framed,
}

/// How its messages are told apart.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Framed {
    /// One a line.
    Lines,
    /// `Content-Length: n`, an empty line, n bytes.
    Length,
}

pub trait Wire {
    /// How its program is started; none: there's no program.
    fn launch(&self) -> Option<Launch>;
    /// The first things said, before any question.
    fn begin(&mut self) -> Vec<Out>;
    /// A question. One asked before the program is ready waits in the wire.
    fn ask(&mut self, q: &Question) -> Vec<Out>;
    /// The answer under way stopped.
    fn stop(&mut self) -> Vec<Out>;
    /// One whole message; `out`: what has to be written because of it.
    fn heard(&mut self, message: &str, out: &mut Vec<Out>) -> Vec<Heard>;
    /// How much of the plan is used, asked without a question to the AI. Nothing: it doesn't say, or says it by itself.
    fn usage(&mut self) -> Vec<Out> {
        Vec::new()
    }
    /// Signing in, for a program whose wire gives the page.
    fn sign_in(&mut self) -> Vec<Out> {
        Vec::new()
    }
}

/// What a wire needs to begin.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Setup {
    /// The instructions.
    pub system: String,
    /// The model; empty: the program's own.
    pub model: String,
    pub thinking: String,
    pub limits: super::models::Limits,
    pub chosen: bool,
    /// Read only the maker's model list, without a question or a transcript.
    pub listing: bool,
    /// The empty folder it runs in, and Margin's own one for its files.
    pub dir: String,
    pub home: String,
    /// The app's name and version, as it tells a program who's asking.
    pub app: String,
    pub version: String,
    /// The block's opening (only the system's own model needs it: Margin writes the block for it).
    pub opening: String,
    /// A local server's port.
    pub port: u16,
    /// The step server a program that works by itself gets: its program, its arguments ([`super::tools`]).
    pub server: Option<(String, Vec<String>)>,
}

pub fn wire(p: &Provider, setup: Setup) -> Box<dyn Wire> {
    match p.speaks {
        Speaks::Claude => Box::new(claude::Claude::new(setup)),
        Speaks::Codex => Box::new(codex::Codex::new(setup)),
        Speaks::Agent if p.id == "grok" => Box::new(acp::Acp::new(acp::Kind::Grok, setup)),
        Speaks::Agent => Box::new(acp::Acp::new(acp::Kind::Antigravity, setup)),
        Speaks::Copilot => Box::new(copilot::Copilot::new(setup)),
        Speaks::Http => Box::new(http::Http::new(p.backend().unwrap_or(crate::brief::ai::Backend::Local), setup)),
        Speaks::Apple => Box::new(apple::Apple::new(setup)),
    }
}

/// What comes from a program, put together into whole messages, however it was cut on its way.
#[derive(Debug)]
pub struct Messages {
    framed: Framed,
    held: String,
    /// A message too long to be one: dropped to its end.
    skipping: bool,
    discard: usize,
}

/// A message longer than this isn't read.
const MESSAGE_MAX: usize = 4 * 1024 * 1024;

impl Messages {
    pub fn new(framed: Framed) -> Messages {
        Messages { framed, held: String::new(), skipping: false, discard: 0 }
    }

    pub fn push(&mut self, text: &str) -> Vec<String> {
        let mut out = Vec::new();
        match self.framed {
            Framed::Lines => {
                let mut rest = text;
                while let Some(end) = rest.find('\n') {
                    if self.skipping {
                        self.skipping = false;
                    } else if self.held.len() + end <= MESSAGE_MAX {
                        self.held.push_str(&rest[..end]);
                        let line = std::mem::take(&mut self.held);
                        let line = line.trim();
                        if !line.is_empty() {
                            out.push(line.to_owned());
                        }
                    }
                    self.held.clear();
                    rest = &rest[end + 1..];
                }
                if !self.skipping {
                    self.held.push_str(rest);
                }
                if self.held.len() > MESSAGE_MAX {
                    self.held.clear();
                    self.skipping = true;
                }
            }
            Framed::Length => {
                self.held.push_str(text);
                loop {
                    // Skip the whole body of an oversized message. A header in its text isn't another message.
                    if self.discard != 0 {
                        let mut n = self.discard.min(self.held.len());
                        self.discard -= n;
                        // A bad length can end inside a letter. Discard the rest of that letter too.
                        while !self.held.is_char_boundary(n) {
                            n += 1;
                        }
                        self.held.drain(..n);
                        if self.held.is_empty() {
                            break;
                        }
                    }
                    // (Whatever stands before a header, a line of a log, isn't a message.)
                    let Some(at) = self.held.find("Content-Length:") else {
                        if self.held.len() > MESSAGE_MAX {
                            self.held.clear();
                        }
                        break;
                    };
                    let Some(end) = self.held[at..].find("\r\n\r\n").map(|e| at + e + 4) else {
                        if self.held.len() > MESSAGE_MAX {
                            self.held.clear();
                        }
                        break;
                    };
                    let long = self.held[at + "Content-Length:".len()..end]
                        .lines()
                        .next()
                        .and_then(|n| n.trim().parse::<usize>().ok());
                    let Some(long) = long else {
                        self.held.drain(..end);
                        continue;
                    };
                    if long > MESSAGE_MAX {
                        self.discard = long;
                        self.held.drain(..end);
                        continue;
                    };
                    if self.held.len() < end + long {
                        break;
                    }
                    if !self.held.is_char_boundary(end + long) {
                        self.held.drain(..end);
                        continue;
                    }
                    out.push(self.held[end..end + long].to_owned());
                    self.held.drain(..end + long);
                }
            }
        }
        out
    }
}

/// A message in the form `Content-Length` programs take.
pub fn framed(message: &Value) -> Out {
    let body = message.to_string();
    Out::Raw(format!("Content-Length: {}\r\n\r\n{body}", body.len()))
}

#[cfg(test)]
#[path = "wire_tests.rs"]
mod tests;
