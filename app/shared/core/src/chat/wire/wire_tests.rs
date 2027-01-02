//! Every wire played against recorded lines (`samples/`: made up like the tools' own, nobody's names in them), as they
//! come and cut in other places.
//!
//! In a sample: `#` the AI and what it shows, `?` a question, `!` Stop, `%` how much is used, `>` what has to be written
//! next (at least these fields), `<` what comes, `=` what it means.

use super::*;
use crate::chat::providers::{PROVIDERS, provider};
use serde_json::json;

const SAMPLES: &[(&str, &str)] = &[
    ("claude-good", include_str!("samples/claude-good.txt")),
    ("claude-stopped", include_str!("samples/claude-stopped.txt")),
    ("claude-troubles", include_str!("samples/claude-troubles.txt")),
    ("codex-good", include_str!("samples/codex-good.txt")),
    ("codex-troubles", include_str!("samples/codex-troubles.txt")),
    ("codex-signed-out", include_str!("samples/codex-signed-out.txt")),
    ("codex-old", include_str!("samples/codex-old.txt")),
    ("gemini-good", include_str!("samples/gemini-good.txt")),
    ("gemini-offline", include_str!("samples/gemini-offline.txt")),
    ("grok-signed-out", include_str!("samples/grok-signed-out.txt")),
    ("copilot-good", include_str!("samples/copilot-good.txt")),
    ("copilot-usage", include_str!("samples/copilot-usage.txt")),
    ("anthropic-good", include_str!("samples/anthropic-good.txt")),
    ("openai-troubles", include_str!("samples/openai-troubles.txt")),
    ("local-good", include_str!("samples/local-good.txt")),
];

fn setup() -> Setup {
    Setup {
        system: "You help.".into(),
        model: "small".into(),
        dir: "/tmp/harbor/work".into(),
        home: "/tmp/harbor/home".into(),
        app: "Harbor".into(),
        version: "1.0".into(),
        opening: "```harbor-abc234".into(),
        port: 11434,
        server: None,
        ..Setup::default()
    }
}

/// What was written, as JSON.
fn written(o: &Out) -> Value {
    match o {
        Out::Line(l) => serde_json::from_str(l).unwrap(),
        Out::Raw(t) => {
            let (head, body) = t.split_once("\r\n\r\n").unwrap();
            assert_eq!(head, format!("Content-Length: {}", body.len()));
            serde_json::from_str(body).unwrap()
        }
        Out::Http(v) | Out::Apple(v) => v.clone(),
        Out::Drop => "drop".into(),
    }
}

/// Every field of `least` is in `v`, the same.
fn holds(v: &Value, least: &Value) -> bool {
    match (v, least) {
        (Value::Object(v), Value::Object(least)) => least.iter().all(|(k, l)| v.get(k).is_some_and(|v| holds(v, l))),
        (Value::Array(v), Value::Array(least)) => {
            v.len() == least.len() && v.iter().zip(least).all(|(v, l)| holds(v, l))
        }
        _ => v == least,
    }
}

