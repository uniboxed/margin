//! An item that couldn't be shown: its Margin window's page card says so (`PageState::Failed`), why, and the one thing that
//! helps, never an empty page without a word. The why is a code (`words`' below); its words and its button are the page's
//! (app/shared/ui/page-card.ts). Its button asks for the item again (`failed.retry`), or for what's in the way to be put
//! right first (the platform's: Margin's permission, its extension turned on), which asks for it again once it is
//! (`failed.over`). The card goes as soon as the window shows anything, or closes: an app whose window comes late after
//! all takes its place by itself.
//!
//! The one shown before is put away for it, as for the other cards (outside.rs, minimized.rs): the item picked is the
//! row in front.

use serde_json::json;

use super::engine_op::EngineOp;
use super::{Core, Target};
use crate::browsers;

/// Why, as the page has the words for it.
pub mod why {
    /// No reason the person could do anything with: that it couldn't be opened, and Try Again.
    pub const NONE: &str = "";
    /// Its app or browser didn't start.
    pub const START: &str = "start";
    /// It ended as it was starting.
    pub const ENDED: &str = "ended";
    /// It showed no window.
    pub const WINDOW: &str = "window";
    /// Its browser runs, and Margin in it didn't answer or refused.
    pub const SILENT: &str = "silent";
    /// Margin has no permission to place other apps' windows; `PROTECTION`: on the systems that have it in another place.
    pub const ACCESSIBILITY: &str = "accessibility";
    pub const PROTECTION: &str = "protection";
    /// Margin's extension is turned off in its browser, or isn't added to it.
    pub const OFF: &str = "off";
    pub const MISSING: &str = "missing";
    /// The browser's profile its space names was never opened there: Margin doesn't know its folder yet.
    pub const PROFILE: &str = "profile";
    /// Its browser asks the person something first.
    pub const QUESTION: &str = "question";
    /// Its app or browser quit, or its window was closed, while it was shown.
    pub const QUIT: &str = "quit";
    pub const CLOSED: &str = "closed";
    /// Its app or browser is open outside Margin (outside.rs); asked to quit; still there a while after that: it may be asking
    /// the person something.
    pub const OUTSIDE: &str = "outside";
    pub const QUITTING: &str = "quitting";
    pub const ASKING: &str = "asking";
}

/// The engine's word for the step an open failed at (the Mac's HostStep), as the card's why.
pub(crate) fn of_step(step: &str) -> &'static str {
    match step {
        "launch" => why::START,
        "ended" => why::ENDED,
        "window" => why::WINDOW,
        "link" => why::SILENT,
        "extensionOff" => why::OFF,
        "accessibility" => why::ACCESSIBILITY,
        "protection" => why::PROTECTION,
        "safariQuestion" => why::QUESTION,
        "outside" => why::OUTSIDE,
        "private" => super::private::why::NONE,
        "privateOff" => super::private::why::OFF,
        "privateLimited" => super::private::why::LIMITED,
        "privateAddress" => super::private::why::ADDRESS,
        _ => why::NONE,
    }
}

impl Core {
    /// What `item`'s show in `w` ended with, for its card if nothing's shown at its end (`show_ended`). `None`: given up, or
    /// something else says it already (its pane's box, its card for another window): no failure to tell of.
    pub(crate) fn failing(&self, w: i64, item: &str, why: Option<&'static str>) {
        self.failing.borrow_mut().insert((w, item.to_string()), why);
    }

    pub(crate) fn failing_step(&self, w: i64, item: &str, step: &str) {
        self.failing(w, item, Some(of_step(step)));
    }

    /// `item`'s show in `w` is over and nothing of it is shown, the item still the one asked for there: its card.
    pub(crate) async fn show_ended(&self, w: i64, item: &str, failing: Option<Option<&'static str>>) {
        let why = match failing {
            Some(None) => return,
            Some(Some(why)) => why,
            None if matches!(self.target_of(item), Some(Target::Web { .. })) => why::SILENT,
            None => why::NONE,
        };
        // (A card of its own already says it: its app open outside Margin, or only minimized windows; closed meanwhile.)
        if self.card_item(w).is_some()
            || self.quit_at.get().is_some()
            || self.closing_apps.borrow().contains_key(item)
            || !self.item_there(item)
            || self.ports.window(Some(w)).is_none()
        {
            return;
        }
        if self.ports.engine_shown().is_some() && self.hosting() == Some(w) {
            self.engine(EngineOp::ParkShown, json!({ "why": "the item picked since couldn't be shown" })).await;
        }
        // (Picked over while that was put away: the newer one's show decides.)
        if self.requested_in(w).is_none() && self.ports.window(Some(w)).is_some() {
            self.show_failed(item, w, why);
        }
    }

