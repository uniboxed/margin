//! `margin.exe --hosted` on Win32 (step 6a-1): Margin's window (appwindow.rs, its web view in `app-window` mode), the
//! library over margin-core's data store (written in the background, `%LOCALAPPDATA%\Margin\data\app`), and the session
//! (margin-core session/) driven as the Mac's HostedSession drives it: each answer carried out (its log lines said,
//! its commands answered at once in order, `tick`), one timer at the session's next deadline, never a fixed tick.
//! Its settings and theme are margin-core's window source's (`super::source`); what isn't here yet is answered by
//! `super::answers`.

use std::cell::{Cell, OnceCell, RefCell};
use std::collections::BTreeSet;
use std::rc::{Rc, Weak};

use margin_core::data::library::LibraryStore;
use margin_core::data::store::DataStore;
use margin_core::geometry::Rect;
use margin_core::library::actions::Env;
use margin_core::library::{Library, LibraryHost};
use margin_core::page::fill::Rgba;
use margin_core::session::quit::{QuitChoice, QuitSummary, after};
use margin_core::session::{Out, STARTUP_LABEL, Session};
use margin_core::shortcuts::{AppShortcuts, Hit, KeyRepeat, Os, default_bindings, guards_quit, hosted_active};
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
use super::keys::{KeyDo, Keys, QuitKey, Registrar};
use super::ports::{Desk, LibRef, WinPorts};
use super::source::{KEPT, Source};
use super::window::{Facts, Heard, MarginWindow, Surface};
use crate::appwindow::{AppEvent, AppWindow, Shown};
use crate::browsers::{WindowEventKind, WindowEvents};
use crate::hole::Chrome;
use crate::hotkeys::{HotKeyHit, HotKeys};
use crate::log;
use crate::msgwin::{MessageWindow, message_id};
use crate::overlay::{Overlay, OverlayEvent};
use crate::paths::Paths;
use crate::screens::PxRect;
use crate::serve::OverlayFiles;
use crate::webview::{IncomingOp, WebView, WebViewEnv, WebViewEvent};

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
/// The quit prompt's window (DIPs: the Mac's panel is 460 wide; tall enough for a three-line note).
const QUIT_PROMPT_SIZE: (f64, f64) = (460.0, 214.0);
/// The session's next deadline, and a window's loader grace.
const DEADLINE_TIMER: usize = 1;
const GRACE_TIMER: usize = 2;
/// The first Margin window's id.
const WINDOW: i64 = 1;

