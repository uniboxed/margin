//! How long the hosting engine waits for each thing it asks of the OS, the same on every OS (HostEngine `Options`). Each
//! is a cap, never a time to sleep: the engine acts on the evidence (a process listed, a window read at its frame, an
//! exit heard) as soon as it's there, and only gives up at the cap. The Mac reads them as often as `every`; Windows from
//! its events. The waits for macOS's own Spaces, full screen, tiles and Accessibility stay the Mac's.

/// The engine's waits, in seconds (tolerances in points).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Waits {
    /// The app's process after it's asked to start.
    pub launch: f64,
    /// An app started only once the keys it reads as it starts are let go (keys.rs): looked at this often, at most
    /// this long (a key the system holds down by mistake never blocks an app).
    pub keys_every: f64,
    pub keys: f64,
    /// Its first window (a browser restoring its windows can take a while).
    pub window: f64,
    /// An app the person opened themselves: its window (it has one already, or none).
    pub person_window: f64,
    /// An app Margin started whose window the OS's accessibility doesn't list by then: the window server's list taken.
    pub server_after: f64,
    /// A hidden app unhidden: no longer hidden by then.
    pub unhide: f64,
    /// An app Margin started with no window at all this long into its open: reopened once; a reopen waits this long
    /// for a window; a rung of bringing a window forward waits this long for it on screen.
    pub reopen_after: f64,
    pub reopen: f64,
    pub forward: f64,
    /// A failed open's close waits this long for the app's exit; a row's app still running this long after it was
    /// asked to quit didn't (said, and Margin's again).
    pub quit: f64,
    /// Margin's own quit waits this long at most for the operation under way, then gives everything back without it.
    pub quit_held: f64,
    /// A window closed by its close button before its app's quit: gone by then; its press retried this long when the
    /// window was just brought where it can be pressed.
    pub close: f64,
    pub close_press: f64,
    /// After a show, the poll acts on a shown window that isn't on screen at its first read for this long.
    pub late_watch: f64,
    /// The visible hosts' order looked at after they're fronted, until the focused one is in front.
    pub order: f64,
    /// A window-mode host's frame set: at most this long for the OS's bounds, or as soon as its bounds changed and then
    /// held `place_settle` (the size it took: its own limits).
    pub window_place: f64,
    pub place_settle: f64,
    /// A window-mode window that couldn't be fitted covering at least this share of Margin's sidebar is never shown.
    pub sidebar_cover: f64,
    /// How often a poll-only OS reads (the Mac's `every`).
    pub every: f64,
    /// Bounds within this many points of the frame are at it.
    pub tolerance: f64,
}

impl Default for Waits {
    fn default() -> Self {
        Waits {
            launch: 10.0,
            keys_every: 0.05,
            keys: 30.0,
            window: 12.0,
            person_window: 2.0,
            server_after: 3.0,
            unhide: 0.5,
            reopen_after: 1.5,
            reopen: 2.0,
            forward: 0.5,
            quit: 6.0,
            quit_held: 8.0,
            close: 0.6,
            close_press: 0.3,
            late_watch: 3.0,
            order: 0.15,
            window_place: 0.6,
            place_settle: 0.1,
            sidebar_cover: 0.25,
            every: 0.02,
            tolerance: 1.0,
        }
    }
}

impl Waits {
    /// As the shells name them (the Mac's `Options` fields).
    pub fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "launchWait": self.launch,
            "keysEvery": self.keys_every,
            "keysWait": self.keys,
            "windowWait": self.window,
            "personWindowWait": self.person_window,
            "serverAfter": self.server_after,
            "unhideWait": self.unhide,
            "reopenAfter": self.reopen_after,
            "reopenWait": self.reopen,
            "forwardWait": self.forward,
            "quitWait": self.quit,
            "quitHeldWait": self.quit_held,
            "closeWait": self.close,
            "closePressWait": self.close_press,
            "lateWatch": self.late_watch,
            "orderWait": self.order,
            "windowPlaceWait": self.window_place,
            "placeSettle": self.place_settle,
            "sidebarCover": self.sidebar_cover,
            "every": self.every,
            "tolerance": self.tolerance,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::Waits;

    #[test]
    fn every_wait_named_as_the_shells_read_them_each_a_positive_cap() {
        let j = Waits::default().json();
        let o = j.as_object().unwrap();
        assert_eq!(o.len(), 21);
        assert!(o.values().all(|v| v.as_f64().is_some_and(|n| n > 0.0)), "{j}");
        assert_eq!(j["launchWait"], 10.0);
        assert_eq!(j["quitWait"], 6.0);
        assert_eq!(j["windowWait"], 12.0);
        // (A wait shorter than its own step would never be read.)
        let w = Waits::default();
        assert!(w.keys > w.keys_every && w.place_settle < w.window_place && w.every < w.close_press);
    }
}
