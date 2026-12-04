//! Chrome and Edge on Windows for the hosted design (docs/HOSTED-WINDOWS-CHROMIUM.md §4.4), the OS-neutral half:
//!
//! - `bind`: which top-level window is the one a copy made for Margin. The copy's `newWindow { mark }` opens it at
//!   Margin's new-tab page titled `Margin <mark>`, and Chromium titles its window after its front tab, so the window is
//!   the one of the browser's process tree whose title has the mark. With no title match: the one new window (not there
//!   before the ask) at the bounds the copy answered, converted to pixels; anything less sure is no binding (the caller
//!   waits on the next window event, or gives up at its deadline and has the copy close the window).
//! - `launch_args`, `start_args`: a browser running has its profile's folder loaded with no window of its own
//!   (`--no-startup-window`); one not running is started with one window off the screens, titled with a mark
//!   (`start_window` finds it; with none it quits at once), then its copy links and Margin asks for the window it wants.
//! - `quote`: an argument for a Windows command line, as `CommandLineToArgvW` reads it back.
//! - `profiles`: the profiles' folders and names from Chromium's `Local State` (read only).
//!
//! Tested on any OS; the window list and the process tree are the Win32 half's.

use std::collections::HashSet;
use std::path::PathBuf;

use margin_core::geometry::Rect;
use margin_core::hosted_browser::title_has_mark;

/// Chromium's top-level window class.
pub const WINDOW_CLASS: &str = "Chrome_WidgetWin_1";