fn play(name: &str, text: &str, long: usize) {
    let id = text.trim_start_matches("# ").split(':').next().unwrap();
    let mut w = wire(provider(id).unwrap(), setup());
    let framed = w.launch().map_or(Framed::Lines, |l| l.framed);
    let mut messages = Messages::new(framed);
    let mut out: std::collections::VecDeque<Out> = w.begin().into();
    let mut heard: std::collections::VecDeque<Heard> = Default::default();
    for (n, line) in text.lines().enumerate().skip(1) {
        let at = format!("{name}:{} {}", n + 1, line.chars().take(90).collect::<String>());
        let rest = line.get(2..).unwrap_or("");
        match line.chars().next().unwrap_or('#') {
            '?' => out.extend(w.ask(&Question { whole: rest.into(), wish: rest.into(), ..Question::default() })),
            '!' => out.extend(w.stop()),
            '%' => out.extend(w.usage()),
            '>' => {
                let least: Value = serde_json::from_str(rest).unwrap();
                let v = written(&out.pop_front().unwrap_or_else(|| panic!("{at}: nothing was written")));
                assert!(holds(&v, &least), "{at}: {v}");
            }
            '<' => {
                let _: Value = serde_json::from_str(rest).unwrap_or_else(|e| panic!("{at}: {e}"));
                let mut more = Vec::new();
                if w.launch().is_none() {
                    heard.extend(w.heard(rest, &mut more));
                } else {
                    let text = match framed {
                        Framed::Lines => format!("{rest}\n"),
                        Framed::Length => format!("Content-Length: {}\r\n\r\n{rest}", rest.len()),
                    };
                    let chars: Vec<char> = text.chars().collect();
                    for part in chars.chunks(long) {
                        for m in messages.push(&part.iter().collect::<String>()) {
                            heard.extend(w.heard(&m, &mut more));
                        }
                    }
                }
                out.extend(more);
            }
            '=' => {
                let said = heard.pop_front().map(|h| format!("{h:?}")).unwrap_or_default();
                assert_eq!(said, rest, "{at}");
            }
            _ => {}
        }
    }
    assert!(heard.is_empty(), "{name}: more was heard: {heard:?}");
    assert!(out.is_empty(), "{name}: more was written: {out:?}");
}

#[test]
fn every_sample_means_what_it_says_however_its_cut() {
    for (name, text) in SAMPLES {
        for long in [usize::MAX, 1, 7, 64] {
            play(name, text, long);
        }
    }
}

#[test]
fn whatever_comes_nothing_breaks() {
    // (No JSON, half of it, other kinds, a line of a megabyte: passed over, and the next good one still counts.)
    let big = format!("{{\"type\":\"{}\"}}", "x".repeat(1_000_000));
    let odd = [
        "",
        "null",
        "[]",
        "{",
        "7",
        "\"text\"",
        "{\"type\":7}",
        "{\"id\":\"x\",\"result\":null}",
        "{\"method\":null}",
        "{\"id\":1}",
        "\u{0}\u{1}",
        &big,
    ];
    for p in PROVIDERS {
        let mut w = wire(p, setup());
        let mut out = w.begin();
        out.extend(w.ask(&Question { whole: "Hello".into(), wish: "Hello".into(), ..Question::default() }));
        for line in odd {
            w.heard(line, &mut out);
        }
        out.extend(w.stop());
    }
    let mut m = Messages::new(Framed::Lines);
    let long = "y".repeat(5 * 1024 * 1024);
    assert!(m.push(&long).is_empty() && m.push(&long).is_empty());
    assert_eq!(m.push("\n{\"a\":1}\n"), ["{\"a\":1}"], "a line too long is dropped, the next one isn't");
    let mut m = Messages::new(Framed::Length);
    assert_eq!(
        m.push("a log line\nContent-Length: 2\r\n\r\n{}Content-Length: x\r\n\r\nContent-Length: 2\r\n\r\n[]"),
        ["{}", "[]"]
    );
}

#[test]
fn nothing_of_the_persons_is_started_with_it() {
    for p in PROVIDERS.iter().filter(|p| p.tool.is_some()) {
        let l = wire(p, setup()).launch().unwrap();
        let args = l.args.join(" ");
        match p.id {
            "claude" => {
                for switch in [
                    "--tools ",
                    "--strict-mcp-config",
                    "--setting-sources ",
                    "--no-session-persistence",
                    "--disable-slash-commands",
                    "--permission-prompts none",
                ] {
                    assert!(args.contains(switch), "{switch}");
                }
            }
            "copilot" => assert!(args.contains("--sync-session=off")),
            "gemini" => assert!(args.contains("--gemini-dir /tmp/harbor/home") && l.files[0].1.contains("tools: []")),
            "grok" => assert!(l.env.iter().any(|(k, v)| k == "GROK_HOME" && v == "/tmp/harbor/home")),
            _ => {}
        }
        for word in ["bypass", "dangerously", "auto-approve", "yolo", "resume", "continue"] {
            assert!(!args.contains(word), "{}: {word}", p.id);
        }
    }
}

