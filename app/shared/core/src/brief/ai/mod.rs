//! The Brief's AI: the person's own (docs/BRIEF.md §5 "The AI backends"), one copy for the Mac and Windows. Each
//! request is built here and each answer read here; the platform only sends: an HTTP request (its key from the
//! Keychain or Credential Manager, put in by the platform, never seen here), a CLI run in a folder of its own, or the
//! on-device model. Nothing here sends or waits, so every backend is tested on recorded answers.
//!
//! - [`Backend`]: an installed CLI (Claude Code, Codex: their own sign-in, the person's plan), an API key (Anthropic,
//!   OpenAI, Google, OpenRouter), a local server on this machine (Ollama, LM Studio), or the on-device model.
//! - [`Choice`]: a backend and its model, one per [`Tier`]: "small" (extract, route, label) and "large" (synthesize,
//!   write). Kept in `brief/ai.json` ([`AiStore`]); never a key.
//! - [`Ask`]: one question with its schema (schema.rs). [`call`] makes it a [`Call`] for the platform; [`read`] turns
//!   what came back ([`Answer`]) into the checked JSON, or an [`AiError`] in words for the person.
//! - [`test_ask`]: Settings' "Test", a small question each backend must answer in its schema.

pub mod cli;
pub mod http;
pub mod schema;

use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use crate::data::store::write_atomically;
use crate::data::theme_store::Request;
use crate::json;

/// The settings' file, inside the library's folder.
pub const FILE: &str = "brief/ai.json";

/// What a provider's own message may run to, shown to the person (controls removed).
const MESSAGE_MAX: usize = 300;

/// The two tiers a run asks of.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Tier {
    Small,
    Large,
}

impl Tier {
    pub const ALL: [Tier; 2] = [Tier::Small, Tier::Large];

    pub fn name(self) -> &'static str {
        match self {
            Tier::Small => "small",
            Tier::Large => "large",
        }
    }

    pub fn of(s: &str) -> Option<Tier> {
        Tier::ALL.into_iter().find(|t| t.name() == s)
    }
}

/// Where the answers come from.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Backend {
    ClaudeCode,
    Codex,
    Anthropic,
    OpenAi,
    Google,
    OpenRouter,
    Local,
    OnDevice,
}

impl Backend {
    pub const ALL: [Backend; 8] = [
        Backend::ClaudeCode,
        Backend::Codex,
        Backend::Anthropic,
        Backend::OpenAi,
        Backend::Google,
        Backend::OpenRouter,
        Backend::Local,
        Backend::OnDevice,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Backend::ClaudeCode => "claude-code",
            Backend::Codex => "codex",
            Backend::Anthropic => "anthropic",
            Backend::OpenAi => "openai",
            Backend::Google => "google",
            Backend::OpenRouter => "openrouter",
            Backend::Local => "local",
            Backend::OnDevice => "on-device",
        }
    }

    pub fn of(s: &str) -> Option<Backend> {
        Backend::ALL.into_iter().find(|b| b.name() == s)
    }

    /// What the person sees it called.
    pub fn label(self) -> &'static str {
        match self {
            Backend::ClaudeCode => "Claude Code",
            Backend::Codex => "Codex",
            Backend::Anthropic => "Anthropic API",
            Backend::OpenAi => "OpenAI API",
            Backend::Google => "Google Gemini API",
            Backend::OpenRouter => "OpenRouter",
            Backend::Local => "A server on this Mac (Ollama, LM Studio)",
            Backend::OnDevice => "On this Mac",
        }
    }

    /// The Keychain (Credential Manager) account its key is kept under, for the backends that take one.
    pub fn key_account(self) -> Option<&'static str> {
        match self {
            Backend::Anthropic | Backend::OpenAi | Backend::Google | Backend::OpenRouter => Some(self.name()),
            _ => None,
        }
    }

    /// The model used when the person names none: the provider's current ones (2026-12), small and large. `None`: the
    /// person names one (OpenRouter, a local server), or the tool or the platform picks (a CLI's own default, the
    /// on-device model).
    pub fn default_model(self, tier: Tier) -> Option<&'static str> {
        match (self, tier) {
            (Backend::Anthropic, Tier::Small) => Some("claude-haiku-5-5"),
            (Backend::Anthropic, Tier::Large) => Some("claude-opus-5-5"),
            (Backend::OpenAi, Tier::Small) => Some("gpt-6-luna"),
            (Backend::OpenAi, Tier::Large) => Some("gpt-6.3-astra"),
            (Backend::Google, Tier::Small) => Some("gemini-3.5-flash-lite"),
            (Backend::Google, Tier::Large) => Some("gemini-3.8-flash"),
            _ => None,
        }
    }

    /// Whether it needs a model named by the person.
    pub fn needs_model(self) -> bool {
        matches!(self, Backend::OpenRouter | Backend::Local)
    }
}

