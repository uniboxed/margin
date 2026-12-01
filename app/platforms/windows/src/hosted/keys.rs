//! Margin's keys in `--hosted` (step 6d-1; the rules are margin-core's: `shortcuts::AppShortcuts` holds and lets go,
//! `hosted_active` says when, `session` app_keys.rs says what each does and where): Windows registers them
//! (`RegisterHotKey`, hotkeys.rs), reads what's in front, tells the session each key as `runKey`, and carries out its
//! answer. OS-neutral; the Win32 side is win32.rs's.

use margin_core::session::quit::QuitChoice;
use margin_core::shortcuts::{AppCommand, AppShortcuts, Bindings, Combo, Front, HotKeyRegistrar, Run};
use serde_json::{Value, json};

/// What the session is told of a key (app_keys.rs `runKey`).
pub fn run_key(run: Run) -> Value {
    json!({ "type": "runKey", "name": run.command.name(), "repeat": run.is_repeat })
}

/// What `runKey`'s answer says to do.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum KeyDo {
    /// Not now, and why (no such key, the start screen up).
    Refused(String),
    /// A new Margin window.
    NewWindow,
    /// This text to that window's page.
    Push { window: i64, text: String },
    /// An answer that isn't one of those.
    Nothing,
}

pub fn reply(v: &Value) -> KeyDo {
    if let Some(why) = v.get("refused") {
        return KeyDo::Refused(why.as_str().map_or_else(|| why.to_string(), str::to_owned));
    }
    if v.get("newWindow").and_then(Value::as_bool) == Some(true) {
        return KeyDo::NewWindow;
    }
    match (v.get("window").and_then(Value::as_i64), v.get("push")) {
        (Some(window), Some(Value::String(text))) => KeyDo::Push { window, text: text.clone() },
        (Some(window), Some(push)) if !push.is_null() => KeyDo::Push { window, text: push.to_string() },
        _ => KeyDo::Nothing,
    }
}

/// What's in front, as the core's gate reads it: the front window's process (None: unread), Margin's own, whether the
/// front window is one Margin hosts (none until the engine: step 6b-2), whether a Margin window is open, and whether
/// Margin's window is on the virtual desktop shown.
pub fn front(front_pid: Option<u32>, own: u32, hosted: bool, window_open: bool, on_desktop: bool) -> Front {
    Front { pid: front_pid, own, hosted, window_open, on_current_space: on_desktop }
}

/// The OS's side of registering: one combination by its id (hotkeys.rs's `register_one`, a test's).
pub trait Keys {
    fn register(&self, id: u32, combo: &Combo) -> Result<(), String>;
    fn unregister(&self, id: u32);
}

/// The core's registrar over the OS's: each key repeatable at the keyboard's rate (the core drops the repeats of a
/// command that doesn't repeat: `os_repeat`), what failed said.
pub struct Registrar<'a, K: Keys> {
    pub keys: &'a K,
    pub failed: Vec<String>,
}

impl<K: Keys> HotKeyRegistrar for Registrar<'_, K> {
    fn register(&mut self, combo: &Combo, id: u32) -> bool {
        match self.keys.register(id, combo) {
            Ok(()) => true,
            Err(why) => {
                self.failed.push(why);
                false
            }
        }
    }
    fn unregister(&mut self, id: u32) {
        self.keys.unregister(id);
    }
}

/// Margin's keys from its own settings again (source.rs `key_bindings`: a key changed in Margin's Settings, or Reset):
/// held at once if they're held now, the combinations dropped let go, the ones kept untouched (margin-core
/// `AppShortcuts::rebind`); let go now: kept for the next hold. `keys`: the OS's (None: its hot keys not made yet, so
/// none held). What another app holds, said.
pub fn rebind<K: Keys>(shortcuts: &mut AppShortcuts, keys: Option<&K>, next: Bindings) -> Vec<String> {
    match keys {
        Some(keys) => {
            let mut r = Registrar { keys, failed: Vec::new() };
            shortcuts.rebind(&mut r, next);
            r.failed
        }
        None => {
            let mut none = Unmade;
            shortcuts.rebind(&mut none, next);
            Vec::new()
        }
    }
}

/// No hot keys yet: nothing registered (the keys aren't held without them: win32.rs `keys_front`).
struct Unmade;

impl HotKeyRegistrar for Unmade {
    fn register(&mut self, _: &Combo, _: u32) -> bool {
        false
    }
    fn unregister(&mut self, _: u32) {}
}

/// What the quit key does now: the prompt up, its Quit chosen (the key again); asking off, Margin quits at once
/// (margin-core `asks`); else the prompt.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum QuitKey {
    Choose(QuitChoice),
    QuitNow,
    Prompt,
}

pub fn quit_key(prompt_up: bool, asking: bool) -> QuitKey {
    if prompt_up {
        QuitKey::Choose(QuitChoice::Quit)
    } else if margin_core::session::quit::asks(true, asking) {
        QuitKey::Prompt
    } else {
        QuitKey::QuitNow
    }
}

