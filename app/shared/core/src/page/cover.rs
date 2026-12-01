//! A split's panes covered by their own loaders while its windows come (`fix/split-first-open-panes`, 2026-12-01;
//! the session's decision: session/screen.rs `PickHold::Panes`). Tirth: "When it first loads, it shows one loader with
//! no split view and then loads the split view." A split picked whose windows aren't all open yet showed the page
//! area's one loader ("Opening …") until every window was in; now its page draws the split at once, its frames and
//! dividers at their ratios, and each pane its own loader (its item's name and icon, the theme's look), and each pane's
//! window is let through as soon as it's in place, pane by pane.
//!
//! What the page core does while a split's panes are covered:
//!
//! - **The page card is `shown`** (hosting): never the page area's loader over the split, whatever slow step the engine
//!   says or show the session says (the panes' loaders say it). Not hosting (the launcher): as it was until hosting.
//! - **No window of the layout before is seen.** The windows hosted or visible when the cover began (`old`) have no
//!   hole until the engine says them again (hosted, or visible in the new layout: placed in it). A window closed by its
//!   row (`hosted_closed`) never.
//! - **A hole only inside a covered pane, only for a window said since.** Each window said hosted (with its frame) or
//!   visible since the cover began is let through only within the pane of the split it lies most in (its frame ∩ that
//!   pane's box ∩ the page area): never in a gap, never across two panes, never outside the page's panes (the page's
//!   layout not the split's yet: none at all, the ground opaque over the page area).
//! - **A pane's loader goes only once its hole is open** (`loading`): the ground's hole first, then the page told
//!   (`panesCover`, the panes still loading), so the window is never seen before it's there, nor the ground's colour
//!   where its loader was. A pane `hold`: kept until the cover ends (a Safari pane's window made now: its toolbar rests
//!   and its tab is shown after its layout, layouts.rs `revealHeld`).
//! - **Over** when the session says so (the pick's show over: `after_pick`), the holes then the visible hosts' as before.
//!
//! The loaders' look is the theme's (`m-pane[m-loading]`, its `<m-pane-loader>`), opaque: nothing behind a pane still
//! loading shows through it, the hole under it or not.

use serde_json::Value;

use super::{Ground, GroundHole, HolePlaced, Page, PaneHole, area, holes};
use crate::geometry::Rect;
use crate::passthrough::{Cg, Edges, Holes};

/// One pane covered: its item (the page's pane id), its loader's name, the app whose icon it shows (a bundle id), and
/// whether its loader stays until the cover ends.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct CoverPane {
    pub item: String,
    pub label: String,
    pub app: Option<String>,
    pub hold: bool,
}

impl CoverPane {
    /// The session's list (`[{ item, label, app, hold }]`), as its port says it; None: not such a list. An entry with
    /// no item is skipped.
    pub fn read_list(bytes: &[u8]) -> Option<Vec<CoverPane>> {
        let v: Value = serde_json::from_slice(bytes).ok()?;
        let list = v.as_array()?;
        Some(
            list.iter()
                .filter_map(|p| {
                    let item = p.get("item")?.as_str().filter(|s| !s.is_empty())?;
                    Some(CoverPane {
                        item: item.to_string(),
                        label: p.get("label").and_then(Value::as_str).unwrap_or_default().to_string(),
                        app: p.get("app").and_then(Value::as_str).map(str::to_string),
                        hold: p.get("hold").and_then(Value::as_bool).unwrap_or(false),
                    })
                })
                .collect(),
        )
    }

    /// The list as the session's port writes it (`read_list`'s).
    pub fn list_json(list: &[CoverPane]) -> String {
        Value::Array(
            list.iter()
                .map(|p| serde_json::json!({ "item": p.item, "label": p.label, "app": p.app, "hold": p.hold }))
                .collect(),
        )
        .to_string()
    }
}

/// The cover while it's on (module docs).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Cover {
    pub(super) panes: Vec<CoverPane>,
    /// Each pane's hole open at the last placing (by `panes`' index).
    pub(super) open: Vec<bool>,
    /// The windows hosted or visible as it began, not let through until said again.
    pub(super) old: Vec<i64>,
    /// The windows said hosted since, with their frames as read (the last one said hosted is the page's `hosted`).
    pub(super) frames: Vec<(i64, Rect)>,
}

