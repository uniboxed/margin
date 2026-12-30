//! A new tab a hosted item's page opens (a link with `target=_blank`, `window.open`, a middle or Ctrl click: docs/
//! HOSTED-WINDOWS-CHROMIUM.md §3.2 item 9, feat/new-tab-items): the copy's `hostTabOpened { openerItemId, tabId, url,
//! active, windowType }`. Chromium puts such a tab in a normal window of the person's (never in the item's popup), so
//! Margin makes it an item of its own: in its opener's space, with its opener's browser and profile, right after it in
//! the sidebar; the tab the item's (`hostAdoptTab`: never made again, its page kept), its own popup made around it as an
//! item's is. Opened in front (`active`): shown at once in the Margin window its opener is in. In the background (a
//! middle or Ctrl click): its window opened parked, ready, never taking the screen or the keys, until it's picked.
//!
//! The evidence rule (Chromium's, seen on Windows): a page asking for a window of its own size (`window.open` with
//! features: an OAuth or sign-in window) gets a new window of type `popup`; a tab to open gets a normal window's. The
//! first is the page's own, never an item: its opener's own window, kept above Margin's window while that item is shown
//! and hidden with it (`own_window`, feat/item-own-popups); only the second is a new item. And only a tab an item open in Margin
//! opened (its opener of this profile, open now): anything else is the person's.
//!
//! A page the site made itself (`blob:`, a PDF or a print view), or one still blank after a second, comes as a window of its
//! own too (background/hosted.ts), but in Safari, where it's a tab beside its opener: a row until it's closed.

use super::engine_op::EngineOp;
use serde_json::{Value, json};

use super::hosting::HostTarget;
use super::{Core, OpenItem, host_id, object, swift_int};
use crate::browsers;
use crate::json::{self, Object};

impl Core {
    /// Use a real opener, never whichever tab happens to be selected when a reply arrives.
    pub(crate) fn nested_opener(&self, item: &str) -> bool {
        let key = match self.target_of(item) {
            Some(super::target::Target::Web { .. }) => "nestWebTabs",
            Some(super::target::Target::App { .. }) => "nestAppTabs",
            _ => return false,
        };
        self.ports.settings().get(key).and_then(Value::as_bool) != Some(false)
    }

    pub(crate) fn tab_opened(&self, browser: &str, profile: &str, msg: &Object) {
        let opener = json::string(msg.get("openerItemId")).unwrap_or("").to_string();
        let Some(tab) = swift_int(msg.get("tabId")) else { return };
        let url = json::string(msg.get("url")).unwrap_or("").to_string();
        let active = json::flag(msg.get("active")) != Some(false);
        // (Its window made round it in its opener's place, by its copy: the engine takes it over where it is, no loader.)
        let there = json::flag(msg.get("there")) == Some(true);
        let open = self.open_item(&opener).filter(|o| o.profile.as_deref() == Some(profile));
        if json::string(msg.get("windowType")) != Some("normal") {
            return self.own_window(open.map(|o| o.host), msg);
        }
        let Some(open) = open else {
            return self.note("a new tab from a page that isn't an item open in Margin: left as the browser's".into());
        };
        // (A PDF, an image or a page the site made itself, in Safari, whose pages are tabs of one window: left, it lay under
        // its opener's row and address, and closing that row closed the opener. Its address opens nowhere else, so its row
        // has none and goes with it. Elsewhere such a page is a window of its own, kept with its opener: `own_window`.)
        let made_here = browsers::tabbed(browser) && url.starts_with("blob:");
        if !made_here && !self.web_address(&url) {
            return self.note("a new tab not at a web address: left as the browser's".into());
        }
        let url = if made_here { "about:blank".to_string() } else { url };
        let (Some(space), Some(target)) =
            (self.space_of_item(&opener), self.item_value(&opener).and_then(|v| v.get("target").cloned()))
        else {
            return self.note("a new tab whose opener has no space: left as the browser's".into());
        };
        // (The Margin window its opener is shown in; else the hosting one, else the one in front.)
        let normal = |w: &i64| !self.is_private_window(*w);
        let w = self
            .read(|s| s.shown.iter().find(|(_, i)| **i == opener).map(|(w, _)| *w).or(s.hosting_window.filter(normal)))
            .or_else(|| self.normal_window(None));
        // (The person in a private window: it comes quietly, never in the place of what they look at.)
        let active = active && !self.ports.window(None).is_some_and(|f| self.is_private_window(f));
        let mut payload = object(json!({ "spaceId": space, "target": target, "url": url }));
        if made_here {
            let title = json::string(msg.get("title")).filter(|t| !t.is_empty()).unwrap_or("Document");
            payload.insert("title".into(), json!(title));
        }
        if let Some(w) = w {
            payload.insert("windowId".into(), json!(w));
        }
        if self.nested_opener(&opener) {
            payload.insert("openerId".into(), json!(opener));
        }
        let out = self.perform("addItem", payload);
        let made = if out.ok { out.result.get("tabId").and_then(Value::as_str).map(str::to_string) } else { None };
        let Some(item) = made else {
            return self.note(format!("a new tab: no item made ({})", out.error.as_deref().unwrap_or("?")));
        };

        if made_here {
            self.made_pages.borrow_mut().insert(item.clone());
        }
        let how = if active { "shown" } else { "opened in the background" };
        self.note(format!("{}: a new tab of its page made item {item}, {how}", host_id::logged(&open.host)));
        let Some(c) = self.rc() else { return };
        let p = profile.to_string();
        let browser = browser.to_string();
        if active && let Some(w) = w {
            self.set_requested(w, Some(&item));
            self.ports.changed();
        }
        self.exec.enqueue(async move {
            let shared = !c.item_windowed(&p);
            let mut args = object(json!({ "tabId": tab, "itemId": item }));
            if shared {
                args.insert("sharedWindow".into(), json!(true));
            }
            let adopted = c.ask(&p, "hostAdoptTab", args).await;
            if adopted.result.as_ref().and_then(|r| r.get("ok")).and_then(Value::as_bool) != Some(true) {
                if let Some(w) = w
                    && c.requested_in(w).as_deref() == Some(&item)
                {
                    c.set_requested(w, None);
                    c.ports.changed();
                }
                // Leave the saved row available to open explicitly. Never launch a duplicate on a failed handoff.
                return c.note(format!(
                    "{item}: its tab not taken as its own ({})",
                    adopted.error.as_deref().unwrap_or("?")
                ));
            }
            match (active, w) {
                // Safari keeps the tab in its opener's window. A background tab needs no additional native host.
                (false, _) if shared => {
                    c.set_open(&item, Some(open));
                    c.set_safari_tab(&item, Some(tab));
                    c.ports.changed();
                }
                (true, Some(w)) => {
                    *c.comes_over.borrow_mut() = there.then(|| item.clone());
                    c.show(&item, Some(&url), None, Some(w)).await;
                }
                (false, Some(w)) => c.open_parked(&item, &browser, &p, w).await,
                _ => {}
            }
        });
    }

