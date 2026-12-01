//! The engine's apps calls on Win32 (`super::engine::Apps`): an app started by its id (`apps_win32::launch`), its
//! processes and windows read as hosting/apps.rs reads them, the keys held, asked to quit (its windows asked to close).
//! Windows only.

use std::collections::{HashMap, HashSet};

use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{GetWindowThreadProcessId, IsIconic, IsWindow, PostMessageW, WM_CLOSE};

use super::engine::Apps;
use super::open::AppRead;
use crate::hosting::apps::{self, AppKey};

/// The apps as Windows has them, with each app's shortcut target from the shell's list (a desktop app's executable
/// when its id doesn't name it).
#[derive(Default)]
pub struct WinApps {
    pub targets: HashMap<String, Option<String>>,
    keys: HashMap<String, Option<AppKey>>,
    /// Each browser process's main process, as found (a pid's root never changes while it lives).
    roots: HashMap<u32, u32>,
}

/// The Windows id of an app's id as Margin has it (margin-core `app_token`'s), or the id as it is.
fn windows_id(app: &str) -> String {
    margin_core::apps::app_id(app).unwrap_or_else(|| app.to_string())
}

impl WinApps {
    fn key(&mut self, app: &str) -> Option<AppKey> {
        if let Some(k) = self.keys.get(app) {
            return k.clone();
        }
        let id = windows_id(app);
        let target = self.targets.get(&id).cloned().flatten();
        let k = apps::app_key(&id, target.as_deref(), &apps::known_folder);
        self.keys.insert(app.to_string(), k.clone());
        k
    }
}

/// The browser's main process a process belongs to: up its parents while they're the same executable (host.rs's),
/// kept in `roots`.
fn root_in(roots: &mut HashMap<u32, u32>, pid: u32) -> u32 {
    if let Some(r) = roots.get(&pid) {
        return *r;
    }
    let name = crate::process::image_path(pid).map(|p| crate::paths::file_name_lower(&p)).unwrap_or_default();
    let mut root = pid;
    for _ in 0..4 {
        match crate::process::parent(root) {
            Some((parent, exe)) if !name.is_empty() && exe == name && parent != root => root = parent,
            _ => break,
        }
    }
    roots.insert(pid, root);
    root
}

impl Apps for WinApps {
    fn browser_windows(&mut self) -> Vec<crate::chromium::Candidate> {
        let roots = std::cell::RefCell::new(std::mem::take(&mut self.roots));
        let windows = crate::browsers::candidates(|pid| root_in(&mut roots.borrow_mut(), pid));
        self.roots = roots.into_inner();
        windows
    }
    fn band(&mut self, window: i64) -> Option<f64> {
        crate::browsers::band(window)
    }
    fn launch(&mut self, app: &str) -> bool {
        let id = windows_id(app);
        match super::apps_win32::launch(&id) {
            Ok(pid) => {
                crate::log::note(format!("host: {id} started (its process {pid:?})"));
                true
            }
            Err(e) => {
                crate::log::warn(format!("host: {e}"));
                false
            }
        }
    }
    fn instances(&mut self, id: &str) -> Vec<i64> {
        self.key(id).map(|k| apps::instances(&k)).unwrap_or_default()
    }
    fn windows(&mut self, pids: &[i64], hosted: &[i64]) -> AppRead {
        let pids: HashSet<u32> = pids.iter().filter_map(|p| u32::try_from(*p).ok()).collect();
        let hosted: HashSet<i64> = hosted.iter().copied().collect();
        let w = apps::windows_of(&pids, &hosted);
        AppRead { candidates: w.candidates, listed: w.listed, main: w.main, focused: w.focused }
    }
    fn held(&mut self) -> Vec<String> {
        apps::held_now()
    }
    fn minimized(&mut self, window: i64) -> Option<bool> {
        // SAFETY: a plain read of a window that may have gone (false then).
        Some(unsafe { IsIconic(HWND(window as isize as *mut core::ffi::c_void)) }.as_bool())
    }
    fn quit(&mut self, pid: i64) {
        // (Its windows asked to close, as a person's close would: it may ask to save. Never ended by force.)
        let pids: HashSet<u32> = u32::try_from(pid).into_iter().collect();
        for (w, _) in apps::windows_of(&pids, &HashSet::new()).listed {
            // SAFETY: a message posted to a window that may have gone (then it fails, harmlessly).
            let _ = unsafe { PostMessageW(Some(HWND(w as isize as *mut _)), WM_CLOSE, WPARAM(0), LPARAM(0)) };
        }
    }
    fn owner(&mut self, window: i64) -> Option<u32> {
        let mut pid = 0u32;
        // SAFETY: a plain read of a window that may have gone (0 then).
        unsafe { GetWindowThreadProcessId(HWND(window as isize as *mut core::ffi::c_void), Some(&mut pid)) };
        (pid != 0).then_some(pid)
    }
    fn window_open(&mut self, window: i64) -> bool {
        // SAFETY: a plain read of a window that may have gone (false then).
        unsafe { IsWindow(Some(HWND(window as isize as *mut core::ffi::c_void))) }.as_bool()
    }
    fn press(&mut self, window: i64) -> bool {
        // (A person's close: its app may ask to save.)
        // SAFETY: a message posted to a window that may have gone (then it fails).
        unsafe { PostMessageW(Some(HWND(window as isize as *mut _)), WM_CLOSE, WPARAM(0), LPARAM(0)) }.is_ok()
    }
    fn asking(&mut self, window: i64) -> bool {
        apps::asking_now(window)
    }

    fn runs(&mut self, pid: i64) -> bool {
        u32::try_from(pid).is_ok_and(|p| crate::process::all().iter().any(|(q, _)| *q == p))
    }
    fn started(&mut self, pid: i64) -> Option<f64> {
        // (100 ns since 1601, as seconds.)
        u32::try_from(pid).ok().and_then(crate::process::started_at).map(|t| t as f64 / 1e7)
    }
    fn exe(&mut self, pid: i64) -> String {
        u32::try_from(pid).ok().and_then(crate::process::image_path).unwrap_or_default()
    }
}
