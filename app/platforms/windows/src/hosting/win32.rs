//! The adapter's Win32 calls (`WinOs`), one each, on the UI thread (COM single-threaded there: the taskbar list and
//! the virtual desktop manager are made once, on first use). Every coordinate is physical pixels: margin.exe is per-monitor
//! v2 DPI aware (app.rs), so Windows reads and sets other processes' windows in physical pixels too. Every call on
//! another process's window only asks it something; a stale handle answers false or fails, it never touches memory of
//! ours. Windows only; compile-checked, not run yet (docs/windows/UNVERIFIED.md "Hosting").

use std::cell::OnceCell;

use margin_core::geometry::Rect;
use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute};
use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::Shell::{ITaskbarList, IVirtualDesktopManager, TaskbarList, VirtualDesktopManager};
use windows::Win32::UI::WindowsAndMessaging::{
    GA_ROOT, GW_HWNDPREV, GWL_STYLE, GetAncestor, GetLastActivePopup, GetWindow, GetWindowLongPtrW, GetWindowPlacement,
    GetWindowRect, GetWindowThreadProcessId, HWND_TOP, IsIconic, IsWindow, IsWindowVisible, IsZoomed, PostMessageW,
    SET_WINDOW_POS_FLAGS, SW_HIDE, SW_SHOWMAXIMIZED, SW_SHOWMINIMIZED, SW_SHOWNOACTIVATE, SW_SHOWNORMAL,
    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE, SetForegroundWindow, SetWindowPlacement, SetWindowPos,
    ShowWindow, WINDOWPLACEMENT, WM_CLOSE, WS_THICKFRAME,
};

use super::{Hwnd, WinOs, WindowFacts};
use crate::marker::{Kept, Show};

fn hwnd(n: Hwnd) -> HWND {
    HWND(n as isize as *mut core::ffi::c_void)
}

fn rect(r: &RECT) -> Rect {
    Rect::new(r.left as f64, r.top as f64, (r.right - r.left) as f64, (r.bottom - r.top) as f64)
}

/// How far up the z-order the walk from a hosted window looks for Margin's window (a desktop has hundreds of windows at
/// most; a cycle can't happen, but a bound keeps a bad list from holding the UI thread).
const ORDER_WALK: usize = 4096;

/// How long a hosted window has to answer before it's asked without waiting (`answers`).
const ANSWER_MS: u32 = 200;

/// Whether another process's window answers its messages now: Windows doesn't call it not responding, and an empty
/// message comes back within `ANSWER_MS`. Showing, hiding or moving a window waits for its thread to take the
/// change; one that doesn't answer is asked without waiting (`show`, `set_pos`), or Margin's own thread would wait
/// with it (found on the PC, 2026-12-04: a hung app's park held Margin until the app was ended).
fn answers(w: HWND) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{IsHungAppWindow, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_NULL};
    // SAFETY: a read, then an empty message sent with a cap; a stale handle answers false.
    unsafe {
        !IsHungAppWindow(w).as_bool()
            && SendMessageTimeoutW(w, WM_NULL, WPARAM(0), LPARAM(0), SMTO_ABORTIFHUNG, ANSWER_MS, None).0 != 0
    }
}

/// `ShowWindow` on another process's window, without waiting when it doesn't answer (`ShowWindowAsync`: taken when
/// its thread runs again). Whether it was asked.
fn show(w: HWND, how: windows::Win32::UI::WindowsAndMessaging::SHOW_WINDOW_CMD) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::ShowWindowAsync;
    // SAFETY: asks of another process's window (see the module's header).
    unsafe {
        if answers(w) {
            let _ = ShowWindow(w, how);
            true
        } else {
            crate::log::note(format!("hosting: window {:#x} not responding: asked without waiting", w.0 as usize));
            ShowWindowAsync(w, how).as_bool()
        }
    }
}

/// `SetWindowPos` on another process's window, without waiting when it doesn't answer (`SWP_ASYNCWINDOWPOS`).
fn set_pos(w: HWND, after: Option<HWND>, (x, y, cx, cy): (i32, i32, i32, i32), flags: SET_WINDOW_POS_FLAGS) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::SWP_ASYNCWINDOWPOS;
    let flags = if answers(w) {
        flags
    } else {
        crate::log::note(format!("hosting: window {:#x} not responding: moved without waiting", w.0 as usize));
        flags | SWP_ASYNCWINDOWPOS
    };
    // SAFETY: asks of another process's window (see the module's header).
    unsafe { SetWindowPos(w, after, x, y, cx, cy, flags) }.is_ok()
}

