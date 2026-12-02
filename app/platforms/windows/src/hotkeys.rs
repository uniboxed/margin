//! Margin's hot keys (app/platforms/macos/shell/Shortcuts.swift's Carbon part): `RegisterHotKey` for each combination
//! (keys.rs) on Margin's message window, one by one (`register_one`, `unregister_one`: margin-core's `AppShortcuts`
//! holds and lets go each key itself, hosted/keys.rs). WM_HOTKEY becomes a `HotKeyHit`. Windows only.
//!
//! Repeats: every combination is registered without `MOD_NOREPEAT`, so Windows sends WM_HOTKEY again at the
//! keyboard's own repeat delay and rate while it's held (the core drops the repeats of a command that doesn't repeat).
//! WM_HOTKEY doesn't say which is a repeat, so while a hit's key stays down (polled every 30 ms) the next hits of the
//! same combination are marked `repeat`. A combination another app holds fails to register, said by `register_one`.

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::{Rc, Weak};

use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, GetKeyboardLayout, HOT_KEY_MODIFIERS, MAPVK_VSC_TO_VK_EX, MapVirtualKeyExW, RegisterHotKey,
    UnregisterHotKey,
};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId, WM_HOTKEY};

use crate::keys::{Combo, Key, describe};
use crate::msgwin::MessageWindow;
use crate::win::error_text;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HotKeyHit {
    pub id: u32,
    pub repeat: bool,
}

type OnHit = Rc<RefCell<Box<dyn FnMut(HotKeyHit)>>>;

const HELD_TIMER: usize = 0x484B; // "HK"
const HELD_POLL_MS: u32 = 30;
const MAX_ID: u32 = 0xBFFF;

#[derive(Default)]
struct Inner {
    /// Registered now: id → the virtual key it was registered with.
    registered: HashMap<u32, u32>,
    /// The hit whose key is still down: its id and virtual key.
    held: Option<(u32, u32)>,
}

pub struct HotKeys {
    window: Weak<MessageWindow>,
    inner: Rc<RefCell<Inner>>,
}

/// The virtual key for a key in the keyboard layout of the window in front (where the keys are typed).
fn virtual_key(key: Key) -> u32 {
    match key {
        Key::Vk(vk) => vk,
        Key::Scan { scan, us_vk } => {
            // SAFETY: plain reads: the foreground window's thread (0 if none: this thread's layout), its layout,
            // and the layout's mapping of a scan code.
            let vk = unsafe {
                let thread = GetWindowThreadProcessId(GetForegroundWindow(), None);
                MapVirtualKeyExW(scan, MAPVK_VSC_TO_VK_EX, Some(GetKeyboardLayout(thread)))
            };
            if vk == 0 { us_vk } else { vk }
        }
    }
}

fn key_down(vk: u32) -> bool {
    // SAFETY: only reads the key's state.
    unsafe { GetAsyncKeyState(vk as i32) < 0 }
}

impl HotKeys {
    /// Hot keys on `window` (none registered until `register_one`). `on_hit` runs on the UI thread.
    pub fn new(window: &Rc<MessageWindow>, on_hit: impl FnMut(HotKeyHit) + 'static) -> Self {
        let inner = Rc::new(RefCell::new(Inner::default()));
        let on_hit: OnHit = Rc::new(RefCell::new(Box::new(on_hit)));
        let weak_window = Rc::downgrade(window);
        let weak_inner = Rc::downgrade(&inner);
        window.on(WM_HOTKEY, move |wparam, _| {
            let Some(inner) = weak_inner.upgrade() else { return };
            let id = wparam.0 as u32;
            let hit = {
                let Ok(mut s) = inner.try_borrow_mut() else { return };
                let Some(&vk) = s.registered.get(&id) else { return };
                let repeat = s.held.is_some_and(|(held, _)| held == id);
                if !repeat {
                    s.held = Some((id, vk));
                }
                HotKeyHit { id, repeat }
            };
            if !hit.repeat
                && let Some(w) = weak_window.upgrade()
            {
                let inner = Rc::downgrade(&inner);
                let window = weak_window.clone();
                w.set_timer(HELD_TIMER, HELD_POLL_MS, move || {
                    let Some(inner) = inner.upgrade() else { return };
                    let Ok(mut s) = inner.try_borrow_mut() else { return };
                    let up = s.held.is_none_or(|(_, vk)| !key_down(vk));
                    if up {
                        s.held = None;
                        drop(s);
                        if let Some(w) = window.upgrade() {
                            w.kill_timer(HELD_TIMER);
                        }
                    }
                });
            }
            if let Ok(mut f) = on_hit.try_borrow_mut() {
                f(hit);
            }
        });
        Self { window: Rc::downgrade(window), inner }
    }

    /// One combination registered by its id, repeatable at the keyboard's rate (margin-core's `AppShortcuts` holds and
    /// lets go each key itself, and drops the repeats of a command that doesn't repeat).
    pub fn register_one(&self, id: u32, combo: Combo) -> Result<(), String> {
        let Some(window) = self.window.upgrade() else { return Err("no message window".into()) };
        if id >= MAX_ID {
            return Err("an id out of range".into());
        }
        let vk = virtual_key(combo.key);
        // SAFETY: our message window, on this thread; the id is in the application range.
        match unsafe { RegisterHotKey(Some(window.hwnd()), id as i32, HOT_KEY_MODIFIERS(combo.modifiers), vk) } {
            Ok(()) => {
                self.inner.borrow_mut().registered.insert(id, vk);
                Ok(())
            }
            Err(e) => Err(format!("{} didn't register: {}", describe(&combo), error_text(e))),
        }
    }

    /// One combination let go by its id.
    pub fn unregister_one(&self, id: u32) {
        let was = self.inner.borrow_mut().registered.remove(&id).is_some();
        if let (true, Some(window)) = (was, self.window.upgrade()) {
            // SAFETY: an id this module registered on our window.
            let _ = unsafe { UnregisterHotKey(Some(window.hwnd()), id as i32) };
        }
        let mut s = self.inner.borrow_mut();
        if s.held.is_some_and(|(held, _)| held == id) {
            s.held = None;
        }
    }

    fn unregister_all(&self) {
        let ids: Vec<u32> = self.inner.borrow_mut().registered.drain().map(|(id, _)| id).collect();
        let Some(window) = self.window.upgrade() else { return };
        for id in ids {
            // SAFETY: an id this module registered on our window.
            let _ = unsafe { UnregisterHotKey(Some(window.hwnd()), id as i32) };
        }
        self.inner.borrow_mut().held = None;
        window.kill_timer(HELD_TIMER);
    }
}

impl Drop for HotKeys {
    fn drop(&mut self) {
        self.unregister_all();
        if let Some(w) = self.window.upgrade() {
            w.off(WM_HOTKEY);
        }
    }
}
