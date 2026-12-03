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
    /// the Run key at sign-in (instance.rs `run_command`).
    Hosted { login: bool },
    /// `--watch <pid> <start>`: the crash watchdog (watch.rs), started by Margin for itself: waits for that Margin to end
    /// and gives a crash's windows back at once. None: not a Margin to watch (exits).
    Watch { watched: Option<(u32, u64)> },
}

pub const HOSTED_FLAG: &str = "--hosted";

pub const LOGIN_FLAG: &str = "--login";
const EXTENSION_SCHEME: &str = "chrome-extension://";

/// The mode for these arguments (without the program's own name). A browser always puts the origin first.
pub fn mode<I: IntoIterator<Item = String>>(args: I) -> Mode {
    let args: Vec<String> = args.into_iter().collect();
    match args.first() {
        Some(first) if first.starts_with(EXTENSION_SCHEME) => Mode::NotTheHost,
        Some(first) if first == crate::hostcheck::FLAG => {
            Mode::HostCheck { target: args.get(1).cloned().unwrap_or_default() }
        }
        Some(first) if first == crate::watch::FLAG => Mode::Watch { watched: crate::watch::watched(&args[1..]) },
        _ => Mode::Hosted { login: args.iter().any(|a| a == LOGIN_FLAG) },
    }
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
        assert_eq!(mode(strings(&[])), Mode::Hosted { login: false });
        assert_eq!(mode(strings(&["--hosted"])), Mode::Hosted { login: false }, "the earlier flag: the same");
        assert_eq!(mode(strings(&["--something"])), Mode::Hosted { login: false });
    }

    #[test]
    fn at_sign_in_hosted_too() {
        assert_eq!(mode(strings(&["--login"])), Mode::Hosted { login: true });
        assert_eq!(mode(strings(&["--hosted", "--login"])), Mode::Hosted { login: true });
        assert_eq!(mode(strings(&["--something", "--login"])), Mode::Hosted { login: true });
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
        assert_eq!(mode(strings(&["--login", "--host-check", "x"])), Mode::Hosted { login: true }, "only first");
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
        assert_eq!(mode(strings(&["--login", "--watch", "1", "2"])), Mode::Hosted { login: true }, "only first");
    }

    #[test]
    fn the_origin_only_counts_first() {
        assert_eq!(mode(strings(&["--login", ORIGIN])), Mode::Hosted { login: true });
    }
}
