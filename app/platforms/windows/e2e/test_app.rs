//! Margin for Windows' end-to-end test app (e2e/README.md; the Mac's Chameleon): one plain Win32 window Margin hosts
//! in the checks, never a person's app. Its title says who it is and its state, which the harness reads:
//! `Margin Test App <label> [open]`, `[asking]` while its close asks to save. Never shipped (`--features e2e`).
//!
//! `--label <text>`: its name in the title and painted big in it; `--min <w>x<h>`: its minimum size (pixels);
//! `--fixed`: no sizing border; `--ask-close`: its close asks "Save changes?" (Yes and No close it, Cancel keeps it).
//! Without `--label`, its name from its file's (`margin-test-app-b.exe`: `B`; one with `ask` in it asks at its close;
//! one with `slow` in it, or `--slow`, makes its window only 3 s after it starts, an app slow to show its first window,
//! longer than Margin's reopen once waited); one with `private` in it, or `--private`, refuses
//! to be captured (`SetWindowDisplayAffinity`, as a bank's or a password manager's app does: a window Margin can't
//! picture): copies of it under other names are other apps to Windows' Start menu (each
//! its own AppsFolder id).
//!
//! The runs' reads (`--two`, `--minimized`, `--single`, `--stays`, or the word in its file's name):
//! - `two`: a second window of its own beside its first (`[second]` in its title, shown without the keys): an app with
//!   several windows, its first the one it opened first;
//! - `minimized`: its window made minimized (`SW_SHOWMINNOACTIVE`);
//! - `single`: one instance, as many apps are: a second start hands over to the first (which makes its window again if
//!   it has none) and exits; its window's close leaves its process running, windowless (Windows' reopen starts it
//!   again: the second process the core's reopen makes);
//! - `stays`: its window refuses to be hidden (`SWP_HIDEWINDOW` taken out as it's asked): an app Margin can't park;
//! - `fixed`: no sizing border (`--fixed`), its own size 900 × 640: a window that can't be resized;
//! - `pushy`: raises its own window to the top of the z-order every 0.4 s, never activating it: an app that comes up
//!   over Margin's window again and again;
//! - `hung`: 2.5 s after its window shows, its window's thread stops answering for 60 s (`[hung]` in its title
//!   first): an app that's not responding.

#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(not(windows))]
fn main() {}

#[cfg(windows)]
fn main() {
    win::run();
}

#[cfg(windows)]
mod win {
    use std::sync::OnceLock;
    use std::sync::atomic::{AtomicUsize, Ordering};