/// Windows' own calls.
#[derive(Default)]
pub struct Win32 {
    taskbar: OnceCell<Option<ITaskbarList>>,
    desktops: OnceCell<Option<IVirtualDesktopManager>>,
    /// Margin's own integrity level (its token's mandatory label).
    own: OnceCell<Option<u32>>,
}

impl Win32 {
    pub fn new() -> Self {
        Self::default()
    }

    fn taskbar_list(&self) -> Option<&ITaskbarList> {
        self.taskbar
            .get_or_init(|| {
                // SAFETY: COM is initialized on this (the UI) thread by app.rs before anything is hosted; the object
                // is released when Margin's Win32 goes.
                let list: Option<ITaskbarList> =
                    unsafe { CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER) }.ok();
                // SAFETY: HrInit once on the object just made, as ITaskbarList asks before any other call.
                list.filter(|l| unsafe { l.HrInit() }.is_ok())
            })
            .as_ref()
    }

    fn desktop_manager(&self) -> Option<&IVirtualDesktopManager> {
        self.desktops
            .get_or_init(|| {
                // SAFETY: as above.
                unsafe { CoCreateInstance(&VirtualDesktopManager, None, CLSCTX_INPROC_SERVER) }.ok()
            })
            .as_ref()
    }

    /// Whether `w` is in front of `margin`: walking up the z-order from `w` (GW_HWNDPREV: the window above) reaches the
    /// top without passing Margin's window.
    fn above(w: HWND, margin: HWND) -> bool {
        let mut at = w;
        for _ in 0..ORDER_WALK {
            // SAFETY: a plain z-order read; an end of the list answers an error.
            match unsafe { GetWindow(at, GW_HWNDPREV) } {
                Ok(prev) if prev == margin => return false,
                Ok(prev) => at = prev,
                Err(_) => return true,
            }
        }
        false
    }

    /// Whether the first window above `w` that's shown (visible, not cloaked: windows of another virtual desktop are
    /// visible but cloaked) is `margin`.
    fn under(w: HWND, margin: HWND) -> bool {
        let mut at = w;
        for _ in 0..ORDER_WALK {
            // SAFETY: plain z-order and state reads; an end of the list answers an error.
            unsafe {
                match GetWindow(at, GW_HWNDPREV) {
                    Ok(prev) if prev == margin => return true,
                    Ok(prev) => {
                        let mut cloaked = 0u32;
                        let _ = DwmGetWindowAttribute(
                            prev,
                            DWMWA_CLOAKED,
                            &mut cloaked as *mut u32 as *mut core::ffi::c_void,
                            size_of::<u32>() as u32,
                        );
                        if IsWindowVisible(prev).as_bool() && cloaked == 0 {
                            return false;
                        }
                        at = prev;
                    }
                    Err(_) => return false,
                }
            }
        }
        false
    }
}

impl WinOs for Win32 {
    fn facts(&self, window: Hwnd, pid: u32, margin: Hwnd) -> WindowFacts {
        let w = hwnd(window);
        // SAFETY (the block): reads of another process's window by its handle (see the module's header).
        unsafe {
            if !IsWindow(Some(w)).as_bool() {
                return WindowFacts::default();
            }
            let mut owner = 0u32;
            GetWindowThreadProcessId(w, Some(&mut owner));
            if owner != pid {
                return WindowFacts::default(); // (the number names another process's window now: not ours)
            }
            if GetAncestor(w, GA_ROOT) != w {
                // (No longer a top-level window: moved into another (a packaged app's content window into its frame):
                // gone as a host, its app's window now its replacement.)
                return WindowFacts::default();
            }
            let mut outer = RECT::default();
            let read = GetWindowRect(w, &mut outer).is_ok();
            let mut frame = RECT::default();
            let framed = DwmGetWindowAttribute(
                w,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                &mut frame as *mut RECT as *mut core::ffi::c_void,
                size_of::<RECT>() as u32,
            )
            .is_ok();
            let style = GetWindowLongPtrW(w, GWL_STYLE) as u32;
            WindowFacts {
                exists: true,
                running: true,
                visible: IsWindowVisible(w).as_bool(),
                minimized: IsIconic(w).as_bool(),
                maximized: IsZoomed(w).as_bool(),
                bounds: if framed {
                    rect(&frame)
                } else if read {
                    rect(&outer)
                } else {
                    Rect::ZERO
                },
                outer: if read { rect(&outer) } else { Rect::ZERO },
                resizable: style & WS_THICKFRAME.0 != 0,
                above_margin: margin != 0 && Self::above(w, hwnd(margin)),
                under_margin: margin != 0 && Self::under(w, hwnd(margin)),
                dpi: GetDpiForWindow(w),
            }
        }
    }

