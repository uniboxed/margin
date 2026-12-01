//! Finding and following Chrome's and Edge's windows (app/platforms/macos/shell/WindowServer.swift's counterpart). Windows only.
//!
//! The windows: `EnumWindows` gives every top-level window front to back (the z-order), so a window's place
//! in it is its `order`. A browser window is a top-level window of `chrome.exe` or `msedge.exe` with Chrome's
//! frame class `Chrome_WidgetWin_1`, no owner (menus, bubbles and the omnibox popup are owned), not a tool
//! window, and visible (`IsWindowVisible`: minimized ones count, shown as not on screen). A cloaked window
//! (`DWMWA_CLOAKED`: on another virtual desktop, or hidden by the shell) is kept, not on screen, as the Mac
//! keeps another Space's windows.
//!
//! Bounds: `DWMWA_EXTENDED_FRAME_BOUNDS`, the window's visible frame in physical pixels (GetWindowRect would
//! add the invisible resize borders, and a maximized window's 8 px beyond the screen), then DIPs with the
//! monitors' layout (screens.rs). Chrome's `windows.get` reports the window's GetWindowRect in DIPs, which may
//! be larger by those borders: `BrowserWindow::outer` carries that too, for the binder (docs/windows/UNVERIFIED.md).
//!
//! The events: `SetWinEventHook`, out of context (no DLL in the browsers; the callbacks come on this thread
//! through its message loop), skipping Margin's own process. Foreground changes are heard for every process
//! (the shell needs to know when another app comes in front); moves, minimizing, the move/size loop,
//! creation, destruction, showing, hiding and cloaking only for the browsers' processes (`watch`), and only
//! for windows themselves (OBJID_WINDOW, CHILDID_SELF): a hook on every process's location changes would hear
//! every caret and cursor move. Each event only tells the shell to read the windows again (its 30 Hz bursts).

use std::cell::RefCell;
use std::collections::{HashMap, HashSet};

use margin_core::geometry::Rect;
use margin_core::system::{ServerWindow, WindowSource};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, RECT};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute};
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent};
use windows::Win32::UI::WindowsAndMessaging::{
    CHILDID_SELF, EVENT_OBJECT_CLOAKED, EVENT_OBJECT_CREATE, EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE,
    EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_REORDER, EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED,
    EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MOVESIZEEND,
    EVENT_SYSTEM_MOVESIZESTART, EnumChildWindows, EnumWindows, GA_ROOT, GW_HWNDPREV, GW_OWNER, GWL_EXSTYLE,
    GetAncestor, GetClassNameW, GetDesktopWindow, GetForegroundWindow, GetLayeredWindowAttributes, GetShellWindow,
    GetWindow, GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    LAYERED_WINDOW_ATTRIBUTES_FLAGS, LWA_ALPHA, OBJID_CLIENT, OBJID_WINDOW, WINEVENT_OUTOFCONTEXT,
    WINEVENT_SKIPOWNPROCESS, WS_EX_LAYERED, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
};
use windows::core::BOOL;

use crate::screens::{PxRect, ScreenMap};

/// Chrome's (and Edge's) top-level frame class.
pub const FRAME_CLASS: &str = "Chrome_WidgetWin_1";

/// The browser a process is, by its executable's name: `chrome` or `edge`; `None` for any other.
pub fn browser_for_exe(file_name_lower: &str) -> Option<&'static str> {
    match file_name_lower {
        "chrome.exe" => Some("chrome"),
        "msedge.exe" => Some("edge"),
        _ => None,
    }
}

/// One of a browser's windows.
#[derive(Clone, Debug, PartialEq)]
pub struct BrowserWindow {
    pub hwnd: isize,
    pub pid: u32,
    /// `chrome` or `edge`.
    pub browser: &'static str,
    /// The visible frame, in DIPs.
    pub bounds: Rect,
    /// GetWindowRect in DIPs: what `windows.get` reports, invisible borders included.
    pub outer: Rect,
    /// The visible frame, in physical pixels (where an overlay goes).
    pub px: PxRect,
    pub minimized: bool,
    pub cloaked: bool,
    /// Visible, not minimized, not cloaked.
    pub on_screen: bool,
    /// Its place among all top-level windows, front to back.
    pub order: usize,
}

