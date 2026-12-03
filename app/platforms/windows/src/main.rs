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
    let code = match args::mode(std::env::args().skip(1)) {
        args::Mode::NotTheHost => 0,
        // (The crash watchdog: straight into its wait. No window, web view, session or library is made in this
        // process: those are `hosted::win32::run`'s alone.)
        args::Mode::Watch { watched } => margin_windows::watch::run(watched),
        args::Mode::Hosted { login } => margin_windows::hosted::win32::run(login),
        args::Mode::HostCheck { target } => match margin_windows::hostcheck::target(&target) {
            Some(t) => margin_windows::hostcheck::run(t),
            None => 2,
        },
    };
    log::flush();
    std::process::exit(code);
}

#[cfg(not(windows))]
fn main() {
    eprintln!("margin-windows runs on Windows only: check it with `cargo check --target x86_64-pc-windows-msvc`");
    std::process::exit(1);
}
