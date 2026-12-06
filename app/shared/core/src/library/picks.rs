//! The items the library's actions pick, one copy (docs/CORE-REFACTOR.md: rules in the core, the page mechanism): the
//! item a space shows when the window switches to it (`setSpace`), the one shown after an item closes (`closeTab`), the
//! one an item is split with (`addToSplit` with no `nextTo`), and a split's next pane (`splitNext`). The actions call
//! these; the state a Margin window draws says their answers ahead (`picks`, with the split's limits: [`text`]), so the
//! page draws a click at once with the core's answer, never its own guess of it (app/shared/ui/picks.ts).

use std::fmt::Write as _;
use std::rc::Rc;

use super::js::{self, LocaleCompare};
use super::model::favorites::{favorite_scope_of, scope_of};
use super::model::{bound_elsewhere, kept, splits};
use super::snapshot::write_str;
use super::state::{Item, LibState, MAX_SPLIT_PANES, Str};
use crate::session::layout::PANE_LEAST;

/// LT:285 `setSpace`'s item: the space's item used last (front-item.ts `frontItemOf`); none for a space with none.
pub fn space_front<'s>(s: &'s LibState, space_id: &str, compare: &dyn LocaleCompare) -> Option<&'s Rc<Item>> {
    kept::front_item_of(s.kept.values(), space_id, None, compare)
}

/// LT:691 `addToSplit`'s partner when no `nextTo` is given: its space's item used last but itself.
pub fn split_partner<'s>(s: &'s LibState, k: &Item, compare: &dyn LocaleCompare) -> Option<&'s Rc<Item>> {
    kept::front_item_of(s.kept.values(), &k.space_id, Some(&k.id), compare)
}

/// LT:414 `closeTab`'s next: its split's next pane when it's a pane with one, else [`after_leave`].
pub fn after_close<'s>(s: &'s LibState, k: &Item, compare: &dyn LocaleCompare) -> Option<&'s Rc<Item>> {
    split_next(s, &k.id).and_then(|id| s.kept.get(&id)).or_else(|| after_leave(s, k, compare))
}

/// The item shown once `k` leaves the page area (closed, or `unloadTab`): its space's item used last but itself (a
/// pin's or favorite's too), but none, the space's empty page, once no other row is left in the space's tab list
/// ([`is_tab_row`]): closing a space's last tab never brings up a pinned tab or favorite in its place.
pub fn after_leave<'s>(s: &'s LibState, k: &Item, compare: &dyn LocaleCompare) -> Option<&'s Rc<Item>> {
    let rows_left = s.kept.values().any(|o| *o.id != *k.id && *o.space_id == *k.space_id && is_tab_row(s, o));
    if rows_left { split_partner(s, k, compare) } else { None }
}

/// Whether item `k` is a row of its space's tab list, as shared/view.ts `sidebar` draws it (its `tabs`): not a new-tab
/// page, not bound to a pin of its space or a favorite, and, bound to neither, not at the address of one of the
/// space's pins or of a favorite the space can show (the sidebar shows it as that pin or favorite). Which favorites a
/// space shows is the favorites setting's, which the state doesn't hold: those of either scope it can have count.
pub fn is_tab_row(s: &LibState, k: &Item) -> bool {
    if is_placeholder_page(&k.url) || bound_elsewhere(s, k, &k.space_id, None, None) {
        return false;
    }
    let named = |v: &Option<Str>| v.as_deref().is_some_and(|x| !x.is_empty());
    if named(&k.pinned_by) || named(&k.favorite_id) {
        return true;
    }
    let key = js::normalize_url(&k.url);
    if s.pins.iter().any(|p| *p.space_id == *k.space_id && js::normalize_url(&p.url) == key) {
        return false;
    }
    let own = favorite_scope_of(s, Some(&k.space_id), true);
    !s.favorites.iter().any(|f| {
        let scope = scope_of(f);
        (scope == "global" || scope == own) && js::normalize_url(&f.url) == key
    })
}

/// shared/view.ts `isPlaceholderPage`: a browser's new-tab page or the extension's launcher (`LAUNCHER_PAGE`: its
/// query and a `#launcher` fragment allowed), not its Settings (`#settings`).
pub fn is_placeholder_page(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    let (rest, fragment) = match lower.split_once('#') {
        Some((r, f)) => (r, Some(f)),
        None => (lower.as_str(), None),
    };
    if !matches!(fragment, None | Some("launcher")) {
        return false;
    }
    let page = rest.split_once('?').map_or(rest, |(p, _)| p);
    if page == "chrome://newtab" || page == "chrome://newtab/" {
        return true;
    }
    // `[a-z-]+-extension://[^/]+/newtab/newtab.html`
    let Some((scheme, after)) = page.split_once("://") else { return false };
    let Some(name) = scheme.strip_suffix("-extension") else { return false };
    let scheme_ok = !name.is_empty() && name.bytes().all(|b| b.is_ascii_lowercase() || b == b'-');
    let Some((host, path)) = after.split_once('/') else { return false };
    scheme_ok && !host.is_empty() && path == "newtab/newtab.html"
}

