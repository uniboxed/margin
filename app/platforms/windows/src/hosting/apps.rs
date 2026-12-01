//! What the hosting engine's runs read of an app on Windows (margin-core host/launch.rs `LaunchFacts`, acquire.rs
//! `AcquireFacts`; step 6b-2's ports, docs/HOST-ENGINE-CORE.md): its instances (oldest first: the first live one is the
//! one reused), its windows as the window server lists them and as the Mac's accessibility would (`listed`, `main`,
//! `focused`), the modifier keys held, and its processes' exits. The rules here are only Windows' readings of those
//! facts; every decision is the core's. OS-neutral, with the Win32 half below.
//!
//! An app's instances: a packaged app's processes are its package family's (the id's part before `!`); a desktop
//! app's, its executable's (its id when that's a path, a known folder's GUID first resolved; else its shortcut's
//! target).

use std::collections::HashSet;

/// How an app's processes are known.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum AppKey {
    /// A packaged app: its package family.
    Packaged(String),
    /// A desktop app: its executable's full path.
    Desktop(String),
}

/// An app's key from its AppsFolder id and its shortcut's target (`known`: a known folder's path by its GUID, as
/// `{1AC14E77-…}`). None: nothing it runs as is known.
pub fn app_key(id: &str, target: Option<&str>, known: &dyn Fn(&str) -> Option<String>) -> Option<AppKey> {
    let exe = |p: &str| p.len() > 4 && p[p.len() - 4..].eq_ignore_ascii_case(".exe");
    if let Some((family, _)) = id.split_once('!') {
        return Some(AppKey::Packaged(family.to_string()));
    }
    if exe(id) {
        // (A known folder's GUID first, as `{GUID}\rest`; else a full path.)
        if let Some(rest) = id.strip_prefix('{') {
            let (guid, path) = rest.split_once("}\\")?;
            let folder = known(&format!("{{{guid}}}"))?;
            return Some(AppKey::Desktop(format!("{}\\{path}", folder.trim_end_matches('\\'))));
        }
        return Some(AppKey::Desktop(id.to_string()));
    }
    target.filter(|t| exe(t)).map(|t| AppKey::Desktop(t.to_string()))
}

/// The modifier keys held, by margin-core's names (host/keys.rs: control, option, shift, command): Ctrl, Alt, Shift,
/// the Windows key.
pub fn held(ctrl: bool, alt: bool, shift: bool, win: bool) -> Vec<String> {
    [(ctrl, "control"), (alt, "option"), (shift, "shift"), (win, "command")]
        .into_iter()
        .filter(|(on, _)| *on)
        .map(|(_, name)| name.to_string())
        .collect()
}

/// An app's processes, oldest first (by when each started; then by pid): the first is the one reused.
pub fn oldest_first(found: Vec<(u32, Option<u64>)>) -> Vec<i64> {
    let mut v = found;
    // (Unread start times after every read one, then by pid.)
    v.sort_by_key(|&(pid, at)| (at.is_none(), at.unwrap_or(0), pid));
    v.into_iter().map(|(pid, _)| i64::from(pid)).collect()
}

/// One top-level window of the app's, as read.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Win {
    pub hwnd: i64,
    pub visible: bool,
    pub minimized: bool,
    pub owned: bool,
    /// `WS_CAPTION`, `WS_EX_APPWINDOW`.
    pub caption: bool,
    pub app_window: bool,
}

/// What the Mac's accessibility gives (MacPro, 2026-11-30): its top-level unowned windows with a caption or the app
/// window style, visible or minimized, each with whether it's minimized, front to back (`windows` as read), Margin's
/// hosted ones left out; the frontmost of them (`main`), and the one in front of everything if it's one of them
/// (`focused`).
pub fn listed(
    windows: &[Win],
    hosted: &HashSet<i64>,
    foreground: Option<i64>,
) -> (Vec<(i64, bool)>, Option<i64>, Option<i64>) {
    let list: Vec<(i64, bool)> = windows
        .iter()
        .filter(|w| !w.owned && (w.visible || w.minimized) && (w.caption || w.app_window) && !hosted.contains(&w.hwnd))
        .map(|w| (w.hwnd, w.minimized))
        .collect();
    let main = list.first().map(|(h, _)| *h);
    let focused = foreground.filter(|f| list.iter().any(|(h, _)| h == f));
    (list, main, focused)
}

