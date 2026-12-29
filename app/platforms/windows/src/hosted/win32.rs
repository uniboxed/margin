//! `margin.exe --hosted` on Win32 (step 6a-1): Margin's window (appwindow.rs, its web view in `app-window` mode), the
//! library over margin-core's data store (written in the background, `%LOCALAPPDATA%\Margin\data\app`), and the session
//! (margin-core session/) driven as the Mac's HostedSession drives it: each answer carried out (its log lines said,
//! its commands answered at once in order, `tick`), one timer at the session's next deadline, never a fixed tick.
//! Its settings and theme are margin-core's window source's (`super::source`); what isn't here yet is answered by
//! `super::answers`.

use std::cell::{Cell, OnceCell, RefCell};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::PathBuf;
use std::rc::{Rc, Weak};

use margin_core::browsers;
use margin_core::data::library::LibraryStore;
use margin_core::data::store::DataStore;
use margin_core::geometry::Rect;
use margin_core::library::actions::Env;
use margin_core::library::{Library, LibraryHost};
use margin_core::page::fill::Rgba;
use margin_core::session::engine_op::EngineOp;
use margin_core::session::quit::{QuitChoice, QuitSummary, after};
use margin_core::session::sign_in;
use margin_core::session::{Out, STARTUP_LABEL, Session};
use margin_core::shortcuts::{AppShortcuts, Hit, KeyRepeat, Os, guards_app_keys, guards_quit, hosted_active};
use serde_json::{Map, Value, json};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoCreateInstance, CoInitializeEx,
};
use windows::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext};
use windows::Win32::UI::Shell::{IVirtualDesktopManager, VirtualDesktopManager};
use windows::Win32::UI::WindowsAndMessaging::PostQuitMessage;
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowRect, SPI_GETKEYBOARDDELAY, SPI_GETKEYBOARDSPEED,
    SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS, SetForegroundWindow, SystemParametersInfoW,
};

use super::answers;
use super::engine::{Engine, Frame, Told, back_said, hosts_browser, said};
use super::engine_win32::WinApps;
use super::keys::{AppKeyDo, KeyDo, Keys, QuitKey, Registrar};
use super::links::{LinkDo, Links};
use super::ports::{Desk, EngineView, LibRef, WinPorts};
use super::source::{KEPT, Source};
use super::window::{Facts, Heard, MarginWindow, Surface};
use crate::appwindow::{AppEvent, AppWindow, Shown};
use crate::browsers::{WindowEventKind, WindowEvents};
use crate::hole::Chrome;
use crate::hosting::Hosting;
use crate::hosting::apps::ExitWatch;
use crate::hosting::caption::Anchored;
use crate::hosting::win32::Win32;
use crate::hotkeys::{HotKeyHit, HotKeys};
use crate::log;
use crate::msgwin::{MessageWindow, message_id};
use crate::overlay::{Overlay, OverlayEvent};
use crate::paths::Paths;
use crate::pipe::{PipeEvent, PipeServer};
use crate::screens::PxRect;
use crate::serve::OverlayFiles;
use crate::tcp::{TcpEvent, TcpServer};
use crate::webview::{IncomingOp, WebView, WebViewEnv, WebViewEvent};
use margin_core::link_hub::Which;

/// The session's ready tasks run (posted: after the code that made them, as a main-actor task).
const TICK: u32 = message_id(40);
/// The library's background writer wrote (from its thread).
const WRITTEN: u32 = message_id(41);
/// What the windows draw changed (the session's `changed`, the library's observers): drawn once the call is over.
const DRAW: u32 = message_id(42);
/// The apps' list read (from its worker thread).
const APPS: u32 = message_id(43);
/// What's in front changed (the foreground event, recorded): Margin's keys held or let go.
const KEYS: u32 = message_id(44);
/// A choice in the quit prompt, carried out once the call that told it is over.
const QUIT_CHOSEN: u32 = message_id(45);
/// An engine operation as the session handed it out: its command, its name, its arguments.
type DeferredOp = (u64, EngineOp, Map<String, Value>);
/// The engine's open driven on (an op that answers later, its timer), a look after Windows said something changed, the
/// processes' exits, a hosted window's caption buttons read (from its worker thread).
const ENGINE_PUMP: u32 = message_id(46);
const ENGINE_LOOK: u32 = message_id(47);
const EXITS: u32 = message_id(48);
const CAPTION_READ: u32 = message_id(49);
/// Engine operations that waited for it, and Margin's window's frame changed (each in a turn of its own).
const ENGINE_OPS: u32 = message_id(50);
const FRAME: u32 = message_id(51);
/// The relays' pipe and the copies' WebSockets: their events (links.rs).
const PIPE: u32 = message_id(52);
const TCP: u32 = message_id(53);
/// A browser Margin started with a window of its own: that window looked for (its window events).
const START_LOOK: u32 = message_id(54);
/// The theme picker's choice read (on its own thread): to the page that asked.
const THEME_PICKED: u32 = message_id(55);
/// A space's picture chosen or dropped, made and kept (or not) on a thread of its own.
const PICTURE_DONE: u32 = message_id(56);
/// Links from other apps handed over (`WM_COPYDATA`, browser.rs), queued: opened in their own turn.
const LINKS_CAME: u32 = message_id(57);
/// Margin came to the front: Windows' default browser read again (it may have been changed in Settings).
const BROWSER_READ: u32 = message_id(58);
/// How long a later launch waits for a starting Margin's message window (the ready event: instance.rs `Ready`).
const READY_WAIT_MS: u32 = 30_000;
/// A person's input this soon before a raise: theirs (a click in the hole), never a loop.
const PERSON_MS: u32 = 500;
/// The quit prompt's window (DIPs: the Mac's panel is 460 wide; tall enough for a three-line note).
const QUIT_PROMPT_SIZE: (f64, f64) = (460.0, 214.0);
/// The session's next deadline, and a window's loader grace.
const DEADLINE_TIMER: usize = 1;
/// A Margin window's loader grace: its own timer, by its id.
const fn grace_timer(window: i64) -> usize {
    0x4752_0000 + window as usize
}

/// A Margin window's close held while what it shows is parked: its cap's timer, by its id.
const fn close_timer(window: i64) -> usize {
    0x434c_0000 + window as usize
}
/// Its cap: a park never answered never holds a Margin window's close longer. (A window that refuses to hide isn't
/// this: its park is answered as it's asked, and Windows' refusal is the reconciler's after: window mode, the window
/// left on screen.)
const CLOSE_HOLD_MS: u32 = 3000;
/// The engine's open's next time gate (or its keys' pace), and a look again while a hosted window is gone (its grace).
const ENGINE_TIMER: usize = 3;
const LOOK_TIMER: usize = 4;
/// Margin's quit's next step.
const QUIT_TIMER: usize = 5;
/// A recovery's quit's cap.
const RECOVERY_TIMER: usize = 6;
/// The links' next deadline (their pings, a resync, a request's wait).
const LINK_TIMER: usize = 7;
/// A browser start's wait for its copy's link (super::starter).
const START_TIMER: usize = 8;
/// A browser's start window looked for again (its title comes after its window, and the browser's events aren't heard
/// unless the engine watches it): until found or its wait is over.
const START_LOOK_TIMER: usize = 9;
const START_LOOK_MS: u32 = 100;
/// The folders of Chrome's and Edge's copies Margin learned (margin-core host/browser_start.rs), in the data folder.
const BROWSER_JSON: &str = "browser.json";
/// How long after a key of Margin's own a field of its may take the keyboard from a hosted app.
const KEY_FIELD_MS: f64 = 1000.0;
/// The first Margin window's id.
const FIRST_WINDOW: i64 = 1;

/// Margin's window as the core's `MarginWindow` sees it.
struct WinSurface {
    /// Its Margin window's id.
    id: i64,
    app: Rc<AppWindow>,
    web: RefCell<Option<WebView>>,
    msg: Rc<MessageWindow>,
    runner: Weak<Runner>,
    focused: Cell<bool>,
}

impl WinSurface {
    fn px(&self, r: Rect) -> PxRect {
        let s = self.app.scale();
        PxRect::new(
            (r.x * s).round() as i32,
            (r.y * s).round() as i32,
            ((r.x + r.width) * s).round() as i32,
            ((r.y + r.height) * s).round() as i32,
        )
    }
}

impl Surface for WinSurface {
    fn push(&self, json: &str) {
        if let Some(w) = self.web.borrow().as_ref() {
            w.receive(json);
        }
    }
    fn show(&self) {
        // (Shown already, when its web view was made: see there. Never while it's kept out of sight at sign-in.)
        if self.runner.upgrade().is_some_and(|r| r.hidden.get()) {
            return;
        }
        self.app.show();
    }
    fn content(&self) -> Rect {
        let (w, h) = self.app.client_size();
        let s = self.app.scale();
        Rect { x: 0.0, y: 0.0, width: f64::from(w) / s, height: f64::from(h) / s }
    }
    fn full_screen(&self) -> bool {
        self.app.full_screen()
    }
    fn focused(&self) -> bool {
        self.focused.get()
    }
    fn set_chrome(&self, controls: Option<Rect>, drags: &[Rect]) {
        self.app.set_chrome(Chrome {
            controls: controls.map(|r| self.px(r)),
            drags: drags.iter().map(|r| self.px(*r)).collect(),
        });
    }
    fn keyboard(&self, on: bool) {
        // (A field of Margin's wants the keys: its window in front, then the web view given the focus, as the overlay
        // shell's: under DirectComposition the web view gets no keys until it's moved there.)
        if on {
            // (Windows refuses the foreground to a process that didn't have the last input: a key of Margin's pressed
            // while a hosted app has the keyboard is that app's input (its key-ups after). Right after such a key, the
            // keyboard taken with an input of Margin's own first; never otherwise. Found on the PC, 2026-12-04.)
            let mut took = self.app.take_keyboard();
            if !took && self.runner.upgrade().is_some_and(|r| r.key_just_pressed()) {
                took = self.app.take_keyboard_after_key();
            }
            if !took {
                log::note(format!(
                    "hosted: Margin's window {}: a field of its wants the keys, the foreground refused",
                    self.id
                ));
            }
            if let Some(w) = self.web.borrow().as_ref() {
                w.focus();
            }
        }
    }
    fn ground(&self, colour: Rgba) {
        if let Some(w) = self.web.borrow().as_ref() {
            w.set_background(Some(rgb(colour)));
        }
    }
    fn holes(&self, holes: &[(Rect, [f64; 4])], fills: &[Rect]) {
        let s = self.app.scale();
        let pieces: Vec<(PxRect, [i32; 4])> =
            holes.iter().map(|(r, radii)| (self.px(*r), radii.map(|v| (v * s).round() as i32))).collect();
        let fills: Vec<PxRect> = fills.iter().map(|r| self.px(*r)).collect();
        self.app.set_hole_pieces(&pieces, &fills);
    }
    fn grace(&self, until: Option<f64>) {
        let (timer, id) = (grace_timer(self.id), self.id);
        self.msg.kill_timer(timer);
        let (Some(until), Some(r)) = (until, self.runner.upgrade()) else { return };
        let ms = ((until - r.desk.now()).max(0.0) * 1000.0).ceil() as u32;
        let runner = self.runner.clone();
        self.msg.set_timer(timer, ms.max(1), move || {
            let Some(r) = runner.upgrade() else { return };
            r.msg.kill_timer(timer);
            if let Some(w) = r.desk.window(id) {
                w.grace_over();
            }
        });
    }
}

/// A colour of the core's (0…1) as the web view takes it.
fn rgb(c: Rgba) -> (u8, u8, u8) {
    let byte = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    (byte(c.r), byte(c.g), byte(c.b))
}

/// The OS's hot keys as margin-core's registrar reaches them.
struct WinKeys(Rc<HotKeys>);

impl Keys for WinKeys {
    fn register(&self, id: u32, combo: &margin_core::shortcuts::Combo) -> Result<(), String> {
        let text = combo.text();
        let c = crate::keys::parse(&text).ok_or_else(|| format!("{text}: not a combination Windows has"))?;
        self.0.register_one(id, c)
    }
    fn unregister(&self, id: u32) {
        self.0.unregister_one(id);
    }
}

/// The keyboard's repeat as Windows' settings have it.
fn key_repeat() -> KeyRepeat {
    let (mut delay, mut speed) = (1u32, 31u32);
    // SAFETY: plain reads of two settings into u32s alive for the calls.
    unsafe {
        let none = SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0);
        let _ = SystemParametersInfoW(SPI_GETKEYBOARDDELAY, 0, Some(&mut delay as *mut u32 as *mut _), none);
        let _ = SystemParametersInfoW(SPI_GETKEYBOARDSPEED, 0, Some(&mut speed as *mut u32 as *mut _), none);
    }
    KeyRepeat::windows(delay, speed)
}

/// The system's own window colour, light or dark as Windows says it (WinRT `UISettings`' app background): what the
/// window shows before its page's first layout ever, as the Mac's window background before its page draws.
fn system_ground() -> Option<(u8, u8, u8)> {
    use windows::UI::ViewManagement::{UIColorType, UISettings};
    let c = UISettings::new().and_then(|s| s.GetColorValue(UIColorType::Background)).ok()?;
    Some((c.R, c.G, c.B))
}

/// What the library asks around an edit: the time, fresh ids, and its observers (the windows draw again).
/// A browser's profiles' names from its `Local State` as last read (win32.rs `Runner::local_names`).
struct LocalNames {
    written: std::time::SystemTime,
    folders: String,
    names: Vec<margin_core::data::profiles::ReadProfile>,
}

/// What came of a page's picture request (`backgroundChoose`, `backgroundAdd`): kept by its id, the picker closed with
/// nothing, or refused (words for the page).
enum Picked {
    Kept(String),
    Cancelled,
    Refused(String),
}

/// A picture request's source: the picker, or a file dropped on the page's picker (its bytes, base64).
enum PictureFrom {
    Picker { owner: isize },
    Dropped(String),
}

/// The page's picture request carried out (the Mac's ShellBackgrounds.swift `performBackground`): read (at most
/// `MAX_INPUT_BYTES`), made by WIC (pictures.rs), kept by margin-core's `BackgroundStore` in `root`. On a thread of its
/// own.
fn picture_made(from: PictureFrom, root: std::path::PathBuf) -> Picked {
    use margin_core::data::backgrounds::{BackgroundError, BackgroundStore, MAX_INPUT_BYTES};
    let bytes = match from {
        PictureFrom::Picker { owner } => {
            let Some(path) = crate::picker::pick(owner, &crate::picker::PICTURE) else { return Picked::Cancelled };
            match std::fs::metadata(&path) {
                Ok(m) if m.len() > MAX_INPUT_BYTES as u64 => return Picked::Refused(crate::pictures::TOO_BIG.into()),
                Ok(m) if m.is_file() => match std::fs::read(&path) {
                    Ok(b) => b,
                    Err(_) => return Picked::Refused(crate::pictures::UNREADABLE.into()),
                },
                _ => return Picked::Refused(crate::pictures::UNREADABLE.into()),
            }
        }
        PictureFrom::Dropped(text) => {
            use base64::Engine;
            // (Checked before it's decoded: base64 of at most the input cap.)
            if text.len() > (MAX_INPUT_BYTES / 3 + 1) * 4 {
                return Picked::Refused(crate::pictures::TOO_BIG.into());
            }
            match base64::engine::general_purpose::STANDARD.decode(text.as_bytes()) {
                Ok(b) => b,
                Err(_) => return Picked::Refused(crate::pictures::UNREADABLE.into()),
            }
        }
    };
    let made = match crate::pictures::made(&bytes) {
        Ok(m) => m,
        Err(words) => return Picked::Refused(words.into()),
    };
    match BackgroundStore::new(root).add(&made) {
        Ok(kept) => Picked::Kept(kept.id),
        Err(BackgroundError::Refused(words)) => Picked::Refused(words),
        Err(BackgroundError::Io(_)) => Picked::Refused("Margin couldn\u{2019}t keep that picture.".into()),
    }
}

struct WinLibraryHost {
    draw: crate::queue::Wake,
}

impl LibraryHost for WinLibraryHost {
    fn env(&self) -> Env {
        Env { now: wall_ms(), ids: (0..4).map(|_| margin_core::library::js::random_letters(10)).collect() }
    }
    fn now(&self) -> f64 {
        wall_ms()
    }
    fn changed(&self, _collections: &BTreeSet<String>) {
        (self.draw)();
    }
}

/// A start's registration to open at sign-in (margin-core `sign_in::at_start`): made the first time, Margin's for
/// another copy pointed here, the marker kept once it's there; said in the log. None: a test run that named no key.
fn sign_in_at_start(library: &Library, keys: Option<&crate::instance::SignInKeys>, exe: &str) {
    let Some(keys) = keys else { return };
    if exe.is_empty() {
        return;
    }
    let (value, _) = crate::instance::read_sign_in(keys);
    let now = sign_in::registered(value.as_deref(), &crate::instance::run_command(exe), crate::args::LOGIN_FLAG);
    let added = sign_in::is_added(library);
    let did = sign_in::at_start(added, now);
    if did != sign_in::AtStart::Nothing {
        match crate::instance::set_sign_in(keys, true, exe) {
            Ok(()) => log::note(match did {
                sign_in::AtStart::Register => {
                    "hosted: Margin opens at sign-in now (Settings › Browsing, or Windows' Settings › Apps › Startup, turns it off)"
                }
                _ => "hosted: Margin's sign-in registration pointed at this copy of Margin",
            }),
            Err(e) => {
                log::warn(format!("hosted: opening at sign-in not registered: {e}"));
                return;
            }
        }
    }
    if sign_in::marks(added, now, did) {
        sign_in::mark_added(library, wall_ms());
    }
}

