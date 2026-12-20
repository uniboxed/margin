//! The page area moving (docs/CORE-REFACTOR.md step 3, part 7; HostedSession `pageRectChanged`, `placeAgain`,
//! `sidebarResizing`, `paneHostRects`), transliterated:
//!
//! - A drag of the sidebar's edge (or a split's divider) the one shown follows live: each frame's page area goes to
//!   the engine at once with the panes' and the card's rects in it (`Ports::follow`), read from the window's page in
//!   the core ([`Frame::Page`]): typed, no JSON, nothing allocated. Else one placing per burst (`placing`), the newest
//!   page area read when its turn comes; nothing placed mid-drag (held till it's let go).
//! - A placing never drops the item: a window that didn't leave full screen stays shown at its frame; one that left
//!   and didn't come back in is shown again once, `refitRetryAfter` later, behind the loader.

use serde_json::{Value, json};

use super::{Core, Field, host_id, layout};
use crate::geometry::Rect;
use crate::host::layout::Placement;
use crate::json;
use crate::page::Pace;
use crate::page::Page;
use crate::protocol::MAX_PANES;

/// The hosts of one frame kept on the stack: a split's panes and a card.
const ROOM: usize = MAX_PANES + 1;

/// Where a frame's page area and its split's panes are read from: the window's page in the core (Margin's own window:
/// its content and display now, as the window reads them), or the ports (a window with no page in the core).
pub enum Frame<'a> {
    /// `card`: where the page draws the preview card's page now (`HostedWindow.cardRect`), as the window reads it.
    Page {
        page: &'a Page,
        content: Rect,
        display: Option<Rect>,
        card: Option<Rect>,
    },
    Ports,
}

/// What a change of a window's page area did: nothing, a drag's frame followed, a placing queued (the caller ticks).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PageRect {
    Nothing,
    Followed,
    Queued,
}

impl PageRect {
    pub fn code(self) -> u8 {
        match self {
            PageRect::Nothing => 0,
            PageRect::Followed => 1,
            PageRect::Queued => 2,
        }
    }
}

/// A rect as the Mac's commands carry it (`[x, y, width, height]`).
pub(crate) fn rect_json(r: &Rect) -> Value {
    json!([r.x, r.y, r.width, r.height])
}

/// A placement as the Mac's commands carry it, with the caller's token for it (-1: none).
/// How long what was just placed in a window keeps the one placing queued behind it that would send the same from being
/// sent (seconds; `place_again`): the queue's own turn, a pick's show's end, never a later change back to it.
pub(crate) const PLACED_FOR: f64 = 2.0;

/// What a placing sends for page area `p` and `rects`, its token aside: two the same move nothing.
pub(crate) fn placed_key(p: &Placement, rects: &HostRects) -> Value {
    let mut v = json!({ "placement": placement_json(p, -1) });
    if !rects.is_empty() {
        v["rects"] = rects.rows();
    }
    v
}

pub(crate) fn placement_json(p: &Placement, token: i64) -> Value {
    let mut v = json!({ "page": rect_json(&p.page), "area": rect_json(&p.area), "display": rect_json(&p.display) });
    if token >= 0 {
        v["token"] = json!(token);
    }
    v
}

/// The hosts' rects of one frame, their ids copied into a buffer on the stack (a split's panes, [`MAX_PANES`] at most,
/// and a card), so
/// nothing of the session's state is borrowed while the engine is told and nothing is allocated (an id that doesn't
/// fit goes to the heap: never one of Margin's).
pub(crate) struct HostRects {
    text: [u8; 2048],
    used: usize,
    spans: [(usize, usize); ROOM],
    rects: [Rect; ROOM],
    n: usize,
    spill: Vec<(String, Rect)>,
}

impl Default for HostRects {
    fn default() -> Self {
        HostRects {
            text: [0; 2048],
            used: 0,
            spans: [(0, 0); ROOM],
            rects: [Rect::ZERO; ROOM],
            n: 0,
            spill: Vec::new(),
        }
    }
}

