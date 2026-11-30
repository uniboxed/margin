//! The hosting engine's events and what they mean for the session (moved from the Mac's HostedSession.swift
//! `hostEvent` and `closePaneWindow`, 2026-11-30, so Windows' margin.exe reacts by the same rules): a host parked with
//! nothing in its place, a host's window in place mid-way through its show, a host gone (its app quit by the person, its
//! window closed, or closed by Margin), and a profile's split-pane window given back.
//!
//! The engine tells its events (the Mac: HostEngine `onEvent`, the `hostEvent` input); every choice of what's
//! forgotten, closed or drawn again is here.

use serde_json::json;

use super::hosting::HostTarget;
use super::state::role_name;
use super::{Core, Field};
use crate::hosted_browser::Role;
use crate::page::Pace;

/// The engine's events the session acts on, by the names the platform gives them; the others (opened, shown, failed,
/// promoted…) are the engine's own business.
pub const KINDS: &[&str] = &["unshown", "revealed", "quitByUser", "windowClosed", "closed"];

impl Core {
    /// An event of the hosting engine's about `host` (its id).
    pub(crate) fn host_event(&self, kind: &str, host: &str) {
        match kind {
            // Parked with nothing in its place (Margin's window left full screen, its window strayed): its items keep their
            // page, none is shown.
            "unshown" => {
                let items: Vec<String> =
                    self.read(|s| s.open.iter().filter(|(_, o)| o.host == host).map(|(i, _)| i.clone()).collect());
                self.edit(Field::Shown, |s| s.shown.retain(|_, i| !items.contains(i)));
                self.forget_in_layouts(host);
                self.exec.notify();
            }
            // Its window in place mid-way through its show: the item's name off the page card now, not when the show
            // returns (the engine has told the window which window to open onto).
            "revealed" => {
                if self.read(|s| s.showing.contains_key(host))
                    && let Some(w) = self.hosting()
                {
                    self.ports.set_showing(w, None, None, Pace::Usual);
                }
                return;
            }
            "quitByUser" | "windowClosed" | "closed" => self.host_gone(host),
            _ => return,
        }
        self.ports.changed();
        // (Whether Margin's window still hosts is settled once the engine is done: these come mid-operation.)
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move { c.settle_hosting() });
    }

    /// A host gone: a profile's main window's pane windows go with it (docs/PEEK-SPLIT.md §4); it's out of every layout
    /// (a layout whose main went is gone with it); its items have no page; a profile's window by that id forgotten, its
    /// copy's loading with it for a main one; the preview card told; the loading drawn again.
    fn host_gone(&self, host: &str) {
        let panes: Vec<(String, Role)> = self.read(|s| {
            s.safari_windows
                .keys()
                .filter(|(p, r)| matches!(r, Role::Pane(_)) && HostTarget::Safari(p.clone(), Role::Main).id() == host)
                .cloned()
                .collect()
        });
        for (p, role) in panes {
            self.note(format!("Safari window of {p}'s {}: closed with its profile's main window", role_name(role)));
            self.close_pane_window(&p, role);
        }
        self.forget_in_layouts(host);
        self.exec.notify();
        let items: Vec<String> =
            self.read(|s| s.open.iter().filter(|(_, o)| o.host == host).map(|(i, _)| i.clone()).collect());
        self.edit(Field::Open, |s| s.open.retain(|i, _| !items.contains(i)));
        self.edit(Field::SafariTabs, |s| s.safari_tabs.retain(|i, _| !items.contains(i)));
        self.edit(Field::SafariAudio, |s| s.safari_audio.retain(|i, _| !items.contains(i)));
        self.edit(Field::Shown, |s| s.shown.retain(|_, i| !items.contains(i)));
        let windows: Vec<(String, Role)> = self.read(|s| {
            s.safari_windows.keys().filter(|(p, r)| HostTarget::Safari(p.clone(), *r).id() == host).cloned().collect()
        });
        for (p, role) in windows {
            self.edit(Field::SafariWindows, |s| s.safari_windows.remove(&(p.clone(), role)));
            if role == Role::Main {
                self.loading_forget(None, false, false, Some(&p));
            }
        }
        self.card_host_gone(host);
        self.refresh_loading();
    }

    /// A profile's split-pane window given back, in the session's queue (in use again since: kept): its host closed, the
    /// window closed by its copy, its items left with no page.
    pub(crate) fn close_pane_window(&self, profile: &str, role: Role) {
        let Some(c) = self.rc() else { return };
        let profile = profile.to_string();
        self.exec.enqueue(async move {
            let id = HostTarget::Safari(profile.clone(), role).id();
            let in_use =
                c.read(|s| s.layouts.values().any(|l| l.items().any(|i| s.open.get(i).is_some_and(|o| o.host == id))));
            if in_use {
                return;
            }
            if c.ports.is_hosted(&id) {
                c.engine("close", json!({ "host": id })).await;
            }
            if let Some(n) = c.read(|s| s.safari_windows.get(&(profile.clone(), role)).copied()) {
                c.edit(Field::SafariWindows, |s| s.safari_windows.remove(&(profile.clone(), role)));
                c.close_window(Some(&profile), n).await;
            }
            let items: Vec<String> =
                c.read(|s| s.open.iter().filter(|(_, o)| o.host == id).map(|(i, _)| i.clone()).collect());
            c.edit(Field::Open, |s| s.open.retain(|i, _| !items.contains(i)));
            c.edit(Field::SafariTabs, |s| s.safari_tabs.retain(|i, _| !items.contains(i)));
        });
    }
}