impl Cover {
    pub(super) fn new(panes: Vec<CoverPane>, old: Vec<i64>) -> Cover {
        let open = vec![false; panes.len()];
        Cover { panes, open, old, frames: Vec::new() }
    }

    /// The panes still loading: not let through yet, or held until the end.
    pub fn loading(&self) -> impl Iterator<Item = &CoverPane> {
        self.panes.iter().zip(&self.open).filter(|(p, open)| p.hold || !**open).map(|(p, _)| p)
    }

    pub(super) fn said(&mut self, window: i64) {
        self.old.retain(|w| *w != window);
    }

    pub(super) fn frame(&mut self, window: i64, frame: Option<Rect>) {
        if self.old.contains(&window) {
            return;
        }
        self.frames.retain(|(w, _)| *w != window);
        if let Some(f) = frame {
            self.frames.push((window, f));
        }
    }

    /// The panes still loading, as its page is told them (`[{ item, label, bundleId }]`).
    pub fn loading_json(&self) -> String {
        let mut o = String::from("[");
        for (i, p) in self.loading().enumerate() {
            if i > 0 {
                o.push(',');
            }
            o.push_str("{\"item\":");
            super::hello::ns_string(&mut o, &p.item);
            o.push_str(",\"label\":");
            super::hello::ns_string(&mut o, &p.label);
            o.push_str(",\"bundleId\":");
            match &p.app {
                Some(a) => super::hello::ns_string(&mut o, a),
                None => o.push_str("null"),
            }
            o.push('}');
        }
        o.push(']');
        o
    }
}

impl Page {
    /// The session's panes cover for this window (`panes`: each pane covered; none: over). On, from off, or for other
    /// panes (another split picked meanwhile): the windows hosted or visible now are the layout before's, kept out of
    /// sight until said again, nothing said since kept. On again for the same panes (another pane of the same split
    /// picked, a word or a hold changed): the list replaced, what was said since kept. True: it changed (the page card
    /// settled again, the holes placed again, its page told).
    pub fn set_panes_cover(&mut self, panes: Vec<CoverPane>) -> bool {
        if panes.is_empty() {
            return self.cover.take().is_some();
        }
        let same_panes =
            |c: &Cover| c.panes.len() == panes.len() && c.panes.iter().zip(&panes).all(|(a, b)| a.item == b.item);
        match self.cover.as_mut() {
            Some(c) if c.panes == panes => false,
            Some(c) if same_panes(c) => {
                c.open = vec![false; panes.len()];
                c.panes = panes;
                true
            }
            _ => {
                let old: Vec<i64> = self.hosted.into_iter().chain(self.visible.iter().map(|v| v.window)).collect();
                self.cover = Some(Cover::new(panes, old));
                true
            }
        }
    }

    /// The cover on now (None: none).
    pub fn panes_cover(&self) -> Option<&Cover> {
        self.cover.as_ref()
    }

    /// The panes still loading as its page is told them (`{"type":"panesCover","panes":[…]}`; none: `[]`).
    pub fn panes_cover_message(&self) -> String {
        let list = self.cover.as_ref().map_or_else(|| "[]".to_string(), Cover::loading_json);
        super::push::envelope("panesCover", "panes", &list)
    }

