// ai/mod.rs: choices checked as given; a call made for each backend; every backend's good answer read back through
// the fake; the platform's failures in words; the answer held to its schema; the settings' file (never a key).

use serde_json::json;

use super::fake::{Fake, Reply, wrapped};
use super::*;

#[test]
fn names_read_back() {
    for b in Backend::ALL {
        assert_eq!(Backend::of(b.name()), Some(b));
    }
    for t in Tier::ALL {
        assert_eq!(Tier::of(t.name()), Some(t));
    }
    assert!(model_ok("claude-haiku-5-5") && model_ok("anthropic/claude-opus-5-5") && model_ok("llama3.3:70b"));
    assert!(!model_ok("") && !model_ok("a b") && !model_ok("a?b") && !model_ok(&"m".repeat(101)));
}

#[test]
fn choices_checked_as_given() {
    let c = Choice::of_json(&json!({ "backend": "anthropic", "model": " claude-haiku-5-5 " })).unwrap();
    assert_eq!((c.backend, c.model.as_str(), c.port), (Backend::Anthropic, "claude-haiku-5-5", None));
    assert_eq!(c.model_for(Tier::Large), "claude-haiku-5-5");
    assert_eq!(Choice::new(Backend::Anthropic).model_for(Tier::Large), "claude-opus-5-5");
    assert_eq!(Choice::new(Backend::ClaudeCode).model_for(Tier::Small), "", "the tool's own");
    assert!(Choice::of_json(&json!({ "backend": "nope" })).is_err());
    assert!(Choice::of_json(&json!({ "backend": "openai", "model": "a b" })).is_err());
    assert_eq!(Choice::of_json(&json!({ "backend": "local" })).unwrap_err(), "name the model to use");
    assert_eq!(
        Choice::of_json(&json!({ "backend": "local", "model": "m", "port": 0 })).unwrap_err(),
        "that isn't a port"
    );
    assert_eq!(Choice::of_json(&json!({ "backend": "local", "model": "m", "port": 1234 })).unwrap().port, Some(1234));
    assert_eq!(
        Choice::of_json(&json!({ "backend": "openai", "port": 1234 })).unwrap().port,
        None,
        "a port for a local server only"
    );
}

#[test]
fn every_backend_asked_and_read() {
    for b in Backend::ALL {
        let mut fake = Fake::new(b).on("test", vec![Reply::Json(json!({ "ok": true, "word": "ready" }))]);
        assert_eq!(fake.ask(Tier::Small, &test_ask()), Ok(json!({ "ok": true, "word": "ready" })), "{b:?}");
        assert_eq!(fake.asked, [("test".to_string(), Tier::Small)]);
        let c = call(&fake.choice, Tier::Large, &test_ask()).unwrap();
        let kind = c.to_json()["kind"].as_str().unwrap().to_string();
        let want = match b {
            Backend::ClaudeCode | Backend::Codex => "cli",
            Backend::OnDevice => "on-device",
            _ => "http",
        };
        assert_eq!(kind, want, "{b:?}");
    }
}

#[test]
fn answers_held_to_the_schema() {
    for b in [Backend::Anthropic, Backend::ClaudeCode, Backend::Codex, Backend::OnDevice] {
        let mut fake = Fake::new(b).on(
            "test",
            vec![
                Reply::Json(json!({ "ok": "yes", "word": "ready" })),
                Reply::Text("Sure! Here it is.".into()),
                Reply::Json(json!({ "ok": true, "word": "w".repeat(41) })),
                Reply::Text("```json\n{\"ok\":true,\"word\":\"ready\"}\n```".into()),
            ],
        );
        let e = fake.ask(Tier::Small, &test_ask()).unwrap_err();
        assert_eq!(e.trouble, Trouble::Shape, "{b:?}");
        assert!(e.message.ends_with("ok is string, not boolean."), "{}", e.message);
        assert_eq!(fake.ask(Tier::Small, &test_ask()).unwrap_err().trouble, Trouble::NotJson, "{b:?}");
        assert_eq!(fake.ask(Tier::Small, &test_ask()).unwrap_err().trouble, Trouble::Shape, "{b:?}");
        assert!(fake.ask(Tier::Small, &test_ask()).is_ok(), "{b:?}: a fenced answer read");
    }
    assert!(Trouble::Shape.worth_again() && !Trouble::SignIn.worth_again());
}

#[test]
fn the_platforms_failures_in_words() {
    let fail = |b: Backend, why: &str| {
        let failed = Answer::Failed { why: why.into(), detail: "secret detail".into() };
        let mut fake = Fake::new(b).on("test", vec![Reply::Raw(failed)]);
        fake.ask(Tier::Small, &test_ask()).unwrap_err()
    };
    let e = fail(Backend::Anthropic, "no-key");
    assert_eq!(
        (e.trouble, e.message.as_str()),
        (Trouble::NoKey, "Add your Anthropic API key in Settings › Smart Intelligence › AI.")
    );
    assert_eq!(fail(Backend::Codex, "not-installed").message, "Margin can't find Codex on this Mac.");
    assert_eq!(fail(Backend::OnDevice, "not-installed").message, "This Mac's on-device model isn't available.");
    assert_eq!(fail(Backend::Local, "network").trouble, Trouble::Network);
    assert_eq!(fail(Backend::Google, "timeout").trouble, Trouble::Timeout);
    assert!(!fail(Backend::Google, "whatever").message.contains("secret"));
    assert_eq!(fail(Backend::Google, "whatever").to_json()["trouble"], "other");
}