impl HostRects {
    /// A host's id given in parts (`safari:`, its profile, `#card`), copied in without making it.
    fn push_parts(&mut self, parts: &[&str], rect: Rect) {
        let len: usize = parts.iter().map(|p| p.len()).sum();
        if self.n < ROOM && self.used + len <= self.text.len() {
            let at = self.used;
            for p in parts {
                self.text[self.used..self.used + p.len()].copy_from_slice(p.as_bytes());
                self.used += p.len();
            }
            self.spans[self.n] = (at, len);
            self.rects[self.n] = rect;
            self.n += 1;
        } else {
            self.spill.push((parts.concat(), rect));
        }
    }

    fn has_parts(&self, parts: &[&str]) -> bool {
        let is = |h: &str| {
            let mut rest = h;
            for p in parts {
                match rest.strip_prefix(p) {
                    Some(r) => rest = r,
                    None => return false,
                }
            }
            rest.is_empty()
        };
        (0..self.n).any(|i| is(self.host(i))) || self.spill.iter().any(|(h, _)| is(h))
    }

    fn push(&mut self, host: &str, rect: Rect) {
        let b = host.as_bytes();
        if self.n < 5 && self.used + b.len() <= self.text.len() {
            self.text[self.used..self.used + b.len()].copy_from_slice(b);
            self.spans[self.n] = (self.used, b.len());
            self.rects[self.n] = rect;
            self.used += b.len();
            self.n += 1;
        } else {
            self.spill.push((host.to_string(), rect));
        }
    }

    fn host(&self, i: usize) -> &str {
        let (at, len) = self.spans[i];
        // (Copied from a str whole: always UTF-8.)
        std::str::from_utf8(&self.text[at..at + len]).unwrap_or("")
    }

    fn is_empty(&self) -> bool {
        self.n == 0 && self.spill.is_empty()
    }

    /// The rects as a list (each host's last: a dictionary's), handed to `f`.
    fn with<R>(&self, f: impl FnOnce(&[(&str, Rect)]) -> R) -> R {
        let mut list: [(&str, Rect); 5] = [("", Rect::ZERO); 5];
        for (i, slot) in list.iter_mut().enumerate().take(self.n) {
            *slot = (self.host(i), self.rects[i]);
        }
        if self.spill.is_empty() {
            return f(&list[..self.n]);
        }
        let mut all: Vec<(&str, Rect)> = list[..self.n].to_vec();
        all.extend(self.spill.iter().map(|(h, r)| (h.as_str(), *r)));
        f(&all)
    }

    /// Each host's rect as a dictionary keeps it (the last said).
    fn get(&self, host: &str) -> Option<Rect> {
        let spilled = self.spill.iter().rev().find(|(h, _)| h == host).map(|(_, r)| *r);
        spilled.or_else(|| (0..self.n).rev().find(|&i| self.host(i) == host).map(|i| self.rects[i]))
    }

    fn rows(&self) -> Value {
        self.with(|l| Value::Array(l.iter().map(|(h, r)| json!([h, r.x, r.y, r.width, r.height])).collect()))
    }
}

/// A theme switch gives the larger of the two page areas on each axis. Only a growing axis
/// needs extra room for Safari to draw under the moving card. Shrinking follows the real edge.
#[derive(Clone, Copy)]
pub(super) enum FollowSize {
    Fixed(f64, f64),
    Safari { grow_width_to: f64, grow_height_to: f64 },
}

impl FollowSize {
    fn safari(start: Rect, width: f64, height: f64) -> Option<Self> {
        let growing = |from: f64, to: f64| if to > from + 0.5 { to } else { 0.0 };
        let grow_width_to = growing(start.width, width);
        let grow_height_to = growing(start.height, height);
        (grow_width_to > 0.0 || grow_height_to > 0.0).then_some(Self::Safari { grow_width_to, grow_height_to })
    }
}

