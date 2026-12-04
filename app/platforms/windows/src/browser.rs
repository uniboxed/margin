//! Margin as a browser Windows can choose (docs/LINK-ROUTING.md, Windows): links clicked in other apps reach Margin,
//! whose margin-core session (session/links.rs) decides where each lands. Windows only adds the mechanism:
//!
//! - **Registered as a browser** for this user (HKCU, no installer needed), at every start, rewritten only where it
//!   differs (a moved margin.exe repointed): the `MarginURL` class (`"<margin.exe>" --link %1`: everything after
//!   `--link` one address, args.rs `link_of`), Margin under `StartMenuInternet` with its capabilities (http and https;
//!   no file types: an HTML file stays with the person's browser, as the Mac leaves them to Safari), and its line in
//!   `RegisteredApplications`, so Settings › Apps › Default apps lists it. The person's choice (`UserChoice`) is never
//!   touched: Windows lets only the person make Margin the default, on Margin's page there (`SETTINGS_PAGE`).
//! - **Read**: Margin is the default when Windows' class for `https` is `MarginURL` (`AssocQueryStringW`).
//! - **Handed over**: a `--link` start while Margin runs gives the address to the running Margin's message window
//!   (`WM_COPYDATA`, `COPYDATA_TAG`, its own UTF-16, at most `COPYDATA_MAX` bytes) and exits; a sender outside this
//!   session, or another tag, is dropped without a word. Addresses are never logged.
//!
//! A test never touches the person's keys: `MARGIN_TEST_RUN_KEY` names a key under HKCU whose `Classes`, `Clients` and
//! `RegisteredApplications` are used instead, and with `MARGIN_DATA_ROOT` set and no such key nothing is registered.
//! Margin never asks Windows to open a web address (its launches are apps' ids, its web items open through the
//! browsers' copies), so a link that reaches Margin never comes back to it.

/// The class Windows opens Margin's links with.
pub const PROG_ID: &str = "MarginURL";
/// Margin's name among the browsers (`StartMenuInternet`, `RegisteredApplications`).
pub const CLIENT: &str = "Margin";
/// Margin's own page in Settings › Apps › Default apps, where the person makes it the default (Set default).
pub const SETTINGS_PAGE: &str = "ms-settings:defaultapps?registeredAppUser=Margin";
/// Default apps, where the person picks another browser (no app can make another one the default by itself).
pub const DEFAULT_APPS: &str = "ms-settings:defaultapps";
/// A link handed to the running Margin: `WM_COPYDATA`'s `dwData` ("MLNK").
pub const COPYDATA_TAG: usize = 0x4D4C_4E4B;
/// The most a link handed over may hold, in bytes of UTF-16 (32 KiB); more is refused, said.
pub const COPYDATA_MAX: usize = 32 * 1024;
const DESCRIPTION: &str = "Opens links from other apps in Margin, in the space your link rules pick.";

/// Where the registration goes, under HKCU.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BrowserKeys {
    pub classes: String,
    pub clients: String,
    pub registered: String,
}

/// The keys used (`test`: `MARGIN_TEST_RUN_KEY`'s value; `test_root`: `MARGIN_DATA_ROOT` set): the person's; a test's
/// own under it; none for a test run that named none (never the person's). As instance.rs `sign_in_keys`.
pub fn browser_keys(test: Option<&str>, test_root: bool) -> Option<BrowserKeys> {
    match test.filter(|k| !k.is_empty() && !k.contains("..")) {
        Some(k) => Some(BrowserKeys {
            classes: format!(r"{k}\Classes"),
            clients: format!(r"{k}\Clients\StartMenuInternet"),
            registered: format!(r"{k}\RegisteredApplications"),
        }),
        None if test_root => None,
        None => Some(BrowserKeys {
            classes: r"Software\Classes".into(),
            clients: r"Software\Clients\StartMenuInternet".into(),
            registered: r"Software\RegisteredApplications".into(),
        }),
    }
}

/// The command Windows runs for a link: the address after `--link`, unquoted, as Chrome registers its own
/// (`--single-argument %1`); args.rs `link_of` takes all of the rest as the one address.
pub fn open_command(exe: &str) -> String {
    format!("\"{exe}\" {} %1", crate::args::LINK_FLAG)
}

/// One registry value: its key (under HKCU), its name (None: the key's default), its text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Entry {
    pub key: String,
    pub name: Option<&'static str>,
    pub data: String,
}