#[test]
fn signing_in_by_its_wire_gives_the_page() {
    let mut w = wire(provider("chatgpt").unwrap(), setup());
    let mut out = w.sign_in();
    assert!(w.heard("{\"id\":1,\"result\":{}}", &mut out).is_empty());
    assert!(w.heard("{\"id\":2,\"result\":{\"account\":null}}", &mut out).is_empty());
    assert!(holds(
        &written(out.last().unwrap()),
        &json!({ "method": "account/login/start", "params": { "type": "chatgpt" } })
    ));
    let page = w.heard(
        "{\"id\":3,\"result\":{\"loginId\":\"l\",\"authUrl\":\"https://auth.openai.com/oauth/authorize?x=1\"}}",
        &mut out,
    );
    assert_eq!(page, [Heard::SignIn { page: "https://auth.openai.com/oauth/authorize?x=1".into(), code: None }]);
    let done = w.heard("{\"method\":\"account/login/completed\",\"params\":{\"success\":true}}", &mut out);
    assert_eq!(done, [Heard::SignedIn]);
}

#[test]
fn a_programs_words_say_what_went_wrong() {
    let is = |said: &str| Trouble::from_words(said).name();
    assert_eq!(is("Error: Not logged in · Please run /login"), "signed_out");
    assert_eq!(is("You've hit your limit · resets 3pm"), "used_up");
    assert_eq!(is("getaddrinfo ENOTFOUND api.example.com"), "offline");
    assert_eq!(is("error: unknown option '--no-chrome'"), "too_old");
    assert_eq!(is("API Error: 529 overloaded"), "busy");
    assert_eq!(is("There's an issue with the selected model"), "model_gone");
    assert_eq!(is("something else"), "other");
}

