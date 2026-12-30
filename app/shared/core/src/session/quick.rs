//! The quick window (docs/LINK-ROUTING.md "Where an outside link opens"; Tirth, 2026-12-05): a link from another app
//! while Margin isn't in front opens in a small window of its own where the person is, its page in a real window of
//! the browser of the space the link's rules chose (that profile's: its logins), never Margin's own window. "Open in
//! Margin" moves its tab into that space without a reload and shows Margin; closing it closes its page.
//!
//! - `quick_rect`: where it opens on the display the person is on (pure).
//! - `open_quick`: the profile's copy asked for the window (`hostQuickWindow`: its tab tagged `quick:<id>`, never one of
//!   the library's items until it's opened in Margin); a copy that can't (or won't in time) leaves the link to Margin's
//!   window, as before (`false`).
//! - `quick_expand` (Open in Margin: the copy's `quickKey { key: 'expand' }` from its page's ⌘↩ or its bar): a new item
//!   of the space at the page's address, the tab moved into the profile's main window as that item's
//!   (`hostPromoteQuick`: the quick window closes with its last tab), shown in Margin's window in front, Margin made
//!   the active app. No main window of that profile yet: the item opened at its address there and the quick window
//!   closed.
//! - `quick_page` (the copy's `quickPage`): its address and title as they change; `quick_gone` (`quickClosed`): its
//!   window closed by the person (Safari's ⌘W, its close button), forgotten.
//!
//! - `quick_bar`: what Margin's own bar over it shows and does (Little Arc's one bar: its window buttons, a field with
//!   the profile and the page's host that copies its link, Open in ⟨space⟩ ⌘O with a menu of the other spaces), pushed
//!   to the platform as it changes (`quickBar { quickId, bar }`; `bar` null: gone); its buttons come back as `quick.*`
//!   (ui.rs: `quick.open`, `quick.close`, `quick.copy`; the window's own buttons, minimize and zoom, are the platform's).
//!
//! The platform makes the window (the Mac: Safari's own `windows.create` through Margin's extension, a normal window
//! on the person's current Space), lays the bar over its toolbar and says where the person is; nothing of these rules
//! is its own.

use serde_json::{Map, Value, json};

use super::{Core, object};
use crate::geometry::Rect;
use crate::hosted_browser::Role;
use crate::json;

/// The copy's tag for a quick window's page (background/hosted.ts QUICK_ITEM's prefix).
pub const QUICK_PREFIX: &str = "quick:";
/// The most quick windows kept track of at once; past it the oldest is forgotten (its window stays the person's).
pub const QUICK_KEPT: usize = 16;
/// The quick window's share of the display's visible area, and where in the room left it sits (Little Arc's, measured
/// on the real Mac 2026-12-05: 1185×819 at 103, 53 on a 1512×949 visible area under a 33-point menu bar, the next one
/// 30 right and 25 down, every one the same size); the least it's made.
pub const QUICK_SHARE: (f64, f64) = (1185.0 / 1512.0, 819.0 / 949.0);
pub const QUICK_PLACE: (f64, f64) = (103.0 / 327.0, 20.0 / 130.0);
pub const QUICK_STEP: (f64, f64) = (30.0, 25.0);
pub const QUICK_LEAST: (f64, f64) = (420.0, 320.0);
/// Open in ⟨space⟩'s key while a quick window has the keys (Little Arc's ⌘O; shortcuts.rs `QUICK_KEY`), as its bar
/// shows it.
pub const QUICK_OPEN_KEY: &str = "⌘O";
/// What a quick window's bar does: its window's own buttons (close, minimize, zoom), a press on its field (copy the
/// link) and Open in ⟨space⟩ with its menu.
pub const QUICK_BAR_ACTIONS: [&str; 5] = ["close", "minimize", "zoom", "copy", "open"];
/// How long a copy whose link went down under the ask is waited for to link again (a cap: its link is the event; one
/// was seen taking 4.1 s on the real Mac, 2026-12-05).
pub const QUICK_RELINK_WAIT: f64 = 6.0;

/// The setting that turns quick windows off (Settings › Browsing; on unless it's `false`): a link from another app while
/// the person is elsewhere then opens in Margin's window, as before (Arc's "Links from other apps open in Little Arc").
pub const QUICK_SETTING: &str = "quickWindows";

/// Whether quick windows are on in these settings (on unless turned off).
pub fn quick_windows_on(settings: &Value) -> bool {
    settings.get(QUICK_SETTING).and_then(Value::as_bool) != Some(false)
}