    /// The items of pages a site made itself whose tab is gone (`gone`): out of the library, nothing kept of them.
    pub(crate) fn made_pages_gone(&self, gone: impl Fn(&str) -> bool) {
        let items: Vec<String> = self.made_pages.borrow().iter().filter(|i| gone(i)).cloned().collect();
        for item in items {
            self.made_pages.borrow_mut().remove(&item);
            self.perform("itemClosed", object(json!({ "tabId": item })));
        }
    }

    /// A page's own sized window (a sign-in window: `window.open` with features, feat/item-own-popups): never an item;
    /// opened by an item open in Margin, its own window, as a dialog its window owns: the engine keeps it above Margin's
    /// window while that item is shown, hides it and brings it back with the item, never closes or moves it
    /// (`ownWindow { host, bounds, title }`: found by its bounds and title among that browser's windows). Its opener not
    /// an item open in Margin, or no bounds said: left as the browser's.
    fn own_window(&self, host: Option<String>, msg: &Object) {
        let Some(host) = host else {
            return self
                .note("a page's own window (a size it asked for) from a page no item of Margin's has: left".into());
        };
        let b = json::object(msg.get("bounds"));
        let n = |k: &str| b.and_then(|b| json::num(b.get(k))).filter(|v| v.is_finite());
        let (Some(x), Some(y), Some(width), Some(height)) = (n("left"), n("top"), n("width"), n("height")) else {
            return self.note("a page's own window with no bounds said: left as the browser's".into());
        };
        if width <= 0.0 || height <= 0.0 {
            return;
        }
        let mut args = json!({ "host": host, "bounds": { "x": x, "y": y, "width": width, "height": height } });
        if let Some(t) = json::string(msg.get("title")).filter(|t| !t.is_empty()) {
            args["title"] = json!(t.chars().take(512).collect::<String>());
        }
        self.note(format!("{}: a page's own window, kept with its item", host_id::logged(&host)));
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            c.engine(EngineOp::OwnWindow, args).await;
        });
    }

    /// A web item's own window opened parked (the engine's `open { parked: true }`): made and hosted, ready to be shown
    /// by window moves alone, never taking the screen or the keys; the item open in it.
    pub(crate) async fn open_parked(&self, item: &str, browser: &str, p: &str, w: i64) {
        let target = HostTarget::BrowserItem(browser.to_string(), p.to_string(), item.to_string());
        let mut args = json!({ "target": target.json(), "window": w, "item": item, "parked": true });
        if let Some((placement, token)) = self.ports.hosted_placement(w) {
            args["placement"] = super::page_area::placement_json(&placement, token);
        }
        let result = self.engine(EngineOp::Open, args).await;
        let Some(id) = result.get("parked").and_then(Value::as_str) else {
            let why = result.get("why").and_then(Value::as_str).unwrap_or("?");
            return self.note(format!("{item}: its window not opened parked ({why})"));
        };
        self.note(format!("{}: opened parked", host_id::logged(id)));
        self.set_open(item, Some(OpenItem { host: id.to_string(), profile: Some(p.to_string()) }));
        self.refresh_loading(); // (loading since before it was open here)
        self.keep_item_windows(p).await;
    }
}