/// What a window is, read once per enumeration.
pub(crate) struct Facts {
    pub(crate) hwnd: HWND,
    pub(crate) pid: u32,
    pub(crate) visible: bool,
    pub(crate) minimized: bool,
    pub(crate) cloaked: bool,
    pub(crate) ex_style: u32,
    pub(crate) owned: bool,
}

fn hwnd_value(h: HWND) -> isize {
    h.0 as isize
}

pub(crate) fn class_name(h: HWND) -> String {
    let mut buf = [0u16; 64];
    // SAFETY: `buf` is a live buffer of the length passed.
    let n = unsafe { GetClassNameW(h, &mut buf) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

pub(crate) fn facts(h: HWND) -> Facts {
    let mut pid = 0u32;
    let mut cloaked = 0u32;
    // SAFETY: plain reads of a window that may have gone since the enumeration: every call then fails or
    // returns 0/false, which is taken as "not visible".
    unsafe {
        GetWindowThreadProcessId(h, Some(&mut pid));
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut u32 as *mut _, size_of::<u32>() as u32);
        Facts {
            hwnd: h,
            pid,
            visible: IsWindowVisible(h).as_bool(),
            minimized: IsIconic(h).as_bool(),
            cloaked: cloaked != 0,
            ex_style: GetWindowLongPtrW(h, GWL_EXSTYLE) as u32,
            owned: GetWindow(h, GW_OWNER).is_ok_and(|o| !o.is_invalid()),
        }
    }
}

fn frame_px(h: HWND) -> Option<PxRect> {
    let mut r = RECT::default();
    // SAFETY: `r` is a RECT, the size passed.
    let dwm = unsafe {
        DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut RECT as *mut _, size_of::<RECT>() as u32)
    };
    // SAFETY: as above; GetWindowRect when DWM has no frame for it.
    if dwm.is_err() && unsafe { GetWindowRect(h, &mut r) }.is_err() {
        return None;
    }
    Some(PxRect::new(r.left, r.top, r.right, r.bottom))
}

fn outer_px(h: HWND) -> Option<PxRect> {
    let mut r = RECT::default();
    // SAFETY: `r` is an out-parameter.
    unsafe { GetWindowRect(h, &mut r) }.ok()?;
    Some(PxRect::new(r.left, r.top, r.right, r.bottom))
}

fn alpha(h: HWND, ex_style: u32) -> f64 {
    if ex_style & WS_EX_LAYERED.0 == 0 {
        return 1.0;
    }
    let mut a = 255u8;
    let mut flags = LAYERED_WINDOW_ATTRIBUTES_FLAGS(0);
    let mut key = COLORREF(0);
    // SAFETY: out-parameters; a layered window updated with UpdateLayeredWindow makes it fail (then 1.0).
    if unsafe { GetLayeredWindowAttributes(h, Some(&mut key), Some(&mut a), Some(&mut flags)) }.is_ok()
        && flags.0 & LWA_ALPHA.0 != 0
    {
        a as f64 / 255.0
    } else {
        1.0
    }
}

unsafe extern "system" fn collect(h: HWND, data: LPARAM) -> BOOL {
    // SAFETY: `data` is the `&mut Vec<HWND>` `top_level` passed, alive for the whole EnumWindows call.
    let out = unsafe { &mut *(data.0 as *mut Vec<HWND>) };
    out.push(h);
    BOOL(1)
}

/// Chromium's web page in a browser window: the render widget's own window (one per page shown; the largest is the
/// tab's, a side panel's smaller).
const RENDER_WIDGET_CLASS: &str = "Chrome_RenderWidgetHostHWND";

