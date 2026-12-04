//! The adapter's Win32 calls (`WinOs`), one each, on the UI thread (COM single-threaded there: the taskbar list and
//! the virtual desktop manager are made once, on first use). Every coordinate is physical pixels: margin.exe is per-monitor
//! v2 DPI aware (app.rs), so Windows reads and sets other processes' windows in physical pixels too. Every call on
//! another process's window only asks it something; a stale handle answers false or fails, it never touches memory of
//! ours. Windows only; compile-checked, not run yet (docs/windows/UNVERIFIED.md "Hosting").

use std::cell::{OnceCell, RefCell};
use std::collections::{HashMap, HashSet};
use std::time::Instant;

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

/// How long a window's answer is kept (`Answers`): the calls of one pass (a switch's show, place and z-order) ask it
/// once.
const ANSWER_KEPT_MS: f64 = 250.0;
/// How long a window not asked about is remembered (its answer and whether it's said as not responding).
const ANSWER_FORGOTTEN_MS: f64 = 10_000.0;

/// What's said of a window's answering when it changes: once as it stops, once as it answers again.
#[derive(Debug, PartialEq)]
enum Said {
    Stopped,
    Again,
}

/// Each window's last answer, kept for `ANSWER_KEPT_MS`, and the windows said as not responding (once each).
#[derive(Default)]
struct Answers {
    last: HashMap<Hwnd, (bool, f64)>,
    stopped: HashSet<Hwnd>,
}

impl Answers {
    /// Whether `w` answers at `now` (ms), asked by `ask` only when no answer within `ANSWER_KEPT_MS` is kept; what to
    /// say when its answering changed.
    fn of(&mut self, w: Hwnd, now: f64, ask: impl FnOnce() -> bool) -> (bool, Option<Said>) {
        if let Some(&(answer, at)) = self.last.get(&w)
            && now - at < ANSWER_KEPT_MS
        {
            return (answer, None);
        }
        let answer = ask();
        self.last.retain(|_, (_, at)| now - *at < ANSWER_FORGOTTEN_MS);
        self.stopped.retain(|h| self.last.contains_key(h) || *h == w);
        self.last.insert(w, (answer, now));
        let said = match answer {
            false if self.stopped.insert(w) => Some(Said::Stopped),
            true if self.stopped.remove(&w) => Some(Said::Again),
            _ => None,
        };
        (answer, said)
    }
}

/// How long a hosted window has to answer before it's asked without waiting (`answers`).
const ANSWER_MS: u32 = 200;

/// Whether another process's window answers its messages now: Windows doesn't call it not responding, and an empty
/// message comes back within `ANSWER_MS`. Showing, hiding or moving a window waits for its thread to take the
/// change; one that doesn't answer is asked without waiting (`Win32::show`, `Win32::set_pos`), or Margin's own thread
/// would wait with it (found on the PC, 2026-12-04: a hung app's park held Margin until the app was ended; and within
/// a hang's first 5 s, before Windows calls it hung, the same). A window only busy for a moment (a browser's new
/// window as it starts) may miss it too: what it was asked then is asked again, waiting, once it answers (`Owed`).
fn asked_answers(w: HWND) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{IsHungAppWindow, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_NULL};
    // SAFETY: a read, then an empty message sent with a cap; a stale handle answers false.
    unsafe {
        !IsHungAppWindow(w).as_bool()
            && SendMessageTimeoutW(w, WM_NULL, WPARAM(0), LPARAM(0), SMTO_ABORTIFHUNG, ANSWER_MS, None).0 != 0
    }
}

/// What a window was last asked without waiting (it didn't answer): its show, and its place (where, after which window,
/// how), asked again, waiting, once it answers. Its own start-up may have taken its place back meanwhile (Edge's new
/// popup on GitHub's runner, 2026-12-04: placed without waiting, read back where Edge had put it).
/// A place asked: the window to go after in the z-order, x, y, width and height, and the flags.
type Place = (Option<HWND>, (i32, i32, i32, i32), SET_WINDOW_POS_FLAGS);

#[derive(Default)]
struct Owed {
    show: Option<windows::Win32::UI::WindowsAndMessaging::SHOW_WINDOW_CMD>,
    place: Option<Place>,
}

/// Windows' own calls.
#[derive(Default)]
pub struct Win32 {
    taskbar: OnceCell<Option<ITaskbarList>>,
    desktops: OnceCell<Option<IVirtualDesktopManager>>,
    /// Margin's own integrity level (its token's mandatory label).
    own: OnceCell<Option<u32>>,
    /// The hosted windows' answering (`answers`), what each not answering was asked (`Owed`), and when this Win32 was
    /// made (its clock).
    answers: RefCell<Answers>,
    owed: RefCell<HashMap<Hwnd, Owed>>,
    since: OnceCell<Instant>,
}

