//! Margin's own window on Windows (docs/HOSTED-WINDOWS-CHROMIUM.md §4.1, §4.2): a top-level app window (its taskbar
//! button, its Alt+Tab entry) whose client area is the whole window, the theme drawing its frame. Windows only.
//!
//! - **The frame:** `WM_NCCALCSIZE` gives the client the whole window (maximized: less the frame Windows lets overhang
//!   the monitor), DWM keeps the shadow and snap (`DwmExtendFrameIntoClientArea`, a 1 px margin). `WM_NCHITTEST` is
//!   hole.rs `chrome_hit` over the theme's drag regions and window controls (the page's `chrome` op): Windows itself then
//!   drags, resizes, minimizes, maximizes (Windows 11's snap layouts on the maximize button) and closes it.
//! - **The holes:** the windows Margin hosts lie under this one at their rects; each rect is cut from this window's
//!   region (hole.rs `region`), so a click there reaches the hosted window, natively. The page draws nothing there.
//! - **Content:** with `web`, the web view's DirectComposition visual (`WS_EX_NOREDIRECTIONBITMAP`: its transparent
//!   pixels show the hosted windows through); the mouse handed to it as the overlays do (overlay.rs `mouse`). Without
//!   (`--host-check`), a plain colour painted by GDI.
//! - **The keyboard:** while a window is hosted in it, a click never takes the keyboard from that window
//!   (`MA_NOACTIVATE`); a field of the page takes it (`take_keyboard`, as an overlay's). With nothing hosted it activates
//!   as any window.
//! - **What it tells the shell** (`AppEvent`): its size and state, a move, the start and end of a move or resize loop,
//!   its monitor's scale, activation, and a close asked (the shell gives every host back, then destroys it).

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmExtendFrameIntoClientArea, DwmSetWindowAttribute,
};
use windows::Win32::Graphics::Gdi::{
    BeginPaint, ClientToScreen, CombineRgn, CreateRectRgn, CreateSolidBrush, DeleteObject, EndPaint, FillRect,
    GetMonitorInfoW, HGDIOBJ, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow, PAINTSTRUCT, RGN_OR,
    ScreenToClient, SetWindowRgn, ValidateRect,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Controls::MARGINS;
use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
use windows::Win32::UI::WindowsAndMessaging::{
    CS_DBLCLKS, CW_USEDEFAULT, CreateWindowExW, DefWindowProcW, DestroyWindow, GWLP_USERDATA, GetClientRect,
    GetCursorPos, GetForegroundWindow, GetWindowLongPtrW, GetWindowRect, HCURSOR, HTBOTTOM, HTBOTTOMLEFT,
    HTBOTTOMRIGHT, HTCAPTION, HTCLIENT, HTCLOSE, HTLEFT, HTMAXBUTTON, HTMINBUTTON, HTRIGHT, HTTOP, HTTOPLEFT,
    HTTOPRIGHT, IDC_ARROW, IsZoomed, LoadCursorW, MA_NOACTIVATE, NCCALCSIZE_PARAMS, PostMessageW, RegisterClassExW,
    SC_CLOSE, SC_MAXIMIZE, SC_MINIMIZE, SC_RESTORE, SIZE_MAXIMIZED, SIZE_MINIMIZED, SM_CXPADDEDBORDER, SM_CXSIZEFRAME,
    SM_CYSIZEFRAME, SW_MAXIMIZE, SW_MINIMIZE, SW_RESTORE, SW_SHOW, SWP_NOACTIVATE, SWP_NOZORDER, SetCursor,
    SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, ShowWindow, WM_ACTIVATE, WM_APP, WM_CAPTURECHANGED, WM_CLOSE,
    WM_DPICHANGED, WM_ENTERSIZEMOVE, WM_ERASEBKGND, WM_EXITSIZEMOVE, WM_LBUTTONDBLCLK, WM_LBUTTONDOWN, WM_LBUTTONUP,
    WM_MBUTTONDBLCLK, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MOUSEACTIVATE, WM_MOUSEHWHEEL, WM_MOUSEMOVE, WM_MOUSEWHEEL,
    WM_MOVE, WM_NCACTIVATE, WM_NCCALCSIZE, WM_NCDESTROY, WM_NCHITTEST, WM_NCMOUSEMOVE, WM_NCPAINT, WM_PAINT,
    WM_RBUTTONDBLCLK, WM_RBUTTONDOWN, WM_RBUTTONUP, WM_SETCURSOR, WM_SETFOCUS, WM_SIZE, WM_SYSCOMMAND,
    WM_XBUTTONDBLCLK, WM_XBUTTONDOWN, WM_XBUTTONUP, WNDCLASSEXW, WS_EX_APPWINDOW, WS_EX_NOREDIRECTIONBITMAP,
    WS_OVERLAPPEDWINDOW,
};
use windows::core::{HSTRING, w};

use crate::hole::{
    ButtonCommand, Chrome, FrameMouse, Hit, button_command, chrome_hit, control_at, frame_hit, frame_mouse_over,
};
use crate::overlay::{MouseInput, MouseSink, Pointer, WM_MOUSELEAVE, mouse};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    ReleaseCapture, SetCapture, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT, TrackMouseEvent,
};
use windows::Win32::UI::WindowsAndMessaging::{KillTimer, SetTimer, WM_TIMER, WindowFromPoint};