/// A model's id as a provider takes it: 1–100 of letters, digits and `. _ - : / @` (OpenRouter's `vendor/model`,
/// Ollama's `name:tag`).
pub fn model_ok(m: &str) -> bool {
    (1..=100).contains(&m.len()) && m.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-:/@".contains(&b))
}

/// One tier's backend and model.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Choice {
    pub backend: Backend,
    /// Empty: the backend's default ([`Backend::default_model`]).
    pub model: String,
    /// A local server's port on 127.0.0.1 (Ollama's 11434 when none).
    pub port: Option<u16>,
}

/// Ollama's port, a local server's when the person gives none.
pub const LOCAL_PORT: u16 = 11434;

impl Choice {
    pub fn new(backend: Backend) -> Choice {
        Choice { backend, model: String::new(), port: None }
    }

    /// The model asked of for `tier`: the one named, or the backend's default; empty when the tool picks.
    pub fn model_for(&self, tier: Tier) -> String {
        if self.model.is_empty() {
            self.backend.default_model(tier).unwrap_or("").to_string()
        } else {
            self.model.clone()
        }
    }

    fn json(&self) -> Value {
        let mut o = Map::new();
        o.insert("backend".into(), self.backend.name().into());
        if !self.model.is_empty() {
            o.insert("model".into(), self.model.clone().into());
        }
        if let Some(p) = self.port {
            o.insert("port".into(), p.into());
        }
        Value::Object(o)
    }

    /// A choice as given (by Settings or the file), checked: a known backend, a model that's a model's id, a port
    /// that's a port, and a model where the backend needs one.
    pub fn of_json(v: &Value) -> Result<Choice, String> {
        let backend = json::string(v.get("backend")).and_then(Backend::of).ok_or("not a backend Margin knows")?;
        let model = json::string(v.get("model")).unwrap_or("").trim().to_string();
        if !model.is_empty() && !model_ok(&model) {
            return Err("that isn't a model's name".into());
        }
        if model.is_empty() && backend.needs_model() {
            return Err("name the model to use".into());
        }
        let port = match v.get("port") {
            None | Some(Value::Null) => None,
            Some(p) => {
                Some(p.as_u64().and_then(|n| u16::try_from(n).ok()).filter(|&n| n > 0).ok_or("that isn't a port")?)
            }
        };
        Ok(Choice { backend, model, port: if backend == Backend::Local { port } else { None } })
    }
}

/// One question: what it's called (for the log), the instructions, the material, the schema the answer must fit,
/// and how long the answer may run.
#[derive(Clone, Debug, PartialEq)]
pub struct Ask {
    pub name: String,
    pub system: String,
    pub prompt: String,
    pub schema: Value,
    pub max_tokens: u32,
}

/// Settings' Test: a question with one right shape, small enough for any model.
pub fn test_ask() -> Ask {
    Ask {
        name: "test".into(),
        system: "You are checking that you can answer Margin in the JSON asked for. Answer only with that JSON.".into(),
        prompt: "Answer with ok set to true and word set to the one word \"ready\".".into(),
        schema: json!({
            "type": "object",
            "properties": {
                "ok": { "type": "boolean" },
                "word": { "type": "string", "maxLength": 40 }
            },
            "required": ["ok", "word"],
            "additionalProperties": false
        }),
        max_tokens: 1000,
    }
}

/// Test has a known answer. A model can follow the schema and still get the question wrong.
pub fn read_test(choice: &Choice, answer: &Answer) -> Result<Value, AiError> {
    let value = read(choice, &test_ask(), answer)?;
    if value["ok"] != true || value["word"] != "ready" {
        return Err(AiError::new(
            Trouble::Other,
            format!("{} returned valid JSON but got the test question wrong.", choice.backend.label()),
        ));
    }
    Ok(value)
}

