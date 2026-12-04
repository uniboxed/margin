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
//! - Found: its new id kept (and as one Margin made, `made`), said. Not found: left as it was, said; never guessed.
//!   (A window holding only a blank page is one: its next show is refused as before, and Margin's next start finds it.)

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use super::hosting::HostTarget;
use super::route::plain;
use super::state::role_name;
use super::{Core, Field, object, swift_int};
use crate::hosted_browser::Role;

/// How many renames are kept (`window_renames`).
const RENAMES_KEPT: usize = 32;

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
        let picks = match_windows(&wants, &free);
        let mut moved = BTreeMap::new();
        for (role, old) in &stale {
            let name = role_name(*role);
            let Some(&new) = picks.get(role) else {
                self.note(format!(
                    "Safari window of {p}'s {name}: its id {old} gone (its copy started again), not found among its copy's windows: left as it was"
                ));
                continue;
            };
            self.edit(Field::SafariWindows, |s| s.safari_windows.insert((p.to_string(), *role), new));
            self.edit(Field::Made, |s| {
                if s.made.remove(old) {
                    s.made.insert(new);
                }
            });
            self.note(format!(
                "Safari window of {p}'s {name}: its id {old} gone (its copy started again), found again as {new} by its pages"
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
        moved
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
        self.exec.spawn(async move {
            c.relearn_safari_windows(&p).await;
        });
    }
}