/// A top-level window as the binder sees it.
#[derive(Clone, Debug, PartialEq)]
pub struct Candidate {
    pub hwnd: i64,
    /// Its process's browser main process (a Chromium browser's windows all belong to it).
    pub root: u32,
    pub class: String,
    pub title: String,
    /// Owned by another window, or a tool window: never a browser window of its own.
    pub owned: bool,
    pub visible: bool,
    /// Its visible frame, physical pixels.
    pub bounds: Rect,
    /// GetWindowRect in DIPs (invisible borders included): what the copy's `windows` API reports for it.
    pub outer: Rect,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Binding {
    Found(i64),
    /// Not yet: no window has the mark, and no single new window is at the answered bounds.
    NotYet,
    /// Several windows have the mark (it's random: a copy of Margin's page in another window?): none taken.
    Ambiguous(Vec<i64>),
}

/// The window a copy made for Margin, among `windows` of the browser whose main process is `root`. `before`: the
/// windows there before the ask; `answered`: the bounds the copy answered, in pixels, if any.
pub fn bind(windows: &[Candidate], root: u32, mark: &str, before: &HashSet<i64>, answered: Option<Rect>) -> Binding {
    let ours: Vec<&Candidate> =
        windows.iter().filter(|w| w.root == root && w.class == WINDOW_CLASS && !w.owned).collect();
    let marked: Vec<i64> = ours.iter().filter(|w| title_has_mark(&w.title, mark)).map(|w| w.hwnd).collect();
    match marked.len() {
        1 => return Binding::Found(marked[0]),
        n if n > 1 => return Binding::Ambiguous(marked),
        _ => {}
    }
    let Some(at) = answered else { return Binding::NotYet };
    let near = |a: &Rect| {
        // (Windows' invisible borders and rounding of DIPs: a few pixels either way.)
        let tol = 10.0;
        (a.x - at.x).abs() <= tol
            && (a.y - at.y).abs() <= tol
            && (a.width - at.width).abs() <= tol
            && (a.height - at.height).abs() <= tol
    };
    let fresh: Vec<i64> =
        ours.iter().filter(|w| !before.contains(&w.hwnd) && w.visible && near(&w.bounds)).map(|w| w.hwnd).collect();
    if fresh.len() == 1 { Binding::Found(fresh[0]) } else { Binding::NotYet }
}

/// Whether a window's title is a browser window's own: its page's title, then the browser's name (`… - Google Chrome`,
/// `… - <profile> - Microsoft Edge`, Edge writing a zero-width space in its name). A popup's title is its page's alone.
pub fn browser_titled(title: &str) -> bool {
    let last = title.rsplit(" - ").next().unwrap_or("").replace('\u{200b}', "");
    title.contains(" - ")
        && (last.starts_with("Google Chrome") || last.starts_with("Microsoft Edge") || last.starts_with("Chromium"))
}

/// What a popup the copy made for an item is known by (it's made around the item's own tab, so its title is the page's,
/// never Margin's mark): its bounds as the copy answered them (DIPs, GetWindowRect's) and its tab's title then, when
/// the copy had one (a page drawn).
#[derive(Clone, Debug, PartialEq)]
pub struct PopupEvidence {
    pub bounds: Rect,
    pub title: Option<String>,
}

/// A popup's evidence is strict, as it replaces the mark (MacPro, 2026-12-01): a candidate is a top-level frame of the
/// browser whose main process is `root`, not there before the ask (`before`), a popup (its title not a browser
/// window's: `browser_titled`), visible, its bounds the answered ones within a DIP each way, and titled as the copy's
/// tab was when it answered, where it had a title. Exactly one: it; none, or several: none taken (`NotYet` while it may
/// still come, `Ambiguous` with them), never a guess. The count is the caller's to say.
pub fn bind_popup(windows: &[Candidate], root: u32, before: &HashSet<i64>, e: &PopupEvidence) -> Binding {
    let near = |a: &Rect| {
        (a.x - e.bounds.x).abs() <= 1.0
            && (a.y - e.bounds.y).abs() <= 1.0
            && (a.width - e.bounds.width).abs() <= 1.0
            && (a.height - e.bounds.height).abs() <= 1.0
    };
    let title = e.title.as_deref().filter(|t| !t.is_empty());
    let found: Vec<i64> = windows
        .iter()
        .filter(|w| w.root == root && w.class == WINDOW_CLASS && !w.owned && w.visible)
        .filter(|w| !before.contains(&w.hwnd) && !browser_titled(&w.title) && near(&w.outer))
        .filter(|w| title.is_none_or(|t| w.title == t))
        .map(|w| w.hwnd)
        .collect();
    match found.len() {
        1 => Binding::Found(found[0]),
        0 => Binding::NotYet,
        _ => Binding::Ambiguous(found),
    }
}

/// The arguments that have a running browser load a profile's folder for Margin, with no window of its own (one not
/// running quits at once with none: `start_args`).
pub fn launch_args(profile_dir: &str) -> Vec<String> {
    vec![format!("--profile-directory={profile_dir}"), "--no-startup-window".into()]
}

/// The arguments that start a browser not running for Margin in a profile's folder: with one window of its own (with
/// none it quits at once), off the screens (Chromium keeps it at -16384) and titled `Margin <mark>` for Margin to find
/// and hide.
pub fn start_args(profile_dir: &str, mark: &str) -> Vec<String> {
    vec![
        format!("--profile-directory={profile_dir}"),
        "--new-window".into(),
        "--window-position=-32000,-32000".into(),
        format!("data:text/html,<title>Margin%20{mark}</title>"),
    ]
}

/// A start window among the browsers' windows: its top-level frame, titled with its mark.
pub fn start_window(windows: &[Candidate], mark: &str) -> Option<i64> {
    windows.iter().find(|w| w.class == WINDOW_CLASS && !w.owned && title_has_mark(&w.title, mark)).map(|w| w.hwnd)
}

/// A browser's user data folder (its profiles' folders, `Local State`, the `lockfile` it holds while it runs) under
/// `%LOCALAPPDATA%`.
pub fn user_data_under(local_app_data: &std::path::Path, browser: &str) -> Option<PathBuf> {
    let rest = match browser {
        "chrome" => ["Google", "Chrome", "User Data"],
        "edge" => ["Microsoft", "Edge", "User Data"],
        _ => return None,
    };
    Some(rest.iter().fold(local_app_data.to_path_buf(), |p, r| p.join(r)))
}

/// Which browser data Margin reads and starts browsers with.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DataChoice {
    /// A test's throwaway folder (`MARGIN_TEST_BROWSER_DATA`).
    Test(String),
    /// The person's own (a real run).
    Own,
    /// None: a test run (`MARGIN_DATA_ROOT` set) that named no throwaway folder never reads or starts the person's
    /// browser (found 2026-12-04: the e2e's Margin started the person's Edge profile for an item before its copy linked).
    None,
}