/// A browser window's top band (the covered route, docs/HOSTED-WINDOWS-CHROMIUM.md §4.4): pixels from its visible
/// frame's top to the top of its page (its largest visible render widget). None: no page read (not drawn yet, not a
/// Chromium window), or one not below the frame's top.
pub fn band(window: i64) -> Option<f64> {
    let h = HWND(window as isize as *mut _);
    let frame = frame_px(h)?;
    let mut children: Vec<HWND> = Vec::new();
    // SAFETY: the callback runs only during this call, with a pointer to `children`, which outlives it.
    let _ = unsafe { EnumChildWindows(Some(h), Some(collect), LPARAM(&mut children as *mut Vec<HWND> as isize)) };
    let page = children
        .into_iter()
        // SAFETY: a plain read of a window that may be gone (then not visible).
        .filter(|c| unsafe { IsWindowVisible(*c) }.as_bool() && class_name(*c) == RENDER_WIDGET_CLASS)
        .filter_map(|c| {
            let mut r = RECT::default();
            // SAFETY: an out-parameter.
            unsafe { GetWindowRect(c, &mut r) }.ok()?;
            Some(r)
        })
        .max_by_key(|r| i64::from(r.right - r.left) * i64::from(r.bottom - r.top))?;
    let band = page.top - frame.top;
    (band > 0 && page.bottom > page.top).then_some(f64::from(band))
}

/// Every top-level window, front to back.
pub(crate) fn top_level() -> Vec<HWND> {
    let mut out: Vec<HWND> = Vec::with_capacity(256);
    // SAFETY: the callback runs only during this call, with a pointer to `out`, which outlives it.
    let _ = unsafe { EnumWindows(Some(collect), LPARAM(&mut out as *mut Vec<HWND> as isize)) };
    out
}

/// The top-level windows a copy's new window may be (chromium.rs `bind`): every Chromium frame window (its class), with
/// its process's browser main process (`root`), its title (the mark is in it), whether it's owned or a tool window,
/// visible, its visible frame in pixels and its GetWindowRect in DIPs (a popup's evidence: `bind_popup`).
pub fn candidates(root: impl Fn(u32) -> u32) -> Vec<crate::chromium::Candidate> {
    let screens = ScreenMap::read();
    top_level()
        .into_iter()
        .filter(|h| class_name(*h) == crate::chromium::WINDOW_CLASS)
        .filter_map(|h| {
            let f = facts(h);
            let frame = frame_px(h)?;
            let mut buf = [0u16; 512];
            // SAFETY: `buf` is a live buffer of the length passed; another process's top-level window's title is
            // read by the system for us (WM_GETTEXT marshalled), cut to the buffer.
            let n = unsafe { windows::Win32::UI::WindowsAndMessaging::GetWindowTextW(h, &mut buf) };
            Some(crate::chromium::Candidate {
                hwnd: hwnd_value(h) as i64,
                root: root(f.pid),
                class: crate::chromium::WINDOW_CLASS.into(),
                title: String::from_utf16_lossy(&buf[..n.max(0) as usize]),
                owned: f.owned || f.ex_style & WS_EX_TOOLWINDOW.0 != 0,
                visible: f.visible && !f.cloaked,
                bounds: Rect::new(frame.left as f64, frame.top as f64, frame.width() as f64, frame.height() as f64),
                outer: screens.to_dip(&outer_px(h).unwrap_or(frame)),
            })
        })
        .collect()
}

/// The OS's windows, for the shell and the binder.
#[derive(Default)]
pub struct WinWindowSource {
    /// Each process's executable name (lowercase), read once per process. Pruned at each read.
    names: RefCell<HashMap<u32, String>>,
}

impl WinWindowSource {
    pub fn new() -> Self {
        Self::default()
    }

    fn exe_name(&self, pid: u32) -> String {
        if let Some(n) = self.names.borrow().get(&pid) {
            return n.clone();
        }
        let name = crate::process::image_path(pid).map(|p| crate::paths::file_name_lower(&p)).unwrap_or_default();
        self.names.borrow_mut().insert(pid, name.clone());
        name
    }

