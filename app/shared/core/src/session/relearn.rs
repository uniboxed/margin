//! Safari's windows found again after a copy's background started again (issue #124). Safari gives every window a new
//! id then, so the ids Margin keeps of its windows (`safari_windows`: each profile's main window, its split's panes,
//! its card) name windows that no longer exist: each tab show was refused (`Window not found`) and the page area
//! showed whatever page Safari had in front, until Margin started again.
//!
//! The rule, both platforms':
//! - Asked of the copy (`hostWindows`: every window and the addresses of its tabs) when its profile links again
//!   (`Input::Linked`), and when a show's window isn't found (requests.rs, layouts.rs: the show asked once more, in the
//!   window found).
//! - Only a window whose id the copy no longer has is looked for. It's the window whose tabs hold the most of the pages
//!   Margin shows in it (its items' addresses, the card's page), and only if no other window holds as many, it holds
//!   one at least, and no other of Margin's windows is found there too. Blank pages tell nothing.
//! - By elimination, when its pages can't tell (`by_elimination`): the one stale window of Margin's left unmatched is the
//!   one window of the copy's left unclaimed, only when every window the copy lists is one of Margin's (as many as
//!   Margin has of that profile, fewer than the copy's cap) and the engine still hosts that role's window (so it's
//!   still among them). Each of the copy's windows is then one of Margin's, so that last one can be no other's: never a
//!   guess. (The real screen, 2026-12-20: a split's main window, its page gone to another while the copy started
//!   again, found by no page; its id kept stale, every visit from it dropped (visits.rs: not a window of Margin's), so
//!   its items' addresses never caught up and it was never found again, each new tab refused for hours.)
//! - By its place, when neither can tell (`Ports::safari_window_at`): the one window of the copy's at the window
//!   server's bounds of the window the engine hosts for that role, unclaimed, no other hosted window there (the real
//!   Mac, 2026-12-20 17:40:41: a split's pane whose page was in another window of that Safari too, found by no page and
//!   not by elimination, its pane "Couldn't open" at every show).
//! - Found: its new id kept (and as one Margin made, `made`), said. Not found: left as it was, said, and kept as lost
//!   (`window_lost`): a show refused there makes the profile a new main window (requests.rs `show_web`).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use super::card::CARD_TAG;
use super::hosting::HostTarget;
use super::route::plain;
use super::state::role_name;
use super::{Core, Field, Object, object, swift_int};
use crate::browsers;
use crate::hosted_browser::Role;

/// How many renames are kept (`window_renames`).
const RENAMES_KEPT: usize = 32;

/// How many windows a copy lists at most (extension/background/hosted.ts `WINDOWS_LISTED`): a list as long may have
/// left some out, so it's never taken as every window.
const WINDOWS_LISTED: usize = 50;

/// Whether a copy's error says the window asked for isn't one its browser has (Safari's words, Chrome's).
pub(crate) fn window_not_found(error: &str) -> bool {
    error.contains("Window not found") || error.contains("No window with id")
}

/// Each of Margin's windows that went stale, matched to one of the copy's windows by the pages in it: `wants` (each
/// stale window's role and the plain addresses of its pages), `windows` (the copy's windows not Margin's already, with
/// the plain addresses of their tabs). A role is matched only to the window holding the most of its pages, more than
/// any other and one at least, and only if no other role is matched there too.
pub(crate) fn match_windows(
    wants: &[(Role, BTreeSet<String>)],
    windows: &[(i64, BTreeSet<String>)],
) -> BTreeMap<Role, i64> {
    let mut picks: BTreeMap<Role, i64> = BTreeMap::new();
    for (role, pages) in wants {
        let mut scores: Vec<(usize, i64)> =
            windows.iter().map(|(id, urls)| (pages.intersection(urls).count(), *id)).filter(|(n, _)| *n > 0).collect();
        scores.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
        match scores.as_slice() {
            [(_, id)] => {
                picks.insert(*role, *id);
            }
            [(best, id), (next, _), ..] if best > next => {
                picks.insert(*role, *id);
            }
            _ => {}
        }
    }
    // (Two of Margin's windows found in the same one: neither.)
    let mut seen: BTreeMap<i64, usize> = BTreeMap::new();
    for id in picks.values() {
        *seen.entry(*id).or_default() += 1;
    }
    picks.retain(|_, id| seen.get(id) == Some(&1));
    picks
}