#[test]
fn questions_wait_for_a_private_chat_on_the_right_account() {
    for (account, thread, expected) in [
        (json!({ "type": "apiKey" }), None, Trouble::SignedOut),
        (json!({ "type": "chatgpt" }), Some(json!({ "id": "x", "path": "saved" })), Trouble::TooOld),
        (json!({ "type": "chatgpt" }), Some(json!({ "id": "x", "ephemeral": false })), Trouble::TooOld),
    ] {
        let mut w = wire(provider("chatgpt").unwrap(), setup());
        let mut out = w.begin();
        out.extend(w.ask(&Question { whole: "A private question".into(), ..Question::default() }));
        w.heard(r#"{"id":1,"result":{}}"#, &mut out);
        let mut heard = w.heard(&json!({ "id": 2, "result": { "account": account } }).to_string(), &mut out);
        if let Some(thread) = thread {
            heard.extend(w.heard(
                &json!({ "id": 3, "result": { "isolatedDynamicTools": true, "thread": thread } }).to_string(),
                &mut out,
            ));
        }
        assert_eq!(heard, [Heard::Trouble(expected)]);
        assert!(out.iter().all(|o| written(o)["method"] != "turn/start"));
    }
    let mut w = wire(provider("claude").unwrap(), setup());
    let mut out = w.begin();
    assert!(w.ask(&Question { whole: "A private question".into(), ..Question::default() }).is_empty());
    let said = r#"{"type":"control_response","response":{"subtype":"success","request_id":"initialize-1","response":{"remote_control_auto_enable":true}}}"#;
    assert!(matches!(w.heard(said, &mut out).as_slice(), [Heard::Trouble(_)]));
    assert!(out.iter().all(|o| written(o)["type"] != "user"));
}

#[test]
fn too_large_a_message_is_dropped_whatever_the_cut() {
    let long = "x".repeat(MESSAGE_MAX + 1);
    for at in [0, 1, MESSAGE_MAX, MESSAGE_MAX + 1] {
        let mut m = Messages::new(Framed::Lines);
        assert!(m.push(&long[..at]).is_empty());
        let out = m.push(&format!("{}\nnext\n", &long[at..]));
        assert!(out.len() == 1 && out[0] == "next");
    }
    let mut m = Messages::new(Framed::Length);
    m.push(&format!("Content-Length: {long}"));
    assert!(m.held.len() <= MESSAGE_MAX);
    let mut m = Messages::new(Framed::Length);
    let nested = "Content-Length: 2\r\n\r\n{}";
    let header = format!("Content-Length: {}\r\n\r\n", long.len() + nested.len());
    assert!(m.push(&format!("{header}{nested}")).is_empty());
    assert_eq!(m.push(&format!("{long}Content-Length: 2\r\n\r\n[]")), ["[]"]);
    let header = format!("Content-Length: {}\r\n\r\n", long.len() + 1);
    assert!(m.push(&format!("{header}{long}")).is_empty());
    assert_eq!(m.push("🌊Content-Length: 2\r\n\r\n[]"), ["[]"]);
}

#[test]
fn a_selected_model_must_be_ready_before_a_question_is_sent() {
    let mut w = wire(provider("gemini").unwrap(), setup());
    let mut out = w.begin();
    w.ask(&Question { whole: "A question".into(), ..Question::default() });
    w.heard(r#"{"id":1,"result":{"protocolVersion":1}}"#, &mut out);
    w.heard(r#"{"id":2,"result":{"sessionId":"s","models":{"availableModels":[{"modelId":"small"}]}}}"#, &mut out);
    assert!(out.iter().all(|o| written(o)["method"] != "session/prompt"));
    let trouble = w.heard(r#"{"id":3,"error":{"message":"unknown model"}}"#, &mut out);
    assert_eq!(trouble, [Heard::Trouble(Trouble::ModelGone)]);
    assert!(out.iter().all(|o| written(o)["method"] != "session/prompt"));
}

#[test]
fn an_interrupted_stream_is_not_a_complete_answer() {
    let mut w = wire(provider("openai").unwrap(), setup());
    let mut out = vec![];
    let delta = r#"data: {"type":"response.output_text.delta","delta":"Half"}"#;
    let end = r#"data: {"type":"response.completed"}"#;
    for (tail, complete) in [
        ("", false),
        (r#"data: {"type":"response.incomplete"}"#, false),
        (end, true),
        (&format!("{end}\n{delta}\n"), true),
    ] {
        w.ask(&Question { whole: "A question".into(), ..Question::default() });
        let input = json!({ "piece": format!("{delta}\n{tail}"), "done": true });
        let heard = w.heard(&input.to_string(), &mut out);
        assert_eq!(heard.len(), 2);
        assert_eq!(heard[0], Heard::Words("Half".into()));
        assert_eq!(heard[1] == Heard::Finished, complete);
        assert_eq!(matches!(heard[1], Heard::Trouble(_)), !complete);
    }
}

#[test]
fn listing_starts_no_thread_and_sends_no_question() {
    for (ai, method) in [("chatgpt", "model/list"), ("copilot", "models.list")] {
        let mut w = wire(provider(ai).unwrap(), Setup { listing: true, ..setup() });
        w.begin();
        let mut out = vec![];
        w.heard(r#"{"id":1,"result":{"ok":true}}"#, &mut out);
        out.clear();
        w.heard(r#"{"id":2,"result":{"isAuthenticated":true,"account":{"type":"chatgpt"}}}"#, &mut out);
        assert_eq!(out.len(), 1);
        assert_eq!(written(&out[0])["method"], method);
        out.clear();
        let ready = w.heard(
            r#"{"id":3,"result":{"models":[{"id":"fast","name":"Fast","supportedReasoningEfforts":["low","high"]}]}}"#,
            &mut out,
        );
        assert!(out.is_empty());
        let [Heard::Ready { models, .. }] = ready.as_slice() else { panic!("{ready:?}") };
        assert_eq!(models[0].thinking, ["low", "high"]);
    }
}

#[test]
fn the_service_lists_in_pages_and_only_the_complete_list_is_shown() {
    let mut w = wire(provider("google").unwrap(), Setup { listing: true, ..setup() });
    let req = written(&w.begin()[0]);
    assert_eq!(req["request"]["method"], "GET");
    assert_eq!(req["key"], "google");
    let mut out = vec![];
    let list = json!({"models":[{"name":"models/alpha","displayName":"Alpha"}],"nextPageToken":"a&b"});
    let page = json!({"piece":list.to_string(),"done":true});
    assert!(w.heard(&page.to_string(), &mut out).is_empty());
    let req = written(&out[0]);
    assert!(req["request"]["url"].as_str().unwrap().ends_with("models?pageToken=a%26b"));
    out.clear();
    let list = json!({"models":[{"name":"models/beta","displayName":"Beta"}]});
    let ready = w.heard(&json!({"done":true,"piece":list.to_string()}).to_string(), &mut out);
    let [Heard::Ready { models, .. }] = ready.as_slice() else { panic!("{ready:?}") };
    assert_eq!(models.len(), 2);
    assert_eq!(models[0].name, "Alpha");
    assert_eq!(models[1].id, "models/beta");
}

#[test]
fn the_prompt_waits_for_the_chosen_model_and_thinking_level() {
    let mut w = wire(provider("gemini").unwrap(), Setup { chosen: true, thinking: "high".into(), ..setup() });
    w.begin();
    assert!(w.ask(&Question { whole: "A question".into(), ..Question::default() }).is_empty());
    let mut out = vec![];
    w.heard(r#"{"id":1,"result":{"protocolVersion":1}}"#, &mut out);
    out.clear();
    let session = json!({"id":2,"result":{"sessionId":"s","models":{"availableModels":[{"modelId":"small","name":"Small"}]},
        "configOptions":[{"id":"level","category":"thought_level","type":"select","options":[{"value":"high"}]}]}});
    let ready = w.heard(&session.to_string(), &mut out);
    let [Heard::Ready { models, .. }] = ready.as_slice() else { panic!("{ready:?}") };
    assert_eq!(models[0].thinking, ["high"]);
    assert_eq!(out.len(), 1);
    assert_eq!(written(&out[0])["method"], "session/set_model");
    out.clear();
    w.heard(r#"{"id":3,"result":{}}"#, &mut out);
    assert_eq!(out.len(), 1);
    assert!(holds(
        &written(&out[0]),
        &json!({"method":"session/set_config_option","params":{"configId":"level","value":"high"}})
    ));
    out.clear();
    w.heard(r#"{"id":4,"result":{}}"#, &mut out);
    assert_eq!(out.len(), 1);
    assert_eq!(written(&out[0])["method"], "session/prompt");
}

#[test]
fn a_missing_choice_stops_before_sending_the_first_question() {
    let mut w = wire(provider("claude").unwrap(), Setup { chosen: true, ..setup() });
    w.begin();
    assert!(w.ask(&Question { whole: "A question".into(), ..Question::default() }).is_empty());
    let mut out = vec![];
    let reply=w.heard(r#"{"type":"control_response","response":{"request_id":"initialize-1","subtype":"success","response":{"models":[{"value":"older"}]}}}"#,&mut out);
    assert!(out.is_empty());
    assert!(matches!(reply.as_slice(), [Heard::Ready { .. }, Heard::Trouble(Trouble::ModelGone)]));
    assert_eq!(Trouble::from_words("That model is not available for your plan."), Trouble::ModelGone);
}
