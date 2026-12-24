//! The holes in Margin's ground (MarginWindowController's `holeRadii`, `subtract`, `groundHoles`, docs/CORE-REFACTOR.md
//! step 3 part 11), with CGRect's edges (passthrough.rs `Cg`): where the hosted windows show through, each hole's
//! corners rounded only where they meet the page card's, and the ground's cut-outs for holes that may overlap.

use crate::geometry::{Rect, cg};
use crate::passthrough::{Cg, Edges};

/// A hole's corners (top-left, top-right, bottom-right, bottom-left): the page card's radius where the hole's corner is
/// within 2 pt of the card's, else square (`holeRadii`; the one host's hole the same).
pub fn hole_radii(r: &Rect, page: &Rect, radii: &[f64]) -> [f64; 4] {
    let (p, m) = (Cg::standard(page), Cg::standard(r));
    let corners = [(p.min_x(), p.min_y()), (p.max_x(), p.min_y()), (p.max_x(), p.max_y()), (p.min_x(), p.max_y())];
    let mine = [(m.min_x(), m.min_y()), (m.max_x(), m.min_y()), (m.max_x(), m.max_y()), (m.min_x(), m.max_y())];
    let mut out = [0.0; 4];
    for i in 0..4 {
        if (corners[i].0 - mine[i].0).abs() <= 2.0 && (corners[i].1 - mine[i].1).abs() <= 2.0 && i < radii.len() {
            out[i] = radii[i];
        }
    }
    out
}

/// A hosted window's own rounded corners on its hole (`window_corners`): each corner still square in `out` (not one of the
/// page card's) takes the window's radius where the hole's corner is the window's own (within half a point: the hole
/// is the window's bounds there, not cut by the page area's edge). A corner a full-screen window has none (0).
pub fn window_corners(out: &mut [f64; 4], hole: &Rect, window: &Rect, corners: &[f64; 4]) {
    let (h, w) = (Cg::standard(hole), Cg::standard(window));
    let mine = [(h.min_x(), h.min_y()), (h.max_x(), h.min_y()), (h.max_x(), h.max_y()), (h.min_x(), h.max_y())];
    let its = [(w.min_x(), w.min_y()), (w.max_x(), w.min_y()), (w.max_x(), w.max_y()), (w.min_x(), w.max_y())];
    for i in 0..4 {
        if out[i] == 0.0 && (mine[i].0 - its[i].0).abs() <= 0.5 && (mine[i].1 - its[i].1).abs() <= 0.5 {
            out[i] = corners[i];
        }
    }
}

/// A hole's corners that lie inside `over` made square: what's over it there is open too.
pub fn under(corners: &mut [f64; 4], hole: &Rect, over: &Rect) {
    let (h, o) = (Cg::standard(hole), Cg::standard(over));
    let at = [(h.min_x(), h.min_y()), (h.max_x(), h.min_y()), (h.max_x(), h.max_y()), (h.min_x(), h.max_y())];
    for (corner, (x, y)) in corners.iter_mut().zip(at) {
        if x > o.min_x() && x < o.max_x() && y > o.min_y() && y < o.max_y() {
            *corner = 0.0;
        }
    }
}

/// `r` less `cut` (`subtract`): the parts above, below, left and right of what they share, each kept only if it's more
/// than half a point both ways; `r` itself when they share nothing with a size. Added to `out`.
pub fn subtract(r: &Rect, cut: &Rect, out: &mut Vec<Rect>) {
    let Some(i) = Cg::intersection(r, cut).filter(|i| i.width > 0.0 && i.height > 0.0) else {
        out.push(*r);
        return;
    };
    let s = Cg::standard(r);
    for p in [
        Rect::new(s.min_x(), s.min_y(), s.width, i.min_y() - s.min_y()),
        Rect::new(s.min_x(), i.max_y(), s.width, s.max_y() - i.max_y()),
        Rect::new(s.min_x(), i.min_y(), i.min_x() - s.min_x(), i.height),
        Rect::new(i.max_x(), i.min_y(), s.max_x() - i.max_x(), i.height),
    ] {
        let q = Cg::standard(&p);
        if q.width > 0.5 && q.height > 0.5 {
            out.push(p);
        }
    }
}

