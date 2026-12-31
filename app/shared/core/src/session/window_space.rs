//! A Margin window's space as it opens and closes (2026-12-02, MacPro's: a new window shows the space of the window it
//! came from, as Arc's; the library's `windows` collection kept for the next launch only for the windows Margin quit
//! with):
//!
//! - opened (`windowOpened { window, from? }`): the space of the window it came from (`from`, else the window in front,
//!   never itself), set quietly (its launcher: nothing shown, nothing taken from the window that hosts); the run's first
//!   window (no other open) keeps the space it showed last. A private window (private_window.rs) has none of the library's
//!   spaces and counts for none of this: from one, it's the normal window used last. So a window id used again after a restart never inherits
//!   what an earlier run's window of that id showed.
//! - opened as one of those Margin had as it quit for a new version (`windowOpened { window, space }`: the shell's note of
//!   them): the space it was on, as quietly; gone since: as any other new one.
//! - closed by the person (`windowClosed { window }`) with another Margin window still open: its space forgotten (the
//!   library's `forgetWindow`); the last one closed by the person (the Mac: Margin left running) keeps it, and the next
//!   window of the run, opened with none other, shows it (where the person was); closed as Margin quits
//!   (`quitting: true`): kept, so the next launch's first window shows it again.

use serde_json::json;

use super::Core;

impl Core {
    pub(crate) fn window_space_at_open(&self, window: i64, from: Option<i64>, was: Option<String>) {
        if let Some(space) = was.filter(|w| self.spaces().iter().any(|(id, _)| id == w)) {
            self.last_closed.set(None);
            if self.space_of_window(window).as_ref() != Some(&space) && self.space_quietly(window, &space) {
                self.note(format!("Margin's window {window}: back on the space it was on ({space})"));
            }
            return;
        }
        let others = |w: &i64| *w != window && !self.is_private_window(*w);
        let used = || {
            self.windows_used
                .borrow()
                .iter()
                .rev()
                .copied()
                .filter(others)
                .find(|w| self.ports.window(Some(*w)).is_some())
        };
        let source = from
            .filter(others)
            .and_then(|f| self.ports.window(Some(f)))
            .or_else(|| self.ports.window(None).filter(others))
            .or_else(used)
            .or_else(|| self.ports.window_ids().into_iter().find(others))
            // (None other open: the last one the person closed this run, where they were.)
            .or_else(|| self.last_closed.get().filter(others));
        let Some(source) = source else { return };
        let space = self.space_of_window(source).or_else(|| self.spaces().into_iter().next().map(|(id, _)| id));
        self.last_closed.set(None);
        let Some(space) = space else { return };
        if self.space_quietly(window, &space) {
            self.note(format!("Margin's window {window}: the space of window {source} ({space})"));
        }
    }

    /// (Quietly: the library's `setSpace` asks for the space's front item to be shown; a new window opens on its
    /// launcher. `library_request` lets that one ask go.)
    fn space_quietly(&self, window: i64, space: &str) -> bool {
        let payload = json!({ "windowId": window, "spaceId": space });
        self.quiet_space.set(Some(window));
        let done = self.perform("setSpace", payload.as_object().cloned().unwrap_or_default());
        self.quiet_space.set(None);
        done.ok
    }

    pub(crate) fn window_space_at_close(&self, window: i64, quitting: bool) {
        if quitting {
            return;
        }
        // (The last one: kept, the run's next window opens there.)
        if !self.ports.window_ids().iter().any(|w| *w != window && !self.is_private_window(*w)) {
            self.last_closed.set(Some(window));
            return;
        }
        let payload = json!({ "windowId": window });
        let _ = self.perform("forgetWindow", payload.as_object().cloned().unwrap_or_default());
    }

    /// Whether a library request is the quiet `setSpace` of a window opening (`window_space_at_open`).
    pub(crate) fn quiet_request(&self, kind: &str, window: Option<i64>) -> bool {
        kind == "setSpace" && window.is_some() && self.quiet_space.get() == window
    }
}