/// WM_NCMOUSELEAVE (winuser.h; not in the windows crate's WindowsAndMessaging).
const WM_NCMOUSELEAVE: u32 = 0x02A2;
/// The timer of a watch (another window over the theme's window controls: hole.rs `FrameMouse::Watch`), its period, and
/// its looks at most (a minute).
const WATCH_TIMER: usize = 1;
const WATCH_MS: u32 = 100;
const WATCH_CAP: u32 = 600;
use crate::screens::PxRect;
use crate::win::error_text;

/// How the window is shown.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Shown {
    Normal,
    Minimized,
    Maximized,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum AppEvent {
    /// Its client size (physical pixels) and how it's shown.
    Resized {
        width: i32,
        height: i32,
        shown: Shown,
    },
    Moved,
    /// A move or resize loop began or ended (the person dragging its frame).
    MoveLoop {
        on: bool,
    },
    /// Its monitor's scale (DPI ÷ 96) changed: Windows' suggested rect taken.
    Scale {
        scale: f64,
    },
    Activated {
        on: bool,
    },
    /// Closed by the person (its close button, Alt+F4): the shell gives every host back, then `destroy`s it.
    CloseAsked,
    /// The keyboard came to the window itself (`WM_SETFOCUS`: an activation, a click): the shell moves it on to its
    /// web view (WebView2's way when it's hosted as a visual), as a Mac window's web view is its first responder.
    Focused,
}

type Listener = RefCell<Option<Box<dyn FnMut(AppEvent)>>>;

#[derive(Default)]
struct State {
    pointer: Pointer,
    listener: Listener,
    chrome: RefCell<Chrome>,
    /// The hosted window a press leaves the keyboard with (`set_keys_stay`).
    keys_stay_with: Cell<Option<isize>>,
    /// The theme's window control pressed, until it's let go.
    pressed: Cell<Option<Hit>>,
    /// Its frame's leave asked for (`TrackMouseEvent`'s non-client leave), until it comes.
    frame_tracking: Cell<bool>,
    /// The looks of a watch so far (hole.rs `FrameMouse::Watch`).
    watch_ticks: Cell<u32>,
    /// The resize border's width (pixels at its scale), none while full screen.
    full_screen: Cell<bool>,
    /// Its place before full screen, put back as it leaves it.
    placement: RefCell<Option<windows::Win32::UI::WindowsAndMessaging::WINDOWPLACEMENT>>,
    /// GDI's colour for a window without a web view (`--host-check`).
    paint: Cell<Option<COLORREF>>,
}

pub struct AppWindow {
    hwnd: HWND,
    state: Rc<State>,
}

const CLASS: windows::core::PCWSTR = w!("MarginAppWindow");
/// Its own message: the keyboard given back to the host after a press (WM_MOUSEACTIVATE).
const HAND_BACK: u32 = WM_APP + 1;

fn register_class() -> Result<windows::Win32::Foundation::HINSTANCE, String> {
    // SAFETY: a static class name and this module's procedure; a second registration fails harmlessly.
    unsafe {
        let instance = GetModuleHandleW(None).map_err(error_text)?;
        let class = WNDCLASSEXW {
            cbSize: size_of::<WNDCLASSEXW>() as u32,
            style: CS_DBLCLKS,
            lpfnWndProc: Some(proc_),
            hInstance: instance.into(),
            lpszClassName: CLASS,
            ..Default::default()
        };
        RegisterClassExW(&class);
        Ok(instance.into())
    }
}