    /// `w`'s card: its item that couldn't be shown (a page's own words, its browser's icon), and why.
    pub(crate) fn show_failed(&self, item: &str, w: i64, why: &'static str) {
        let why = if self.private(item).is_some() { super::private::card_why(why) } else { why };
        let Some((name, app)) = self.card_name(item) else { return };
        self.clear_elsewhere(w);
        self.leave_margin_page(w);
        self.failed.borrow_mut().insert(w, (item.to_string(), why));
        self.ports.set_failed(w, Some(&name), Some(&app), Some(why).filter(|w| !w.is_empty()));
        let said = if why.is_empty() { "no reason known" } else { why };
        self.note(format!("Margin's window {w}: {item} couldn't be shown: its card ({said})"));
    }

    /// Its card off `w` (the window shows something, or closed).
    pub(crate) fn clear_failed(&self, w: i64) {
        if self.failed.borrow_mut().remove(&w).is_some() && self.ports.window(Some(w)).is_some() {
            self.ports.set_failed(w, None, None, None);
        }
    }

    /// Every card a Margin window draws in the place of an item, off `w`.
    pub(crate) fn clear_cards(&self, w: i64) {
        self.clear_outside(w);
        self.clear_minimized(w);
        self.clear_failed(w);
    }

    /// The card's click (`failed.retry`): its item shown again in `window`. Its item gone meanwhile: the card goes.
    pub(crate) fn retry_failed(&self, window: i64) {
        let Some((item, _)) = self.failed.borrow().get(&window).cloned() else { return };
        if !self.item_there(&item) {
            return self.clear_failed(window);
        }
        self.note(format!("Margin's window {window}: {item} asked for again"));
        self.pick_again(window, item);
    }

    /// What was in the way of the cards that say `why` is put right (`failed.over`; `browser`: only of its pages): the window
    /// in front shows its item now, any other once it's in front again.
    pub(crate) fn failed_over(&self, why: &str, browser: Option<&str>) {
        let front = self.ports.window(None);
        let of = |i: &str| {
            let its = |b: &str| matches!(self.target_of(i), Some(Target::Web { browser, .. }) if browser == b);
            browser.is_none_or(|b| its(b) || self.private(i).is_some_and(|p| p.browser == b))
        };
        let cards: Vec<(i64, (String, &str))> = self.failed.borrow().iter().map(|(w, f)| (*w, f.clone())).collect();
        let its = cards.into_iter().filter(|(_, (i, y))| *y == why && of(i)).map(|(w, (i, _))| (w, i));
        for (w, item) in its {
            if Some(w) == front {
                self.retry_failed(w);
            } else {
                self.clear_failed(w);
                self.show_elsewhere(&item, w, None);
            }
        }
    }

    /// `item` shown again in `w` as a pick of it, in the session's queue.
    pub(crate) fn pick_again(&self, w: i64, item: String) {
        self.set_requested(w, Some(&item));
        self.ports.changed();
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            if c.requested_in(w).as_deref() != Some(item.as_str()) {
                return;
            }
            let at = c.target_of(&item);
            c.show(&item, None, at, Some(w)).await;
            c.settle_hosting();
        });
    }

    /// A browser with a window per item isn't linked yet, so it's started first, for up to half a minute: `w`'s loader
    /// meanwhile, for the page picked. (Nothing was seen of the pick until its copy had linked; asked again from its card,
    /// the card stood there as if nothing had been pressed.)
    pub(crate) fn starts_for(&self, w: i64, item: &str, browser: &str) {
        // (At Margin's start its loader is there from its first frame: start.rs `resume_last`. Another page picked since
        // has its own: the one shown last isn't given up yet, and its words stayed for as long as the browser took.)
        let resumed = self.resuming() == Some(w) && self.start(|s| s.first.as_deref() == Some(item));
        if self.hosting().is_some_and(|h| h != w) || resumed || self.ports.window(Some(w)).is_none() {
            return;
        }
        let label = self.title_of(item).unwrap_or_else(|| browsers::name(browser).into());
        if self.hosting().is_none() {
            self.set_hosting(Some(w));
            self.ports.window_set_hosting(w, true);
        }
        self.showing(w, Some(&label), browsers::mac_bundle(browser), crate::page::Pace::Usual);
        self.clear_cards(w); // (once it hosts: straight to the loader, never its launcher for a frame)
    }

    /// A browser ended with a page of its shown (the engine's `quitByUser`), which Margin didn't ask of it: that page's card
    /// says so. `lost`: the windows that showed one, by what they showed. An app's end is the person's own, or macOS says
    /// it: its row rests, as ever.
    pub(crate) fn browser_quit(&self, lost: Vec<(i64, String)>) {
        for (w, item) in lost {
            if self.shown_in(w).is_none() && self.requested_in(w).is_none() && self.quit_at.get().is_none() {
                self.show_failed(&item, w, why::QUIT);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_step_the_engine_names_has_the_cards_why() {
        for (step, its) in [
            ("launch", "start"),
            ("ended", "ended"),
            ("window", "window"),
            ("link", "silent"),
            ("extensionOff", "off"),
            ("accessibility", "accessibility"),
            ("protection", "protection"),
            ("safariQuestion", "question"),
            ("place", ""),
            ("Margin's Space", ""),
        ] {
            assert_eq!(of_step(step), its, "{step}");
        }
    }
}