/// Every value of the registration for this executable, in the order they're written.
pub fn entries(keys: &BrowserKeys, exe: &str) -> Vec<Entry> {
    let class = format!(r"{}\{PROG_ID}", keys.classes);
    let client = format!(r"{}\{CLIENT}", keys.clients);
    let caps = format!(r"{client}\Capabilities");
    let icon = format!("\"{exe}\",0");
    let e = |key: &str, name: Option<&'static str>, data: &str| Entry { key: key.into(), name, data: data.into() };
    vec![
        e(&class, None, "Margin link"),
        e(&class, Some("FriendlyTypeName"), "Margin link"),
        e(&format!(r"{class}\DefaultIcon"), None, &icon),
        e(&format!(r"{class}\Application"), Some("ApplicationName"), CLIENT),
        e(&format!(r"{class}\Application"), Some("ApplicationDescription"), DESCRIPTION),
        e(&format!(r"{class}\Application"), Some("ApplicationIcon"), &icon),
        e(&format!(r"{class}\shell\open\command"), None, &open_command(exe)),
        e(&client, None, CLIENT),
        e(&format!(r"{client}\DefaultIcon"), None, &icon),
        e(&format!(r"{client}\shell\open\command"), None, &format!("\"{exe}\"")),
        e(&caps, Some("ApplicationName"), CLIENT),
        e(&caps, Some("ApplicationDescription"), DESCRIPTION),
        e(&caps, Some("ApplicationIcon"), &icon),
        e(&format!(r"{caps}\StartMenu"), Some("StartMenuInternet"), CLIENT),
        e(&format!(r"{caps}\URLAssociations"), Some("http"), PROG_ID),
        e(&format!(r"{caps}\URLAssociations"), Some("https"), PROG_ID),
        e(&keys.registered, Some(CLIENT), &caps),
    ]
}

/// Whether Windows' class for `https` is Margin's: Margin is the default browser.
pub fn is_default(https_class: Option<&str>) -> bool {
    https_class.is_some_and(|c| c.eq_ignore_ascii_case(PROG_ID))
}

/// A link as it's handed over: its UTF-16, no terminator.
pub fn link_data(url: &str) -> Vec<u16> {
    url.encode_utf16().collect()
}

/// What a `WM_COPYDATA` brought.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Received {
    /// A link's address (to be judged by the core, as any).
    Link(String),
    /// Margin's tag, over `COPYDATA_MAX` bytes: refused, said (its length only).
    TooLong(usize),
    /// Not Margin's (another tag, a sender outside this session, an odd length): dropped without a word.
    NotOurs,
}

/// The data of a `WM_COPYDATA` sent by a process of this session (`len`: its byte count; `read`: its bytes, asked
/// only once the length is known to be within the limit).
pub fn received(tag: usize, len: usize, read: impl FnOnce() -> Vec<u8>) -> Received {
    if tag != COPYDATA_TAG || len % 2 != 0 {
        return Received::NotOurs;
    }
    if len > COPYDATA_MAX {
        return Received::TooLong(len);
    }
    let bytes = read();
    let wide: Vec<u16> = bytes.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
    Received::Link(String::from_utf16_lossy(&wide))
}

#[cfg(windows)]
pub use win::*;

#[cfg(windows)]
mod win {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::System::DataExchange::COPYDATASTRUCT;
    use windows::Win32::System::Registry::HKEY_CURRENT_USER;
    use windows::Win32::System::RemoteDesktop::ProcessIdToSessionId;
    use windows::Win32::System::Threading::GetCurrentProcessId;
    use windows::Win32::UI::Shell::{
        ASSOCF_IS_PROTOCOL, ASSOCSTR_PROGID, AssocQueryStringW, SHCNE_ASSOCCHANGED, SHCNF_IDLIST, SHChangeNotify,
        ShellExecuteW,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        AllowSetForegroundWindow, CreateWindowExW, DestroyWindow, FindWindowExW, GetWindowThreadProcessId,
        HWND_MESSAGE, SMTO_ABORTIFHUNG, SMTO_BLOCK, SW_SHOWNORMAL, SendMessageTimeoutW, WINDOW_EX_STYLE, WINDOW_STYLE,
        WM_COPYDATA,
    };
    use windows::core::{HSTRING, PCWSTR, PWSTR, w};

    use super::{BrowserKeys, COPYDATA_TAG, entries, link_data};
    use crate::win::RegKey;

    /// The registration written where it differs from this executable's; how many values were written. Windows is
    /// told its associations changed only when something was.
    pub fn register(keys: &BrowserKeys, exe: &str) -> Result<usize, String> {
        let mut written = 0;
        for e in entries(keys, exe) {
            let key = RegKey::create(HKEY_CURRENT_USER, &e.key)?;
            if key.get_string(e.name).as_deref() != Some(e.data.as_str()) {
                key.set_string(e.name, &e.data)?;
                written += 1;
            }
        }
        if written > 0 {
            // SAFETY: a notification with no items.
            unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
        }
        Ok(written)
    }