/// One quick window: its id (`quick-<n>`), its profile, the space Open in Margin puts it in, its page now, and the
/// copy's window id once made.
#[derive(Clone, Debug, PartialEq)]
pub struct Quick {
    pub id: String,
    pub profile: String,
    pub space: Option<String>,
    pub url: String,
    pub title: String,
    pub window: Option<i64>,
}

/// Where a quick window opens on a display's visible area (`area`: its frame less the menu bar and the Dock, top-left
/// origin, points) with `open` others open already: Little Arc's share of the area (at least `QUICK_LEAST`, never more
/// than the area), at its place in the room left, each further one a step right and down (back to the first place
/// once a step would leave the area). Whole points.
pub fn quick_rect(area: Rect, open: usize) -> Rect {
    let size = |share: f64, least: f64, room: f64| (room * share).max(least).min(room).max(0.0).round();
    let (w, h) = (size(QUICK_SHARE.0, QUICK_LEAST.0, area.width), size(QUICK_SHARE.1, QUICK_LEAST.1, area.height));
    let x = area.x + ((area.width - w) * QUICK_PLACE.0).round();
    let y = area.y + ((area.height - h) * QUICK_PLACE.1).round();
    // (Steps while the window stays in the area: past it, the count starts again.)
    let room = |spare: f64, step: f64, placed: f64| ((spare - placed) / step).floor().max(0.0) as usize + 1;
    let fits = room(area.width - w, QUICK_STEP.0, x - area.x).min(room(area.height - h, QUICK_STEP.1, y - area.y));
    let n = (open % fits.max(1)) as f64;
    Rect::new(x + n * QUICK_STEP.0, y + n * QUICK_STEP.1, w, h)
}

fn quick_bounds(answer: &Map<String, Value>) -> Option<Rect> {
    let b = json::object(answer.get("bounds"))?;
    let n = |k: &str| json::num(b.get(k)).filter(|v| v.is_finite());
    Some(Rect::new(n("left")?, n("top")?, n("width")?, n("height")?))
}

impl Core {
    fn quick(&self, id: &str) -> Option<Quick> {
        self.quick_windows.borrow().iter().find(|q| q.id == id).cloned()
    }

    fn set_quick(&self, q: Quick) {
        let id = q.id.clone();
        let dropped = {
            let mut all = self.quick_windows.borrow_mut();
            match all.iter_mut().find(|o| o.id == q.id) {
                Some(o) => {
                    *o = q;
                    None
                }
                None => {
                    all.push(q);
                    (all.len() > QUICK_KEPT).then(|| all.remove(0).id)
                }
            }
        };
        if let Some(old) = dropped {
            self.tell_quick_bar(&old, None);
        }
        let bar = self.quick(&id).map(|q| self.quick_bar(&q));
        self.tell_quick_bar(&id, bar);
    }

    fn forget_quick(&self, id: &str) -> Option<Quick> {
        let q = {
            let mut all = self.quick_windows.borrow_mut();
            let at = all.iter().position(|q| q.id == id)?;
            all.remove(at)
        };
        self.tell_quick_bar(id, None);
        Some(q)
    }

    /// What Margin's bar over a quick window shows and does (Little Arc's bar, measured 2026-12-05): its window's
    /// buttons (close, minimize, zoom), a field with its profile and its page's host (a press copies its link), and
    /// Open in ⟨space⟩ (⌘O) with a menu of the other spaces, in that space's own look, as Arc's (its colour, its icon and
    /// its background). `profile` is the browser profile's id (the platform's page names it, as Margin's own pages do:
    /// `profileNames`).
    pub(crate) fn quick_bar(&self, q: &Quick) -> Value {
        let host = self.ports.url_host(&q.url).unwrap_or_default();
        let space = q.space.clone().or_else(|| self.normal_window(None).and_then(|w| self.space_of_window(w)));
        let text = |v: &Map<String, Value>, k: &str| {
            v.get(k).and_then(Value::as_str).unwrap_or("").chars().take(80).collect::<String>()
        };
        let (its, others): (Vec<_>, Vec<_>) = self.spaces().into_iter().partition(|(id, _)| Some(id) == space.as_ref());
        let its = its.into_iter().next().map(|(_, v)| v).unwrap_or_default();
        let spaces: Vec<Value> = others
            .into_iter()
            .map(|(id, v)| {
                let name = text(&v, "name");
                json!({ "id": id, "name": if name.is_empty() { id.clone() } else { name }, "emoji": text(&v, "emoji"), "color": text(&v, "color") })
            })
            .collect();
        json!({
            "quickId": q.id,
            "browser": self.browser_of(&q.profile),
            "profile": q.profile,
            "host": host,
            "url": q.url,
            "title": q.title,
            "space": space,
            "spaceName": space.as_deref().map(|s| self.space_name(s)),
            "emoji": text(&its, "emoji"),
            // (None where its color is one picked for a background it isn't shown with any more: the theme's own, as its window.)
            "color": if its.get("painted") == Some(&Value::Bool(true)) { String::new() } else { text(&its, "color") },
            "background": its.get("background").cloned().unwrap_or(Value::Null),
            "spaces": spaces,
            "key": QUICK_OPEN_KEY,
            "actions": QUICK_BAR_ACTIONS,
        })
    }

