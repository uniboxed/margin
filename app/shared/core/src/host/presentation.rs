//! Independent presentations, initially observing native app handoffs.
//! The shell proves OS identity, membership, geometry and prompt state. This
//! coordinator only orders those observations. It never asks the OS to move a
//! window. A ticket is scoped to this coordinator, never persisted.
use std::collections::BTreeMap;

/// A window lifetime issued here, and a pane local to that window.
#[derive(Debug, Copy, Clone, PartialEq, Eq)]
#[repr(C)]
pub struct Destination {
    pub lifetime: u64,
    pub pane: u32,
}

/// A specific native document of a verified launch. Neither a PID nor a
/// window number on its own identifies a guest. Invalidate on destruction.
#[derive(Debug, Copy, Clone, PartialEq, Eq)]
#[repr(C)]
pub struct Guest {
    pub launch: u64,
    pub pid: u32,
    pub window: u32,
}

/// A new selection replaces the request. A resize changes only the layout.
#[derive(Debug, Copy, Clone, Default, PartialEq, Eq)]
#[repr(C)]
pub struct Ticket {
    pub request: u64,
    pub layout: u64,
}

#[derive(Debug, Copy, Clone, PartialEq, Eq)]
struct Claim {
    guest: Guest,
    ticket: Ticket,
}

#[derive(Debug, Default)]
struct Pane {
    shown: Option<Claim>,
    pending: Option<Claim>,
}

/// An admitted document can stay in its destination while another is shown.
/// A fresh generation distinguishes successive admissions of the same guest.
#[derive(Debug, Copy, Clone, PartialEq, Eq)]
struct Resident {
    at: Destination,
    guest: Guest,
    generation: u64,
}

#[derive(Debug, Default)]
pub struct Presentations {
    serial: u64,
    windows: BTreeMap<u64, BTreeMap<u32, Pane>>,
    // Index by native window number to block reuse until the exact owner
    // releases it. Never authorize a release by the number alone.
    residents: BTreeMap<u32, Resident>,
}

impl Presentations {
    fn issue(&mut self) -> Option<u64> {
        self.serial = self.serial.checked_add(1)?;
        Some(self.serial)
    }

    pub fn open(&mut self) -> Option<u64> {
        let lifetime = self.issue()?;
        self.windows.insert(lifetime, BTreeMap::new());
        Some(lifetime)
    }

    pub fn close(&mut self, lifetime: u64) {
        if self.windows.remove(&lifetime).is_some() && !self.residents.is_empty() {
            self.residents.retain(|_, resident| resident.at.lifetime != lifetime);
        }
    }

    fn available(&self, at: Destination, guest: Guest, admitting: bool) -> bool {
        if guest.launch == 0 || guest.pid == 0 || guest.window == 0 || !self.windows.contains_key(&at.lifetime) {
            return false;
        }
        if let Some(resident) = self.residents.get(&guest.window) {
            // Admission already checked all panes. No competing reservation can
            // succeed while this owner holds the window, so warm selection is a lookup.
            return !admitting && resident.at == at && resident.guest == guest;
        }
        for (&lifetime, panes) in &self.windows {
            for (&id, pane) in panes {
                let other = (lifetime, id) != (at.lifetime, at.pane);
                // The window server can recycle a number while an earlier
                // claim is still pending, even in this pane. A reservation
                // must not supersede the old identity until it has retired.
                if [pane.shown, pane.pending]
                    .iter()
                    .flatten()
                    .any(|claim| claim.guest.window == guest.window && (other || claim.guest != guest))
                {
                    return false;
                }
            }
        }
        true
    }

    /// Claim before admission. No pane or selection is created or displaced.
    pub fn claim(&mut self, at: Destination, guest: Guest) -> Option<u64> {
        if !self.available(at, guest, true) {
            return None;
        }
        let generation = self.issue()?;
        self.residents.insert(guest.window, Resident { at, guest, generation });
        Some(generation)
    }