    fn prune(&self, seen: &HashSet<u32>) {
        self.names.borrow_mut().retain(|pid, _| seen.contains(pid));
    }

    fn is_frame(&self, f: &Facts) -> Option<&'static str> {
        let browser = browser_for_exe(&self.exe_name(f.pid))?;
        let frame = f.visible && !f.owned && f.ex_style & WS_EX_TOOLWINDOW.0 == 0 && class_name(f.hwnd) == FRAME_CLASS;
        frame.then_some(browser)
    }

    /// Every Chrome and Edge window, front to back.
    pub fn browser_windows(&self) -> Vec<BrowserWindow> {
        let screens = ScreenMap::read();
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for (order, h) in top_level().into_iter().enumerate() {
            let f = facts(h);
            seen.insert(f.pid);
            let Some(browser) = self.is_frame(&f) else { continue };
            let Some(px) = frame_px(h) else { continue };
            let outer = outer_px(h).unwrap_or(px);
            out.push(BrowserWindow {
                hwnd: hwnd_value(h),
                pid: f.pid,
                browser,
                bounds: screens.to_dip(&px),
                outer: screens.to_dip(&outer),
                px,
                minimized: f.minimized,
                cloaked: f.cloaked,
                on_screen: f.visible && !f.minimized && !f.cloaked,
                order,
            });
        }
        self.prune(&seen);
        out
    }

    /// The processes that have a browser window now.
    pub fn browser_pids(&self) -> HashSet<u32> {
        self.browser_windows().into_iter().map(|w| w.pid).collect()
    }

    /// The window in front (it has the keyboard) and its process.
    pub fn foreground() -> Option<(isize, u32)> {
        // SAFETY: no arguments; a null window when none is in front.
        let h = unsafe { GetForegroundWindow() };
        if h.is_invalid() {
            return None;
        }
        let mut pid = 0;
        // SAFETY: an out-parameter for a window that exists or just went (pid 0 then).
        unsafe { GetWindowThreadProcessId(h, Some(&mut pid)) };
        Some((hwnd_value(h), pid))
    }

    pub(crate) fn server_window(screens: &ScreenMap, f: &Facts, order: usize) -> Option<ServerWindow> {
        let px = frame_px(f.hwnd)?;
        let mut w = ServerWindow::new(hwnd_value(f.hwnd) as i64, f.pid, screens.to_dip(&px));
        w.layer = i32::from(f.ex_style & WS_EX_TOPMOST.0 != 0);
        w.on_screen = f.visible && !f.minimized && !f.cloaked;
        w.alpha = alpha(f.hwnd, f.ex_style);
        w.order = order;
        Some(w)
    }

    /// Whether a window of another process could be over a browser window: on screen, not the desktop, not empty.
    fn counts_on_screen(f: &Facts, desktop: HWND) -> bool {
        if !f.visible || f.minimized || f.cloaked || f.hwnd == desktop {
            return false;
        }
        let class = class_name(f.hwnd);
        class != "Progman" && class != "WorkerW"
    }
}

impl WindowSource for WinWindowSource {
    /// The windows of `pids` (a browser's: its frames only; any other's, Margin's own included: its visible
    /// windows), plus every on-screen window of other processes, front to back. Never `None` on Windows:
    /// EnumWindows always gives a list.
    fn read(&self, pids: &HashSet<u32>) -> Option<Vec<ServerWindow>> {
        let screens = ScreenMap::read();
        // SAFETY: no arguments.
        let desktop = unsafe { GetShellWindow() };
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for (order, h) in top_level().into_iter().enumerate() {
            let f = facts(h);
            seen.insert(f.pid);
            let take = if pids.contains(&f.pid) {
                if browser_for_exe(&self.exe_name(f.pid)).is_some() { self.is_frame(&f).is_some() } else { f.visible }
            } else {
                Self::counts_on_screen(&f, desktop)
            };
            if take && let Some(w) = Self::server_window(&screens, &f, order) {
                out.push(w);
            }
        }
        self.prune(&seen);
        Some(out)
    }

