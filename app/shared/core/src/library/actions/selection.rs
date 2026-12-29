//! One window-local selection, one library edit. IDs are the durable item and pin IDs,
//! never a browser tab number that might have been reused since the menu opened.
use super::*;
use std::collections::HashSet;

struct Row<'a> {
    pin: Option<&'a Pin>,
    item: Option<&'a Item>,
}

pub(super) fn apply(s: &LibState, action: &str, cx: &mut Cx) -> Done {
    let (Some(space), Some(input)) = (cx.str("sourceSpace"), cx.get("selection").and_then(Value::as_array)) else {
        return refuse("no selection");
    };
    if input.is_empty() || window_space(s, cx.win().as_deref()) != Some(space) {
        return refuse("selection changed");
    }
    let mut items = HashSet::new();
    let mut pins = HashSet::new();
    let mut rows = Vec::new();
    for value in input {
        let pin = if let Some(id) = value.get("pinId") {
            let Some(id) = id.as_str() else { return refuse("invalid pin") };
            let Some(p) = s.pins.iter().find(|p| *p.id == *id && *p.space_id == *space) else {
                return refuse("no such pin");
            };
            if !pins.insert(id) {
                return refuse("duplicate pin");
            }
            Some(&**p)
        } else {
            None
        };
        let item = if let Some(id) = value.get("tabId") {
            let Some(k) = id.as_str().and_then(|id| s.kept.get(id)) else { return refuse("no such tab") };
            if *k.space_id != *space || !items.insert(&*k.id) || splits::split_for_item(s, &k.id).is_some() {
                return refuse("selection changed");
            }
            if let Some(p) = pin {
                if pin_item(s, p).is_none_or(|bound| bound.id != k.id) {
                    return refuse("pin changed");
                }
            } else if bound_elsewhere(s, k, space, None, None) {
                return refuse("tab is no longer loose");
            }
            Some(&**k)
        } else if pin.is_some() {
            None
        } else {
            return refuse("invalid selection");
        };
        rows.push(Row { pin, item });
    }
    let all_tabs = items.len() == rows.len();
    let mut next = s.clone();
    match action {
        "closeTab" | "unloadTab" if all_tabs => {
            // No intermediate show of another item that is about to go away.
            let survivor =
                kept::front_item_of(s.kept.values().filter(|k| !items.contains(&*k.id)), space, None, cx.compare)
                    .map(|k| &*k.id);
            for k in rows.iter().filter_map(|r| r.item) {
                if action == "closeTab" {
                    next = close_item(&next, k, survivor, cx)?.0;
                } else {
                    let mut request = item_request("unloadTab", cx.window_id(), k);
                    request["next"] = json!(survivor);
                    cx.push(request);
                }
            }
        }
        "createSplit" if all_tabs => {
            let ids: Vec<_> = rows.iter().filter_map(|r| r.item.map(|k| &*k.id)).collect();
            return split_of_items(s, &ids, Some(space), cx.str("focus"), cx);
        }
        "moveTab" if pins.is_empty() => {
            let anchor = beside(s, space, &items, cx)?;
            let ordered: Vec<_> = rows.iter().filter_map(|r| r.item).collect();
            next = kept::move_block(s, &ordered, &items, space, Some(anchor));
        }
        // Pins and tabs together, dropped between two tabs: all tabs there, in the order they had.
        "unpin" if pins.len() < rows.len() && cx.get("keep") == Some(&Value::Bool(true)) => {
            beside(s, space, &items, cx)?;
            let mut ids: Vec<Str> = Vec::new();
            for row in &rows {
                if let Some(p) = row.pin {
                    let (after, tab) = unpinned(&next, p, cx)?;
                    next = after;
                    ids.extend(tab);
                } else if let Some(k) = row.item {
                    ids.push(k.id.clone());
                }
            }
            next = dropped_beside(&next, &ids, cx);
        }
        "unpin" if pins.len() == rows.len() => {
            // (The last first: one that isn't open is kept at the top of the list, so they stay in their order.)
            let mut ids: Vec<Str> = Vec::new();
            for p in rows.iter().rev().filter_map(|r| r.pin) {
                let (after, tab) = unpinned(&next, p, cx)?;
                next = after;
                ids.extend(tab);
            }
            ids.reverse();
            next = dropped_beside(&next, &ids, cx);
        }
        // (Pins to its pinned area, tabs to its tabs.)
        "moveTabToSpace" | "moveToSpace" => {
            let Some(dest) = given_space(s, cx.get("spaceId")).filter(|d| *d != space) else {
                return refuse("no such destination");
            };
            for p in rows.iter().filter_map(|r| r.pin) {
                next = entry_to_space(&next, &order::Entry::pin(&p.id), dest);
            }
            let loose: Vec<_> = rows.iter().filter(|r| r.pin.is_none()).filter_map(|r| r.item).collect();
            if !loose.is_empty() {
                next = kept::move_block(&next, &loose, &loose.iter().map(|k| &*k.id).collect(), dest, None);
            }
            next = after_leaving(s, next, cx);
        }
        // (One the Favorites can't take, there already or no room, stays where it is.)
        "addFavorite" => {
            let mut taken = false;
            for row in &rows {
                let (after, id) = favorite_made(&next, row.item.filter(|_| row.pin.is_none()), row.pin, cx)?;
                next = after;
                taken |= !id.is_null();
            }
            if !taken {
                return refuse("no favorite made");
            }
        }
        "pinTab" | "movePin" | "createFolder" => {
            let mut folder = cx.str("folderId");
            let mut before = cx.str("beforeId");
            let created;
            if action == "createFolder" {
                // Stay beside the first pin if all selected pins share a parent.
                let first =
                    rows[0].pin.filter(|p| rows.iter().all(|r| r.pin.is_some_and(|q| q.folder_id == p.folder_id)));
                let parent = first
                    .and_then(|p| p.folder_id.as_deref())
                    .filter(|id| order::folder_depth(s, Some(id), space) + 1 < super::super::model::MAX_FOLDER_DEPTH);
                let position = first.filter(|p| p.folder_id.as_deref() == parent).map(|p| &*p.id);
                created = cx.ids.other("f");
                next = order::create_folder(s, &created, space, cx.arg("name"), &[], parent, Arg::from(position));
                if next.same(s) {
                    return refuse("cannot create folder");
                }
                folder = Some(&created);
                before = None;
            } else if folder.is_some_and(|id| order::folder_in(s, id, space).is_none())
                || before.is_some_and(|id| {
                    pins.contains(id) || !order::pin_order(s, space, folder).iter().any(|e| *e.id == *id)
                })
            {
                return refuse("invalid pin destination");
            }
            for row in rows {
                if let Some(p) = row.pin {
                    next = order::move_pin(&next, Arg::Str(&p.id), Arg::from(folder), Arg::from(before));
                } else if let Some(k) = row.item {
                    let id = cx.ids.other("p");
                    let added = pin_of_item(&next, k, &id, Arg::from(folder), Arg::from(before));
                    if added.same(&next) {
                        return refuse("already pinned");
                    }
                    next = added;
                }
            }
            if action == "createFolder" {
                return Ok((next, json!(folder)));
            }
        }
        _ => return refuse("unsupported selection"),
    }
    Ok((next, Value::Bool(true)))
}

/// The tab a selection is dropped beside, and on which side: a loose one of the space that isn't in it.
fn beside<'a>(s: &'a LibState, space: &str, items: &HashSet<&str>, cx: &Cx) -> Result<(&'a Item, Side), Fail> {
    let Some(k) = cx.str("nextTo").and_then(|id| s.kept.get(id)) else { return refuse("no such tab") };
    // (Beside a split: its one row, whichever pane is named.)
    let k = row_items(s, k).first().copied().unwrap_or(k);
    if *k.space_id != *space || items.contains(&*k.id) || bound_elsewhere(s, k, space, None, None) {
        return refuse("invalid drop");
    }
    side_of(cx).map_or_else(|| refuse("invalid side"), |side| Ok((k, side)))
}
