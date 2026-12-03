//! The crash watchdog (docs/HOSTED-WINDOWS-CHROMIUM.md §4.6 and §9 answer 3, Tirth 2026-11-22): a crash must never
//! leave the person's apps hidden until Margin's next start. Margin starts `margin.exe --watch <pid> <start>` for
//! itself at launch, once its own recovery is done: the same executable in a mode that makes no window, no web view,
//! no session and no library (main.rs returns into `run` before any of them exists), about 2 MB, no CPU. It waits on
//! that Margin's process handle (no timer, no polling) and, the moment it ends, runs the start's own recovery
//! (hosted/win32.rs `recover`, its decision hosted/recovery.rs `decide`, the core's plan): with no marker, a quit that
//! gave every window back, nothing; after a crash, each window still its process's given back as it was found, its
//! taskbar button back, the marker cleared. Then it exits: it never outlives the Margin it watches (an update replaces
//! margin.exe once Margin quits; a watchdog left running would hold its image).
//!
//! - The apps Margin started are left running after a crash the watchdog saw (their windows given back, they're the
//!   person's to close), where the next start's recovery quits them: those windows were hidden until then, these are
//!   on screen at once and may be in use.
//! - It and the start's recovery never run together: both hold `Local\Margin-recovery-<SID>` while they recover (a
//!   relaunch right after a crash waits for the watchdog, up to `START_WAIT_MS`, then finds the marker cleared).
//! - Limits (docs/windows/UNVERIFIED.md): a Margin that hangs without ending never wakes it (no heartbeat, by
//!   decision); `taskkill /f /im margin.exe` ends it too (the same image name), and the next start recovers as before.
//!
//! The arguments are OS-neutral (tested on any OS); the rest is Win32.

/// The watchdog's flag (args.rs): first, then the watched Margin's pid and its process's start (100 ns since 1601).
pub const FLAG: &str = "--watch";
/// How long the start's recovery waits for a watchdog still recovering.
pub const START_WAIT_MS: u32 = 2_000;
/// How long a watchdog waits for a start's recovery under way before its own (that start's marker is its own then).
pub const WATCH_WAIT_MS: u32 = 10_000;

/// The Margin to watch, from the arguments after the flag: exactly a pid and a start, both above 0.
pub fn watched(args: &[String]) -> Option<(u32, u64)> {
    let [pid, started] = args else { return None };
    let pid: u32 = pid.parse().ok().filter(|p| *p > 0)?;
    let started: u64 = started.parse().ok().filter(|s| *s > 0)?;
    Some((pid, started))
}

/// The watchdog's command line for the Margin `pid` that started at `started` (the executable's own path first).
pub fn command_line(exe: &str, pid: u32, started: u64) -> String {
    format!("\"{exe}\" {FLAG} {pid} {started}")
}

/// The recovery's lock's name for a user (a session's own: `Local\`).
pub fn lock_name(sid: &str) -> String {
    format!(r"Local\Margin-recovery-{sid}")
}

#[cfg(windows)]
pub use win::*;