/// A Margin window made (its id, its AppWindow): its surface, its place in the desk, its events (each by its id); its
/// page once the web view environment is there (`page_for`).
fn add_window(r: &Rc<Runner>, id: i64, app: Rc<AppWindow>) -> Rc<MarginWindow<WinSurface>> {
    let surface = WinSurface {
        id,
        app: app.clone(),
        web: RefCell::new(None),
        msg: r.msg.clone(),
        runner: Rc::downgrade(r),
        focused: Cell::new(false),
    };
    let kept = r.source.borrow().kept_ground();
    let window = Rc::new(MarginWindow::new(id, surface, STARTUP_LABEL).with_ground(kept));
    r.desk.windows.borrow_mut().push(window.clone());
    let weak = Rc::downgrade(r);
    app.set_listener(move |e| {
        let Some(r) = weak.upgrade() else { return };
        let Some(w) = r.desk.window(id) else { return };
        match e {
            AppEvent::Resized { width, height, shown } => {
                if shown != Shown::Minimized
                    && let Some(web) = w.surface.web.borrow().as_ref()
                {
                    web.resize(width, height);
                }
                // (Minimized: every host parked with it; shown again: at its rect. In a turn of its own: this message
                // may come inside the engine's own cross-process call.)
                // (The engine follows the window that hosts.)
                if r.engine_window.get() == id {
                    r.minimized.set(Some(shown == Shown::Minimized));
                }
                r.frame_soon();
            }
            AppEvent::Activated { on } => {
                // (Margin's own window in front: its own process' foreground event isn't heard, this is.)
                if on {
                    r.front_pid.set(Some(std::process::id()));
                    (r.msg.waker(KEYS))();
                }
                // (Another window in front instead: the one it hosts maybe, which counts as it: `keys_front`.)
                if on && !w.surface.focused.replace(true) {
                    w.say_windows();
                }
                if on {
                    r.desk.front.set(Some(id));
                } else if r.desk.front.get() == Some(id) {
                    r.desk.front.set(None);
                }
                if on {
                    let _ = r.input(json!({ "type": "windowFocused", "window": id }));
                    // (Margin's window came over everything: a look, so a shown item's own window, a sign-in page's,
                    // is lifted over it again: engine `keep_own`.)
                    r.look_soon();
                }
            }
            // (The last one: Margin quits, as before; another: held while what it shows is parked, then closed.)
            AppEvent::CloseAsked => r.close_asked(id),
            // (The keyboard came to the window itself, an activation's or a click's: on to its web view.)
            AppEvent::Focused => {
                if let Some(web) = w.surface.web.borrow().as_ref() {
                    web.focus();
                }
            }
            // (Moved or its scale changed: the shown host follows it, the hole cut again.)
            AppEvent::Moved | AppEvent::Scale { .. } => r.frame_soon(),
            AppEvent::MoveLoop { .. } => {}
        }
    });
    page_for(r, &window);
    window
}

/// A Margin window's page in a web view of its own (the environment's, once it's there; none yet: made then).
fn page_for(r: &Rc<Runner>, w: &Rc<MarginWindow<WinSurface>>) {
    let Some(env) = r.env.get().cloned() else { return };
    if w.surface.web.borrow().is_some() {
        return;
    }
    let (id, app) = (w.id, w.surface.app.clone());
    let weak = Rc::downgrade(r);
    WebView::create(&env, app.hwnd(), app.client_size(), move |made| {
        let Some(r) = weak.upgrade() else { return };
        let Some(w) = r.desk.window(id) else { return };
        let web = match made {
            Ok(web) => web,
            Err(e) => return log::warn(format!("hosted: Margin's window has no page: {e}")),
        };
        crate::appwindow::attach(&w.surface.app, &web);
        let (runner, window) = (Rc::downgrade(&r), Rc::downgrade(&w));
        web.on_op(move |op| {
            if let (Some(r), Some(w)) = (runner.upgrade(), window.upgrade()) {
                r.op(&w, op);
            }
        });
        // (Alt+F4 while the page has the keyboard: Margin's quit key, with or without the hot key, which another
        // app may hold.)
        web.catch_alt_f4(true);
        // (Ctrl+W while the page has the keyboard: Margin's Close Tab in its window, as the Mac's menu has ⌘W.)
        web.catch_close_key(true);
        let (window, runner) = (Rc::downgrade(&w), Rc::downgrade(&r));
        web.on_event(move |e| {
            let Some(w) = window.upgrade() else { return };
            match e {
                WebViewEvent::AltF4 => {
                    if let Some(r) = runner.upgrade() {
                        r.quit_key();
                    }
                }
                WebViewEvent::CloseKey => {
                    if let Some(r) = runner.upgrade() {
                        r.close_key(w.id);
                    }
                }
                WebViewEvent::Loaded { ok } => {
                    if !ok {
                        log::warn("hosted: Margin's window's page didn't load");
                    }
                }
                WebViewEvent::Crashed { kind } => {
                    log::warn(format!("hosted: Margin's window's page ended ({kind}): loaded again"));
                    if let Some(web) = w.surface.web.borrow().as_ref() {
                        web.navigate();
                    }
                }
            }
        });
        // (Shown now, not once its page says it's drawn as the Mac's is: a window not shown, or cloaked, has
        // its web view's frames paused by Chromium, and the page says it's drawn after its next frame.)
        // (Where its page draws nothing yet: the theme's ground last known, the core's; none known yet (a first
        // launch): the system's window colour until its first layout says it.)
        let ground = w.ground().map(rgb).or_else(|| {
            let system = system_ground();
            log::note(format!(
                "hosted: no ground known yet: the system's window colour {system:?} until the page says it"
            ));
            system
        });
        web.set_background(ground);
        // (At sign-in: kept out of sight, its page drawn once it's shown, as Margin is opened.)
        if r.hidden.get() {
            log::note("hosted: started at sign-in: Margin's window not shown until Margin is opened");
        } else {
            w.surface.app.show();
        }
        web.navigate();
        *w.surface.web.borrow_mut() = Some(web);
    });
}

/// The import, once (margin-core `Library::import_once` over `library::import::sources`): every profile's set under
/// the data root, each browser's spaces in the person's order; said in the log. Nothing when it ran already.
fn import_once(library: &Library, data: &std::path::Path) {
    if library.is_imported() {
        return;
    }
    let mut sets = DataStore::new(data);
    let (sources, order) = margin_core::library::import::sources(&mut sets);
    library.import_once(&sources, &order);
    for n in library.take_log() {
        if n.warn { log::warn(format!("hosted: {}", n.text)) } else { log::note(format!("hosted: {}", n.text)) }
    }
}

fn wall_ms() -> f64 {
    let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64());
    (s * 1000.0).round()
}

/// Margin's quit prompt while it's up: its window, its page, and the window that had the keys before it.
struct QuitPrompt {
    overlay: Rc<Overlay>,
    web: Rc<RefCell<Option<WebView>>>,
    back_to: isize,
}

struct Runner {
    desk: Rc<Desk<WinSurface>>,
    library: Rc<Library>,
    session: OnceCell<Session>,
    /// What it draws from: the profiles' sets, the settings changed in Margin, the themes Margin has.
    source: RefCell<Source>,
    /// Chrome's and Edge's profiles as Margin knows them (margin-core's `BrowserProfiles`, its file in each browser's
    /// data folder), and what Margin's page was last told of their names (None: tell it again).
    browser_profiles: RefCell<BTreeMap<String, margin_core::data::profiles::BrowserProfiles>>,
    profiles_said: RefCell<Option<String>>,
    /// Each browser's profiles' own names from its `Local State` as last read (the file's time written and the folders
    /// learned then): read again only when either changed.
    local_states: RefCell<HashMap<String, LocalNames>>,
    /// Where Margin's registration to open at sign-in is (instance.rs: the person's Run key; a test's own; none for a
    /// test run that named none), and this executable's path.
    sign_in: Option<crate::instance::SignInKeys>,
    exe: String,
    /// Where Margin's registration as a browser is (browser.rs: the person's; a test's own; none for a test run that
    /// named none), whether Windows says it's the default browser (read at the start and when Margin comes to the
    /// front), and the links from other apps handed over, waiting for their turn.
    browser: Option<crate::browser::BrowserKeys>,
    default_browser: Cell<bool>,
    links_came: RefCell<Vec<String>>,
    /// Margin's window kept out of sight: a start at sign-in, until Margin is opened (a later launch's message).
    hidden: Cell<bool>,
    /// When a key of Margin's own was last pressed (`wall_ms`): a field it opens may take the keyboard from a hosted app.
    key_at: Cell<f64>,
    /// The keys another app holds, said in the log (once each).
    held_said: RefCell<BTreeSet<String>>,
    data_root: PathBuf,
    msg: Rc<MessageWindow>,
    tick_queued: Cell<bool>,
    /// The palette's apps as the page reads them (margin-core's `apps::catalog`), `[]` until read.
    apps: RefCell<String>,
    /// Margin's keys (margin-core's `AppShortcuts`), the OS's hot keys under them, the process in front last heard
    /// (the foreground event, recorded by its sink), the window events, and the virtual desktops' manager.
    keys: RefCell<AppShortcuts>,
    hotkeys: OnceCell<Rc<HotKeys>>,
    front_pid: Cell<Option<u32>>,
    events: RefCell<Option<WindowEvents>>,
    desktops: OnceCell<Option<IVirtualDesktopManager>>,
    /// The web view environment (for the quit prompt's page), the prompt while it's up, and a choice to carry out.
    env: OnceCell<Rc<WebViewEnv>>,
    quit_prompt: RefCell<Option<QuitPrompt>>,
    quit_choice: Cell<Option<QuitChoice>>,
    /// The theme's look for it, as Margin's page last said it (`ownLook`: ui/own-tokens.ts, which checks it again there);
    /// null: none.
    own_look: RefCell<Value>,
    /// The hosting engine (made with Margin's window), its pump and look asked for (coalesced), the person's move-size
    /// loops heard since its last look, the window in front last heard, the processes' exits, and the shown window's
    /// caption buttons (read off the UI thread, for the window they're of).
    engine: OnceCell<RefCell<Engine<Win32, WinApps>>>,
    pump_queued: Cell<bool>,
    look_queued: Cell<bool>,
    look_armed: Cell<bool>,
    /// Engine operations that came while it was busy, the exits it's to hear, Margin's window minimized or shown again
    /// (each carried out in a turn of its own), and its frame's look asked for.
    deferred: RefCell<Vec<DeferredOp>>,
    exited: RefCell<Vec<u32>>,
    minimized: Cell<Option<bool>>,
    frame_queued: Cell<bool>,
    /// Margin is quitting (its hosts' closes under way).
    quitting: Cell<bool>,
    /// The processes heard ending (pids aren't used again soon, but a wait on one is never set again).
    ended: RefCell<HashSet<u32>>,
    /// ApplicationFrameHost's pids, kept (super::frame_host: read again only at an open's start or one's end), and
    /// whether an open was under way at the last look.
    frame_hosts: RefCell<Option<Vec<u32>>>,
    was_opening: Cell<bool>,
    moves: RefCell<Vec<(isize, bool)>>,
    front_hwnd: Cell<isize>,
    exits: OnceCell<ExitWatch>,
    caption: Cell<Option<Anchored>>,
    caption_of: Cell<Option<i64>>,
    caption_tx: OnceCell<crate::queue::UiSender<(i64, Option<Anchored>)>>,
    /// The theme picker's choice, read on the picker's thread (None: nothing chosen); whether it's up.
    theme_tx: OnceCell<crate::queue::UiSender<Option<margin_core::data::themes::ThemeFile>>>,
    /// The Margin window whose page asked for the theme picker (its choice told there).
    theme_window: Cell<Option<i64>>,
    /// The Margin window the engine hosts in (its anchor: `Hosting.margin`, the frame and holes): the one an engine
    /// operation names (one Margin window hosts at a time), and the next window's id.
    engine_window: Cell<i64>,
    next_window: Cell<i64>,
    /// The windows closing while what they show is parked (`windowClosing`'s `then` → its window), the next `then`.
    closing: RefCell<HashMap<u64, i64>>,
    next_then: Cell<u64>,
    picking: Cell<bool>,
    /// The spaces' pictures' folder (margin-core's `BackgroundStore`), the page's picture requests waiting for their
    /// thread (each its reply), and where their threads say what came of them.
    pictures_root: std::path::PathBuf,
    picture_calls: RefCell<HashMap<u64, (crate::webview::Reply, bool)>>,
    next_picture: Cell<u64>,
    picture_tx: OnceCell<crate::queue::UiSender<(u64, Picked)>>,
    /// Margin's folder (the crash marker's), the marker as last written, and the apps a recovery asked to quit, waited
    /// for together (margin-core recovery's `QuitRun`).
    root: std::path::PathBuf,
    marker: Rc<RefCell<Option<crate::marker::Marker>>>,
    recovery_quit: RefCell<Option<margin_core::host::recovery::QuitRun>>,
    /// The relays' pipe and the copies' WebSockets (the links themselves are the desk's: the ports read them).
    pipe: RefCell<Option<PipeServer>>,
    tcp: RefCell<Option<TcpServer>>,
    /// The engine's browser window asks under way, by their call's id: the host and profile they're for.
    window_calls: RefCell<HashMap<u64, (String, String)>>,
    next_call: Cell<u64>,
    /// Chrome or Edge started for a profile not linked (the session's `ensureLinked { profile, browser }`), the folders
    /// learned kept in the data folder's `browser.json`.
    starter: RefCell<super::starter::Starter>,
    browser_json: std::path::PathBuf,
    /// The windows browsers Margin started were started with (a browser with none quits at once): looked for by their
    /// mark until found (hidden then) or their wait is over, closed as Margin quits.
    start_windows: RefCell<Vec<StartWindow>>,
    start_look_queued: Cell<bool>,
}

/// A browser's start window: its mark, its window once found, when it's no longer looked for.
struct StartWindow {
    mark: String,
    hwnd: Option<i64>,
    until: f64,
}

impl Runner {
    fn session(&self) -> &Session {
        self.session.get().expect("the session is made before any call")
    }

    /// An answer carried out (HostedSession `drive`): its lines said, the timer at its deadline, each command it
    /// handed out answered at once in order, then the session told they are, until one hands out none.
    fn drive(self: &Rc<Self>, out: Out) {
        let mut next = out;
        loop {
            for line in &next.log {
                say(line.warn, &line.text);
            }
            if let Some(e) = &next.error {
                log::warn(format!("hosted: the session: {e}"));
            }
            self.arm(next.deadline);
            if next.start.is_empty() {
                if next.ready {
                    self.soon();
                }
                // (The page card's state may have settled: the hole as it is now.)
                self.hole();
                break;
            }
            for (id, c) in std::mem::take(&mut next.start) {
                // (The engine's: answered now, or once its open is over, `engine_pump`.)
                if let margin_core::session::Command::Engine { op, args } = &c {
                    if let Some(value) = self.engine_op(id, *op, args) {
                        let o = self.session().answer(id, value);
                        self.drive(o);
                    }
                    continue;
                }
                // (A copy's request: on its profile's link, answered by its reply; a cancel, that request's.)
                match &c {
                    margin_core::session::Command::Ask { profile, kind, payload } => {
                        let now = self.desk.now();
                        let done = self
                            .desk
                            .links
                            .borrow_mut()
                            .as_mut()
                            .map(|l| l.ask(id, profile, kind, payload.clone(), now));
                        if let Some(done) = done {
                            self.links_do(done);
                            continue;
                        }
                    }
                    // (The engine's window ask answered: its window looked for, the reply itself answered as any.)
                    margin_core::session::Command::Reply { to, value } => {
                        let call = self.window_calls.borrow_mut().remove(to);
                        if let Some((host, profile)) = call {
                            self.window_answered(&host, &profile, value);
                        }
                    }
                    // (Chrome's or Edge's profile not linked: started, answered once its copy links.)
                    margin_core::session::Command::Waker { op, args }
                        if op == "ensureLinked" && args.get("browser").and_then(Value::as_str).is_some() =>
                    {
                        self.start_browser(id, args);
                        continue;
                    }
                    // (A Margin window's close held while what it showed was parked: closed now.)
                    margin_core::session::Command::Done { then } => {
                        let window = self.closing.borrow_mut().remove(then);
                        if let Some(window) = window {
                            self.close_window(window);
                        }
                    }
                    margin_core::session::Command::Cancel { id: ask, .. } => {
                        let done = self.desk.links.borrow_mut().as_mut().map(|l| l.cancel(*ask)).unwrap_or_default();
                        self.links_do(done);
                    }
                    _ => {}
                }
                let (value, line) = answers::answer(&c);
                if let Some(line) = line {
                    log::note(format!("hosted: {line}"));
                }
                let o = self.session().answer(id, value);
                self.drive(o);
            }
            next = self.session().tick(0.0);
        }
    }

    // ---- the engine's browser windows: asked of the session, their answer handed back ----

    /// A browser window the engine wants: the session's `requestWindow` (its copy makes it), answered by a `Reply`.
    fn ask_window(self: &Rc<Self>, host: String, profile: String, role: String, item: Option<String>, parked: bool) {
        let id = self.next_call.get();
        self.next_call.set(id + 1);
        self.window_calls.borrow_mut().insert(id, (host, profile.clone()));
        let call = json!({
            "type": "call", "id": id, "flow": "requestWindow",
            "args": { "profile": profile, "role": role, "item": item, "background": parked },
        });
        let _ = self.input(call);
    }

    /// The session's answer to it, handed to the engine with the browser's main process (the copy's hello's pid).
    fn window_answered(self: &Rc<Self>, host: &str, profile: &str, value: &Value) {
        let kind = if value.get("type").and_then(Value::as_str) == Some("popup") { "a popup" } else { "a window" };
        log::note(format!("hosted: {}: its copy made {kind}", said(host)));
        let root = self.desk.links.try_borrow().ok().and_then(|l| l.as_ref().and_then(|l| l.pid(profile)));
        let Some(engine) = self.engine() else { return };
        if let Ok(mut e) = engine.try_borrow_mut() {
            e.window_answer(self.desk.now(), host, value, root);
        }
        self.pump_soon();
    }

    // ---- Chrome or Edge started for a profile (super::starter) ----

    /// The session's `ensureLinked { profile, browser }`: the browser looked at (its `lockfile`, its `Local State`),
    /// the core's plan carried out.
    fn start_browser(self: &Rc<Self>, id: u64, args: &Map<String, Value>) {
        let browser = args.get("browser").and_then(Value::as_str).unwrap_or_default().to_string();
        let profile = args.get("profile").and_then(Value::as_str).unwrap_or_default().to_string();
        let look = crate::chromium::user_data(&browser).map(|(dir, _)| {
            let state = std::fs::read_to_string(dir.join("Local State")).unwrap_or_default();
            super::starter::Look {
                running: crate::chromium::running(&dir),
                last_used: margin_core::host::browser_start::local_state(&state).1,
            }
        });
        let done = match look {
            Some(look) => self.starter.borrow_mut().ensure(id, &browser, &profile, look, self.desk.now()),
            None => {
                if crate::paths::test_root().is_some() {
                    log::warn(format!(
                        "hosted: {browser} not started: a test run that names no throwaway browser folder \
                         (MARGIN_TEST_BROWSER_DATA) never starts the person's"
                    ));
                }
                let o = self.session().answer(id, json!({ "linked": false, "why": "start" }));
                self.drive(o);
                return;
            }
        };
        self.start_do(done);
    }

