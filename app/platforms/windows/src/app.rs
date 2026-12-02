//! What every start of Margin on Windows shares (hosted/win32.rs `run`; hostcheck.rs): the browsers' host files written
//! by Margin's connector beside `margin.exe`, and the UI thread's message loop. Windows only.

use std::path::Path;

use windows::Win32::UI::WindowsAndMessaging::{DispatchMessageW, GetMessageW, MSG, TranslateMessage};

use crate::log;

/// `Connector.installHostFiles`: Chrome's, Edge's and the other Chromium browsers' host files and registry keys,
/// written by the connector beside `margin.exe` (`margin-connector.exe --install`: its own knowledge of where each
/// browser looks, app/engines/chromium/), on a thread of its own; the log says how many it wrote. No console
/// window: `CREATE_NO_WINDOW`.
pub(crate) fn install_host_files(exe: &Path) {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    /// CREATE_NO_WINDOW (winbase.h): a console program started with no console window.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let connector = crate::paths::connector_path(exe);
    if !connector.is_file() {
        return log::warn(format!(
            "no connector beside margin.exe ({}): Chrome and Edge can't link",
            crate::paths::CONNECTOR_EXE
        ));
    }
    let spawned = std::thread::Builder::new().name("margin-install".into()).spawn(move || {
        let run = Command::new(&connector)
            .arg("--install")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        match run {
            Err(e) => log::warn(format!("the connector didn't start: {e}")),
            Ok(done) if !done.status.success() => {
                let why: String = String::from_utf8_lossy(&done.stderr).chars().take(200).collect();
                log::warn(format!("the browsers' host files weren't written: {}", why.trim_end()));
            }
            Ok(done) => {
                let written = String::from_utf8_lossy(&done.stdout).lines().filter(|l| !l.is_empty()).count();
                if written > 0 {
                    log::note(format!("the browsers' host files written: {written}"));
                }
            }
        }
    });
    if let Err(e) = spawned {
        log::warn(format!("the connector didn't start: no thread ({e})"));
    }
}

/// Runs the UI thread's message loop until WM_QUIT; its exit code.
pub fn message_loop() -> i32 {
    let mut msg = MSG::default();
    loop {
        // SAFETY: `msg` is a live MSG; every window of this thread is dispatched to its own procedure.
        let got = unsafe { GetMessageW(&mut msg, None, 0, 0) };
        match got.0 {
            0 => return msg.wParam.0 as i32,
            -1 => {
                log::warn("GetMessageW failed: the app stops");
                return 1;
            }
            _ => {
                // SAFETY: as above.
                unsafe {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
        }
    }
}
