// cli.rs: each CLI's run (no tools, no settings or session kept, the schema given, the model when named) and its
// results: Claude Code's result object (structured output, an error, a sign-in that ended, as recorded on 2026-12-11),
// Codex's answer file and its error line, never the echoed material.

use serde_json::json;

use super::*;
use crate::brief::ai::test_ask;

type Run = (&'static str, Vec<String>, String, Vec<(String, String)>, Option<String>);

fn args_of(c: &Call) -> Run {
    match c {
        Call::Cli { program, args, stdin, files, output, .. } => {
            (*program, args.clone(), stdin.clone(), files.clone(), output.clone())
        }
        other => panic!("not a CLI run: {other:?}"),
    }
}

fn after<'a>(args: &'a [String], flag: &str) -> Option<&'a str> {
    args.iter().position(|a| a == flag).and_then(|i| args.get(i + 1)).map(String::as_str)
}

#[test]
fn claude_code_runs_with_no_tools() {
    let (program, args, stdin, files, output) = args_of(&claude_code("", &test_ask(), 60));
    assert_eq!(program, "claude");
    assert_eq!(after(&args, "--tools"), Some(""));
    assert_eq!(after(&args, "--setting-sources"), Some(""));
    assert_eq!(after(&args, "--output-format"), Some("json"));
    for f in ["-p", "--strict-mcp-config", "--no-session-persistence", "--disable-slash-commands"] {
        assert!(args.iter().any(|a| a == f), "{f}");
    }
    let schema: Value = serde_json::from_str(after(&args, "--json-schema").unwrap()).unwrap();
    assert_eq!(schema["required"], json!(["ok", "word"]));
    assert!(!schema.to_string().contains("maxLength"));
    assert!(after(&args, "--system-prompt").unwrap().contains("JSON"));
    assert!(!args.iter().any(|a| a == "--model"), "the tool's own model when none is named");
    assert!(stdin.contains("ready") && files.is_empty() && output.is_none());
    let (_, args, ..) = args_of(&claude_code("claude-haiku-5-5", &test_ask(), 60));
    assert_eq!(after(&args, "--model"), Some("claude-haiku-5-5"));
}

#[test]
fn codex_runs_read_only_with_its_schema_in_a_file() {
    let (program, args, stdin, files, output) = args_of(&codex("", Tier::Small, &test_ask(), 60));
    assert_eq!(program, "codex");
    assert_eq!(args.first().map(String::as_str), Some("exec"));
    assert_eq!(args.last().map(String::as_str), Some("-"), "the prompt on stdin");
    assert_eq!(after(&args, "--sandbox"), Some("read-only"));
    assert_eq!(after(&args, "--output-schema"), Some("{dir}/schema.json"));
    assert_eq!(after(&args, "--output-last-message"), Some("{dir}/answer.json"));
    for f in ["--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check"] {
        assert!(args.iter().any(|a| a == f), "{f}");
    }
    assert!(args.iter().any(|a| a == "web_search=\"disabled\""));
    assert!(args.iter().any(|a| a == "model_reasoning_effort=\"low\""));
    assert_eq!(files.len(), 1);
    assert_eq!(files[0].0, "schema.json");
    assert_eq!(output.as_deref(), Some("answer.json"));
    assert!(stdin.starts_with("You are checking") && stdin.contains("ready"), "instructions, then the material");
    let (_, args, ..) = args_of(&codex("gpt-6.2-sol", Tier::Large, &test_ask(), 60));
    assert_eq!(after(&args, "--model"), Some("gpt-6.2-sol"));
    assert!(!args.iter().any(|a| a.contains("reasoning_effort")));
}

#[test]
fn claude_codes_results() {
    let ok = json!({ "type": "result", "subtype": "success", "is_error": false, "result": "", "structured_output": { "ok": true, "word": "ready" } });
    let got = answer_text(Backend::ClaudeCode, 0, ok.to_string().as_bytes(), b"", None);
    assert_eq!(got, Ok(Text::Json(json!({ "ok": true, "word": "ready" }))));
    let text_only = json!({ "type": "result", "subtype": "success", "is_error": false, "result": "{\"ok\":true}" });
    assert_eq!(
        answer_text(Backend::ClaudeCode, 0, text_only.to_string().as_bytes(), b"", None),
        Ok(Text::Plain("{\"ok\":true}".into()))
    );

    // As recorded on this Mac, its sign-in ended (2026-12-11).
    let ended = json!({
        "type": "result", "subtype": "success", "is_error": true, "terminal_reason": "api_error",
        "result": "Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again, or use `claude setup-token` and set CLAUDE_CODE_OAUTH_TOKEN for unattended jobs",
    });
    let e = answer_text(Backend::ClaudeCode, 1, ended.to_string().as_bytes(), b"", None).unwrap_err();
    assert_eq!(e.trouble, Trouble::SignIn);
    assert!(e.message.starts_with("Claude Code isn't signed in: run claude in Terminal"), "{}", e.message);

    let shape =
        json!({ "type": "result", "subtype": "error_max_structured_output_retries", "is_error": true, "result": "" });
    let e = answer_text(Backend::ClaudeCode, 1, shape.to_string().as_bytes(), b"", None).unwrap_err();
    assert_eq!(e.trouble, Trouble::Shape);
    let e = answer_text(Backend::ClaudeCode, 1, b"", b"error: unknown option '--json-schema'\n", None).unwrap_err();
    assert_eq!(
        (e.trouble, e.message.as_str()),
        (Trouble::Other, "Claude Code stopped (error: unknown option '--json-schema').")
    );
}

#[test]
fn codexs_results_never_the_material() {
    let out = br#"{"answer":"Hi","n":3}"#;
    let stderr = b"user\nSay hi in one word.\n\ncodex\n{\"answer\":\"Hi\"}\ntokens used\n14,141\n";
    assert_eq!(
        answer_text(Backend::Codex, 0, b"", stderr, Some(out)),
        Ok(Text::Plain(r#"{"answer":"Hi","n":3}"#.into()))
    );
    assert_eq!(answer_text(Backend::Codex, 0, out, stderr, None), Ok(Text::Plain(r#"{"answer":"Hi","n":3}"#.into())));
    // As recorded on this Mac: a flag it doesn't know.
    let e =
        answer_text(Backend::Codex, 1, b"", b"Error: Unknown feature flag: no_such_feature_xyz\n", None).unwrap_err();
    assert_eq!(e.message, "Codex stopped (Error: Unknown feature flag: no_such_feature_xyz).");
    let e = answer_text(
        Backend::Codex,
        1,
        b"",
        b"user\nmy private mail text\nError: Not logged in. Run codex login.\n",
        None,
    )
    .unwrap_err();
    assert_eq!(e.trouble, Trouble::SignIn);
    assert!(!e.message.contains("private"), "{}", e.message);
    let e = answer_text(Backend::Codex, 2, b"", b"user\nmy private mail text\n", None).unwrap_err();
    assert_eq!(e.message, "Codex stopped without an answer (exit 2).");
    assert_eq!(answer_text(Backend::Codex, 0, b"  ", b"", Some(b"")).unwrap_err().trouble, Trouble::NotJson);
}