impl AppWindow {
    /// Margin's window, hidden until `show`: `width` × `height` points, centred on its monitor's work area (no
    /// larger). `web`: its content a web view's visual; else `paint`ed plainly.
    pub fn create(title: &str, web: bool, width: f64, height: f64) -> Result<Self, String> {
        let instance = register_class()?;
        let ex = if web { WS_EX_APPWINDOW | WS_EX_NOREDIRECTIONBITMAP } else { WS_EX_APPWINDOW };
        // SAFETY: the class is registered above; a top-level window of this thread, hidden.
        let hwnd = unsafe {
            CreateWindowExW(
                ex,
                CLASS,
                &HSTRING::from(title),
                WS_OVERLAPPEDWINDOW,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                // (Placed below once its monitor's scale is known.)
                width as i32,
                height as i32,
                None,
                None,
                Some(instance),
                None,
            )
            .map_err(error_text)?
        };
        let state = Rc::new(State::default());
        // SAFETY: USERDATA holds one strong count, taken back in WM_NCDESTROY (as msgwin.rs and overlay.rs).
        unsafe { SetWindowLongPtrW(hwnd, GWLP_USERDATA, Rc::into_raw(state.clone()) as isize) };
        // SAFETY: a system cursor; shared, never destroyed.
        state.pointer.cursor.set(unsafe { LoadCursorW(None, IDC_ARROW) }.ok());
        // The shadow and snap: DWM's frame extended 1 px into the client (the theme draws the rest).
        let margins = MARGINS { cxLeftWidth: 0, cxRightWidth: 0, cyTopHeight: 1, cyBottomHeight: 0 };
        // SAFETY: our window; a MARGINS read for the call.
        if let Err(e) = unsafe { DwmExtendFrameIntoClientArea(hwnd, &margins) } {
            crate::log::note(format!("app window: DWM's frame not extended ({})", error_text(e)));
        }
        // Windows 11's rounded corners and border, asked for: DWM doesn't round a window with a region (the hole) by
        // default (docs/windows/FRAME-RESEARCH.md). Windows 10 has no such attribute: square, as its every window.
        let round = DWMWCP_ROUND;
        // SAFETY: our window; a DWM_WINDOW_CORNER_PREFERENCE read for the call.
        if let Err(e) = unsafe {
            DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &round as *const _ as *const core::ffi::c_void,
                size_of_val(&round) as u32,
            )
        } {
            crate::log::note(format!("app window: no rounded corners ({})", error_text(e)));
        }
        let window = Self { hwnd, state };
        // Its size in points on the monitor Windows put it on (CreateWindowExW's size is physical pixels), centred
        // in that monitor's work area; the frame recalculated now that WM_NCCALCSIZE gives the client the whole
        // window.
        let at = crate::hole::first_place(width, height, window.scale(), window.work_area());
        // SAFETY: our window, hidden; no z-order change.
        let _ = unsafe {
            SetWindowPos(
                hwnd,
                None,
                at.left,
                at.top,
                at.width(),
                at.height(),
                windows::Win32::UI::WindowsAndMessaging::SWP_FRAMECHANGED | SWP_NOZORDER | SWP_NOACTIVATE,
            )
        };
        Ok(window)
    }

    pub fn hwnd(&self) -> HWND {
        self.hwnd
    }

    pub fn show(&self) {
        // SAFETY: our window.
        let _ = unsafe { ShowWindow(self.hwnd, SW_SHOW) };
    }
    pub fn minimize(&self) {
        // SAFETY: our window.
        let _ = unsafe { ShowWindow(self.hwnd, SW_MINIMIZE) };
    }
    pub fn maximize(&self) {
        // SAFETY: our window.
        let _ = unsafe { ShowWindow(self.hwnd, SW_MAXIMIZE) };
    }
    /// Shown (or restored, when minimized) and brought to the front: Margin opened again by the person.
    pub fn bring_forward(&self) {
        // SAFETY: our window; IsIconic only reads it; the foreground asked for (allowed: the launch that asked for this
        // called AllowSetForegroundWindow).
        unsafe {
            let minimized = windows::Win32::UI::WindowsAndMessaging::IsIconic(self.hwnd).as_bool();
            let _ = ShowWindow(self.hwnd, if minimized { SW_RESTORE } else { SW_SHOW });
            let _ = SetForegroundWindow(self.hwnd);
        }
    }

    pub fn set_listener(&self, f: impl FnMut(AppEvent) + 'static) {
        *self.state.listener.borrow_mut() = Some(Box::new(f));
    }
    pub fn set_mouse_sink(&self, sink: Box<dyn MouseSink>) {
        *self.state.pointer.sink.borrow_mut() = Some(sink);
    }
    pub fn set_cursor(&self, cursor: HCURSOR) {
        self.state.pointer.cursor.set(Some(cursor));
        if self.state.pointer.tracking.get() {
            // SAFETY: a cursor handle the web view gave.
            unsafe { SetCursor(Some(cursor)) };
        }
    }
    /// The theme's drag regions and window controls (the page's `chrome` op), client pixels.
    pub fn set_chrome(&self, chrome: Chrome) {
        *self.state.chrome.borrow_mut() = chrome;
    }
    /// The hosted window a press on Margin's UI leaves the keyboard with (margin-core's `page::press::keys_stay` said
    /// so), or None: a press then takes it as any window's.
    pub fn set_keys_stay(&self, with: Option<isize>) {
        self.state.keys_stay_with.set(with);
    }
    /// A plain colour for a window without a web view.
    pub fn set_paint(&self, rgb: (u8, u8, u8)) {
        self.state.paint.set(Some(COLORREF(rgb.0 as u32 | (rgb.1 as u32) << 8 | (rgb.2 as u32) << 16)));
    }

    /// The holes as margin-core's page gives them (its `holes()` with each one's corners, client pixels): cut from its
    /// region, each one's rounded corners kept as Margin's, and what the theme draws over them (`fills`, client pixels)
    /// Margin's again; no holes: no region at all.
    pub fn set_hole_pieces(&self, pieces: &[(PxRect, [i32; 4])], fills: &[PxRect]) -> bool {
        if pieces.is_empty() {
            // SAFETY: our window; no region (the whole window).
            return unsafe { SetWindowRgn(self.hwnd, None, true) } != 0;
        }
        let (w, h) = self.client_size();
        let (cx, cy) = self.client_origin();
        let mut at = RECT::default();
        // SAFETY: our window; an out-parameter.
        let _ = unsafe { GetWindowRect(self.hwnd, &mut at) };
        let parts = crate::hole::window_region_with(
            PxRect::new(at.left, at.top, at.right, at.bottom),
            PxRect::new(cx, cy, cx + w, cy + h),
            pieces,
            fills,
        );
        // SAFETY (the block): a region made from rectangles, owned by the system once SetWindowRgn takes it; the
        // pieces combined into it are deleted here.
        unsafe {
            let all = CreateRectRgn(0, 0, 0, 0);
            if all.is_invalid() {
                return false;
            }
            for p in &parts {
                let piece = CreateRectRgn(p.left, p.top, p.right, p.bottom);
                if piece.is_invalid() {
                    continue;
                }
                CombineRgn(Some(all), Some(all), Some(piece), RGN_OR);
                let _ = DeleteObject(HGDIOBJ(piece.0));
            }
            if SetWindowRgn(self.hwnd, Some(all), true) == 0 {
                let _ = DeleteObject(HGDIOBJ(all.0));
                return false;
            }
        }
        true
    }

    pub fn client_size(&self) -> (i32, i32) {
        let mut r = RECT::default();
        // SAFETY: our window; an out-parameter.
        let _ = unsafe { GetClientRect(self.hwnd, &mut r) };
        (r.right - r.left, r.bottom - r.top)
    }

    /// Its client area's top left on the screen (physical pixels).
    pub fn client_origin(&self) -> (i32, i32) {
        let mut p = POINT { x: 0, y: 0 };
        // SAFETY: our window; an in/out POINT.
        let _ = unsafe { ClientToScreen(self.hwnd, &mut p) };
        (p.x, p.y)
    }

    /// Its monitor's scale (DPI ÷ 96).
    pub fn scale(&self) -> f64 {
        // SAFETY: our window.
        let dpi = unsafe { GetDpiForWindow(self.hwnd) };
        if dpi == 0 { 1.0 } else { dpi as f64 / 96.0 }
    }

    /// The work area of its monitor (physical pixels): where a hosted window at its minimum stays.
    pub fn work_area(&self) -> PxRect {
        // SAFETY: our window; MONITORINFO with its size set, as the call asks.
        unsafe {
            let m = MonitorFromWindow(self.hwnd, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
            if GetMonitorInfoW(m, &mut info).as_bool() {
                let r = info.rcWork;
                PxRect::new(r.left, r.top, r.right, r.bottom)
            } else {
                PxRect::default()
            }
        }
    }

    /// The keyboard to it (a field of the page has the focus): allowed while Margin had the last input.
    pub fn take_keyboard(&self) -> bool {
        // SAFETY: our window.
        unsafe { SetForegroundWindow(self.hwnd) }.as_bool()
    }

    /// The keyboard to it right after a key of Margin's own that another app's window had the input of (a hosted app
    /// in front): an input of Margin's own first (a mouse move of nothing), so it has the last input, then the
    /// foreground asked again.
    pub fn take_keyboard_after_key(&self) -> bool {
        use windows::Win32::UI::Input::KeyboardAndMouse::{INPUT, INPUT_MOUSE, SendInput};
        let nothing = INPUT { r#type: INPUT_MOUSE, ..Default::default() };
        // SAFETY: one input of its own size; our window.
        unsafe {
            SendInput(&[nothing], size_of::<INPUT>() as i32);
            SetForegroundWindow(self.hwnd)
        }
        .as_bool()
    }

    /// Its close asked as its close button asks it (`AppEvent::CloseAsked`), in the message loop's own turn.
    pub fn ask_close(&self) {
        // SAFETY: posting to our own window.
        let _ = unsafe { PostMessageW(Some(self.hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)) };
    }

    /// Whether it's full screen (`toggle_full_screen`).
    pub fn full_screen(&self) -> bool {
        self.state.full_screen.get()
    }

    /// Full screen over its monitor, its taskbar too (its place before kept; its client is its whole window, so no
    /// frame shows), or back to that place. Whether it's full screen now.
    pub fn toggle_full_screen(&self) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::{
            GetWindowPlacement, HWND_TOP, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
            SetWindowPlacement, SetWindowPos, WINDOWPLACEMENT,
        };
        // SAFETY: our window on its thread; out-parameters of their sizes.
        unsafe {
            if self.state.full_screen.get() {
                self.state.full_screen.set(false);
                if let Some(p) = self.state.placement.borrow_mut().take() {
                    let _ = SetWindowPlacement(self.hwnd, &p);
                }
                let flags = SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
                let _ = SetWindowPos(self.hwnd, None, 0, 0, 0, 0, flags);
                return false;
            }
            let mut p = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
            let mut mi = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
            let monitor = MonitorFromWindow(self.hwnd, MONITOR_DEFAULTTONEAREST);
            if GetWindowPlacement(self.hwnd, &mut p).is_err() || !GetMonitorInfoW(monitor, &mut mi).as_bool() {
                return false;
            }
            *self.state.placement.borrow_mut() = Some(p);
            if IsZoomed(self.hwnd).as_bool() {
                let _ = ShowWindow(self.hwnd, SW_RESTORE);
            }
            self.state.full_screen.set(true);
            let r = mi.rcMonitor;
            let _ = SetWindowPos(
                self.hwnd,
                Some(HWND_TOP),
                r.left,
                r.top,
                r.right - r.left,
                r.bottom - r.top,
                SWP_FRAMECHANGED,
            );
            true
        }
    }

    pub fn destroy(&self) {
        // SAFETY: our window, on its thread.
        let _ = unsafe { DestroyWindow(self.hwnd) };
    }
}