    /// Recheck before changing a background document in a shared layout.
    /// Both admissions must predate the selection we are protecting. A new
    /// selection, even of the same document, invalidates the old removal plan.
    /// This neither releases the claim nor replaces the adapter's OS checks.
    pub fn can_detach(&self, at: Destination, guest: Guest, generation: u64, protecting: Ticket) -> bool {
        let Some(pane) = self.windows.get(&at.lifetime).and_then(|panes| panes.get(&at.pane)) else {
            return false;
        };
        let Some(shown) = pane.shown else { return false };
        pane.pending.is_none()
            && shown.ticket == protecting
            && shown.guest.window != guest.window
            && generation < protecting.request
            && self.residents.get(&guest.window) == Some(&Resident { at, guest, generation })
            && self
                .residents
                .get(&shown.guest.window)
                .is_some_and(|r| r.at == at && r.guest == shown.guest && r.generation < protecting.request)
    }

    /// Release only this admission, after the adapter verifies the return.
    /// Selection tickets have their own lifetime and still require retirement.
    pub fn release(&mut self, at: Destination, guest: Guest, generation: u64) -> bool {
        if self.residents.get(&guest.window) != Some(&Resident { at, guest, generation }) {
            return false;
        }
        self.residents.remove(&guest.window);
        true
    }

    /// A refused reservation changes nothing. Keep the previous occupant
    /// until the replacement has actually reached its pane.
    pub fn reserve(&mut self, at: Destination, guest: Guest) -> Option<Ticket> {
        if !self.available(at, guest, false) {
            return None;
        }
        let ticket = Ticket { request: self.issue()?, layout: 1 };
        self.windows.get_mut(&at.lifetime)?.entry(at.pane).or_default().pending = Some(Claim { guest, ticket });
        Some(ticket)
    }

    fn pane(&mut self, at: Destination) -> Option<&mut Pane> {
        self.windows.get_mut(&at.lifetime)?.get_mut(&at.pane)
    }

    pub fn resize(&mut self, at: Destination, ticket: Ticket) -> Option<Ticket> {
        let pending = self.pane(at)?.pending.as_mut().filter(|claim| claim.ticket == ticket)?;
        pending.ticket.layout = ticket.layout.checked_add(1)?;
        Some(pending.ticket)
    }

    /// Advance a live layout without reserving the window again. Old fits
    /// and removals must stop, even if the same app is still in front.
    /// A switch in progress owns the next layout through `resize` instead.
    pub fn resize_shown(&mut self, at: Destination, ticket: Ticket, guest: Guest, generation: u64) -> Option<Ticket> {
        if generation >= ticket.request
            || self.residents.get(&guest.window) != Some(&Resident { at, guest, generation })
        {
            return None;
        }
        let pane = self.pane(at)?;
        if pane.pending.is_some() || pane.shown != Some(Claim { guest, ticket }) {
            return None;
        }
        let next = Ticket { layout: ticket.layout.checked_add(1)?, ..ticket };
        pane.shown = Some(Claim { guest, ticket: next });
        Some(next)
    }

    /// Called only after fresh, positive evidence from the adapter. Late
    /// success for a cancelled request cannot unseat a newer presentation.
    pub fn confirm(&mut self, at: Destination, ticket: Ticket, observed: Guest) -> bool {
        let Some(pane) = self.pane(at) else { return false };
        if pane.pending != Some(Claim { guest: observed, ticket }) {
            return false;
        }
        pane.shown = pane.pending.take();
        true
    }