    fn place(&mut self, window: Hwnd, outer: Rect, margin: Hwnd, restore: bool) -> bool {
        let w = hwnd(window);
        // SAFETY: asks of another process's window (see the module's header).
        unsafe {
            if restore || !IsWindowVisible(w).as_bool() {
                // (SW_SHOWNOACTIVATE also restores a minimized or maximized window: SetWindowPos alone keeps it so.)
                show(w, SW_SHOWNOACTIVATE);
            }
            let after = if margin != 0 { Some(hwnd(margin)) } else { None };
            let at = (
                outer.x.round() as i32,
                outer.y.round() as i32,
                outer.width.round() as i32,
                outer.height.round() as i32,
            );
            set_pos(w, after, at, SWP_NOACTIVATE | SWP_NOOWNERZORDER)
        }
    }

    fn hide(&mut self, window: Hwnd) -> bool {
        // SAFETY: as above. (ShowWindow answers whether it was visible before: hidden either way.)
        unsafe {
            show(hwnd(window), SW_HIDE);
            !IsWindowVisible(hwnd(window)).as_bool()
        }
    }

    fn unhide(&mut self, window: Hwnd) -> bool {
        // SAFETY: as above: shown where it is, never activated.
        unsafe {
            if !IsWindowVisible(hwnd(window)).as_bool() {
                show(hwnd(window), SW_SHOWNOACTIVATE);
            }
            IsWindowVisible(hwnd(window)).as_bool()
        }
    }

    fn restore(&mut self, window: Hwnd) {
        // SAFETY: as above: restored where it was (SW_SHOWNOACTIVATE restores a minimized window), never activated:
        // the open that follows places it under Margin's window.
        unsafe {
            if IsIconic(hwnd(window)).as_bool() {
                show(hwnd(window), SW_SHOWNOACTIVATE);
            }
        }
    }

    fn lift(&mut self, window: Hwnd, margin: Hwnd) -> bool {
        // SAFETY: as above: shown without activating, raised, then Margin's own window put directly under it; only
        // places in the z-order: nothing moved, sized or given the keyboard.
        unsafe {
            if !IsWindowVisible(hwnd(window)).as_bool() {
                show(hwnd(window), SW_SHOWNOACTIVATE);
            }
            let flags = SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE;
            let _ = set_pos(hwnd(window), Some(HWND_TOP), (0, 0, 0, 0), flags);
            SetWindowPos(hwnd(margin), Some(hwnd(window)), 0, 0, 0, 0, flags).is_ok()
        }
    }

    fn under_hosts(&self, window: Hwnd, margin: Hwnd, hosts: &[Hwnd]) -> bool {
        let mut at = hwnd(window);
        for _ in 0..ORDER_WALK {
            // SAFETY: plain z-order and state reads; an end of the list answers an error.
            unsafe {
                match GetWindow(at, GW_HWNDPREV) {
                    Ok(prev) if prev == hwnd(margin) => return true,
                    Ok(prev) => {
                        let mut cloaked = 0u32;
                        let _ = DwmGetWindowAttribute(
                            prev,
                            DWMWA_CLOAKED,
                            &mut cloaked as *mut u32 as *mut core::ffi::c_void,
                            size_of::<u32>() as u32,
                        );
                        let host = hosts.iter().any(|h| hwnd(*h) == prev);
                        if !host && IsWindowVisible(prev).as_bool() && cloaked == 0 {
                            return false;
                        }
                        at = prev;
                    }
                    Err(_) => return false,
                }
            }
        }
        false
    }

    fn restack(&mut self, window: Hwnd, margin: Hwnd) -> bool {
        // (Only its place in the z-order, under Margin's window; it keeps the keyboard.)
        set_pos(
            hwnd(window),
            Some(hwnd(margin)),
            (0, 0, 0, 0),
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
        )
    }