impl Drop for AppWindow {
    fn drop(&mut self) {
        self.destroy();
    }
}

fn tell(state: &State, e: AppEvent) {
    if let Ok(mut l) = state.listener.try_borrow_mut()
        && let Some(f) = l.as_mut()
    {
        f(e);
    }
}

fn lo(l: isize) -> i32 {
    (l & 0xFFFF) as u16 as i16 as i32
}
fn hi(l: isize) -> i32 {
    ((l >> 16) & 0xFFFF) as u16 as i16 as i32
}

fn hit_code(h: Hit) -> u32 {
    match h {
        Hit::Client => HTCLIENT,
        Hit::Caption => HTCAPTION,
        Hit::Minimize => HTMINBUTTON,
        Hit::Maximize => HTMAXBUTTON,
        Hit::Close => HTCLOSE,
        Hit::Left => HTLEFT,
        Hit::Right => HTRIGHT,
        Hit::Top => HTTOP,
        Hit::Bottom => HTBOTTOM,
        Hit::TopLeft => HTTOPLEFT,
        Hit::TopRight => HTTOPRIGHT,
        Hit::BottomLeft => HTBOTTOMLEFT,
        Hit::BottomRight => HTBOTTOMRIGHT,
    }
}

/// What a point of its client (client pixels) is: the resize edges (none maximized or full screen), the theme's window
/// controls and drag regions (hole.rs `chrome_hit`).
fn hit_at(hwnd: HWND, state: &State, p: POINT, dpi: u32) -> Hit {
    let mut r = RECT::default();
    // SAFETY: our window; an out-parameter.
    let _ = unsafe { GetClientRect(hwnd, &mut r) };
    // SAFETY: our window.
    let zoomed = unsafe { IsZoomed(hwnd) }.as_bool();
    let border = (8.0 * dpi as f64 / 96.0).round() as i32;
    let sizable = !zoomed && !state.full_screen.get();
    chrome_hit(p.x, p.y, r.right, r.bottom, border, sizable, &state.chrome.borrow())
}

