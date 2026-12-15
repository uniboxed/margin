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

#[derive(Debug, Default)]
pub struct Presentations {
    serial: u64,
    windows: BTreeMap<u64, BTreeMap<u32, Pane>>,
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
        self.windows.remove(&lifetime);
    }

    /// A refused reservation changes nothing. Keep the previous occupant
    /// until the replacement has actually reached its pane.
    pub fn reserve(&mut self, at: Destination, guest: Guest) -> Option<Ticket> {
        if guest.launch == 0 || guest.pid == 0 || guest.window == 0 || !self.windows.contains_key(&at.lifetime) {
            return None;
        }
        for (&lifetime, panes) in &self.windows {
            for (&id, pane) in panes {
                if (lifetime, id) != (at.lifetime, at.pane)
                    && [pane.shown, pane.pending].iter().flatten().any(|claim| claim.guest == guest)
                {
                    return None;
                }
            }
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
    fn invalid_and_exhausted_handles_are_never_recycled() {
        let (mut p, one, _) = setup();
        for bad in [Guest { launch: 0, ..A }, Guest { pid: 0, ..A }, Guest { window: 0, ..A }] {
            assert!(p.reserve(one, bad).is_none());
        }
        p.serial = u64::MAX;
        assert!(p.open().is_none());
        assert!(p.reserve(one, A).is_none());
    }
}