    /// What the starter said, carried out; then its timer at its next deadline.
    fn start_do(self: &Rc<Self>, list: Vec<super::starter::StartDo>) {
        use super::starter::StartDo;
        let mut more = Vec::new();
        for d in list {
            match d {
                StartDo::Answer { command, value } => {
                    let o = self.session().answer(command, value);
                    self.drive(o);
                }
                StartDo::Launch { browser, folder, window } => {
                    // (Its data folder chosen again: none (a test run naming no throwaway one) refuses the launch,
                    // never a fall back to the browser's own folder, the person's.)
                    let Some((_, extra)) = crate::chromium::user_data(&browser) else {
                        let why = "a test run that names no throwaway browser folder never starts the person's";
                        log::warn(format!("hosted: {browser} not launched: {why}"));
                        more.extend(self.starter.borrow_mut().launch_failed(&browser, why));
                        continue;
                    };
                    let exe = crate::chromium::exe_name(&browser).and_then(crate::chromium::executable);
                    // (Not running: one window of its own, off the screens, hidden once found by its mark.)
                    let mark = if window { margin_core::hosted_browser::new_mark() } else { None };
                    let args = match &mark {
                        Some(m) => crate::chromium::start_args(&folder, m),
                        None => crate::chromium::launch_args(&folder),
                    };
                    let started = match exe {
                        Some(exe) => crate::chromium::launch(&exe, &args, &extra).map_err(|e| e.to_string()),
                        None => Err("not installed".into()),
                    };
                    if let (Some(mark), Ok(_)) = (mark, &started) {
                        let until = self.desk.now() + super::starter::START_WAIT;
                        self.start_windows.borrow_mut().push(StartWindow { mark, hwnd: None, until });
                        self.start_look_soon();
                    }
                    match started {
                        Ok(pid) => log::note(format!("hosted: {browser} launched (pid {pid})")),
                        Err(why) => more.extend(self.starter.borrow_mut().launch_failed(&browser, &why)),
                    }
                }
                StartDo::Save(text) => {
                    if let Err(e) = margin_core::data::store::write_atomically(text.as_bytes(), &self.browser_json) {
                        log::warn(format!("hosted: {BROWSER_JSON} not written: {e}"));
                    }
                }
                StartDo::Log(text) => log::note(format!("hosted: {text}")),
            }
        }
        if !more.is_empty() {
            return self.start_do(more);
        }
        self.arm_start();
    }

    /// Whether a start window is still looked for.
    fn start_looking(&self) -> bool {
        self.start_windows.try_borrow().is_ok_and(|l| l.iter().any(|w| w.hwnd.is_none()))
    }

    fn start_look_soon(&self) {
        if !self.start_look_queued.replace(true) {
            (self.msg.waker(START_LOOK))();
        }
    }

    /// The start windows looked for: each found by its mark hidden (no taskbar button, not in Alt+Tab; it only keeps
    /// its browser running), one past its wait no longer looked for.
    fn start_look(self: &Rc<Self>) {
        self.start_look_queued.set(false);
        self.msg.kill_timer(START_LOOK_TIMER);
        let now = self.desk.now();
        let mut list = self.start_windows.borrow_mut();
        list.retain(|w| {
            let keep = w.hwnd.is_some() || w.until > now;
            if !keep {
                log::note("hosted: a browser's start window not found: it stays as the browser shows it");
            }
            keep
        });
        if list.iter().all(|w| w.hwnd.is_some()) {
            return;
        }
        let windows = crate::browsers::candidates(|pid| pid);
        for w in list.iter_mut().filter(|w| w.hwnd.is_none()) {
            if let Some(h) = crate::chromium::start_window(&windows, &w.mark) {
                // SAFETY: a top-level window of another process, asked to hide without waiting for its thread (a
                // browser busy starting never holds Margin's).
                let _ = unsafe {
                    windows::Win32::UI::WindowsAndMessaging::ShowWindowAsync(
                        HWND(h as isize as *mut _),
                        windows::Win32::UI::WindowsAndMessaging::SW_HIDE,
                    )
                };
                w.hwnd = Some(h);
                log::note(format!("hosted: a browser's start window found and hidden ({h:#x})"));
            }
        }
        // (One still not found: looked for again shortly, until its wait is over.)
        if list.iter().any(|w| w.hwnd.is_none()) {
            let weak = Rc::downgrade(self);
            self.msg.set_timer(START_LOOK_TIMER, START_LOOK_MS, move || {
                if let Some(r) = weak.upgrade() {
                    r.start_look();
                }
            });
        }
    }

    /// Margin quits: the start windows closed first (never a browser's last window: its place isn't what it keeps).
    fn close_start_windows(&self) {
        for w in self.start_windows.borrow_mut().drain(..) {
            let Some(h) = w.hwnd else { continue };
            // SAFETY: posting to another process's top-level window; WM_CLOSE asks it to close as its own button does.
            let _ = unsafe {
                windows::Win32::UI::WindowsAndMessaging::PostMessageW(
                    Some(HWND(h as isize as *mut _)),
                    windows::Win32::UI::WindowsAndMessaging::WM_CLOSE,
                    windows::Win32::Foundation::WPARAM(0),
                    windows::Win32::Foundation::LPARAM(0),
                )
            };
            log::note(format!("hosted: a browser's start window closed ({h:#x})"));
        }
    }

    fn arm_start(self: &Rc<Self>) {
        self.msg.kill_timer(START_TIMER);
        let Some(at) = self.starter.borrow().next_deadline() else { return };
        let ms = ((at - self.desk.now()).max(0.0) * 1000.0).ceil() as u32;
        let weak = Rc::downgrade(self);
        self.msg.set_timer(START_TIMER, ms.max(1), move || {
            let Some(r) = weak.upgrade() else { return };
            r.msg.kill_timer(START_TIMER);
            let done = r.starter.borrow_mut().tick(r.desk.now().max(at));
            r.start_do(done);
        });
    }

    // ---- the copies' links (super::links) ----

    /// What the links said, carried out: bytes written, connections ended, the session told (a copy linked, an ask
    /// answered, a push), lines said; then their timer at their next deadline.
    fn links_do(self: &Rc<Self>, list: Vec<LinkDo>) {
        for d in list {
            match d {
                LinkDo::Write { which: Which::Tcp, conn, bytes } => {
                    if let Some(t) = self.tcp.borrow().as_ref() {
                        t.write(conn, bytes);
                    }
                }
                LinkDo::Write { which: Which::Relay, conn, bytes } => {
                    let sent = self.pipe.borrow().as_ref().is_some_and(|p| p.send(conn, bytes));
                    if !sent {
                        log::note(format!("links: relay {conn} gone, a message not sent"));
                    }
                }
                LinkDo::End { which: Which::Tcp, conn } => {
                    if let Some(t) = self.tcp.borrow().as_ref() {
                        t.end(conn);
                    }
                }
                LinkDo::End { which: Which::Relay, conn } => {
                    if let Some(p) = self.pipe.borrow().as_ref() {
                        p.close(conn);
                    }
                }
                LinkDo::Linked { browser, profile } => {
                    // (Its browser said: the copy's set asked for once for the library's import, core copy_set.rs.)
                    let _ = self.input(json!({ "type": "linked", "profile": profile, "browser": browser }));
                    let done = self.starter.borrow_mut().linked(&browser, &profile, self.desk.now());
                    self.start_do(done);
                    if self.start_looking() {
                        self.start_look_soon();
                    }
                }
                LinkDo::Answer { command, value } => {
                    let o = self.session().answer(command, value);
                    self.drive(o);
                }
                LinkDo::Push { browser, profile, window, msg } => {
                    let o = self.session().copy_message(&browser, &profile, window, &msg);
                    self.drive(o);
                }
                LinkDo::Log { warn, text } => say(warn, &format!("links: {}", said(&text))),
            }
        }
        self.arm_links();
    }

    /// Each copy told which of its windows Margin draws (`drawn`): its item windows and its profile's window Margin
    /// hosts, never the person's own (no Margin keys or UI there). Only a change is said.
    fn tell_drawn(self: &Rc<Self>) {
        let Some(session) = self.session.get() else { return };
        let now = self.desk.now();
        let done = match self.desk.links.try_borrow_mut() {
            Ok(mut l) => l.as_mut().map(|l| l.tell_drawn(&|b, p| session.drawn_windows(b, p), now)).unwrap_or_default(),
            Err(_) => return,
        };
        if !done.is_empty() {
            self.links_do(done);
        }
        // (A copy linked or gone: the profiles' names too.)
        self.tell_profiles();
    }

    /// The links' one timer, at their next deadline (none: none).
    fn arm_links(self: &Rc<Self>) {
        self.msg.kill_timer(LINK_TIMER);
        let next = self.desk.links.try_borrow().ok().and_then(|l| l.as_ref().and_then(Links::next_deadline));
        let Some(at) = next.filter(|d| d.is_finite()) else { return };
        let ms = ((at - self.desk.now()).max(0.0) * 1000.0).ceil() as u32;
        let weak = Rc::downgrade(self);
        self.msg.set_timer(LINK_TIMER, ms.max(1), move || {
            let Some(r) = weak.upgrade() else { return };
            r.msg.kill_timer(LINK_TIMER);
            let now = r.desk.now().max(at);
            let done = r.desk.links.borrow_mut().as_mut().map(|l| l.tick(now)).unwrap_or_default();
            r.links_do(done);
        });
    }

    fn pipe_event(self: &Rc<Self>, event: PipeEvent) {
        let now = self.desk.now();
        let done = {
            let mut links = self.desk.links.borrow_mut();
            let Some(l) = links.as_mut() else { return };
            match event {
                PipeEvent::Connected { id, client_pid } => {
                    log::note(format!("links: relay {id}: Margin's connector (pid {client_pid}) connected"));
                    l.relay_open(id);
                    Vec::new()
                }
                PipeEvent::Bytes { id, bytes } => l.relay_bytes(id, &bytes, now),
                PipeEvent::Closed { id, .. } => {
                    l.relay_ended(id);
                    Vec::new()
                }
                PipeEvent::Refused { why } => vec![LinkDo::Log { warn: true, text: why }],
                PipeEvent::Trouble { why } => vec![LinkDo::Log { warn: true, text: format!("the pipe: {why}") }],
            }
        };
        self.links_do(done);
        self.tell_drawn();
    }

    fn tcp_event(self: &Rc<Self>, event: TcpEvent) {
        let now = self.desk.now();
        let done = {
            let mut links = self.desk.links.borrow_mut();
            let Some(l) = links.as_mut() else { return };
            match event {
                TcpEvent::Listening { port } => l.listening(port, now),
                TcpEvent::Opened { id } => l.tcp_accept(id, now),
                TcpEvent::Bytes { id, bytes } => l.tcp_bytes(id, &bytes, now),
                TcpEvent::Ended { id, error } => l.tcp_ended(id, error.as_deref(), now),
                TcpEvent::Log { warn, text } => vec![LinkDo::Log { warn, text }],
            }
        };
        self.links_do(done);
        self.tell_drawn();
    }
    // ---- the hosting engine (super::engine): its operations, its open driven on, its looks ----

    fn engine(&self) -> Option<&RefCell<Engine<Win32, WinApps>>> {
        self.engine.get()
    }

    /// One of the session's engine operations: its answer now, or None (an open, answered by a pump in a turn of its
    /// own: never inside the session's call).
    fn engine_op(self: &Rc<Self>, id: u64, op: EngineOp, args: &Map<String, Value>) -> Option<Value> {
        let Some(engine) = self.engine() else { return Some(json!({ "failed": "window", "why": "no engine yet" })) };
        // (The engine in a call of its own (a cross-process call let Windows deliver Margin's window's messages
        // inside it): the operation waits for its turn, answered then.)
        if engine.try_borrow_mut().is_err() {
            self.deferred.borrow_mut().push((id, op, args.clone()));
            (self.msg.waker(ENGINE_OPS))();
            return None;
        }
        // (An operation in a Margin window: the engine follows it, the one Margin window that hosts.)
        if let Some(window) = args.get("window").and_then(Value::as_i64) {
            self.retarget(window);
        }
        self.keep_frame();
        let now = self.desk.now();
        let answer = engine.borrow_mut().op(now, id, op, args);
        self.after_engine();
        if answer.is_none() {
            self.pump_soon();
        }
        answer
    }

    fn frame_soon(&self) {
        if !self.frame_queued.replace(true) {
            (self.msg.waker(FRAME))();
        }
    }

    /// Margin's window moved, sized, minimized or shown again: the engine told (when it's free).
    fn frame_changed(self: &Rc<Self>) {
        self.frame_queued.set(false);
        let Some(engine) = self.engine() else { return };
        let Ok(mut e) = engine.try_borrow_mut() else { return self.frame_soon() };
        if let Some(minimized) = self.minimized.take() {
            e.margin_minimized(self.desk.now(), minimized);
        }
        drop(e);
        self.keep_frame();
        self.after_engine();
    }

    /// The operations that came while the engine was busy, in order.
    fn engine_ops(self: &Rc<Self>) {
        let ops = std::mem::take(&mut *self.deferred.borrow_mut());
        for (id, op, args) in ops {
            if let Some(value) = self.engine_op(id, op, &args) {
                let o = self.session().answer(id, value);
                self.drive(o);
            }
        }
    }

    fn pump_soon(&self) {
        if !self.pump_queued.replace(true) {
            (self.msg.waker(ENGINE_PUMP))();
        }
    }

    fn look_soon(&self) {
        if !self.look_queued.replace(true) {
            (self.msg.waker(ENGINE_LOOK))();
        }
    }

    /// The open under way driven as far as it goes now (its reads at this event), its timer at its next gate, and the
    /// answers of the opens that ended told to the session.
    fn engine_pump(self: &Rc<Self>) {
        self.pump_queued.set(false);
        let Some(engine) = self.engine() else { return };
        if engine.try_borrow_mut().is_err() {
            return self.pump_soon();
        }
        let now = self.desk.now();
        let after = {
            let session = self.session();
            engine.borrow_mut().pump(now, &|w, item| session.open_wanted(w, item))
        };
        self.after_engine();
        self.msg.kill_timer(ENGINE_TIMER);
        if let Some(until) = after.until {
            let at = after.every.map_or(until, |e| until.min(now + e));
            let ms = ((at - now).max(0.0) * 1000.0).ceil() as u32;
            let weak = Rc::downgrade(self);
            self.msg.set_timer(ENGINE_TIMER, ms.max(1), move || {
                if let Some(r) = weak.upgrade() {
                    r.msg.kill_timer(ENGINE_TIMER);
                    r.engine_pump();
                }
            });
        }
        for (id, value) in after.answers {
            log::note(format!("hosted: the engine answered: {}", said(&value.to_string())));
            let o = self.session().answer(id, value);
            self.drive(o);
        }
    }

    /// A look after Windows said something changed: the person's move-size loops first, then the engine's look; an open
    /// under way read again at this event too.
    fn engine_look(self: &Rc<Self>) {
        self.look_queued.set(false);
        let Some(engine) = self.engine() else { return };
        if engine.try_borrow_mut().is_err() {
            return self.look_soon();
        }
        self.keep_frame();
        let now = self.desk.now();
        let exited = std::mem::take(&mut *self.exited.borrow_mut());
        if !exited.is_empty() {
            engine.borrow_mut().exited(&exited);
        }
        let moves = std::mem::take(&mut *self.moves.borrow_mut());
        {
            let mut e = engine.borrow_mut();
            for (hwnd, on) in moves {
                let host = e.parts.hosting.hosts.iter().find(|h| h.window as isize == hwnd).map(|h| h.id.clone());
                if let Some(host) = host {
                    e.parts.driver.move_size(&host, on);
                }
            }
            e.look(now, person_just_acted());
        }
        self.after_engine();
        if engine.borrow().opening() {
            self.engine_pump();
        }
    }

    /// Margin's window's content on the screen and its monitor's work area, as the engine places by.
    fn keep_frame(&self) {
        let (Some(engine), Some(w)) = (self.engine(), self.anchor()) else { return };
        let app = &w.surface.app;
        let (x, y) = app.client_origin();
        let frame = Frame { x: f64::from(x), y: f64::from(y), scale: app.scale() };
        let a = app.work_area();
        let area = Rect::new(f64::from(a.left), f64::from(a.top), f64::from(a.width()), f64::from(a.height()));
        let Ok(mut e) = engine.try_borrow_mut() else { return };
        if e.parts.frame != frame || e.parts.hosting.area != area {
            e.frame_changed(self.desk.now(), frame, area);
        }
    }

    /// What the engine told, carried out once its call is over: the session's inputs, Margin's window minimized or
    /// maximized with its host, its lines; then what the session reads of it kept, the hosted window told to Margin's
    /// window, the processes heard from, the hole, and Margin's keys.
    /// The crash marker as the engine's hosts and the apps Margin started are now (margin-core recovery's facts),
    /// written only when it changed.
    fn keep_marker(&self) {
        let Some(engine) = self.engine() else { return };
        let Ok(e) = engine.try_borrow() else { return };
        let next = marker_of(&e.parts);
        drop(e);
        write_marker(&self.root, &self.marker, next);
    }
    /// The apps a recovery asked to quit, waited for together within `quit` (their exits heard, the cap a timer).
    fn recovery_pump(self: &Rc<Self>) {
        use margin_core::host::recovery::QuitStep;
        let now = self.desk.now();
        let step = {
            let mut q = self.recovery_quit.borrow_mut();
            let Some(run) = q.as_mut() else { return };
            let live: Vec<i64> = crate::process::all().into_iter().map(|(p, _)| i64::from(p)).collect();
            run.next(now, &live)
        };
        match step {
            QuitStep::Quit(pids) => {
                if let Some(engine) = self.engine() {
                    let mut e = engine.borrow_mut();
                    for pid in &pids {
                        super::engine::Apps::quit(&mut e.parts.apps, *pid);
                        if let Some(x) = self.exits.get() {
                            x.watch(u32::try_from(*pid).unwrap_or(0));
                        }
                    }
                }
                log::note(format!("hosted: recovery: the apps Margin started asked to quit: {pids:?}"));
                self.recovery_pump();
            }
            QuitStep::Wait { until, .. } => {
                let ms = ((until - now).max(0.0) * 1000.0).ceil() as u32;
                let weak = Rc::downgrade(self);
                self.msg.set_timer(RECOVERY_TIMER, ms.max(1), move || {
                    if let Some(r) = weak.upgrade() {
                        r.msg.kill_timer(RECOVERY_TIMER);
                        r.recovery_pump();
                    }
                });
            }
            QuitStep::Done { quit, running } => {
                self.msg.kill_timer(RECOVERY_TIMER);
                self.recovery_quit.borrow_mut().take();
                log::note(format!("hosted: recovery: quit {quit:?}, still running (left to the person) {running:?}"));
            }
        }
    }

