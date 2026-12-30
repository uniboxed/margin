//! An item whose app the person has open outside Margin, with a window of theirs (Tirth, 2026-12-07): its open takes
//! nothing; its Margin window's page card says the app is open outside Margin (`PageState::Outside`), with Open in
//! Margin. That click (`outside.take`) shows the item again, its open now taking the window in as it did before the
//! card (the engine's `asksFirst` off: host/acquire.rs `asks_first`). The card goes as soon as the window shows
//! anything, or closes.
//!
//! A page's browser, whichever it is (Safari too: DECISIONS.md "Restarting a Safari the person opened, asked first", Tirth
//! 2026-11-26): only one of it runs at a time, and Margin shows pages in one it started itself (its arguments can only be
//! given then), so the person's own has to quit first. It's never taken in, quit or changed by itself: the card says what
//! quitting it loses, its button asks that browser to quit as its own Quit does (the platform's, `browser.fix`), the card
//! says what that waits for (`outside.quitting`), and the page comes by itself once it's gone (`outside.gone`). The box of
//! a split's pane says the same (layouts.rs `pane_why`).
//!
//! The other way round: the person's own open of an app Margin hosts, its window parked (the Dock, Spotlight, Finder,
//! ⌘-Tab: the engine's `broughtForward`, host/gone.rs `to_margin`): Margin brought in front, showing its item in the
//! window and space it lives in (`bring_forward`).

use serde_json::json;

use super::engine_op::EngineOp;
use super::failed::why;
use super::{Core, Target, object};
use crate::{browsers, json};

/// The running Safari as the engine reads it (`Ports::safari_run`): its process, whether Margin started it (with its
/// hosting arguments), and whether Margin hosts any window of it now.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SafariRun {
    pub pid: i64,
    pub hosting: bool,
    pub hosted: bool,
}

/// Whether that Safari is the person's own, open outside Margin. None running: Margin starts it itself.
pub fn theirs(run: Option<SafariRun>) -> bool {
    run.is_some_and(|r| !r.hosting && !r.hosted)
}

impl Core {
    /// The browser an item is a page of.
    fn browser_of_item(&self, item: &str) -> Option<String> {
        match self.target_of(item) {
            Some(Target::Web { browser, .. }) => Some(browser),
            _ => None,
        }
    }

    /// `w`'s card: its item whose app is open outside Margin (a page's: its browser, by the browser's name).
    pub(crate) fn show_outside(&self, item: &str, w: i64) {
        let Some((name, app)) = self.card_name(item) else { return };
        let browser = self.browser_of_item(item);
        let name = browser.as_deref().map_or(name, |b| browsers::name(b).to_string());
        let why = browser.and_then(|b| self.outside_whys.borrow().get(&b).copied());
        self.leave_margin_page(w);
        self.outside.borrow_mut().insert(w, item.to_string());
        self.ports.set_outside(w, Some(&name), Some(&app), why);
        self.note(format!("Margin's window {w}: {item}'s app is open outside Margin: its card"));
    }

    /// A page's browser is the person's own, open outside Margin: nothing of it is opened. What `w` shows is put away and
    /// the item's card says so, as an app's open does (its engine finds the app there).
    pub(crate) async fn browser_outside(&self, w: i64, item: &str) {
        if self.ports.engine_shown().is_some() && self.hosting() == Some(w) {
            let why = "the page's browser is open outside Margin";
            self.engine(EngineOp::ParkShown, json!({ "why": why })).await;
        }
        self.show_outside(item, w);
        self.settle_hosting();
    }

