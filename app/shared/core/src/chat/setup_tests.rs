use super::*;
use crate::chat::providers::{PROVIDERS, provider};
use crate::chat::usage::{Bar, Span};

const ALL: &[At] = &[
    At::Unknown,
    At::Looking,
    At::Missing,
    At::Getting,
    At::NotGot,
    At::NotTheirs,
    At::SignedOut { before: false },
    At::SignedOut { before: true },
    At::SigningIn,
    At::NotFinished,
    At::Checking,
    At::Ready,
    At::Unsure,
    At::NoVersion,
    At::NoPlan,
    At::TooOld,
    At::Offline,
    At::Off,
    At::Coming,
    At::Cannot,
    At::NoKey,
    At::NoServer,
];

fn of(id: &str) -> &'static Provider {
    provider(id).unwrap()
}

#[test]
fn signed_in_or_not_as_each_one_says_it() {
    let at = |id: &str, code: i64, text: &str| match next(of(id), Job::Status, code, text, false) {
        Next::Is(at) => at.name(),
        other => panic!("{other:?}"),
    };
    assert_eq!(at("claude", 0, r#"{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"max"}"#), "ready");
    assert_eq!(at("claude", 0, r#"{"loggedIn":true,"authMethod":"api_key"}"#), "signed_out");
    assert_eq!(at("claude", 1, r#"{"loggedIn":false}"#), "signed_out");
    assert_eq!(at("claude", 1, "Something broke"), "unsure");
    assert_eq!(at("chatgpt", 0, "Logged in using ChatGPT"), "ready");
    assert_eq!(at("chatgpt", 0, "Logged in using an API key - sk-…"), "signed_out");
    assert_eq!(at("chatgpt", 1, "Not logged in"), "signed_out");
    assert_eq!(at("chatgpt", 137, ""), "unsure");
    assert_eq!(at("gemini", 0, "Logged in"), "ready");
    assert_eq!(at("gemini", 1, ""), "signed_out");
    assert_eq!(at("grok", 0, "You are not authenticated."), "signed_out");
    assert_eq!(at("grok", 0, "grok-5\n"), "ready");
}

#[test]
fn from_nothing_to_the_first_question() {
    let p = of("claude");
    assert_eq!(next(p, Job::Load, 0, "", true), Next::Run(Job::Install));
    assert_eq!(next(p, Job::Load, 22, "", true), Next::Is(At::NotGot));
    assert_eq!(next(p, Job::Install, 0, "", true), Next::Find);
    assert_eq!(next(p, Job::Signer, 0, "", true), Next::Run(Job::Version));
    assert_eq!(next(p, Job::Signer, 3, "", true), Next::Is(At::NotTheirs));
    assert_eq!(next(p, Job::Version, 0, "2.1.400 (Claude Code)", true), Next::Run(Job::Status));
    assert_eq!(next(p, Job::Version, 0, "2.0.1", false), Next::Is(At::TooOld));
    assert_eq!(next(p, Job::Version, 0, "unavailable", false), Next::Is(At::NoVersion));
    assert_eq!(next(p, Job::Version, 1, "2.1.400", false), Next::Is(At::NoVersion));
    assert_eq!(next(p, Job::SignIn, 0, "", false), Next::Is(At::Checking));
    assert_eq!(next(p, Job::SignIn, 1, "", false), Next::Is(At::NotFinished));
    // (One without a call for it is opened to see, unless it has just been got.)
    assert_eq!(next(of("copilot"), Job::Version, 0, "1.0.105", false), Next::Open);
    assert_eq!(next(of("copilot"), Job::Version, 0, "1.0.105", true), Next::Is(At::SignedOut { before: false }));
}

#[test]
fn what_is_run_is_the_makers_own() {
    let file = Path::new("/tmp/a b/get.sh");
    for p in PROVIDERS {
        for job in [Job::Version, Job::Status, Job::Load, Job::Install, Job::Signer, Job::SignIn, Job::Usage] {
            let Some((program, args)) = command(job, p, "/x/program", file, false, System::Mac) else { continue };
            for word in ["sudo", "logout", "--force"] {
                assert!(program != word && !args.iter().any(|a| a == word), "{} {job:?}", p.id);
            }
            if job == Job::Load {
                assert_eq!(args.last().unwrap(), p.tool.unwrap().get(System::Mac).url);
                assert!(args.contains(&"/tmp/a b/get.sh".to_owned()), "a space in a path is no end");
            }
        }
        assert_eq!(command(Job::Load, p, "", file, false, System::Windows).is_some(), p.tool.is_some());
    }
}

#[test]
fn only_a_script_is_run() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("get.sh");
    let is = |text: &str| {
        std::fs::write(&file, text).unwrap();
        is_script(&file, System::Mac)
    };
    assert!(is("#!/bin/bash\nset -euo pipefail\necho hello, this is the maker's\n"));
    assert!(!is("<!DOCTYPE html><html><title>Not in your country</title></html>"));
    assert!(!is("  \n<html><title>Not in your country, sorry about that</title>"));
    assert!(!is(""));
    assert!(!is_script(&dir.path().join("none"), System::Mac));
}

#[test]
fn only_its_makers_page_is_opened() {
    let text = "If your browser didn't open, visit:\n\n  \u{1b}[1mhttps://claude.ai/oauth/authorize?code=true&client_id=abc\u{1b}[0m\n";
    assert_eq!(
        page_in(of("claude"), "visit https://claude.ai/oauth/authorize?code=true&a=b."),
        Some("https://claude.ai/oauth/authorize?code=true&a=b".into())
    );
    assert!(
        page_in(of("claude"), text).is_some_and(|p| p.starts_with("https://claude.ai/oauth/")),
        "{:?}",
        page_in(of("claude"), text)
    );
    for bad in [
        "https://claude.ai.bad.example.org/x",
        "http://claude.ai/x",
        "https://notclaude.ai/x",
        "file:///claude.ai",
        "https://claude.ai@bad.example.org/",
    ] {
        assert_eq!(page_in(of("claude"), bad), None, "{bad}");
    }
    assert!(page_in(of("copilot"), "enter it at https://github.com/login/device now").is_some());
    assert!(code_ok("abcd-1234#state") && !code_ok("a\nb rm") && !code_ok("ab"));
}

#[test]
fn lines_and_cards_in_plain_words() {
    let usage = Usage::default();
    for p in PROVIDERS {
        for at in ALL {
            for fresh in [false, true] {
                let s = Stand { at, usage: &usage, now: 0.0, fresh, system: System::Mac };
                let (text, _, does) = line(p, &s);
                let all = format!(
                    "{text} {} {}",
                    does["words"].as_str().unwrap_or(""),
                    card(p, &s).map_or(String::new(), |mut c| {
                        // (What will be loaded is asked for: there an address is an address.)
                        c.as_object_mut().unwrap().remove("what");
                        ["title", "text", "note", "before"]
                            .iter()
                            .map(|k| c[*k].as_str().unwrap_or("").to_owned())
                            .chain(
                                ["main", "other", "link"]
                                    .iter()
                                    .map(|k| c[*k]["words"].as_str().unwrap_or("").to_owned()),
                            )
                            .collect::<Vec<_>>()
                            .join(" ")
                    })
                );
                for word in [
                    "provider",
                    "cli",
                    "terminal",
                    "token",
                    "session",
                    "prompt",
                    "context",
                    "json",
                    "install",
                    "installer",
                    "api",
                ] {
                    let low = all.to_lowercase();
                    assert!(
                        !low.split(|c: char| !c.is_alphanumeric()).any(|w| w == word),
                        "{} {}: {word} in {all}",
                        p.id,
                        at.name()
                    );
                }
            }
        }
        if p.tool.is_some() {
            for at in [At::Missing, At::SignedOut { before: false }, At::SigningIn, At::TooOld, At::NotGot, At::NoPlan]
            {
                let s = Stand { at: &at, usage: &usage, now: 0.0, fresh: false, system: System::Mac };
                assert!(card(p, &s).is_some_and(|c| c["main"]["does"]["ai"] == p.id), "{} {}", p.id, at.name());
            }
        }
    }
}

#[test]
fn the_line_says_what_is_used() {
    let bar = |used: f64, span: Span, resets: Option<f64>| Bar { used, span, resets, models: None };
    let usage = Usage {
        known: Known::Yes,
        bars: vec![bar(12.0, Span::FiveHours, None), bar(38.4, Span::Week, None)],
        ..Usage::default()
    };
    let s = |usage: &Usage| {
        line(of("claude"), &Stand { at: &At::Ready, usage, now: 0.0, fresh: false, system: System::Mac })
    };
    assert_eq!(s(&usage).0, "38% used this week");
    let full = Usage { known: Known::Yes, bars: vec![bar(100.0, Span::FiveHours, Some(9e9))], ..Usage::default() };
    assert_eq!((s(&full).0.as_str(), s(&full).1), ("Limit reached. Back {until}", Some(9e9)));
    assert_eq!(s(&Usage::default()).0, "Ready");
}

#[test]
fn a_plans_name() {
    assert_eq!(
        (plan_name("max"), plan_name("pro_lite"), plan_name("")),
        ("Max".into(), "Pro lite".into(), String::new())
    );
}
