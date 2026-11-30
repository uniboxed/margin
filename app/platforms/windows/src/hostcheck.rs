//! `margin.exe --host-check <program | window>`: the hosted design's Windows mechanism on a real PC, before the session
//! drives it (docs/HOSTED-WINDOWS-CHROMIUM.md §11 step 5, docs/windows/UNVERIFIED.md "Hosting"). Margin's own window
//! (appwindow.rs, painted plainly: no web view) with a sidebar's room on the left and a title band on top; one other
//! window hosted in its page area through the adapter (hosting.rs) and margin-core's reconcile driver, on window events
//! only (nothing polled, no timer at rest); restacked under Margin's window after a click in the hole; parked while
//! Margin's window is minimized; given back when Margin's window closes; its crash marker kept (marker.rs) and given back
//! at the next start of either mode.
//!
//! `<window>`: a window handle (`0x1A2B3C` or decimal) of a window already open: adopted, given back as it was found.
//! `<program>`: started by Margin; its first window to come to the front whose process has the same executable name is
//! hosted (a packaged app's starter process may exit and its window belong to another process), and closed when given
//! back. One line per correction and per pass with its time in margin's `host-check.log`.
//!
//! The OS-neutral half (what's hosted, where the page area is) is tested on any OS; the run is Windows'.

use crate::screens::PxRect;

/// What `--host-check` hosts.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Target {
    Window(i64),
    Program(String),
}

/// The flag.
pub const FLAG: &str = "--host-check";

/// The target as given (a number: a window; anything else: a program).
pub fn target(arg: &str) -> Option<Target> {
    let a = arg.trim();
    if a.is_empty() {
        return None;
    }
    let number = match a.strip_prefix("0x").or_else(|| a.strip_prefix("0X")) {
        Some(hex) => i64::from_str_radix(hex, 16).ok(),
        None => a.parse::<i64>().ok(),
    };
    Some(match number {
        Some(n) if n > 0 => Target::Window(n),
        _ => Target::Program(a.into()),
    })
}

/// The page area in the check's window (client pixels): a sidebar's room on the left (280 pt), a title band (48 pt),
/// 10 pt of frame right and bottom: as a theme's would be.
pub fn page_area(width: i32, height: i32, scale: f64) -> PxRect {
    let s = |pt: f64| (pt * scale).round() as i32;
    PxRect::new(s(280.0).min(width), s(48.0).min(height), (width - s(10.0)).max(0), (height - s(10.0)).max(0))
}

/// The check window's title band, its controls at its right (three of 46 pt): the theme's `chrome` as the page would
/// send it.
pub fn chrome(width: i32, scale: f64) -> crate::hole::Chrome {
    let s = |pt: f64| (pt * scale).round() as i32;
    let controls = PxRect::new((width - s(138.0)).max(0), 0, width, s(36.0));
    crate::hole::Chrome { controls: Some(controls), drags: vec![PxRect::new(0, 0, controls.left, s(48.0))] }
}

/// What a window's event means while the check waits for the window of a program it started.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Waited {
    /// The program's window, ready: host it.
    Adopt,
    /// The program's, not ready yet: hear its process's events (its window being shown).
    Watch,
    Ignore,
}

/// `program` and `exe`: the started program's executable file name and the event's window's process's (lowercase);
/// `hostable`: the window can be hosted as it is now.
pub fn waited(program: &str, exe: Option<&str>, hostable: bool) -> Waited {
    match (exe == Some(program), hostable) {
        (true, true) => Waited::Adopt,
        // (A window can come to the front before it's shown: only its process's events say when it is.)
        (true, false) => Waited::Watch,
        (false, _) => Waited::Ignore,
    }
}

#[cfg(windows)]
pub use win::run;

#[cfg(windows)]
mod win {
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;
    use std::time::Instant;