    /// The on-screen windows in front of `window`, front to back (walking the z-order up from it).
    fn above(&self, window: i64) -> Option<Vec<ServerWindow>> {
        let screens = ScreenMap::read();
        // SAFETY: no arguments.
        let desktop = unsafe { GetShellWindow() };
        let mut h = HWND(window as isize as *mut _);
        let mut up = Vec::new();
        for _ in 0..4096 {
            // SAFETY: GetWindow on a window that may have gone fails: the walk ends there.
            match unsafe { GetWindow(h, GW_HWNDPREV) } {
                Ok(prev) if !prev.is_invalid() => {
                    up.push(prev);
                    h = prev;
                }
                _ => break,
            }
        }
        // `up` runs nearest first; front to back is the other way.
        let out = up
            .into_iter()
            .rev()
            .enumerate()
            .filter_map(|(i, h)| {
                let f = facts(h);
                if !Self::counts_on_screen(&f, desktop) {
                    return None;
                }
                Self::server_window(&screens, &f, i)
            })
            .collect::<Vec<_>>();
        Some(out)
    }
}

// The events.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowEventKind {
    Foreground,
    Moved,
    Created,
    Destroyed,
    Shown,
    Hidden,
    MinimizeStart,
    MinimizeEnd,
    MoveSizeStart,
    MoveSizeEnd,
    Cloaked,
    Uncloaked,
    /// The top-level windows' order changed by a watched process (its window raised or lowered); no window of its own.
    Reordered,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WindowEvent {
    pub kind: WindowEventKind,
    pub hwnd: isize,
    pub pid: u32,
}

fn kind_of(event: u32) -> Option<WindowEventKind> {
    use WindowEventKind::*;
    Some(match event {
        EVENT_SYSTEM_FOREGROUND => Foreground,
        EVENT_OBJECT_LOCATIONCHANGE => Moved,
        EVENT_OBJECT_CREATE => Created,
        EVENT_OBJECT_DESTROY => Destroyed,
        EVENT_OBJECT_SHOW => Shown,
        EVENT_OBJECT_HIDE => Hidden,
        EVENT_SYSTEM_MINIMIZESTART => MinimizeStart,
        EVENT_SYSTEM_MINIMIZEEND => MinimizeEnd,
        EVENT_SYSTEM_MOVESIZESTART => MoveSizeStart,
        EVENT_SYSTEM_MOVESIZEEND => MoveSizeEnd,
        EVENT_OBJECT_CLOAKED => Cloaked,
        EVENT_OBJECT_UNCLOAKED => Uncloaked,
        _ => return None,
    })
}

/// Which of the hooks' events are heard, from their numbers: a top-level window's own (OBJID_WINDOW, CHILDID_SELF), and
/// the top-level windows' order changed (EVENT_OBJECT_REORDER on the desktop's client, from a watched process: a click
/// into a host that has the keyboard already raises it with no foreground change, and no other event says so).
fn heard(event: u32, id_object: i32, id_child: i32) -> Option<WindowEventKind> {
    if event == EVENT_OBJECT_REORDER {
        return (id_object == OBJID_CLIENT.0 && id_child == CHILDID_SELF as i32).then_some(WindowEventKind::Reordered);
    }
    if id_object != OBJID_WINDOW.0 || id_child != CHILDID_SELF as i32 {
        return None;
    }
    kind_of(event)
}

struct Hooks {
    sink: Box<dyn FnMut(WindowEvent)>,
}

thread_local! {
    // The one WindowEvents' state on the UI thread (the hooks' callbacks come on the thread that set them).
    static HOOKS: RefCell<Option<Hooks>> = const { RefCell::new(None) };
    // The watched pids, apart from the sink: `watch` called from inside the sink (a window adopted on its event)
    // changes them while HOOKS is borrowed for that call.
    static WATCHED: RefCell<HashSet<u32>> = RefCell::new(HashSet::new());
}

