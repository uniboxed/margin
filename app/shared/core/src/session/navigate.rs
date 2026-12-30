//! A web item's history in its Safari window (HostedSession `navigate`, HS:2378-2385): the copy's `goBack`,
//! `goForward`, `reload` or `stop` for its tab, the tab found first by `hostShow` in its profile's window. The step-3
//! skeleton's first flow.

use serde_json::json;

use super::{Core, host_id, swift_int};
use crate::json::Object;

fn object(v: serde_json::Value) -> Object {
    match v {
        serde_json::Value::Object(o) => o,
        _ => Object::new(),
    }
}

impl Core {
    /// What's read at once (the window, its item shown, where its page is), then in the session's queue its window (its
    /// own, for a browser with a window per item: `Options::item_windows`; -1: none) and address at its turn.
    pub(crate) fn navigate(&self, kind: &str, window: Option<i64>) {
        let Some(w) = self.ports.window(window) else { return };
        let Some(item) = self.shown_in(w) else { return };
        // (A private page: its own copy's word for it, private_window.rs. One of its browser's whole windows: its own.)
        if self.private(&item).is_some() {
            let what = match kind {
                "goBack" => "back",
                "goForward" => "forward",
                other => other,
            };
            self.private_act(&item, what, None);
            return;
        }
        let Some(o) = self.open_item(&item) else { return };
        let Some(p) = o.profile else { return };
        let role = host_id::safari_role(&o.host);
        let (Some(c), kind) = (self.rc(), kind.to_string()) else { return };
        self.exec.enqueue(async move {
            let own = c.read(|s| s.item_windows.get(&item).filter(|(q, _)| *q == p).map(|(_, id)| *id));
            let window_id = own.or_else(|| c.safari_window(&p, role)).unwrap_or(-1);
            let url = c.item_url(&item).unwrap_or_else(|| "about:blank".into());
            let shown =
                c.ask_aside(&p, "hostShow", object(json!({ "windowId": window_id, "itemId": item, "url": url }))).await;
            let Some(tab) = swift_int(shown.result.as_ref().and_then(|r| r.get("tabId"))) else { return };
            c.tell(&p, &kind, object(json!({ "tabId": tab }))).await;
        });
    }
}