impl Win32 {
    pub fn new() -> Self {
        Self::default()
    }

    /// Whether another process's window answers now (`asked_answers`, asked at most once per `ANSWER_KEPT_MS`); a
    /// change said once in the log.
    fn answers(&self, w: HWND) -> bool {
        let now = self.since.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0;
        let (answer, said) = self.answers.borrow_mut().of(w.0 as Hwnd, now, || asked_answers(w));
        match said {
            Some(Said::Stopped) => crate::log::note(format!(
                "hosting: window {:#x} not responding: shown, hidden and moved without waiting until it answers",
                w.0 as usize
            )),
            Some(Said::Again) => {
                crate::log::note(format!("hosting: window {:#x} answering again", w.0 as usize));
                self.pay(w);
            }
            None => {}
        }
        answer
    }

    /// What a window that answers again was asked while it didn't, asked again now, waiting (its own place may have won
    /// meanwhile).
    fn pay(&self, w: HWND) {
        let Some(owed) = self.owed.borrow_mut().remove(&(w.0 as Hwnd)) else { return };
        // SAFETY: asks of another process's window (see the module's header), one that answers now.
        unsafe {
            if let Some(how) = owed.show {
                let _ = ShowWindow(w, how);
            }
            if let Some((after, (x, y, cx, cy), flags)) = owed.place {
                let _ = SetWindowPos(w, after, x, y, cx, cy, flags);
            }
        }
        crate::log::note(format!(
            "hosting: window {:#x}: asked again what it was asked while it didn't answer",
            w.0 as usize
        ));
    }

    /// A window with something owed (`Owed`): whether it answers again, read once per `ANSWER_KEPT_MS` as its facts
    /// are read (each pass), so what it's owed is paid at the next pass after it answers; a window gone owes nothing.
    fn settle(&self, w: HWND) {
        if !self.owed.borrow().contains_key(&(w.0 as Hwnd)) {
            return;
        }
        // SAFETY: a plain read of a handle that may be gone.
        if !unsafe { IsWindow(Some(w)) }.as_bool() {
            self.owed.borrow_mut().remove(&(w.0 as Hwnd));
            return;
        }
        let _ = self.answers(w);
    }

