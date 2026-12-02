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

    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        BeginPaint, CreateSolidBrush, DT_CENTER, DT_SINGLELINE, DT_VCENTER, DeleteObject, DrawTextW, EndPaint,
        FillRect, PAINTSTRUCT, SetBkMode, TRANSPARENT,
    };
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext};
    use windows::Win32::UI::WindowsAndMessaging::{
        CW_USEDEFAULT, CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetClientRect, GetMessageW,
        IDC_ARROW, IDCANCEL, LoadCursorW, MB_ICONQUESTION, MB_YESNOCANCEL, MINMAXINFO, MSG, MessageBoxW,
        PostQuitMessage, RegisterClassW, SW_SHOW, SetWindowDisplayAffinity, SetWindowTextW, ShowWindow,
        TranslateMessage, WDA_MONITOR, WINDOW_EX_STYLE, WM_CLOSE, WM_DESTROY, WM_GETMINMAXINFO, WM_PAINT, WNDCLASSW,
        WS_CAPTION, WS_MINIMIZEBOX, WS_OVERLAPPED, WS_OVERLAPPEDWINDOW, WS_SYSMENU,
    };
    use windows::core::{HSTRING, w};

    struct Opts {
        label: String,
        min: Option<(i32, i32)>,
        fixed: bool,
        ask_close: bool,
        slow: bool,
        private: bool,
    }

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
                fixed: false,
                ask_close: named.contains("ask"),
                slow: named.contains("slow"),
                private: named.contains("private"),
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
            let class = w!("MarginTestApp");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(window_proc),
                hInstance: instance.into(),
                lpszClassName: class,
                hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
                ..Default::default()
            };
            RegisterClassW(&wc);
            let style =
                if o.fixed { WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX } else { WS_OVERLAPPEDWINDOW };
            let Ok(hwnd) = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                class,
                &title("open"),
                style,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                900,
                640,
                None,
                None,
                Some(instance.into()),
                None,
            ) else {
                return;
            };
            if o.private {
                // (Black in any capture, as Windows shows such a window to every capture: screenshots, PrintWindow.)
                let _ = SetWindowDisplayAffinity(hwnd, WDA_MONITOR);
            }
            let _ = ShowWindow(hwnd, SW_SHOW);
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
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
                WM_DESTROY => {
                    PostQuitMessage(0);
                    return LRESULT(0);
                }
                _ => {}
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
    }
}