/// The last of Margin's stale windows matched by elimination (the module's rule), after `match_windows`: `wants`' one
/// role left unmatched, when it's one of `allowed` (the copy's list whole, its window still hosted), to `windows`' one
/// window left unclaimed. None: more or fewer than one of either left.
pub(crate) fn by_elimination(
    wants: &[(Role, BTreeSet<String>)],
    windows: &[(i64, BTreeSet<String>)],
    picks: &BTreeMap<Role, i64>,
    allowed: &BTreeSet<Role>,
) -> Option<(Role, i64)> {
    let roles: Vec<Role> = wants.iter().map(|(r, _)| *r).filter(|r| !picks.contains_key(r)).collect();
    let claimed: BTreeSet<i64> = picks.values().copied().collect();
    let left: Vec<i64> = windows.iter().map(|(id, _)| *id).filter(|id| !claimed.contains(id)).collect();
    match (roles.as_slice(), left.as_slice()) {
        ([role], [id]) if allowed.contains(role) => Some((*role, *id)),
        _ => None,
    }
}

/// The last word on what plays in each window (its id) a copy spoke of before Margin found it again, with its browser.
pub(super) type Early = BTreeMap<i64, (String, Object)>;

/// An address as compared: its fragment and last slash left out (`route::plain`), blank pages none.
fn page(u: &str) -> Option<String> {
    let p = plain(u.trim());
    (!p.is_empty() && !p.eq_ignore_ascii_case("about:blank")).then_some(p)
}

