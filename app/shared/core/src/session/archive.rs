//! Auto-archive (MacPro, 2026-12-02: the feature kept, as one rule in the core): a web item that isn't pinned, isn't a
//! favorite and isn't shown in a window, unused for more than `archiveAfterHours` (Settings › Tabs; 12 when unset or
//! not a number of hours, 0: never), goes to the archive the same way a close does (the library's `closeTab`: its
//! archive entry, its live page closed by the close's own request).
//!
//! - **Unused since:** the later of the library's `lastUsed` (set when it's picked) and the moment it was last in view
//!   (`seen`, on the session's clock, which never calls back into it from inside a state change; a computer asleep
//!   may stop that clock, which only makes an item count as used later: an item shown for hours counts as used until
//!   it left, not from when it was picked). In view: shown in a
//!   Margin window, a pane of a window's layout, or asked for in one (on its way).
//! - **When:** passes on the session's own deadlines (`sleep`), never a timer of the platform's: the first once the
//!   start is over (`preparation_over`: never before the start shows its last item again; where nothing is prepared at
//!   the start, Windows', with the session), then at the earliest
//!   item's due time, at most an hour apart (a change the session isn't told of, such as a pin removed, and a
//!   computer asleep, whose monotonic clock may stop, are caught up within the hour). A settings change runs a pass at
//!   once, with the new hours. Off (0): no pass, no deadline. Nothing while Margin quits.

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

    /// The items in view now: shown in a Margin window, a pane of a window's layout, asked for in one.
    fn in_view_now(&self) -> BTreeSet<String> {
        self.read(|s| {
            s.shown
                .values()
                .chain(s.requested.values())
                .cloned()
                .chain(s.layouts.values().flat_map(|l| l.items().map(str::to_string).collect::<Vec<_>>()))
                .collect()
        })
    }

    /// What's in view changed (the shown items, the layouts, a window's item asked for): each item that left is
    /// counted as used until now.
    pub(crate) fn view_changed(&self) {
        let now = self.in_view_now();
        let left: Vec<String> = self.in_view.borrow().difference(&now).cloned().collect();
        *self.in_view.borrow_mut() = now;
        // (On the session's own clock, the one port that never calls back: this runs inside a state change.)
        if !left.is_empty() {
            let at = self.ports.now();
            let mut seen = self.seen.borrow_mut();
            for item in left {
                seen.insert(item, at);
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
            while c.archive_run.get() == run {
                let Some(after) = c.archive_after() else { return };
                let next = c.archive_pass(after);
                let wait = next.map_or(LOOK_AGAIN, |at| (at - c.ports.wall()).clamp(1.0, LOOK_AGAIN));
                c.sleep(wait).await;
            }
        });
    }

    /// Where nothing is prepared at the start and no last item is shown again (`preparesBrowser` and `resumesLast`
    /// false: Windows'), the passes
    /// begun with the session, or with the options that say so; never twice.
    pub(crate) fn archive_with_nothing_to_prepare(&self) {
        let nothing = {
            let o = self.options.borrow();
            !o.prepares_browser && !o.resumes_last
        };
        if nothing && self.archive_run.get() == 0 {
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
        let now = self.ports.now();
        let in_view = self.in_view_now();
        let mut next: Option<f64> = None;
        let mut due: Vec<String> = Vec::new();
        for (id, v) in self.library.collection("tabs") {
            if in_view.contains(&id)
                || self.pinned_or_favorite(&id)
                || !matches!(self.target_of(&id), Some(Target::Web { .. }))
            {
                continue;
            }
            let picked = v.get("lastUsed").and_then(Value::as_f64).filter(|t| t.is_finite()).unwrap_or(0.0) / 1000.0;
            // (When it left view, on the session's clock: as long ago on the wall's.)
            let left = self.seen.borrow().get(&id).map(|at| wall - (now - at).max(0.0));
            let used = left.map_or(picked, |left| left.max(picked));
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
            self.seen.borrow_mut().remove(&id);
            self.perform("closeTab", object(json!({ "tabId": id })));
        }
        next
    }
}