    fn after_engine(self: &Rc<Self>) {
        let Some(engine) = self.engine() else { return };
        // (Busy: its call carries it out when it's over.)
        let Ok(mut e) = engine.try_borrow_mut() else { return self.look_soon() };
        let (told, view, shown, watched, band, pane_band) = {
            let told = e.take_told();
            let view = EngineView {
                shown: e.shown().map(str::to_owned),
                hosted: e.parts.hosting.hosts.iter().map(|h| h.id.clone()).collect(),
                pictured: e
                    .parts
                    .hosting
                    .hosts
                    .iter()
                    .filter_map(|h| Some((h.id.clone(), h.window, h.rect?)))
                    .collect(),
            };
            let mut pids: HashSet<u32> = e.parts.hosting.hosts.iter().map(|h| h.pid).collect();
            pids.extend(e.parts.app_pids.values().filter_map(|p| u32::try_from(*p).ok()));
            // (A window left to the person: its close heard, to finish that row's close.)
            pids.extend(e.left_pids().filter_map(|p| u32::try_from(p).ok()));
            if e.opening() {
                pids.extend(e.parts.live.iter().filter_map(|p| u32::try_from(*p).ok()));
            }
            // (The frames' host while anything is hosted or opened: a packaged app's window is ApplicationFrameHost's,
            // and a frame it swaps is heard from there.)
            let opening = e.opening();
            if opening || !e.parts.hosting.hosts.is_empty() {
                let mut kept = self.frame_hosts.borrow_mut();
                let ended: Vec<u32> = self.ended.borrow().iter().copied().collect();
                if super::frame_host::refresh(kept.as_deref(), self.was_opening.get(), opening, &ended) {
                    *kept = Some(
                        crate::process::all()
                            .into_iter()
                            .filter(|(_, exe)| exe == "applicationframehost.exe")
                            .map(|(pid, _)| pid)
                            .collect(),
                    );
                }
                pids.extend(kept.iter().flatten().copied());
            }
            self.was_opening.set(opening);
            (told, view, e.shown_window(), pids, e.shown_band(), e.pane_band())
        };
        drop(e);
        *self.desk.engine.borrow_mut() = view;
        for t in told {
            match t {
                Told::Input(v) => {
                    let _ = self.input(v);
                }
                Told::MinimizeMargin => {
                    if let Some(w) = self.anchor() {
                        w.surface.app.minimize();
                    }
                }
                Told::MaximizeMargin => {
                    if let Some(w) = self.anchor() {
                        w.surface.app.maximize();
                    }
                }
                Told::Line { warn, text } => say(warn, &format!("hosted: {}", said(&text))),
                Told::AskWindow { host, profile, role, item, parked } => {
                    self.ask_window(host, profile, role, item, parked)
                }
                Told::CloseWindow { profile, window_id } => {
                    let now = self.desk.now();
                    let done = self
                        .desk
                        .links
                        .borrow_mut()
                        .as_mut()
                        .map(|l| l.close_window(&profile, window_id, self.quitting.get(), now));
                    self.links_do(done.unwrap_or_default());
                }
            }
        }
        if let Some(w) = self.anchor() {
            w.set_hosted(shown.map(|(hwnd, _)| hwnd), self.desk.now());
            // (The covered route's band: the page's strip; changed, the shown window placed again below it.)
            if w.set_band(band) {
                let _ = self.input(json!({ "type": "pageRect", "window": w.id }));
            }
            // (The band above a stacked Chrome or Edge pane, once a covered window's is read: kept while none is hosted,
            // the page's dividers left as they are.)
            if pane_band.is_some() {
                w.set_pane_band(pane_band);
            }
        }
        if let Some(ev) = self.events.borrow_mut().as_mut() {
            ev.watch(&watched);
        }
        if let Some(exits) = self.exits.get() {
            // (A process already ended is never waited on again: its wait would end at once, again and again.)
            let ended = self.ended.borrow();
            for pid in watched.iter().filter(|p| !ended.contains(p)) {
                exits.watch(*pid);
            }
        }
        if let Some((hwnd, _)) = shown
            && self.caption_of.get() != Some(hwnd)
        {
            self.read_caption(hwnd);
        }
        self.hole();
        self.keys_front();
        self.keep_marker();
        self.tell_drawn();
        // (A hosted window gone, or a show's late watch running: looked at again soon, whatever else is heard. A
        // correction the loop guard held: looked at again as its hold ends, nothing else bringing a look then.)
        let (gone, held) = engine
            .try_borrow()
            .map(|e| (e.parts.hosting.any_gone(), e.held_until().map(|until| until - self.desk.now())))
            .unwrap_or((false, None));
        let wait = match (gone, held) {
            (true, held) => Some(held.map_or(250.0, |h| h.min(0.25) * 1000.0)),
            (false, Some(h)) => Some(h * 1000.0),
            (false, None) => None,
        };
        if let Some(wait) = wait
            && !self.look_armed.replace(true)
        {
            let weak = Rc::downgrade(self);
            self.msg.set_timer(LOOK_TIMER, wait.ceil().clamp(1.0, 1000.0) as u32 + 1, move || {
                if let Some(r) = weak.upgrade() {
                    r.msg.kill_timer(LOOK_TIMER);
                    r.look_armed.set(false);
                    r.look_soon();
                }
            });
        }
    }

    /// The shown window's caption buttons read on a worker thread (each point a capped message: an app starting up
    /// answers slowly), handed back for the window they're of (hosting/caption.rs).
    fn read_caption(&self, hwnd: i64) {
        self.caption_of.set(Some(hwnd));
        self.caption.set(None);
        let Some(tx) = self.caption_tx.get().cloned() else { return };
        std::thread::spawn(move || {
            let read = crate::hosting::caption::read(hwnd);
            tx.send((hwnd, read));
        });
    }

    /// The hole as the core cuts it: the shown window's visible frame and its caption buttons, in the page's
    /// coordinates (Margin's window's region set only when it changed).
    fn hole(&self) {
        let (Some(engine), Some(w)) = (self.engine(), self.anchor()) else { return };
        let Ok((shown, frame, several)) =
            engine.try_borrow().map(|e| (e.shown_window(), e.parts.frame, e.visible_layout()))
        else {
            return;
        };
        let px =
            |p: PxRect| Rect::new(f64::from(p.left), f64::from(p.top), f64::from(p.width()), f64::from(p.height()));
        // (A split's panes: each one's hole, within its pane, cut from its window's frame.)
        if !several.is_empty() {
            let list: Vec<margin_core::page::Shown> = several
                .iter()
                .enumerate()
                .map(|(z, (window, rect, focused, role))| margin_core::page::Shown {
                    window: *window,
                    rect: *rect,
                    z: z as i64,
                    role: *role,
                    focused: *focused,
                })
                .collect();
            let frames = several
                .iter()
                .filter_map(|(window, ..)| {
                    crate::hosting::caption::frame(*window).map(|f| (*window, frame.to_page(&px(f))))
                })
                .collect();
            w.place_visible(&list, frames);
            return;
        }
        let mut at = None;
        let mut buttons = None;
        if let Some((hwnd, _)) = shown
            && let Some(f) = crate::hosting::caption::frame(hwnd)
        {
            at = Some(frame.to_page(&px(f)));
            if self.caption_of.get() == Some(hwnd)
                && let Some(a) = self.caption.get()
            {
                buttons = Some(frame.to_page(&px(a.at(f))));
            }
        }
        w.place_hole(at, buttons);
    }

    /// Every host given back (Margin quits).
    fn give_back_all(self: &Rc<Self>) {
        let Some(engine) = self.engine() else { return };
        let backs = engine.borrow_mut().give_back_all();
        for (id, back) in backs {
            // (A browser window Margin made: closed by its copy, before the links say `bye`.)
            if let crate::hosting::GaveBack::CloseByCopy { link, window_id } = &back {
                log::note(format!("hosted: {}: closed by its copy (its window {window_id})", said(&id)));
                let now = self.desk.now();
                // (An item's popup's tabs kept in a normal window; the card's popup closed with its page, Margin's own.)
                let keep = !id.ends_with("#card");
                let done = self.desk.links.borrow_mut().as_mut().map(|l| l.close_window(link, *window_id, keep, now));
                self.links_do(done.unwrap_or_default());
                continue;
            }
            log::note(format!("hosted: {} given back: {}", said(&id), back_said(&back)));
        }
    }

    /// The session's ready tasks, in a turn of their own.
    fn soon(&self) {
        if !self.tick_queued.replace(true) {
            (self.msg.waker(TICK))();
        }
    }

    /// The one timer at the session's earliest deadline (its clock); none: none.
    fn arm(self: &Rc<Self>, deadline: Option<f64>) {
        self.msg.kill_timer(DEADLINE_TIMER);
        let Some(at) = deadline.filter(|d| d.is_finite()) else { return };
        let ms = ((at - self.desk.now()).max(0.0) * 1000.0).ceil() as u32;
        let weak = Rc::downgrade(self);
        self.msg.set_timer(DEADLINE_TIMER, ms.max(1), move || {
            let Some(r) = weak.upgrade() else { return };
            r.msg.kill_timer(DEADLINE_TIMER);
            let due = r.desk.now().max(at);
            let o = r.session().tick(due);
            r.drive(o);
        });
    }

    fn input(self: &Rc<Self>, v: Value) -> Out {
        let o = self.session().input(&v);
        let reply = o.clone();
        self.drive(o);
        reply
    }

    /// What every window draws, again (once the session's or the library's call is over).
    fn draw(&self) {
        self.desk.dirty.set(false);
        let tail = self.tail();
        for w in self.desk.windows.borrow().clone() {
            let state = self.session().state_text(&self.library, &tail, Some(w.id));
            let theme = self.theme_of(w.id);
            w.draw(&state, theme.as_deref());
        }
        self.tell_profiles();
    }

    /// Chrome's and Edge's profiles' names told to Margin's page when they changed (`profiles`: New Space's profile
    /// menu, a space's tooltip; the Mac's ShellProfiles.swift `profilesJSON`): each browser's profiles Margin knows,
    /// refreshed with the copies linked now and the library's spaces in it (margin-core's `BrowserProfiles`, named as
    /// it names them: the browser's own name for the profile from its `Local State` when Margin knows the copy's
    /// folder, else a name typed in an earlier version, else "Profile N"), saved in that browser's data folder.
    fn tell_profiles(&self) {
        let linked = self.desk.links.borrow().as_ref().map(|l| l.linked()).unwrap_or_default();
        let spaces = self.library.live("spaces");
        let mut browsers: BTreeSet<String> = linked.iter().map(|(b, _)| b.clone()).collect();
        let mut by_space: BTreeMap<String, HashMap<String, Vec<(f64, String)>>> = BTreeMap::new();
        for (id, s) in &spaces {
            let browser = s.get("browser").and_then(Value::as_str).unwrap_or("");
            let Some(profile) = s.get("profile").and_then(Value::as_str).filter(|p| !p.is_empty()) else { continue };
            if !hosts_browser(browser) {
                continue;
            }
            browsers.insert(browser.to_owned());
            let order = s.get("order").and_then(Value::as_f64).unwrap_or(0.0);
            by_space
                .entry(browser.to_owned())
                .or_default()
                .entry(profile.to_owned())
                .or_default()
                .push((order, id.clone()));
        }
        browsers.retain(|b| hosts_browser(b));
        let mut names = Map::new();
        {
            let mut all = self.browser_profiles.borrow_mut();
            for b in &browsers {
                let bp = all.entry(b.clone()).or_insert_with(|| {
                    margin_core::data::profiles::BrowserProfiles::new(b.clone(), Some(&self.data_root))
                });
                let mut spaces: HashMap<String, Vec<String>> = HashMap::new();
                for (profile, mut list) in by_space.remove(b).unwrap_or_default() {
                    list.sort_by(|x, y| x.0.total_cmp(&y.0));
                    spaces.insert(profile, list.into_iter().map(|(_, id)| id).collect());
                }
                let up: HashSet<String> = linked.iter().filter(|(lb, _)| lb == b).map(|(_, p)| p.clone()).collect();
                bp.refresh(&spaces, &up);
                if let Some(names) = self.local_names(b) {
                    bp.use_browser_names(names);
                }
                for n in bp.take_log() {
                    log::note(format!("hosted: {b}'s profiles: {}", n.text));
                }
                let list: Map<String, Value> =
                    bp.profiles().into_iter().map(|p| (p.clone(), Value::String(bp.name(&p)))).collect();
                names.insert(b.clone(), Value::Object(list));
            }
        }
        let message = json!({ "type": "profiles", "profiles": { "names": names, "fallback": {} } }).to_string();
        if self.profiles_said.borrow().as_deref() == Some(message.as_str()) {
            return;
        }
        let ready: Vec<_> = self.desk.windows.borrow().iter().filter(|w| w.ready()).cloned().collect();
        if ready.is_empty() {
            return;
        }
        for w in ready {
            w.tell(&message);
        }
        *self.profiles_said.borrow_mut() = Some(message);
    }

    /// Opening at sign-in as the page draws it (margin-core `sign_in::drawn`): Windows' registration read now, never
    /// kept. Nothing for a test run that named no key.
    fn sign_in_drawn(&self) -> margin_core::json::Object {
        let Some(keys) = &self.sign_in else { return margin_core::json::Object::new() };
        let (value, off) = crate::instance::read_sign_in(keys);
        let here = crate::instance::run_command(&self.exe);
        sign_in::drawn(sign_in::registered(value.as_deref(), &here, crate::args::LOGIN_FLAG), off)
    }

    /// Settings' switch turned on or off: what the core asks of Windows, done and said (turned off in Windows' Startup
    /// settings: left there).
    fn sign_in_asked(&self, on: bool) {
        let Some(keys) = &self.sign_in else { return };
        let (value, off) = crate::instance::read_sign_in(keys);
        let here = crate::instance::run_command(&self.exe);
        let now = sign_in::registered(value.as_deref(), &here, crate::args::LOGIN_FLAG);
        let done = match sign_in::asked(on, now, off) {
            sign_in::Ask::Write => crate::instance::set_sign_in(keys, true, &self.exe).map(|()| "on"),
            sign_in::Ask::Remove => crate::instance::set_sign_in(keys, false, &self.exe).map(|()| "off"),
            sign_in::Ask::Nothing => Ok(if off { "left to Windows' Startup settings" } else { "as it was" }),
        };
        match done {
            Ok(said) => log::note(format!("hosted: opening at sign-in {said}")),
            Err(e) => log::warn(format!("hosted: opening at sign-in not changed: {e}")),
        }
    }

    /// The links from other apps waiting (this Margin's own start's, or a later launch's): Margin's window shown and
    /// each handed to the session's `openLink` (margin-core session/links.rs: a link rule's space, else the window's;
    /// kept until a window's opened). Addresses never logged.
    fn open_links(self: &Rc<Self>) {
        let links = std::mem::take(&mut *self.links_came.borrow_mut());
        if links.is_empty() {
            return;
        }
        log::note(format!("hosted: {} link(s) from another app: opened in Margin", links.len()));
        self.show_asked();
        for url in links {
            let _ = self.input(json!({ "type": "call", "flow": "openLink", "args": { "url": url, "window": null } }));
        }
    }

    /// Whether Windows says Margin is the default browser, read again (Margin came to the front: it may have been
    /// changed in Settings): drawn again when it changed.
    fn read_default_browser(&self) {
        let now = crate::browser::is_default(crate::browser::https_class().as_deref());
        if self.default_browser.replace(now) != now {
            log::note(format!(
                "hosted: Margin {} the default browser now (Windows' setting)",
                if now { "is" } else { "isn't" }
            ));
            self.settings_changed();
            self.draw();
        }
    }

    /// Settings' switch, or the question's Use Margin: Windows lets only the person choose the default browser, so its
    /// own page is opened (on: Margin's, where they choose Set default; off: Default apps, to pick another). A test
    /// run's never opened, said.
    fn default_browser_asked(&self, on: bool) {
        let page = if on { crate::browser::SETTINGS_PAGE } else { crate::browser::DEFAULT_APPS };
        let persons =
            self.browser.as_ref().is_some_and(|k| crate::browser::browser_keys(None, false).as_ref() == Some(k));
        if !persons {
            return log::note(format!("hosted: default browser: Windows Settings not opened at {page} (a test run)"));
        }
        match crate::browser::open_settings(page) {
            Ok(()) => log::note(format!("hosted: default browser: Windows Settings opened at {page}")),
            Err(e) => log::warn(format!("hosted: default browser: Windows Settings not opened ({e})")),
        }
    }

    /// A later launch's (the person opened Margin while it ran): Margin's window shown (kept out of sight at sign-in),
    /// restored and brought to the front.
    fn show_asked(&self) {
        let was_hidden = self.hidden.replace(false);
        log::note(format!(
            "hosted: Margin opened again: its window {}",
            if was_hidden { "shown" } else { "brought to the front" }
        ));
        if let Some(w) = self.desk.front_window() {
            w.surface.app.bring_forward();
        }
    }

    /// The page's picture request (`backgroundChoose`: the picker; `backgroundAdd { bytes }`: a file dropped on its
    /// picker), carried out on a thread of its own and answered when it's done (`picture_done`).
    fn picture_asked(&self, kind: &str, payload: &Map<String, Value>, reply: crate::webview::Reply) {
        let answer = |v: Value| Value::String(v.to_string());
        let from = if kind == "backgroundChoose" {
            if self.picking.replace(true) {
                return reply.ok(answer(json!({ "ok": false, "error": "A picker is open already." })));
            }
            PictureFrom::Picker {
                owner: self
                    .desk
                    .window_or_front(payload.get("windowId").and_then(Value::as_i64))
                    .map_or(0, |w| w.surface.app.hwnd().0 as isize),
            }
        } else {
            match payload.get("bytes").and_then(Value::as_str) {
                Some(text) => PictureFrom::Dropped(text.to_owned()),
                None => return reply.ok(answer(json!({ "ok": false, "error": crate::pictures::UNREADABLE }))),
            }
        };
        let choose = matches!(from, PictureFrom::Picker { .. });
        let Some(tx) = self.picture_tx.get().cloned() else {
            if choose {
                self.picking.set(false);
            }
            return reply.ok(answer(json!({ "ok": false, "error": crate::pictures::UNREADABLE })));
        };
        let call = self.next_picture.get();
        self.next_picture.set(call + 1);
        self.picture_calls.borrow_mut().insert(call, (reply, choose));
        let root = self.pictures_root.clone();
        let spawned = std::thread::Builder::new()
            .name("margin-picture".into())
            .spawn(move || tx.send((call, picture_made(from, root))));
        if let Err(e) = spawned {
            log::warn(format!("hosted: the picture's thread couldn't start: {e}"));
            if choose {
                self.picking.set(false);
            }
            if let Some((r, _)) = self.picture_calls.borrow_mut().remove(&call) {
                r.ok(answer(json!({ "ok": false, "error": crate::pictures::UNREADABLE })));
            }
        }
    }