    /// The holes while the cover is on (module docs): each window said since it began, within the covered pane it lies
    /// most in; the ground around them, the pointer's slot and the pane click tap's holes as several hosts'.
    pub(super) fn place_cover_holes(&mut self, content: Rect) -> HolePlaced {
        let Some(mut cover) = self.cover.take() else { return HolePlaced::default() };
        for o in cover.open.iter_mut() {
            *o = false;
        }
        self.list.clear();
        self.pane_holes.clear();
        let page = self.page_rect.filter(|_| self.hosting);
        let mut windows: Vec<(i64, Rect)> = Vec::new();
        if let (Some(page), Some(l)) = (page, self.layout.as_ref()) {
            let out = |w: i64| cover.old.contains(&w) || Some(w) == self.closed;
            for v in &self.visible {
                if !out(v.window) {
                    let f = self.frames.iter().find(|(w, _)| *w == v.window).map_or(v.rect, |(_, r)| *r);
                    windows.push((v.window, f));
                }
            }
            for (w, f) in &cover.frames {
                if !out(*w) && !windows.iter().any(|(x, _)| x == w) {
                    windows.push((*w, *f));
                }
            }
            for (w, f) in &windows {
                let mut best: Option<(usize, Rect, f64)> = None;
                for (i, cp) in cover.panes.iter().enumerate() {
                    let Some(p) = l.panes.iter().find(|p| p.item == cp.item) else { continue };
                    let pane = area::pane_rect(&p.rect, &content);
                    let Some(r) = Cg::intersection(f, &pane).and_then(|r| Cg::intersection(&r, &page)) else {
                        continue;
                    };
                    let a = r.width * r.height;
                    if r.width >= 1.0 && r.height >= 1.0 && best.is_none_or(|b| a > b.2) {
                        best = Some((i, r, a));
                    }
                }
                if let Some((i, r, _)) = best {
                    cover.open[i] = true;
                    self.list.push((r, self.pane_holes.len()));
                    self.pane_holes.push(PaneHole { rect: r, window: *w, card: false });
                }
            }
        }
        self.cover = Some(cover);
        self.holes.clear();
        self.holes.extend(self.list.iter().map(|(r, _)| *r));
        self.hole = self.list.last().map(|(r, _)| *r);
        let mut ground = Ground::None;
        self.ground_holes.clear();
        if let (false, Some(page)) = (self.list.is_empty(), page) {
            let c = Cg::standard(&content);
            let radii = self.layout.as_ref().map_or(&[][..], |l| &l.radii[..]);
            for (r, _) in &self.list {
                self.ground_holes.push(GroundHole {
                    rect: Cg::offset(r, -c.min_x(), -c.min_y()),
                    radii: holes::hole_radii(r, &page, radii),
                    has_radii: true,
                });
            }
            ground = Ground::Several;
        }
        self.rects.clear();
        self.rects.extend(self.list.iter().map(|(r, _)| *r));
        let insets = self.layout.as_ref().map(area::insets);
        let placed = self.pointer.place(content, insets, &self.hits, self.capture_all, Holes::Several(&self.rects));
        if self.pointer.slot().is_none() {
            self.pane_holes.clear();
        }
        HolePlaced { ground, fill: self.ground, placed }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_sessions_list_read_and_written() {
        let list = vec![
            CoverPane { item: "a".into(), label: "Notes".into(), app: Some("com.apple.Notes".into()), hold: false },
            CoverPane { item: "b".into(), label: "Page \"1\"".into(), app: None, hold: true },
        ];
        assert_eq!(CoverPane::read_list(CoverPane::list_json(&list).as_bytes()), Some(list.clone()));
        assert_eq!(CoverPane::read_list(b"[]"), Some(vec![]));
        assert_eq!(CoverPane::read_list(br#"[{"label":"x"},{"item":""}]"#), Some(vec![]), "no item: skipped");
        assert_eq!(CoverPane::read_list(b"{}"), None);
        assert_eq!(CoverPane::read_list(b"nope"), None);
        let mut c = Cover::new(list, vec![7]);
        assert_eq!(
            c.loading_json(),
            r#"[{"item":"a","label":"Notes","bundleId":"com.apple.Notes"},{"item":"b","label":"Page \"1\"","bundleId":null}]"#
        );
        c.open = vec![true, true];
        assert_eq!(c.loading().map(|p| p.item.as_str()).collect::<Vec<_>>(), ["b"], "held: kept until the end");
        // An old window's frame isn't kept until it's said again.
        c.frame(7, Some(Rect::new(0.0, 0.0, 1.0, 1.0)));
        assert!(c.frames.is_empty());
        c.said(7);
        c.frame(7, Some(Rect::new(0.0, 0.0, 1.0, 1.0)));
        c.frame(7, Some(Rect::new(0.0, 0.0, 2.0, 2.0)));
        assert_eq!(c.frames, vec![(7, Rect::new(0.0, 0.0, 2.0, 2.0))]);
        c.frame(7, None);
        assert!(c.frames.is_empty());
    }
}
