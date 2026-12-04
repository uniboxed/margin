//! Margin for Windows' end-to-end probe (e2e/README.md): what the harness reads of the screen and does to it, each a
//! command printing JSON. Never shipped (`--features e2e`). Physical pixels throughout (per-monitor aware).
//!
//! - `windows [--pid N]... [--class C] [--title T]`: the visible top-level windows front to back (`z`), each its handle,
//!   process, class, title, minimized, cloaked, owner and DWM frame `[x, y, w, h]`.
//! - `at X Y`: the top-level window at a point (its handle and process).
//! - `foreground`: the window in front with the keyboard.
//! - `keys <chord>`: a key chord pressed and let go (`ctrl+w`, `ctrl+f4`, `alt+f4`, `escape`, `enter`), every modifier
//!   let go after it, whatever happened.
//! - `button <owner> <text>`: a dialog the window `owner` owns (a message box) answered by its button `text`.
//! - `exists <hwnd>`: whether a window still exists, shown or hidden (IsWindow).
//! - `close <hwnd>`: WM_CLOSE posted to a window (Margin quits as its close does).
//! - `minimize <hwnd>`, `restore <hwnd>`: minimized and restored (ShowWindow: Margin follows its window's WM_SIZE either
//!   way; a posted WM_SYSCOMMAND was left undone on GitHub's runners).
//! - `syscommand <hwnd> minimize|restore`: WM_SYSCOMMAND sent as the title bar's buttons send it (SC_MINIMIZE, SC_RESTORE),
//!   waited for (5 s at most); its window's state before and after, whether it's enabled and the window in front.
//! - `front <hwnd>`: brought in front with the keyboard (an Alt press first, as Windows lets a program that just had
//!   input do it), every modifier let go after.
//! - `keys release`: every modifier let go.
//! - `scale`: the primary display's scale (1.0 at 96 dpi).
//! - `monitor <hwnd>`: the monitor a window is on, its whole rect `[x, y, w, h]`.
//! - `monitors`: every monitor, each its whole rect, its work area and its scale (1.0 at 96 dpi).
//! - `move <hwnd> X Y W H`: a window moved and sized (its outer rect, physical pixels), never activated.

#[cfg(not(windows))]
fn main() {}

#[cfg(windows)]
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let out = win::run(&args);
    println!("{out}");
}

