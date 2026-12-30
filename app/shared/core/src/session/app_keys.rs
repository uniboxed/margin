//! Margin's keys while it hosts, and a hosted app's own window keys (moved from the Mac's ShellHostedGlue.swift
//! `runHosted` and `runAppKey`, 2026-11-30, so Windows' margin.exe acts on them by the same rules): which Margin window a
//! key of Margin's goes to and what its page is told to do, never while the start screen is up; and what ⌘W and ⌘M do
//! in an app Margin hosts, by which of its windows has the keys; a hosted Safari window's ⌘P and ⌘S passed on.
//!
//! The platform hears the keys (the Mac: its hot keys and the app-key guard) and reads which window of the app has
//! the keys; it carries out what's answered (a push to a window's page, a new Margin window, a window of the app's
//! closed or minimized through the OS).

use serde_json::{Value, json};

use super::Core;
use crate::shortcuts::{AppCommand, AppKey};

/// Which window of a hosted app has the keys, as the platform reads it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum KeyWindow {
    /// The window Margin hosts (its id).
    Hosted(String),
    /// Another window of the app's (the OS's number for it).
    Other(i64),
    /// Not read.
    Unread,
}

impl KeyWindow {
    /// From the platform's words: `{ kind: "hosted", host }`, `{ kind: "other", number }`, anything else unread.
    pub fn read(v: Option<&Value>) -> KeyWindow {
        let v = v.cloned().unwrap_or(Value::Null);
        match v.get("kind").and_then(Value::as_str) {
            Some("hosted") => {
                v.get("host").and_then(Value::as_str).map_or(KeyWindow::Unread, |h| KeyWindow::Hosted(h.into()))
            }
            Some("other") => v.get("number").and_then(Value::as_i64).map_or(KeyWindow::Unread, KeyWindow::Other),
            _ => KeyWindow::Unread,
        }
    }
}

/// A key of Margin's as its window's page is told it (overlay.ts's commands), in the bytes the Mac's Swift wrote them
/// (`type`, `name`, then `repeat` or `index`); None: not a page's (a new window).
pub fn page_command(command: AppCommand, repeat: bool) -> Option<String> {
    let name = command.name();
    Some(match command {
        AppCommand::NewWindow => return None,
        AppCommand::NextTab | AppCommand::PrevTab | AppCommand::NextSpace | AppCommand::PrevSpace => {
            format!("{{\"type\":\"command\",\"name\":\"{name}\",\"repeat\":{repeat}}}")
        }
        c if c.space_number().is_some() => {
            format!("{{\"type\":\"command\",\"name\":\"space-index\",\"index\":{}}}", c.space_number().unwrap_or(0))
        }
        c if c.item_number().is_some() => {
            format!("{{\"type\":\"command\",\"name\":\"item-index\",\"index\":{}}}", c.item_number().unwrap_or(0))
        }
        _ => format!("{{\"type\":\"command\",\"name\":\"{name}\"}}"),
    })
}

impl Core {
    /// The Margin window Margin's keys go to: the one hosting, else the one in front. With several Margin windows, each
    /// in a Space of its own, the one on the Space shown when the one hosting isn't there: the person is looking at it
    /// (2026-12-18: ⌘T in the first window, the second hosting, opened the second's palette and took them there).
    pub(crate) fn key_window(&self) -> Option<i64> {
        let hosting = self.hosting();
        // (A new window lies over the one that hosts, which stays as it is until something's shown in the new one: the person is
        // in the new one, and as what they picked there is on its way.)
        let ahead = |w: &i64| Some(*w) != hosting && (self.ports.window_is_new(*w) || self.requested_in(*w).is_some());
        if let Some(w) = self.ports.window(None).filter(ahead) {
            return Some(w);
        }
        let shown = self.pip.borrow().presence.as_ref().map(|p| p.shown.clone()).unwrap_or_default();
        if !shown.is_empty() && hosting.is_none_or(|h| !shown.contains(&h)) {
            let front = self.ports.window(None).filter(|w| shown.contains(w));
            if let Some(w) = front.or_else(|| shown.iter().next().copied()) {
                return Some(w);
            }
        }
        hosting.or_else(|| self.ports.window(None))
    }

    /// A key of Margin's pressed (`repeat`: a held key's repeat): `{ refused }` (the start screen up: nothing of
    /// Margin's usable yet, its page ignores its keys too; or no such key), `{ newWindow, private?, window }` (the window it's from), or the window and what its
    /// page is told (`{ window, push }`; no window: nothing). The tab keys' picks in that window are a cycle's.
    pub(crate) fn run_key(&self, name: &str, repeat: bool) -> Value {
        let Some(command) = AppCommand::parse(name) else { return json!({ "refused": "no such key" }) };
        if self.start_shown() {
            self.note(format!("{name}: not now, the start screen is up"));
            return json!({ "refused": "the start screen is up" });
        }
        // (⇧⌘N: a private window of Margin's own, over the one the keys go to: private_window.rs.)
        if command == AppCommand::NewPrivateWindow && self.options.borrow().private_windows {
            return json!({ "newWindow": true, "private": true, "window": self.key_window() });
        }
        // (⌘N: from the window the keys go to, whose space the new one opens on: window_space.rs.)
        let Some(push) = page_command(command, repeat) else {
            return json!({ "newWindow": true, "window": self.key_window() });
        };
        let Some(w) = self.key_window() else { return json!({ "window": null }) };
        if matches!(command, AppCommand::NextTab | AppCommand::PrevTab) {
            self.cycled(w);
        }
        json!({ "window": w, "push": push })
    }