/// A command's name for the log.
pub fn said(command: AppCommand) -> &'static str {
    command.name()
}

/// A key pressed while Margin's own page has the keyboard (its web view's accelerator key, before the page sees it).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PageKey {
    /// Its virtual-key code; a key going down (not up); held down before (the keyboard's repeat).
    pub vk: u32,
    pub down: bool,
    pub repeat: bool,
    pub ctrl: bool,
    pub shift: bool,
    pub alt: bool,
}

/// Whether it's Margin's Close Tab in its own window: Ctrl+W, as the Mac's menu has ⌘W there.
pub fn closes_tab(k: PageKey) -> bool {
    k.vk == 0x57 && k.down && !k.repeat && k.ctrl && !k.shift && !k.alt
}

/// What a hosted app's own key Margin took does, as the session answers it (margin-core session/app_keys.rs).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum AppKeyDo {
    /// Margin's Close Tab in that window.
    CloseTab { window: i64 },
    /// Nothing (its words for the log).
    Nothing(String),
}

/// The session's input for a hosted app's own key, in the window of its that has the keys (`hosted`: the window
/// Margin hosts, by its host's id; None: another of its windows, unread).
pub fn app_key_input(key: margin_core::shortcuts::AppKey, hosted: Option<&str>) -> Value {
    let index = margin_core::shortcuts::AppKey::ALL.iter().position(|k| *k == key).unwrap_or(usize::MAX);
    let at = hosted.map_or(Value::Null, |h| serde_json::json!({ "kind": "hosted", "host": h }));
    serde_json::json!({ "type": "appKey", "key": index, "at": at })
}

