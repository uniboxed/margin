//! Auto-archive (MacPro, 2026-12-02: the feature kept, as one rule in the core): a web item that isn't pinned, isn't a
//! favorite and isn't in use, unused for more than `archiveAfterHours` (Settings › Tabs; 12 when unset or not a number
//! of hours, 0: never), goes to the archive the same way a close does (the library's `closeTab`: its archive entry, its
//! live page closed by the close's own request).
//!
//! - **In use:** shown in a Margin window, a pane of a window's layout, asked for in one (on its way), or playing: its
//!   page plays sound (its copy's `hostSound`, any browser) or plays in a Safari copy's mini player (its `media` push:
//!   a source `playing`). Archiving one would close its page and stop its sound, as the old extension never did.
//! - **Unused since:** the later of the library's `lastUsed` (wall ms, set when it's picked) and its `usedUntil` (wall
//!   ms, set when it stops being in use: `updateItem`'s `usedAt`, written after the state change that took it out of
//!   use, never from inside it; and for each item in use when Margin quits): an item shown for hours counts as used
//!   until it left, also after a restart. Its own field: `lastUsed` stays the last pick, which the library's picks
//!   read (a split's partner, the item after a close). An item never used (neither set) counts as used when this run
//!   first saw it.
//! - **When:** passes on the session's own deadlines (`sleep`), never a timer of the platform's: the first once the
//!   start is over (`preparation_over`: never before the start shows its last item again; where nothing is prepared at
//!   the start, Windows', with the session), then at the earliest item's due time, at most an hour apart (a change the
//!   session isn't told of, such as a pin removed, and a computer asleep, whose monotonic clock may stop, are caught up
//!   within the hour). A settings change runs a pass at once, with the new hours. Off (0): no pass, no deadline.
//!   Nothing while Margin quits.

use std::collections::BTreeSet;

use serde_json::{Value, json};

use super::target::Target;
use super::{Core, object};

/// The setting's default (the extension's `archiveAfterHours: 12`, settings-form.ts).
const DEFAULT_HOURS: f64 = 12.0;
/// The longest wait between two passes.
const LOOK_AGAIN: f64 = 3600.0;

impl Core {
    /// `archiveAfterHours` in seconds; None: never.
    fn archive_after(&self) -> Option<f64> {
        let hours = match self.ports.settings().get("archiveAfterHours").and_then(Value::as_f64) {
            Some(h) if h.is_finite() && h >= 0.0 => h,
            _ => DEFAULT_HOURS,
        };
        (hours > 0.0).then_some(hours * 3600.0)
    }

    /// The items in use now: shown in a Margin window, a pane of a window's layout, asked for in one, playing.
    fn in_view_now(&self) -> BTreeSet<String> {
        let mut now: BTreeSet<String> = self.read(|s| {
            s.shown
                .values()
                .chain(s.requested.values())
                .cloned()
                .chain(s.layouts.values().flat_map(|l| l.items().map(str::to_string).collect::<Vec<_>>()))
                .chain(s.safari_audio.iter().filter(|(_, (audible, _))| *audible).map(|(i, _)| i.clone()))
                .collect()
        });
        now.extend(self.playing.borrow().values().flatten().cloned());
        now
    }

    /// What's in use changed (the shown items, the layouts, a window's item asked for, an item's sound, the mini
    /// player's): each item that left it written as used until now, once the change is over (no port is read inside
    /// a state change: the ports call back into the session).
    pub(crate) fn view_changed(&self) {
        let now = self.in_view_now();
        let left: Vec<String> = self.in_view.borrow().difference(&now).cloned().collect();
        *self.in_view.borrow_mut() = now;
        if left.is_empty() {
            return;
        }
        // (One write for each, however many changes come before it: the task queued takes them all.)
        let queued = !self.leaving.borrow().is_empty();
        self.leaving.borrow_mut().extend(left);
        if queued {
            return;
        }
        let Some(c) = self.rc() else { return };
        self.exec.spawn(async move {
            let items: Vec<String> = std::mem::take(&mut *c.leaving.borrow_mut()).into_iter().collect();
            c.used_now(&items);
        });
    }

    /// What a Safari copy's window plays in its mini player now (its `media` push's sources `playing`; route.rs).
    pub(crate) fn playing_in(&self, profile: &str, window: i64, items: Vec<String>) {
        let key = (profile.to_string(), window);
        {
            let mut playing = self.playing.borrow_mut();
            if playing.get(&key) == Some(&items) || (items.is_empty() && !playing.contains_key(&key)) {
                return;
            }
            if items.is_empty() {
                playing.remove(&key);
            } else {
                playing.insert(key, items);
            }
        }
        self.view_changed();
    }