    /// A hosted app's own window key (⌘W, ⌘M and the others the app-key guard holds) in the window of its that has
    /// the keys: `{ do: "closeTab", window }` (Margin's Close Tab in the window hosting, else the one in front),
    /// `{ do: "closeWindow", window }` (that Margin window), `{ do: "minimize", window }` (Margin put away
    /// from it, as its own minimize button does), `{ do: "fullPage", window }` (as that window's third button),
    /// `{ do: "closeOther" | "minimizeOther", number }` (that window of the app's, through the OS), or `{ done }`
    /// (nothing, or the preview card closed here), its words for the log.
    pub(crate) fn app_key(&self, key: AppKey, at: &KeyWindow) -> Value {
        let w = self.key_window();
        // (A new window, small over the one that hosts: the app behind it can still be the front one, whichever of its windows
        // has the keys. The person is in the new one.)
        if let Some(n) = w.filter(|n| self.ports.window_is_new(*n)) {
            let act = match key {
                AppKey::CloseTab => "closeTab",
                AppKey::CloseWindow => "closeWindow",
                AppKey::Minimize => "minimize",
                AppKey::FullScreen => "fullPage",
                _ => return json!({ "done": "in a new window: nothing" }),
            };
            return json!({ "do": act, "window": n });
        }
        match (key, at) {
            // (The preview card has the keys: the card closes, never the item under it.)
            (AppKey::CloseTab, KeyWindow::Hosted(id)) if id.ends_with("#card") => {
                let closed = self.close_card_for_key(w);
                let done = if closed {
                    format!("the card closed in Margin's window {}", w.unwrap_or(0))
                } else {
                    "the card's window, no card open: nothing".to_string()
                };
                json!({ "done": done })
            }
            // (A browser's whole private window: its tabs and it are its browser's own. Its keys aren't held there
            // (shortcuts.rs), and one that comes all the same does nothing here, never Margin's Close Tab. One of a page alone
            // is as any page's.)
            (AppKey::CloseTab | AppKey::CloseWindow | AppKey::CloseOthers, KeyWindow::Hosted(id))
                if super::private::is_private_host(id) && !self.private_is_bare(id) =>
            {
                json!({ "done": "in a private window: its browser's own" })
            }
            (AppKey::CloseTab, KeyWindow::Hosted(_)) => match w {
                Some(w) => json!({ "do": "closeTab", "window": w }),
                None => json!({ "done": "no Margin window: nothing" }),
            },
            (AppKey::CloseTab, KeyWindow::Other(n)) => json!({ "do": "closeOther", "number": n }),
            (AppKey::Minimize, KeyWindow::Other(n)) => json!({ "do": "minimizeOther", "number": n }),
            // (An app fills the page, no button of Margin's window in sight and the menu bar the app's: the only key there is
            // to close it. The only one too, as Margin's own menu and any browser's do; a click on its Dock icon brings it back.)
            (AppKey::CloseWindow, KeyWindow::Hosted(_)) if w.is_some() => {
                json!({ "do": "closeWindow", "window": w })
            }
            // (The page's window can't go into the Dock by itself, out of Margin: Margin does.)
            (AppKey::Minimize, KeyWindow::Hosted(_)) if w.is_some() => json!({ "do": "minimize", "window": w }),
            // (⌃⌘F in the page: Margin's own full page or full screen and back, the page's window never full screen by itself.)
            (AppKey::FullScreen, KeyWindow::Hosted(id)) if w.is_some() && !id.ends_with("#card") => {
                json!({ "do": "fullPage", "window": w })
            }
            (_, KeyWindow::Unread) => json!({ "done": "the window with its keys unread: nothing" }),
            (_, KeyWindow::Hosted(_)) => {
                json!({ "done": "in the window Margin hosts: nothing (it would take it out of Margin)" })
            }
            (_, KeyWindow::Other(n)) => {
                json!({ "done": format!("in its window {n}: nothing (it would take it out of Margin)") })
            }
        }
    }

    /// A Margin window's next/previous-tab picks are a cycle's from now (the session's cycle hold, requests.rs).
    pub(crate) fn cycled(&self, w: i64) {
        let now = self.ports.now();
        self.edit(super::Field::CycledAt, |s| s.cycled_at.insert(w, now));
    }
}