fn kept(p: Placement, keep: Option<FollowSize>, strip: f64) -> Placement {
    let (width, height) = match keep {
        None => return p,
        Some(FollowSize::Fixed(w, h)) => (w, h - strip),
        Some(FollowSize::Safari { grow_width_to, grow_height_to }) => {
            // The card's critically damped spring loses at most a third of its remaining distance
            // in 20 ms (response 0.32 s). Give WebKit that head start, including before motion
            // begins. Round outwards without passing the destination or undersizing the card.
            let ahead = |now: f64, end: f64| {
                if end <= now { now } else { (now + (end - now) / 3.0).ceil().min(end) }
            };
            (ahead(p.page.width, grow_width_to), ahead(p.page.height, grow_height_to))
        }
    };
    if height <= 0.0 {
        return p;
    }
    Placement { page: Rect { width, height, ..p.page }, ..p }
}

impl Frame<'_> {
    /// The covered strip below the page area's top (page/mod.rs `strip`); 0: none, or no page in the core.
    fn strip(&self) -> f64 {
        match self {
            Frame::Page { page, .. } => page.strip(),
            Frame::Ports => 0.0,
        }
    }

    fn placement(&self, c: &Core, w: i64) -> Option<Placement> {
        match self {
            Frame::Page { page, content, display, .. } => page.hosted_placement(*content, *display),
            Frame::Ports => c.ports.hosted_placement(w).map(|(p, _)| p),
        }
    }

    fn card_rect(&self, c: &Core, w: i64) -> Option<Rect> {
        match self {
            Frame::Page { card, .. } => *card,
            Frame::Ports => c.ports.card_rect(w),
        }
    }
}

impl Core {
    /// Each visible host's rect in `w`'s split as its page lays it out now (by its item's host), written into `out`:
    /// what a drag's frame and a change of the page area place them at. None: no split shown there, or the page's
    /// isn't it.
    fn pane_host_rects(&self, w: i64, frame: &Frame<'_>, out: &mut HostRects) {
        let has_split = self.read(|s| s.layouts.get(&w).is_some_and(|l| l.split.is_some()));
        if !has_split {
            return;
        }
        let fill = |split: &str, panes: &mut dyn Iterator<Item = (&str, Rect)>, out: &mut HostRects| {
            self.read(|s| {
                let Some(l) = s.layouts.get(&w) else { return };
                if l.split.as_deref() != Some(split) {
                    return;
                }
                for (item, rect) in panes {
                    if !l.has(item) {
                        continue;
                    }
                    if let Some(o) = s.open.get(item) {
                        out.push(&o.host, rect);
                    }
                }
            });
        };
        match frame {
            Frame::Page { page, content, .. } => {
                if let Some((split, mut panes)) = page.panes(*content) {
                    fill(split, &mut panes, out);
                }
            }
            Frame::Ports => {
                if let Some((split, panes)) = self.ports.pane_layout(w) {
                    fill(&split, &mut panes.iter().map(|(i, r)| (i.as_str(), *r)), out);
                }
            }
        }
    }

    /// The preview card's window at its <m-preview-page> as the page lays it out now (HostedPeek `cardHostRects`): the
    /// window's open card, once in place, at the window's card rect; a pane's rect for the same host kept (the
    /// panes' are merged first). Nothing allocated.
    fn card_host_rect(&self, w: i64, frame: &Frame<'_>, out: &mut HostRects) {
        let ready = self.read(|s| s.cards.values().find(|c| c.window == w && c.open).is_some_and(|c| c.ready));
        if !ready {
            return;
        }
        let Some(r) = frame.card_rect(self, w) else { return };
        self.read(|s| {
            let Some(c) = s.cards.values().find(|c| c.window == w && c.open) else { return };
            let parts = ["safari:", c.profile.as_str(), "#card"];
            if !out.has_parts(&parts) {
                out.push_parts(&parts, r);
            }
        });
    }

