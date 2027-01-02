//! What a press on Margin's window does for what it hosts, once routed (the core's page/press.rs `press_route`; moved
//! from the Mac's HostedSession.swift `fieldClosed`, `pagePressed`, `caughtPress`, `pressedHost`, 2026-11-30, so
//! Windows' margin.exe acts by the same rules): the keyboard back to the shown app once a field of Margin's lets go of
//! it, a press around the shown app gives it the keyboard (never a click), a press in another visible host's pane
//! focuses that one (its item the window's shown), a press around the preview card closes it.
//!
//! The engine does what's asked (`activateShown`, `focus`); the platform says which visible host is under a point.

use super::engine_op::EngineOp;
use serde_json::{Value, json};

use super::{Core, Field};

impl Core {
    /// A field of Margin's (the palette) let go of the keys in `w` with a host shown: that app has them again.
    pub(crate) fn field_closed(&self, w: i64) {
        if self.hosting() != Some(w) || !self.ports.engine_shows() {
            return;
        }
        self.engine_now(EngineOp::ActivateShown, json!({ "at": null }));
    }

    /// A press in `w`'s page area while a host is shown there, at `at` (top left; None: unknown) over the visible host
    /// `under` (None: none read): another visible host's pane focuses it (several visible, never main raised over a
    /// card); else the shown app is given the keyboard (activated, its window raised), never a click.
    pub(crate) fn page_pressed(&self, w: i64, at: Option<(f64, f64)>, under: Option<&str>) {
        if self.hosting() != Some(w) || !self.ports.engine_shows() {
            return;
        }
        let laid_out = self.read(|s| s.layouts.contains_key(&w));
        if at.is_some()
            && laid_out
            && let Some(id) = under.filter(|id| self.ports.engine_shown().as_deref() != Some(*id))
        {
            return self.pressed_host(w, id, false);
        }
        let at = at.map(|(x, y)| json!([x, y])).unwrap_or(Value::Null);
        self.engine_now(EngineOp::ActivateShown, json!({ "at": at }));
    }

    /// A card open in `w`: a press on the page area around its content: the card closed, nothing else.
    pub(crate) fn caught_press(&self, w: i64) {
        let card = self.read(|s| s.layouts.get(&w).is_some_and(|l| l.extras.iter().any(|e| e.role == "card")));
        if self.hosting() != Some(w) || !card {
            return;
        }
        self.note(format!("Margin's window {w}: a press on the page around the card"));
        self.close_card(Some(w), "a press on the dimmed page around it", true);
    }

    /// A visible host pressed in `w` (its window's own press, or one in its pane around a smaller window): focused, its
    /// item the window's item shown (the sidebar's highlight). `fronted`: its window has the keys already (the Mac's pane
    /// click tap): the engine fronts nothing.
    pub(crate) fn pressed_host(&self, w: i64, id: &str, fronted: bool) {
        if self.hosting() != Some(w) {
            return;
        }
        let item = self.read(|s| {
            s.layouts
                .get(&w)
                .and_then(|l| l.items().find(|i| s.open.get(*i).is_some_and(|o| o.host == id)).map(str::to_string))
        });
        let Some(item) = item else { return };
        let Some(c) = self.rc() else { return };
        let id = id.to_string();
        self.exec.spawn_now(async move {
            let answer = c.engine(EngineOp::Focus, json!({ "host": id, "fronted": fronted })).await;
            if answer.get("focused").and_then(Value::as_bool) != Some(true) {
                return;
            }
            let Some(mut l) = c.layout_of(w) else { return };
            l.focused = item.clone();
            c.set_layout_of(w, Some(l));
            c.edit(Field::Shown, |s| s.shown.insert(w, item));
            c.ports.changed();
        });
    }

    /// An engine operation started now, not waited for.
    fn engine_now(&self, op: EngineOp, args: Value) {
        let Some(c) = self.rc() else { return };
        self.exec.spawn_now(async move {
            c.engine(op, args).await;
        });
    }
}