/// One piece of the ground's cut-outs (`groundHoles`): its rect, the hole it's of (its index in the list), and whether
/// it's that hole whole (it keeps its corners then; a piece of one is square).
#[derive(Clone, Copy, Debug, PartialEq)]
#[repr(C)]
pub struct Piece {
    pub rect: Rect,
    pub from: usize,
    pub whole: bool,
}

/// `groundHoles`: the cut-outs for holes that may overlap (a card over panes): each one less the ones before it, so the
/// even-odd fill never fills an overlap. Into `out` (cleared first); `scratch` a buffer of the caller's, reused.
pub fn ground_holes(list: &[Rect], out: &mut Vec<Piece>, scratch: &mut [Vec<Rect>; 2]) {
    out.clear();
    for (k, h) in list.iter().enumerate() {
        let [pieces, next] = scratch;
        pieces.clear();
        pieces.push(*h);
        for b in &list[..k] {
            next.clear();
            for p in pieces.iter() {
                subtract(p, b, next);
            }
            std::mem::swap(pieces, next);
        }
        out.extend(pieces.iter().map(|p| Piece { rect: *p, from: k, whole: cg::same(p, h) }));
    }
}

/// A hole less its window's own caption buttons (`cutButtons`, docs/windows/HOST-CAPTION-RESEARCH.md): Margin covers
/// them, its ground drawn over them as a notch. Into `out` (cleared first) the pieces the window shows through, never
/// overlapping, each with its corners (top-left, top-right, bottom-right, bottom-left): up to three, left of the buttons
/// at the hole's full height, below them at their width, right of them at the hole's full height. The buttons count only
/// where they touch the hole's top edge (within 2 pt) and share some of it with a size; else the hole whole, its corners
/// `hole_radii`'s. Corners: a piece's corner that is the hole's own keeps the hole's; the notch's convex corners follow
/// the hole's top corner on the buttons' side (rounded only if it is: a square window gets a square notch); every corner
/// inside the shape (the notch's inner ones, where two pieces meet) square.
pub fn cut_buttons(hole: &Rect, buttons: Option<&Rect>, page: &Rect, radii: &[f64], out: &mut Vec<super::GroundHole>) {
    out.clear();
    let [tl, tr, br, bl] = hole_radii(hole, page, radii);
    let h = Cg::standard(hole);
    let cut = buttons
        .and_then(|b| Cg::intersection(b, hole))
        .map(|b| Cg::standard(&b))
        .filter(|b| b.width > 0.5 && b.height > 0.5 && b.height < h.height - 0.5)
        .filter(|b| (b.min_y() - h.min_y()).abs() <= 2.0);
    let Some(b) = cut else {
        out.push(super::GroundHole { rect: *hole, radii: [tl, tr, br, bl], has_radii: true });
        return;
    };
    // The notch's convex corners: the hole's top corner on the buttons' side.
    let n = if b.min_x() + b.width / 2.0 >= h.min_x() + h.width / 2.0 { tr } else { tl };
    let (left, right) = (b.min_x() - h.min_x() > 0.5, h.max_x() - b.max_x() > 0.5);
    let mut piece = |rect: Rect, radii: [f64; 4]| out.push(super::GroundHole { rect, radii, has_radii: true });
    if left {
        piece(Rect::new(h.min_x(), h.min_y(), b.min_x() - h.min_x(), h.height), [tl, n, 0.0, bl]);
    }
    piece(
        Rect::new(b.min_x(), b.max_y(), b.width, h.max_y() - b.max_y()),
        [
            if left { 0.0 } else { n },
            if right { 0.0 } else { n },
            if right { 0.0 } else { br },
            if left { 0.0 } else { bl },
        ],
    );
    if right {
        piece(Rect::new(b.max_x(), h.min_y(), h.max_x() - b.max_x(), h.height), [n, tr, br, 0.0]);
    }
}

#[cfg(test)]
mod tests {
    use super::super::GroundHole;
    use super::*;

    fn cut(hole: Rect, buttons: Option<Rect>, page: Rect, radii: &[f64]) -> Vec<(Rect, [f64; 4])> {
        let mut out = Vec::new();
        cut_buttons(&hole, buttons.as_ref(), &page, radii, &mut out);
        assert!(out.iter().all(|g: &GroundHole| g.has_radii));
        out.iter().map(|g| (g.rect, g.radii)).collect()
    }

