//! Which mode `margin.exe` starts in, from its command line (OS-neutral, tested on the Mac).
//!
//! `margin.exe` is Margin: started by hand, by Margin's connector (no arguments; `--hosted`, its earlier flag, the same)
//! or at sign-in (`--login`, the Run key's: no window shown until Margin is opened). The overlay shell's mode is no
//! longer started (overlay retirement's G, 2026-12-02; its code goes in H).
//!
//! The browsers' native-messaging host is Margin's connector (`margin-connector.exe`, app/shared/connector/); an
//! older registration may still name `margin.exe`, which Chrome and Edge start with the caller's origin first
//! (`chrome-extension://<id>/`): that start exits at once (it must not become the app with the browser's pipes as
//! its standard handles). Margin's next launch runs `margin-connector.exe --install`, which points the browsers at
//! the connector.

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Mode {
    /// Started by a browser as its native-messaging host (an older registration): exits.
    NotTheHost,
    /// `--host-check <program | window>`: the hosted design's Windows mechanism checked on a real PC (hostcheck.rs).
    HostCheck { target: String },
    /// Margin's window hosting the library's items, driven by margin-core's session (hosted/). `login`: started from
    /// the Run key at sign-in (instance.rs `run_command`). `link`: started by Windows for a link another app opened
    /// (`--link`, browser.rs's registration): its address is the rest of the command line (`link_of`), never arguments.
    Hosted { login: bool, link: bool },
    /// `--watch <pid> <start>`: the crash watchdog (watch.rs), started by Margin for itself: waits for that Margin to end
    /// and gives a crash's windows back at once. None: not a Margin to watch (exits).
    Watch { watched: Option<(u32, u64)> },
}

pub const HOSTED_FLAG: &str = "--hosted";

pub const LOGIN_FLAG: &str = "--login";
/// A link another app opened (browser.rs's registration, `"<margin.exe>" --link %1`): always first, everything after
/// it one address.
pub const LINK_FLAG: &str = "--link";
const EXTENSION_SCHEME: &str = "chrome-extension://";

/// The mode for these arguments (without the program's own name). A browser always puts the origin first. After
/// `--link` nothing is read as an argument: an address holding `"` could otherwise bring some of its own (`--login`).
pub fn mode<I: IntoIterator<Item = String>>(args: I) -> Mode {
    let args: Vec<String> = args.into_iter().collect();
    match args.first() {
        Some(first) if first.starts_with(EXTENSION_SCHEME) => Mode::NotTheHost,
        Some(first) if first == crate::hostcheck::FLAG => {
            Mode::HostCheck { target: args.get(1).cloned().unwrap_or_default() }
        }
        Some(first) if first == crate::watch::FLAG => Mode::Watch { watched: crate::watch::watched(&args[1..]) },
        Some(first) if first == LINK_FLAG => Mode::Hosted { login: false, link: true },
        _ => Mode::Hosted { login: args.iter().any(|a| a == LOGIN_FLAG), link: false },
    }
}