    /// A Margin window's page area changed (the sidebar's width, another theme, another display; a split's panes
    /// laid out again): taken once per run of changes, the newest placement when its turn comes; held while the
    /// sidebar's edge is dragged (one placing when it's over). A drag the one shown follows live: each page area of it
    /// to the engine at once, with a split's panes and the preview card at their rects in this frame.
    pub(crate) fn page_rect_changed(&self, w: i64, frame: &Frame<'_>) -> PageRect {
        // (A show waiting for this page's layout (a split's panes, the page area) looks again at once: `wait`.)
        self.exec.notify();
        let hosting = self.hosting();
        if self.following.get()
            && self.resizing.get() == Some(w)
            && hosting == Some(w)
            && let Some(p) = frame.placement(self, w)
        {
            let p = kept(p, self.keeping.get(), frame.strip());
            let mut rects = HostRects::default();
            self.pane_host_rects(w, frame, &mut rects);
            self.card_host_rect(w, frame, &mut rects);
            rects.with(|l| self.ports.follow(&p, l));
            return PageRect::Followed;
        }
        // (The engine's one shown read after the drag's hold: a read, the same answer either way.)
        if hosting != Some(w) || self.resizing.get() == Some(w) || self.placing.get() {
            return PageRect::Nothing;
        }
        if self.ports.engine_shown().is_none() {
            return PageRect::Nothing;
        }
        self.placing.set(true);
        let Some(c) = self.rc() else { return PageRect::Nothing };
        self.exec.enqueue(async move {
            c.placing.set(false);
            // (Asked before a drag began, its turn come during it: the drag's end places.)
            if c.resizing.get() == Some(w) {
                return;
            }
            c.place_again(w).await;
        });
        PageRect::Queued
    }

    /// What a split's layout in `w` just placed (its page area, each pane's rect as laid out now), kept so a placing
    /// queued behind it that would send the same is skipped (`place_again`).
    pub(crate) fn placed_now(&self, w: i64) {
        let Some((placement, _)) = self.ports.hosted_placement(w) else {
            self.placed.borrow_mut().remove(&w);
            return;
        };
        let mut rects = HostRects::default();
        self.pane_host_rects(w, &Frame::Ports, &mut rects);
        self.card_host_rect(w, &Frame::Ports, &mut rects);
        let now = self.ports.now();
        self.placed.borrow_mut().insert(w, (placed_key(&placement, &rects), now));
    }

    /// A pick's show over in `w` (screen.rs `after_pick`): a placing queued meanwhile (its page laid out again as the
    /// layout ended: a strip said, a pane's floor) placed now, before the pick's hold is let go, so the windows move
    /// under it, not after it; the queued one then finds it placed (`place_again`).
    pub(crate) async fn place_queued(&self, w: i64) {
        if self.placing.get() && self.hosting() == Some(w) && self.resizing.get() != Some(w) {
            self.place_again(w).await;
        }
    }

