//! One Margin per user session, and opening at sign-in (app/platforms/macos/startup/AppDelegate.swift's single instance and
//! login item; the rules are margin-core's session/sign_in.rs).
//!
//! The single instance is a named mutex, `Local\Margin-<SID>` (paths.rs): the first app holds it for its whole
//! life; a second launch finds it there, asks the first to show its window (`SHOW_MESSAGE`, a registered message to
//! its message window, which only this user's session's desktop can reach; nothing else in it) and exits (the connector
//! starts the app only when the pipe isn't there, so a second launch is a person's). Opening at sign-in is the value
//! `Margin` of `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, `"<margin.exe>" --login`. Windows' Settings ›
//! Apps › Startup can turn it off; that's kept apart, in `Explorer\StartupApproved\Run`, which Margin reads and never
//! changes.
//!
//! A test never touches the person's: `MARGIN_TEST_RUN_KEY` names a key under HKCU used instead (its `Run` and
//! `StartupApproved\Run` beneath it), and with `MARGIN_DATA_ROOT` set and no such key, nothing is registered at all.

/// The Run key's command for this executable.
pub fn run_command(exe: &str) -> String {
    format!("\"{exe}\" {}", crate::args::LOGIN_FLAG)
}

pub const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
pub const APPROVED_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
pub const RUN_VALUE: &str = "Margin";
/// A test's own key under HKCU for the registration (never the person's); Margin says it in its log at start.
pub const TEST_RUN_KEY_VAR: &str = "MARGIN_TEST_RUN_KEY";
/// The message a second launch posts to the running Margin's message window: show your window.
pub const SHOW_MESSAGE: &str = "Margin.ShowWindow";

/// Where the registration is: the Run key and Windows' own Startup switches for it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SignInKeys {
    pub run: String,
    pub approved: String,
}

/// The keys used (`test`: `MARGIN_TEST_RUN_KEY`'s value; `test_root`: `MARGIN_DATA_ROOT` set): the person's; a test's
/// own under it; none for a test run that named none (never the person's).
pub fn sign_in_keys(test: Option<&str>, test_root: bool) -> Option<SignInKeys> {
    match test.filter(|k| !k.is_empty() && !k.contains("..")) {
        Some(k) => Some(SignInKeys { run: format!(r"{k}\Run"), approved: format!(r"{k}\StartupApproved\Run") }),
        None if test_root => None,
        None => Some(SignInKeys { run: RUN_KEY.into(), approved: APPROVED_KEY.into() }),
    }
}

/// Windows' Startup switch's bytes for an entry: turned off when its first byte is odd (02: on, 03: off).
pub fn turned_off(approved: Option<&[u8]>) -> bool {
    approved.and_then(|b| b.first()).is_some_and(|b| b & 1 == 1)
}

#[cfg(windows)]
pub use win::*;