    /// The platform told a quick window's bar (`quickBar { quickId, bar }`; `bar` null: gone), through a Margin window
    /// (the platform's bars are its own, whichever window carries it).
    fn tell_quick_bar(&self, id: &str, bar: Option<Value>) {
        let Some(w) = self.normal_window(None) else { return };
        let body = json!({ "type": "quickBar", "quickId": id, "bar": bar.unwrap_or(Value::Null) });
        self.ports.push(w, &body.to_string());
    }

    /// A press on a quick window's bar (`quick.open { quickId, spaceId? }`, `quick.close`, `quick.copy`): what it does,
    /// the UI request's answer (`quick.copy`'s with the link for the platform's pasteboard). None: not a quick window's.
    pub(crate) fn quick_press(&self, kind: &str, payload: &Map<String, Value>) -> Option<Value> {
        let id = payload.get("quickId").and_then(Value::as_str)?;
        let q = self.quick(id)?;
        let ok = json!({ "route": "answer", "value": { "ok": true, "result": true } });
        match kind {
            "quick.open" => {
                self.quick_expand(id, payload.get("spaceId").and_then(Value::as_str));
                Some(ok)
            }
            "quick.close" => {
                self.forget_quick(id);
                self.note(format!("link: quick window {id} closed by its bar"));
                let Some(core) = self.rc() else { return Some(ok) };
                let (p, qid) = (q.profile.clone(), q.id.clone());
                self.exec.enqueue(async move {
                    core.tell(&p, "hostQuickClose", object(json!({ "quickId": qid }))).await;
                });
                Some(ok)
            }
            "quick.copy" if self.web_address(&q.url) => {
                let mut out = ok;
                out["pasteboard"] = Value::String(q.url.clone());
                Some(out)
            }
            _ => None,
        }
    }

    /// The quick windows open now (the tests').
    #[cfg(test)]
    pub(crate) fn quick_windows(&self) -> Vec<Quick> {
        self.quick_windows.borrow().clone()
    }