#[cfg(windows)]
mod win {
    use serde_json::{Value, json};
    use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute};
    use windows::Win32::UI::HiDpi::{
        DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, GetDpiForSystem, SetProcessDpiAwarenessContext,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        INPUT, INPUT_0, INPUT_KEYBOARD, IsWindowEnabled, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput,
        VIRTUAL_KEY, VK_CONTROL, VK_DOWN, VK_ESCAPE, VK_F4, VK_LWIN, VK_MENU, VK_RETURN, VK_SHIFT, VK_TAB, VK_UP,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        BM_CLICK, EnumChildWindows, EnumWindows, GA_ROOT, GW_OWNER, GetAncestor, GetClassNameW, GetForegroundWindow,
        GetWindow, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible,
        IsZoomed, PostMessageW, SC_MINIMIZE, SC_RESTORE, SMTO_ABORTIFHUNG, SW_MINIMIZE, SW_RESTORE,
        SendMessageTimeoutW, SendMessageW, SetForegroundWindow, ShowWindow, WM_CLOSE, WM_SYSCOMMAND, WindowFromPoint,
    };
    use windows::core::BOOL;

    fn h(v: i64) -> HWND {
        HWND(v as isize as *mut _)
    }

    fn class(w: HWND) -> String {
        let mut buf = [0u16; 256];
        // SAFETY: a buffer the call fills, its length given.
        let n = unsafe { GetClassNameW(w, &mut buf) };
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    }

    fn text(w: HWND) -> String {
        // SAFETY: plain reads into a buffer of the length asked for.
        unsafe {
            let n = GetWindowTextLengthW(w).max(0) as usize;
            let mut buf = vec![0u16; n + 1];
            let got = GetWindowTextW(w, &mut buf).max(0) as usize;
            String::from_utf16_lossy(&buf[..got])
        }
    }

    fn pid(w: HWND) -> u32 {
        let mut p = 0u32;
        // SAFETY: an out-parameter.
        unsafe { GetWindowThreadProcessId(w, Some(&mut p)) };
        p
    }

    fn frame(w: HWND) -> [i32; 4] {
        let mut r = RECT::default();
        // SAFETY: an out-parameter of the size given.
        let _ = unsafe {
            DwmGetWindowAttribute(
                w,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                &mut r as *mut RECT as *mut core::ffi::c_void,
                size_of::<RECT>() as u32,
            )
        };
        [r.left, r.top, r.right - r.left, r.bottom - r.top]
    }

    fn cloaked(w: HWND) -> bool {
        let mut c = 0u32;
        // SAFETY: an out-parameter of the size given.
        let _ = unsafe {
            DwmGetWindowAttribute(
                w,
                DWMWA_CLOAKED,
                &mut c as *mut u32 as *mut core::ffi::c_void,
                size_of::<u32>() as u32,
            )
        };
        c != 0
    }

    unsafe extern "system" fn collect(w: HWND, data: LPARAM) -> BOOL {
        // SAFETY: `data` is the Vec the caller passed, alive for the whole enumeration.
        let out = unsafe { &mut *(data.0 as *mut Vec<HWND>) };
        out.push(w);
        BOOL(1)
    }

    fn top_level() -> Vec<HWND> {
        let mut out: Vec<HWND> = Vec::new();
        // SAFETY: the callback runs only during the call, with a pointer to `out`.
        let _ = unsafe { EnumWindows(Some(collect), LPARAM(&mut out as *mut Vec<HWND> as isize)) };
        out
    }

    fn describe(w: HWND, z: usize) -> Value {
        // SAFETY: plain reads of a window that may be gone (then answered as such).
        let (minimized, maximized, owner) = unsafe {
            (IsIconic(w).as_bool(), IsZoomed(w).as_bool(), GetWindow(w, GW_OWNER).map(|o| o.0 as i64).unwrap_or(0))
        };
        json!({
            "hwnd": w.0 as i64, "pid": pid(w), "class": class(w), "title": text(w), "minimized": minimized,
            "maximized": maximized, "cloaked": cloaked(w), "owner": owner, "frame": frame(w), "z": z,
        })
    }

    fn windows(args: &[String]) -> Value {
        let mut pids: Vec<u32> = Vec::new();
        let (mut want_class, mut want_title) = (None, None);
        let mut i = 0;
        while i < args.len() {
            match args[i].as_str() {
                "--pid" => pids.extend(args.get(i + 1).and_then(|p| p.parse::<u32>().ok())),
                "--class" => want_class = args.get(i + 1).cloned(),
                "--title" => want_title = args.get(i + 1).cloned(),
                _ => {}
            }
            i += 2;
        }
        let mut z = 0;
        let mut out = Vec::new();
        for w in top_level() {
            // SAFETY: a plain read.
            if !unsafe { IsWindowVisible(w) }.as_bool() {
                continue;
            }
            let this = z;
            z += 1;
            if !pids.is_empty() && !pids.contains(&pid(w)) {
                continue;
            }
            if want_class.as_ref().is_some_and(|c| *c != class(w)) {
                continue;
            }
            if want_title.as_ref().is_some_and(|t| !text(w).contains(t.as_str())) {
                continue;
            }
            out.push(describe(w, this));
        }
        Value::Array(out)
    }

    fn vk(name: &str) -> Option<VIRTUAL_KEY> {
        Some(match name {
            "ctrl" => VK_CONTROL,
            "alt" => VK_MENU,
            "shift" => VK_SHIFT,
            "f4" => VK_F4,
            "escape" => VK_ESCAPE,
            "enter" => VK_RETURN,
            "down" => VK_DOWN,
            "up" => VK_UP,
            "left" => windows::Win32::UI::Input::KeyboardAndMouse::VK_LEFT,
            "right" => windows::Win32::UI::Input::KeyboardAndMouse::VK_RIGHT,
            "win" => VK_LWIN,
            "tab" => VK_TAB,
            k if k.len() == 1 => VIRTUAL_KEY(k.to_ascii_uppercase().as_bytes()[0] as u16),
            _ => return None,
        })
    }

    fn key(k: VIRTUAL_KEY, up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: k,
                    dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) },
                    ..Default::default()
                },
            },
        }
    }

    fn release() {
        let release: Vec<INPUT> = [VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN].iter().map(|k| key(*k, true)).collect();
        // SAFETY: an array of inputs of the size given.
        unsafe { SendInput(&release, size_of::<INPUT>() as i32) };
    }

    fn front(w: HWND) -> Value {
        // SAFETY: an Alt press and release (Windows lets the program that just had input bring a window in front), then
        // the window in front; every modifier let go after.
        let ok = unsafe {
            SendInput(&[key(VK_MENU, false), key(VK_MENU, true)], size_of::<INPUT>() as i32);
            SetForegroundWindow(w).as_bool()
        };
        release();
        json!({ "ok": ok })
    }

    fn keys(chord: &str) -> Value {
        if chord == "release" {
            release();
            return json!({ "ok": true });
        }
        let parts: Option<Vec<VIRTUAL_KEY>> = chord.split('+').map(|p| vk(&p.to_ascii_lowercase())).collect();
        let Some(parts) = parts else { return json!({ "ok": false, "why": "not a chord" }) };
        let mut inputs: Vec<INPUT> = parts.iter().map(|k| key(*k, false)).collect();
        inputs.extend(parts.iter().rev().map(|k| key(*k, true)));
        // SAFETY: an array of inputs of the size given.
        let sent = unsafe { SendInput(&inputs, size_of::<INPUT>() as i32) };
        // (Every modifier let go whatever happened: nothing left held after a check.)
        release();
        json!({ "ok": sent as usize == inputs.len() })
    }

    fn button(owner: i64, label: &str) -> Value {
        let dialog = top_level().into_iter().find(|w| {
            // SAFETY: plain reads.
            unsafe { GetWindow(*w, GW_OWNER) }.ok() == Some(h(owner)) && class(*w) == "#32770"
        });
        let Some(dialog) = dialog else { return json!({ "ok": false, "why": "no dialog" }) };
        let mut children: Vec<HWND> = Vec::new();
        // SAFETY: the callback runs only during the call, with a pointer to `children`.
        let _ =
            unsafe { EnumChildWindows(Some(dialog), Some(collect), LPARAM(&mut children as *mut Vec<HWND> as isize)) };
        let want = label.replace('&', "").to_lowercase();
        let Some(b) =
            children.into_iter().find(|c| class(*c) == "Button" && text(*c).replace('&', "").to_lowercase() == want)
        else {
            return json!({ "ok": false, "why": "no such button" });
        };
        // SAFETY: a button's own click message.
        unsafe { SendMessageW(b, BM_CLICK, Some(WPARAM(0)), Some(LPARAM(0))) };
        json!({ "ok": true })
    }

    pub fn run(args: &[String]) -> Value {
        // SAFETY: process-wide, before any read.
        let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
        let n = |i: usize| {
            args.get(i).and_then(|s| {
                s.parse::<i64>().ok().or_else(|| i64::from_str_radix(s.trim_start_matches("0x"), 16).ok())
            })
        };
        match args.first().map(String::as_str) {
            Some("windows") => windows(&args[1..]),
            Some("at") => {
                let (Some(x), Some(y)) = (n(1), n(2)) else { return json!({ "ok": false }) };
                // SAFETY: plain reads.
                let w = unsafe { GetAncestor(WindowFromPoint(POINT { x: x as i32, y: y as i32 }), GA_ROOT) };
                json!({ "hwnd": w.0 as i64, "pid": pid(w), "class": class(w), "title": text(w) })
            }
            Some("foreground") => {
                // SAFETY: a plain read.
                let w = unsafe { GetForegroundWindow() };
                json!({ "hwnd": w.0 as i64, "pid": pid(w), "class": class(w), "title": text(w) })
            }
            Some("keys") => keys(args.get(1).map_or("", String::as_str)),
            Some("button") => match n(1) {
                Some(owner) => button(owner, args.get(2).map_or("", String::as_str)),
                None => json!({ "ok": false }),
            },
            // SAFETY: a plain read (Windows' own: no message sent to the window).
            Some("hung") => {
                json!({ "hung": n(1).is_some_and(|w| unsafe { windows::Win32::UI::WindowsAndMessaging::IsHungAppWindow(h(w)) }.as_bool()) })
            }
            // SAFETY: a plain read of a handle that may be gone (answered false then).
            Some("exists") => json!({ "exists": n(1).is_some_and(|w| unsafe { IsWindow(Some(h(w))) }.as_bool()) }),
            Some("close") => match n(1) {
                // SAFETY: a message posted to a window that may be gone (refused then).
                Some(w) => json!({ "ok": unsafe { PostMessageW(Some(h(w)), WM_CLOSE, WPARAM(0), LPARAM(0)) }.is_ok() }),
                None => json!({ "ok": false }),
            },
            Some("minimize") | Some("restore") | Some("maximize") => match n(1) {
                Some(w) => {
                    let how = match args[0].as_str() {
                        "minimize" => SW_MINIMIZE,
                        "maximize" => windows::Win32::UI::WindowsAndMessaging::SW_MAXIMIZE,
                        _ => SW_RESTORE,
                    };
                    // SAFETY: a window that may be gone (nothing done then).
                    let _ = unsafe { ShowWindow(h(w), how) };
                    json!({ "ok": true })
                }
                None => json!({ "ok": false }),
            },
            Some("syscommand") => match n(1) {
                Some(w) => {
                    let sc = if args.get(2).map(String::as_str) == Some("restore") { SC_RESTORE } else { SC_MINIMIZE };
                    // SAFETY: plain reads, and the window's own system command sent to it (its window procedure runs it,
                    // as for its title bar's button), never waited for past 5 s.
                    unsafe {
                        let before = IsIconic(h(w)).as_bool();
                        let enabled = IsWindowEnabled(h(w)).as_bool();
                        let mut result = 0usize;
                        let sent = SendMessageTimeoutW(
                            h(w),
                            WM_SYSCOMMAND,
                            WPARAM(sc as usize),
                            LPARAM(0),
                            SMTO_ABORTIFHUNG,
                            5000,
                            Some(&mut result),
                        );
                        let after = IsIconic(h(w)).as_bool();
                        let front = GetForegroundWindow();
                        json!({ "sent": sent.0 != 0, "before": before, "after": after, "enabled": enabled,
                                "foreground": front.0 as i64, "foreground_pid": pid(front) })
                    }
                }
                None => json!({ "ok": false }),
            },
            Some("front") => match n(1) {
                Some(w) => front(h(w)),
                None => json!({ "ok": false }),
            },
            Some("monitor") => match n(1) {
                Some(w) => {
                    use windows::Win32::Graphics::Gdi::{
                        GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
                    };
                    let mut mi = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
                    // SAFETY: plain reads into an out-parameter of its size.
                    let ok = unsafe { GetMonitorInfoW(MonitorFromWindow(h(w), MONITOR_DEFAULTTONEAREST), &mut mi) }
                        .as_bool();
                    let r = mi.rcMonitor;
                    json!({ "ok": ok, "rect": [r.left, r.top, r.right - r.left, r.bottom - r.top] })
                }
                None => json!({ "ok": false }),
            },
            Some("monitors") => {
                use windows::Win32::Foundation::{LPARAM, RECT};
                use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO};
                use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
                unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, list: LPARAM) -> windows::core::BOOL {
                    // SAFETY: `list` is the Vec below, alive for the enumeration; plain reads into out-parameters.
                    unsafe {
                        let list = &mut *(list.0 as *mut Vec<Value>);
                        let mut mi = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
                        let _ = GetMonitorInfoW(m, &mut mi);
                        let (mut x, mut y) = (0u32, 0u32);
                        let _ = GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &mut x, &mut y);
                        let (r, w) = (mi.rcMonitor, mi.rcWork);
                        list.push(json!({
                            "rect": [r.left, r.top, r.right - r.left, r.bottom - r.top],
                            "work": [w.left, w.top, w.right - w.left, w.bottom - w.top],
                            "scale": f64::from(x) / 96.0,
                        }));
                    }
                    true.into()
                }
                let mut list: Vec<Value> = Vec::new();
                // SAFETY: the callback above, its list alive for the call.
                let _ = unsafe { EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut list as *mut _ as isize)) };
                json!({ "monitors": list })
            }
            Some("move") => match (n(1), n(2), n(3), n(4), n(5)) {
                (Some(w), Some(x), Some(y), Some(cw), Some(ch)) => {
                    use windows::Win32::UI::WindowsAndMessaging::{SWP_NOACTIVATE, SWP_NOZORDER, SetWindowPos};
                    // SAFETY: a window that may have gone (then the call fails and says so).
                    let ok = unsafe {
                        SetWindowPos(
                            h(w),
                            None,
                            x as i32,
                            y as i32,
                            cw as i32,
                            ch as i32,
                            SWP_NOZORDER | SWP_NOACTIVATE,
                        )
                    }
                    .is_ok();
                    json!({ "ok": ok })
                }
                _ => json!({ "ok": false }),
            },
            // SAFETY: a plain read.
            Some("scale") => json!({ "scale": f64::from(unsafe { GetDpiForSystem() }) / 96.0 }),
            _ => json!({ "ok": false, "why": "windows | at | foreground | keys | button | close | scale" }),
        }
    }
}