/// LT:275 `splitNext(s, id)`: the item shown after `id` closes when it's a split's pane: the split's next pane (after
/// it, else before it); none when it's no pane or none is left.
pub fn split_next(s: &LibState, id: &str) -> Option<Str> {
    let group = splits::split_for_item(s, id)?;
    let i = group.panes.iter().position(|x| **x == *id)?;
    let rest: Vec<&Str> = group.panes.iter().filter(|x| ***x != *id && s.kept.contains_key(x)).collect();
    // (`rest[Math.min(i, rest.length - 1)]`: none when `rest` is empty.)
    rest.get(i.min(rest.len().checked_sub(1)?)).map(|x| (*x).clone())
}

/// What a Margin window's state says of them (its keys `picks` and `splitLimits`, no braces around): each space's item
/// a switch shows (`spaces`), each item's next after its close (`afterClose`) and the one it's split with
/// (`splitWith`), those with none left out; a pane's least size (the session's `PANE_LEAST`) and a split's most panes.
/// Each space's two items used last are found once: the comparison is a total preorder and the first of equals is
/// kept, so the item used last but `k` is the space's first unless `k` is it, then its second (the tests check it
/// against [`split_partner`] itself). Linear in the items for each space.
pub fn text(s: &LibState, compare: &dyn LocaleCompare) -> String {
    type Two<'a> = (&'a str, Option<&'a Rc<Item>>, Option<&'a Rc<Item>>);
    let fronts: Vec<Two<'_>> = s
        .spaces
        .iter()
        .map(|sp| {
            let first = space_front(s, &sp.id, compare);
            let second = first.and_then(|f| kept::front_item_of(s.kept.values(), &sp.id, Some(&f.id), compare));
            (&*sp.id, first, second)
        })
        .collect();
    let partner = |k: &Item| -> Option<&Rc<Item>> {
        match fronts.iter().find(|(sp, ..)| **sp == *k.space_id) {
            Some((_, Some(first), second)) => {
                if first.id == k.id {
                    *second
                } else {
                    Some(*first)
                }
            }
            Some((_, None, _)) => None,
            // (A space the state doesn't list: as the action finds it.)
            None => split_partner(s, k, compare),
        }
    };
    let mut out = String::with_capacity(128 + 40 * (s.spaces.len() + 2 * s.kept.len()));
    out.push_str("\"picks\":{\"spaces\":{");
    let mut first = true;
    for (sp, front, _) in &fronts {
        if let Some(front) = front {
            entry(&mut out, &mut first, sp, &front.id);
        }
    }
    // Each space's tab-list rows ([`is_tab_row`]): how many, and the first, so whether one but `k` is left is known
    // at once ([`after_leave`]).
    let mut rows: std::collections::HashMap<&str, (usize, &str)> = std::collections::HashMap::new();
    for k in s.kept.values().filter(|k| is_tab_row(s, k)) {
        rows.entry(&*k.space_id).and_modify(|(n, _)| *n += 1).or_insert((1, &*k.id));
    }
    let rows_left = |k: &Item| rows.get(&*k.space_id).is_some_and(|&(n, one)| n > 1 || one != &*k.id);
    out.push_str("},\"afterClose\":{");
    first = true;
    for k in s.kept.values() {
        let next = split_next(s, &k.id).and_then(|id| s.kept.get(&id)).or_else(|| partner(k).filter(|_| rows_left(k)));
        if let Some(next) = next {
            entry(&mut out, &mut first, &k.id, &next.id);
        }
    }
    out.push_str("},\"splitWith\":{");
    first = true;
    for k in s.kept.values() {
        if let Some(with) = partner(k) {
            entry(&mut out, &mut first, &k.id, &with.id);
        }
    }
    let _ = write!(
        out,
        "}}}},\"splitLimits\":{{\"paneLeast\":{{\"width\":{},\"height\":{}}},\"maxPanes\":{}}}",
        PANE_LEAST.width, PANE_LEAST.height, MAX_SPLIT_PANES
    );
    out
}

fn entry(out: &mut String, first: &mut bool, key: &str, value: &str) {
    if !*first {
        out.push(',');
    }
    *first = false;
    write_str(out, key);
    out.push(':');
    write_str(out, value);
}

#[cfg(test)]
#[path = "picks_tests.rs"]
mod tests;
