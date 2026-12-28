//! An item whose app has only minimized windows (Tirth, 2026-12-03): not a failed open. Its Margin window's page card
//! says so (`PageState::Minimized`), with a click to bring it back when the engine says its window can be restored
//! (`restorable`); that click (`minimized.restore`) asks the engine to restore it (`restore`) and shows the item again.
//! The card goes as soon as the window shows anything, or closes.

use super::engine_op::EngineOp;
use serde_json::{Value, json};

use super::Core;

impl Core {
    /// `w`'s card: its item whose app has only minimized windows, `target` the engine's host target (its JSON) the
    /// click restores, and whether its window can be brought back.
    pub(crate) fn show_minimized(&self, item: &str, w: i64, target: &Value, restorable: bool) {
        let Some((name, app)) = self.card_name(item) else { return };
        self.leave_margin_page(w);
        self.minimized.borrow_mut().insert(w, (item.to_string(), target.clone()));
        self.ports.set_minimized(w, Some(&name), Some(&app), restorable);
        let way = if restorable { "a click brings it back" } else { "it can't be brought back here" };
        self.note(format!("Margin's window {w}: {item}'s app has only minimized windows: its card ({way})"));
    }

    /// Its card off `w` (the window shows something, or closed).
    pub(crate) fn clear_minimized(&self, w: i64) {
        if self.minimized.borrow_mut().remove(&w).is_some() && self.ports.window(Some(w)).is_some() {
            self.ports.set_minimized(w, None, None, false);
        }
    }

    /// The card's click (`minimized.restore`): its app's window restored by the engine, then its item shown again in
    /// `window` (the card gone as that show begins). Its item gone meanwhile: the card goes, nothing asked.
    pub(crate) fn restore_minimized(&self, window: i64) {
        let Some((item, target)) = self.minimized.borrow().get(&window).cloned() else { return };
        if self.item_value(&item).is_none() {
            return self.clear_minimized(window);
        }
        self.note(format!("Margin's window {window}: {item}'s minimized window asked back"));
        self.set_requested(window, Some(&item));
        self.ports.changed();
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            let r = c.engine(EngineOp::Restore, json!({ "target": target })).await;
            if r.get("restored").and_then(Value::as_bool) != Some(true) {
                let why = r.get("why").and_then(Value::as_str).unwrap_or("not restored");
                c.note(format!("{item}: its minimized window wasn't brought back: {why}"));
            }
            if c.requested_in(window).as_deref() != Some(item.as_str()) {
                return;
            }
            let at = c.target_of(&item);
            c.show(&item, None, at, Some(window)).await;
            if c.requested_in(window).as_deref() == Some(item.as_str()) {
                c.set_requested(window, None);
            }
        });
    }
}