    fn taskbar(&mut self, window: Hwnd, shown: bool) -> bool {
        let Some(list) = self.taskbar_list() else { return false };
        // SAFETY: the taskbar's own list (Explorer's), told about a window by its handle.
        unsafe { if shown { list.AddTab(hwnd(window)) } else { list.DeleteTab(hwnd(window)) } }.is_ok()
    }

    fn placement(&self, window: Hwnd) -> Option<Kept> {
        let w = hwnd(window);
        let mut wp = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
        // SAFETY: `wp` is a WINDOWPLACEMENT with its length set, as the call asks.
        unsafe { GetWindowPlacement(w, &mut wp) }.ok()?;
        // SAFETY: a plain read.
        let visible = unsafe { IsWindowVisible(w) }.as_bool();
        let show = if !visible {
            Show::Hidden
        } else if wp.showCmd == SW_SHOWMAXIMIZED.0 as u32 {
            Show::Maximized
        } else if wp.showCmd == SW_SHOWMINIMIZED.0 as u32 {
            Show::Minimized
        } else {
            Show::Normal
        };
        Some(Kept { normal: rect(&wp.rcNormalPosition), show })
    }

    fn set_placement(&mut self, window: Hwnd, kept: &Kept) -> bool {
        let n = kept.normal;
        let show = match kept.show {
            Show::Normal => SW_SHOWNORMAL,
            Show::Maximized => SW_SHOWMAXIMIZED,
            Show::Minimized => SW_SHOWMINIMIZED,
            Show::Hidden => SW_HIDE,
        };
        let wp = WINDOWPLACEMENT {
            length: size_of::<WINDOWPLACEMENT>() as u32,
            showCmd: show.0 as u32,
            rcNormalPosition: RECT {
                left: n.x.round() as i32,
                top: n.y.round() as i32,
                right: n.max_x().round() as i32,
                bottom: n.max_y().round() as i32,
            },
            ..Default::default()
        };
        // (A window that doesn't answer: its frame and its show asked without waiting, as SetWindowPlacement can't be.)
        if !answers(hwnd(window)) {
            let flags = SWP_NOACTIVATE | SWP_NOOWNERZORDER | windows::Win32::UI::WindowsAndMessaging::SWP_NOZORDER;
            let at = (n.x.round() as i32, n.y.round() as i32, n.width.round() as i32, n.height.round() as i32);
            let moved = set_pos(hwnd(window), None, at, flags);
            return self::show(hwnd(window), show) && moved;
        }
        // SAFETY: a WINDOWPLACEMENT with its length set; asks of another process's window.
        unsafe { SetWindowPlacement(hwnd(window), &wp) }.is_ok()
    }

    fn close(&mut self, window: Hwnd) -> bool {
        // SAFETY: a message posted to another process's window (its app decides: it may ask to save).
        unsafe { PostMessageW(Some(hwnd(window)), WM_CLOSE, WPARAM(0), LPARAM(0)) }.is_ok()
    }

    fn reveal(&mut self, window: Hwnd) -> bool {
        let w = hwnd(window);
        // SAFETY: asks of another process's window (see the module's header). The foreground is allowed: a row's close
        // follows the person's input in Margin's window.
        unsafe {
            if !IsWindowVisible(w).as_bool() || IsIconic(w).as_bool() {
                show(w, SW_SHOWNOACTIVATE);
            }
            // (Over Margin's window and everything else; a dialog it owns stays over it.)
            let _ = set_pos(w, Some(HWND_TOP), (0, 0, 0, 0), SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            // (The keys to what asks: its dialog when it has one up, itself else. A window under a modal dialog is
            // disabled and couldn't take them.)
            let _ = SetForegroundWindow(GetLastActivePopup(w));
            IsWindowVisible(w).as_bool()
        }
    }

    fn higher_integrity(&self, pid: u32) -> Option<bool> {
        let own = (*self.own.get_or_init(crate::process::own_integrity))?;
        Some(crate::process::integrity(pid)? > own)
    }

    fn started(&self, pid: u32) -> Option<u64> {
        crate::process::started_at(pid)
    }

    fn margin_on_desktop(&self, margin: Hwnd) -> bool {
        if margin == 0 {
            return true;
        }
        // SAFETY: Margin's own window's handle; a read that fails counts as on the desktop shown.
        self.desktop_manager()
            .and_then(|m| unsafe { m.IsWindowOnCurrentVirtualDesktop(hwnd(margin)) }.ok())
            .is_none_or(|b| b.as_bool())
    }
}