    /// A picture request's thread done: its answer to the page (`{ ok, result: { id } }`, `{ ok, result: null }` for a
    /// picker closed with nothing, `{ ok: false, error }`), said in the log by what happened, never a name or path.
    fn picture_done(&self, call: u64, picked: Picked) {
        let Some((reply, choose)) = self.picture_calls.borrow_mut().remove(&call) else { return };
        if choose {
            self.picking.set(false);
        }
        let answer = match picked {
            Picked::Kept(id) => {
                log::note("hosted: backgrounds: a picture kept");
                json!({ "ok": true, "result": { "id": id } })
            }
            Picked::Cancelled => {
                log::note("hosted: backgrounds: the picker closed with nothing chosen");
                json!({ "ok": true, "result": null })
            }
            Picked::Refused(words) => {
                log::note("hosted: backgrounds: a picture refused");
                json!({ "ok": false, "error": words })
            }
        };
        reply.ok(Value::String(answer.to_string()));
    }

    /// A browser's own names for its profiles (its `Local State`, read only: margin-core's `local_state_names`), each
    /// with the copy learned to be that folder's; read again only when the file or the folders learned changed. None:
    /// none read (no such browser here).
    fn local_names(&self, browser: &str) -> Option<Vec<margin_core::data::profiles::ReadProfile>> {
        let (dir, _) = crate::chromium::user_data(browser)?;
        let path = dir.join("Local State");
        let written = std::fs::metadata(&path).and_then(|m| m.modified()).ok()?;
        let starter = self.starter.borrow();
        let folders = starter.folders().text();
        let mut kept = self.local_states.borrow_mut();
        if let Some(k) = kept.get(browser).filter(|k| k.written == written && k.folders == folders) {
            return Some(k.names.clone());
        }
        let text = std::fs::read_to_string(&path).ok()?;
        let names = margin_core::host::browser_start::local_state_names(&text, browser, starter.folders());
        kept.insert(browser.to_owned(), LocalNames { written, folders, names: names.clone() });
        Some(names)
    }

    /// What a window's draw takes from the source: the settings and icons spliced into the state, and the theme's
    /// package for the space it shows (the source let go before the session is read).
    fn drawn(&self, window: i64) -> (String, Option<String>) {
        (self.tail(), self.theme_of(window))
    }

    /// What every window's draw splices into the state: the settings (Windows' own, opening at sign-in, laid over) and
    /// the site icons.
    fn tail(&self) -> String {
        let mut extra = self.sign_in_drawn();
        extra.extend(self.browser_drawn());
        self.source.borrow().tail(&self.library, &extra)
    }

    /// The theme's package a window draws, for the space it shows.
    fn theme_of(&self, window: i64) -> Option<String> {
        let space = self.library.space_theme(window);
        self.source.borrow_mut().theme(&self.library, space.as_deref())
    }

    /// A theme asked for by Margin's page (the core's `theme` route; ShellThemes.swift's, as far as Windows goes):
    /// `theme.import` the picker (on its own thread), what was chosen read within the core's caps and handed to the page
    /// (`themeFile`); `theme.save` a theme the page checked stored and chosen in Margin's settings; `theme.remove` gone,
    /// Margin's settings back to Arcadia when it was the one chosen. Load Unpacked and the theme store: not on Windows
    /// yet. The log says what happened and sizes, never names, paths or content.
    fn theme_asked(self: &Rc<Self>, name: &str, payload: &Map<String, Value>) {
        let say = |t: &str| log::note(format!("hosted: {t}"));
        match name {
            "theme.import" => {
                if self.picking.replace(true) {
                    return;
                }
                let Some(tx) = self.theme_tx.get().cloned() else { return self.picking.set(false) };
                let asking = self.desk.window_or_front(payload.get("windowId").and_then(Value::as_i64));
                self.theme_window.set(asking.as_ref().map(|w| w.id));
                let owner = asking.map_or(0, |w| w.surface.app.hwnd().0 as isize);
                let spawned = std::thread::Builder::new().name("margin-theme-picker".into()).spawn(move || {
                    let chosen = crate::picker::pick(owner, &crate::picker::THEME);
                    tx.send(
                        chosen.map(|p| margin_core::data::themes::read_chosen(&crate::picker::chosen_theme_path(&p))),
                    );
                });
                if let Err(e) = spawned {
                    self.picking.set(false);
                    log::warn(format!("hosted: the theme picker couldn't start: {e}"));
                }
            }
            "theme.save" => {
                let Some(value) = payload.get("value").and_then(Value::as_object) else { return };
                if payload.get("link").is_some() || payload.get("linked").is_some() || payload.get("store").is_some() {
                    return say("themes: Load Unpacked and the theme store aren't on Windows yet");
                }
                let saved = self.source.borrow_mut().save_theme(value, (self.desk.now() * 1000.0).round());
                match saved {
                    Ok((id, bytes)) => {
                        say(&format!("themes: one stored ({bytes} bytes)"));
                        self.themes_changed();
                        // (For one space, the theme store's: that space's theme, Margin's own settings as they were.)
                        if let Some(space) = payload.get("space").and_then(Value::as_str) {
                            let its = json!({ "spaceId": space, "theme": id });
                            let done = self.library.perform("setSpaceTheme", &its);
                            if !done.outcome.requests.is_empty() {
                                self.input(json!({ "type": "edited" }));
                            }
                            return self.draw();
                        }
                        let patch = json!({ "patch": { "theme": id } });
                        let patch = patch.as_object().cloned().unwrap_or_default();
                        if self.source.borrow_mut().perform(&self.library, "updateSettings", &patch, wall_ms(), &say) {
                            self.settings_changed();
                            self.draw();
                        }
                    }
                    Err(e) => {
                        log::warn(format!("hosted: themes: one refused for storing: {e}"));
                        let message = json!({ "type": "themeSaved", "ok": false, "error": format!("Margin couldn\u{2019}t keep that theme ({e}).") });
                        if let Some(w) = self.desk.window_or_front(payload.get("windowId").and_then(Value::as_i64)) {
                            w.tell(&message.to_string());
                        }
                    }
                }
            }
            "theme.remove" => {
                let Some(id) =
                    payload.get("id").and_then(Value::as_str).filter(|id| margin_core::data::themes::id_ok(id))
                else {
                    return;
                };
                let removed = self.source.borrow_mut().remove_theme(&self.library, id, wall_ms(), &say);
                match removed {
                    Ok((false, _)) => {}
                    Ok((true, chosen)) => {
                        say("themes: one removed");
                        self.themes_changed();
                        if chosen {
                            self.settings_changed();
                        }
                        self.draw(); // (a space that had it has Margin's: `remove_theme`)
                    }
                    Err(e) => log::warn(format!("hosted: themes: one couldn't be removed: {e}")),
                }
            }
            _ => say(&format!("{name}: not on Windows yet")),
        }
    }

    /// The theme picker's choice read: to Margin's page (its `themeFile`), or nothing chosen.
    fn theme_picked(&self, file: Option<margin_core::data::themes::ThemeFile>) {
        let window = self.desk.window_or_front(self.theme_window.take());
        let answer = match &file {
            Some(file) => {
                log::note(format!("hosted: themes: a {} read ({} bytes)", file.kind, file.bytes));
                file.message.to_string()
            }
            // (Its line said to choose one: ShellThemes.swift's.)
            None => {
                log::note("hosted: themes: the picker closed with nothing chosen");
                json!({ "type": "themeStoreResult", "key": "themeImport", "ok": true }).to_string()
            }
        };
        if let Some(w) = window {
            w.tell(&answer);
        }
    }

