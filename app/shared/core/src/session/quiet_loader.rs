//! The quiet loader (issue #43, `feat/quiet-loader`, 2026-12-04): a wait only on a browser bringing an open tab to the
//! front is covered by its page's own colour, not the loader. Measured on the real Mac (2026-12-04): Safari's tab switch
//! often comes 50–240 ms late (its `tabs.update`, its late answers), so a layout change's hold let go at 120 ms
//! (screen.rs `TAB_UNDER_HOLD`) put the loader up (its icon, "Opening …", its spinner) for a moment before the page:
//! a flash, 0 to 6 in 24 such switches. Now that moment is a plain fill in the page's colour (each pane's own in a
//! split), so the page seems to come in as a browser's page does; the loader itself only once the wait lasts
//! `QUIET_FOR`.
//!
//! The rule, both platforms':
//! - **Quiet:** a web item's show whose window is open already (a tab switch, its window moved in: show_web,
//!   show_item_window), and the page area's cover when a pick's hold is let go for a tab that's slow (screen.rs
//!   `tab_under_hold`: the pick's items, a split's panes), and an app's show covered so at its pick (its window open,
//!   nothing hosted there before: `PickHold::Quiet`). Every other loader is as before (an app's, a window made or
//!   launched, Margin's start, a copy slow for `slowSay`: its words).
//! - **How:** before its loader is set, the Margin window's page is told `{"type":"pageQuiet","after":QUIET_FOR,
//!   "fills":[{"item","color"}]}` (each item's colour as its page last said it, `hostShow`'s `color`; null: not known,
//!   the theme's own then); after any other loader is set (or none), `{"type":"pageQuiet","fills":null}` once. The page
//!   draws the fill over its loader while it's `loading` (ui/runtime.ts `followQuiet`), fades it out over the page once
//!   it's shown, and lets the loader through after `after` seconds.
//! - **The colours:** memory only, the newest `COLORS_KEPT` items', each from its copy's `hostShow` answer (a page's
//!   own word, so checked: `#rrggbb` only).

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::Core;
use crate::page::Pace;

/// How long a quiet loader's fill stays before the loader is let through (seconds): a wait longer than this is one the
/// person should see is under way.
pub const QUIET_FOR: f64 = 1.0;
/// How many items' page colours are kept.
const COLORS_KEPT: usize = 512;
/// The most fills one push names (a split's panes and its card are fewer).
const FILLS_MAX: usize = 8;

/// A page colour as a copy says it: `#rrggbb`, lowercase.
pub(crate) fn color(v: Option<&Value>) -> Option<&str> {
    let c = v?.as_str()?;
    (c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
        .then_some(c)
}

#[derive(Default)]
pub(crate) struct Colors {
    by_item: BTreeMap<String, (u64, String)>,
    n: u64,
}

impl Core {
    /// An item's page colour from its copy's `hostShow` answer (`color`): kept for its next quiet loader. None, or not a
    /// colour: what was kept stays.
    pub(crate) fn page_color_said(&self, item: &str, result: &serde_json::Map<String, Value>) {
        let Some(c) = color(result.get("color")) else { return };
        let mut k = self.page_colors.borrow_mut();
        k.n += 1;
        let n = k.n;
        k.by_item.insert(item.to_string(), (n, c.to_string()));
        if k.by_item.len() > COLORS_KEPT
            && let Some(oldest) = k.by_item.iter().min_by_key(|(_, (n, _))| *n).map(|(i, _)| i.clone())
        {
            k.by_item.remove(&oldest);
        }
    }

    /// The colour an item's page last said (None: not known).
    pub(crate) fn page_color(&self, item: &str) -> Option<String> {
        self.page_colors.borrow().by_item.get(item).map(|(_, c)| c.clone())
    }

    /// A loader for Margin window `w` (the page's `setShowing`), not quiet: set, then the page told no quiet fill is
    /// wanted, if one was.
    pub(crate) fn showing(&self, w: i64, label: Option<&str>, app: Option<&str>, pace: Pace) {
        self.ports.set_showing(w, label, app, pace);
        self.unquiet(w);
    }

    /// A quiet loader for `w` (the module's rule): its page told the fills first (`items`' pages' colours), then the
    /// loader set.
    pub(crate) fn showing_quiet(&self, w: i64, label: Option<&str>, app: Option<&str>, pace: Pace, items: &[String]) {
        if label.is_none() {
            return self.showing(w, label, app, pace);
        }
        let fills: Vec<Value> =
            items.iter().take(FILLS_MAX).map(|i| json!({ "item": i, "color": self.page_color(i) })).collect();
        if let Some(win) = self.ports.window(Some(w)) {
            let msg = json!({ "type": "pageQuiet", "after": QUIET_FOR, "fills": fills });
            self.ports.push(win, &msg.to_string());
            self.quiet_loader_in.borrow_mut().insert(w);
        }
        self.ports.set_showing(w, label, app, pace);
    }

    /// Whether `w`'s page is told a quiet loader now.
    pub(crate) fn quiet_in(&self, w: i64) -> bool {
        self.quiet_loader_in.borrow().contains(&w)
    }

    /// `w`'s page told its quiet fill isn't wanted any more (once: only after one was).
    fn unquiet(&self, w: i64) {
        if !self.quiet_loader_in.borrow_mut().remove(&w) {
            return;
        }
        if let Some(win) = self.ports.window(Some(w)) {
            self.ports.push(win, r#"{"type":"pageQuiet","fills":null}"#);
        }
    }
}