/// Margin's window as the core's `MarginWindow` sees it.
struct WinSurface {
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
        // (Shown already, when its web view was made: see there.)
        self.app.show();
    }
    fn content(&self) -> Rect {
        let (w, h) = self.app.client_size();
        let s = self.app.scale();
        Rect { x: 0.0, y: 0.0, width: f64::from(w) / s, height: f64::from(h) / s }
    }
    fn full_screen(&self) -> bool {
        false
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
            self.app.take_keyboard();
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
    fn grace(&self, until: Option<f64>) {
        self.msg.kill_timer(GRACE_TIMER);
        let (Some(until), Some(r)) = (until, self.runner.upgrade()) else { return };
        let ms = ((until - r.desk.now()).max(0.0) * 1000.0).ceil() as u32;
        let runner = self.runner.clone();
        self.msg.set_timer(GRACE_TIMER, ms.max(1), move || {
            let Some(r) = runner.upgrade() else { return };
            r.msg.kill_timer(GRACE_TIMER);
            if let Some(w) = r.desk.window(WINDOW) {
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
                break;
            }
            for (id, c) in std::mem::take(&mut next.start) {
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
        let (tail, theme) = self.drawn(WINDOW);
        let state = self.session().state_text(&self.library, &tail);
        for w in self.desk.windows.borrow().clone() {
            w.draw(&state, theme.as_deref());
        }
    }

    /// What a window's draw takes from the source: the settings and icons spliced into the state, and the theme's
    /// package for the space it shows (the source let go before the session is read).
    fn drawn(&self, window: i64) -> (String, Option<String>) {
        let space = self.library.space_theme(window);
        let mut s = self.source.borrow_mut();
        (s.tail(), s.theme(space.as_deref()))
    }

    /// The settings the session reads (its `settings` port), again.
    fn settings_changed(&self) {
        *self.desk.settings.borrow_mut() = Value::Object(self.source.borrow_mut().settings());
    }

    fn hello(&self, w: &MarginWindow<WinSurface>) -> String {
        let (tail, theme) = self.drawn(w.id);
        let state = self.session().state_text(&self.library, &tail);
        let themes = self.source.borrow().themes_list();
        let apps = self.apps.borrow();
        w.hello(&Facts { state: &state, themes: &themes, apps: &apps, theme: theme.as_deref(), browser: "" })
    }

    /// A request the UI makes (its `send`, or an ask of its source), routed by the core (session/ui.rs) and carried
    /// out as the Mac's LibraryWindowSource carries it out. The answer as the page reads it (JSON text, or null).
    fn ui(self: &Rc<Self>, kind: &str, payload: Map<String, Value>) -> Value {
        if kind == "toggleFullscreen" {
            log::note("hosted: the window's own full screen: not on Windows yet");
            return json!({ "ok": true, "result": true });
        }
        if kind == "backgroundChoose" || kind == "backgroundAdd" {
            return json!({ "ok": false, "error": "Pictures aren\u{2019}t available here." });
        }
        let out = self.input(json!({ "type": "ui", "kind": kind, "payload": payload }));
        let reply = out.reply.unwrap_or(Value::Null);
        let field = |k: &str| reply.get(k).cloned();
        match reply.get("route").and_then(Value::as_str) {
            Some("answer") => {
                if reply.get("pasteboard").is_some() {
                    log::note("hosted: a text for the clipboard: not on Windows yet");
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
                if done.outcome.ok {
                    json!({ "ok": true, "result": done.outcome.result })
                } else {
                    json!({ "ok": false, "error": done.outcome.error.unwrap_or_else(|| "refused".into()) })
                }
            }
            Some("settings") => {
                let kind = reply.get("kind").and_then(Value::as_str).unwrap_or(kind).to_owned();
                let payload = reply.get("payload").and_then(Value::as_object).cloned().unwrap_or_default();
                let changed = self.source.borrow_mut().perform(&kind, &payload, &|t| log::note(format!("hosted: {t}")));
                if changed {
                    self.settings_changed();
                    self.draw();
                }
                Value::Null
            }
            Some("theme") => {
                log::note(format!("hosted: {kind}: themes aren't changed on Windows yet"));
                Value::Null
            }
            Some("suggest") => field("value").unwrap_or(Value::Null),
            _ => Value::Null,
        }
    }

    /// Margin's window on the virtual desktop shown (true when it can't be read).
    fn on_desktop(&self) -> bool {
        let Some(w) = self.desk.window(WINDOW) else { return false };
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

    /// Margin's keys held or let go by what's in front now (margin-core's `hosted_active`).
    fn keys_front(&self) {
        let Some(hotkeys) = self.hotkeys.get() else { return };
        let open = !self.desk.windows.borrow().is_empty();
        // (No hosted window yet: step 6b-2's engine says which are.)
        let front = super::keys::front(self.front_pid.get(), std::process::id(), false, open, self.on_desktop());
        let active = hosted_active(front);
        let os = WinKeys(hotkeys.clone());
        let mut registrar = Registrar { keys: &os, failed: Vec::new() };
        let was = self.keys.borrow().is_active();
        self.keys.borrow_mut().set_active(&mut registrar, active);
        if was != active {
            log::note(format!(
                "hosted: Margin's keys {}",
                if active { "held: Margin in front" } else { "let go: another app in front" }
            ));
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
        for why in registrar.failed {
            log::warn(format!("hosted: {why}: another app's, not Margin's"));
        }
    }

    /// One of Margin's keys pressed (or the keyboard's repeat of one): told to the session, its answer carried out;
    /// the quit key to the quit prompt.
    fn key_hit(self: &Rc<Self>, hit: HotKeyHit) {
        let now = self.desk.now();
        let pressed = {
            let mut keys = self.keys.borrow_mut();
            if hit.repeat { keys.os_repeat(hit.id).map(Hit::Command) } else { keys.press(hit.id, now) }
        };
        let run = match pressed {
            Some(Hit::Command(run)) => run,
            Some(Hit::Quit { .. }) => return self.quit_key(),
            // (A hosted app's own keys: with the engine, step 6d-2.)
            Some(Hit::AppKey(_)) | None => return,
        };
        let out = self.input(super::keys::run_key(run));
        match super::keys::reply(out.reply.as_ref().unwrap_or(&Value::Null)) {
            KeyDo::Push { window, text } => {
                if let Some(w) = self.desk.window(window) {
                    w.tell(&text);
                }
            }
            KeyDo::Refused(why) => log::note(format!("hosted: {} not now: {why}", run.command.name())),
            KeyDo::NewWindow => log::note(format!("hosted: {}: one Margin window on Windows yet", run.command.name())),
            KeyDo::Nothing => {}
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

    /// Margin's quit prompt in a window of its own (an overlay window: not in Alt+Tab), centred a little above the
    /// middle of Margin's window and just above it, so above whatever it hosts; its page app/shared/ui/quit-prompt.html,
    /// its words margin-core's (`QuitSummary::note`). It takes the keys; losing them is `Left`.
    fn show_quit_prompt(self: &Rc<Self>) {
        let (Some(env), Some(w)) = (self.env.get().cloned(), self.desk.window(WINDOW)) else {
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
                    "hello" => op.reply.ok(Value::String(json!({ "note": note }).to_string())),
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
        let (Some(w), Some(prompt)) =
            (self.desk.window(WINDOW), self.quit_prompt.borrow().as_ref().map(|p| (p.overlay.clone(), p.web.clone())))
        else {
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
        log::note(format!("hosted: Margin quits ({why})"));
        let Some(w) = self.desk.window(WINDOW) else { return };
        let _ = self.input(json!({ "type": "windowClosed", "window": WINDOW }));
        self.desk.windows.borrow_mut().clear();
        w.surface.app.destroy();
        // SAFETY: ends this thread's message loop.
        unsafe { PostQuitMessage(0) };
    }

    /// One op of the window's page.
    fn op(self: &Rc<Self>, w: &Rc<MarginWindow<WinSurface>>, op: IncomingOp) {
        let IncomingOp { op, body, reply } = op;
        match op.as_str() {
            "hello" => {
                log::note(format!("hosted: Margin's window {}: its page asked for its state", w.id));
                reply.ok(Value::String(self.hello(w)));
            }
            "send" => {
                let kind = body.get("type").and_then(Value::as_str).unwrap_or("").to_owned();
                if kind.is_empty() || kind.chars().count() > 64 {
                    return reply.err("no type");
                }
                let payload = body.get("payload").and_then(Value::as_object).cloned().unwrap_or_default();
                let answer = self.ui(&kind, payload);
                reply.ok(Value::String(answer.to_string()));
            }
            // (Its system appearance, Liquid Glass's materials: the Mac's WebKit only.)
            "appearance" => reply.ok(Value::Bool(false)),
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
                    Heard::Log { warn, text } => say(warn, &format!("Margin's window {}: {text}", w.id)),
                    Heard::Ground(c) => {
                        let (r, g, b) = rgb(c);
                        log::note(format!("hosted: Margin's window {}: its ground rgb({r}, {g}, {b})", w.id));
                        self.source.borrow_mut().keep_ground(c, &|t| log::warn(format!("hosted: {t}")));
                    }
                    Heard::Done => {}
                }
            }
        }
    }
}

fn say(warn: bool, text: &str) {
    if warn { log::warn(text) } else { log::note(text) }
}

/// `--hosted`, until Margin's window closes. Its exit code.
pub fn run() -> i32 {
    // SAFETY: process-wide, before any window (as app.rs).
    let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
    let Some(paths) = Paths::for_user() else { return 1 };
    let _ = paths.create_all();
    log::init(&paths.logs, "hosted");
    log::note("hosted: Margin's window driven by the core's session (--hosted, step 6a)");
    super::apps_win32::own_process();
    // SAFETY: once, on this (the UI) thread, before any COM object.
    let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) };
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
    let desk = Rc::new(Desk::new(
        {
            let wake = msg.waker(DRAW);
            move || wake()
        },
        say,
    ));
    let runner = Rc::new(Runner {
        desk: desk.clone(),
        library: library.clone(),
        session: OnceCell::new(),
        source: RefCell::new(Source::open(
            &paths.data,
            paths.root.join(KEPT),
            &paths.themes,
            Some(crate::paths::overlay_dir(&std::env::current_exe().unwrap_or_default())),
        )),
        msg: msg.clone(),
        tick_queued: Cell::new(false),
        apps: RefCell::new("[]".into()),
        // (Windows' quit guard is Alt+F4, margin-core's `quit_keys`; held only once Margin's quit prompt is here, with
        // the core's words (wave 3's QuitSummary): until then Alt+F4 is the window's own Close, which quits Margin.)
        keys: RefCell::new(AppShortcuts::new(default_bindings(Os::Windows), key_repeat()).with_quit_keys(Os::Windows)),
        hotkeys: OnceCell::new(),
        front_pid: Cell::new(None),
        events: RefCell::new(None),
        desktops: OnceCell::new(),
        env: OnceCell::new(),
        quit_prompt: RefCell::new(None),
        quit_choice: Cell::new(None),
    });
    // (Nothing to prepare or show at launch until the engine and the links: the launcher.)
    let options = json!({ "resumesLast": false, "preparesBrowser": false });
    let session = Session::new(Box::new(WinPorts(desk.clone())), Box::new(LibRef(library.clone())), &options);
    library.set_sink(Some(session.sink()));
    let _ = runner.session.set(session);
    runner.settings_changed();

    let surface = WinSurface {
        app: app.clone(),
        web: RefCell::new(None),
        msg: msg.clone(),
        runner: Rc::downgrade(&runner),
        focused: Cell::new(false),
    };
    let kept = runner.source.borrow().kept_ground();
    let window = Rc::new(MarginWindow::new(WINDOW, surface, STARTUP_LABEL).with_ground(kept));
    desk.windows.borrow_mut().push(window.clone());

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
            let json = margin_core::apps::catalog(&found, super::apps::OWN, &super::apps_win32::by_name, &|_| None);
            (items.len(), found.iter().filter(|f| f.hostable).count(), json)
        });
        apps_tx.send((made, t0.elapsed()));
    });
    let weak = Rc::downgrade(&runner);
    msg.on(APPS, move |_, _| {
        let Some(r) = weak.upgrade() else { return };
        for (made, took) in apps_rx.drain() {
            match made {
                Ok((all, hostable, json)) => {
                    log::note(format!(
                        "hosted: the apps: {all} in the shell's list, {hostable} hostable, read in {} ms",
                        took.as_millis()
                    ));
                    let message = margin_core::page::push::envelope("apps", "apps", &json);
                    *r.apps.borrow_mut() = json;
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
            (r.msg.waker(KEYS))();
        }
    });
    match started {
        Ok(ev) => *runner.events.borrow_mut() = Some(ev),
        Err(e) => log::warn(format!("hosted: no window events ({e}): Margin's keys follow only its own window")),
    }

    let weak = Rc::downgrade(&runner);
    app.set_listener(move |e| {
        let Some(r) = weak.upgrade() else { return };
        let Some(w) = r.desk.window(WINDOW) else { return };
        match e {
            AppEvent::Resized { width, height, shown } => {
                if shown != Shown::Minimized
                    && let Some(web) = w.surface.web.borrow().as_ref()
                {
                    web.resize(width, height);
                }
            }
            AppEvent::Activated { on } => {
                // (Margin's own window in front: its own process' foreground event isn't heard, this is.)
                if on {
                    r.front_pid.set(Some(std::process::id()));
                    (r.msg.waker(KEYS))();
                }
                w.surface.focused.set(on);
                r.desk.front.set(on.then_some(WINDOW));
                if on {
                    let _ = r.input(json!({ "type": "windowFocused", "window": WINDOW }));
                }
            }
            AppEvent::CloseAsked => r.quit("its window closed"),
            // (The keyboard came to the window itself, an activation's or a click's: on to its web view.)
            AppEvent::Focused => {
                if let Some(web) = w.surface.web.borrow().as_ref() {
                    web.focus();
                }
            }
            AppEvent::Moved | AppEvent::MoveLoop { .. } | AppEvent::Scale { .. } => {}
        }
    });

    // The library open (the first run's space), then the window, before its page loads.
    for input in super::launch_inputs(WINDOW) {
        let _ = runner.input(input);
    }

    // Its page: the overlay's files beside margin.exe, in one web view environment.
    let exe = std::env::current_exe().unwrap_or_default();
    let files = OverlayFiles::load(&crate::paths::overlay_dir(&exe)).unwrap_or_else(|e| {
        log::warn(format!("hosted: the page's files couldn't be read ({e}): Margin's window stays empty"));
        OverlayFiles::default()
    });
    let weak = Rc::downgrade(&runner);
    // (Its own user data, beside the overlay shell's: an environment's arguments are one per folder. Chromium's occlusion
    // check off: on the PC it took Margin's shown window for hidden (`document.visibilityState` "hidden", 2026-11-30) and
    // paused its page, which then drew nothing; with the check off, "visible" and drawn.)
    let user_data = paths.root.join("WebView2Hosted");
    WebViewEnv::create_with(&user_data, files, "--disable-features=CalculateNativeWinOcclusion", move |made| {
        let Some(r) = weak.upgrade() else { return };
        let env = match made {
            Ok(env) => {
                let _ = r.env.set(env.clone());
                env
            }
            Err(e) => return log::warn(format!("hosted: no web view: {e}")),
        };
        let Some(w) = r.desk.window(WINDOW) else { return };
        let app = w.surface.app.clone();
        let weak = Rc::downgrade(&r);
        WebView::create(&env, app.hwnd(), app.client_size(), move |made| {
            let Some(r) = weak.upgrade() else { return };
            let Some(w) = r.desk.window(WINDOW) else { return };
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
            let (window, runner) = (Rc::downgrade(&w), Rc::downgrade(&r));
            web.on_event(move |e| {
                let Some(w) = window.upgrade() else { return };
                match e {
                    WebViewEvent::AltF4 => {
                        if let Some(r) = runner.upgrade() {
                            r.quit_key();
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
            w.surface.app.show();
            web.navigate();
            *w.surface.web.borrow_mut() = Some(web);
        });
    });

    let code = crate::app::message_loop();
    // (Its keys let go, its events stopped.)
    runner.events.borrow_mut().take();
    let _ = runner.input(json!({ "type": "quitting" }));
    log::note("hosted: Margin quits");
    code
}