    /// Margin quits: what's in use now written as used until now (it isn't in use again before the next start's
    /// first pass, or, on Windows, at all).
    pub(crate) fn archive_quitting(&self) {
        let items: Vec<String> = self.in_view.borrow().iter().cloned().collect();
        self.used_now(&items);
    }

    /// Each of these web items written as used until now (`updateItem`'s `usedAt`: never earlier than it was).
    fn used_now(&self, items: &[String]) {
        let at = self.ports.wall() * 1000.0;
        for id in items {
            if matches!(self.target_of(id), Some(Target::Web { .. })) {
                self.perform("updateItem", object(json!({ "tabId": id, "usedAt": at })));
            }
        }
    }

    /// Auto-archive's passes started (the start over), or started again with the settings as they are now (a settings
    /// change): the pass at once, the one before let go at its next deadline.
    pub(crate) fn start_auto_archive(&self) {
        let run = self.archive_run.get() + 1;
        self.archive_run.set(run);
        let Some(c) = self.rc() else { return };
        self.exec.spawn(async move {
            // A prepared window may still be behind its loader. Bulk closes here would be
            // queued ahead of the first show. Wait for its completion (or cancellation)
            // without polling, then let the shell deliver the reveal before editing state.
            if run == 1 && c.resuming().is_some() && c.archive_after().is_some() {
                while c.resuming().is_some() && c.archive_run.get() == run && c.quit_at.get().is_none() {
                    c.exec.changed().await;
                }
                if c.archive_run.get() != run || c.quit_at.get().is_some() {
                    return;
                }
                c.sleep(0.0).await;
            }
            while c.archive_run.get() == run {
                // (The start screen held up: nothing wakes while it's up and idle (Tirth, 2026-11-23): no pass and no
                // deadline until it's gone, `start_screen_released`.)
                if c.start(|st| st.shown && st.stuck.is_some()) {
                    c.archive_held.set(true);
                    return;
                }
                let Some(after) = c.archive_after() else { return };
                let next = c.archive_pass(after);
                let wait = next.map_or(LOOK_AGAIN, |at| (at - c.ports.wall()).clamp(1.0, LOOK_AGAIN));
                c.sleep(wait).await;
            }
        });
    }

    /// Where nothing is prepared at the start and no last item is shown again (`preparesBrowser` and `resumesLast`
    /// false: Windows'), the passes begun with the session, or with the options that say so; never twice.
    pub(crate) fn archive_with_nothing_to_prepare(&self) {
        let nothing = {
            let o = self.options.borrow();
            !o.prepares_browser && !o.resumes_last
        };
        if nothing && self.archive_run.get() == 0 {
            self.start_auto_archive();
        }
    }

    /// The start screen no longer held up: the passes it stopped started again.
    pub(crate) fn start_screen_released(&self) {
        if self.archive_held.replace(false) {
            self.start_auto_archive();
        }
    }

    /// A settings change: the passes started again with its hours, once they've begun.
    pub(crate) fn archive_settings_changed(&self) {
        if self.archive_run.get() > 0 {
            self.start_auto_archive();
        }
    }

    /// One pass: every item due archived; the earliest due time of the rest (wall seconds), None: none.
    fn archive_pass(&self, after: f64) -> Option<f64> {
        if self.quit_at.get().is_some() {
            return None;
        }
        let wall = self.ports.wall();
        let in_view = self.in_view_now();
        let mut next: Option<f64> = None;
        let mut due: Vec<String> = Vec::new();
        for (id, v) in self.library.collection("tabs") {
            // (One that left use, its use not written yet, is still in use.)
            if in_view.contains(&id)
                || self.leaving.borrow().contains(&id)
                || self.pinned_or_favorite(&id)
                || !matches!(self.target_of(&id), Some(Target::Web { .. }))
            {
                continue;
            }
            let ms = |key: &str| v.get(key).and_then(Value::as_f64).filter(|t| t.is_finite() && *t > 0.0);
            let used = match (ms("lastUsed"), ms("usedUntil")) {
                (Some(a), Some(b)) => a.max(b) / 1000.0,
                (Some(t), None) | (None, Some(t)) => t / 1000.0,
                (None, None) => *self.first_seen.borrow_mut().entry(id.clone()).or_insert(wall),
            };
            let at = used + after;
            if at <= wall {
                due.push(id);
            } else {
                next = Some(next.map_or(at, |n: f64| n.min(at)));
            }
        }
        for id in due {
            let hours = format!("{:.3}", after / 3600.0);
            let hours = hours.trim_end_matches('0').trim_end_matches('.');
            self.note(format!("auto-archive: {id} unused for more than {hours} h: archived"));
            self.first_seen.borrow_mut().remove(&id);
            self.perform("closeTab", object(json!({ "tabId": id })));
        }
        next
    }
}