unsafe extern "system" fn on_event(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    id_child: i32,
    _thread: u32,
    _time: u32,
) {
    let Some(kind) = heard(event, id_object, id_child) else { return };
    if hwnd.is_invalid() {
        return;
    }
    if kind == WindowEventKind::Reordered {
        // The desktop's children (the top-level windows), reordered by a watched process: only the per-process hooks
        // carry this event, so it's that process's; no window of its own to name (pid 0: past the watched-pid filter).
        // SAFETY: a plain read.
        if hwnd == unsafe { GetDesktopWindow() } {
            dispatch(WindowEvent { kind, hwnd: 0, pid: 0 });
        }
        return;
    }
    // SAFETY: plain reads of a window that may be gone (then 0s, and the event is dropped below).
    let (top, pid) = unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        (GetAncestor(hwnd, GA_ROOT), pid)
    };
    // Child windows' events (Chrome's render widgets move with their frame) say nothing new.
    if kind != WindowEventKind::Destroyed && top != hwnd {
        return;
    }
    dispatch(WindowEvent { kind, hwnd: hwnd_value(hwnd), pid });
}

/// A top-level window's event to the sink: foreground changes from every process, the rest from the watched pids.
fn dispatch(e: WindowEvent) {
    let WindowEvent { kind, pid, .. } = e;
    if kind != WindowEventKind::Foreground && pid != 0 && !WATCHED.with(|w| w.borrow().contains(&pid)) {
        return;
    }
    HOOKS.with(|h| {
        // Busy: the sink itself is running (it pumped messages). The event is dropped; the next one, or the
        // shell's own polling, catches up.
        let Ok(mut h) = h.try_borrow_mut() else { return };
        let Some(h) = h.as_mut() else { return };
        (h.sink)(e);
    });
}

/// The hooks; dropping it unhooks them. One at a time per thread (a second `start` replaces the first's sink).
pub struct WindowEvents {
    global: Vec<HWINEVENTHOOK>,
    per_pid: HashMap<u32, Vec<HWINEVENTHOOK>>,
}

fn hook(min: u32, max: u32, pid: u32) -> Option<HWINEVENTHOOK> {
    // SAFETY: out-of-context: no module; `on_event` is a plain function that lives as long as the process.
    let h = unsafe {
        SetWinEventHook(min, max, None, Some(on_event), pid, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS)
    };
    (!h.is_invalid()).then_some(h)
}

fn unhook(h: HWINEVENTHOOK) {
    // SAFETY: a hook this module set and hasn't unhooked.
    let _ = unsafe { UnhookWinEvent(h) };
}

impl WindowEvents {
    /// Hooks foreground changes and the move/size and minimize events of every process (the latter filtered
    /// to the watched pids). Call on the UI thread; `sink` runs there.
    pub fn start(sink: impl FnMut(WindowEvent) + 'static) -> Result<Self, String> {
        HOOKS.with(|h| *h.borrow_mut() = Some(Hooks { sink: Box::new(sink) }));
        WATCHED.with(|w| w.borrow_mut().clear());
        let global: Vec<HWINEVENTHOOK> = [
            (EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND),
            (EVENT_SYSTEM_MOVESIZESTART, EVENT_SYSTEM_MOVESIZEEND),
            (EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND),
        ]
        .into_iter()
        .filter_map(|(a, b)| hook(a, b, 0))
        .collect();
        if global.is_empty() {
            HOOKS.with(|h| *h.borrow_mut() = None);
            return Err("no window event hook could be set".into());
        }
        Ok(Self { global, per_pid: HashMap::new() })
    }