/// One of an app's top-level windows as `asking` reads it: its owner (0: none), whether it's visible and enabled.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Owned {
    pub hwnd: i64,
    pub owner: i64,
    pub visible: bool,
    pub enabled: bool,
}

/// Whether the app asks something in `window` (`enabled`: it takes input): Windows' equivalent of a Mac app's sheet or
/// alert, a modal dialog it owns. Windows disables a modal dialog's owner while it's up, so: the window disabled and a
/// visible, enabled window owned by it (or by a window it owns, a dialog's own dialog) among the app's. A modeless
/// window it owns (a Find) leaves it enabled: not asking. (A packaged app's dialog is drawn inside its own window, not
/// a window of its own: never seen here.)
pub fn asking(window: i64, enabled: bool, windows: &[Owned]) -> bool {
    if enabled {
        return false;
    }
    let mut owners = vec![window];
    // (Each pass takes in the windows owned by those found so far; a chain is never longer than the windows.)
    for _ in 0..windows.len() {
        let before = owners.len();
        for w in windows {
            if !owners.contains(&w.hwnd) && owners.contains(&w.owner) {
                owners.push(w.hwnd);
            }
        }
        if owners.len() == before {
            break;
        }
    }
    windows.iter().any(|w| w.hwnd != window && owners.contains(&w.owner) && w.visible && w.enabled)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn win(hwnd: i64, owner: i64, visible: bool, enabled: bool) -> Owned {
        Owned { hwnd, owner, visible, enabled }
    }

    #[test]
    fn asking_a_dialog_its_window_owns_up_with_its_window_disabled() {
        let dialog = [win(0x20, 0x10, true, true)];
        assert!(asking(0x10, false, &dialog), "a modal dialog: its owner disabled under it");
        assert!(!asking(0x10, true, &dialog), "its window still takes input: a modeless window (a Find), not asking");
        assert!(!asking(0x10, false, &[win(0x20, 0x10, false, true)]), "a hidden one: nothing on screen");
        assert!(!asking(0x10, false, &[win(0x20, 0x10, true, false)]), "a disabled one: not the one asking");
        assert!(!asking(0x10, false, &[win(0x20, 0x30, true, true)]), "another window's dialog");
        assert!(!asking(0x10, false, &[]), "disabled with nothing of its own up: not asking");
        // (A dialog's own dialog: owned through the first one, which it disabled in turn.)
        let chain = [win(0x20, 0x10, true, false), win(0x30, 0x20, true, true)];
        assert!(asking(0x10, false, &chain));
    }

    fn known(guid: &str) -> Option<String> {
        (guid == "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}").then(|| "C:\\Windows\\system32".to_string())
    }

    #[test]
    fn an_apps_key_from_its_id() {
        assert_eq!(
            app_key("Microsoft.WindowsNotepad_8wekyb3d8bbwe!App", None, &known),
            Some(AppKey::Packaged("Microsoft.WindowsNotepad_8wekyb3d8bbwe".into()))
        );
        assert_eq!(
            app_key("{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\charmap.exe", None, &known),
            Some(AppKey::Desktop("C:\\Windows\\system32\\charmap.exe".into()))
        );
        assert_eq!(app_key("{00000000-0000-0000-0000-000000000000}\\x.exe", None, &known), None, "a folder unknown");
        assert_eq!(app_key("C:\\Tools\\thing.exe", None, &known), Some(AppKey::Desktop("C:\\Tools\\thing.exe".into())));
        assert_eq!(
            app_key("Chrome", Some("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"), &known),
            Some(AppKey::Desktop("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe".into()))
        );
        assert_eq!(app_key("Chrome", None, &known), None, "an explicit id with nothing known it starts");
        assert_eq!(app_key("Microsoft.Windows.Computer", Some("C:\\x\\compmgmt.msc"), &known), None);
    }

    #[test]
    fn the_keys_held_by_the_cores_names() {
        assert_eq!(held(true, false, true, false), vec!["control".to_string(), "shift".to_string()]);
        assert_eq!(held(false, true, false, true), vec!["option".to_string(), "command".to_string()]);
        assert!(held(false, false, false, false).is_empty());
    }

    #[test]
    fn instances_oldest_first_the_first_reused() {
        assert_eq!(oldest_first(vec![(30, Some(200)), (10, Some(300)), (20, Some(100))]), vec![20, 30, 10]);
        assert_eq!(oldest_first(vec![(5, None), (4, None), (9, Some(1))]), vec![9, 4, 5], "unread: after, by pid");
    }

    #[test]
    fn its_windows_as_the_macs_accessibility_would_list_them() {
        let w = |hwnd, visible, minimized, owned, caption, app_window| Win {
            hwnd,
            visible,
            minimized,
            owned,
            caption,
            app_window,
        };
        let windows = [
            w(1, false, false, false, true, false), // hidden, not minimized: not listed
            w(2, true, false, true, true, false),   // owned (a dialog): not listed
            w(3, true, false, false, false, false), // no caption, not an app window (a tooltip, a splash): not listed
            w(4, true, false, false, true, false),  // the frontmost: main
            w(5, false, true, false, true, false),  // minimized: listed, minimized
            w(6, true, false, false, false, true),  // the app window style: listed
            w(7, true, false, false, true, false),  // hosted by Margin: left out
        ];
        let hosted: HashSet<i64> = [7].into();
        let (listed_, main, focused) = listed(&windows, &hosted, Some(6));
        assert_eq!(listed_, vec![(4, false), (5, true), (6, false)]);
        assert_eq!((main, focused), (Some(4), Some(6)));
        let (_, _, focused) = listed(&windows, &hosted, Some(7));
        assert_eq!(focused, None, "the one in front hosted, or another app's: none");
        assert_eq!(listed(&[], &hosted, None), (vec![], None, None));
    }
}