/// The address of a `--link` start, from the whole command line as Windows gave it (`GetCommandLineW`), the way
/// Chrome takes its `--single-argument`: the program's name skipped (quoted, or up to the first blank), then `--link`
/// and a blank, then everything left, verbatim, as the one address (one pair of quotes around all of it taken off,
/// blanks at its ends trimmed). Never split, never read for flags. None: not a `--link` command line, or no address.
pub fn link_of(command_line: &str) -> Option<String> {
    let blank = |c: char| c == ' ' || c == '\t';
    let rest = match command_line.strip_prefix('"') {
        Some(quoted) => &quoted[quoted.find('"')? + 1..],
        None => command_line.find(blank).map_or("", |i| &command_line[i..]),
    };
    let after = rest.trim_start_matches(blank).strip_prefix(LINK_FLAG)?;
    if !after.starts_with(blank) {
        return None;
    }
    let mut url = after.trim_matches(blank);
    if url.len() >= 2 && url.starts_with('"') && url.ends_with('"') {
        url = &url[1..url.len() - 1];
    }
    (!url.is_empty()).then(|| url.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn strings(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }

    const ORIGIN: &str = "chrome-extension://abcdefghijklmnopabcdefghijklmnop/";

    #[test]
    fn no_arguments_is_margin_hosted_and_hosted_its_alias() {
        assert_eq!(mode(strings(&[])), Mode::Hosted { login: false, link: false });
        assert_eq!(
            mode(strings(&["--hosted"])),
            Mode::Hosted { login: false, link: false },
            "the earlier flag: the same"
        );
        assert_eq!(mode(strings(&["--something"])), Mode::Hosted { login: false, link: false });
    }

    #[test]
    fn at_sign_in_hosted_too() {
        assert_eq!(mode(strings(&["--login"])), Mode::Hosted { login: true, link: false });
        assert_eq!(mode(strings(&["--hosted", "--login"])), Mode::Hosted { login: true, link: false });
        assert_eq!(mode(strings(&["--something", "--login"])), Mode::Hosted { login: true, link: false });
    }

    #[test]
    fn a_browser_starting_it_as_its_host_isnt_margin() {
        assert_eq!(mode(strings(&[ORIGIN, "--parent-window=132456"])), Mode::NotTheHost);
        assert_eq!(mode(strings(&[ORIGIN])), Mode::NotTheHost);
        assert_eq!(mode(strings(&[ORIGIN, "--hosted"])), Mode::NotTheHost);
    }

    #[test]
    fn the_host_check_and_its_target() {
        assert_eq!(mode(strings(&["--host-check", "charmap.exe"])), Mode::HostCheck { target: "charmap.exe".into() });
        assert_eq!(mode(strings(&["--host-check"])), Mode::HostCheck { target: String::new() });
        assert_eq!(
            mode(strings(&["--login", "--host-check", "x"])),
            Mode::Hosted { login: true, link: false },
            "only first"
        );
    }

    #[test]
    fn the_watchdog_and_the_margin_it_watches() {
        assert_eq!(
            mode(strings(&["--watch", "4242", "133000000000000000"])),
            Mode::Watch { watched: Some((4242, 133_000_000_000_000_000)) }
        );
        for bad in [
            &["--watch"][..],
            &["--watch", "4242"],
            &["--watch", "x", "1"],
            &["--watch", "0", "1"],
            &["--watch", "1", "-5"],
            &["--watch", "1", "2", "3"],
        ] {
            assert_eq!(mode(strings(bad)), Mode::Watch { watched: None }, "{bad:?}");
        }
        assert_eq!(
            mode(strings(&["--login", "--watch", "1", "2"])),
            Mode::Hosted { login: true, link: false },
            "only first"
        );
    }

    #[test]
    fn a_link_start_reads_no_argument_after_its_flag() {
        assert_eq!(mode(strings(&["--link", "https://a.example/"])), Mode::Hosted { login: false, link: true });
        // (An address holding `"` that Windows' parsing split: `--login` from it never taken.)
        assert_eq!(
            mode(strings(&["--link", "https://a.example/x", "--login"])),
            Mode::Hosted { login: false, link: true }
        );
        assert_eq!(mode(strings(&["--link", "--watch", "1", "2"])), Mode::Hosted { login: false, link: true });
        assert_eq!(
            mode(strings(&["--link"])),
            Mode::Hosted { login: false, link: true },
            "no address: link_of says none"
        );
        assert_eq!(mode(strings(&["--login", "--link", "x"])), Mode::Hosted { login: true, link: false }, "only first");
    }

    const EXE: &str = r#""C:\Program Files\Margin\margin.exe""#;

    #[test]
    fn a_links_address_is_the_rest_of_the_command_line_verbatim() {
        let line = |rest: &str| format!("{EXE} --link {rest}");
        assert_eq!(link_of(&line("https://a.example/x?q=1")).as_deref(), Some("https://a.example/x?q=1"));
        // `"` inside: never splits it, never ends it.
        assert_eq!(link_of(&line(r#"https://a.example/a"b"#)).as_deref(), Some(r#"https://a.example/a"b"#));
        assert_eq!(
            link_of(&line(r#"https://a.example/" --login --watch 1 2"#)).as_deref(),
            Some(r#"https://a.example/" --login --watch 1 2"#),
            "flags inside it are the address's"
        );
        // Blanks inside kept; at its ends trimmed.
        assert_eq!(link_of(&line("https://a.example/a b  c  ")).as_deref(), Some("https://a.example/a b  c"));
        assert_eq!(link_of(&line(" https://a.example/ --foo")).as_deref(), Some("https://a.example/ --foo"));
        // %-escapes as they came (Windows never fills %1 in twice).
        assert_eq!(link_of(&line("https://a.example/%22%20%25 1")).as_deref(), Some("https://a.example/%22%20%25 1"));
        // One pair of quotes around all of it taken off, only that.
        assert_eq!(link_of(&line(r#""https://a.example/q""#)).as_deref(), Some("https://a.example/q"));
        assert_eq!(link_of(&line(r#""https://a.example/"q""#)).as_deref(), Some(r#"https://a.example/"q"#));
        assert_eq!(link_of(&line(r#"""#)).as_deref(), Some(r#"""#), "a lone quote: as it is (the core refuses it)");
        // The program's name unquoted, with tabs.
        assert_eq!(link_of("margin.exe\t--link\thttps://a.example/").as_deref(), Some("https://a.example/"));
    }

    #[test]
    fn only_a_command_line_starting_with_the_link_flag_has_an_address() {
        assert_eq!(link_of(&format!("{EXE} --link")), None, "nothing after it");
        assert_eq!(link_of(&format!("{EXE} --link   ")), None);
        assert_eq!(link_of(&format!("{EXE} --linkhttps://a.example/")), None, "no blank after the flag");
        assert_eq!(link_of(&format!("{EXE} --login --link https://a.example/")), None, "not first");
        assert_eq!(link_of(EXE), None);
        assert_eq!(link_of(""), None);
        assert_eq!(
            link_of(r#""C:\Margin\margin.exe --link https://a.example/"#),
            None,
            "the name's quote never closed"
        );
        // `--link` inside the program's quoted path isn't the flag.
        assert_eq!(link_of(r#""C:\x --link y\margin.exe" https://a.example/"#), None);
    }

    #[test]
    fn the_origin_only_counts_first() {
        assert_eq!(mode(strings(&["--login", ORIGIN])), Mode::Hosted { login: true, link: false });
    }
}