/// The browser data for these settings (`test`: `MARGIN_TEST_BROWSER_DATA`'s value; `test_root`: `MARGIN_DATA_ROOT`
/// set).
pub fn data_choice(test: Option<&str>, test_root: bool) -> DataChoice {
    match test.filter(|t| !t.is_empty()) {
        Some(t) => DataChoice::Test(t.to_string()),
        None if test_root => DataChoice::None,
        None => DataChoice::Own,
    }
}

/// Margin's own tests' browser (never the person's): `MARGIN_TEST_BROWSER_DATA` a throwaway user data folder, started
/// with Margin's extension from `MARGIN_TEST_BROWSER_EXTENSION`; its arguments after `launch_args`.
pub fn test_args(user_data: &str, extension: Option<&str>) -> Vec<String> {
    let mut a =
        vec![format!("--user-data-dir={user_data}"), "--no-first-run".into(), "--no-default-browser-check".into()];
    if let Some(e) = extension.filter(|e| !e.is_empty()) {
        a.push(format!("--load-extension={e}"));
    }
    a
}

/// One argument quoted for a Windows command line so `CommandLineToArgvW` gives it back exactly (backslashes doubled
/// only before a quote or the end).
pub fn quote(arg: &str) -> String {
    if !arg.is_empty() && !arg.contains([' ', '\t', '\n', '\x0b', '"']) {
        return arg.into();
    }
    let mut out = String::from("\"");
    let mut slashes = 0usize;
    for c in arg.chars() {
        match c {
            '\\' => slashes += 1,
            '"' => {
                out.push_str(&"\\".repeat(slashes * 2 + 1));
                out.push('"');
                slashes = 0;
            }
            _ => {
                out.push_str(&"\\".repeat(slashes));
                out.push(c);
                slashes = 0;
            }
        }
    }
    out.push_str(&"\\".repeat(slashes * 2));
    out.push('"');
    out
}

/// A whole command line: the program and its arguments, each quoted.
pub fn command_line(program: &str, args: &[String]) -> String {
    std::iter::once(quote(program)).chain(args.iter().map(|a| quote(a))).collect::<Vec<_>>().join(" ")
}

/// The profiles in Chromium's `Local State` (`profile.info_cache`): each folder and its name, sorted by folder. Read
/// only; anything missing is left out.
pub fn profiles(local_state: &str) -> Vec<(String, String)> {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(local_state) else { return Vec::new() };
    let Some(cache) = v.pointer("/profile/info_cache").and_then(|c| c.as_object()) else { return Vec::new() };
    let mut out: Vec<(String, String)> = cache
        .iter()
        .filter(|(dir, _)| !dir.is_empty() && !dir.contains(['/', '\\']) && dir.as_str() != "..")
        .map(|(dir, p)| {
            (dir.clone(), p.get("name").and_then(|n| n.as_str()).unwrap_or(dir).chars().take(100).collect())
        })
        .collect();
    out.sort();
    out
}

/// The browsers' executables Margin starts, by browser.
pub fn exe_name(browser: &str) -> Option<&'static str> {
    match browser {
        "chrome" => Some("chrome.exe"),
        "edge" => Some("msedge.exe"),
        _ => None,
    }
}

