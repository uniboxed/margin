use super::*;

#[test]
fn each_row_is_whole() {
    let mut ids: Vec<&str> = PROVIDERS.iter().map(|p| p.id).collect();
    let n = ids.len();
    ids.sort_unstable();
    ids.dedup();
    assert_eq!(ids.len(), n);
    for p in PROVIDERS {
        assert_eq!(p.tool.is_some(), !matches!(p.speaks, Speaks::Http | Speaks::Apple), "{}", p.id);
        assert_eq!(p.backend().is_some(), p.speaks == Speaks::Http, "{}", p.id);
        assert!(!p.name.is_empty() && !p.with.is_empty());
        if let Some(t) = p.tool {
            for get in [t.mac, t.windows] {
                assert!(get.url.starts_with("https://"), "{}", p.id);
            }
            assert_eq!(t.signed_by.len(), 10, "{}", p.id);
        }
        assert!(p.plan_page.is_empty() || p.plan_page.starts_with("https://"));
    }
    assert!(provider("gemini").unwrap().before.unwrap().contains("Google may use"));
    assert!(!provider("mac").unwrap().on_the_web() && !provider("local").unwrap().on_the_web());
    assert!(provider("openai").unwrap().takes_a_key() && !provider("local").unwrap().takes_a_key());
}

#[test]
fn a_program_gets_nothing_of_the_persons() {
    for p in PROVIDERS {
        let Some(tool) = &p.tool else { continue };
        for system in [System::Mac, System::Windows] {
            let env = environment(tool, Path::new("/Users/mia"), "mia", system);
            for (name, value) in &env {
                assert!(!name.contains("KEY") && !name.contains("TOKEN") && !name.contains("SECRET"), "{name}");
                assert!(!value.is_empty());
            }
            assert!(env.len() <= 12);
        }
    }
}

#[cfg(unix)]
#[test]
fn where_its_looked_for() {
    let (home, folders) = (Path::new("/Users/mia"), FOLDERS.map(str::to_owned));
    let claude = provider("claude").unwrap().tool.unwrap();
    assert_eq!(
        claude.places(home, &folders, System::Mac),
        ["/Users/mia/.local/bin/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude"]
    );
    let grok = provider("grok").unwrap().tool.unwrap();
    assert_eq!(grok.places(home, &folders, System::Mac).last().unwrap(), "/Users/mia/.grok/bin/grok");
}

#[test]
fn versions_as_the_programs_print_them() {
    let claude = provider("claude").unwrap().tool.unwrap();
    assert_eq!(claude.is_new_enough("2.1.300 (Claude Code)\n"), Some(true));
    assert_eq!(claude.is_new_enough("2.1.299 (Claude Code)"), Some(false));
    assert_eq!(claude.is_new_enough("3.0.0"), Some(true));
    let codex = provider("chatgpt").unwrap().tool.unwrap();
    assert_eq!(codex.is_new_enough("codex-cli 0.170.0-alpha.2"), Some(true));
    assert_eq!(codex.is_new_enough("codex-cli 0.99.12"), Some(false));
    let copilot = provider("copilot").unwrap().tool.unwrap();
    assert_eq!(copilot.is_new_enough("GitHub Copilot CLI 1.0.105.\nRun 'copilot update'"), Some(true));
    for odd in ["", "dyld: library not loaded", "v1", "1.2"] {
        assert_eq!(copilot.is_new_enough(odd), None, "{odd}");
    }
}