    use windows::Win32::Foundation::{
        COLORREF, ERROR_ALREADY_EXISTS, GetLastError, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM,
    };
    use windows::Win32::Graphics::Gdi::{
        BeginPaint, CreateSolidBrush, DT_CENTER, DT_SINGLELINE, DT_VCENTER, DeleteObject, DrawTextW, EndPaint,
        FillRect, PAINTSTRUCT, SetBkMode, TRANSPARENT,
    };
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::Threading::CreateMutexW;
    use windows::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext};
    use windows::Win32::UI::WindowsAndMessaging::{
        CW_USEDEFAULT, CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, FindWindowExW, GetClientRect,
        GetMessageW, HWND_MESSAGE, IDC_ARROW, IDCANCEL, LoadCursorW, MB_ICONQUESTION, MB_YESNOCANCEL, MINMAXINFO, MSG,
        MessageBoxW, PostMessageW, PostQuitMessage, RegisterClassW, SHOW_WINDOW_CMD, SW_SHOW, SW_SHOWMINNOACTIVE,
        SW_SHOWNOACTIVATE, SWP_HIDEWINDOW, SetWindowDisplayAffinity, SetWindowTextW, ShowWindow, TranslateMessage,
        WDA_MONITOR, WINDOW_EX_STYLE, WINDOW_STYLE, WINDOWPOS, WM_APP, WM_CLOSE, WM_DESTROY, WM_GETMINMAXINFO,
        WM_PAINT, WM_WINDOWPOSCHANGING, WNDCLASSW, WS_CAPTION, WS_MINIMIZEBOX, WS_OVERLAPPED, WS_OVERLAPPEDWINDOW,
        WS_SYSMENU,
    };
    use windows::core::{HSTRING, w};

    struct Opts {
        label: String,
        min: Option<(i32, i32)>,
        fixed: bool,
        ask_close: bool,
        slow: bool,
        private: bool,
        two: bool,
        minimized: bool,
        single: bool,
        stays: bool,
        pushy: bool,
        hung: bool,
    }

    /// The single instance's hand-over: the first's message-only window (its class, titled by its label), told to make
    /// its window again.
    const SIGNAL_CLASS: windows::core::PCWSTR = w!("MarginTestAppSignal");
    const WM_AGAIN: u32 = WM_APP + 1;
    /// The hung app's timer: its thread stops answering when it fires.
    const HUNG_TIMER: usize = 2;

    static OPTS: OnceLock<Opts> = OnceLock::new();

    fn opts() -> &'static Opts {
        OPTS.get_or_init(|| {
            let stem = std::env::current_exe()
                .ok()
                .and_then(|p| p.file_stem().map(|s| s.to_string_lossy().to_lowercase()))
                .unwrap_or_default();
            let named = stem.strip_prefix("margin-test-app-").filter(|s| !s.is_empty()).unwrap_or("a");
            let mut o = Opts {
                label: named.to_uppercase(),
                min: None,
                fixed: named.contains("fixed"),
                ask_close: named.contains("ask"),
                slow: named.contains("slow"),
                private: named.contains("private"),
                two: named.contains("two"),
                minimized: named.contains("minimized"),
                single: named.contains("single"),
                stays: named.contains("stays"),
                pushy: named.contains("pushy"),
                hung: named.contains("hung"),
            };
            let mut args = std::env::args().skip(1);
            while let Some(a) = args.next() {
                match a.as_str() {
                    "--label" => o.label = args.next().unwrap_or_default().chars().take(40).collect(),
                    "--min" => {
                        o.min = args.next().and_then(|s| {
                            let (w, h) = s.split_once('x')?;
                            Some((w.parse().ok()?, h.parse().ok()?))
                        })
                    }
                    "--fixed" => o.fixed = true,
                    "--ask-close" => o.ask_close = true,
                    "--slow" => o.slow = true,
                    "--private" => o.private = true,
                    "--two" => o.two = true,
                    "--minimized" => o.minimized = true,
                    "--single" => o.single = true,
                    "--stays" => o.stays = true,
                    "--pushy" => o.pushy = true,
                    "--hung" => o.hung = true,
                    _ => {}
                }
            }
            o
        })
    }

    fn title(state: &str) -> HSTRING {
        HSTRING::from(format!("Margin Test App {} [{state}]", opts().label))
    }

    pub fn run() {
        let o = opts();
        // (A slow app: its process up at once, its window 3 s later. The fixture's own delay, what it stands for.)
        if o.slow {
            std::thread::sleep(std::time::Duration::from_secs(3));
        }
        // SAFETY: plain Win32 calls on this thread, the window class and window it makes living until the loop ends.
        unsafe {
            let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            let Ok(instance) = GetModuleHandleW(None) else { return };
            let label = HSTRING::from(o.label.as_str());
            if o.single {
                // (The mutex lives as long as the process: a second start sees it, hands over and exits.)
                let mutex =
                    CreateMutexW(None, false, &HSTRING::from(format!("Local\\MarginTestApp-single-{}", o.label)));
                if GetLastError() == ERROR_ALREADY_EXISTS {
                    if let Ok(first) = FindWindowExW(Some(HWND_MESSAGE), None, SIGNAL_CLASS, &label) {
                        let _ = PostMessageW(Some(first), WM_AGAIN, WPARAM(0), LPARAM(0));
                    }
                    return;
                }
                std::mem::forget(mutex);
                let sc = WNDCLASSW {
                    lpfnWndProc: Some(signal_proc),
                    hInstance: instance.into(),
                    lpszClassName: SIGNAL_CLASS,
                    ..Default::default()
                };
                RegisterClassW(&sc);
                let _ = CreateWindowExW(
                    WINDOW_EX_STYLE(0),
                    SIGNAL_CLASS,
                    &label,
                    WINDOW_STYLE(0),
                    0,
                    0,
                    0,
                    0,
                    Some(HWND_MESSAGE),
                    None,
                    Some(instance.into()),
                    None,
                );
            }
            let wc = WNDCLASSW {
                lpfnWndProc: Some(window_proc),
                hInstance: instance.into(),
                lpszClassName: w!("MarginTestApp"),
                hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
                ..Default::default()
            };
            RegisterClassW(&wc);
            if make_window("open", if o.minimized { SW_SHOWMINNOACTIVE } else { SW_SHOW }).is_none() {
                return;
            }
            if o.two {
                let _ = make_window("second", SW_SHOWNOACTIVATE);
            }
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }

    /// Its windows open now (the process ends with its last, unless it's a single instance).
    static OPEN: AtomicUsize = AtomicUsize::new(0);

    /// One of its windows made and shown (`state` in its title: `open` for its first, `second` for a second).
    unsafe fn make_window(state: &str, show: SHOW_WINDOW_CMD) -> Option<HWND> {
        let o = opts();
        // SAFETY: as in `run`: this thread's window class, registered before.
        unsafe {
            let instance = GetModuleHandleW(None).ok()?;
            let style =
                if o.fixed { WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX } else { WS_OVERLAPPEDWINDOW };
            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                w!("MarginTestApp"),
                &title(state),
                style,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                900,
                640,
                None,
                None,
                Some(instance.into()),
                None,
            )
            .ok()?;
            OPEN.fetch_add(1, Ordering::SeqCst);
            if o.private {
                // (Black in any capture, as Windows shows such a window to every capture: screenshots, PrintWindow.)
                let _ = SetWindowDisplayAffinity(hwnd, WDA_MONITOR);
            }
            let _ = ShowWindow(hwnd, show);
            if o.hung {
                // (It stops answering 2.5 s after: `WM_TIMER` below.)
                let _ = windows::Win32::UI::WindowsAndMessaging::SetTimer(Some(hwnd), HUNG_TIMER, 2500, None);
            }
            if o.pushy {
                // (Its window raised again every 0.4 s: `WM_TIMER` below.)
                let _ = windows::Win32::UI::WindowsAndMessaging::SetTimer(Some(hwnd), 1, 400, None);
            }
            Some(hwnd)
        }
    }

    /// The single instance's hand-over: a second start told it to make its window again (when it has none).
    extern "system" fn signal_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        // SAFETY: the message-only window's own messages.
        unsafe {
            if msg == WM_AGAIN {
                if OPEN.load(Ordering::SeqCst) == 0 {
                    let _ = make_window("open", SW_SHOW);
                }
                return LRESULT(0);
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
    }

    /// Its colour from its label (each instance told apart on screen).
    fn colour() -> COLORREF {
        let h = opts().label.bytes().fold(0x811c_9dc5u32, |h, b| (h ^ u32::from(b)).wrapping_mul(0x0100_0193));
        let c = |shift: u32| 0x60 + ((h >> shift) & 0x7f);
        COLORREF(c(0) | (c(8) << 8) | (c(16) << 16))
    }

    extern "system" fn window_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        // SAFETY: the window's own messages, with the pointers Windows passes for each (MINMAXINFO, a paint).
        unsafe {
            match msg {
                WM_GETMINMAXINFO => {
                    if let Some((w, h)) = opts().min {
                        let info = lparam.0 as *mut MINMAXINFO;
                        if let Some(info) = info.as_mut() {
                            info.ptMinTrackSize = POINT { x: w, y: h };
                        }
                        return LRESULT(0);
                    }
                }
                WM_PAINT => {
                    let mut ps = PAINTSTRUCT::default();
                    let dc = BeginPaint(hwnd, &mut ps);
                    let mut r = RECT::default();
                    let _ = GetClientRect(hwnd, &mut r);
                    let brush = CreateSolidBrush(colour());
                    FillRect(dc, &r, brush);
                    let _ = DeleteObject(brush.into());
                    SetBkMode(dc, TRANSPARENT);
                    let mut text: Vec<u16> = format!("Margin Test App {}", opts().label).encode_utf16().collect();
                    DrawTextW(dc, &mut text, &mut r, DT_CENTER | DT_VCENTER | DT_SINGLELINE);
                    let _ = EndPaint(hwnd, &ps);
                    return LRESULT(0);
                }
                WM_CLOSE => {
                    if opts().ask_close {
                        let _ = SetWindowTextW(hwnd, &title("asking"));
                        let answer = MessageBoxW(
                            Some(hwnd),
                            w!("Save changes to this test?"),
                            w!("Margin Test App"),
                            MB_YESNOCANCEL | MB_ICONQUESTION,
                        );
                        if answer == IDCANCEL {
                            let _ = SetWindowTextW(hwnd, &title("open"));
                            return LRESULT(0);
                        }
                    }
                    let _ = DestroyWindow(hwnd);
                    return LRESULT(0);
                }
                windows::Win32::UI::WindowsAndMessaging::WM_TIMER if opts().hung && wparam.0 == HUNG_TIMER => {
                    // (Said in its title first, then its thread stops answering: Windows calls it not responding after
                    // 5 s; it answers again after 60.)
                    let _ = windows::Win32::UI::WindowsAndMessaging::KillTimer(Some(hwnd), HUNG_TIMER);
                    let _ = SetWindowTextW(hwnd, &title("hung"));
                    std::thread::sleep(std::time::Duration::from_secs(60));
                    let _ = SetWindowTextW(hwnd, &title("open"));
                    return LRESULT(0);
                }
                windows::Win32::UI::WindowsAndMessaging::WM_TIMER if opts().pushy => {
                    use windows::Win32::UI::WindowsAndMessaging::{
                        HWND_TOP, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos,
                    };
                    // (Up over everything, Margin's window too, never activated; a hidden one stays hidden.)
                    let _ = SetWindowPos(hwnd, Some(HWND_TOP), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                    return LRESULT(0);
                }
                WM_WINDOWPOSCHANGING if opts().stays => {
                    // (Asked to hide: shown still. Moves and sizes go through.)
                    if let Some(pos) = (lparam.0 as *mut WINDOWPOS).as_mut() {
                        pos.flags &= !SWP_HIDEWINDOW;
                    }
                }
                WM_DESTROY => {
                    if OPEN.fetch_sub(1, Ordering::SeqCst) <= 1 && !opts().single {
                        PostQuitMessage(0);
                    }
                    return LRESULT(0);
                }
                _ => {}
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
    }
}