#[cfg(windows)]
pub use win::{executable, launch, running, user_data};

#[cfg(windows)]
mod win {
    use std::path::PathBuf;

    use windows::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

    use crate::win::RegKey;

    const APP_PATHS: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\";

    /// A browser's executable from `App Paths` (this user's first, then the machine's), as Windows' own Run box finds
    /// it. None: not installed (or registered somewhere Margin doesn't look).
    pub fn executable(exe: &str) -> Option<PathBuf> {
        [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE]
            .into_iter()
            .filter_map(|root| RegKey::open_read(root, &format!("{APP_PATHS}{exe}"))?.get_string(None))
            .map(|p| PathBuf::from(p.trim().trim_matches('"')))
            .find(|p| p.is_file())
    }

    /// The browser started for Margin with these arguments (`launch_args`, `start_args`; `extra`: a test's throwaway
    /// folder); its process id.
    pub fn launch(exe: &std::path::Path, args: &[String], extra: &[String]) -> std::io::Result<u32> {
        std::process::Command::new(exe).args(args).args(extra).spawn().map(|c| c.id())
    }

    /// A browser's user data folder: a test's throwaway (`MARGIN_TEST_BROWSER_DATA`) with its arguments, or the
    /// browser's own; none in a test run that named no throwaway (`super::data_choice`: never the person's).
    pub fn user_data(browser: &str) -> Option<(PathBuf, Vec<String>)> {
        let test = std::env::var("MARGIN_TEST_BROWSER_DATA").ok();
        match super::data_choice(test.as_deref(), crate::paths::test_root().is_some()) {
            super::DataChoice::Test(t) => {
                let ext = std::env::var("MARGIN_TEST_BROWSER_EXTENSION").ok();
                Some((PathBuf::from(&t), super::test_args(&t, ext.as_deref())))
            }
            super::DataChoice::Own => {
                let local = std::env::var_os("LOCALAPPDATA")?;
                Some((super::user_data_under(std::path::Path::new(&local), browser)?, Vec::new()))
            }
            super::DataChoice::None => None,
        }
    }

