//! Margin for Windows (docs/windows/BRIEF.md): Margin's window hosting the library's items (hosted/; no arguments, or
//! `--login` from the Run key at sign-in: its window shown once Margin is opened). It hosts apps and Chrome's and Edge's
//! windows in its page, holds Margin's keys, keeps the lasting data, and links to each copy of Margin's extension over
//! its WebSocket. The browsers' native-messaging
//! host is the other program, `margin-connector.exe` beside it (app/shared/connector/): it finds this app over
//! its named pipe and hands the copy the link. A browser starting `margin.exe` itself (an older registration)
//! makes it exit at once (args.rs).
//!
//! `windows_subsystem = "windows"`: it never shows a console.

#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
fn main() {
    use margin_windows::{args, log};
    // (As Windows gave them, never refused: an argument that isn't valid Unicode, a link's, read with a stand-in.)
    let given = std::env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned());
    let code = match args::mode(given) {
        args::Mode::NotTheHost => 0,
        // (The crash watchdog: straight into its wait. No window, web view, session or library is made in this
        // process: those are `hosted::win32::run`'s alone.)
        args::Mode::Watch { watched } => margin_windows::watch::run(watched),
        args::Mode::Hosted { login, link } => {
            // (A link's address from the whole command line, never its arguments: args.rs `link_of`.)
            let link = link.then(command_line).and_then(|l| args::link_of(&l));
            margin_windows::hosted::win32::run(login, link)
        }
        args::Mode::HostCheck { target } => match margin_windows::hostcheck::target(&target) {
            Some(t) => margin_windows::hostcheck::run(t),
            None => 2,
        },
    };
    log::flush();
    std::process::exit(code);
}

/// This process's command line, whole, as Windows keeps it.
#[cfg(windows)]
fn command_line() -> String {
    // SAFETY: GetCommandLineW returns this process's own command line, null-terminated, alive for its whole life.
    let line = unsafe { windows::Win32::System::Environment::GetCommandLineW() };
    // SAFETY: as above: a live, null-terminated string.
    String::from_utf16_lossy(unsafe { line.as_wide() })
}

#[cfg(not(windows))]
fn main() {
    eprintln!("margin-windows runs on Windows only: check it with `cargo check --target x86_64-pc-windows-msvc`");
    std::process::exit(1);
}