    /// Windows' class for `https` now (the default browser's), None: none said.
    pub fn https_class() -> Option<String> {
        let mut buf = [0u16; 256];
        let mut len = buf.len() as u32;
        // SAFETY: a null-terminated literal; `buf` holds `len` characters, as the call is told.
        let done = unsafe {
            AssocQueryStringW(
                ASSOCF_IS_PROTOCOL,
                ASSOCSTR_PROGID,
                w!("https"),
                PCWSTR::null(),
                Some(PWSTR(buf.as_mut_ptr())),
                &mut len,
            )
        };
        done.is_ok().then(|| crate::win::from_wide(&buf)).filter(|c| !c.is_empty())
    }

    /// Settings opened at a page of its own (`SETTINGS_PAGE`, `DEFAULT_APPS`).
    pub fn open_settings(page: &str) -> Result<(), String> {
        // SAFETY: null-terminated strings alive for the call; no window of ours is its owner.
        let done = unsafe {
            ShellExecuteW(None, w!("open"), &HSTRING::from(page), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL)
        };
        if done.0 as isize > 32 { Ok(()) } else { Err(format!("ShellExecute said {}", done.0 as isize)) }
    }

    /// Whether a window's process is in this process's session (a `WM_COPYDATA`'s sender).
    pub fn same_session(sender: HWND) -> bool {
        let mut pid = 0u32;
        // SAFETY: plain reads; an invalid window gives pid 0.
        unsafe { GetWindowThreadProcessId(sender, Some(&mut pid)) };
        if pid == 0 {
            return false;
        }
        let (mut theirs, mut ours) = (0u32, 0u32);
        // SAFETY: plain reads into out-parameters.
        unsafe {
            ProcessIdToSessionId(pid, &mut theirs).is_ok()
                && ProcessIdToSessionId(GetCurrentProcessId(), &mut ours).is_ok()
                && theirs == ours
        }
    }

    /// How a hand-over went.
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum Sent {
        Taken,
        /// No running Margin's message window found.
        NoMargin,
        /// Found, but it didn't take it within the wait (busy or hung).
        NotTaken,
    }