/// A frame's move (`at`: its point on the screen), or a leave of the client or the frame (None: the pointer read now),
/// told to the web view as hole.rs `frame_mouse` says: a move where the pointer is while it's over this window, else a
/// leave.
fn to_page(hwnd: HWND, state: &State, at: Option<POINT>) {
    let mut p = at.unwrap_or_default();
    // SAFETY: an out-parameter.
    if at.is_none() && unsafe { GetCursorPos(&mut p) }.is_err() {
        return;
    }
    // SAFETY: plain reads; our window.
    let on_window = at.is_some() || unsafe { WindowFromPoint(p) } == hwnd;
    // SAFETY: our window; an in/out POINT.
    let _ = unsafe { ScreenToClient(hwnd, &mut p) };
    let controls = state.chrome.borrow().controls;
    let said = frame_mouse_over(at.is_none(), (p.x, p.y), on_window, controls);
    let watching = matches!(said, FrameMouse::Watch { .. });
    // (A watch looks again every WATCH_MS while it lasts, a minute at most: then a leave.)
    let ticks = if watching { state.watch_ticks.get() + 1 } else { 0 };
    state.watch_ticks.set(ticks);
    let said = if ticks > WATCH_CAP { FrameMouse::Leave } else { said };
    match said {
        FrameMouse::Move { x, y } | FrameMouse::Watch { x, y } => {
            if let Ok(sink) = state.pointer.sink.try_borrow()
                && let Some(sink) = sink.as_ref()
            {
                sink.mouse(&MouseInput { msg: WM_MOUSEMOVE, keys: 0, data: 0, x, y });
            }
        }
        FrameMouse::Leave => mouse(hwnd, &state.pointer, WM_MOUSELEAVE, WPARAM(0), LPARAM(0)),
    }
    // SAFETY: our window, on its thread; a timer of its own (killing one that isn't set is harmless).
    unsafe {
        if matches!(said, FrameMouse::Watch { .. }) {
            SetTimer(Some(hwnd), WATCH_TIMER, WATCH_MS, None);
        } else {
            let _ = KillTimer(Some(hwnd), WATCH_TIMER);
            state.watch_ticks.set(0);
        }
    }
}

