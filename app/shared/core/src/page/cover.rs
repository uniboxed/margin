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
//! - **But the page seen stays seen** (`fix/split-drop-smooth`, 2026-12-20): the one window hosted alone as the cover
//!   began, when the session says its pane `stays` (its page is the one shown there, kept in its own window as the
//!   split's: session/screen.rs `cover_list`), is never one of `old`: its hole stays open inside its own pane (by its
//!   item, never by where it lies most), from its frame as it is (the page area: the engine moves it to its pane's rect
//!   once the new pane's window is in, HostEngine `applyLayout`'s held relayout) until the engine says it in the new
//!   layout. Its pane's loader goes at once. So a row dropped beside the page seen never turns that page into a loader
//!   while the dropped one's window is made (the real Mac, 2026-12-20: 2.2–2.4 s); only the new pane has one.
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

/// One pane covered: its item (the page's pane id), its loader's name, the app whose icon it shows (a bundle id),
/// whether its loader stays until the cover ends, and whether it's shown there now, kept in its own window (`stays`:
/// module docs). A pane that stays names its host (`host`, the session's id for it) and, once Margin.app has looked it
/// up, that host's window (`window`): the window kept seen in that pane.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct CoverPane {
    pub item: String,
    pub label: String,
    pub app: Option<String>,
    pub hold: bool,
    pub stays: bool,
    pub host: Option<String>,
    pub window: Option<i64>,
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
                        stays: p.get("stays").and_then(Value::as_bool).unwrap_or(false),
                        host: p.get("host").and_then(Value::as_str).map(str::to_string),
                        window: p.get("window").and_then(Value::as_i64).filter(|n| *n > 0),
                    })
                })
                .collect(),
        )
    }

    /// The list as the session's port writes it (`read_list`'s).
    pub fn list_json(list: &[CoverPane]) -> String {
        Value::Array(
            list.iter()
                .map(|p| {
                    let mut o = serde_json::json!({ "item": p.item, "label": p.label, "app": p.app, "hold": p.hold, "stays": p.stays });
                    if let Some(h) = &p.host {
                        o["host"] = Value::from(h.as_str());
                    }
                    if let Some(w) = p.window {
                        o["window"] = Value::from(w);
                    }
                    o
                })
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
    /// The pages seen as it began, each kept in its own window: that window and its pane's item (module docs), until
    /// the engine says it in the new layout.
    pub(super) stays: Vec<(i64, String)>,
}

impl Cover {
    pub(super) fn new(panes: Vec<CoverPane>, old: Vec<i64>) -> Cover {
        let open = vec![false; panes.len()];
        Cover { panes, open, old, frames: Vec::new(), stays: Vec::new() }
    }

    /// The panes still loading: not let through yet, or held until the end.
    pub fn loading(&self) -> impl Iterator<Item = &CoverPane> {
        self.panes.iter().zip(&self.open).filter(|(p, open)| p.hold || !**open).map(|(p, _)| p)
    }

    pub(super) fn said(&mut self, window: i64) {
        self.old.retain(|w| *w != window);
        // (Said in the new layout: placed by where it lies, as any other.)
        self.stays.retain(|(w, _)| *w != window);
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
                let mut old: Vec<i64> = self.hosted.into_iter().chain(self.visible.iter().map(|v| v.window)).collect();
                let staying: Vec<&CoverPane> = panes.iter().filter(|p| p.stays).collect();
                let seen = |n: i64| {
                    Some(n) != self.closed && (self.hosted == Some(n) || self.visible.iter().any(|v| v.window == n))
                };
                // (Each pane said to stay with its window named, that window seen now: kept seen in that pane, at its
                // frame as it is: a split grown keeps the panes it had, only the new one loads. Else the page seen,
                // hosted alone, its one pane said to stay: as before, by the window hosted.)
                let mut stays: Vec<(i64, String)> = Vec::new();
                for p in &staying {
                    if let Some(n) = p.window.filter(|n| seen(*n) && !stays.iter().any(|(w, _)| w == n)) {
                        stays.push((n, p.item.clone()));
                    }
                }
                if stays.is_empty() {
                    if let (Some(n), true, [one]) = (self.hosted, self.visible.len() <= 1, staying.as_slice()) {
                        if self.visible.iter().all(|v| v.window == n) && Some(n) != self.closed {
                            stays.push((n, one.item.clone()));
                        }
                    }
                }
                let mut cover = Cover::new(panes, Vec::new());
                for (n, item) in stays {
                    old.retain(|w| *w != n);
                    let hosted = (self.hosted == Some(n)).then_some(self.hosted_frame).flatten();
                    let frame = hosted
                        .or(self.frames.iter().find(|(w, _)| *w == n).map(|(_, r)| *r))
                        .or(self.visible.iter().find(|v| v.window == n).map(|v| v.rect))
                        .or(self.page_rect);
                    if let Some(f) = frame {
                        cover.frames.push((n, f));
                    }
                    cover.stays.push((n, item));
                }
                cover.old = old;
                self.cover = Some(cover);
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
                    // (Said in the new layout: its hole as the engine said it, which lies in its own pane. Its window's
                    // frame can be wider (a cut pane's, docs/PEEK-SPLIT.md §4b) and lie mostly in the pane beside it: by
                    // that, a grown split's narrow pane lost its hole to its neighbour, a strip of ground beside it,
                    // 2026-12-20. A page seen kept in its window, not said yet: where its window is.)
                    let staying = cover.stays.iter().any(|(n, _)| *n == v.window);
                    let framed = self.frames.iter().find(|(w, _)| *w == v.window).map(|(_, r)| *r);
                    let f = if staying { framed.unwrap_or(v.rect) } else { v.rect };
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
                // (The page seen kept in its window: inside its own pane only, wherever it lies now.)
                let own = cover.stays.iter().find(|(n, _)| n == w).map(|(_, item)| item.as_str());
                for (i, cp) in cover.panes.iter().enumerate() {
                    if own.is_some_and(|item| item != cp.item) {
                        continue;
                    }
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
            CoverPane {
                item: "a".into(),
                label: "Notes".into(),
                app: Some("com.apple.Notes".into()),
                hold: false,
                stays: true,
                host: Some("app:com.apple.Notes".into()),
                window: Some(42),
            },
            CoverPane { item: "b".into(), label: "Page \"1\"".into(), app: None, hold: true, ..Default::default() },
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