    /// The imported themes' list told to the library, and to Margin's page again (Settings lists them).
    fn themes_changed(&self) {
        self.source.borrow().say_themes(&self.library);
        let list = self.source.borrow().themes_list();
        for w in self.desk.windows.borrow().clone() {
            w.tell(&format!(r#"{{"type":"themes","list":{list}}}"#));
        }
    }

    /// The settings the session reads (its `settings` port), again, Margin as the default browser among them (the
    /// core's one question reads it: links.rs).
    fn settings_changed(&self) {
        let mut settings = self.source.borrow().settings(&self.library);
        settings.extend(self.browser_drawn());
        *self.desk.settings.borrow_mut() = Value::Object(settings);
    }

    /// Margin as the default browser as Windows says it (read at the start and when Margin comes to the front), never
    /// kept. Nothing for a test run that registered nothing.
    fn browser_drawn(&self) -> margin_core::json::Object {
        let mut o = margin_core::json::Object::new();
        if self.browser.is_some() {
            o.insert("defaultBrowser".into(), Value::Bool(self.default_browser.get()));
        }
        o
    }

    fn hello(&self, w: &MarginWindow<WinSurface>) -> String {
        let (tail, theme) = self.drawn(w.id);
        let state = self.session().state_text(&self.library, &tail, Some(w.id));
        let themes = self.source.borrow().themes_list();
        let apps = self.apps.borrow();
        w.hello(&Facts { state: &state, themes: &themes, apps: &apps, theme: theme.as_deref(), browser: "" })
    }

    /// A request the UI makes (its `send`, or an ask of its source), routed by the core (session/ui.rs) and carried
    /// out as the Mac's LibraryWindowSource carries it out. The answer as the page reads it (JSON text, or null).
    fn ui(self: &Rc<Self>, kind: &str, payload: Map<String, Value>) -> Value {
        // (Margin's own window in full screen over its monitor, or back: its page told (its windows' list), its hosted
        // windows following its page area as it lays it out.)
        if kind == "toggleFullscreen" {
            let asking = self.desk.window_or_front(payload.get("windowId").and_then(Value::as_i64));
            let Some(w) = asking else { return json!({ "ok": false, "error": "no window" }) };
            let on = w.surface.app.toggle_full_screen();
            log::note(format!("hosted: Margin's window {}", if on { "in full screen" } else { "out of full screen" }));
            self.draw();
            return json!({ "ok": true, "result": on });
        }
        let out = self.input(json!({ "type": "ui", "kind": kind, "payload": payload }));
        let reply = out.reply.unwrap_or(Value::Null);
        let field = |k: &str| reply.get(k).cloned();
        match reply.get("route").and_then(Value::as_str) {
            Some("answer") => {
                // (A text for the clipboard beside the answer: Copy Link and the like.)
                if let Some(text) = reply.get("pasteboard").and_then(Value::as_str)
                    && !crate::win::copy_text(text)
                {
                    log::warn("hosted: the clipboard couldn't be written");
                }
                field("value").unwrap_or(Value::Null)
            }
            Some("perform") => {
                let action = reply.get("action").and_then(Value::as_str).unwrap_or(kind).to_owned();
                let payload = field("payload").unwrap_or_else(|| json!({}));
                let done = self.library.perform(&action, &payload);
                // (Its requests reached the session inside the perform: what they left, carried out.)
                if !done.outcome.requests.is_empty() {
                    self.input(json!({ "type": "edited" }));
                }
                // (A setting or a theme's change taken back, or changed in the list: as when Settings changes one.)
                if ["settings", "themeSettings", "madeThemes"].iter().any(|c| done.changed.contains(*c)) {
                    self.settings_changed();
                    let _ = self.input(json!({ "type": "settingsChanged" }));
                    self.keys_from_settings();
                    self.draw();
                }
                if done.outcome.ok {
                    json!({ "ok": true, "result": done.outcome.result })
                } else {
                    json!({ "ok": false, "error": done.outcome.error.unwrap_or_else(|| "refused".into()) })
                }
            }
            Some("settings") => {
                let kind = reply.get("kind").and_then(Value::as_str).unwrap_or(kind).to_owned();
                let payload = reply.get("payload").and_then(Value::as_object).cloned().unwrap_or_default();
                let say = |t: &str| log::note(format!("hosted: {t}"));
                // (Opening at sign-in: Windows' own registration, asked of it, never kept: sign_in.rs.)
                let asked = (kind == "updateSettings")
                    .then(|| payload.get("patch").and_then(|p| p.get(sign_in::SETTING)).and_then(Value::as_bool))
                    .flatten();
                if let Some(on) = asked {
                    self.sign_in_asked(on);
                }
                // (Margin as the default browser: Windows' own setting, its page opened, never kept: browser.rs.)
                let browser = (kind == "updateSettings")
                    .then(|| payload.get("patch").and_then(|p| p.get("defaultBrowser")).and_then(Value::as_bool))
                    .flatten();
                if let Some(on) = browser {
                    self.default_browser_asked(on);
                }
                let changed = self.source.borrow_mut().perform(&self.library, &kind, &payload, wall_ms(), &say);
                // (The switch drawn back as Windows says it now: the person may not choose Margin there.)
                if (asked.is_some() || browser.is_some()) && !changed {
                    self.draw();
                }
                if changed {
                    self.settings_changed();
                    // (The copies' page features follow Margin's own settings: core page_settings.rs.)
                    let _ = self.input(json!({ "type": "settingsChanged" }));
                    self.keys_from_settings();
                    self.draw();
                }
                Value::Null
            }
            Some("theme") => {
                let name = reply.get("name").and_then(Value::as_str).unwrap_or(kind).to_owned();
                let payload = reply.get("payload").and_then(Value::as_object).cloned().unwrap_or_default();
                self.theme_asked(&name, &payload);
                Value::Null
            }
            Some("suggest") => field("value").unwrap_or(Value::Null),
            // (The command bar's New Window, the page's: from the window that asked.)
            Some("newWindow") => {
                let from = payload.get("fromWindowId").or(payload.get("windowId")).and_then(Value::as_i64);
                self.new_window(from);
                json!({ "ok": true, "result": null })
            }
            _ => Value::Null,
        }
    }

    /// The Margin window the engine hosts in (else the one that hosts, the one in front).
    fn anchor(&self) -> Option<Rc<MarginWindow<WinSurface>>> {
        self.desk.window(self.engine_window.get()).or_else(|| self.desk.hosting_window())
    }

    /// The engine pointed at Margin window `window` (an operation there: the Mac's `marginWindow` set at each open,
    /// layout and prepare): its z-order anchor, its frame and work area; the window it hosted in before left with no
    /// hole and nothing hosted.
    fn retarget(&self, window: i64) {
        if window == self.engine_window.get() {
            return;
        }
        let (Some(engine), Some(w)) = (self.engine(), self.desk.window(window)) else { return };
        let Ok(mut e) = engine.try_borrow_mut() else { return };
        e.parts.hosting.margin = w.surface.app.hwnd().0 as isize as i64;
        drop(e);
        if let Some(old) = self.desk.window(self.engine_window.replace(window)) {
            old.place_hole(None, None);
            old.set_hosted(None, self.desk.now());
        }
        log::note(format!("hosted: the engine hosts in Margin's window {window} now"));
    }

    /// New Window (Ctrl+N, the command bar's, the page's): the next id, cascaded from the window in front, its page, the
    /// session told (`windowOpened { window, from }`: margin-core's window_space.rs gives it the space of `from`).
    fn new_window(self: &Rc<Self>, from: Option<i64>) {
        let id = self.next_window.get();
        let app = match AppWindow::create("Margin", true, 1100.0, 680.0) {
            Ok(a) => Rc::new(a),
            Err(e) => return log::warn(format!("hosted: a new Margin window wasn't made: {e}")),
        };
        self.next_window.set(id + 1);
        // (Cascaded: 32 px right and down of the window it came from, else the one in front, as big as it.)
        if let Some(at) = from.and_then(|f| self.desk.window(f)).or_else(|| self.desk.front_window()) {
            let mut r = RECT::default();
            // SAFETY: our windows; a RECT to fill, then the new one placed (never activated by this call).
            unsafe {
                if GetWindowRect(at.surface.app.hwnd(), &mut r).is_ok() {
                    let _ = windows::Win32::UI::WindowsAndMessaging::SetWindowPos(
                        app.hwnd(),
                        None,
                        r.left + 32,
                        r.top + 32,
                        r.right - r.left,
                        r.bottom - r.top,
                        windows::Win32::UI::WindowsAndMessaging::SWP_NOZORDER
                            | windows::Win32::UI::WindowsAndMessaging::SWP_NOACTIVATE,
                    );
                }
            }
        }
        add_window(self, id, app);
        let mut opened = json!({ "type": "windowOpened", "window": id });
        if let Some(f) = from {
            opened["from"] = json!(f);
        }
        let _ = self.input(opened);
        log::note(format!("hosted: Margin's window {id} opened (New Window)"));
        self.draw();
    }

    /// A Margin window's close asked (its close button, Alt+F4 on its frame): the last one quits Margin, as before;
    /// another is held while what it shows is parked (`windowClosing`, its `then` answered by a `Done`), then closed;
    /// at most `CLOSE_HOLD_MS` (said in the log as it's held).
    fn close_asked(self: &Rc<Self>, window: i64) {
        if self.desk.windows.borrow().len() <= 1 {
            return self.quit("its window closed");
        }
        if self.closing.borrow().values().any(|w| *w == window) {
            return; // (asked again while it's held: the one hold answers both)
        }
        let then = self.next_then.get();
        self.next_then.set(then + 1);
        self.closing.borrow_mut().insert(then, window);
        let reply = self.input(json!({ "type": "windowClosing", "window": window, "then": then }));
        if reply.reply != Some(Value::Bool(true)) {
            self.closing.borrow_mut().remove(&then);
            return self.close_window(window);
        }
        log::note(format!("hosted: Margin's window {window}: its close held at most {CLOSE_HOLD_MS} ms"));
        let weak = Rc::downgrade(self);
        self.msg.set_timer(close_timer(window), CLOSE_HOLD_MS, move || {
            let Some(r) = weak.upgrade() else { return };
            r.msg.kill_timer(close_timer(window));
            let held = r.closing.borrow().iter().find(|(_, w)| **w == window).map(|(t, _)| *t);
            if let Some(then) = held {
                r.closing.borrow_mut().remove(&then);
                log::note(format!("hosted: Margin's window {window}: its park took too long: closed"));
                r.close_window(window);
            }
        });
    }

    /// A Margin window gone (not the last): out of the desk, its timers stopped, its window destroyed, the session told
    /// (`windowClosed`, by the person: its space forgotten while another is open); the engine's anchor moved to the
    /// window in front.
    fn close_window(self: &Rc<Self>, window: i64) {
        let Some(w) = self.desk.window(window) else { return };
        self.msg.kill_timer(grace_timer(window));
        self.msg.kill_timer(close_timer(window));
        self.desk.windows.borrow_mut().retain(|x| x.id != window);
        if self.desk.front.get() == Some(window) {
            self.desk.front.set(None);
        }
        let _ = self.input(json!({ "type": "windowClosed", "window": window }));
        if self.engine_window.get() == window
            && let Some(next) = self.desk.front_window()
        {
            self.retarget(next.id);
        }
        w.surface.web.borrow_mut().take();
        w.surface.app.destroy();
        log::note(format!(
            "hosted: Margin's window {window} closed ({} open, Margin keeps running)",
            self.desk.windows.borrow().len()
        ));
        self.draw();
    }

    /// Margin's window in front on the virtual desktop shown (true when it can't be read).
    fn on_desktop(&self) -> bool {
        let Some(w) = self.desk.front_window() else { return false };
        // SAFETY: COM on the UI thread (an apartment since launch); a window of ours, alive.
        let manager = self.desktops.get_or_init(|| unsafe {
            CoCreateInstance::<_, IVirtualDesktopManager>(&VirtualDesktopManager, None, CLSCTX_ALL).ok()
        });
        // SAFETY: as above.
        manager
            .as_ref()
            .and_then(|m| unsafe { m.IsWindowOnCurrentVirtualDesktop(w.surface.app.hwnd()) }.ok())
            .is_none_or(|b| b.as_bool())
    }

    /// Margin's keys from its settings again (a key changed in its Settings, or Reset): held at once while they're
    /// held, the old combinations let go (keys.rs `rebind`); let go now, kept for the next hold.
    fn keys_from_settings(&self) {
        let next = self.source.borrow().key_bindings(&self.library);
        let os = self.hotkeys.get().map(|h| WinKeys(h.clone()));
        let failed = super::keys::rebind(&mut self.keys.borrow_mut(), os.as_ref(), next);
        log::note(format!(
            "hosted: Margin's keys from its settings again ({} held)",
            self.keys.borrow().bindings().len()
        ));
        for why in failed {
            log::warn(format!("hosted: {why}: another app's, not Margin's"));
        }
    }

    /// Margin's keys held or let go by what's in front now (margin-core's `hosted_active`).
    fn keys_front(&self) {
        let Some(hotkeys) = self.hotkeys.get() else { return };
        let open = !self.desk.windows.borrow().is_empty();
        // (The window in front read now, not only the last event's: an event from a window that never really took the
        // front (seen on the PC: another app's popup) let go of Margin's keys, and Margin's own window, active all
        // along, never said it was again.)
        // SAFETY: plain reads; a null window when none is in front.
        let (fg, fg_pid) = unsafe {
            let h = GetForegroundWindow();
            let mut pid = 0u32;
            windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(h, Some(&mut pid));
            (h.0 as isize, pid)
        };
        if fg != 0 && fg_pid != 0 {
            self.front_hwnd.set(fg);
            self.front_pid.set(Some(fg_pid));
        }
        // (A hosted window in front: the one the engine shows, by its window: a packaged app's frame isn't its process'.
        // The engine busy in a call of its own (it reacts to the same change in front: seen on the PC, a hosted Edge item
        // brought to the front let Margin's keys go and nothing took them back): nothing decided now, looked at again
        // once that call is over.)
        let shown = match self.engine() {
            Some(e) => match e.try_borrow() {
                Ok(e) => e.shown_window(),
                Err(_) => return (self.msg.waker(KEYS))(),
            },
            None => None,
        };
        let hosted = shown.is_some_and(|(hwnd, _)| hwnd as isize == self.front_hwnd.get());
        let front = super::keys::front(self.front_pid.get(), std::process::id(), hosted, open, self.on_desktop());
        let active = hosted_active(front);
        // (In front, for its buttons' look: Margin's window, or the one what's in front is shown in.)
        let in_front = self.desk.front.get().unwrap_or(self.engine_window.get());
        for w in self.desk.windows.borrow().clone() {
            let on = active && w.id == in_front;
            if w.surface.focused.replace(on) != on {
                w.say_windows();
            }
        }
        let os = WinKeys(hotkeys.clone());
        let mut registrar = Registrar { keys: &os, failed: Vec::new() };
        let was = self.keys.borrow().is_active();
        self.keys.borrow_mut().set_active(&mut registrar, active);
        if was != active {
            log::note(format!(
                "hosted: Margin's keys {}",
                if active { "held: Margin in front" } else { "let go: another app in front" }
            ));
            // (Its web views' memory follows the same change: low while another app is in front, 2026-12-03's 6f.)
            for w in self.desk.windows.borrow().clone() {
                if let Some(web) = w.surface.web.borrow().as_ref() {
                    web.set_memory_low(!active);
                }
            }
        }
        // The quit guard (Alt+F4: Margin's quit prompt first), by the core's gate and the kept setting.
        let asks = self.source.borrow().asks_before_quit();
        let guard = guards_quit(front, asks, false);
        let had = self.keys.borrow().guards_quit();
        self.keys.borrow_mut().set_quit_guard(&mut registrar, guard);
        if had != guard {
            log::note(format!(
                "hosted: Alt+F4 {}",
                if guard { "asks Margin's quit first" } else { "the front window's own" }
            ));
        }
        // The hosted app's own keys Margin holds (Ctrl+F4: margin-core `app_key_combo`), by the core's gate.
        let app_keys = guards_app_keys(front, false);
        let had = self.keys.borrow().guards_app_keys();
        self.keys.borrow_mut().set_app_key_guard(&mut registrar, app_keys);
        if had != app_keys {
            log::note(format!(
                "hosted: Ctrl+F4 {}",
                if app_keys { "Margin's Close Tab (a hosted app in front)" } else { "the front window's own" }
            ));
        }
        // (Each key another app holds said once, not at every change of the front window.)
        for why in registrar.failed {
            if self.held_said.borrow_mut().insert(why.clone()) {
                log::warn(format!("hosted: {why}: another app's, not Margin's"));
            }
        }
    }

    /// One of Margin's keys pressed (or the keyboard's repeat of one): told to the session, its answer carried out;
    /// the quit key to the quit prompt.
    fn key_hit(self: &Rc<Self>, hit: HotKeyHit) {
        let now = self.desk.now();
        self.key_at.set(wall_ms());
        let pressed = {
            let mut keys = self.keys.borrow_mut();
            if hit.repeat { keys.os_repeat(hit.id).map(Hit::Command) } else { keys.press(hit.id, now) }
        };
        let run = match pressed {
            Some(Hit::Command(run)) => run,
            Some(Hit::Quit { .. }) => return self.quit_key(),
            Some(Hit::AppKey(key)) => return self.app_key(key),
            // (No quick windows on Windows yet: its key is never held there.)
            Some(Hit::QuickOpen) | None => return,
        };
        let out = self.input(super::keys::run_key(run));
        match super::keys::reply(out.reply.as_ref().unwrap_or(&Value::Null)) {
            KeyDo::Push { window, text } => {
                if let Some(w) = self.desk.window(window) {
                    w.tell(&text);
                }
            }
            KeyDo::Refused(why) => log::note(format!("hosted: {} not now: {why}", run.command.name())),
            KeyDo::NewWindow => {
                let from = self.desk.front.get();
                self.new_window(from);
            }
            KeyDo::Nothing => {}
        }
    }

    /// Whether a key of Margin's own was pressed within the last second (its field's keyboard follows it).
    fn key_just_pressed(&self) -> bool {
        wall_ms() - self.key_at.get() < KEY_FIELD_MS
    }

    /// A hosted app's own key Margin took (Ctrl+F4 on Windows: margin-core `app_key_combo`), in the window of its that
    /// has the keys: told to the session, its answer carried out (Margin's Close Tab in that window, or nothing).
    fn app_key(self: &Rc<Self>, key: margin_core::shortcuts::AppKey) {
        let shown = self.engine().and_then(|e| {
            e.try_borrow().ok().and_then(|e| e.shown().map(str::to_owned).zip(e.shown_window().map(|(w, _)| w)))
        });
        // (The window Margin hosts has the keys when it's the one in front; else another of its, unread.)
        let hosted = shown.filter(|(_, w)| *w as isize == self.front_hwnd.get()).map(|(id, _)| id);
        let out = self.input(super::keys::app_key_input(key, hosted.as_deref()));
        let name =
            margin_core::shortcuts::app_key_combo(key, Os::Windows).map_or_else(|| key.name().to_owned(), |c| c.text());
        match super::keys::app_key_reply(out.reply.as_ref().unwrap_or(&Value::Null)) {
            AppKeyDo::CloseTab { window } => {
                if self.desk.window(window).is_some_and(|w| w.close_selection()) {
                    return;
                }
                let answer =
                    self.ui("closeTab", json!({ "windowId": window }).as_object().cloned().unwrap_or_default());
                log::note(format!("hosted: {name} in the hosted app: Margin's Close Tab ({answer})"));
            }
            AppKeyDo::Nothing(why) => log::note(format!("hosted: {name} in the hosted app: {why}")),
        }
    }

    /// The quit key (Alt+F4 behind the guard): the prompt's Quit if it's up, Margin's quit at once with asking off,
    /// else the prompt (margin-core `asks`).
    fn quit_key(self: &Rc<Self>) {
        let up = self.quit_prompt.borrow().is_some();
        match super::keys::quit_key(up, self.source.borrow().asks_before_quit()) {
            QuitKey::Choose(choice) => self.chosen(choice),
            QuitKey::QuitNow => self.quit("Alt+F4, asking off"),
            QuitKey::Prompt => self.show_quit_prompt(),
        }
    }

    /// Ctrl+W in Margin's own page: its Close Tab in its window, as the Mac's menu asks its source (`closeTab` with the
    /// window only: the session closes the item it shows, margin-core session/ui.rs).
    fn close_key(self: &Rc<Self>, window: i64) {
        if self.desk.window(window).is_some_and(|w| w.close_selection()) {
            return;
        }
        let answer = self.ui("closeTab", json!({ "windowId": window }).as_object().cloned().unwrap_or_default());
        log::note(format!("hosted: Ctrl+W in Margin's window: its Close Tab ({answer})"));
    }

    /// Margin's quit prompt in a window of its own (an overlay window: not in Alt+Tab), centred a little above the
    /// middle of Margin's window and just above it, so above whatever it hosts; its page app/shared/ui/quit-prompt.html,
    /// its words margin-core's (`QuitSummary::note`). It takes the keys; losing them is `Left`.
    fn show_quit_prompt(self: &Rc<Self>) {
        // (Over the window that hosts, else the one in front: the Mac's ShellQuit.swift.)
        let (Some(env), Some(w)) = (self.env.get().cloned(), self.desk.hosting_window()) else {
            return log::warn("hosted: no web view: no quit prompt, Margin stays");
        };
        // (The counts are the engine's, step 6b-2: none hosted or opened yet.)
        let note = QuitSummary::default().note();
        let overlay = match Overlay::create() {
            Ok(o) => Rc::new(o),
            Err(e) => return log::warn(format!("hosted: the quit prompt's window wasn't made: {e}")),
        };
        let mut outer = RECT::default();
        // SAFETY: our window; a RECT to fill.
        let _ = unsafe { GetWindowRect(w.surface.app.hwnd(), &mut outer) };
        let s = w.surface.app.scale();
        let (pw, ph) = ((QUIT_PROMPT_SIZE.0 * s).round() as i32, (QUIT_PROMPT_SIZE.1 * s).round() as i32);
        let left = (outer.left + outer.right - pw) / 2;
        let top = (outer.top + outer.bottom - ph) / 2 - (40.0 * s).round() as i32;
        let margin = w.surface.app.hwnd().0 as isize;
        overlay.show(PxRect::new(left, top, left + pw, top + ph), margin);
        // SAFETY: a plain read.
        let back_to = unsafe { GetForegroundWindow() }.0 as isize;
        let weak = Rc::downgrade(self);
        overlay.set_listener(move |e| {
            if e == OverlayEvent::Deactivated
                && let Some(r) = weak.upgrade()
            {
                r.chosen(QuitChoice::Left);
            }
        });
        let web: Rc<RefCell<Option<WebView>>> = Rc::new(RefCell::new(None));
        *self.quit_prompt.borrow_mut() = Some(QuitPrompt { overlay: overlay.clone(), web: web.clone(), back_to });
        log::note(format!("hosted: Margin's quit prompt: {note}"));
        let weak = Rc::downgrade(self);
        WebView::create(&env, overlay.hwnd(), (pw, ph), move |made| {
            let Some(r) = weak.upgrade() else { return };
            let page = match made {
                Ok(p) => p,
                Err(e) => return log::warn(format!("hosted: the quit prompt has no page: {e}")),
            };
            // (Taken down meanwhile: let go.)
            let Some(prompt) = r.quit_prompt.borrow().as_ref().map(|p| p.overlay.clone()) else { return };
            crate::webview::connect(&prompt, &page);
            let weak = Rc::downgrade(&r);
            page.on_op(move |op| {
                let Some(r) = weak.upgrade() else { return };
                match op.op.as_str() {
                    "hello" => {
                        let look = r.own_look.borrow().clone();
                        op.reply.ok(Value::String(json!({ "note": note, "look": look }).to_string()));
                    }
                    // (Its card's height: the window made to fit it, still centred.)
                    "size" => {
                        let height = op.body.get("height").and_then(Value::as_f64).unwrap_or(0.0);
                        drop(op.reply);
                        r.fit_quit_prompt(height);
                    }
                    "quitChoice" => {
                        let choice = op.body.get("choice").and_then(Value::as_str).and_then(QuitChoice::parse);
                        drop(op.reply);
                        if let Some(choice) = choice {
                            r.chosen(choice);
                        }
                    }
                    _ => {}
                }
            });
            // (Alt+F4 again while it's up: its Quit.)
            page.catch_alt_f4(true);
            let weak = Rc::downgrade(&r);
            page.on_event(move |e| {
                if e == WebViewEvent::AltF4
                    && let Some(r) = weak.upgrade()
                {
                    r.quit_key();
                }
            });
            page.navigate_to("quit-prompt.html");
            prompt.take_keyboard();
            page.focus();
            *web.borrow_mut() = Some(page);
        });
    }

    /// The quit prompt's window fitted to its card's height (CSS pixels, from its page), between 120 and 400, centred
    /// a little above the middle of Margin's window as it was shown.
    fn fit_quit_prompt(&self, height: f64) {
        let (Some(w), Some(prompt)) = (
            self.desk.hosting_window(),
            self.quit_prompt.borrow().as_ref().map(|p| (p.overlay.clone(), p.web.clone())),
        ) else {
            return;
        };
        let (overlay, web) = prompt;
        let mut outer = RECT::default();
        // SAFETY: our window; a RECT to fill.
        let _ = unsafe { GetWindowRect(w.surface.app.hwnd(), &mut outer) };
        let s = w.surface.app.scale();
        let (pw, ph) = ((QUIT_PROMPT_SIZE.0 * s).round() as i32, (height.clamp(120.0, 400.0) * s).round() as i32);
        let left = (outer.left + outer.right - pw) / 2;
        let top = (outer.top + outer.bottom - ph) / 2 - (40.0 * s).round() as i32;
        overlay.place(PxRect::new(left, top, left + pw, top + ph), w.surface.app.hwnd().0 as isize);
        if let Some(page) = web.borrow().as_ref() {
            page.resize(pw, ph);
        }
    }

    /// A choice in the quit prompt: carried out once the call that told it is over (the prompt's page is let go).
    fn chosen(&self, choice: QuitChoice) {
        if self.quit_prompt.borrow().is_none() || self.quit_choice.replace(Some(choice)).is_some() {
            return;
        }
        (self.msg.waker(QUIT_CHOSEN))();
    }

    /// The choice carried out as margin-core's `after` says: the prompt taken down, asking stopped, the keys back
    /// where they were, Margin's quit.
    fn quit_chosen(self: &Rc<Self>) {
        let Some(choice) = self.quit_choice.take() else { return };
        let Some(prompt) = self.quit_prompt.borrow_mut().take() else { return };
        drop(prompt.web.borrow_mut().take());
        drop(prompt.overlay);
        let what = after(choice);
        log::note(format!("hosted: Margin's quit prompt: {choice:?}"));
        if what.stop_asking {
            self.source.borrow_mut().stop_asking(&|t| log::warn(format!("hosted: {t}")));
            self.keys_front();
        }
        if what.keys_back {
            // SAFETY: a window that may have gone since (then nothing happens).
            let _ = unsafe { SetForegroundWindow(HWND(prompt.back_to as *mut core::ffi::c_void)) };
        }
        if what.quit {
            self.quit("its quit prompt");
        }
    }

    /// Margin quits: its window closed, the session told, the message loop ended.
    fn quit(self: &Rc<Self>, why: &str) {
        if self.quitting.replace(true) {
            return;
        }
        log::note(format!("hosted: Margin quits ({why})"));
        // (Each window closed as Margin quits: its space kept for the next launch, margin-core's window_space.rs.)
        let ids: Vec<i64> = self.desk.windows.borrow().iter().map(|w| w.id).collect();
        for id in ids {
            let _ = self.input(json!({ "type": "windowClosed", "window": id, "quitting": true }));
        }
        // (The core's quit of every host: each closed, the apps Margin started asked to quit; driven to its end at
        // its own pace, then Margin's window goes.)
        self.close_start_windows();
        if let Some(engine) = self.engine() {
            engine.borrow_mut().quit_begin();
        }
        self.quit_pump();
    }

    /// Margin's quit driven on: its timer at its next step, its window gone and the loop ended once it's over.
    fn quit_pump(self: &Rc<Self>) {
        let Some(engine) = self.engine() else { return self.quit_over() };
        let Ok(mut e) = engine.try_borrow_mut() else {
            let weak = Rc::downgrade(self);
            self.msg.set_timer(QUIT_TIMER, 10, move || {
                if let Some(r) = weak.upgrade() {
                    r.msg.kill_timer(QUIT_TIMER);
                    r.quit_pump();
                }
            });
            return;
        };
        let now = self.desk.now();
        let next = e.quit_pump(now);
        drop(e);
        self.after_engine();
        match next {
            None => self.quit_over(),
            Some(until) => {
                let ms = ((until - now).max(0.0) * 1000.0).ceil() as u32;
                let weak = Rc::downgrade(self);
                self.msg.set_timer(QUIT_TIMER, ms.max(1), move || {
                    if let Some(r) = weak.upgrade() {
                        r.msg.kill_timer(QUIT_TIMER);
                        r.quit_pump();
                    }
                });
            }
        }
    }

    fn quit_over(self: &Rc<Self>) {
        // (Anything left, given back as found: none, once the core's quit is over.)
        self.give_back_all();
        let windows = std::mem::take(&mut *self.desk.windows.borrow_mut());
        for w in windows {
            w.surface.app.destroy();
        }
        // SAFETY: ends this thread's message loop.
        unsafe { PostQuitMessage(0) };
    }

    /// One op of the window's page.
    fn op(self: &Rc<Self>, w: &Rc<MarginWindow<WinSurface>>, op: IncomingOp) {
        let IncomingOp { op, body, reply } = op;
        match op.as_str() {
            "hello" => {
                log::note(format!("hosted: Margin's window {}: its page asked for its state", w.id));
                // (A page loaded, or loaded again: the profiles' names told it again at its next draw.)
                *self.profiles_said.borrow_mut() = None;
                reply.ok(Value::String(self.hello(w)));
            }
            "send" => {
                let kind = body.get("type").and_then(Value::as_str).unwrap_or("").to_owned();
                if kind.is_empty() || kind.chars().count() > 64 {
                    return reply.err("no type");
                }
                let payload = body.get("payload").and_then(Value::as_object).cloned().unwrap_or_default();
                // (A picture: answered once its thread has made and kept it.)
                if kind == "backgroundChoose" || kind == "backgroundAdd" {
                    return self.picture_asked(&kind, &payload, reply);
                }
                let answer = self.ui(&kind, payload);
                reply.ok(Value::String(answer.to_string()));
            }
            // (Its system appearance, Liquid Glass's materials: the Mac's WebKit only.)
            "appearance" => reply.ok(Value::Bool(false)),
            // (The old theme's picture while a switch draws another: Margin.app's on the Mac, ThemeCover.swift. None
            // here: the page pictures it with a view transition, Chromium's.)
            "cover" => reply.ok(Value::Bool(false)),
            "ownLook" => {
                drop(reply);
                *self.own_look.borrow_mut() = body.get("look").cloned().unwrap_or(Value::Null);
            }
            _ => {
                // (Its body's JSON as the page sent it: its hello's `saidText`, a layout's `layoutText`.)
                let bytes = match body.get("json").and_then(Value::as_str) {
                    Some(text) => text.as_bytes().to_vec(),
                    None if op == "layout" => {
                        body.get("geometry").map(Value::to_string).unwrap_or_default().into_bytes()
                    }
                    None => Value::Object(body).to_string().into_bytes(),
                };
                drop(reply);
                match w.said(&op, &bytes) {
                    Heard::Ready => {
                        log::note(format!("hosted: Margin's window {}: its page drawn", w.id));
                        // (Its page loaded: the keyboard given again, a focus moved before it loaded being lost.)
                        if let Some(web) = w.surface.web.borrow().as_ref() {
                            web.focus();
                        }
                        let _ = self.input(super::page_drawn(w.id));
                        self.draw();
                    }
                    Heard::Ask { name, arg } => {
                        self.ui(&name, arg);
                    }
                    // (As its close button: the theme's, and the command bar's Close Window.)
                    Heard::Close => w.surface.app.ask_close(),
                    Heard::Minimize => w.surface.app.minimize(),
                    Heard::FullScreen => {
                        self.ui("toggleFullscreen", Map::from_iter([("windowId".to_owned(), Value::from(w.id))]));
                    }
                    Heard::Log { warn, text } => say(warn, &format!("Margin's window {}: {text}", w.id)),
                    Heard::Ground(c) => {
                        let (r, g, b) = rgb(c);
                        log::note(format!("hosted: Margin's window {}: its ground rgb({r}, {g}, {b})", w.id));
                        self.source.borrow_mut().keep_ground(c, &|t| log::warn(format!("hosted: {t}")));
                    }
                    Heard::CardRect => {
                        let _ = self.input(json!({ "type": "peek", "kind": "rect", "window": w.id }));
                    }
                    Heard::Done => {}
                }
                // (Its page area moved while hosting: the session places the shown window again, pageRect.)
                if w.take_page_moved() {
                    let _ = self.input(json!({ "type": "pageRect", "window": w.id }));
                }
            }
        }
    }
}

fn say(warn: bool, text: &str) {
    if warn { log::warn(text) } else { log::note(text) }
}

/// After a crash: the marker the last Margin left, given to margin-core's recovery (`hosted::recovery`), its windows
/// given back now, before anything is hosted; the apps Margin started that it says to quit, returned (quit once the
/// engine runs, waited for together). The marker emptied after.
/// The crash marker of what the engine holds now: every host (its window's place as found, its app, whether Margin
/// started it), the apps Margin started, the hosted items' own windows (shown again after a crash, never left hidden).
fn marker_of<O: crate::hosting::WinOs, A: super::engine::Apps>(
    p: &super::engine::Parts<O, A>,
) -> crate::marker::Marker {
    let records: Vec<crate::marker::Record> = p
        .hosting
        .records()
        .into_iter()
        .map(|mut r| {
            let app = p.app_pids.get(&r.host).and_then(|a| u32::try_from(*a).ok()).unwrap_or(r.pid);
            r.app_pid = (app != r.pid).then_some(app);
            r.person = !p.launched.contains(&r.host);
            r.app_started = crate::process::started_at(app);
            r
        })
        .collect();
    let apps = p
        .launched_pids
        .iter()
        .filter_map(|pid| {
            let pid = u32::try_from(*pid).ok()?;
            Some(crate::marker::App {
                pid,
                exe: crate::process::image_path(pid)?,
                started: crate::process::started_at(pid)?,
                quit_asked: p.asked.contains(&i64::from(pid)),
            })
        })
        .collect();
    let own = p
        .own
        .iter()
        .filter_map(|(host, w)| {
            let pid = p.hosting.hosts.iter().find(|h| h.id == *host)?.pid;
            Some(crate::marker::Own { hwnd: *w, pid, started: crate::process::started_at(pid)? })
        })
        .collect();
    let mut next = crate::marker::Marker::new(records);
    next.apps = apps;
    next.own = own;
    next.pid = Some(std::process::id());
    next
}

/// The crash marker written when it changed (removed with nothing in it: the last host given back), kept as written.
fn write_marker(root: &std::path::Path, kept: &RefCell<Option<crate::marker::Marker>>, next: crate::marker::Marker) {
    if kept.borrow().as_ref() == Some(&next) {
        return;
    }
    if let Err(e) = next.write(root) {
        log::warn(format!("hosted: the crash marker wasn't written: {e}"));
    }
    *kept.borrow_mut() = Some(next);
}

/// A crash's leftovers given back: the start's, before anything else, and the crash watchdog's (watch.rs) the moment
/// the Margin it watched ended; one decision for both (recovery.rs `decide`). COM must be ready on this thread (the
/// taskbar's list gives the buttons back). The apps Margin started still that launch: the caller's to quit or leave.
pub fn recover(root: &std::path::Path) -> Vec<i64> {
    use crate::hosting::WinOs;
    let marker = crate::marker::Marker::read(root);
    let own_exe = std::env::current_exe().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    let now = |pid: u32| crate::process::image_path(pid).zip(crate::process::started_at(pid));
    let Some(plan) = super::recovery::decide(marker.as_ref(), (std::process::id(), &own_exe), &now) else {
        return Vec::new();
    };
    let Some(marker) = marker else { return Vec::new() };
    if plan.another_margins {
        log::note("hosted: recovery: another Margin's marker, and it runs: nothing touched");
        return Vec::new();
    }
    let owner = |hwnd: i64| {
        let mut pid = 0u32;
        // SAFETY: a plain read of a window that may have gone (0 then).
        unsafe {
            windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(
                HWND(hwnd as isize as *mut core::ffi::c_void),
                Some(&mut pid),
            )
        };
        (pid != 0).then(|| (pid, crate::process::started_at(pid).unwrap_or(0)))
    };
    let (acts, quit) = super::recovery::acts(&marker, &plan, &owner);
    let mut os = Win32::new();
    for a in acts {
        match a {
            super::recovery::Act::GiveBack(r) => {
                if r.taskbar_removed {
                    os.taskbar(r.hwnd, true);
                }
                let ok = match &r.kept {
                    Some(kept) => os.set_placement(r.hwnd, kept),
                    None => os.place(r.hwnd, os.facts(r.hwnd, r.pid, 0).outer, 0, true),
                };
                log::note(format!("hosted: recovery: {}'s window given back: {ok}", r.host));
            }
            super::recovery::Act::CloseLater(r) => {
                log::note(format!("hosted: recovery: {}'s browser window left for its copy to close", r.host))
            }
            super::recovery::Act::Drop(r) => {
                log::note(format!("hosted: recovery: {}: not that window or launch any more: nothing touched", r.host))
            }
        }
    }
    for w in crate::marker::own_to_show(&marker, owner) {
        let ok = os.unhide(w);
        log::note(format!("hosted: recovery: an item's own window {w:#x} shown again: {ok}"));
    }
    if plan.clean_last_quit && !marker.apps.is_empty() {
        log::note("hosted: recovery: the last quit was clean (its apps were still finishing)");
    }
    let _ = crate::marker::Marker::new(Vec::new()).write(root);
    quit
}

/// The person's input came just now (a click in the hole raised the hosted window): theirs, never a loop.
fn person_just_acted() -> bool {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    // SAFETY: a LASTINPUTINFO with its size set; GetTickCount has no arguments.
    unsafe { GetLastInputInfo(&mut info).as_bool() && GetTickCount().wrapping_sub(info.dwTime) <= PERSON_MS }
}

/// `--hosted`, until Margin's window closes. Its exit code.
/// Margin, started by hand, at sign-in (`login`), or by Windows for a link another app opened (`link`: its address,
/// args.rs `link_of`).
pub fn run(login: bool, link: Option<String>) -> i32 {
    // SAFETY: process-wide, before any window (as app.rs).
    let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
    let Some(paths) = Paths::for_user() else { return 1 };
    let _ = paths.create_all();
    log::init(&paths.logs, "hosted");
    log::note(format!(
        "hosted: Margin {} starting: its window driven by the core's session (--hosted)",
        env!("CARGO_PKG_VERSION")
    ));
    if let Some(port) =
        std::env::var(crate::bridge::DEVTOOLS_VAR).ok().filter(|p| crate::bridge::test_devtools(Some(p)).is_some())
    {
        log::warn(format!(
            "hosted: {} is set: the page's DevTools on port {port} (a test's override)",
            crate::bridge::DEVTOOLS_VAR
        ));
    }
    if crate::picker::test_pick_of(crate::picker::TEST_PICK_PICTURE_VAR).is_some() {
        log::warn(format!(
            "hosted: {} is set: the picture picker answered by it, no dialog (a test's override)",
            crate::picker::TEST_PICK_PICTURE_VAR
        ));
    }
    if crate::picker::test_pick().is_some() {
        log::warn(format!(
            "hosted: {} is set: every picker answered by it, no dialog (a test's override)",
            crate::picker::TEST_PICK_VAR
        ));
    }
    if let Some(root) = crate::paths::test_root() {
        log::warn(format!(
            "hosted: {} is set: everything kept under {} (a test's override)",
            crate::paths::DATA_ROOT_VAR,
            root.display()
        ));
    }
    // (One Margin a user: before a crash's leftovers are given back, never another Margin's hosts; a second launch asks
    // the running one to show its window.)
    let sid = match crate::security::current_user_sid() {
        Ok(s) => s,
        Err(e) => {
            log::warn(format!("hosted: no user id ({e})"));
            return 1;
        }
    };
    // (The event a later launch waits on until this Margin's message window takes its messages: made before the claim,
    // so a launch that finds the mutex finds the event too.)
    let ready = crate::instance::ready_event(&sid);
    let _instance = match crate::instance::claim(&sid) {
        Ok(crate::instance::Claim::First(i)) => Some(i),
        Ok(crate::instance::Claim::Running) => {
            // (A Margin still starting: waited for, never a second Margin, its link never dropped; a bound tied to its
            // ready event.)
            if !ready.as_ref().is_some_and(|r| r.wait(READY_WAIT_MS)) {
                log::warn(format!(
                    "hosted: another Margin is running but wasn't ready within {} s: {}",
                    READY_WAIT_MS / 1000,
                    if link.is_some() { "its link tried anyway" } else { "asked anyway" }
                ));
            }
            let said = match &link {
                // (Its address never logged.)
                Some(url) => match crate::browser::send_link(url) {
                    crate::browser::Sent::Taken => "a link from another app handed to it",
                    crate::browser::Sent::NoMargin => "its window not found: the link not handed over",
                    crate::browser::Sent::NotTaken => "it didn't take the link in time",
                },
                None if crate::instance::show_running() => "asked to show its window",
                None => "its window not found",
            };
            log::note(format!("hosted: another Margin is running: {said}, this one exits"));
            return 0;
        }
        Err(e) => {
            log::warn(format!("hosted: the single-instance check failed ({e}): starting anyway"));
            None
        }
    };
    super::apps_win32::own_process();
    // SAFETY: once, on this (the UI) thread, before any COM object: the recovery's first (the taskbar's list gives a
    // hidden window's button back; before 2026-12-03 it ran before this, and the list couldn't be made).
    let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) };
    // (A crash's leftovers given back before anything else, never while a watchdog gives them back; the apps it started
    // quit once the engine runs. Then this Margin's own watchdog: watch.rs.)
    let recovered_quit = {
        let _lock = crate::watch::start_lock(&sid);
        recover(&paths.root)
    };
    crate::watch::start();
    // (Chrome's and Edge's host files, so their copies find Margin's connector.)
    crate::app::install_host_files(&std::env::current_exe().unwrap_or_default());
    let msg = match MessageWindow::new() {
        Ok(m) => Rc::new(m),
        Err(e) => {
            log::warn(format!("hosted: no message window: {e}"));
            return 1;
        }
    };
    let app = match AppWindow::create("Margin", true, 1100.0, 680.0) {
        Ok(a) => Rc::new(a),
        Err(e) => {
            log::warn(format!("hosted: Margin's window wasn't made: {e}"));
            return 1;
        }
    };

