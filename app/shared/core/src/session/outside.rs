//! An item whose app the person has open outside Margin, with a window of theirs (Tirth, 2026-12-07): its open takes
//! nothing; its Margin window's page card says the app is open outside Margin (`PageState::Outside`), with Open in
//! Margin. That click (`outside.take`) shows the item again, its open now taking the window in as it did before the
//! card (the engine's `asksFirst` off: host/acquire.rs `asks_first`). The card goes as soon as the window shows
//! anything, or closes.
//!
//! The other way round: the person's own open of an app Margin hosts, its window parked (the Dock, Spotlight, Finder,
//! ⌘-Tab: the engine's `broughtForward`, host/gone.rs `to_margin`): Margin brought in front, showing its item in the
//! window and space it lives in (`bring_forward`).

use serde_json::json;

use super::restart::Asked;
use super::{Core, Target, object};
use crate::json;

impl Core {
    /// `w`'s card: its item whose app is open outside Margin.
    pub(crate) fn show_outside(&self, item: &str, w: i64) {
        let Some((name, app)) = self.card_name(item) else { return };
        self.outside.borrow_mut().insert(w, item.to_string());
        self.ports.set_outside(w, Some(&name), Some(&app));
        self.note(format!("Margin's window {w}: {item}'s app is open outside Margin: its card (Open in Margin)"));
    }

    /// The item `w`'s card is for: its app open outside Margin (this module's card) or with only minimized windows
    /// (minimized.rs). Nothing is shown there, but the card is that item's: its row is the one in front (Tirth,
    /// 2026-12-08: Music's card up, its tab not highlighted).
    pub(crate) fn card_item(&self, w: i64) -> Option<String> {
        self.outside.borrow().get(&w).cloned().or_else(|| self.minimized.borrow().get(&w).map(|(i, _)| i.clone()))
    }

    /// The Margin windows whose card is `item`'s.
    pub(crate) fn card_windows(&self, item: &str) -> Vec<i64> {
        let mut windows: Vec<i64> =
            self.outside.borrow().iter().filter(|(_, i)| i.as_str() == item).map(|(w, _)| *w).collect();
        windows.extend(self.minimized.borrow().iter().filter(|(_, (i, _))| i == item).map(|(w, _)| *w));
        windows.sort_unstable();
        windows.dedup();
        windows
    }

    /// Its card off `w` (the window shows something, or closed).
    pub(crate) fn clear_outside(&self, w: i64) {
        if self.outside.borrow_mut().remove(&w).is_some() && self.ports.window(Some(w)).is_some() {
            self.ports.set_outside(w, None, None);
        }
    }

    /// The person's own open of `host`'s app, its window parked: its item (the one used last, when several have it)
    /// shown in a Margin window showing its space (the hosting one first), else the hosting one, else the one in front,
    /// and that window brought in front. No item or no window: nothing.
    pub(crate) fn bring_forward(&self, host: &str) {
        let items: Vec<String> =
            self.read(|s| s.open.iter().filter(|(_, o)| o.host == host).map(|(i, _)| i.clone()).collect());
        let Some((item, space)) = items
            .into_iter()
            .filter_map(|i| {
                let v = self.item_value(&i)?;
                let used = json::num(v.get("lastUsed")).unwrap_or(0.0);
                Some((used, i, json::string(v.get("spaceId")).map(str::to_string)))
            })
            .max_by(|a, b| a.0.total_cmp(&b.0).then_with(|| b.1.cmp(&a.1)))
            .map(|(_, i, s)| (i, s))
        else {
            return self.note(format!("{host}: its app opened by the person: no item of it open, nothing shown"));
        };
        let hosting = self.hosting();
        let mut windows = self.ports.window_ids();
        windows.sort_by_key(|w| Some(*w) != hosting);
        let Some(w) = windows
            .iter()
            .copied()
            .find(|w| space.is_some() && self.space_of_window(*w) == space)
            .or(hosting)
            .or_else(|| self.ports.window(None))
        else {
            return self.note(format!("{item}: its app opened by the person: no Margin window to show it in"));
        };
        self.note(format!(
            "Margin's window {w}: {item}'s app opened by the person, its window parked: Margin in front, showing it"
        ));
        self.perform("activateTab", object(json!({ "windowId": w, "tabId": item })));
        self.ports.front_window(w);
    }

    /// Whether `w`'s open of `item` asks the person first (an app's window of theirs is left where it is): every open
    /// of an item but the one its card's Open in Margin asked for, which is used up by that open.
    pub(crate) fn open_asks_first(&self, w: i64, item: &str) -> bool {
        !self.outside_taken.borrow_mut().remove(&(w, item.to_string()))
    }

    /// The card's click (`outside.take`): its item shown again in `window`, its open taking the app's window in (the
    /// card gone as that show begins). Its item gone meanwhile: the card goes, nothing asked.
    pub(crate) fn take_outside(&self, window: i64) {
        let Some(item) = self.outside.borrow().get(&window).cloned() else { return };
        if self.item_value(&item).is_none() {
            return self.clear_outside(window);
        }
        // (A web page's is the person's own Safari, which is never taken in as it is: its question asked anew. After "Not
        // now" to it this button only brought the same card back.)
        if matches!(self.target_of(&item), Some(Target::Web { .. }))
            && let Some((_, Asked::Settled)) = self.restart_ask.get()
        {
            self.restart_ask.set(None);
        }
        self.note(format!("Margin's window {window}: {item}'s app taken in from outside Margin (Open in Margin)"));
        self.outside_taken.borrow_mut().insert((window, item.clone()));
        self.set_requested(window, Some(&item));
        self.ports.changed();
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            if c.requested_in(window).as_deref() != Some(item.as_str()) {
                c.outside_taken.borrow_mut().remove(&(window, item.clone()));
                return;
            }
            let at = c.target_of(&item);
            c.show(&item, None, at, Some(window)).await;
            c.outside_taken.borrow_mut().remove(&(window, item.clone()));
            if c.requested_in(window).as_deref() == Some(item.as_str()) {
                c.set_requested(window, None);
            }
        });
    }
}
