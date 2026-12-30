//! The items the library's actions pick, one copy (docs/CORE-REFACTOR.md: rules in the core, the page mechanism): the
//! item a space shows when the window switches to it (`setSpace`), the one shown after an item closes (`closeTab`), the
//! one an item is split with (`addToSplit` with no `nextTo`), and a split's next pane (`splitNext`). The actions call
//! these; the state a Margin window draws says their answers ahead (`picks`, with the split's limits: [`text`]), so the
//! page draws a click at once with the core's answer, never its own guess of it (app/shared/ui/picks.ts).

use std::collections::HashSet;
use std::rc::Rc;

use super::actions::loose_items;
use super::js::LocaleCompare;
use super::model::{kept, splits};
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

/// LT:414 `closeTab`'s next: its split's next pane when it's a pane with one, else its space's item used last but
/// itself.
pub fn after_close<'s>(s: &'s LibState, k: &Item, compare: &dyn LocaleCompare) -> Option<&'s Rc<Item>> {
    split_next(s, &k.id).and_then(|id| s.kept.get(&id)).or_else(|| split_partner(s, k, compare))
}

/// `clearToday`'s next: the item used last of those that stay in the space (a pin's or favorite's, open as it was).
pub fn after_clear<'s>(s: &'s LibState, space_id: &str, compare: &dyn LocaleCompare) -> Option<&'s Rc<Item>> {
    let going: HashSet<&str> = loose_items(s, space_id, false).iter().map(|k| &*k.id).collect();
    kept::front_item_of(s.kept.values().filter(|k| !going.contains(&*k.id)), space_id, None, compare)
}

/// The item shown once a whole split closes (its `panes`, the one in front first): its space's item used last but its
/// panes (a pin's or Favorite's too, as after any close); none for a space with no other item.
pub fn after_split_close<'s>(s: &'s LibState, panes: &[Rc<Item>], compare: &dyn LocaleCompare) -> Option<&'s Rc<Item>> {
    let first = panes.first()?;
    let pane = |o: &Item| panes.iter().any(|p| p.id == o.id);
    kept::front_item_of(s.kept.values().filter(|o| !pane(o)), &first.space_id, None, compare)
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
/// a switch shows (`spaces`) and the one shown once its tabs are cleared (`afterClear`), each item's next after its close (`afterClose`) and the one it's split with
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
    out.push_str("},\"afterClear\":{");
    first = true;
    for sp in s.spaces.iter() {
        if let Some(next) = after_clear(s, &sp.id, compare) {
            entry(&mut out, &mut first, &sp.id, &next.id);
        }
    }
    out.push_str("},\"afterClose\":{");
    first = true;
    for k in s.kept.values() {
        if let Some(next) = split_next(s, &k.id).and_then(|id| s.kept.get(&id)).or_else(|| partner(k)) {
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
    out.push_str("}},");
    out.push_str(&split_limits_text());
    out
}

/// The key `splitLimits`, for a state of its own too (session/private_window.rs).
pub(crate) fn split_limits_text() -> String {
    format!(
        "\"splitLimits\":{{\"paneLeast\":{{\"width\":{},\"height\":{}}},\"maxPanes\":{}}}",
        PANE_LEAST.width, PANE_LEAST.height, MAX_SPLIT_PANES
    )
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