/// The session's answer to it.
pub fn app_key_reply(v: &Value) -> AppKeyDo {
    match (v.get("do").and_then(Value::as_str), v.get("window").and_then(Value::as_i64)) {
        (Some("closeTab"), Some(window)) => AppKeyDo::CloseTab { window },
        _ => AppKeyDo::Nothing(v.get("done").and_then(Value::as_str).unwrap_or("no answer").to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ctrl_f4_in_a_hosted_app_is_told_as_its_close_tab_and_its_answer_read() {
        use margin_core::shortcuts::AppKey;
        assert_eq!(
            app_key_input(AppKey::CloseTab, Some("app:x")),
            serde_json::json!({ "type": "appKey", "key": 0, "at": { "kind": "hosted", "host": "app:x" } })
        );
        assert_eq!(app_key_input(AppKey::CloseTab, None)["at"], Value::Null, "unread: the session does nothing");
        assert_eq!(
            app_key_reply(&serde_json::json!({ "do": "closeTab", "window": 1 })),
            AppKeyDo::CloseTab { window: 1 }
        );
        assert_eq!(app_key_reply(&serde_json::json!({ "done": "nothing" })), AppKeyDo::Nothing("nothing".into()));
        assert!(matches!(app_key_reply(&Value::Null), AppKeyDo::Nothing(_)));
    }
    use margin_core::shortcuts::{AppShortcuts, KeyRepeat, Os, default_bindings, hosted_active};
    use std::cell::RefCell;
    use std::collections::BTreeMap;

    #[test]
    fn ctrl_w_in_margins_own_page_is_its_close_tab_once_per_press() {
        let w = PageKey { vk: 0x57, down: true, ctrl: true, ..PageKey::default() };
        assert!(closes_tab(w));
        assert!(!closes_tab(PageKey { repeat: true, ..w }), "held: one item closed, not one per repeat");
        assert!(!closes_tab(PageKey { down: false, ..w }), "its key going up");
        assert!(!closes_tab(PageKey { ctrl: false, ..w }), "W alone: typed");
        assert!(!closes_tab(PageKey { shift: true, ..w }), "Ctrl+Shift+W: not Close Tab");
        assert!(!closes_tab(PageKey { alt: true, ..w }));
        assert!(!closes_tab(PageKey { vk: 0x54, ..w }), "Ctrl+T: the palette's, a hot key");
    }

    #[derive(Default)]
    struct Fake {
        held: RefCell<BTreeMap<u32, String>>,
        taken: Vec<String>,
    }

    impl Keys for Fake {
        fn register(&self, id: u32, combo: &Combo) -> Result<(), String> {
            let text = combo.text();
            if self.taken.contains(&text) {
                return Err(format!("{text} is another app's"));
            }
            self.held.borrow_mut().insert(id, text);
            Ok(())
        }
        fn unregister(&self, id: u32) {
            self.held.borrow_mut().remove(&id);
        }
    }

    #[test]
    fn the_quit_key_chooses_quit_quits_or_asks() {
        assert_eq!(quit_key(true, true), QuitKey::Choose(QuitChoice::Quit), "Alt+F4 again with the prompt up");
        assert_eq!(quit_key(false, true), QuitKey::Prompt);
        assert_eq!(quit_key(false, false), QuitKey::QuitNow, "Always quit chosen once");
    }

    #[test]
    fn a_key_told_to_the_session_and_its_answer_read() {
        let run = Run { command: AppCommand::parse("palette").unwrap(), is_repeat: false };
        assert_eq!(run_key(run), json!({ "type": "runKey", "name": "palette", "repeat": false }));
        assert_eq!(
            reply(&json!({ "refused": "the start screen is up" })),
            KeyDo::Refused("the start screen is up".into())
        );
        assert_eq!(reply(&json!({ "newWindow": true })), KeyDo::NewWindow);
        let push = json!({ "type": "command", "name": "palette" });
        assert_eq!(reply(&json!({ "window": 1, "push": push })), KeyDo::Push { window: 1, text: push.to_string() });
        assert_eq!(
            reply(&json!({ "window": 2, "push": "{\"a\":1}" })),
            KeyDo::Push { window: 2, text: "{\"a\":1}".into() }
        );
        assert_eq!(reply(&json!({})), KeyDo::Nothing);
    }

    // A key changed in Margin's Settings (source.rs `key_bindings`, margin-core `settings_bindings`): held at once while
    // the keys are, its old combination let go, the others kept; let go meanwhile, held as changed at the next hold.
    #[test]
    fn a_settings_change_rebinds_the_keys_live() {
        use margin_core::shortcuts::settings_bindings;
        let fake = Fake::default();
        let mut keys = AppShortcuts::new(default_bindings(Os::Windows), KeyRepeat::windows(1, 31));
        let own = 100;
        let mut r = Registrar { keys: &fake, failed: Vec::new() };
        keys.set_active(&mut r, hosted_active(front(Some(own), own, false, true, true)));
        let held = || fake.held.borrow().values().cloned().collect::<Vec<_>>();
        assert!(held().contains(&"Ctrl+Alt+ArrowDown".to_string()));
        let ids_before: Vec<u32> = fake.held.borrow().keys().copied().collect();
        let settings = |v: Value| settings_bindings(v.as_object().unwrap_or(&serde_json::Map::new()), Os::Windows);
        let changed = settings(json!({ "shortcuts": { "nextTab": "Ctrl+Shift+KeyJ" } }));
        assert!(rebind(&mut keys, Some(&fake), changed).is_empty());
        assert!(held().contains(&"Ctrl+Shift+KeyJ".to_string()), "held at once: {:?}", held());
        assert!(!held().contains(&"Ctrl+Alt+ArrowDown".to_string()), "the old one let go");
        assert_eq!(held().len(), ids_before.len());
        let palette = fake.held.borrow().iter().find(|(_, c)| *c == "Ctrl+KeyT").map(|(id, _)| *id);
        assert!(palette.is_some_and(|id| ids_before.contains(&id)), "a kept one keeps its hot key");
        // (Let go, then changed: nothing registered meanwhile; the next hold has the change.)
        let mut r = Registrar { keys: &fake, failed: Vec::new() };
        keys.set_active(&mut r, false);
        assert!(rebind::<Fake>(&mut keys, None, settings(json!({ "sidebarShortcut": "Alt+KeyK" }))).is_empty());
        assert!(fake.held.borrow().is_empty());
        let mut r = Registrar { keys: &fake, failed: Vec::new() };
        keys.set_active(&mut r, true);
        assert!(held().contains(&"Alt+KeyK".to_string()) && !held().contains(&"Alt+KeyS".to_string()), "{:?}", held());
        assert!(
            !held().contains(&"Ctrl+Shift+KeyJ".to_string()),
            "that change replaced by the settings as they are now"
        );
    }

    #[test]
    fn held_while_margin_is_in_front_let_go_for_another_app() {
        let fake = Fake { taken: vec!["Ctrl+Shift+KeyL".into()], ..Fake::default() };
        let mut keys = AppShortcuts::new(default_bindings(Os::Windows), KeyRepeat::windows(1, 31));
        let own = 100;
        let mut set = |f: Front| {
            let mut r = Registrar { keys: &fake, failed: Vec::new() };
            let taken = keys.set_active(&mut r, hosted_active(f));
            (r.failed, taken.len())
        };
        // (Margin in front, its window open, on the desktop shown: every key but one another app holds.)
        let (failed, taken) = set(front(Some(own), own, false, true, true));
        assert!(!fake.held.borrow().is_empty());
        assert_eq!(failed.len(), taken, "each one another app holds said");
        let palette = fake.held.borrow().values().any(|c| c == "Ctrl+KeyT");
        assert!(palette, "the palette's Ctrl+T held: {:?}", fake.held.borrow());
        // (Another app in front, not hosted: every key let go, that app's own again.)
        set(front(Some(200), own, false, true, true));
        assert!(fake.held.borrow().is_empty());
        // (Margin's window on another desktop: the keys aren't Margin's even with a hosted app in front.)
        set(front(Some(200), own, true, true, false));
        assert!(fake.held.borrow().is_empty());
        // (Unread: none.)
        set(front(None, own, false, true, true));
        assert!(fake.held.borrow().is_empty());
    }
}