    /// The browsers' processes to hear object events of (created, gone, shown, hidden, moved, cloaked):
    /// hooks for new pids, none kept for pids no longer given.
    pub fn watch(&mut self, pids: &HashSet<u32>) {
        self.per_pid.retain(|pid, hooks| {
            let keep = pids.contains(pid);
            if !keep {
                hooks.drain(..).for_each(unhook);
            }
            keep
        });
        for &pid in pids {
            if pid == 0 || self.per_pid.contains_key(&pid) {
                continue;
            }
            let hooks: Vec<HWINEVENTHOOK> =
                [(EVENT_OBJECT_CREATE, EVENT_OBJECT_LOCATIONCHANGE), (EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED)]
                    .into_iter()
                    .filter_map(|(a, b)| hook(a, b, pid))
                    .collect();
            self.per_pid.insert(pid, hooks);
        }
        WATCHED.with(|w| *w.borrow_mut() = pids.clone());
    }
}

impl Drop for WindowEvents {
    fn drop(&mut self) {
        self.global.drain(..).for_each(unhook);
        for (_, hooks) in self.per_pid.drain() {
            hooks.into_iter().for_each(unhook);
        }
        // (`try_with`: dropped by the thread's own teardown, when a sink holds its WindowEvents, the locals may be
        // gone already.)
        let _ = HOOKS.try_with(|h| {
            if let Ok(mut h) = h.try_borrow_mut() {
                *h = None;
            }
        });
        let _ = WATCHED.try_with(|w| {
            if let Ok(mut w) = w.try_borrow_mut() {
                w.clear();
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;
    use std::rc::Rc;

    use super::*;

    #[test]
    fn a_reorder_of_the_top_level_windows_is_heard_and_a_windows_own_events_as_before() {
        use windows::Win32::UI::WindowsAndMessaging::{EVENT_OBJECT_REORDER, OBJID_CLIENT};
        assert_eq!(heard(EVENT_OBJECT_REORDER, OBJID_CLIENT.0, 0), Some(WindowEventKind::Reordered));
        assert_eq!(heard(EVENT_OBJECT_REORDER, OBJID_WINDOW.0, 0), None, "a window's own children reordered");
        assert_eq!(heard(EVENT_OBJECT_SHOW, OBJID_WINDOW.0, 0), Some(WindowEventKind::Shown));
        assert_eq!(heard(EVENT_OBJECT_SHOW, OBJID_CLIENT.0, 0), None, "not a window itself");
        assert_eq!(heard(EVENT_OBJECT_SHOW, OBJID_WINDOW.0, 3), None, "a child element");
    }

    #[test]
    fn a_pid_watched_from_the_sink_has_its_next_events_heard() {
        // The host check adopts a window from inside the sink and watches its process there: the watch must hold.
        let events: Rc<RefCell<Option<WindowEvents>>> = Rc::new(RefCell::new(None));
        let seen: Rc<RefCell<Vec<WindowEvent>>> = Rc::new(RefCell::new(Vec::new()));
        let (e2, s2) = (events.clone(), seen.clone());
        let started = WindowEvents::start(move |e| {
            s2.borrow_mut().push(e);
            if e.kind == WindowEventKind::Foreground
                && let Some(ev) = e2.borrow_mut().as_mut()
            {
                ev.watch(&[e.pid].into());
            }
        })
        .expect("hooks");
        *events.borrow_mut() = Some(started);
        let pid = 0x7ff0_0001;
        dispatch(WindowEvent { kind: WindowEventKind::Foreground, hwnd: 1, pid });
        dispatch(WindowEvent { kind: WindowEventKind::Shown, hwnd: 1, pid });
        dispatch(WindowEvent { kind: WindowEventKind::Shown, hwnd: 2, pid: pid + 1 });
        events.borrow_mut().take();
        let kinds: Vec<(WindowEventKind, u32)> = seen.borrow().iter().map(|e| (e.kind, e.pid)).collect();
        assert_eq!(
            kinds,
            [(WindowEventKind::Foreground, pid), (WindowEventKind::Shown, pid)],
            "the shown event of the pid watched heard; an unwatched pid's left out"
        );
    }
}