    /// `ShowWindow` on another process's window, without waiting when it doesn't answer (`ShowWindowAsync`: taken
    /// when its thread runs again). Whether it was asked.
    fn show(&self, w: HWND, how: windows::Win32::UI::WindowsAndMessaging::SHOW_WINDOW_CMD) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::ShowWindowAsync;
        let answers = self.answers(w);
        // SAFETY: asks of another process's window (see the module's header).
        unsafe {
            if answers {
                let _ = ShowWindow(w, how);
                true
            } else {
                self.owed.borrow_mut().entry(w.0 as Hwnd).or_default().show = Some(how);
                ShowWindowAsync(w, how).as_bool()
            }
        }
    }

    /// `SetWindowPos` on another process's window, without waiting when it doesn't answer (`SWP_ASYNCWINDOWPOS`).
    fn set_pos(&self, w: HWND, after: Option<HWND>, at: (i32, i32, i32, i32), flags: SET_WINDOW_POS_FLAGS) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::SWP_ASYNCWINDOWPOS;
        let flags = if self.answers(w) {
            flags
        } else {
            self.owed.borrow_mut().entry(w.0 as Hwnd).or_default().place = Some((after, at, flags));
            flags | SWP_ASYNCWINDOWPOS
        };
        let (x, y, cx, cy) = at;
        // SAFETY: asks of another process's window (see the module's header).
        unsafe { SetWindowPos(w, after, x, y, cx, cy, flags) }.is_ok()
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
        // (What it's owed, paid at this pass once it answers again: `settle`.)
        self.settle(w);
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
                self.show(w, SW_SHOWNOACTIVATE);
            }
            let after = if margin != 0 { Some(hwnd(margin)) } else { None };
            let at = (
                outer.x.round() as i32,
                outer.y.round() as i32,
                outer.width.round() as i32,
                outer.height.round() as i32,
            );
            self.set_pos(w, after, at, SWP_NOACTIVATE | SWP_NOOWNERZORDER)
        }
    }

    fn hide(&mut self, window: Hwnd) -> bool {
        // SAFETY: as above. (ShowWindow answers whether it was visible before: hidden either way.)
        unsafe {
            self.show(hwnd(window), SW_HIDE);
            !IsWindowVisible(hwnd(window)).as_bool()
        }
    }

    fn unhide(&mut self, window: Hwnd) -> bool {
        // SAFETY: as above: shown where it is, never activated.
        unsafe {
            if !IsWindowVisible(hwnd(window)).as_bool() {
                self.show(hwnd(window), SW_SHOWNOACTIVATE);
            }
            IsWindowVisible(hwnd(window)).as_bool()
        }
    }

    fn restore(&mut self, window: Hwnd) {
        // SAFETY: as above: restored where it was (SW_SHOWNOACTIVATE restores a minimized window), never activated:
        // the open that follows places it under Margin's window.
        unsafe {
            if IsIconic(hwnd(window)).as_bool() {
                self.show(hwnd(window), SW_SHOWNOACTIVATE);
            }
        }
    }

    fn lift(&mut self, window: Hwnd, margin: Hwnd) -> bool {
        // SAFETY: as above: shown without activating, raised, then Margin's own window put directly under it; only
        // places in the z-order: nothing moved, sized or given the keyboard.
        unsafe {
            if !IsWindowVisible(hwnd(window)).as_bool() {
                self.show(hwnd(window), SW_SHOWNOACTIVATE);
            }
            let flags = SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE;
            let _ = self.set_pos(hwnd(window), Some(HWND_TOP), (0, 0, 0, 0), flags);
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
        self.set_pos(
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
        if !self.answers(hwnd(window)) {
            let flags = SWP_NOACTIVATE | SWP_NOOWNERZORDER | windows::Win32::UI::WindowsAndMessaging::SWP_NOZORDER;
            let at = (n.x.round() as i32, n.y.round() as i32, n.width.round() as i32, n.height.round() as i32);
            let moved = self.set_pos(hwnd(window), None, at, flags);
            return self.show(hwnd(window), show) && moved;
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
                self.show(w, SW_SHOWNOACTIVATE);
            }
            // (Over Margin's window and everything else; a dialog it owns stays over it.)
            let _ = self.set_pos(w, Some(HWND_TOP), (0, 0, 0, 0), SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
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

    fn forget(&mut self, window: Hwnd) {
        self.owed.borrow_mut().remove(&window);
        let mut answers = self.answers.borrow_mut();
        answers.last.remove(&window);
        answers.stopped.remove(&window);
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

#[cfg(test)]
mod tests {
    use super::{ANSWER_KEPT_MS, Answers, Said};

    /// A switch's calls on one window (show, place, z-order) at `at` ms: how often it was asked, what was said.
    fn switch(answers: &mut Answers, at: f64, answering: bool, asked: &mut u32) -> Vec<Said> {
        (0..3)
            .filter_map(|i| {
                answers
                    .of(7, at + f64::from(i), || {
                        *asked += 1;
                        answering
                    })
                    .1
            })
            .collect()
    }

    #[test]
    fn a_window_not_answering_is_asked_once_per_switch_and_said_once_until_it_answers_again() {
        let (mut answers, mut asked) = (Answers::default(), 0);
        assert_eq!(switch(&mut answers, 0.0, false, &mut asked), vec![Said::Stopped], "said as it stops");
        assert_eq!(asked, 1, "a switch's three calls ask it once");
        assert_eq!(switch(&mut answers, 1000.0, false, &mut asked), vec![], "not said again at the next switch");
        assert_eq!(asked, 2, "asked once at that switch too");
        assert_eq!(switch(&mut answers, 2000.0, true, &mut asked), vec![Said::Again], "said once as it answers again");
        assert_eq!(switch(&mut answers, 3000.0, true, &mut asked), vec![], "nothing said while it answers");
        assert_eq!(asked, 4);
    }

    #[test]
    fn a_window_no_longer_hosted_owes_nothing_and_its_answer_is_forgotten() {
        use super::super::WinOs;
        use super::{Owed, Win32};
        let mut os = Win32::new();
        os.owed.borrow_mut().insert(7, Owed::default());
        os.answers.borrow_mut().of(7, 0.0, || false);
        os.forget(7);
        assert!(os.owed.borrow().is_empty(), "nothing owed");
        assert!(os.answers.borrow().last.is_empty() && os.answers.borrow().stopped.is_empty(), "nothing kept");
    }

    #[test]
    fn an_answer_is_kept_only_for_a_pass() {
        let (mut answers, mut asked) = (Answers::default(), 0);
        let mut ask = |a: &mut Answers, at: f64| {
            a.of(9, at, || {
                asked += 1;
                true
            })
        };
        ask(&mut answers, 0.0);
        ask(&mut answers, ANSWER_KEPT_MS - 1.0);
        ask(&mut answers, ANSWER_KEPT_MS + 1.0);
        assert_eq!(asked, 2, "kept within the pass, asked again after it");
    }
}