/// What the platform is asked to do for one [`Ask`].
#[derive(Clone, Debug, PartialEq)]
pub enum Call {
    /// Send the request; when `key` names a Keychain account, read that key and send it in `auth_header`, after
    /// `auth_prefix` (`Bearer `). No key there: don't send; answer [`Answer::Failed`] `no-key`.
    Http {
        request: Request,
        key: Option<&'static str>,
        auth_header: &'static str,
        auth_prefix: &'static str,
        timeout_s: u32,
    },
    /// Run `program` (found where the person's tools are) in a new folder of its own (readable by the person only,
    /// removed after), with `files` written into it first; `{dir}` in an argument is that folder's path. `stdin` is
    /// written to it and closed. Read `stdout`, `stderr`, and `output` (a file in the folder) when named. Kill it after
    /// `timeout_s`. Never log what it prints: it may hold the person's material.
    Cli {
        program: &'static str,
        args: Vec<String>,
        stdin: String,
        files: Vec<(String, String)>,
        output: Option<String>,
        timeout_s: u32,
    },
    /// Ask the on-device model, held to `schema`, for its answer's text.
    OnDevice { system: String, prompt: String, schema: Value, timeout_s: u32 },
}

impl Call {
    pub fn to_json(&self) -> Value {
        match self {
            Call::Http { request, key, auth_header, auth_prefix, timeout_s } => json!({
                "kind": "http",
                "request": request.to_json(),
                "key": key,
                "authHeader": auth_header,
                "authPrefix": auth_prefix,
                "timeout": timeout_s,
            }),
            Call::Cli { program, args, stdin, files, output, timeout_s } => json!({
                "kind": "cli",
                "program": program,
                "args": args,
                "stdin": stdin,
                "files": files.iter().map(|(n, c)| json!({ "name": n, "text": c })).collect::<Vec<_>>(),
                "output": output,
                "timeout": timeout_s,
            }),
            Call::OnDevice { system, prompt, schema, timeout_s } => json!({
                "kind": "on-device",
                "system": system,
                "prompt": prompt,
                "schema": schema,
                "timeout": timeout_s,
            }),
        }
    }
}

/// What came back from a [`Call`].
#[derive(Clone, Debug, PartialEq)]
pub enum Answer {
    Http {
        status: u16,
        body: Vec<u8>,
    },
    Cli {
        exit: i32,
        stdout: Vec<u8>,
        stderr: Vec<u8>,
        output: Option<Vec<u8>>,
    },
    OnDevice {
        text: String,
    },
    /// It couldn't be sent or run: `no-key`, `not-installed`, `network`, `timeout`, `unavailable` (no on-device model
    /// here), or another word of the platform's, with its detail (for the log; never the material).
    Failed {
        why: String,
        detail: String,
    },
}

impl Answer {
    /// An answer as the platform hands it back (`{ kind, … }`, bodies and output in base64), or `None`.
    pub fn of_json(v: &Value) -> Option<Answer> {
        use base64::Engine;
        let b64 = |k: &str| -> Option<Vec<u8>> {
            json::string(v.get(k)).and_then(|s| base64::engine::general_purpose::STANDARD.decode(s).ok())
        };
        match json::string(v.get("kind"))? {
            "http" => Some(Answer::Http {
                status: v.get("status").and_then(Value::as_u64).and_then(|n| u16::try_from(n).ok())?,
                body: b64("body").unwrap_or_default(),
            }),
            "cli" => Some(Answer::Cli {
                exit: v.get("exit").and_then(Value::as_i64).and_then(|n| i32::try_from(n).ok())?,
                stdout: b64("stdout").unwrap_or_default(),
                stderr: b64("stderr").unwrap_or_default(),
                output: b64("output"),
            }),
            "on-device" => Some(Answer::OnDevice { text: json::string(v.get("text"))?.to_string() }),
            "failed" => Some(Answer::Failed {
                why: json::string(v.get("why")).unwrap_or("").to_string(),
                detail: json::string(v.get("detail")).unwrap_or("").to_string(),
            }),
            _ => None,
        }
    }
}

/// What went wrong, for what to do next.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Trouble {
    /// No backend chosen, or a model it needs not named.
    NotSetUp,
    /// No key kept for it.
    NoKey,
    /// The key was refused, or the CLI isn't signed in.
    SignIn,
    /// The CLI (or the on-device model) isn't on this machine.
    NotInstalled,
    /// The provider has no such model (or not for this key).
    NoModel,
    RateLimited,
    /// The provider's side failed or is overloaded; worth another try later.
    Unavailable,
    Network,
    Timeout,
    /// The model declined (its safety rules).
    Refused,
    /// The answer ran past its length.
    TooLong,
    /// The answer wasn't JSON.
    NotJson,
    /// The answer was JSON, not in the schema's shape.
    Shape,
    Other,
}