#[cfg(windows)]
mod win {
    use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0};
    use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx};
    use windows::Win32::System::Threading::{
        CREATE_BREAKAWAY_FROM_JOB, CREATE_NEW_PROCESS_GROUP, CREATE_NO_WINDOW, CreateMutexW, CreateProcessW,
        GetExitCodeProcess, INFINITE, OpenProcess, PROCESS_CREATION_FLAGS, PROCESS_INFORMATION,
        PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, ReleaseMutex, STARTUPINFOW, WaitForSingleObject,
    };
    use windows::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext};
    use windows::core::{HSTRING, PCWSTR, PWSTR};

    use super::{START_WAIT_MS, WATCH_WAIT_MS, command_line, lock_name};
    use crate::log;
    use crate::win::Handle;

    /// The recovery's lock, held while a recovery runs (released, then closed, when it drops).
    pub struct RecoveryLock(Handle);

    impl Drop for RecoveryLock {
        fn drop(&mut self) {
            // SAFETY: the mutex is this process's, owned by this thread since `recovery_lock`'s wait.
            let _ = unsafe { ReleaseMutex(self.0.raw()) };
        }
    }

    /// The recovery's lock for this user, waited for at most `wait_ms`. None: not had (made or waited for in vain:
    /// the recovery goes on all the same, its decision the core's, a marker of a Margin that runs left alone).
    pub fn recovery_lock(sid: &str, wait_ms: u32) -> Option<RecoveryLock> {
        let name = HSTRING::from(lock_name(sid));
        // SAFETY: a named mutex with this user's default security, the name alive for the call; the handle is owned.
        let h = unsafe { CreateMutexW(None, false, &name).ok().and_then(|h| Handle::new(h)) }?;
        // SAFETY: a wait on the mutex just opened. An abandoned one (a watchdog killed while it recovered) is ours.
        let got = unsafe { WaitForSingleObject(h.raw(), wait_ms) };
        (got == WAIT_OBJECT_0 || got == WAIT_ABANDONED).then_some(RecoveryLock(h))
    }

    /// The start's recovery's lock (the hosted run's, before it recovers).
    pub fn start_lock(sid: &str) -> Option<RecoveryLock> {
        let lock = recovery_lock(sid, START_WAIT_MS);
        if lock.is_none() {
            log::warn("hosted: recovery: the watchdog's recovery still running after 2 s: going on");
        }
        lock
    }

    /// Starts this Margin's watchdog: no window, nothing inherited (no handle of Margin's held by it), out of
    /// Margin's job where that's allowed (else in it), its folder the executable's. Said in the log.
    pub fn start() {
        let pid = std::process::id();
        let (Ok(exe), Some(started)) = (std::env::current_exe(), crate::process::started_at(pid)) else {
            return log::warn("hosted: the watchdog wasn't started: no executable path or start time");
        };
        let exe = exe.to_string_lossy().into_owned();
        let dir = std::path::Path::new(&exe).parent().map(|d| d.to_string_lossy().into_owned()).unwrap_or_default();
        let base = CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP;
        let made = create(&exe, &dir, &command_line(&exe, pid, started), base | CREATE_BREAKAWAY_FROM_JOB)
            .or_else(|_| create(&exe, &dir, &command_line(&exe, pid, started), base));
        match made {
            Ok(child) => log::note(format!("hosted: the watchdog started: pid {child}")),
            Err(e) => log::warn(format!("hosted: the watchdog wasn't started: {e}")),
        }
    }

    fn create(exe: &str, dir: &str, line: &str, flags: PROCESS_CREATION_FLAGS) -> Result<u32, String> {
        let app = HSTRING::from(exe);
        // CreateProcessW may write into the command line: a buffer of our own, null-terminated.
        let mut command: Vec<u16> = line.encode_utf16().chain(std::iter::once(0)).collect();
        let cwd = HSTRING::from(dir);
        let si = STARTUPINFOW { cb: size_of::<STARTUPINFOW>() as u32, ..Default::default() };
        let mut pi = PROCESS_INFORMATION::default();
        // SAFETY: every string is null-terminated and alive for the call; `command` is a mutable buffer as the call
        // requires; bInheritHandles is false, so no handle of Margin's (a pipe, a socket) is kept open by it.
        unsafe {
            CreateProcessW(
                &app,
                Some(PWSTR(command.as_mut_ptr())),
                None,
                None,
                false,
                flags,
                None,
                if dir.is_empty() { PCWSTR::null() } else { PCWSTR(cwd.as_ptr()) },
                &si,
                &mut pi,
            )
        }
        .map_err(|e| e.to_string())?;
        // SAFETY: CreateProcessW gave both handles to us: closed at once (the watchdog runs on).
        unsafe {
            let _ = CloseHandle(pi.hProcess);
            let _ = CloseHandle(pi.hThread);
        }
        Ok(pi.dwProcessId)
    }

    /// `--watch <pid> <start>`: waits for that Margin to end, then recovers as its next start would (its windows given
    /// back at once). Its exit code.
    pub fn run(watched: Option<(u32, u64)>) -> i32 {
        // SAFETY: process-wide, before any window is read: the marker's placements are in physical pixels, as the
        // start's recovery reads them.
        let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
        let Some(paths) = crate::paths::Paths::for_user() else { return 1 };
        let _ = paths.create_all();
        log::init(&paths.logs, "watch");
        let Some((pid, started)) = watched else {
            log::warn("watch: no Margin named to watch: exits");
            return 2;
        };
        let Some(process) = open(pid) else {
            log::note(format!("watch: Margin {pid} already ended: recovering now"));
            return recover(&paths.root);
        };
        if crate::process::started_at(pid) != Some(started) {
            log::warn(format!("watch: pid {pid} isn't the Margin that started this watchdog: exits, nothing touched"));
            return 0;
        }
        log::note(format!("watch: watching Margin {pid}"));
        // SAFETY: a wait on a process handle open with SYNCHRONIZE: returns when that process ends.
        unsafe { WaitForSingleObject(process.raw(), INFINITE) };
        let mut code = 0u32;
        // SAFETY: the ended process's exit code, read through the same handle (PROCESS_QUERY_LIMITED_INFORMATION).
        let _ = unsafe { GetExitCodeProcess(process.raw(), &mut code) };
        drop(process);
        log::note(format!("watch: Margin {pid} ended (exit code {code:#x})"));
        recover(&paths.root)
    }

    fn open(pid: u32) -> Option<Handle> {
        // SAFETY: OpenProcess has no memory arguments; the handle it returns is owned by the Handle.
        unsafe {
            OpenProcess(PROCESS_SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
                .ok()
                .and_then(|h: HANDLE| Handle::new(h))
        }
    }

    /// The start's recovery, under the recovery's lock, COM ready for the taskbar's list (its buttons given back).
    fn recover(root: &std::path::Path) -> i32 {
        // SAFETY: once, on this (the only) thread, before any COM object.
        let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) };
        let sid = crate::security::current_user_sid().unwrap_or_default();
        let _lock = recovery_lock(&sid, WATCH_WAIT_MS);
        let started = crate::hosted::win32::recover(root);
        if !started.is_empty() {
            log::note(format!(
                "watch: {} app(s) Margin started left running, their windows given back: the person's now",
                started.len()
            ));
        }
        log::note("watch: done");
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn strings(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn the_margin_watched_from_its_command_line() {
        let line = command_line("C:\\Program Files\\Margin\\margin.exe", 4242, 133_000_000_000_000_000);
        assert_eq!(line, "\"C:\\Program Files\\Margin\\margin.exe\" --watch 4242 133000000000000000");
        let args: Vec<String> = line.split(' ').skip(3).map(str::to_string).collect();
        assert_eq!(watched(&args), Some((4242, 133_000_000_000_000_000)), "what it writes, read back");
        assert_eq!(watched(&strings(&[])), None);
        assert_eq!(watched(&strings(&["1"])), None);
        assert_eq!(watched(&strings(&["0", "5"])), None, "no pid 0");
        assert_eq!(watched(&strings(&["5", "0"])), None, "no start 0");
        assert_eq!(watched(&strings(&["5", "6", "7"])), None);
        assert_eq!(watched(&strings(&["-1", "6"])), None);
        assert_eq!(watched(&strings(&["4294967296", "6"])), None, "past a pid");
    }

    #[test]
    fn the_recoverys_lock_is_the_users_session_own() {
        assert_eq!(lock_name("S-1-5-21-1"), r"Local\Margin-recovery-S-1-5-21-1");
        assert_ne!(lock_name("S-1-5-21-1"), crate::paths::mutex_name("S-1-5-21-1"), "never the single instance's");
    }
}