    /// What a pane's box says of a page of that browser, open outside Margin.
    pub(crate) fn outside_why(&self, browser: &str) -> &'static str {
        self.outside_whys.borrow().get(browser).copied().unwrap_or(why::OUTSIDE)
    }

    /// That browser of the person's asked to quit, as the platform says it goes (`quitting`; `asking`: still there a while
    /// after, so it may be asking them something; None: nothing asked of it any more): on the cards and in the panes' boxes
    /// of its pages.
    pub(crate) fn outside_stage(&self, browser: &str, stage: Option<&str>) {
        let stage = match stage {
            Some("quitting") => Some(why::QUITTING),
            Some("asking") => Some(why::ASKING),
            _ => None,
        };
        let was = {
            let mut o = self.outside_whys.borrow_mut();
            let was = o.get(browser).copied();
            match stage {
                Some(s) => o.insert(browser.to_string(), s),
                None => o.remove(browser),
            };
            was
        };
        if was == stage {
            return;
        }
        self.note(format!("{browser}: open outside Margin: {}", stage.unwrap_or("not asked to quit any more")));
        let its = |item: &str| self.browser_of_item(item).as_deref() == Some(browser);
        let cards: Vec<(i64, String)> = self.outside.borrow().iter().map(|(w, i)| (*w, i.clone())).collect();
        for (w, item) in cards.into_iter().filter(|(_, i)| its(i)) {
            if let Some((_, app)) = self.card_name(&item) {
                self.ports.set_outside(w, Some(browsers::name(browser)), Some(&app), stage);
            }
        }
        self.panes_outside(browser, self.outside_why(browser));
    }

    /// The boxes of the panes kept without a page of that browser, open outside Margin: what they say now. The windows they're in.
    fn panes_outside(&self, browser: &str, now: &'static str) -> Vec<i64> {
        let mut windows = Vec::new();
        for (w, items) in self.unopened_panes() {
            let its = |i: &&String| {
                self.browser_of_item(i).as_deref() == Some(browser)
                    && matches!(self.why_of_pane(i), why::OUTSIDE | why::QUITTING | why::ASKING)
            };
            let its: Vec<&String> = items.iter().filter(its).collect();
            if its.is_empty() {
                continue;
            }
            for item in its {
                self.pane_why(item, now);
            }
            self.pane_whys_changed(w);
            windows.push(w);
        }
        windows
    }

    /// `browser` has quit. The window in front shows its page now: the one its card is for, or the one its split was left
    /// without (laid out again, the pane in use kept in use). Any other window whose card is a page of it shows that page
    /// once it's in front again.
    pub(crate) fn outside_gone(&self, browser: &str) {
        self.outside_whys.borrow_mut().remove(browser);
        let split_without = self.panes_outside(browser, why::NONE);
        let its = |item: &str| self.browser_of_item(item).as_deref() == Some(browser);
        let front = self.ports.window(None);
        let cards: Vec<(i64, String)> = self.outside.borrow().iter().map(|(w, i)| (*w, i.clone())).collect();
        for (w, item) in cards.into_iter().filter(|(_, i)| its(i)) {
            if Some(w) == front {
                self.take_outside(w);
            } else {
                self.clear_outside(w);
                self.show_elsewhere(&item, w, None);
            }
        }
        // (A private window's card says it its own way, private.rs: asked for again too.)
        self.failed_over(super::private::why::OUTSIDE, Some(browser));
        let Some(w) = front.filter(|w| self.hosting() == Some(*w) && self.requested_in(*w).is_none()) else { return };
        let (Some(item), Some(c)) = (self.shown_in(w).filter(|_| split_without.contains(&w)), self.rc()) else {
            return;
        };
        self.note(format!("Margin's window {w}: its split laid out again, with its page of {browser}"));
        self.exec.enqueue(async move {
            // (Another item picked, or this one closed, before its turn: nothing to bring back.)
            if c.requested_in(w).is_some() || c.shown_in(w).as_deref() != Some(item.as_str()) {
                return;
            }
            // (Its box a loader from the start, as at a pick: not still "Couldn't open" while the browser starts.)
            if let Some(list) = c.cover_list(w, &item) {
                c.cover_panes(w, &list);
            }
            c.show(&item, None, None, Some(w)).await;
            if !c.superseded(w, &item) {
                c.uncover_panes(w);
            }
        });
    }

    /// The item `w`'s card is for: its app open outside Margin (this module's card) or with only minimized windows
    /// (minimized.rs), or that couldn't be shown (failed.rs). Nothing is shown there, but the card is that item's: its row is the one in front (Tirth,
    /// 2026-12-08: Music's card up, its tab not highlighted).
    pub(crate) fn card_item(&self, w: i64) -> Option<String> {
        let outside = self.outside.borrow().get(&w).cloned();
        outside
            .or_else(|| self.minimized.borrow().get(&w).map(|(i, _)| i.clone()))
            .or_else(|| self.failed.borrow().get(&w).map(|(i, _)| i.clone()))
    }

    /// The item in front in `w`, its row the one highlighted: the one asked for and not shown yet, else the one whose card
    /// the window draws (what's shown there before it stays parked under it), else the one shown there.
    pub(crate) fn front_in(&self, w: i64) -> Option<String> {
        self.requested_in(w).or_else(|| self.card_item(w)).or_else(|| self.elsewhere_in(w)).or_else(|| self.shown_in(w))
    }

    /// The Margin windows whose card is `item`'s.
    pub(crate) fn card_windows(&self, item: &str) -> Vec<i64> {
        let mut windows: Vec<i64> =
            self.outside.borrow().iter().filter(|(_, i)| i.as_str() == item).map(|(w, _)| *w).collect();
        windows.extend(self.minimized.borrow().iter().filter(|(_, (i, _))| i == item).map(|(w, _)| *w));
        windows.extend(self.failed.borrow().iter().filter(|(_, (i, _))| i == item).map(|(w, _)| *w));
        windows.sort_unstable();
        windows.dedup();
        windows
    }

    /// Its card off `w` (the window shows something, or closed).
    pub(crate) fn clear_outside(&self, w: i64) {
        if self.outside.borrow_mut().remove(&w).is_some() && self.ports.window(Some(w)).is_some() {
            self.ports.set_outside(w, None, None, None);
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
                // (A private window: only its own item has it. Closed out of sight, a page in it asks first.)
                if let Some(p) = self.private(&i) {
                    return Some((0.0, i, p.space));
                }
                let v = self.item_value(&i)?;
                let used = json::num(v.get("lastUsed")).unwrap_or(0.0);
                Some((used, i, json::string(v.get("spaceId")).map(str::to_string)))
            })
            .max_by(|a, b| a.0.total_cmp(&b.0).then_with(|| b.1.cmp(&a.1)))
            .map(|(_, i, s)| (i, s))
        else {
            return self.note(format!("{host}: its app opened by the person: no item of it open, nothing shown"));
        };
        // (A private Margin window's page in its own window, any other in a normal one.)
        let normal = |w: &i64| !self.is_private_window(*w);
        let hosting = self.hosting().filter(normal);
        let mut windows: Vec<i64> = self.ports.window_ids().into_iter().filter(normal).collect();
        windows.sort_by_key(|w| Some(*w) != hosting);
        let own = self.private(&item).and_then(|p| p.window);
        let Some(w) = own
            .filter(|w| self.ports.window(Some(*w)).is_some())
            .or_else(|| windows.iter().copied().find(|w| space.is_some() && self.space_of_window(*w) == space))
            .or(hosting)
            .or_else(|| self.normal_window(None))
        else {
            return self.note(format!("{item}: its app opened by the person: no Margin window to show it in"));
        };
        self.note(format!(
            "Margin's window {w}: {item}'s app opened by the person, its window parked: Margin in front, showing it"
        ));
        if self.private(&item).is_some() {
            self.private_pick(w, &item);
        } else {
            self.perform("activateTab", object(json!({ "windowId": w, "tabId": item })));
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_safari_margin_started_or_hosts_or_none_running_is_never_the_persons() {
        let persons = SafariRun { pid: 77, hosting: false, hosted: false };
        assert!(theirs(Some(persons)));
        assert!(!theirs(Some(SafariRun { hosting: true, ..persons })));
        assert!(!theirs(Some(SafariRun { hosted: true, ..persons })));
        assert!(!theirs(None), "Margin starts it itself");
    }
}