    // The library over the core's store, its writer a thread of its own.
    let store = DataStore::background(paths.data.join("app"), {
        let wake = msg.waker(WRITTEN);
        move || wake()
    });
    let library = Rc::new(Library::new(
        LibraryStore::new(store.flat()),
        Box::new(WinLibraryHost { draw: msg.waker(DRAW) }),
        Box::new(crate::collation::SystemCollation::preferred()),
    ));
    // Every browser profile's set Margin keeps imported into the library the first time (the Mac's Library.importOnce:
    // margin-core's `import_once`, its marker `imports.done` in the same save, the profiles' files read only), before
    // the session's first run looks for spaces.
    import_once(&library, &paths.data);
    let desk = Rc::new(Desk::new(
        {
            let wake = msg.waker(DRAW);
            move || wake()
        },
        say,
    ));
    // What Margin's window draws from, and the keys it holds from its settings (margin-core `settings_bindings`).
    let mut source = Source::open(
        &paths.data,
        paths.root.join(KEPT),
        &paths.themes,
        Some(crate::paths::overlay_dir(&std::env::current_exe().unwrap_or_default())),
    );
    // Opening at sign-in (margin-core sign_in.rs): registered once at the first start, Margin's for another copy of it
    // pointed here; the registration (the Run key, Windows' Startup switch read) is Windows'.
    let exe = crate::win::exe_path().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    let test_run_key = std::env::var(crate::instance::TEST_RUN_KEY_VAR).ok();
    if let Some(k) = &test_run_key {
        log::warn(format!(
            "hosted: {} is set: opening at sign-in and Margin as a browser registered under HKCU\\{k} (a test's override)",
            crate::instance::TEST_RUN_KEY_VAR
        ));
    }
    let sign_in_keys = crate::instance::sign_in_keys(test_run_key.as_deref(), crate::paths::test_root().is_some());
    sign_in_at_start(&library, sign_in_keys.as_ref(), &exe);
    // Margin as a browser Windows can choose (browser.rs): registered for this user, rewritten only where it differs.
    let browser_keys = crate::browser::browser_keys(test_run_key.as_deref(), crate::paths::test_root().is_some());
    if let Some(keys) = &browser_keys {
        match crate::browser::register(keys, &exe) {
            Ok(0) => {}
            Ok(n) => {
                log::note(format!("hosted: Margin registered as a browser Windows can choose ({n} value(s) written)"))
            }
            Err(e) => log::warn(format!("hosted: Margin not registered as a browser: {e}")),
        }
    }
    // The spaces' pictures (margin-core's `BackgroundStore`, beside the library): the files no space names removed now,
    // not as a space changes (so Edit Theme Color's undo can bring one back while Margin runs).
    let pictures_root = paths.data.join("app").join("backgrounds");
    match library.prune_pictures(&margin_core::data::backgrounds::BackgroundStore::new(pictures_root.clone())) {
        Ok(margin_core::library::object::PicturesPruned::Removed(0)) => {}
        Ok(margin_core::library::object::PicturesPruned::Removed(n)) => {
            log::note(format!("hosted: backgrounds: {n} picture file(s) no space names removed"))
        }
        Ok(margin_core::library::object::PicturesPruned::LeftAlone(why)) => {
            log::note(format!("hosted: backgrounds: no picture removed: {why}"))
        }
        Err(e) => log::warn(format!("hosted: backgrounds: the cleanup failed: {e}")),
    }
    // (Margin's own settings in the library's set: seeded once from what a window drew before, said in the log.)
    source.seed(&library, wall_ms(), &|t| log::note(format!("hosted: {t}")));
    source.say_themes(&library);
    let key_bindings = source.key_bindings(&library);
    let runner = Rc::new(Runner {
        desk: desk.clone(),
        library: library.clone(),
        session: OnceCell::new(),
        source: RefCell::new(source),
        browser_profiles: RefCell::new(BTreeMap::new()),
        profiles_said: RefCell::new(None),
        local_states: RefCell::new(HashMap::new()),
        sign_in: sign_in_keys.clone(),
        exe: exe.clone(),
        browser: browser_keys.clone(),
        default_browser: Cell::new(crate::browser::is_default(crate::browser::https_class().as_deref())),
        links_came: RefCell::new(link.into_iter().collect()),
        hidden: Cell::new(!sign_in::shows_window(login)),
        key_at: Cell::new(f64::NEG_INFINITY),
        held_said: RefCell::new(BTreeSet::new()),
        data_root: paths.data.clone(),
        msg: msg.clone(),
        tick_queued: Cell::new(false),
        apps: RefCell::new("[]".into()),
        // (Windows' quit guard is Alt+F4, margin-core's `quit_keys`; held only once Margin's quit prompt is here, with
        // the core's words (wave 3's QuitSummary): until then Alt+F4 is the window's own Close, which quits Margin.
        // Margin's own keys: its settings', the ones its Settings page edits: source.rs `key_bindings`.)
        keys: RefCell::new(AppShortcuts::new(key_bindings, key_repeat()).with_quit_keys(Os::Windows)),
        hotkeys: OnceCell::new(),
        front_pid: Cell::new(None),
        events: RefCell::new(None),
        desktops: OnceCell::new(),
        env: OnceCell::new(),
        quit_prompt: RefCell::new(None),
        quit_choice: Cell::new(None),
        own_look: RefCell::new(Value::Null),
        engine: OnceCell::new(),
        pump_queued: Cell::new(false),
        look_queued: Cell::new(false),
        look_armed: Cell::new(false),
        deferred: RefCell::new(Vec::new()),
        exited: RefCell::new(Vec::new()),
        minimized: Cell::new(None),
        frame_queued: Cell::new(false),
        quitting: Cell::new(false),
        ended: RefCell::new(HashSet::new()),
        frame_hosts: RefCell::new(None),
        was_opening: Cell::new(false),
        moves: RefCell::new(Vec::new()),
        front_hwnd: Cell::new(0),
        exits: OnceCell::new(),
        caption: Cell::new(None),
        caption_of: Cell::new(None),
        caption_tx: OnceCell::new(),
        theme_tx: OnceCell::new(),
        theme_window: Cell::new(None),
        engine_window: Cell::new(FIRST_WINDOW),
        next_window: Cell::new(FIRST_WINDOW + 1),
        closing: RefCell::new(HashMap::new()),
        next_then: Cell::new(1),
        picking: Cell::new(false),
        pictures_root: pictures_root.clone(),
        picture_calls: RefCell::new(HashMap::new()),
        next_picture: Cell::new(1),
        picture_tx: OnceCell::new(),
        root: paths.root.clone(),
        marker: Rc::new(RefCell::new(None)),
        recovery_quit: RefCell::new(None),
        pipe: RefCell::new(None),
        tcp: RefCell::new(None),
        window_calls: RefCell::new(HashMap::new()),
        next_call: Cell::new(1 << 40),
        starter: RefCell::new(super::starter::Starter::new(
            std::fs::read_to_string(paths.data.join(BROWSER_JSON)).ok().as_deref(),
        )),
        browser_json: paths.data.join(BROWSER_JSON),
        start_windows: RefCell::new(Vec::new()),
        start_look_queued: Cell::new(false),
    });
    // (Nothing to prepare or show at launch until the links: the launcher. Margin's window hosts as it is, windowed or
    // maximized: no full screen of the Mac's kind.)
    // (The browsers whose web items are hosted here: app/engines/browsers.)
    let hosted: Vec<&str> = browsers::ALL.iter().filter(|b| b.windows.is_some()).map(|b| b.id).collect();
    let options = json!({
        "resumesLast": false,
        "preparesBrowser": false,
        "hostsWindowed": true,
        "browsers": hosted,
        // (Each of their items in a window of its own: a switch moves windows alone, issue #43.)
        "itemWindows": hosted.iter().filter(|b| !browsers::tabbed(b)).collect::<Vec<_>>(),
        "itemWindowType": "popup",
        // (New Window: Ctrl+N, the command bar's, the page's.)
        "newWindows": true,
        // (Its window can be in full screen, so the command bar's row for it is called that.)
        "pageAlone": false,
    });
    let session = Session::new(Box::new(WinPorts(desk.clone())), Box::new(LibRef(library.clone())), &options);
    library.set_sink(Some(session.sink()));
    let _ = runner.session.set(session);
    runner.settings_changed();