unsafe extern "system" fn proc_(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    // SAFETY: USERDATA is 0 or the pointer `create` stored, valid until WM_NCDESTROY takes it back.
    let raw = unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) } as *const State;
    if raw.is_null() {
        // SAFETY: plain default handling (WM_NCCREATE and the like, before USERDATA is set).
        return unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) };
    }
    if msg == WM_NCDESTROY {
        // SAFETY: the count `create` gave USERDATA, taken back once; USERDATA cleared first.
        unsafe {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
            drop(Rc::from_raw(raw));
            return DefWindowProcW(hwnd, msg, wparam, lparam);
        }
    }
    // SAFETY: a live Rc's pointer; the clone keeps the state alive through a listener that drops the window.
    let state = unsafe {
        Rc::increment_strong_count(raw);
        Rc::from_raw(raw)
    };
    // SAFETY: our window, on its thread.
    let dpi = unsafe { GetDpiForWindow(hwnd) }.max(96);
    match msg {
        WM_NCCALCSIZE if wparam.0 != 0 => {
            // The client is the whole window; maximized, less the frame Windows lets overhang the monitor.
            // SAFETY: with wparam TRUE, lparam is an NCCALCSIZE_PARAMS the system owns for this call.
            unsafe {
                if IsZoomed(hwnd).as_bool() {
                    let p = &mut *(lparam.0 as *mut NCCALCSIZE_PARAMS);
                    let pad = GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
                    let fx = GetSystemMetricsForDpi(SM_CXSIZEFRAME, dpi) + pad;
                    let fy = GetSystemMetricsForDpi(SM_CYSIZEFRAME, dpi) + pad;
                    let r = &mut p.rgrc[0];
                    r.left += fx;
                    r.right -= fx;
                    r.top += fy;
                    r.bottom -= fy;
                }
            }
            LRESULT(0)
        }
        WM_NCHITTEST => {
            let mut p = POINT { x: lo(lparam.0), y: hi(lparam.0) };
            // SAFETY: our window; an in/out POINT.
            let _ = unsafe { ScreenToClient(hwnd, &mut p) };
            // (The theme's window controls are its client, pressed by the window itself below: Windows 11 then opens
            // no snap layouts' flyout over them, and the page lights them itself. hole.rs `frame_hit`.)
            LRESULT(hit_code(frame_hit(hit_at(hwnd, &state, p, dpi))) as isize)
        }
        // Nothing of Windows' own frame is ever painted: the client is the whole window and the theme draws the frame.
        // With the region (the hole) DWM draws no frame for the window, and DefWindowProc paints its classic caption,
        // icon and buttons over the theme on activation and on WM_NCPAINT: lParam -1 activates without that repaint.
        WM_NCACTIVATE => {
            // SAFETY: default activation handling, told not to repaint the non-client area.
            unsafe { DefWindowProcW(hwnd, msg, wparam, LPARAM(-1)) }
        }
        WM_NCPAINT => LRESULT(0),
        // The pointer over its frame (its resize edges, the theme's title and window controls): a move of the page's
        // too, as over the rest of the window (the sidebar's reveal at the window's edge, the controls' hover), its
        // leaving asked for once, then Windows' own handling (the snap layouts' flyout).
        WM_NCMOUSEMOVE | WM_NCMOUSELEAVE => {
            if msg == WM_NCMOUSEMOVE && !state.frame_tracking.get() {
                let mut t = TRACKMOUSEEVENT {
                    cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                    dwFlags: TME_LEAVE | TME_NONCLIENT,
                    hwndTrack: hwnd,
                    dwHoverTime: 0,
                };
                // SAFETY: a filled TRACKMOUSEEVENT for our window.
                if unsafe { TrackMouseEvent(&mut t) }.is_ok() {
                    state.frame_tracking.set(true);
                }
            }
            if msg == WM_NCMOUSELEAVE {
                state.frame_tracking.set(false);
                to_page(hwnd, &state, None);
            } else {
                to_page(hwnd, &state, Some(POINT { x: lo(lparam.0), y: hi(lparam.0) }));
            }
            // SAFETY: plain default handling.
            unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
        }
        // The client left: into its frame it's still the page's (`to_page`), else a leave.
        WM_MOUSELEAVE => {
            state.pointer.tracking.set(false);
            to_page(hwnd, &state, None);
            LRESULT(0)
        }
        // A watch's look again (hole.rs `FrameMouse::Watch`).
        WM_TIMER if wparam.0 == WATCH_TIMER => {
            to_page(hwnd, &state, None);
            LRESULT(0)
        }
        // The theme's window controls, pressed on the window's client: Margin's window runs them, as a button: a press,
        // the pointer held by the window until it's let go, the command if that's on the same control. The page never
        // has the press (it draws the controls, it doesn't run them).
        WM_LBUTTONDOWN | WM_LBUTTONDBLCLK
            if control_at(hit_at(hwnd, &state, POINT { x: lo(lparam.0), y: hi(lparam.0) }, dpi)).is_some() =>
        {
            state.pressed.set(control_at(hit_at(hwnd, &state, POINT { x: lo(lparam.0), y: hi(lparam.0) }, dpi)));
            // SAFETY: our window, while its button is down.
            unsafe { SetCapture(hwnd) };
            LRESULT(0)
        }
        WM_LBUTTONUP if state.pressed.get().is_some() => {
            let down = state.pressed.take();
            // SAFETY: releases our own capture.
            let _ = unsafe { ReleaseCapture() };
            let up = control_at(hit_at(hwnd, &state, POINT { x: lo(lparam.0), y: hi(lparam.0) }, dpi));
            // SAFETY: our window.
            let zoomed = unsafe { IsZoomed(hwnd) }.as_bool();
            if let (Some(down), Some(up)) = (down, up)
                && let Some(c) = button_command(down, up, zoomed)
            {
                let sc = match c {
                    ButtonCommand::Minimize => SC_MINIMIZE,
                    ButtonCommand::Maximize => SC_MAXIMIZE,
                    ButtonCommand::Restore => SC_RESTORE,
                    ButtonCommand::Close => SC_CLOSE,
                };
                // SAFETY: our window; the command as the system's own buttons send it.
                let _ = unsafe { PostMessageW(Some(hwnd), WM_SYSCOMMAND, WPARAM(sc as usize), LPARAM(0)) };
            }
            LRESULT(0)
        }
        // (A control's press held by the window: its moves aren't the page's either, which never had the press; a move
        // with the button down and no press before left Chromium's hit test stale after a restore by the control.)
        WM_MOUSEMOVE if state.pressed.get().is_some() => LRESULT(0),
        WM_MOUSEMOVE | WM_LBUTTONDOWN | WM_LBUTTONUP | WM_LBUTTONDBLCLK | WM_RBUTTONDOWN | WM_RBUTTONUP
        | WM_RBUTTONDBLCLK | WM_MBUTTONDOWN | WM_MBUTTONUP | WM_MBUTTONDBLCLK | WM_XBUTTONDOWN | WM_XBUTTONUP
        | WM_XBUTTONDBLCLK | WM_MOUSEWHEEL | WM_MOUSEHWHEEL => {
            mouse(hwnd, &state.pointer, msg, wparam, lparam);
            LRESULT(if matches!(msg, WM_XBUTTONDOWN | WM_XBUTTONUP | WM_XBUTTONDBLCLK) { 1 } else { 0 })
        }
        WM_CAPTURECHANGED => {
            state.pointer.buttons_down.set(0);
            state.pressed.set(None);
            LRESULT(0)
        }
        WM_SETCURSOR if (lparam.0 & 0xFFFF) as u32 == HTCLIENT => {
            if let Some(c) = state.pointer.cursor.get() {
                // SAFETY: a cursor handle from the system or the web view.
                unsafe { SetCursor(Some(c)) };
            }
            LRESULT(1)
        }
        // While a window is hosted here, a click never takes the keyboard from it (the press itself still comes).
        // Not enough on its own: the press still moves the foreground to this thread, leaving no window in front, so
        // the keyboard is given back to the host once the press is handled (allowed: Margin had the last input).
        WM_MOUSEACTIVATE if state.keys_stay_with.get().is_some() => {
            // SAFETY: our window; a message of its own.
            let _ = unsafe { PostMessageW(Some(hwnd), HAND_BACK, WPARAM(0), LPARAM(0)) };
            LRESULT(MA_NOACTIVATE as isize)
        }
        HAND_BACK => {
            // SAFETY: plain reads; the foreground given to a window the shell hosts, while Margin had the input.
            unsafe {
                let front = GetForegroundWindow().0 as isize;
                if let Some(host) = crate::hole::hand_back(state.keys_stay_with.get(), front) {
                    let _ = SetForegroundWindow(HWND(host as *mut core::ffi::c_void));
                }
            }
            LRESULT(0)
        }
        WM_SIZE => {
            let shown = match wparam.0 as u32 {
                SIZE_MINIMIZED => Shown::Minimized,
                SIZE_MAXIMIZED => Shown::Maximized,
                _ => Shown::Normal,
            };
            tell(&state, AppEvent::Resized { width: lo(lparam.0), height: hi(lparam.0), shown });
            LRESULT(0)
        }
        WM_MOVE => {
            tell(&state, AppEvent::Moved);
            LRESULT(0)
        }
        WM_ENTERSIZEMOVE | WM_EXITSIZEMOVE => {
            tell(&state, AppEvent::MoveLoop { on: msg == WM_ENTERSIZEMOVE });
            LRESULT(0)
        }
        WM_DPICHANGED => {
            // Windows' suggested rect for the new monitor's scale, as asked of a per-monitor-v2 window.
            // SAFETY: lparam is a RECT the system owns for this call; our window.
            unsafe {
                let r = &*(lparam.0 as *const RECT);
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    r.left,
                    r.top,
                    r.right - r.left,
                    r.bottom - r.top,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                );
            }
            tell(&state, AppEvent::Scale { scale: (wparam.0 & 0xFFFF) as f64 / 96.0 });
            LRESULT(0)
        }
        WM_ACTIVATE => {
            tell(&state, AppEvent::Activated { on: (wparam.0 & 0xFFFF) != 0 });
            // SAFETY: plain default handling (the caption's active look).
            unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
        }
        WM_CLOSE => {
            tell(&state, AppEvent::CloseAsked);
            LRESULT(0)
        }
        WM_SETFOCUS => {
            tell(&state, AppEvent::Focused);
            LRESULT(0)
        }
        WM_ERASEBKGND => LRESULT(1),
        WM_PAINT => {
            match state.paint.get() {
                Some(colour) => {
                    let mut ps = PAINTSTRUCT::default();
                    // SAFETY (the block): our window's paint cycle; the brush made and deleted here.
                    unsafe {
                        let dc = BeginPaint(hwnd, &mut ps);
                        let brush = CreateSolidBrush(colour);
                        FillRect(dc, &ps.rcPaint, brush);
                        let _ = DeleteObject(HGDIOBJ(brush.0));
                        let _ = EndPaint(hwnd, &ps);
                    }
                }
                None => {
                    // Nothing to paint: DirectComposition draws the content.
                    // SAFETY: our window; validates the whole client area.
                    let _ = unsafe { ValidateRect(Some(hwnd), None) };
                }
            }
            LRESULT(0)
        }
        // SAFETY: plain default handling.
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

/// Margin's window and its web view wired together (as overlay.rs's `connect`): the mouse to the page, the page's
/// cursor to the window. The page's ops (`layout`, `chrome`) are hosted mode's: `Chrome::from_op`.
pub fn attach(app: &Rc<AppWindow>, webview: &crate::webview::WebView) {
    app.set_mouse_sink(webview.mouse_sink());
    let weak = Rc::downgrade(app);
    webview.on_cursor(move |c| {
        if let Some(a) = weak.upgrade() {
            a.set_cursor(c);
        }
    });
}