    use margin_core::geometry::Rect;
    use margin_core::host::driver::Driver;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx};
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    use windows::Win32::UI::WindowsAndMessaging::{
        GA_ROOT, GW_OWNER, GWL_EXSTYLE, GetAncestor, GetWindow, GetWindowLongPtrW, GetWindowRect,
        GetWindowThreadProcessId, IsWindowVisible, PostQuitMessage, WS_EX_TOOLWINDOW,
    };

    use super::{Target, Waited, chrome, page_area, waited};
    use crate::appwindow::{AppEvent, AppWindow, Shown};
    use crate::browsers::{WindowEventKind, WindowEvents};
    use crate::hosting::win32::Win32;
    use crate::hosting::{Event, Hosting, WinHost, WinOs, WinRoute};
    use crate::log;
    use crate::marker::{Marker, Recover};
    use crate::msgwin::{MessageWindow, message_id};
    use crate::paths::Paths;
    use crate::screens::PxRect;

    const LOOK: u32 = message_id(20);
    const DEADLINE: usize = 0x4843; // "HC"
    const HOST: &str = "app:check";
    /// A person's input this soon before a raise: theirs (a click in the hole), never a loop.
    const PERSON_MS: u32 = 500;

    struct Check {
        app: AppWindow,
        msg: Rc<MessageWindow>,
        hosting: RefCell<Hosting<Win32>>,
        driver: RefCell<Driver>,
        events: RefCell<Option<WindowEvents>>,
        started: Instant,
        root: std::path::PathBuf,
        /// Waiting for a started program's window: its executable's file name.
        waiting: RefCell<Option<String>>,
        /// Meanwhile, the processes heard for their windows being shown: the one started, and any of the program's
        /// whose window came to the front before it showed.
        waiting_pids: RefCell<std::collections::HashSet<u32>>,
        looking: Cell<bool>,
        records: RefCell<Vec<crate::marker::Record>>,
        /// LAB (research/windows-frame, `MARGIN_FRAME=backdrop`): a window of Margin's under the host, at Margin's
        /// window's rect, for DWM's shadow and rounded corners.
        backdrop: Option<AppWindow>,
    }

    /// LAB: the backdrop at Margin's window's rect, under the host (else under Margin's window); hidden while Margin's
    /// window is minimized or maximized (no shadow or corners then, as Windows' own).
    fn follow_backdrop(c: &Check) {
        use windows::Win32::Foundation::RECT;
        use windows::Win32::UI::WindowsAndMessaging::{
            IsIconic, IsZoomed, SW_HIDE, SWP_NOACTIVATE, SWP_SHOWWINDOW, SetWindowPos, ShowWindow,
        };
        let Some(b) = &c.backdrop else { return };
        let m = c.app.hwnd();
        // SAFETY: our own two windows; the host's handle only as the z-order's reference.
        unsafe {
            if IsIconic(m).as_bool() || IsZoomed(m).as_bool() {
                let _ = ShowWindow(b.hwnd(), SW_HIDE);
                return;
            }
            let mut r = RECT::default();
            let _ = GetWindowRect(m, &mut r);
            let host = c.hosting.borrow().hosts.iter().find(|h| h.rect.is_some()).map(|h| h.window);
            let after = host.map(|w| HWND(w as isize as *mut core::ffi::c_void)).unwrap_or(m);
            let _ = SetWindowPos(
                b.hwnd(),
                Some(after),
                r.left,
                r.top,
                r.right - r.left,
                r.bottom - r.top,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }

    fn rect(p: &PxRect) -> Rect {
        Rect::new(p.left as f64, p.top as f64, p.width() as f64, p.height() as f64)
    }

    fn person_just_acted() -> bool {
        let mut info = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        // SAFETY: a LASTINPUTINFO with its size set; GetTickCount has no arguments.
        unsafe { GetLastInputInfo(&mut info).as_bool() && GetTickCount().wrapping_sub(info.dwTime) <= PERSON_MS }
    }

    /// A window that can be hosted: top-level, visible, not owned, not a tool window, at least 200 × 200.
    fn hostable(hwnd: isize) -> bool {
        let w = HWND(hwnd as *mut core::ffi::c_void);
        // SAFETY: plain reads of a window that may be gone (then false).
        unsafe {
            if GetAncestor(w, GA_ROOT) != w || !IsWindowVisible(w).as_bool() || GetWindow(w, GW_OWNER).is_ok() {
                return false;
            }
            if GetWindowLongPtrW(w, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0 {
                return false;
            }
            let mut r = windows::Win32::Foundation::RECT::default();
            GetWindowRect(w, &mut r).is_ok() && r.right - r.left >= 200 && r.bottom - r.top >= 200
        }
    }

    fn pid_of(hwnd: isize) -> u32 {
        let mut pid = 0;
        // SAFETY: a plain read.
        unsafe { GetWindowThreadProcessId(HWND(hwnd as *mut core::ffi::c_void), Some(&mut pid)) };
        pid
    }

    /// The crash marker of an earlier run given back, before anything else.
    fn recover(root: &std::path::Path) {
        let Some(marker) = Marker::read(root) else { return };
        let mut os = Win32::new();
        for r in crate::marker::recover(&marker, |hwnd| {
            let pid = pid_of(hwnd as isize);
            (pid != 0).then(|| (pid, crate::process::started_at(pid).unwrap_or(0)))
        }) {
            match r {
                Recover::GiveBack(rec) => {
                    if rec.taskbar_removed {
                        os.taskbar(rec.hwnd, true);
                    }
                    let ok = match &rec.kept {
                        Some(kept) => os.set_placement(rec.hwnd, kept),
                        None => os.place(rec.hwnd, os.facts(rec.hwnd, rec.pid, 0).outer, 0, true),
                    };
                    log::note(format!("recovery: window {:#x} of {} given back: {ok}", rec.hwnd, rec.host));
                }
                Recover::CloseByCopy(rec) => {
                    // (No copy linked in a check: shown again where it is, for the person to close.)
                    os.place(rec.hwnd, os.facts(rec.hwnd, rec.pid, 0).outer, 0, true);
                    os.taskbar(rec.hwnd, true);
                    log::note(format!("recovery: browser window {:#x} of {} shown again", rec.hwnd, rec.host));
                }
                Recover::Drop(rec) => {
                    log::note(format!("recovery: window {:#x} of {}: gone, nothing touched", rec.hwnd, rec.host))
                }
            }
        }
        let _ = Marker::new(vec![]).write(root);
    }

    /// LAB: each press Margin's window gets, with its point (client pixels): to count landings at the hole's edge.
    struct PressLog;
    impl crate::overlay::MouseSink for PressLog {
        fn mouse(&self, input: &crate::overlay::MouseInput) {
            if input.msg == windows::Win32::UI::WindowsAndMessaging::WM_LBUTTONDOWN {
                log::note(format!("LAB margin press at ({}, {})", input.x, input.y));
            }
        }
    }

    impl Check {
        fn now(&self) -> f64 {
            self.started.elapsed().as_secs_f64()
        }

        /// The page area from Margin's window as it is now: the hole cut, the host's rect set.
        fn layout(&self) {
            let (w, h) = self.app.client_size();
            let scale = self.app.scale();
            let page = page_area(w, h, scale);
            self.app.set_chrome(chrome(w, scale));
            self.app.set_holes(&[page], (10.0 * scale).round() as i32);
            let (ox, oy) = self.app.client_origin();
            let screen = PxRect::new(page.left + ox, page.top + oy, page.right + ox, page.bottom + oy);
            let mut hosting = self.hosting.borrow_mut();
            hosting.area = rect(&self.app.work_area());
            if hosting.hosts.iter().any(|x| x.id == HOST) {
                hosting.set_rect(HOST, Some(rect(&screen)));
            }
            drop(hosting);
            follow_backdrop(self);
        }

        /// One look: what Windows says, every correction until settled, what to tell the person; timed.
        fn look(self: &Rc<Self>) {
            self.looking.set(false);
            let t0 = Instant::now();
            let now = self.now();
            let mut done = Vec::new();
            {
                let mut hosting = self.hosting.borrow_mut();
                let mut driver = self.driver.borrow_mut();
                hosting.at(now);
                hosting.observe();
                let restacked = hosting.keep_order(person_just_acted());
                if restacked > 0 {
                    done.push(format!("restacked {restacked}"));
                }
                for _ in 0..8 {
                    let Some((host, c, applied)) = driver.reconcile(now, &mut *hosting) else { break };
                    done.push(format!("{host}: {} → {applied:?}", c.text()));
                }
                for line in hosting.said.drain(..) {
                    log::note(format!("host: {line}"));
                }
            }
            let events: Vec<Event> = std::mem::take(&mut self.hosting.borrow_mut().events);
            for e in events {
                log::note(format!("host: event {e:?}"));
                match e {
                    Event::MinimizeMargin { .. } => self.app.minimize(),
                    Event::MaximizeMargin { .. } => self.app.maximize(),
                    Event::SteppedDown { host, why } => {
                        let mut d = self.driver.borrow_mut();
                        let (app, version) = self
                            .hosting
                            .borrow()
                            .hosts
                            .iter()
                            .find(|h| h.id == host)
                            .map(|h| (h.app.clone(), h.version.clone()))
                            .unwrap_or_default();
                        let routes =
                            [margin_core::host::routes::Route::Members, margin_core::host::routes::Route::Window];
                        d.routes.step_down(
                            &app,
                            &version,
                            margin_core::host::routes::Route::Members,
                            &routes,
                            &why,
                            now,
                        );
                        d.guard.cleared(&host);
                        d.reset_tries(&host);
                    }
                    Event::Closed { host } => {
                        self.driver.borrow_mut().forget(&host);
                        log::note("host check: the hosted window went: done");
                        // SAFETY: ends this thread's message loop.
                        unsafe { PostQuitMessage(0) };
                    }
                    _ => {}
                }
            }
            // (The check's page is always shown, with no field of Margin's: the core's rule says the rest.)
            let shown = self.hosting.borrow().hosts.iter().find(|h| h.rect.is_some()).map(|h| h.window as isize);
            let stay =
                margin_core::page::press::keys_stay(true, shown.is_some(), margin_core::page::PageState::Shown, false);
            self.app.set_keys_stay(shown.filter(|_| stay));
            self.keep_marker();
            follow_backdrop(self);
            if !done.is_empty() {
                log::note(format!("host check: {} in {} µs", done.join("; "), t0.elapsed().as_micros()));
            }
        }

        /// The marker written only when what it would say changed (never per placement).
        fn keep_marker(&self) {
            let now = self.hosting.borrow().records();
            if *self.records.borrow() != now {
                if let Err(e) = Marker::new(now.clone()).write(&self.root) {
                    log::warn(format!("host check: the crash marker wasn't written: {e}"));
                }
                *self.records.borrow_mut() = now;
            }
        }

        /// Asks for a look soon (events coalesced: one look for a burst).
        fn soon(&self) {
            if !self.looking.replace(true) {
                (self.msg.waker(LOOK))();
            }
        }

        /// While waiting: the processes to hear the program's window being shown from.
        fn wait_on(&self, pid: u32) {
            if pid != 0
                && self.waiting_pids.borrow_mut().insert(pid)
                && let Some(ev) = self.events.borrow_mut().as_mut()
            {
                ev.watch(&self.waiting_pids.borrow());
            }
        }

        /// The started program's window found: the wait over, hosted.
        fn adopt_waited(self: &Rc<Self>, hwnd: isize) {
            *self.waiting.borrow_mut() = None;
            self.waiting_pids.borrow_mut().clear();
            self.msg.kill_timer(DEADLINE);
            self.adopt(hwnd, true);
        }

        fn adopt(self: &Rc<Self>, hwnd: isize, made: bool) {
            let pid = pid_of(hwnd);
            let exe = crate::process::image_path(pid).unwrap_or_default();
            let mut host = WinHost::new(HOST, hwnd as i64, pid, exe.clone(), WinRoute::Window);
            host.made_by_margin = made;
            let hosted = self.hosting.borrow_mut().host(host);
            match hosted {
                Ok(()) => {
                    log::note(format!(
                        "host check: hosting window {hwnd:#x} of {}",
                        crate::paths::file_name_lower(&exe)
                    ));
                    if let Some(ev) = self.events.borrow_mut().as_mut() {
                        ev.watch(&[pid].into());
                    }
                    self.driver.borrow_mut().shown(HOST);
                    self.layout();
                    self.soon();
                }
                Err(e) => {
                    log::warn(format!("host check: window {hwnd:#x} not hosted: {e:?}"));
                    // SAFETY: ends this thread's message loop.
                    unsafe { PostQuitMessage(1) };
                }
            }
        }

        fn close(self: &Rc<Self>) {
            let back = self.hosting.borrow_mut().give_back_all();
            for (id, g) in back {
                log::note(format!("host check: {id} given back: {g:?}"));
            }
            self.keep_marker();
            // SAFETY: ends this thread's message loop.
            unsafe { PostQuitMessage(0) };
        }
    }

    /// The check, until Margin's window closes or the hosted window goes. Its exit code.
    pub fn run(target: Target) -> i32 {
        // SAFETY: process-wide, before any window (as app.rs).
        let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
        let Some(paths) = Paths::for_user() else { return 1 };
        let _ = paths.create_all();
        log::init(&paths.logs, "host-check");
        log::note(format!("host check of {target:?}"));
        // SAFETY: once, on this (the UI) thread: the taskbar list and the virtual desktop manager are COM objects.
        let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) };
        recover(&paths.root);
        let msg = match MessageWindow::new() {
            Ok(m) => Rc::new(m),
            Err(e) => {
                log::warn(format!("host check: no message window: {e}"));
                return 1;
            }
        };
        // (LAB: `MARGIN_CHECK_SIZE=width,height` in points.)
        let (cw, ch) = std::env::var("MARGIN_CHECK_SIZE")
            .ok()
            .and_then(|s| {
                let (a, b) = s.split_once(',')?;
                Some((a.trim().parse().ok()?, b.trim().parse().ok()?))
            })
            .unwrap_or((1100.0, 680.0));
        let app = match AppWindow::create("Margin (host check)", false, cw, ch) {
            Ok(a) => a,
            Err(e) => {
                log::warn(format!("host check: Margin's window wasn't made: {e}"));
                return 1;
            }
        };
        app.set_paint((32, 33, 40));
        app.set_mouse_sink(Box::new(PressLog));
        if std::env::var("MARGIN_FRAME").as_deref() == Ok("round") {
            use windows::Win32::Graphics::Dwm::{DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute};
            let pref = DWMWCP_ROUND;
            // SAFETY: our window; a DWM_WINDOW_CORNER_PREFERENCE read for the call.
            let r = unsafe {
                DwmSetWindowAttribute(
                    app.hwnd(),
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    &pref as *const _ as *const core::ffi::c_void,
                    size_of_val(&pref) as u32,
                )
            };
            log::note(format!("LAB frame: round corners asked with the region: {r:?}"));
        }
        let backdrop = if std::env::var("MARGIN_FRAME").as_deref() == Ok("backdrop") {
            // (Windows 11's own corner radius is 8 px at 100 %; the edge line is DWM's border.)
            let scale = app.scale();
            app.set_outer_cut((8.0 * scale).round() as i32, 1);
            match AppWindow::create("Margin backdrop", false, 1100.0, 680.0) {
                Ok(b) => {
                    b.make_backdrop();
                    {
                        use windows::Win32::Graphics::Dwm::{
                            DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute,
                        };
                        let pref = DWMWCP_ROUND;
                        // SAFETY: our window; a DWM_WINDOW_CORNER_PREFERENCE read for the call.
                        let _ = unsafe {
                            DwmSetWindowAttribute(
                                b.hwnd(),
                                DWMWA_WINDOW_CORNER_PREFERENCE,
                                &pref as *const _ as *const core::ffi::c_void,
                                size_of_val(&pref) as u32,
                            )
                        };
                    }
                    b.set_paint((32, 33, 40));
                    log::note("LAB frame: backdrop window made");
                    Some(b)
                }
                Err(e) => {
                    log::warn(format!("LAB frame: no backdrop: {e}"));
                    None
                }
            }
        } else {
            None
        };
        let margin = app.hwnd().0 as isize as i64;
        let area = rect(&app.work_area());
        let check = Rc::new(Check {
            hosting: RefCell::new(Hosting::new(Win32::new(), margin, area)),
            driver: RefCell::new(Driver::new()),
            events: RefCell::new(None),
            started: Instant::now(),
            root: paths.root.clone(),
            waiting: RefCell::new(None),
            waiting_pids: RefCell::new(Default::default()),
            looking: Cell::new(false),
            records: RefCell::new(Vec::new()),
            msg: msg.clone(),
            app,
            backdrop,
        });
        let weak = Rc::downgrade(&check);
        msg.on(LOOK, move |_, _| {
            if let Some(c) = weak.upgrade() {
                c.look();
            }
        });
        let weak = Rc::downgrade(&check);
        check.app.set_listener(move |e| {
            let Some(c) = weak.upgrade() else { return };
            match e {
                AppEvent::Resized { shown, .. } => {
                    c.hosting.borrow_mut().margin_minimized(shown == Shown::Minimized);
                    if shown != Shown::Minimized {
                        c.driver.borrow_mut().shown(HOST);
                        c.layout();
                    }
                    c.soon();
                }
                AppEvent::Moved | AppEvent::Scale { .. } => {
                    c.layout();
                    c.soon();
                }
                AppEvent::MoveLoop { on } => {
                    log::note(format!("host check: Margin's window {}", if on { "being moved" } else { "moved" }))
                }
                AppEvent::Activated { .. } => c.soon(),
                AppEvent::CloseAsked => c.close(),
            }
        });
        let weak = Rc::downgrade(&check);
        let started = WindowEvents::start(move |e| {
            let Some(c) = weak.upgrade() else { return };
            let waiting = c.waiting.borrow().clone();
            if let Some(name) = waiting
                && matches!(e.kind, WindowEventKind::Foreground | WindowEventKind::Shown)
            {
                let exe = crate::process::image_path(e.pid).map(|p| crate::paths::file_name_lower(&p));
                match waited(&name, exe.as_deref(), hostable(e.hwnd)) {
                    Waited::Adopt => return c.adopt_waited(e.hwnd),
                    Waited::Watch => {
                        c.wait_on(e.pid);
                        // (Shown between its event and the watch: no event will say so.)
                        if hostable(e.hwnd) {
                            return c.adopt_waited(e.hwnd);
                        }
                    }
                    Waited::Ignore => {}
                }
            }
            c.soon();
        });
        match started {
            Ok(ev) => *check.events.borrow_mut() = Some(ev),
            Err(e) => log::warn(format!("host check: no window events ({e}): nothing would follow")),
        }
        check.app.show();
        match target {
            Target::Window(hwnd) => check.adopt(hwnd as isize, false),
            Target::Program(program) => {
                let name = crate::paths::file_name_lower(&program);
                *check.waiting.borrow_mut() = Some(name.clone());
                match std::process::Command::new(&program).spawn() {
                    // (Its window may be shown without ever coming to the front: its process heard from the start.)
                    Ok(child) => check.wait_on(child.id()),
                    Err(e) => {
                        log::warn(format!("host check: {program} didn't start: {e}"));
                        return 1;
                    }
                }
                // (Its window waited for on the window events, with one deadline: a timer only while waiting.)
                let weak = Rc::downgrade(&check);
                check.msg.set_timer(DEADLINE, 10_000, move || {
                    let Some(c) = weak.upgrade() else { return };
                    c.msg.kill_timer(DEADLINE);
                    if c.waiting.borrow_mut().take().is_some() {
                        log::warn(format!("host check: no window of {name} within 10 s"));
                        // SAFETY: ends this thread's message loop.
                        unsafe { PostQuitMessage(1) };
                    }
                });
            }
        }
        let code = crate::app::message_loop();
        check.events.borrow_mut().take();
        log::note(format!("host check ends ({code})"));
        code
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_number_is_a_window_anything_else_a_program() {
        assert_eq!(target("0x1A2B"), Some(Target::Window(0x1A2B)));
        assert_eq!(target("6699"), Some(Target::Window(6699)));
        assert_eq!(
            target("C:\\Windows\\System32\\charmap.exe"),
            Some(Target::Program("C:\\Windows\\System32\\charmap.exe".into()))
        );
        assert_eq!(target("notepad"), Some(Target::Program("notepad".into())));
        assert_eq!(target("0"), Some(Target::Program("0".into())));
        assert_eq!(target("  "), None);
    }

    #[test]
    fn a_started_programs_window_in_front_before_it_shows_has_its_process_watched() {
        // Character Map on Windows 11: its window comes to the front still hidden, then is shown.
        assert_eq!(waited("charmap.exe", Some("charmap.exe"), false), Waited::Watch);
        assert_eq!(waited("charmap.exe", Some("charmap.exe"), true), Waited::Adopt);
        assert_eq!(waited("charmap.exe", Some("notepad.exe"), true), Waited::Ignore, "another program's");
        assert_eq!(waited("charmap.exe", None, true), Waited::Ignore, "a process that couldn't be read");
    }

    #[test]
    fn the_page_area_and_the_title_band_as_a_themes_would_be() {
        assert_eq!(page_area(1400, 900, 1.0), PxRect::new(280, 48, 1390, 890));
        assert_eq!(page_area(2800, 1800, 2.0), PxRect::new(560, 96, 2780, 1780));
        assert_eq!(page_area(100, 20, 1.0), PxRect::new(100, 20, 90, 10), "a tiny window: an empty page area");
        let c = chrome(1400, 1.0);
        assert_eq!(c.controls, Some(PxRect::new(1262, 0, 1400, 36)));
        assert_eq!(c.drags, vec![PxRect::new(0, 0, 1262, 48)]);
    }
}
