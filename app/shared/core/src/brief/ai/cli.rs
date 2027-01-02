//! The installed CLIs, run with the person's own sign-in (Margin never reads it): Claude Code (`claude -p`) and Codex
//! (`codex exec`). Each runs in a new empty folder, told to use no tools where the tool can be told: Claude Code with
//! no tools, no MCP servers, no settings and no session kept (`--tools ""`, `--strict-mcp-config`,
//! `--setting-sources ""`, `--no-session-persistence`); Codex in its read-only sandbox, its user config and rules not
//! loaded, web search off, no session kept (`--sandbox read-only`, `--ignore-user-config`, `--ignore-rules`,
//! `--ephemeral`). Both answer in the schema (`--json-schema`, `--output-schema`). Seen by hand on 2026-12-11: Codex
//! 0.172.0 answered `{"answer":"Hi","n":3}` in its schema; Claude Code 2.1.334's result's shape (`is_error`, `result`,
//! `structured_output`) read from a run whose sign-in had ended.
//!
//! What a CLI prints may hold the person's material (Codex echoes the prompt): only the answer and an error's own line
//! are read from it, and the platform logs none of it.

use serde_json::Value;

use super::{AiError, Ask, Backend, Call, Text, Tier, Trouble, their_words};
use crate::json;

/// Claude Code's run: the system prompt and the schema as arguments, the material on stdin, its result as JSON.
pub fn claude_code(model: &str, ask: &Ask, timeout_s: u32) -> Call {
    let schema = super::schema::sendable(&ask.schema).to_string();
    let mut args: Vec<String> = [
        "-p",
        "--output-format",
        "json",
        "--json-schema",
        &schema,
        "--system-prompt",
        &ask.system,
        "--tools",
        "",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--disable-slash-commands",
        "--no-session-persistence",
    ]
    .into_iter()
    .map(String::from)
    .collect();
    if !model.is_empty() {
        args.extend(["--model".to_string(), model.to_string()]);
    }
    Call::Cli { program: "claude", args, stdin: ask.prompt.clone(), files: Vec::new(), output: None, timeout_s }
}

/// Codex's run: the schema in a file, the answer to a file, the instructions ahead of the material on stdin (`codex
/// exec` takes no system prompt). The small tier asks for little reasoning.
pub fn codex(model: &str, tier: Tier, ask: &Ask, timeout_s: u32) -> Call {
    let mut args: Vec<String> = [
        "exec",
        "--output-schema",
        "{dir}/schema.json",
        "--output-last-message",
        "{dir}/answer.json",
        "--sandbox",
        "read-only",
        "--skip-git-repo-check",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "-c",
        "web_search=\"disabled\"",
        "--color",
        "never",
    ]
    .into_iter()
    .map(String::from)
    .collect();
    if tier == Tier::Small {
        args.extend(["-c".to_string(), "model_reasoning_effort=\"low\"".to_string()]);
    }
    if !model.is_empty() {
        args.extend(["--model".to_string(), model.to_string()]);
    }
    args.push("-".into());
    Call::Cli {
        program: "codex",
        args,
        stdin: format!("{}\n\n{}", ask.system, ask.prompt),
        files: vec![("schema.json".into(), super::schema::sendable(&ask.schema).to_string())],
        output: Some("answer.json".into()),
        timeout_s,
    }
}

/// Whether a tool's words are about its sign-in.
fn about_sign_in(s: &str) -> bool {
    let l = s.to_lowercase();
    ["auth", "log in", "login", "sign in", "signed in", "api key", "credential", "401"].iter().any(|w| l.contains(w))
}

/// The line of a tool's stderr that says what went wrong (`Error: …`), never the rest (it may echo the material).
fn error_line(stderr: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(stderr);
    let line = text
        .lines()
        .rev()
        .map(str::trim)
        .find(|l| l.starts_with("Error") || l.starts_with("ERROR") || l.starts_with("error:"))?;
    let w = their_words(line);
    (!w.is_empty()).then_some(w)
}

/// The answer from a CLI's run, or what went wrong.
pub fn answer_text(
    b: Backend,
    exit: i32,
    stdout: &[u8],
    stderr: &[u8],
    output: Option<&[u8]>,
) -> Result<Text, AiError> {
    let label = b.label();
    match b {
        Backend::ClaudeCode => {
            // `--output-format json` prints one result object, an error included (with a non-zero exit).
            let Some(v) = serde_json::from_slice::<Value>(stdout).ok().filter(Value::is_object) else {
                let why = error_line(stderr);
                return Err(match why {
                    Some(w) if about_sign_in(&w) => AiError::new(
                        Trouble::SignIn,
                        format!("{label} isn't signed in: run claude in Terminal to sign in ({w})."),
                    ),
                    Some(w) => AiError::new(Trouble::Other, format!("{label} stopped ({w}).")),
                    None => AiError::new(Trouble::Other, format!("{label} stopped without an answer (exit {exit}).")),
                });
            };
            if json::boolean(v.get("is_error")) == Some(true) || exit != 0 {
                let said = json::string(v.get("result")).map(their_words).unwrap_or_default();
                let subtype = json::string(v.get("subtype")).unwrap_or("");
                return Err(if about_sign_in(&said) {
                    AiError::new(
                        Trouble::SignIn,
                        format!("{label} isn't signed in: run claude in Terminal to sign in ({said})."),
                    )
                } else if subtype == "error_max_structured_output_retries" {
                    AiError::new(Trouble::Shape, format!("{label} couldn't answer in the shape asked for."))
                } else if said.is_empty() {
                    AiError::new(Trouble::Other, format!("{label} stopped without an answer."))
                } else {
                    AiError::new(Trouble::Other, format!("{label} stopped ({said})."))
                });
            }
            if let Some(s) = v.get("structured_output").filter(|s| s.is_object()) {
                return Ok(Text::Json(s.clone()));
            }
            match json::string(v.get("result")) {
                Some(t) if !t.trim().is_empty() => Ok(Text::Plain(t.to_string())),
                _ => Err(AiError::new(Trouble::NotJson, format!("{label} gave an empty answer."))),
            }
        }
        Backend::Codex => {
            if exit != 0 {
                return Err(match error_line(stderr) {
                    Some(w) if about_sign_in(&w) => AiError::new(
                        Trouble::SignIn,
                        format!("{label} isn't signed in: run codex in Terminal to sign in ({w})."),
                    ),
                    Some(w) => AiError::new(Trouble::Other, format!("{label} stopped ({w}).")),
                    None => AiError::new(Trouble::Other, format!("{label} stopped without an answer (exit {exit}).")),
                });
            }
            // The answer file, else its last message on stdout.
            let text = output.filter(|o| !o.is_empty()).unwrap_or(stdout);
            let t = String::from_utf8_lossy(text).trim().to_string();
            if t.is_empty() {
                return Err(AiError::new(Trouble::NotJson, format!("{label} gave an empty answer.")));
            }
            Ok(Text::Plain(t))
        }
        other => Err(AiError::new(Trouble::Other, format!("{} isn't a CLI.", other.label()))),
    }
}

#[cfg(test)]
#[path = "cli_tests.rs"]
mod tests;