#[test]
fn a_backend_that_needs_a_model_says_so() {
    let e = call(&Choice::new(Backend::OpenRouter), Tier::Small, &test_ask()).unwrap_err();
    assert_eq!((e.trouble, e.message.as_str()), (Trouble::NotSetUp, "Name the model OpenRouter should use."));
}

#[test]
fn calls_and_answers_cross_to_the_platform() {
    use base64::Engine;
    let c = call(&Choice::new(Backend::Codex), Tier::Small, &test_ask()).unwrap().to_json();
    assert_eq!(c["program"], "codex");
    assert_eq!(c["files"][0]["name"], "schema.json");
    assert_eq!(c["output"], "answer.json");
    let c = call(&Choice::new(Backend::Anthropic), Tier::Small, &test_ask()).unwrap().to_json();
    assert_eq!((c["key"].as_str(), c["authHeader"].as_str()), (Some("anthropic"), Some("x-api-key")));
    assert!(c["request"]["body"].is_string(), "the body in base64");

    let b64 = |b: &[u8]| base64::engine::general_purpose::STANDARD.encode(b);
    let http = Answer::of_json(&json!({ "kind": "http", "status": 200, "body": b64(b"{}") })).unwrap();
    assert_eq!(http, Answer::Http { status: 200, body: b"{}".to_vec() });
    let cli = Answer::of_json(&json!({ "kind": "cli", "exit": 0, "stdout": b64(b"x"), "output": b64(b"y") })).unwrap();
    assert_eq!(cli, Answer::Cli { exit: 0, stdout: b"x".to_vec(), stderr: Vec::new(), output: Some(b"y".to_vec()) });
    assert_eq!(
        Answer::of_json(&json!({ "kind": "on-device", "text": "t" })),
        Some(Answer::OnDevice { text: "t".into() })
    );
    assert_eq!(Answer::of_json(&json!({ "kind": "http" })), None);
    assert_eq!(Answer::of_json(&json!({ "kind": "nope" })), None);
    // The fake's wrapping is the real readers' input.
    assert!(matches!(wrapped(Backend::Codex, "{}"), Answer::Cli { exit: 0, .. }));
}

#[test]
fn their_words_without_keys() {
    assert_eq!(their_words("Bad key sk-ant-api03-abcdef given"), "Bad key … given");
    assert_eq!(their_words("key AIzaSyA-1234567890abcdefghij is invalid"), "key … is invalid");
    assert_eq!(their_words("token 4f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c used"), "token … used");
    assert_eq!(their_words("a\u{0007}b   c"), "ab c");
    assert_eq!(their_words(&"word ".repeat(100)).chars().count(), MESSAGE_MAX + 1);
}

#[test]
fn settings_written_read_back_never_a_key() {
    let dir = tempfile::tempdir().unwrap();
    let mut s = AiStore::beside(dir.path());
    assert_eq!(s.settings(), AiSettings::default(), "nothing chosen at first");
    s.set(Tier::Small, Some(Choice::new(Backend::Codex))).unwrap();
    let local = Choice::of_json(&json!({ "backend": "local", "model": "qwen3:32b", "port": 1234 })).unwrap();
    s.set(Tier::Large, Some(local)).unwrap();
    let path = dir.path().join(FILE);
    let text = std::fs::read_to_string(&path).unwrap();
    assert!(!text.to_lowercase().contains("key"), "{text}");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
    }
    let mut back = AiStore::beside(dir.path());
    let got = back.settings();
    assert_eq!(got.small.as_ref().map(|c| c.backend), Some(Backend::Codex));
    assert_eq!(got.large.as_ref().map(|c| (c.model.as_str(), c.port)), Some(("qwen3:32b", Some(1234))));
    assert_eq!(got.json()["small"], json!({ "backend": "codex" }));

    // One that doesn't check out is left out, the other kept.
    let mixed = json!({ "version": 1, "small": { "backend": "nope" }, "large": { "backend": "anthropic" } });
    std::fs::write(&path, mixed.to_string()).unwrap();
    let got = AiStore::beside(dir.path()).settings();
    assert_eq!((got.small, got.large.map(|c| c.backend)), (None, Some(Backend::Anthropic)));

    assert_eq!(back.clear(), "brief: the AI settings cleared");
    assert!(!path.exists());
    AiStore::in_memory().set(Tier::Small, None).unwrap();
}

#[test]
fn test_needs_the_right_answer_from_every_provider() {
    for b in Backend::ALL {
        let c = Choice::new(b);
        let ready = wrapped(b, r#"{"word":"ready","ok":true}"#);
        assert!(read_test(&c, &ready).is_ok(), "{b:?}");
        for wrong in [r#"{"ok":false,"word":"ready"}"#, r#"{"ok":true,"word":"other"}"#] {
            let e = read_test(&c, &wrapped(b, wrong)).unwrap_err();
            assert_eq!(e.trouble, Trouble::Other, "{b:?}");
            assert!(!e.message.contains("other"));
        }
    }
}

#[test]
fn a_failed_write_leaves_the_old_choice_in_use() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = AiStore::beside(dir.path());
    let path = dir.path().join("brief");
    std::fs::write(path, "not a folder").unwrap();
    assert!(store.set(Tier::Small, Some(Choice::new(Backend::OnDevice))).is_err());
    assert_eq!(store.settings(), AiSettings::default());
}