impl Trouble {
    pub fn name(self) -> &'static str {
        match self {
            Trouble::NotSetUp => "not-set-up",
            Trouble::NoKey => "no-key",
            Trouble::SignIn => "sign-in",
            Trouble::NotInstalled => "not-installed",
            Trouble::NoModel => "no-model",
            Trouble::RateLimited => "rate-limited",
            Trouble::Unavailable => "unavailable",
            Trouble::Network => "network",
            Trouble::Timeout => "timeout",
            Trouble::Refused => "refused",
            Trouble::TooLong => "too-long",
            Trouble::NotJson => "not-json",
            Trouble::Shape => "shape",
            Trouble::Other => "other",
        }
    }

    /// Whether asking once more can help (the run asks once more, then gives up).
    pub fn worth_again(self) -> bool {
        matches!(self, Trouble::Unavailable | Trouble::Network | Trouble::Timeout | Trouble::NotJson | Trouble::Shape)
    }
}

/// A failure, in words for the person (Settings, the Brief's footer) and the log alike: never a key, never the
/// material.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AiError {
    pub trouble: Trouble,
    pub message: String,
}

impl AiError {
    pub fn new(trouble: Trouble, message: impl Into<String>) -> AiError {
        AiError { trouble, message: message.into() }
    }

    pub fn to_json(&self) -> Value {
        json!({ "ok": false, "trouble": self.trouble.name(), "message": self.message, "again": self.trouble.worth_again() })
    }
}

impl std::fmt::Display for AiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

/// A provider's or a tool's own words, safe to show: control characters gone, anything shaped like a key cut out,
/// at most [`MESSAGE_MAX`] characters.
pub fn their_words(s: &str) -> String {
    let kept: Vec<String> = s
        .split_whitespace()
        .map(|w| {
            let bare = w.trim_matches(|c: char| !c.is_ascii_alphanumeric());
            let long_token = bare.len() >= 24
                && bare.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
                && bare.bytes().any(|b| b.is_ascii_digit());
            let keyish = bare.starts_with("sk-") || bare.starts_with("AIza") || long_token;
            if keyish { "…".to_string() } else { w.chars().filter(|c| !c.is_control()).collect() }
        })
        .collect();
    let joined = kept.join(" ");
    let mut cut: String = joined.chars().take(MESSAGE_MAX).collect();
    if joined.chars().count() > MESSAGE_MAX {
        cut.push('…');
    }
    cut
}

/// The [`Call`] for `ask` of `tier` on `choice`.
pub fn call(choice: &Choice, tier: Tier, ask: &Ask) -> Result<Call, AiError> {
    let model = choice.model_for(tier);
    if choice.backend.needs_model() && model.is_empty() {
        return Err(AiError::new(Trouble::NotSetUp, format!("Name the model {} should use.", choice.backend.label())));
    }
    if !model.is_empty() && !model_ok(&model) {
        return Err(AiError::new(Trouble::NotSetUp, "That isn't a model's name."));
    }
    let timeout_s = match tier {
        Tier::Small => 180,
        Tier::Large => 600,
    };
    match choice.backend {
        Backend::ClaudeCode => Ok(cli::claude_code(&model, ask, timeout_s)),
        Backend::Codex => Ok(cli::codex(&model, tier, ask, timeout_s)),
        Backend::OnDevice => Ok(Call::OnDevice {
            system: ask.system.clone(),
            prompt: ask.prompt.clone(),
            schema: schema::sendable(&ask.schema),
            timeout_s,
        }),
        b => http::request(b, &model, choice.port.unwrap_or(LOCAL_PORT), ask, timeout_s),
    }
}

/// What came back for `ask` on `choice`, read: the answer's JSON, checked against `ask.schema`.
pub fn read(choice: &Choice, ask: &Ask, answer: &Answer) -> Result<Value, AiError> {
    let text = match answer {
        Answer::Failed { why, .. } => return Err(failed(choice.backend, why)),
        Answer::Http { status, body } => http::answer_text(choice.backend, *status, body)?,
        Answer::Cli { exit, stdout, stderr, output } => {
            cli::answer_text(choice.backend, *exit, stdout, stderr, output.as_deref())?
        }
        Answer::OnDevice { text } => Text::Plain(text.clone()),
    };
    let value = match text {
        Text::Json(v) => v,
        Text::Plain(t) => schema::parse(&t).ok_or_else(|| {
            AiError::new(Trouble::NotJson, format!("{} didn't answer in JSON.", choice.backend.label()))
        })?,
    };
    schema::check(&value, &ask.schema).map_err(|why| {
        AiError::new(
            Trouble::Shape,
            format!("{}'s answer wasn't in the shape asked for: {why}.", choice.backend.label()),
        )
    })?;
    Ok(value)
}