    /// The hosted window placed for the page area as it is now. Never at the cost of the item: the engine keeps a
    /// window that didn't leave full screen shown at the frame it had; one that left full screen and didn't come back
    /// in at the new size is hosted still, out of sight: shown again once, `refitRetryAfter` later, behind the loader;
    /// failing that too, the launcher, its item kept in the sidebar.
    pub(crate) async fn place_again(&self, w: i64) {
        if self.hosting() != Some(w) {
            return;
        }
        let Some(id) = self.ports.engine_shown() else { return };
        let Some((placement, token)) = self.ports.hosted_placement(w) else { return };
        // (A split shown: each pane's window at its `<m-pane>` as laid out now, its rects kept with the layout; the
        // preview card over it too, at its <m-preview-page>.)
        let mut rects = HostRects::default();
        self.pane_host_rects(w, &Frame::Ports, &mut rects);
        self.card_host_rect(w, &Frame::Ports, &mut rects);
        // (The same page area and rects as just placed there (a split's layout, a placing merged into a pick's hold):
        // nothing to move, never the windows placed again after the hold for nothing.)
        let key = placed_key(&placement, &rects);
        let now = self.ports.now();
        let just = self.placed.borrow_mut().remove(&w).is_some_and(|(k, at)| k == key && now - at < PLACED_FOR);
        if just {
            self.note("page area changed: as just placed: not placed again".to_string());
            return;
        }
        // (The card placed there: its rect kept, its own <m-preview-page> report then changes nothing.)
        if let Some(mut c) = self.open_card_in(w)
            && let Some(r) = rects.get(&format!("safari:{}#card", c.profile))
        {
            c.rect = Some(r);
            let p = c.profile.clone();
            self.set_card(&p, Some(c));
        }
        if !rects.is_empty() && self.has_layout(w) {
            self.edit(Field::Layouts, |s| {
                let open = &s.open;
                let Some(l) = s.layouts.get_mut(&w) else { return };
                let at = |item: &str| open.get(item).and_then(|o| rects.get(&o.host));
                if let Some(r) = at(&l.main) {
                    l.main_rect = Some(r);
                }
                for e in &mut l.extras {
                    if let Some(r) = at(&e.item) {
                        e.rect = r;
                    }
                }
            });
        }
        let mut args = json!({ "placement": placement_json(&placement, token) });
        if !rects.is_empty() {
            args["rects"] = rects.rows();
        }
        let placed = json::flag(self.engine("pageRectChanged", args).await.get("placed")) == Some(true);
        if placed {
            self.placed.borrow_mut().insert(w, (key, now));
        }
        self.ports.hosted_moved(w);
        let kept = !placed && self.ports.engine_shown().as_deref() == Some(id.as_str());
        let page = crate::geometry::cg::standard(&placement.page);
        let how = if placed {
            ""
        } else if kept {
            " (not fitted: shown at the frame it had)"
        } else {
            " (not fitted)"
        };
        self.note(format!("page area changed: {}×{}{how}", page.width as i64, page.height as i64));
        if placed || self.ports.engine_shown().is_some() || !self.ports.is_hosted(&id) {
            return;
        }
        let label = self.label(&id).unwrap_or_else(|| host_id::logged(&id));
        self.showing(w, Some(&label), Some(super::loading::icon_app(&id)), Pace::Usual);
        self.place_again_retry(w, &id).await;
        // (Its defer: the loader's words cleared, the hosting settled.)
        self.showing(w, None, None, Pace::Usual);
        self.settle_hosting();
    }

    async fn place_again_retry(&self, w: i64, id: &str) {
        let after = self.options.borrow().refit_retry_after;
        self.sleep(after).await;
        if self.hosting() != Some(w)
            || self.ports.engine_shown().is_some()
            || !self.ports.is_hosted(id)
            || self.requested_in(w).is_some()
        {
            return;
        }
        let result = self.engine("show", json!({ "host": id })).await;
        let logged = host_id::logged(id);
        match result.get("failed").and_then(Value::as_str) {
            Some(step) => {
                let why = result.get("why").and_then(Value::as_str).unwrap_or("");
                self.note(format!(
                    "{logged}: not shown again after its placing failed ({step}: {why}): hosted still, out of sight; its item is kept"
                ));
            }
            None => self.note(format!("{logged}: shown again after its placing failed")),
        }
    }