    #[test]
    fn a_windows_own_corners_where_the_holes_are_its() {
        let window = Rect::new(459.0, 231.0, 857.0, 553.0);
        let mut out = [0.0; 4];
        window_corners(&mut out, &window, &window, &[16.0, 16.0, 11.0, 11.0]);
        assert_eq!(out, [16.0, 16.0, 11.0, 11.0]);
        // Cut by the page area's right edge: those corners aren't the window's.
        let mut out = [0.0; 4];
        window_corners(&mut out, &Rect::new(459.0, 231.0, 700.0, 553.0), &window, &[16.0; 4]);
        assert_eq!(out, [16.0, 0.0, 0.0, 16.0]);
        // The card's corner already there stays.
        let mut out = [10.0, 0.0, 0.0, 0.0];
        window_corners(&mut out, &window, &window, &[16.0; 4]);
        assert_eq!(out, [10.0, 16.0, 16.0, 16.0]);
    }

    #[test]
    fn a_hole_less_its_windows_caption_buttons() {
        let page = Rect::new(840.0, 144.0, 2430.0, 1842.0);
        let r = [30.0; 4];
        // None, or none inside it, or not touching its top edge: the hole whole, with the card's corners.
        assert_eq!(cut(page, None, page, &r), vec![(page, r)]);
        assert_eq!(cut(page, Some(Rect::new(0.0, 0.0, 100.0, 50.0)), page, &r), vec![(page, r)]);
        assert_eq!(cut(page, Some(Rect::new(2800.0, 400.0, 416.0, 86.0)), page, &r), vec![(page, r)], "below its top");
        // The buttons at the top right (Paint, Notepad, Calculator): left of them and below them; the notch's convex
        // corners the card's (the hole's top-right is), its inner corner and the seam square.
        let buttons = Rect::new(2854.0, 144.0, 416.0, 86.0);
        assert_eq!(
            cut(page, Some(buttons), page, &r),
            vec![
                (Rect::new(840.0, 144.0, 2014.0, 1842.0), [30.0, 30.0, 0.0, 30.0]),
                (Rect::new(2854.0, 230.0, 416.0, 1756.0), [0.0, 30.0, 30.0, 0.0]),
            ]
        );
        // A right-to-left app (the buttons at the top left): below them and right of them.
        let rtl = Rect::new(840.0, 144.0, 416.0, 86.0);
        assert_eq!(
            cut(page, Some(rtl), page, &r),
            vec![
                (Rect::new(840.0, 230.0, 416.0, 1756.0), [30.0, 0.0, 0.0, 30.0]),
                (Rect::new(1256.0, 144.0, 2014.0, 1842.0), [30.0, 30.0, 30.0, 0.0]),
            ]
        );
        // Short of the right edge (a window clipped, something after them): three pieces, never overlapping.
        let mid = Rect::new(2600.0, 144.0, 416.0, 86.0);
        let three = cut(page, Some(mid), page, &r);
        assert_eq!(
            three,
            vec![
                (Rect::new(840.0, 144.0, 1760.0, 1842.0), [30.0, 30.0, 0.0, 30.0]),
                (Rect::new(2600.0, 230.0, 416.0, 1756.0), [0.0, 0.0, 0.0, 0.0]),
                (Rect::new(3016.0, 144.0, 254.0, 1842.0), [30.0, 30.0, 30.0, 0.0]),
            ]
        );
        for (i, a) in three.iter().enumerate() {
            for b in &three[i + 1..] {
                assert!(Cg::intersection(&a.0, &b.0).is_none_or(|x| x.width * x.height < 0.01), "{a:?} over {b:?}");
            }
        }
        // Over the hole's whole width: the part below them, its top corners the notch's.
        let wide = Rect::new(800.0, 144.0, 2600.0, 86.0);
        assert_eq!(
            cut(page, Some(wide), page, &r),
            vec![(Rect::new(840.0, 230.0, 2430.0, 1756.0), [30.0, 30.0, 30.0, 30.0])]
        );
    }