    /// A link handed to the running Margin's message window (`WM_COPYDATA`, from a message-only window of this
    /// process's own, so the receiver can check its session). This launch was the person's (a click in another app),
    /// so the running Margin's process (only it) may come to the front.
    pub fn send_link(url: &str) -> Sent {
        // SAFETY: Margin's message window found by its class and title in this desktop; its process read; a
        // message-only STATIC window of ours made as the sender and destroyed after; the data alive for the call
        // (SendMessageTimeout returns only once it's handled, or given up).
        unsafe {
            let Ok(margin) = FindWindowExW(Some(HWND_MESSAGE), None, w!("MarginMessages"), w!("Margin")) else {
                return Sent::NoMargin;
            };
            let mut pid = 0u32;
            GetWindowThreadProcessId(margin, Some(&mut pid));
            if pid != 0 {
                let _ = AllowSetForegroundWindow(pid);
            }
            let sender = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                w!("STATIC"),
                w!(""),
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                Some(HWND_MESSAGE),
                None,
                None,
                None,
            )
            .ok();
            let data = link_data(url);
            let cds = COPYDATASTRUCT {
                dwData: COPYDATA_TAG,
                cbData: (data.len() * 2) as u32,
                lpData: data.as_ptr() as *mut _,
            };
            let from = sender.map_or(0, |h| h.0 as usize);
            let mut result = 0usize;
            let done = SendMessageTimeoutW(
                margin,
                WM_COPYDATA,
                WPARAM(from),
                LPARAM(&cds as *const COPYDATASTRUCT as isize),
                SMTO_ABORTIFHUNG | SMTO_BLOCK,
                15_000,
                Some(&mut result),
            );
            if let Some(s) = sender {
                let _ = DestroyWindow(s);
            }
            if done.0 == 0 { Sent::NotTaken } else { Sent::Taken }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = r"C:\Users\Nora Field\AppData\Local\Programs\Margin\margin.exe";

    #[test]
    fn a_tests_registration_never_the_persons() {
        let person = browser_keys(None, false).expect("the person's");
        assert_eq!(person.classes, r"Software\Classes");
        assert_eq!(person.clients, r"Software\Clients\StartMenuInternet");
        assert_eq!(person.registered, r"Software\RegisteredApplications");
        assert_eq!(browser_keys(None, true), None, "a test run naming no key: nothing registered");
        let test = browser_keys(Some(r"Software\Margin E2E\x"), true).expect("the test's");
        assert_eq!(test.classes, r"Software\Margin E2E\x\Classes");
        assert_eq!(test.registered, r"Software\Margin E2E\x\RegisteredApplications");
        assert_eq!(browser_keys(Some(r"Software\..\x"), true), None, "no way out of it");
    }

    #[test]
    fn the_link_command_quotes_the_program_and_never_the_address() {
        assert_eq!(open_command(EXE), format!("\"{EXE}\" --link %1"));
        // (What Windows makes of it, read back as margin.exe reads it: the whole address, whatever it holds.)
        let url = r#"https://a.example/x"y --login %20"#;
        let line = open_command(EXE).replace("%1", url);
        assert_eq!(crate::args::link_of(&line).as_deref(), Some(url));
    }

    #[test]
    fn margin_registers_as_a_browser_for_web_links_only() {
        let keys = browser_keys(None, false).unwrap();
        let all = entries(&keys, EXE);
        let get =
            |key: &str, name: Option<&str>| all.iter().find(|e| e.key == key && e.name == name).map(|e| e.data.clone());
        let caps = r"Software\Clients\StartMenuInternet\Margin\Capabilities";
        assert_eq!(get(r"Software\Classes\MarginURL\shell\open\command", None), Some(open_command(EXE)));
        assert_eq!(get(&format!(r"{caps}\URLAssociations"), Some("http")).as_deref(), Some(PROG_ID));
        assert_eq!(get(&format!(r"{caps}\URLAssociations"), Some("https")).as_deref(), Some(PROG_ID));
        assert_eq!(get(r"Software\RegisteredApplications", Some("Margin")).as_deref(), Some(caps));
        assert_eq!(
            get(r"Software\Clients\StartMenuInternet\Margin\shell\open\command", None),
            Some(format!("\"{EXE}\""))
        );
        assert!(!all.iter().any(|e| e.key.contains("FileAssociations")), "no file types: HTML files stay the person's");
        assert!(all.iter().all(|e| !e.key.contains("UserChoice")), "the person's choice never touched");
        // A test's: the same, under its own key, its RegisteredApplications line naming its own capabilities.
        let test = browser_keys(Some(r"Software\Margin E2E\x"), true).unwrap();
        let t = entries(&test, EXE);
        assert!(t.iter().all(|e| e.key.starts_with(r"Software\Margin E2E\x\")), "{t:?}");
        assert!(t.iter().any(|e| e.name == Some("Margin")
            && e.data == r"Software\Margin E2E\x\Clients\StartMenuInternet\Margin\Capabilities"));
    }

    #[test]
    fn margin_is_the_default_when_https_is_its_class() {
        assert!(is_default(Some("MarginURL")));
        assert!(is_default(Some("marginurl")));
        assert!(!is_default(Some("MSEdgeHTM")));
        assert!(!is_default(None));
    }

    #[test]
    fn a_link_handed_over_is_margins_tag_within_its_limit() {
        let url = "https://a.example/é\u{1F600}";
        let wide = link_data(url);
        let bytes: Vec<u8> = wide.iter().flat_map(|u| u.to_le_bytes()).collect();
        assert_eq!(received(COPYDATA_TAG, bytes.len(), || bytes.clone()), Received::Link(url.into()));
        assert_eq!(received(COPYDATA_TAG + 1, bytes.len(), || bytes.clone()), Received::NotOurs, "another tag");
        assert_eq!(received(COPYDATA_TAG, 3, || vec![1, 2, 3]), Received::NotOurs, "an odd length");
        let mut read = false;
        assert_eq!(
            received(COPYDATA_TAG, COPYDATA_MAX + 2, || {
                read = true;
                Vec::new()
            }),
            Received::TooLong(COPYDATA_MAX + 2)
        );
        assert!(!read, "too long: never read");
        assert_eq!(
            received(COPYDATA_TAG, COPYDATA_MAX, || [0x41u8, 0].repeat(COPYDATA_MAX / 2)),
            Received::Link("A".repeat(COPYDATA_MAX / 2)),
            "at the limit: taken"
        );
        // A lone surrogate: a stand-in, never a refusal of the whole (the core judges the address).
        let lone: Vec<u8> = [0xD800u16, 0x41].iter().flat_map(|u| u.to_le_bytes()).collect();
        assert_eq!(received(COPYDATA_TAG, 4, || lone.clone()), Received::Link("\u{FFFD}A".into()));
    }
}