impl Core {
    /// Profile `p`'s windows found again (the module's rule): what changed, each old id with its new one (none: nothing
    /// was stale, or nothing found, or the copy didn't answer).
    pub(crate) async fn relearn_safari_windows(&self, p: &str) -> BTreeMap<i64, i64> {
        let stored: Vec<(Role, i64)> =
            self.read(|s| s.safari_windows.iter().filter(|((q, _), _)| q == p).map(|((_, r), id)| (*r, *id)).collect());
        if stored.is_empty() {
            return BTreeMap::new();
        }
        let answer = self.ask_held(p, "hostWindows", object(json!({})), || true).await;
        let Some(result) = answer.result else {
            let why = answer.error.as_deref().unwrap_or("no answer");
            self.note(format!("Safari windows of {p}: not listed by its copy ({why}): its windows not looked for"));
            return BTreeMap::new();
        };
        let listed: Vec<(i64, BTreeSet<String>)> = result
            .get("windows")
            .and_then(Value::as_array)
            .map(|l| {
                l.iter()
                    .filter_map(|w| {
                        let id = swift_int(w.get("windowId"))?;
                        let urls = w
                            .get("urls")
                            .and_then(Value::as_array)
                            .map(|u| u.iter().filter_map(Value::as_str).filter_map(page).collect())
                            .unwrap_or_default();
                        Some((id, urls))
                    })
                    .collect()
            })
            .unwrap_or_default();
        let listed_n = listed.len();
        let live: BTreeSet<i64> = listed.iter().map(|(id, _)| *id).collect();
        let stale: Vec<(Role, i64)> = stored.iter().filter(|(_, id)| !live.contains(id)).copied().collect();
        if stale.is_empty() {
            return BTreeMap::new();
        }
        // (Margin's windows still there, and the items' own windows: never another's.)
        let mut taken: BTreeSet<i64> = stored.iter().map(|(_, id)| *id).filter(|id| live.contains(id)).collect();
        taken.extend(
            self.read(|s| s.item_windows.values().filter(|(q, _)| q == p).map(|(_, id)| *id).collect::<Vec<_>>()),
        );
        let free: Vec<(i64, BTreeSet<String>)> = listed.into_iter().filter(|(id, _)| !taken.contains(id)).collect();
        let wants: Vec<(Role, BTreeSet<String>)> = stale
            .iter()
            .map(|(role, _)| {
                let host = HostTarget::Safari(p.to_string(), *role).id();
                let items: Vec<String> =
                    self.read(|s| s.open.iter().filter(|(_, o)| o.host == host).map(|(i, _)| i.clone()).collect());
                let mut pages: BTreeSet<String> =
                    items.iter().filter_map(|i| self.item_url(i)).filter_map(|u| page(&u)).collect();
                if *role == Role::Card
                    && let Some(u) = self.card_url(p).and_then(|u| page(&u))
                {
                    pages.insert(u);
                }
                (*role, pages)
            })
            .collect();
        let mut picks = match_windows(&wants, &free);
        // (Every window the copy lists one of Margin's: as many as Margin has of the profile, the copy's cap not reached.)
        let items_of_p = self.read(|s| s.item_windows.values().filter(|(q, _)| q == p).count());
        let whole = listed_n < WINDOWS_LISTED && listed_n == stored.len() + items_of_p;
        let allowed: BTreeSet<Role> = if whole {
            stale
                .iter()
                .map(|(r, _)| *r)
                .filter(|r| self.ports.is_hosted(&HostTarget::Safari(p.to_string(), *r).id()))
                .collect()
        } else {
            BTreeSet::new()
        };
        let eliminated = by_elimination(&wants, &free, &picks, &allowed);
        if let Some((role, id)) = eliminated {
            picks.insert(role, id);
        }
        // (By its place, what neither could tell: the one of the copy's windows unclaimed at the bounds of the window the
        // engine hosts for that role, the platform's read (`safari_window_at`).)
        let mut placed: BTreeSet<Role> = BTreeSet::new();
        for (role, _) in &stale {
            if picks.contains_key(role) {
                continue;
            }
            let host = HostTarget::Safari(p.to_string(), *role).id();
            let Some(id) = self.ports.safari_window_at(p, &host) else { continue };
            let unclaimed = free.iter().any(|(w, _)| *w == id) && !picks.values().any(|w| *w == id);
            if unclaimed {
                picks.insert(*role, id);
                placed.insert(*role);
            }
        }
        let mut moved = BTreeMap::new();
        for (role, old) in &stale {
            let name = role_name(*role);
            let Some(&new) = picks.get(role) else {
                self.note(format!(
                    "Safari window of {p}'s {name}: its id {old} gone (its copy started again), not found among its copy's windows: left as it was"
                ));
                self.windows_lost.borrow_mut().insert((p.to_string(), *old));
                continue;
            };
            self.windows_lost.borrow_mut().remove(&(p.to_string(), *old));
            self.edit(Field::SafariWindows, |s| s.safari_windows.insert((p.to_string(), *role), new));
            self.edit(Field::Made, |s| {
                if s.made.remove(old) {
                    s.made.insert(new);
                }
            });
            let how = if eliminated == Some((*role, new)) {
                "by elimination (every other window of its copy's Margin's)"
            } else if placed.contains(role) {
                "by its place (where the window it hosts is)"
            } else {
                "by its pages"
            };
            self.note(format!(
                "Safari window of {p}'s {name}: its id {old} gone (its copy started again), found again as {new} {how}"
            ));
            moved.insert(*old, new);
            let mut renames = self.window_renames.borrow_mut();
            renames.insert((p.to_string(), *old), new);
            // (A few kept: one asked with an id from before them is rare, each a window's own renames.)
            while renames.len() > RENAMES_KEPT {
                let first = renames.keys().next().cloned();
                if let Some(k) = first {
                    renames.remove(&k);
                }
            }
        }
        // (What played in each before: its copy remembers nothing of it, and its pages say again what plays, one maybe
        // before its window was found.)
        for (_, old) in &stale {
            self.copy_window_gone(p, *old);
        }
        for new in moved.values() {
            let early = self.media_early.borrow_mut().get_mut(p).and_then(|m| m.remove(new));
            if let Some((browser, msg)) = early {
                self.copy_media(&browser, p, Some(*new), &msg);
            }
        }
        moved
    }

    /// Whether profile `p`'s window `window` went stale and wasn't found again by its copy's last list (`relearn_safari_windows`).
    pub(crate) fn window_lost(&self, p: &str, window: i64) -> bool {
        self.windows_lost.borrow().contains(&(p.to_string(), window))
    }

    /// The id a Safari window of profile `p` has now, for one a request was made with (`window`): the same when it
    /// wasn't found again under another (relearn.rs), else the last it was found as.
    pub(crate) fn window_now(&self, p: &str, window: i64) -> i64 {
        let renames = self.window_renames.borrow();
        let mut id = window;
        for _ in 0..RENAMES_KEPT {
            match renames.get(&(p.to_string(), id)) {
                Some(&next) if next != id => id = next,
                _ => break,
            }
        }
        id
    }

    /// The same, after profile `p`'s copy linked again, in the session's background (a show refused meanwhile asks it
    /// too, and finds it done).
    pub(crate) fn relearn_soon(&self, p: &str) {
        let has = self.read(|s| s.safari_windows.keys().any(|(q, _)| q == p));
        if !has {
            return;
        }
        let Some(c) = self.rc() else { return };
        let p = p.to_string();
        self.media_early.borrow_mut().insert(p.clone(), Default::default());
        self.exec.spawn(async move {
            c.relearn_safari_windows(&p).await;
            c.media_early.borrow_mut().remove(&p);
            c.retag_safari_items(&p).await;
        });
    }