    /// A change of a Margin window's sidebar's width began (a drag of its edge: the page says so at the first change of
    /// the width), or is over (its last layout reported first). Begun: the page area's changes are held from now on
    /// (or followed live: the engine says whether); over: the hosted window placed once, at the page area as it is now.
    /// `keep` gives the maximum size of a moving theme card. A single Safari tile follows the
    /// card live with drawing room on growing axes. Other hosts keep the maximum until placement.
    pub(crate) fn sidebar_resizing(&self, w: i64, on: bool, divider: bool, keep: Option<(f64, f64)>) {
        if on {
            if self.resizing.get().is_some() {
                return;
            }
            self.resizing.set(Some(w));
            if self.hosting() != Some(w) {
                return;
            }
            let Some(shown) = self.ports.engine_shown() else { return };
            let following = self.ports.dragging(true);
            self.following.set(following);
            // (A split's panes follow too: the holes are their rects meanwhile, the engine says them each frame.)
            let fills = following && self.ports.shown_fills_page();
            let follows = fills || (following && self.read(|s| s.layouts.get(&w).is_some_and(|l| l.split.is_some())));
            self.ports.follows_page(w, follows);
            let (follow, visible) = self.ports.live_followers();
            self.note(layout::drag_line(divider, w, following, follow, visible));
            // Start under the old card, before the overlay's settle. A covered route needs
            // its first frame's strip. Ordinary drags never read a placement or send a frame here.
            if following && let Some((width, height)) = keep {
                self.keeping.set(Some(FollowSize::Fixed(width, height)));
                if self.ports.pane_band(w).is_some() {
                    return;
                }
                if fills
                    && visible == 1
                    && !divider
                    && shown.starts_with("safari:")
                    && let Some((start, _)) = self.ports.hosted_placement(w)
                {
                    let growth = FollowSize::safari(start.page, width, height);
                    self.keeping.set(growth);
                    if growth.is_some() {
                        self.ports.follow(&kept(start, growth, 0.0), &[]);
                    }
                } else {
                    self.page_rect_changed(w, &Frame::Ports);
                }
            }
            return;
        }
        if self.resizing.get() != Some(w) {
            return;
        }
        self.resizing.set(None);
        self.keeping.set(None);
        if self.following.get() {
            self.following.set(false);
            self.ports.dragging(false);
            self.ports.follows_page(w, false);
        }
        if self.hosting() != Some(w) || self.ports.engine_shown().is_none() {
            return;
        }
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move { c.place_again(w).await });
    }
}

#[cfg(test)]
mod kept_tests {
    use super::*;

    #[test]
    fn safari_grows_under_the_card_without_holding_a_shrinking_axis() {
        let start = Rect::new(280.0, 41.0, 1222.0, 933.0);
        assert!(FollowSize::safari(start, 1222.0, 933.0).is_none());
        let growth = FollowSize::safari(start, 1222.0, 945.0);
        let frame = |page| kept(Placement { page, ..Placement::ZERO }, growth, 0.0).page;
        assert_eq!(frame(start), Rect::new(280.0, 41.0, 1222.0, 937.0));
        assert_eq!(frame(Rect::new(295.0, 39.0, 1207.0, 939.0)), Rect::new(295.0, 39.0, 1207.0, 941.0));
        let end = Rect::new(310.0, 29.0, 1192.0, 945.0);
        assert_eq!(frame(end), end);
    }

    #[test]
    fn a_follow_with_a_size_kept_moves_its_window_only() {
        let p = Placement {
            page: Rect::new(280.0, 41.0, 1222.0, 933.0),
            area: Rect::new(0.0, 0.0, 1512.0, 982.0),
            display: Rect::ZERO,
        };
        assert_eq!(kept(p, None, 0.0), p, "none kept: the page area as it is");
        let k = kept(p, Some(FollowSize::Fixed(1263.0, 936.0)), 0.0);
        assert_eq!(k.page, Rect::new(280.0, 41.0, 1263.0, 936.0), "its top left the frame's, its size the one kept");
        assert_eq!((k.area, k.display), (p.area, p.display));
        // (A covered strip below the page area's top: the size kept is the whole page area's, the strip off it.)
        let s = Placement { page: Rect::new(280.0, 69.0, 1222.0, 905.0), ..p };
        assert_eq!(kept(s, Some(FollowSize::Fixed(1263.0, 936.0)), 28.0).page, Rect::new(280.0, 69.0, 1263.0, 908.0));
        assert_eq!(kept(s, Some(FollowSize::Fixed(1263.0, 20.0)), 28.0), s, "nothing left below the strip: as it is");
    }
}