/// An answer's text as a backend gave it: JSON already read (a CLI's structured output), or text to read.
#[derive(Clone, Debug, PartialEq)]
pub enum Text {
    Json(Value),
    Plain(String),
}

fn failed(b: Backend, why: &str) -> AiError {
    let label = b.label();
    match why {
        "no-key" => {
            AiError::new(Trouble::NoKey, format!("Add your {label} key in Settings › Smart Intelligence › AI."))
        }
        "not-installed" => match b {
            Backend::OnDevice => AiError::new(Trouble::NotInstalled, "This Mac's on-device model isn't available."),
            _ => AiError::new(Trouble::NotInstalled, format!("Margin can't find {label} on this Mac.")),
        },
        "network" => AiError::new(Trouble::Network, format!("Margin couldn't reach {label}.")),
        "timeout" => AiError::new(Trouble::Timeout, format!("{label} took too long to answer.")),
        "unavailable" => AiError::new(Trouble::Unavailable, format!("{label} isn't available right now.")),
        _ => AiError::new(Trouble::Other, format!("Margin couldn't ask {label}.")),
    }
}

// ---- the settings ----

/// The tiers' choices: none until the person picks (the Brief stays off without them).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct AiSettings {
    pub small: Option<Choice>,
    pub large: Option<Choice>,
}

impl AiSettings {
    pub fn get(&self, tier: Tier) -> Option<&Choice> {
        match tier {
            Tier::Small => self.small.as_ref(),
            Tier::Large => self.large.as_ref(),
        }
    }

    pub fn json(&self) -> Value {
        let mut o = Map::new();
        for t in Tier::ALL {
            o.insert(t.name().into(), self.get(t).map(Choice::json).unwrap_or(Value::Null));
        }
        Value::Object(o)
    }
}

/// `brief/ai.json`: which backend and model each tier uses. Never a key (the Keychain holds those).
#[derive(Debug)]
pub struct AiStore {
    path: Option<PathBuf>,
    settings: AiSettings,
    read: bool,
}

impl AiStore {
    pub fn beside(root: &Path) -> AiStore {
        AiStore { path: Some(root.join(FILE)), settings: AiSettings::default(), read: false }
    }

    pub fn in_memory() -> AiStore {
        AiStore { path: None, settings: AiSettings::default(), read: true }
    }

    pub fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    fn ensure_read(&mut self) {
        if self.read {
            return;
        }
        self.read = true;
        if let Some(path) = self.path.as_deref()
            && let Ok(Some(v)) = super::read_json(path)
            && json::int(v.get("version")) == Some(1)
        {
            for t in Tier::ALL {
                // One that doesn't check out is left out (the person picks again), never guessed.
                let c = v.get(t.name()).and_then(|c| Choice::of_json(c).ok());
                match t {
                    Tier::Small => self.settings.small = c,
                    Tier::Large => self.settings.large = c,
                }
            }
        }
    }

    pub fn settings(&mut self) -> AiSettings {
        self.ensure_read();
        self.settings.clone()
    }

    /// Commit the choice in memory only once a restart would see the same settings.
    pub fn set(&mut self, tier: Tier, choice: Option<Choice>) -> std::io::Result<()> {
        let mut next = self.settings();
        match tier {
            Tier::Small => next.small = choice,
            Tier::Large => next.large = choice,
        }
        if let Some(path) = self.path.as_deref() {
            let mut o = next.json();
            o["version"] = 1.into();
            write_atomically(&crate::data::sorted_json(&o), path)?;
        }
        self.settings = next;
        Ok(())
    }

    pub fn clear(&mut self) -> String {
        self.ensure_read();
        self.settings = AiSettings::default();
        match self.path.as_deref().map(super::remove_with_backup) {
            Some(Err(k)) => format!("brief: the AI settings cleared; their file not removed ({k})"),
            _ => "brief: the AI settings cleared".into(),
        }
    }
}

#[cfg(test)]
pub(crate) mod fake;

#[cfg(test)]
#[path = "mod_tests.rs"]
mod tests;