    /// A quick window of profile `profile` at `url` on the display area `area`, for `space`: asked of its copy. Made:
    /// its id and where its browser put it (the platform brings it in front by it; the rect asked when the copy didn't say);
    /// none: not made (the link goes to Margin's window as before).
    pub(crate) async fn open_quick(
        &self,
        url: &str,
        profile: &str,
        space: Option<String>,
        area: Rect,
    ) -> Option<(String, Rect)> {
        // Same destination and current address only. Never redirect a window whose page has changed.
        let existing = self
            .quick_windows
            .borrow()
            .iter()
            .rev()
            .find(|q| q.profile == profile && q.space == space && q.url == url)
            .cloned();
        if let Some(mut q) = existing {
            let ask = object(json!({"quickId": q.id, "url": url}));
            let raised = self.ask_aside(profile, "hostFocusQuick", ask).await;
            if let Some(answer) = raised.result
                && let Some(window) = json::num(answer.get("windowId"))
                && self.quick(&q.id).as_ref() == Some(&q)
            {
                let placed = quick_bounds(&answer).unwrap_or_else(|| quick_rect(area, 0));
                let id = q.id.clone();
                q.window = Some(window as i64);
                self.set_quick(q);
                return Some((id, placed));
            }
        }
        let n = self.quick_made.get() + 1;
        self.quick_made.set(n);
        let id = format!("quick-{n}");
        let r = quick_rect(area, self.quick_windows.borrow().len());
        // (Its button's words: the space it opens in, as Little Arc's "Open in <space>".)
        let title = space
            .as_deref()
            .map(|s| format!("Open in {}", self.space_name(s)))
            .unwrap_or_else(|| "Open in Margin".into());
        let payload = object(json!({
            "quickId": id, "url": url, "left": r.x, "top": r.y, "width": r.width, "height": r.height, "title": title,
        }));
        let epoch = self.ports.link_epoch(profile);
        let mut made = self.ask_aside(profile, "hostQuickWindow", payload.clone()).await;
        // (The copy's background started again under the ask (Safari 27.2 does as Margin becomes the active app, as a
        // link's open makes it: the real Mac, 2026-12-05, three times in four): asked once more of the copy linked
        // again, the same id, which it answers with the window it made already if it did.)
        if made.result.is_none() && self.ports.link_epoch(profile) != epoch {
            let again = self
                .wait(QUICK_RELINK_WAIT, || self.ports.link_epoch(profile).is_some_and(|e| Some(&e) != epoch.as_ref()))
                .await;
            if again {
                self.note(format!("link: its copy linked again: the quick window {id} asked once more"));
                made = self.ask_aside(profile, "hostQuickWindow", payload).await;
            }
        }
        let window = made.result.as_ref().and_then(|r| json::num(r.get("windowId"))).map(|w| w as i64);
        let Some(window) = window else {
            let why = made.error.as_deref().unwrap_or("no window");
            self.note(format!("link: no quick window made ({why}): opened in Margin's window instead"));
            return None;
        };
        let placed = made.result.as_ref().and_then(quick_bounds);
        self.set_quick(Quick {
            id: id.clone(),
            profile: profile.to_string(),
            space,
            url: url.into(),
            title: String::new(),
            window: Some(window),
        });
        self.note(format!(
            "link: opened in a quick window ({id}, {profile}'s window {window}) at {} {} {}×{}",
            r.x, r.y, r.width, r.height
        ));
        Some((id, placed.unwrap_or(r)))
    }

    /// The quick window's page now (the copy's `quickPage { quickId, url, title }`).
    pub(crate) fn quick_page(&self, profile: &str, window: Option<i64>, msg: &json::Object) {
        let Some(id) = msg.get("quickId").and_then(Value::as_str) else { return };
        let Some(mut q) = self.quick(id).filter(|q| q.profile == profile) else { return };
        if window.is_some() && window == q.window {
            self.auxiliary_visit(msg, "quick", q.space.as_deref());
        }
        if let Some(url) = msg.get("url").and_then(Value::as_str)
            && self.web_address(url)
        {
            q.url = url.to_string();
        }
        if let Some(title) = msg.get("title").and_then(Value::as_str) {
            q.title = title.chars().take(300).collect();
        }
        self.set_quick(q);
    }

    /// The quick window closed by the person (the copy's `quickClosed { quickId }`): forgotten.
    pub(crate) fn quick_gone(&self, profile: &str, msg: &json::Object) {
        let Some(id) = msg.get("quickId").and_then(Value::as_str) else { return };
        if self.quick(id).is_some_and(|q| q.profile == profile) {
            self.forget_quick(id);
            self.note(format!("link: quick window {id} closed"));
        }
    }

    /// A key in the quick window's page or its bar (the copy's `quickKey { quickId, key }`): `expand` is Open in Margin.
    pub(crate) fn quick_key(&self, profile: &str, msg: &json::Object) {
        let Some(id) = msg.get("quickId").and_then(Value::as_str) else { return };
        if !self.quick(id).is_some_and(|q| q.profile == profile) {
            return;
        }
        if msg.get("key").and_then(Value::as_str) == Some("expand") {
            self.quick_expand(id, msg.get("spaceId").and_then(Value::as_str));
        }
    }