#[cfg(windows)]
mod win {
    use windows::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError};
    use windows::Win32::System::Registry::HKEY_CURRENT_USER;
    use windows::Win32::System::Threading::CreateMutexW;
    use windows::core::HSTRING;

    use super::{RUN_VALUE, SignInKeys, run_command};
    use crate::win::{Handle, RegKey, error_text};

    /// Held for the app's life: the single instance's mutex.
    pub struct Instance(#[allow(dead_code)] Handle);

    pub enum Claim {
        /// This is the only app: keep the value until the app quits.
        First(Instance),
        /// Another app of this user's session is running.
        Running,
    }

    pub fn claim(sid: &str) -> Result<Claim, String> {
        let name = HSTRING::from(crate::paths::mutex_name(sid));
        // SAFETY: a named mutex with the default security (this user's); the name is a live HSTRING. The
        // last error is read straight after, before any other call can change it.
        let (h, existed) = unsafe {
            let h = CreateMutexW(None, false, &name).map_err(error_text)?;
            (h, GetLastError() == ERROR_ALREADY_EXISTS)
        };
        // SAFETY: CreateMutexW gave a handle we own.
        let handle = unsafe { Handle::new(h) }.ok_or("no mutex")?;
        Ok(if existed { Claim::Running } else { Claim::First(Instance(handle)) })
    }

    /// The event saying the running Margin's message window takes a later launch's messages
    /// (`paths::ready_event_name`): made by whichever comes first, the first Margin or a later launch (the same
    /// object either way: manual reset, not set). Held for the app's life by the first, set once (`set_ready`).
    pub struct Ready(Handle);

    pub fn ready_event(sid: &str) -> Option<Ready> {
        use windows::Win32::System::Threading::CreateEventW;
        let name = HSTRING::from(crate::paths::ready_event_name(sid));
        // SAFETY: a named event with the default security (this user's), manual reset, not set; the name alive.
        let h = unsafe { CreateEventW(None, true, false, &name) }.ok()?;
        // SAFETY: CreateEventW gave a handle we own.
        unsafe { Handle::new(h) }.map(Ready)
    }

    impl Ready {
        /// Set: Margin's message window is up, its handlers in.
        pub fn set(&self) {
            // SAFETY: our own event's handle.
            let _ = unsafe { windows::Win32::System::Threading::SetEvent(self.0.raw()) };
        }

        /// A later launch's wait for it, at most `ms`: true once it's set.
        pub fn wait(&self, ms: u32) -> bool {
            use windows::Win32::Foundation::WAIT_OBJECT_0;
            // SAFETY: our own event's handle, waited on with a bound.
            unsafe { windows::Win32::System::Threading::WaitForSingleObject(self.0.raw(), ms) == WAIT_OBJECT_0 }
        }
    }

    /// The registration read: the Run value's command (None: none), and whether Windows' Startup settings turned it
    /// off.
    pub fn read_sign_in(keys: &SignInKeys) -> (Option<String>, bool) {
        let value = RegKey::open_read(HKEY_CURRENT_USER, &keys.run).and_then(|k| k.get_string(Some(RUN_VALUE)));
        let approved = RegKey::open_read(HKEY_CURRENT_USER, &keys.approved).and_then(|k| k.get_binary(RUN_VALUE));
        (value, super::turned_off(approved.as_deref()))
    }

    /// Opening at sign-in written (for this executable) or removed. Windows' Startup switch never touched.
    pub fn set_sign_in(keys: &SignInKeys, on: bool, exe: &str) -> Result<(), String> {
        if on {
            RegKey::create(HKEY_CURRENT_USER, &keys.run)?.set_string(Some(RUN_VALUE), &run_command(exe))
        } else {
            match RegKey::open(HKEY_CURRENT_USER, &keys.run) {
                Some(k) => k.delete_value(RUN_VALUE),
                None => Ok(()),
            }
        }
    }

    /// The running Margin asked to show its window (a second launch's): true when its message window was found.
    /// This launch was the person's, so the running Margin's process (only it) may come to the front
    /// (`AllowSetForegroundWindow` with its pid).
    pub fn show_running() -> bool {
        use windows::Win32::Foundation::{LPARAM, WPARAM};
        use windows::Win32::UI::WindowsAndMessaging::{
            AllowSetForegroundWindow, FindWindowExW, GetWindowThreadProcessId, HWND_MESSAGE, PostMessageW,
            RegisterWindowMessageW,
        };
        use windows::core::w;
        // SAFETY: plain calls: a registered message's number, Margin's message-only window found by its class and
        // title in this desktop, its process read, a message posted to it with nothing in it.
        unsafe {
            let msg = RegisterWindowMessageW(&HSTRING::from(super::SHOW_MESSAGE));
            if msg == 0 {
                return false;
            }
            let Ok(hwnd) = FindWindowExW(Some(HWND_MESSAGE), None, w!("MarginMessages"), w!("Margin")) else {
                return false;
            };
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid != 0 {
                let _ = AllowSetForegroundWindow(pid);
            }
            PostMessageW(Some(hwnd), msg, WPARAM(0), LPARAM(0)).is_ok()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tests_registration_never_the_persons() {
        let person = sign_in_keys(None, false).expect("the person's");
        assert_eq!(person.run, RUN_KEY);
        assert_eq!(person.approved, APPROVED_KEY);
        assert_eq!(sign_in_keys(None, true), None, "a test run naming no key: nothing registered");
        let test = sign_in_keys(Some(r"Software\Margin E2E\x"), true).expect("the test's");
        assert_eq!(test.run, r"Software\Margin E2E\x\Run");
        assert_eq!(test.approved, r"Software\Margin E2E\x\StartupApproved\Run");
        assert_eq!(sign_in_keys(Some(r"Software\..\x"), true), None, "no way out of it");
    }

    #[test]
    fn windows_startup_switch_off_when_its_first_byte_is_odd() {
        assert!(!turned_off(None));
        assert!(!turned_off(Some(&[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])));
        assert!(turned_off(Some(&[3, 0, 0, 0, 0x40, 0x12, 0, 0, 0, 0, 0, 0])));
        assert!(turned_off(Some(&[7])));
        assert!(!turned_off(Some(&[])));
    }

    #[test]
    fn the_run_command_quotes_the_path() {
        assert_eq!(
            run_command(r"C:\Users\Nora Field\AppData\Local\Programs\Margin\margin.exe"),
            r#""C:\Users\Nora Field\AppData\Local\Programs\Margin\margin.exe" --login"#
        );
    }
}