    // The copies' links: Chrome's and Edge's relays (the connector's pipe) and the copies' WebSockets.
    let wall = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64());
    *desk.links.borrow_mut() = Some(Links::new(crate::VERSION, wall - desk.now()));
    let (pipe_tx, pipe_rx) = crate::queue::ui_channel::<PipeEvent>(msg.waker(PIPE));
    let weak = Rc::downgrade(&runner);
    msg.on(PIPE, move |_, _| {
        let Some(r) = weak.upgrade() else { return };
        for e in pipe_rx.drain() {
            r.pipe_event(e);
        }
    });
    match PipeServer::start(&sid, pipe_tx) {
        Ok(s) => *runner.pipe.borrow_mut() = Some(s),
        Err(e) => log::warn(format!("links: Chrome and Edge can't find Margin: {e}")),
    }
    let weak = Rc::downgrade(&runner);
    msg.on(START_LOOK, move |_, _| {
        if let Some(r) = weak.upgrade() {
            r.start_look();
        }
    });
    let (tcp_tx, tcp_rx) = crate::queue::ui_channel::<TcpEvent>(msg.waker(TCP));
    let weak = Rc::downgrade(&runner);
    msg.on(TCP, move |_, _| {
        let Some(r) = weak.upgrade() else { return };
        for e in tcp_rx.drain() {
            r.tcp_event(e);
        }
    });
    match TcpServer::start(tcp_tx) {
        Ok(s) => *runner.tcp.borrow_mut() = Some(s),
        Err(e) => log::warn(format!("links: no listener: {e}")),
    }

    add_window(&runner, FIRST_WINDOW, app.clone());

    // The hosting engine, over Margin's window (every host directly under it), its crash marker's recovery
    // aside (the next branch: hostcheck.rs's `recover` for --hosted).
    {
        let a = app.work_area();
        let area = Rect::new(f64::from(a.left), f64::from(a.top), f64::from(a.width()), f64::from(a.height()));
        let hosting = Hosting::new(Win32::new(), app.hwnd().0 as isize as i64, area);
        let mut engine = Engine::new(hosting, WinApps::default());
        // (The crash marker written as a window is taken, before anything's done to it: not only after the engine's turn.)
        let (root, kept) = (runner.root.clone(), runner.marker.clone());
        engine.parts.journal = Some(Box::new(move |p| write_marker(&root, &kept, marker_of(p))));
        let _ = runner.engine.set(RefCell::new(engine));
        let _ = runner.exits.set(ExitWatch::new(msg.waker(EXITS)));
        if !recovered_quit.is_empty() {
            let w = margin_core::host::waits::Waits::default();
            *runner.recovery_quit.borrow_mut() =
                Some(margin_core::host::recovery::QuitRun::new(recovered_quit.clone(), w.quit, w.every));
        }
        let (picture_tx, picture_rx) = crate::queue::ui_channel(msg.waker(PICTURE_DONE));
        let _ = runner.picture_tx.set(picture_tx);
        let weak = Rc::downgrade(&runner);
        msg.on(PICTURE_DONE, move |_, _| {
            let Some(r) = weak.upgrade() else { return };
            for (call, picked) in picture_rx.drain() {
                r.picture_done(call, picked);
            }
        });
        let (theme_tx, theme_rx) = crate::queue::ui_channel(msg.waker(THEME_PICKED));
        let _ = runner.theme_tx.set(theme_tx);
        let weak = Rc::downgrade(&runner);
        msg.on(THEME_PICKED, move |_, _| {
            let Some(r) = weak.upgrade() else { return };
            for file in theme_rx.drain() {
                r.picking.set(false);
                r.theme_picked(file);
            }
        });
        let (tx, rx) = crate::queue::ui_channel(msg.waker(CAPTION_READ));
        let _ = runner.caption_tx.set(tx);
        let weak = Rc::downgrade(&runner);
        msg.on(CAPTION_READ, move |_, _| {
            let Some(r) = weak.upgrade() else { return };
            for (hwnd, read) in rx.drain() {
                // (Only the window shown now: a read of one shown before is dropped.)
                if r.caption_of.get() == Some(hwnd) {
                    log::note(format!("hosted: the hosted window's caption buttons: {read:?}"));
                    r.caption.set(read);
                    r.hole();
                }
            }
        });
        let weak = Rc::downgrade(&runner);
        msg.on(ENGINE_OPS, move |_, _| {
            if let Some(r) = weak.upgrade() {
                r.engine_ops();
            }
        });
        let weak = Rc::downgrade(&runner);
        msg.on(FRAME, move |_, _| {
            if let Some(r) = weak.upgrade() {
                r.frame_changed();
            }
        });
        let weak = Rc::downgrade(&runner);
        msg.on(ENGINE_PUMP, move |_, _| {
            if let Some(r) = weak.upgrade() {
                r.engine_pump();
            }
        });
        let weak = Rc::downgrade(&runner);
        msg.on(ENGINE_LOOK, move |_, _| {
            if let Some(r) = weak.upgrade() {
                r.engine_look();
            }
        });
        let weak = Rc::downgrade(&runner);
        msg.on(EXITS, move |_, _| {
            let Some(r) = weak.upgrade() else { return };
            let gone = r.exits.get().map(|x| x.drain()).unwrap_or_default();
            if gone.is_empty() {
                return;
            }
            if r.recovery_quit.borrow().is_some() {
                r.recovery_pump();
            }
            log::note(format!("hosted: processes ended: {gone:?}"));
            r.ended.borrow_mut().extend(gone.iter().copied());
            // (Told to the engine at its next look, in a turn of its own.)
            r.exited.borrow_mut().extend(gone);
            r.look_soon();
        });
    }

    let weak = Rc::downgrade(&runner);
    msg.on(TICK, move |_, _| {
        let Some(r) = weak.upgrade() else { return };
        r.tick_queued.set(false);
        let o = r.session().tick(0.0);
        r.drive(o);
    });
    let weak = Rc::downgrade(&runner);
    msg.on(WRITTEN, move |_, _| {
        let Some(r) = weak.upgrade() else { return };
        for n in r.library.written() {
            say(n.warn, &format!("hosted: the library: {}", n.text));
        }
    });
    // The palette's apps, read off the UI thread (the shell reads every shortcut and package), listed by the core's
    // rule, told to the windows when they come.
    let (apps_tx, apps_rx) = crate::queue::ui_channel(msg.waker(APPS));
    std::thread::spawn(move || {
        let t0 = std::time::Instant::now();
        let made = super::apps_win32::read().map(|items| {
            let found = super::apps::found(&items);
            let own = margin_core::apps::app_token(super::apps::OWN).unwrap_or_default();
            let json = margin_core::apps::catalog(&found, &own, &super::apps_win32::by_name, &|_| None);
            let targets: std::collections::HashMap<String, Option<String>> =
                items.iter().map(|i| (i.id.clone(), i.target.clone())).collect();
            let names: std::collections::HashMap<String, String> =
                found.iter().map(|f| (f.id.clone(), f.name.clone())).collect();
            (items.len(), found.iter().filter(|f| f.hostable).count(), json, (targets, names))
        });
        apps_tx.send((made, t0.elapsed()));
    });
    let weak = Rc::downgrade(&runner);
    msg.on(APPS, move |_, _| {
        let Some(r) = weak.upgrade() else { return };
        for (made, took) in apps_rx.drain() {
            match made {
                Ok((all, hostable, json, (targets, names))) => {
                    *r.desk.app_names.borrow_mut() = names;
                    log::note(format!(
                        "hosted: the apps: {all} in the shell's list, {hostable} hostable, read in {} ms",
                        took.as_millis()
                    ));
                    let message = margin_core::page::push::envelope("apps", "apps", &json);
                    *r.apps.borrow_mut() = json;
                    match r.engine().map(|e| e.try_borrow_mut()) {
                        Some(Ok(mut e)) => e.parts.apps.targets = targets,
                        _ => log::warn("hosted: the apps' targets came while the engine was busy: not kept"),
                    }
                    for w in r.desk.windows.borrow().clone() {
                        w.tell(&message);
                    }
                }
                Err(e) => log::warn(format!("hosted: the apps weren't read: {e}")),
            }
        }
    });
    let weak = Rc::downgrade(&runner);
    msg.on(DRAW, move |_, _| {
        if let Some(r) = weak.upgrade() {
            r.draw();
        }
    });

    // Margin's keys: the OS's hot keys on the message window, each hit to the core's keys; held or let go by what's
    // in front, heard from the foreground event. The rule for that sink, as every WindowEvents sink: it never borrows
    // what a look holds; it records and wakes.
    let weak = Rc::downgrade(&runner);
    let hotkeys = Rc::new(HotKeys::new(&msg, move |hit| {
        if let Some(r) = weak.upgrade() {
            r.key_hit(hit);
        }
    }));
    let _ = runner.hotkeys.set(hotkeys);
    let weak = Rc::downgrade(&runner);
    msg.on(KEYS, move |_, _| {
        if let Some(r) = weak.upgrade() {
            r.keys_front();
        }
    });
    // (A later launch's, the person opening Margin while it runs: its window shown, instance.rs `show_running`. Only
    // this user's session's desktop reaches the message window; the message carries nothing else.)
    // SAFETY: a registered message's number, by its name (the same in every process of the session).
    let show = unsafe {
        windows::Win32::UI::WindowsAndMessaging::RegisterWindowMessageW(&windows::core::HSTRING::from(
            crate::instance::SHOW_MESSAGE,
        ))
    };
    if show != 0 {
        let weak = Rc::downgrade(&runner);
        msg.on(show, move |_, _| {
            if let Some(r) = weak.upgrade() {
                r.show_asked();
            }
        });
    }
    // (A later launch's link (browser.rs): copied out at once, its sender of this session and its tag Margin's, else
    // dropped without a word; opened in a turn of its own. Its address never logged.)
    let weak = Rc::downgrade(&runner);
    msg.on(windows::Win32::UI::WindowsAndMessaging::WM_COPYDATA, move |wparam, lparam| {
        let Some(r) = weak.upgrade() else { return };
        if lparam.0 == 0 || !crate::browser::same_session(HWND(wparam.0 as *mut _)) {
            return;
        }
        // SAFETY: WM_COPYDATA's lParam is a COPYDATASTRUCT the sender keeps alive until this handler returns; its
        // bytes are read only once their count is known to be within the limit.
        let cds = unsafe { &*(lparam.0 as *const windows::Win32::System::DataExchange::COPYDATASTRUCT) };
        let len = cds.cbData as usize;
        let came = crate::browser::received(cds.dwData, len, || {
            if cds.lpData.is_null() {
                return Vec::new();
            }
            // SAFETY: as above: `len` bytes at lpData, the sender's, alive for this call.
            unsafe { std::slice::from_raw_parts(cds.lpData as *const u8, len) }.to_vec()
        });
        match came {
            crate::browser::Received::Link(url) => {
                r.links_came.borrow_mut().push(url);
                (r.msg.waker(LINKS_CAME))();
            }
            crate::browser::Received::TooLong(n) => {
                log::note(format!("link: refused (handed over with {n} bytes, over {})", crate::browser::COPYDATA_MAX))
            }
            crate::browser::Received::NotOurs => {}
        }
    });
    let weak = Rc::downgrade(&runner);
    msg.on(LINKS_CAME, move |_, _| {
        if let Some(r) = weak.upgrade() {
            r.open_links();
        }
    });
    let weak = Rc::downgrade(&runner);
    msg.on(BROWSER_READ, move |_, _| {
        if let Some(r) = weak.upgrade() {
            r.read_default_browser();
        }
    });
    let weak = Rc::downgrade(&runner);
    msg.on(QUIT_CHOSEN, move |_, _| {
        if let Some(r) = weak.upgrade() {
            r.quit_chosen();
        }
    });
    let weak = Rc::downgrade(&runner);
    let started = WindowEvents::start(move |e| {
        let Some(r) = weak.upgrade() else { return };
        if e.kind == WindowEventKind::Foreground {
            r.front_pid.set(Some(e.pid));
            r.front_hwnd.set(e.hwnd);
            (r.msg.waker(KEYS))();
            // (Margin in front: the default browser may have been changed in Settings meanwhile.)
            if e.pid == std::process::id() {
                (r.msg.waker(BROWSER_READ))();
            }
        }
        // (The person's move-size loop on a window: recorded, the next look tells the core. Any event: a look, and
        // an open under way read again then.)
        if matches!(e.kind, WindowEventKind::MoveSizeStart | WindowEventKind::MoveSizeEnd) {
            r.moves.borrow_mut().push((e.hwnd, e.kind == WindowEventKind::MoveSizeStart));
        }
        if r.start_looking() {
            r.start_look_soon();
        }
        r.look_soon();
    });
    match started {
        Ok(ev) => *runner.events.borrow_mut() = Some(ev),
        Err(e) => log::warn(format!("hosted: no window events ({e}): Margin's keys follow only its own window")),
    }

    // The library open (the first run's space), then the window, before its page loads.
    for input in super::launch_inputs(FIRST_WINDOW) {
        let _ = runner.input(input);
    }
    // (A crash's apps Margin started, asked to quit and waited for together, now the engine runs.)
    runner.recovery_pump();
    // (The link this Margin was started for: the core keeps it until its window's opened.)
    runner.open_links();

    // Its page: the overlay's files beside margin.exe, in one web view environment.
    let exe = std::env::current_exe().unwrap_or_default();
    let files = OverlayFiles::load(&crate::paths::overlay_dir(&exe)).unwrap_or_else(|e| {
        log::warn(format!("hosted: the page's files couldn't be read ({e}): Margin's window stays empty"));
        OverlayFiles::default()
    });
    // (What Margin knows about itself, beside its page: scripts/facts.ts.)
    let facts = files.get(margin_core::chat::facts::FILE);
    if !facts.is_some_and(|file| margin_core::chat::facts::set(file, crate::features::FEATURES)) {
        log::warn("hosted: what Margin knows about itself couldn't be read");
    }
    // (What can be changed of a theme is a part of it: the themes' lists of changes brought into line.)
    if facts.is_some_and(margin_core::library::fields::set) {
        margin_core::session::app_settings::start(&runner.library);
    }
    let weak = Rc::downgrade(&runner);
    // (Its own user data folder: an environment's arguments are one per folder. Chromium's occlusion
    // check off: on the PC it took Margin's shown window for hidden (`document.visibilityState` "hidden", 2026-11-30) and
    // paused its page, which then drew nothing; with the check off, "visible" and drawn.)
    let user_data = paths.root.join("WebView2Hosted");
    WebViewEnv::create_with(&user_data, files, "--disable-features=CalculateNativeWinOcclusion", move |made| {
        let Some(r) = weak.upgrade() else { return };
        match made {
            Ok(env) => {
                env.serve_pictures(margin_core::data::backgrounds::BackgroundStore::new(r.pictures_root.clone()));
                let _ = r.env.set(env);
            }
            Err(e) => return log::warn(format!("hosted: no web view: {e}")),
        }
        // (Every window's page, each in its own web view of the one environment.)
        for w in r.desk.windows.borrow().clone() {
            page_for(&r, &w);
        }
    });

    // (A later launch's messages taken from now on: its link, or its ask to show the window. They wait in this thread's
    // queue until the loop below runs.)
    if let Some(r) = &ready {
        r.set();
    }
    let code = crate::app::message_loop();
    // (Every host given back; its keys let go, its events stopped.)
    runner.give_back_all();
    runner.events.borrow_mut().take();
    let _ = runner.input(json!({ "type": "quitting" }));
    // (Every link told `bye`, then the listeners dropped: the pipe at once, the socket's writes given their moment.)
    let stopped = runner.desk.links.borrow_mut().as_mut().map(|l| l.stop("Margin quit", runner.desk.now()));
    runner.links_do(stopped.unwrap_or_default());
    runner.pipe.borrow_mut().take();
    runner.tcp.borrow_mut().take();
    log::note("hosted: Margin quits");
    code
}