    /// Profile `p`'s items' tabs tagged again by its copy (`hostTags`, background/hosted.ts `retag`), once its windows
    /// are looked for after a new link: a copy whose background started again has lost its tags (memory only, every tab
    /// with a new id), so a page an item's tab went to was never said (its row and address stayed on the page before,
    /// the real screen 2026-12-19), its pin's links stopped opening the card, and its next show made the page again in a
    /// new tab. Each of Margin's windows of `p` said with its items (`open` there) and the one it shows (the item a
    /// Margin window or a layout shows there: one only, else none). The copy's answer: each tab id kept, and a page the
    /// item shown went to meanwhile taken as a visit would be (visits.rs: its row and address, history).
    pub(crate) async fn retag_safari_items(&self, p: &str) {
        let stored: Vec<(Role, i64)> =
            self.read(|s| s.safari_windows.iter().filter(|((q, _), _)| q == p).map(|((_, r), id)| (*r, *id)).collect());
        if stored.is_empty() {
            return;
        }
        let in_front: Vec<String> = self.read(|s| {
            let mut v: Vec<String> = s.shown.values().cloned().collect();
            for l in s.layouts.values() {
                v.push(l.main.clone());
                v.extend(l.extras.iter().map(|e| e.item.clone()));
            }
            v
        });
        let mut windows = Vec::new();
        let mut fronts: BTreeMap<String, (String, i64)> = BTreeMap::new();
        for (role, id) in &stored {
            if *role == Role::Card {
                let url = self.card_url(p).unwrap_or_default();
                windows.push(json!({ "windowId": id, "role": "card", "front": CARD_TAG,
                    "items": [{ "itemId": CARD_TAG, "url": url }] }));
                continue;
            }
            let host = HostTarget::Safari(p.to_string(), *role).id();
            let items: Vec<String> =
                self.read(|s| s.open.iter().filter(|(_, o)| o.host == host).map(|(i, _)| i.clone()).collect());
            let shown: BTreeSet<&String> = items.iter().filter(|i| in_front.contains(i)).collect();
            let front = (shown.len() == 1).then(|| shown.into_iter().next().cloned()).flatten();
            if let Some(f) = &front {
                fronts.insert(f.clone(), (self.item_url(f).unwrap_or_default(), *id));
            }
            let list: Vec<Value> = items
                .iter()
                .map(|i| {
                    json!({ "itemId": i, "url": self.item_url(i).unwrap_or_default(),
                        "pinned": self.pinned_or_favorite(i) })
                })
                .collect();
            let role = if *role == Role::Main { "main" } else { "pane" };
            windows.push(json!({ "windowId": id, "role": role, "front": front, "items": list }));
        }
        let answer = self.ask_held(p, "hostTags", object(json!({ "windows": windows })), || true).await;
        let Some(result) = answer.result else {
            let why = answer.error.as_deref().unwrap_or("no answer");
            self.note(format!("Safari tabs of {p}: not tagged again by its copy ({why})"));
            return;
        };
        let tags = result.get("tags").and_then(Value::as_array).cloned().unwrap_or_default();
        let mut found = 0;
        for t in &tags {
            let (Some(item), Some(tab)) = (t.get("itemId").and_then(Value::as_str), swift_int(t.get("tabId"))) else {
                continue;
            };
            if item == CARD_TAG || self.open_item(item).is_none_or(|o| o.profile.as_deref() != Some(p)) {
                continue;
            }
            found += 1;
            self.tab_known(item, tab);
            // (The page the item shown went to while its copy couldn't say it: taken as its visit would have been.)
            let url = t.get("url").and_then(Value::as_str).unwrap_or("");
            let Some((was, window)) = fronts.get(item) else { continue };
            if t.get("status").and_then(Value::as_str) != Some("complete")
                || page(url).is_none()
                || page(url) == page(was)
            {
                continue;
            }
            self.note(format!("Safari tab of {item}: went to another page while its copy started again: taken"));
            let title = t.get("title").and_then(Value::as_str).unwrap_or("");
            let msg = object(json!({ "itemId": item, "tabId": tab, "url": url, "title": title, "load": true }));
            self.visit(browsers::DEFAULT, p, Some(*window), &msg);
        }
        if found > 0 {
            self.note(format!("Safari tabs of {p}: {found} tagged again by its copy"));
        }
    }
}