    /// Open in Margin: the quick window's page a new item of its space (or `space` named), its tab moved into the
    /// profile's main window as that item's (its page kept), shown in Margin's window in front; Margin made active.
    pub(crate) fn quick_expand(&self, id: &str, space: Option<&str>) {
        let Some(q) = self.quick(id) else { return };
        let Some(w) = self.normal_window(None) else {
            return self.note(format!("link: quick window {id} not opened in Margin (no Margin window)"));
        };
        self.before_private(w);
        let space = space
            .filter(|s| self.library.item("spaces", s).is_some_and(|v| v.is_object()))
            .map(str::to_string)
            .or_else(|| q.space.clone())
            .or_else(|| self.space_of_window(w));
        let target =
            super::target::Target::Web { browser: self.browser_of(&q.profile), profile: Some(q.profile.clone()) };
        let title = q.title.clone();
        let mut payload =
            object(json!({ "windowId": w, "url": q.url, "title": title, "target": target.json(), "front": true }));
        if let Some(space) = &space {
            payload.insert("spaceId".into(), json!(space));
        }
        let out = self.library.perform("addItem", &payload);
        let made = if out.ok { out.result.get("tabId").and_then(Value::as_str).map(str::to_string) } else { None };
        let Some(item) = made else {
            return self.note(format!(
                "link: quick window {id} not opened in Margin: no item made ({})",
                out.error.as_deref().unwrap_or("?")
            ));
        };
        self.forget_quick(id);
        self.note(format!("link: quick window {id} opened in Margin as item {item}"));
        self.set_requested(w, Some(&item));
        self.ports.changed();
        self.ports.activate_margin();
        let Some(core) = self.rc() else { return };
        let url = q.url.clone();
        let tag = format!("{QUICK_PREFIX}{}", q.id);
        let p = q.profile.clone();
        self.exec.enqueue(async move {
            match core.safari_window(&p, Role::Main) {
                Some(main) => {
                    let payload = object(json!({ "fromItemId": tag, "toWindowId": main, "toItemId": item }));
                    let moved = core.ask_aside(&p, "hostPromoteQuick", payload).await;
                    if moved.result.as_ref().and_then(|r| json::flag(r.get("ok"))) != Some(true) {
                        let why = moved.error.as_deref().unwrap_or("refused");
                        core.note(format!("link: the quick window's tab not moved ({why}): opened at its address"));
                        core.tell(&p, "hostQuickClose", object(json!({ "quickId": q.id }))).await;
                    }
                }
                None => {
                    core.note(
                        "link: no main window of its profile yet: opened at its address, the quick window closed"
                            .into(),
                    );
                    core.tell(&p, "hostQuickClose", object(json!({ "quickId": q.id }))).await;
                }
            }
            core.show(&item, Some(&url), None, Some(w)).await;
            core.settle_hosting();
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_quick_window_opens_as_little_arc_does() {
        // (The MacBook's 1512×982 display, the menu bar 33 points: its visible area, Little Arc's rect on it.)
        let area = Rect::new(0.0, 33.0, 1512.0, 949.0);
        assert_eq!(quick_rect(area, 0), Rect::new(103.0, 53.0, 1185.0, 819.0));
        assert_eq!(quick_rect(area, 1), Rect::new(133.0, 78.0, 1185.0, 819.0), "the next a step right and down");
        // (A second display to the left of the main one: its own origin, the same share.)
        let left = quick_rect(Rect::new(-1920.0, 0.0, 1920.0, 1080.0), 0);
        assert_eq!(left, Rect::new(-1789.0, 23.0, 1505.0, 932.0), "{left:?}");
    }

    #[test]
    fn steps_start_again_before_one_would_leave_the_area() {
        let area = Rect::new(0.0, 33.0, 1512.0, 949.0);
        // (130 points of height to spare, 20 used by its place: 4 steps of 25 fit below it, the sixth is the first again.)
        assert_eq!(quick_rect(area, 4), Rect::new(223.0, 153.0, 1185.0, 819.0));
        assert_eq!(quick_rect(area, 5), quick_rect(area, 0));
        for n in 0..40 {
            let r = quick_rect(area, n);
            assert!(r.x + r.width <= area.x + area.width && r.y + r.height <= area.y + area.height, "{n}: {r:?}");
        }
    }

    #[test]
    fn a_copy_starting_again_is_waited_for_as_long_as_one_was_seen_to_take() {
        // (The real Mac, 2026-12-05 14:55: Safari 27.2 started the copy's background again as Margin became active, and
        // it linked again 4.1 s later; under a 3 s cap the link went to Margin's window, which took the person there.)
        let seen = 4.1;
        assert!(QUICK_RELINK_WAIT > seen, "{QUICK_RELINK_WAIT} s");
    }

    #[test]
    fn a_small_display_gets_at_least_the_least_never_past_its_area() {
        let r = quick_rect(Rect::new(0.0, 25.0, 500.0, 360.0), 0);
        assert_eq!((r.width, r.height), (420.0, 320.0), "{r:?}");
        let tiny = quick_rect(Rect::new(0.0, 0.0, 400.0, 300.0), 3);
        assert_eq!(tiny, Rect::new(0.0, 0.0, 400.0, 300.0), "the whole area, never past it: {tiny:?}");
        assert_eq!(quick_rect(Rect::ZERO, 0), Rect::ZERO);
    }
}