    /// Whether the browser of this user data folder runs: its `lockfile` held (Chromium's process singleton keeps it
    /// open, unshared for writing, and deletes it as it closes). Opened only to look, never written; one there but not
    /// held (left by a crash) is not running. Any other failure: running (nothing is then learned from a launch).
    pub fn running(user_data: &std::path::Path) -> bool {
        use std::os::windows::fs::OpenOptionsExt;
        const SHARE_ALL: u32 = 0x1 | 0x2 | 0x4; // FILE_SHARE_READ | WRITE | DELETE
        match std::fs::OpenOptions::new().write(true).share_mode(SHARE_ALL).open(user_data.join("lockfile")) {
            Ok(_) => false,
            Err(e) => e.kind() != std::io::ErrorKind::NotFound,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn win(hwnd: i64, root: u32, title: &str, bounds: Rect) -> Candidate {
        Candidate {
            hwnd,
            root,
            class: WINDOW_CLASS.into(),
            title: title.into(),
            owned: false,
            visible: true,
            bounds,
            outer: bounds,
        }
    }
    const AT: Rect = Rect::new(100.0, 80.0, 1280.0, 800.0);

    #[test]
    fn a_start_window_off_the_screens_found_by_its_mark() {
        let a = start_args("Profile 1", "s1A2b3C4d5");
        assert_eq!(a[0], "--profile-directory=Profile 1");
        assert!(a.contains(&"--new-window".to_string()));
        assert_eq!(a.last().map(String::as_str), Some("data:text/html,<title>Margin%20s1A2b3C4d5</title>"));
        let mut list = vec![
            win(1, 10, "Untitled - Microsoft Edge", AT),
            win(2, 10, "Margin s1A2b3C4d5 - Profile 1 - Microsoft Edge", AT),
        ];
        assert_eq!(start_window(&list, "s1A2b3C4d5"), Some(2));
        assert_eq!(start_window(&list, "s1A2b3C4d6"), None);
        list[1].owned = true;
        assert_eq!(start_window(&list, "s1A2b3C4d5"), None, "a dialog never");
    }

    #[test]
    fn a_test_run_never_reads_or_starts_the_persons_browser() {
        assert_eq!(data_choice(None, false), DataChoice::Own, "a real run: the person's");
        assert_eq!(data_choice(Some("T"), true), DataChoice::Test("T".into()));
        assert_eq!(data_choice(Some("T"), false), DataChoice::Test("T".into()));
        assert_eq!(data_choice(None, true), DataChoice::None, "a test run naming no throwaway: none");
        assert_eq!(data_choice(Some(""), true), DataChoice::None);
    }

    #[test]
    fn a_browsers_user_data_and_a_tests_throwaway_arguments() {
        let local = std::path::Path::new("L");
        assert_eq!(user_data_under(local, "edge"), Some(local.join("Microsoft").join("Edge").join("User Data")));
        assert_eq!(user_data_under(local, "chrome"), Some(local.join("Google").join("Chrome").join("User Data")));
        assert_eq!(user_data_under(local, "safari"), None);
        assert_eq!(
            test_args("T", Some("E")),
            ["--user-data-dir=T", "--no-first-run", "--no-default-browser-check", "--load-extension=E"]
        );
        assert_eq!(test_args("T", Some("")).len(), 3);
    }

    #[test]
    fn a_browser_windows_own_title_and_a_popups() {
        assert!(browser_titled("Inbox - Google Chrome"));
        assert!(browser_titled("Example Domain - Profile 1 - Microsoft\u{200b} Edge"));
        assert!(browser_titled("Example - Personal - Microsoft Edge"));
        assert!(!browser_titled("Example Domain"), "a popup's: its page's title alone");
        assert!(!browser_titled("Microsoft Edge"), "a page titled so, alone: no browser suffix");
        assert!(!browser_titled("Chrome - a review"));
    }

    // MacPro's rule (2026-12-01): exactly one new popup of that browser at the answered bounds (±1 DIP), titled as the
    // copy's tab was; anything else never bound.
    #[test]
    fn a_popup_bound_only_by_strict_evidence() {
        let at = Rect::new(20.0, 20.0, 1050.0, 732.0);
        let e = PopupEvidence { bounds: at, title: Some("Example Domain".into()) };
        let popup = |hwnd: i64, title: &str, outer: Rect| Candidate {
            outer,
            ..win(hwnd, 10, title, Rect::new(51.0, 40.0, 2078.0, 1453.0))
        };
        let before: HashSet<i64> = [1].into();
        let list = vec![
            popup(1, "Example Domain", at),                                   // there before the ask
            popup(2, "Example Domain - Profile 1 - Microsoft Edge", at),      // a normal window
            popup(3, "Example Domain", Rect::new(20.5, 19.5, 1050.0, 733.0)), // the one
            popup(4, "Example Domain", Rect::new(23.0, 20.0, 1050.0, 732.0)), // elsewhere
        ];
        assert_eq!(bind_popup(&list, 10, &before, &e), Binding::Found(3));
        assert_eq!(bind_popup(&list, 99, &before, &e), Binding::NotYet, "another browser's");
        let renamed = PopupEvidence { title: Some("Other".into()), ..e.clone() };
        assert_eq!(bind_popup(&list, 10, &before, &renamed), Binding::NotYet, "titled otherwise: not it");
        let untitled = PopupEvidence { title: None, ..e.clone() };
        assert_eq!(bind_popup(&list, 10, &before, &untitled), Binding::Found(3), "no title to match: the rest");
        let mut two = list.clone();
        two.push(popup(5, "Example Domain", at));
        assert_eq!(bind_popup(&two, 10, &before, &e), Binding::Ambiguous(vec![3, 5]), "two: never a guess");
        let mut hidden = list.clone();
        hidden[2].visible = false;
        assert_eq!(bind_popup(&hidden, 10, &before, &e), Binding::NotYet);
    }

    #[test]
    fn the_marked_window_of_its_browser() {
        let list = vec![
            win(1, 10, "Item page - Google Chrome", AT),
            win(2, 10, "Margin m1A2b3C4d5 - Google Chrome", AT),
            win(3, 20, "Margin m1A2b3C4d5 - Personal - Microsoft Edge", AT), // another browser's: not this one
        ];
        assert_eq!(bind(&list, 10, "m1A2b3C4d5", &HashSet::new(), None), Binding::Found(2));
        assert_eq!(bind(&list, 20, "m1A2b3C4d5", &HashSet::new(), None), Binding::Found(3));
        let mut owned = list.clone();
        owned[1].owned = true;
        assert_eq!(bind(&owned, 10, "m1A2b3C4d5", &HashSet::new(), None), Binding::NotYet, "an owned window never");
        let mut twice = list.clone();
        twice[0].title = "Margin m1A2b3C4d5 - Google Chrome".into();
        assert_eq!(bind(&twice, 10, "m1A2b3C4d5", &HashSet::new(), None), Binding::Ambiguous(vec![1, 2]));
    }

    #[test]
    fn with_no_title_the_one_new_window_at_the_answered_bounds() {
        let list = vec![
            win(1, 10, "Old - Google Chrome", AT),
            win(2, 10, "New Tab - Google Chrome", Rect::new(104.0, 80.0, 1276.0, 806.0)),
        ];
        let before: HashSet<i64> = [1].into();
        assert_eq!(bind(&list, 10, "m1A2b3C4d5", &before, Some(AT)), Binding::Found(2));
        assert_eq!(
            bind(&list, 10, "m1A2b3C4d5", &HashSet::new(), Some(AT)),
            Binding::NotYet,
            "two new at those bounds: not sure"
        );
        assert_eq!(bind(&list, 10, "m1A2b3C4d5", &before, None), Binding::NotYet);
        let far = Rect::new(600.0, 80.0, 1280.0, 800.0);
        assert_eq!(bind(&list, 10, "m1A2b3C4d5", &before, Some(far)), Binding::NotYet);
    }

    #[test]
    fn quoted_as_command_line_to_argv_reads_it() {
        assert_eq!(quote("plain"), "plain");
        assert_eq!(quote(""), "\"\"");
        assert_eq!(
            quote("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"),
            "\"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe\""
        );
        assert_eq!(quote("--profile-directory=Profile 1"), "\"--profile-directory=Profile 1\"");
        assert_eq!(quote("a\"b"), "\"a\\\"b\"");
        assert_eq!(quote("dir\\ end\\"), "\"dir\\ end\\\\\"");
        assert_eq!(quote("x\\\\\"y"), "\"x\\\\\\\\\\\"y\"");
        assert_eq!(
            command_line("C:\\Apps\\chrome.exe", &launch_args("Profile 2")),
            "C:\\Apps\\chrome.exe \"--profile-directory=Profile 2\" --no-startup-window"
        );
    }

    #[test]
    fn profiles_from_local_state() {
        let text = r#"{ "profile": { "info_cache": {
            "Default": { "name": "Personal" },
            "Profile 1": { "name": "Work" },
            "Profile 2": {},
            "..": { "name": "x" },
            "a\\b": { "name": "y" }
        } } }"#;
        assert_eq!(
            profiles(text),
            vec![
                ("Default".into(), "Personal".into()),
                ("Profile 1".into(), "Work".into()),
                ("Profile 2".into(), "Profile 2".into())
            ]
        );
        assert!(profiles("{}").is_empty());
        assert!(profiles("not json").is_empty());
    }
}