    /// A refused focus request may already have published its controls.
    /// Cancel exactly that pending switch and authorize an immediate redraw
    /// only for the same visible layout and freshly observed admission.
    /// This never requests focus or cancels a newer selection.
    pub fn reject_and_restore(
        &mut self,
        at: Destination,
        pending: Ticket,
        previous: Ticket,
        observed: Guest,
        generation: u64,
    ) -> bool {
        let Some(pane) = self.pane(at) else { return false };
        if !pane.pending.is_some_and(|c| c.ticket == pending) {
            return false;
        }
        // A rejection is final even when no safe redraw is possible.
        let unchanged = pane.shown == Some(Claim { guest: observed, ticket: previous });
        self.retire(at, pending)
            && unchanged
            && generation < previous.request
            && self.residents.get(&observed.window) == Some(&Resident { at, guest: observed, generation })
    }

    /// End just this attempt, either during preparation or after a verified
    /// return. Never revoke the current guest by pane or document alone.
    pub fn retire(&mut self, at: Destination, ticket: Ticket) -> bool {
        let Some(panes) = self.windows.get_mut(&at.lifetime) else { return false };
        let Some(pane) = panes.get_mut(&at.pane) else { return false };
        if pane.pending.is_some_and(|c| c.ticket == ticket) {
            pane.pending = None;
        } else if pane.shown.is_some_and(|c| c.ticket == ticket) {
            pane.shown = None;
        } else {
            return false;
        }
        if pane.shown.is_none() && pane.pending.is_none() {
            panes.remove(&at.pane);
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const A: Guest = Guest { launch: 1, pid: 12, window: 20 };
    const B: Guest = Guest { launch: 2, pid: 13, window: 21 };

    fn setup() -> (Presentations, Destination, Destination) {
        let mut p = Presentations::default();
        let a = Destination { lifetime: p.open().unwrap(), pane: 0 };
        let b = Destination { lifetime: p.open().unwrap(), pane: 0 };
        (p, a, b)
    }

    #[test]
    fn a_refusal_only_restores_the_previous_live_admission_and_layout() {
        let (mut p, one, two) = setup();
        let generation = p.claim(one, A).unwrap();
        let shown = p.reserve(one, A).unwrap();
        assert!(p.confirm(one, shown, A));
        let old = p.reserve(one, B).unwrap();
        let next = p.reserve(one, B).unwrap();
        assert!(!p.reject_and_restore(one, old, shown, A, generation));
        assert!(!p.reject_and_restore(two, next, shown, A, generation));
        let resized = p.resize(one, next).unwrap();
        assert!(!p.reject_and_restore(one, next, shown, A, generation));
        assert!(p.reject_and_restore(one, resized, shown, A, generation));
        assert!(!p.reject_and_restore(one, resized, shown, A, generation));
        assert!(!p.confirm(one, resized, B));
        let current = p.resize_shown(one, shown, A, generation).unwrap();
        let b = p.reserve(one, B).unwrap();
        assert!(!p.reject_and_restore(one, b, shown, A, generation));
        assert!(!p.confirm(one, b, B));
        let b = p.reserve(one, B).unwrap();
        assert!(p.release(one, A, generation));
        let replacement = p.claim(one, A).unwrap();
        assert!(!p.reject_and_restore(one, b, current, A, generation));
        let b = p.reserve(one, B).unwrap();
        assert!(!p.reject_and_restore(one, b, current, A, replacement));
        let b = p.reserve(one, B).unwrap();
        assert!(p.confirm(one, b, B));
        assert!(!p.reject_and_restore(one, b, current, A, replacement));
        assert!(p.retire(one, b));
    }

    #[test]
    fn slower_app_cannot_steal_focus_or_release_a_replacement() {
        let (mut p, one, two) = setup();
        let a = p.reserve(one, A).unwrap();
        assert!(p.confirm(one, a, A));
        let b = p.reserve(one, B).unwrap();
        assert!(p.reserve(two, A).is_none());
        assert!(p.reserve(two, B).is_none());
        let newer = p.reserve(one, A).unwrap();
        assert!(!p.confirm(one, b, B));
        assert!(p.confirm(one, newer, A));
        assert!(!p.retire(one, a));
        assert!(!p.retire(one, b));
        assert!(p.reserve(two, A).is_none());
        assert!(p.reserve(two, B).is_some());
    }

    #[test]
    fn another_pane_can_progress_during_resize_timeout_and_retry() {
        let (mut p, one, two) = setup();
        let pane = Destination { pane: 1, ..one };
        let a = p.reserve(one, A).unwrap();
        let next = p.resize(one, a).unwrap();
        assert_eq!(next.request, a.request);
        assert!(!p.confirm(one, a, A));
        assert!(p.resize(one, a).is_none());
        assert!(!p.retire(one, a));
        assert!(p.reserve(pane, A).is_none());
        let document = Guest { window: 22, ..A };
        let other = p.reserve(pane, document).unwrap();
        assert!(p.confirm(pane, other, document));
        assert!(p.retire(one, next));
        let retry = p.reserve(two, A).unwrap();
        assert!(!p.confirm(one, next, A));
        assert!(p.confirm(two, retry, A));
        assert!(p.retire(pane, other));
        assert!(p.windows[&one.lifetime].is_empty());
    }

    #[test]
    fn late_events_and_recycled_numbers_need_fresh_proof() {
        let (mut p, one, two) = setup();
        let a = p.reserve(one, A).unwrap();
        for wrong in [Guest { launch: 99, ..A }, Guest { pid: 16, ..A }, Guest { window: 25, ..A }] {
            assert!(!p.confirm(one, a, wrong));
        }
        assert!(!p.confirm(two, a, A));
        p.close(one.lifetime);
        let reopened = Destination { lifetime: p.open().unwrap(), ..one };
        assert_ne!(one, reopened);
        assert!(p.reserve(one, A).is_none());
        let new = p.reserve(reopened, A).unwrap();
        assert!(!p.confirm(reopened, a, A));
        assert!(!p.confirm(one, a, A));
        assert!(p.confirm(reopened, new, A));
        assert!(!p.confirm(reopened, new, A));
        assert!(p.retire(reopened, new));
        assert!(!p.retire(reopened, new));
    }

    #[test]
    fn background_detach_protects_the_current_selection_and_both_admissions() {
        let (mut p, one, two) = setup();
        let a = p.claim(one, A).unwrap();
        let b = p.claim(one, B).unwrap();
        let original = p.reserve(one, A).unwrap();
        assert!(!p.can_detach(one, B, b, original));
        assert!(p.confirm(one, original, A));
        assert!(p.can_detach(one, B, b, original));
        assert!(!p.can_detach(one, A, a, original));
        assert!(!p.can_detach(two, B, b, original));
        assert!(!p.can_detach(Destination { pane: 1, ..one }, B, b, original));
        assert!(!p.can_detach(one, Guest { launch: 42, ..B }, b, original));
        let pending = p.reserve(one, B).unwrap();
        assert!(!p.can_detach(one, B, b, original));
        assert!(p.confirm(one, pending, B));
        assert!(!p.can_detach(one, B, b, original));
        let again = p.reserve(one, A).unwrap();
        let sized = p.resize(one, again).unwrap();
        assert!(p.confirm(one, sized, A));
        assert!(!p.can_detach(one, B, b, original));
        assert!(!p.can_detach(one, B, b, again));
        assert!(p.can_detach(one, B, b, sized));
        assert!(p.release(one, A, a));
        assert!(!p.can_detach(one, B, b, sized));
        p.claim(one, A).unwrap();
        assert!(!p.can_detach(one, B, b, sized));
        let fresh = p.reserve(one, A).unwrap();
        assert!(p.confirm(one, fresh, A));
        assert!(p.can_detach(one, B, b, fresh));
        assert!(p.release(one, B, b));
        let replacement = p.claim(one, B).unwrap();
        assert!(!p.can_detach(one, B, b, fresh));
        assert!(!p.can_detach(one, B, replacement, fresh));
        p.close(one.lifetime);
        assert!(!p.can_detach(one, B, replacement, fresh));
    }

    #[test]
    fn live_layout_rejects_old_fits_without_reselecting_the_app() {
        let (mut p, one, two) = setup();
        let a = p.claim(one, A).unwrap();
        let b = p.claim(one, B).unwrap();
        let mut current = p.reserve(one, A).unwrap();
        assert!(p.confirm(one, current, A));
        let other = p.reserve(two, Guest { window: 24, ..B }).unwrap();
        for _ in 0..300 {
            let old = current;
            assert!(p.can_detach(one, B, b, old));
            current = p.resize_shown(one, old, A, a).unwrap();
            assert_eq!(current.request, old.request);
            assert_eq!(current.layout, old.layout + 1);
            assert!(!p.can_detach(one, B, b, old));
            assert!(!p.retire(one, old));
            assert!(p.resize_shown(one, old, A, a).is_none());
        }
        assert!(p.confirm(two, other, Guest { window: 24, ..B }));
        assert!(p.resize_shown(one, current, B, b).is_none());
        assert!(p.resize_shown(two, current, A, a).is_none());
        let switch = p.reserve(one, B).unwrap();
        assert!(p.resize_shown(one, current, A, a).is_none());
        assert!(!p.can_detach(one, B, b, current));
        assert!(p.retire(one, switch));
        let updated = p.resize_shown(one, current, A, a).unwrap();
        assert!(p.release(one, A, a));
        let fresh = p.claim(one, A).unwrap();
        assert!(p.resize_shown(one, updated, A, a).is_none());
        assert!(p.resize_shown(one, updated, A, fresh).is_none());
        let next = p.reserve(one, A).unwrap();
        assert!(p.confirm(one, next, A));
        assert!(p.resize_shown(one, next, A, fresh).is_some());
        p.close(one.lifetime);
        assert!(p.resize_shown(one, next, A, fresh).is_none());
    }

    #[test]
    fn residents_survive_selection_and_resize_without_extra_panes() {
        let (mut p, one, two) = setup();
        let docs = (1..=64)
            .map(|id| {
                let guest = Guest { launch: u64::from(id), pid: id, window: id };
                (guest, p.claim(one, guest).unwrap())
            })
            .collect::<Vec<_>>();
        assert!(p.windows[&one.lifetime].is_empty());
        for &(guest, _) in &docs {
            let ticket = p.reserve(one, guest).unwrap();
            let next = p.resize(one, ticket).unwrap();
            assert!(p.confirm(one, next, guest));
            assert_eq!(p.windows[&one.lifetime].len(), 1);
        }
        for &(guest, _) in &docs {
            assert!(p.claim(one, guest).is_none());
            assert!(p.claim(two, guest).is_none());
            assert!(p.reserve(two, guest).is_none());
        }
        let (first, generation) = docs[0];
        assert!(p.release(one, first, generation));
        assert!(p.claim(two, first).is_some());
        p.close(one.lifetime);
        assert_eq!(p.residents.len(), 1);
        assert!(p.reserve(two, first).is_some());
        assert!(!p.release(one, docs[1].0, docs[1].1));
    }

    #[test]
    fn shown_pending_and_resident_ownership_are_independent() {
        let (mut p, one, two) = setup();
        let pane = Destination { pane: 1, ..one };
        let shown = p.reserve(one, A).unwrap();
        assert!(p.confirm(one, shown, A));
        let pending = p.reserve(one, B).unwrap();
        for destination in [pane, two] {
            assert!(p.claim(destination, A).is_none());
            assert!(p.claim(destination, B).is_none());
        }
        let a = p.claim(one, A).unwrap();
        let b = p.claim(one, B).unwrap();
        // A second document of this launch can belong to another pane.
        assert!(p.claim(pane, Guest { window: 22, ..A }).is_some());
        assert!(p.release(one, B, b));
        assert!(p.reserve(pane, B).is_none());
        assert!(p.confirm(one, pending, B));
        assert!(!p.retire(one, shown));
        assert!(p.claim(pane, B).is_none());
        assert!(p.retire(one, pending));
        assert!(p.claim(pane, B).is_some());
        assert!(p.reserve(pane, A).is_none());
        assert!(p.reserve(two, A).is_none());
        assert!(p.release(one, A, a));
        assert!(p.reserve(pane, A).is_some());
    }

    #[test]
    fn releases_match_the_exact_destination_guest_and_admission() {
        let (mut p, one, two) = setup();
        let pane = Destination { pane: 1, ..one };
        let old = p.claim(one, A).unwrap();
        assert!(p.release(one, A, old));
        let current = p.claim(one, A).unwrap();
        assert_ne!(old, current);
        assert!(!p.release(one, A, old));
        assert!(!p.release(one, A, 0));
        assert!(!p.release(two, A, current));
        assert!(!p.release(pane, A, current));
        for wrong in [Guest { launch: 99, ..A }, Guest { pid: 16, ..A }, Guest { window: 25, ..A }] {
            assert!(!p.release(one, wrong, current));
        }
        assert!(p.claim(two, A).is_none());
        p.close(one.lifetime);
        assert!(p.claim(one, A).is_none());
        let reopened = Destination { lifetime: p.open().unwrap(), ..one };
        let new = p.claim(reopened, A).unwrap();
        assert!(!p.release(one, A, current));
        assert!(!p.release(reopened, A, current));
        assert!(p.release(reopened, A, new));
        assert!(!p.release(reopened, A, new));
    }

    #[test]
    fn a_recycled_number_cannot_displace_a_pending_or_visible_window() {
        let (mut p, one, two) = setup();
        let adjacent = Destination { pane: 1, ..one };
        let pending = p.reserve(one, A).unwrap();
        for replacement in [Guest { launch: 42, ..A }, Guest { pid: 77, ..A }] {
            for target in [one, two, adjacent] {
                assert!(p.reserve(target, replacement).is_none());
            }
        }
        assert!(p.confirm(one, pending, A));
        let replacement = Guest { launch: 42, ..A };
        let next = p.reserve(one, B).unwrap();
        for target in [one, two, adjacent] {
            assert!(p.reserve(target, replacement).is_none());
        }
        assert!(p.confirm(one, next, B));
        let fresh = p.reserve(two, replacement).unwrap();
        assert!(!p.confirm(one, pending, A));
        assert!(p.confirm(two, fresh, replacement));
    }

    #[test]
    fn a_different_launch_cannot_take_over_a_live_window_number() {
        let (mut p, one, two) = setup();
        let recycled = Guest { launch: 99, ..A };
        let ticket = p.reserve(one, A).unwrap();
        assert!(p.claim(one, recycled).is_none());
        assert!(p.claim(two, recycled).is_none());
        let old = p.claim(one, A).unwrap();
        assert!(p.retire(one, ticket));
        for destination in [one, two] {
            assert!(p.claim(destination, recycled).is_none());
            assert!(p.reserve(destination, recycled).is_none());
        }
        assert!(p.release(one, A, old));
        let new = p.claim(two, recycled).unwrap();
        assert!(!p.release(one, A, old));
        assert!(!p.release(two, A, new));
        assert!(p.reserve(one, A).is_none());
        assert!(p.release(two, recycled, new));
    }

    #[test]
    fn invalid_and_exhausted_handles_are_never_recycled() {
        let (mut p, one, _) = setup();
        for bad in [Guest { launch: 0, ..A }, Guest { pid: 0, ..A }, Guest { window: 0, ..A }] {
            assert!(p.reserve(one, bad).is_none());
            assert!(p.claim(one, bad).is_none());
        }
        p.serial = u64::MAX;
        assert!(p.open().is_none());
        assert!(p.reserve(one, A).is_none());
        assert!(p.claim(one, A).is_none());
        assert!(p.residents.is_empty());
    }
}