#[cfg(windows)]
pub use win::{AppWindows, ExitWatch, asking_now, held_now, instances, known_folder, windows_of};

#[cfg(windows)]
mod win {
    use std::collections::{HashMap, HashSet};
    use std::sync::{Arc, Mutex};

    use margin_core::system::ServerWindow;
    use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, INVALID_HANDLE_VALUE, LPARAM};
    use windows::Win32::Storage::Packaging::Appx::GetPackageFamilyName;
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::System::Threading::{
        INFINITE, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, RegisterWaitForSingleObject,
        UnregisterWaitEx, WT_EXECUTEONLYONCE,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
    };
    use windows::Win32::UI::Shell::{KF_FLAG_DEFAULT, SHGetKnownFolderPath};
    use windows::Win32::UI::Input::KeyboardAndMouse::IsWindowEnabled;
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumChildWindows, GW_OWNER, GWL_STYLE, GetForegroundWindow, GetWindow, GetWindowLongPtrW,
        GetWindowThreadProcessId, IsWindowVisible, WS_CAPTION, WS_EX_APPWINDOW,
    };
    use windows::core::{BOOL, GUID, PWSTR};

    use super::{AppKey, Owned, Win, listed, oldest_first};

    /// Whether `window`'s app asks something now (`super::asking`, over its own process's top-level windows).
    pub fn asking_now(window: i64) -> bool {
        let w = HWND(window as isize as *mut core::ffi::c_void);
        let pid_of = |h: HWND| {
            let mut pid = 0u32;
            // SAFETY: a plain read of a window that may have gone (0 then).
            unsafe { GetWindowThreadProcessId(h, Some(&mut pid)) };
            pid
        };
        let pid = pid_of(w);
        if pid == 0 {
            return false;
        }
        // SAFETY: plain reads of windows that may have gone (false, or no owner, then).
        let read = |h: HWND| unsafe {
            Owned {
                hwnd: h.0 as isize as i64,
                owner: GetWindow(h, GW_OWNER).map_or(0, |o| o.0 as isize as i64),
                visible: IsWindowVisible(h).as_bool(),
                enabled: IsWindowEnabled(h).as_bool(),
            }
        };
        let windows: Vec<Owned> = top_level().into_iter().filter(|h| pid_of(*h) == pid).map(read).collect();
        super::asking(window, read(w).enabled, &windows)
    }
    use crate::browsers::{WinWindowSource, class_name, facts, top_level};
    use crate::queue::Wake;
    use crate::screens::ScreenMap;

    /// A known folder's path by its GUID (`{1AC14E77-…}`), as AppsFolder ids name a desktop app's folder.
    pub fn known_folder(guid: &str) -> Option<String> {
        let id = GUID::try_from(guid.trim_start_matches('{').trim_end_matches('}')).ok()?;
        // SAFETY: a GUID alive for the call; the path the shell allocated read once, then freed.
        unsafe {
            let p: PWSTR = SHGetKnownFolderPath(&id, KF_FLAG_DEFAULT, None).ok()?;
            let s = p.to_string().ok();
            CoTaskMemFree(Some(p.0 as *const _));
            s
        }
    }

    fn package_family(pid: u32) -> Option<String> {
        // SAFETY: a limited query handle, closed below; a buffer of the length passed.
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 256];
            let mut len = buf.len() as u32;
            let r = GetPackageFamilyName(h, &mut len, Some(PWSTR(buf.as_mut_ptr())));
            let _ = CloseHandle(h);
            (r.0 == 0 && len > 1).then(|| String::from_utf16_lossy(&buf[..(len - 1) as usize]))
        }
    }

    /// The app's processes now, oldest first (the first is the one reused).
    pub fn instances(key: &AppKey) -> Vec<i64> {
        let wanted = match key {
            AppKey::Desktop(path) => crate::paths::file_name_lower(path),
            AppKey::Packaged(_) => String::new(),
        };
        let found: Vec<(u32, Option<u64>)> = crate::process::all()
            .into_iter()
            .filter(|(pid, exe)| match key {
                // (Its file name first, then its full path: one image read for the few that match.)
                AppKey::Desktop(path) => {
                    *exe == wanted
                        && crate::process::image_path(*pid).is_some_and(|p| crate::paths::same_file_path(&p, path))
                }
                AppKey::Packaged(family) => package_family(*pid).is_some_and(|f| f.eq_ignore_ascii_case(family)),
            })
            .map(|(pid, _)| (pid, crate::process::started_at(pid)))
            .collect();
        oldest_first(found)
    }

    /// The modifier keys held now, by margin-core's names.
    pub fn held_now() -> Vec<String> {
        // SAFETY: plain reads of the keys' state.
        let down = |vk: i32| unsafe { GetAsyncKeyState(vk) } < 0;
        super::held(
            down(VK_CONTROL.0.into()),
            down(VK_MENU.0.into()),
            down(VK_SHIFT.0.into()),
            down(VK_LWIN.0.into()) || down(VK_RWIN.0.into()),
        )
    }

    /// The app's windows as the runs read them: the window server's (`candidates`, its hosted ones left out) and the
    /// Mac's accessibility's (`listed`, `main`, `focused`).
    #[derive(Clone, Debug, Default)]
    pub struct AppWindows {
        pub candidates: Vec<ServerWindow>,
        pub listed: Vec<(i64, bool)>,
        pub main: Option<i64>,
        pub focused: Option<i64>,
    }

    unsafe extern "system" fn core_window(h: HWND, data: LPARAM) -> BOOL {
        // SAFETY: `data` is the `&mut u32` `frame_owner` passed, alive for the whole EnumChildWindows call.
        let pid = unsafe { &mut *(data.0 as *mut u32) };
        if class_name(h) == "Windows.UI.Core.CoreWindow" {
            // SAFETY: an out-parameter for a window that exists or just went (0 then).
            unsafe { GetWindowThreadProcessId(h, Some(pid)) };
            return BOOL(0);
        }
        BOOL(1)
    }

    /// A UWP app's frame (`ApplicationFrameWindow`, ApplicationFrameHost's): the app's process, its `CoreWindow`'s.
    fn frame_owner(h: HWND) -> Option<u32> {
        let mut pid = 0u32;
        // SAFETY: the callback runs only during this call, with a pointer to `pid`, which outlives it.
        let _ = unsafe { EnumChildWindows(Some(h), Some(core_window), LPARAM(&mut pid as *mut u32 as isize)) };
        (pid != 0).then_some(pid)
    }

    pub fn windows_of(pids: &HashSet<u32>, hosted: &HashSet<i64>) -> AppWindows {
        let screens = ScreenMap::read();
        let mut wins = Vec::new();
        let mut candidates = Vec::new();
        for (order, h) in top_level().into_iter().enumerate() {
            let mut f = facts(h);
            if class_name(h) == "ApplicationFrameWindow"
                && let Some(owner) = frame_owner(h)
            {
                f.pid = owner;
            }
            // (A packaged app's content window is a top-level window of its own process for a moment as it starts,
            // before Windows moves it into its frame: never an app's window itself.)
            if !pids.contains(&f.pid) || class_name(h) == "Windows.UI.Core.CoreWindow" {
                continue;
            }
            let hwnd = h.0 as isize as i64;
            // SAFETY: a plain read of a window that may have gone (0 then).
            let style = unsafe { GetWindowLongPtrW(h, GWL_STYLE) } as u32;
            wins.push(Win {
                hwnd,
                visible: f.visible,
                minimized: f.minimized,
                owned: f.owned,
                caption: style & WS_CAPTION.0 == WS_CAPTION.0,
                app_window: f.ex_style & WS_EX_APPWINDOW.0 != 0,
            });
            if (f.visible || f.minimized)
                && !hosted.contains(&hwnd)
                && let Some(w) = WinWindowSource::server_window(&screens, &f, order)
            {
                candidates.push(w);
            }
        }
        // SAFETY: no arguments; a null window when none is in front.
        let front = unsafe { GetForegroundWindow() };
        let foreground = (!front.is_invalid()).then_some(front.0 as isize as i64);
        let (listed_, main, focused) = listed(&wins, hosted, foreground);
        AppWindows { candidates, listed: listed_, main, focused }
    }

    /// One process waited on (`RegisterWaitForSingleObject`): its exit recorded and the UI woken, never more.
    struct Watched {
        wait: HANDLE,
        process: HANDLE,
        context: *mut Context,
    }

    struct Context {
        pid: u32,
        exited: Arc<Mutex<Vec<u32>>>,
        wake: Wake,
    }

    unsafe extern "system" fn on_exit(context: *mut core::ffi::c_void, _timed_out: bool) {
        // SAFETY: the Context `watch` boxed for this wait, freed only after the wait is unregistered (which waits
        // for this callback to be over).
        let c = unsafe { &*(context as *const Context) };
        if let Ok(mut v) = c.exited.lock() {
            v.push(c.pid);
        }
        (c.wake)();
    }

    /// The exits of the processes the engine waits on: each recorded by the thread pool's wait, the UI woken to take
    /// them (`drain`), as the WinEvent sinks do.
    pub struct ExitWatch {
        watched: std::cell::RefCell<HashMap<u32, Watched>>,
        exited: Arc<Mutex<Vec<u32>>>,
        wake: Wake,
    }

    impl ExitWatch {
        pub fn new(wake: Wake) -> Self {
            ExitWatch { watched: Default::default(), exited: Arc::default(), wake }
        }

        /// Waited on from now (false: its process couldn't be opened, already gone).
        pub fn watch(&self, pid: u32) -> bool {
            if self.watched.borrow().contains_key(&pid) {
                return true;
            }
            // SAFETY: a handle that can only be waited on; owned by `Watched`, closed in `forget`.
            let Ok(process) = (unsafe { OpenProcess(PROCESS_SYNCHRONIZE, false, pid) }) else { return false };
            let context =
                Box::into_raw(Box::new(Context { pid, exited: self.exited.clone(), wake: self.wake.clone() }));
            let mut wait = HANDLE::default();
            // SAFETY: `process` is open; the callback and its context outlive the wait (unregistered before freed).
            let ok = unsafe {
                RegisterWaitForSingleObject(
                    &mut wait,
                    process,
                    Some(on_exit),
                    Some(context as *const core::ffi::c_void),
                    INFINITE,
                    WT_EXECUTEONLYONCE,
                )
            };
            if ok.is_err() {
                // SAFETY: made above, never handed out.
                unsafe {
                    drop(Box::from_raw(context));
                    let _ = CloseHandle(process);
                }
                return false;
            }
            self.watched.borrow_mut().insert(pid, Watched { wait, process, context });
            true
        }

        /// The exits since the last call, in order.
        pub fn drain(&self) -> Vec<u32> {
            let v = self.exited.lock().map(|mut v| std::mem::take(&mut *v)).unwrap_or_default();
            for pid in &v {
                self.forget(*pid);
            }
            v
        }

        /// No longer waited on.
        pub fn forget(&self, pid: u32) {
            let Some(w) = self.watched.borrow_mut().remove(&pid) else { return };
            // SAFETY: the wait registered in `watch`; INVALID_HANDLE_VALUE waits for a running callback to be over, so
            // the context is freed only after; then the process handle closed.
            unsafe {
                let _ = UnregisterWaitEx(w.wait, Some(INVALID_HANDLE_VALUE));
                drop(Box::from_raw(w.context));
                let _ = CloseHandle(w.process);
            }
        }
    }

    impl Drop for ExitWatch {
        fn drop(&mut self) {
            let pids: Vec<u32> = self.watched.borrow().keys().copied().collect();
            for pid in pids {
                self.forget(pid);
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use std::sync::atomic::{AtomicUsize, Ordering};

        #[test]
        fn a_known_folder_by_its_guid() {
            let system = known_folder("{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}").unwrap_or_default();
            assert!(system.to_lowercase().ends_with("\\system32"), "{system}");
            assert_eq!(known_folder("{not a guid}"), None);
        }

        #[test]
        fn this_processs_own_executable_finds_this_process() {
            let exe = std::env::current_exe().unwrap().to_string_lossy().into_owned();
            let own = i64::from(std::process::id());
            assert!(instances(&AppKey::Desktop(exe)).contains(&own));
            assert!(instances(&AppKey::Packaged("NoSuch.Family_0000000000000".into())).is_empty());
        }

        #[test]
        #[ignore = "starts Calculator and Character Map on this PC, reads their windows, closes the ones it started"]
        fn real_apps_their_instances_and_windows() {
            use windows::Win32::Foundation::{LPARAM, WPARAM};
            use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx};
            use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
            // SAFETY: COM on this test's thread, for the activation manager.
            let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
            let system = known_folder("{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}").unwrap();
            let apps = [
                (
                    "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App",
                    AppKey::Packaged("Microsoft.WindowsCalculator_8wekyb3d8bbwe".into()),
                ),
                (
                    "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\charmap.exe",
                    AppKey::Desktop(format!("{system}\\charmap.exe")),
                ),
            ];
            for (id, key) in apps {
                let before: HashSet<i64> = instances(&key).into_iter().collect();
                crate::hosted::apps_win32::launch(id).unwrap();
                let mut seen = AppWindows::default();
                let mut live = Vec::new();
                for _ in 0..80 {
                    live = instances(&key);
                    let pids: HashSet<u32> = live.iter().map(|p| *p as u32).collect();
                    seen = windows_of(&pids, &HashSet::new());
                    if !seen.listed.is_empty() && !seen.candidates.is_empty() {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(100));
                }
                eprintln!(
                    "{id}: live {live:?}, listed {:?}, main {:?}, candidates {:?}",
                    seen.listed,
                    seen.main,
                    seen.candidates.iter().map(|w| (w.number, w.pid, w.on_screen)).collect::<Vec<_>>()
                );
                assert!(!live.is_empty(), "{id}: its process found");
                assert!(!seen.listed.is_empty() && seen.main.is_some(), "{id}: its window listed");
                assert!(
                    seen.candidates.iter().all(|w| live.contains(&i64::from(w.pid))),
                    "{id}: every candidate its own"
                );
                // (Only what this test started is closed.)
                for w in seen.candidates.iter().filter(|w| !before.contains(&i64::from(w.pid))) {
                    // SAFETY: a window that may have gone since (then nothing happens).
                    let _ = unsafe {
                        PostMessageW(Some(HWND(w.number as isize as *mut _)), WM_CLOSE, WPARAM(0), LPARAM(0))
                    };
                }
            }
        }
        #[test]
        fn an_exit_recorded_and_woken() {
            let woken = Arc::new(AtomicUsize::new(0));
            let w = woken.clone();
            let watch = ExitWatch::new(Arc::new(move || {
                w.fetch_add(1, Ordering::SeqCst);
            }));
            // (A process that lives about a second: waited on before it ends.)
            let mut child = std::process::Command::new("ping").args(["-n", "2", "127.0.0.1"]).spawn().unwrap();
            let pid = child.id();
            assert!(watch.watch(pid), "its process opened and waited on");
            assert!(watch.drain().is_empty(), "not exited yet");
            let _ = child.wait();
            let mut got = Vec::new();
            for _ in 0..300 {
                got.extend(watch.drain());
                if !got.is_empty() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            assert_eq!(got, vec![pid], "its exit recorded");
            assert_eq!(woken.load(Ordering::SeqCst), 1, "the UI woken once");
            assert!(!watch.watch(u32::MAX - 1), "a process that isn't there: not waited on");
        }
    }
}