    #[test]
    fn a_square_window_gets_a_square_notch() {
        // Character Map, centred in the page area away from the card's corners: its hole square, so its notch too.
        let page = Rect::new(840.0, 144.0, 2430.0, 1842.0);
        let charmap = Rect::new(1340.0, 425.0, 1431.0, 1280.0);
        let buttons = Rect::new(2555.0, 425.0, 216.0, 84.0);
        let out = cut(charmap, Some(buttons), page, &[30.0; 4]);
        assert_eq!(out.len(), 2);
        assert!(out.iter().all(|(_, r)| *r == [0.0; 4]), "{out:?}");
    }

    fn pieces(list: &[Rect]) -> Vec<Piece> {
        let mut out = Vec::new();
        ground_holes(list, &mut out, &mut [Vec::new(), Vec::new()]);
        out
    }

    #[test]
    fn subtract_and_cut_outs() {
        let r = Rect::new(0.0, 0.0, 100.0, 100.0);
        let mut out = Vec::new();
        subtract(&r, &Rect::new(25.0, 25.0, 50.0, 50.0), &mut out);
        assert_eq!(
            out,
            vec![
                Rect::new(0.0, 0.0, 100.0, 25.0),
                Rect::new(0.0, 75.0, 100.0, 25.0),
                Rect::new(0.0, 25.0, 25.0, 50.0),
                Rect::new(75.0, 25.0, 25.0, 50.0)
            ]
        );
        out.clear();
        subtract(&r, &Rect::new(100.0, 0.0, 10.0, 10.0), &mut out);
        assert_eq!(out, vec![r], "touching: shares nothing with a size, kept whole");
        out.clear();
        subtract(&r, &Rect::new(50.0, 50.0, 0.0, 10.0), &mut out);
        assert_eq!(out, vec![r], "a zero-size cut: kept whole");
        out.clear();
        subtract(&r, &Rect::new(-10.0, -10.0, 200.0, 200.0), &mut out);
        assert!(out.is_empty(), "covered: nothing left");
        out.clear();
        subtract(&r, &Rect::new(0.0, 0.0, 100.0, 99.6), &mut out);
        assert!(out.is_empty(), "a sliver under half a point dropped");
        // (A card over two panes: each pane whole, the card in pieces around them.)
        let (left, right, card) =
            (Rect::new(0.0, 0.0, 50.0, 100.0), Rect::new(50.0, 0.0, 50.0, 100.0), Rect::new(10.0, 10.0, 80.0, 80.0));
        let p = pieces(&[left, right, card]);
        assert_eq!(p[0], Piece { rect: left, from: 0, whole: true });
        assert_eq!(p[1], Piece { rect: right, from: 1, whole: true });
        assert!(p[2..].iter().all(|q| q.from == 2 && !q.whole));
        assert!(pieces(&[card, left]).iter().any(|q| q.from == 1 && !q.whole));
    }

    #[test]
    fn a_corner_under_a_card_is_square() {
        let (pane, card) = (Rect::new(0.0, 0.0, 100.0, 100.0), Rect::new(50.0, 50.0, 100.0, 100.0));
        let mut corners = [8.0; 4];
        under(&mut corners, &pane, &card);
        assert_eq!(corners, [8.0, 8.0, 0.0, 8.0]);
        under(&mut corners, &card, &card);
        assert_eq!(corners, [8.0, 8.0, 0.0, 8.0], "one at its edge stays round");
    }

    #[test]
    fn corners_only_where_they_meet_the_cards() {
        let page = Rect::new(248.0, 8.0, 1256.0, 966.0);
        let radii = [10.0, 11.0, 12.0, 13.0];
        assert_eq!(hole_radii(&page, &page, &radii), radii);
        assert_eq!(hole_radii(&Rect::new(249.5, 9.0, 1254.0, 964.0), &page, &radii), radii, "within 2 pt: the card's");
        assert_eq!(hole_radii(&Rect::new(251.0, 8.0, 600.0, 966.0), &page, &radii), [0.0, 0.0, 0.0, 0.0]);
        assert_eq!(hole_radii(&Rect::new(248.0, 8.0, 600.0, 966.0), &page, &radii), [10.0, 0.0, 0.0, 13.0]);
        assert_eq!(hole_radii(&page, &page, &radii[..2]), [10.0, 11.0, 0.0, 0.0], "past the layout's radii: square");
    }
}
