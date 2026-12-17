//! One optional, shared presentation coordinator across shell windows.
//! All calls are synchronous and serialized by the Swift coordinator's lock.

use margin_core::host::presentation::{Destination, Guest, Presentations, Ticket};

#[unsafe(no_mangle)]
pub extern "C" fn margin_presentations_new() -> *mut Presentations {
    Box::into_raw(Box::<Presentations>::default())
}

/// # Safety
/// Null or an exclusively held coordinator from margin_presentations_new, freed exactly once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_free(core: *mut Presentations) {
    if !core.is_null() {
        // SAFETY: the caller returns ownership.
        drop(unsafe { Box::from_raw(core) });
    }
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_open(core: *mut Presentations) -> u64 {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.and_then(Presentations::open).unwrap_or_default()
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_close(core: *mut Presentations, lifetime: u64) {
    // SAFETY: the caller serializes access.
    if let Some(core) = unsafe { core.as_mut() } {
        core.close(lifetime);
    }
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_claim(core: *mut Presentations, at: Destination, guest: Guest) -> u64 {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.and_then(|p| p.claim(at, guest)).unwrap_or_default()
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_can_detach(
    core: *const Presentations,
    at: Destination,
    guest: Guest,
    generation: u64,
    protecting: Ticket,
) -> bool {
    // SAFETY: the caller serializes access.
    unsafe { core.as_ref() }.is_some_and(|p| p.can_detach(at, guest, generation, protecting))
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_release(
    core: *mut Presentations,
    at: Destination,
    guest: Guest,
    generation: u64,
) -> bool {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.is_some_and(|p| p.release(at, guest, generation))
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_reserve(
    core: *mut Presentations,
    at: Destination,
    guest: Guest,
) -> Ticket {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.and_then(|p| p.reserve(at, guest)).unwrap_or_default()
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_resize(
    core: *mut Presentations,
    at: Destination,
    ticket: Ticket,
) -> Ticket {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.and_then(|p| p.resize(at, ticket)).unwrap_or_default()
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_resize_shown(
    core: *mut Presentations,
    at: Destination,
    ticket: Ticket,
    guest: Guest,
    generation: u64,
) -> Ticket {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.and_then(|p| p.resize_shown(at, ticket, guest, generation)).unwrap_or_default()
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_confirm(
    core: *mut Presentations,
    at: Destination,
    ticket: Ticket,
    guest: Guest,
) -> bool {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.is_some_and(|p| p.confirm(at, ticket, guest))
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_reject_and_restore(
    core: *mut Presentations,
    at: Destination,
    pending: Ticket,
    previous: Ticket,
    observed: Guest,
    generation: u64,
) -> bool {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.is_some_and(|p| p.reject_and_restore(at, pending, previous, observed, generation))
}

/// # Safety
/// Null or a live coordinator used by one thread at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_presentations_retire(
    core: *mut Presentations,
    at: Destination,
    ticket: Ticket,
) -> bool {
    // SAFETY: the caller serializes access.
    unsafe { core.as_mut() }.is_some_and(|p| p.retire(at, ticket))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_refused_request_can_repaint_once_without_changing_focus() {
        // SAFETY: serial calls on the live coordinator or null.
        unsafe {
            let core = margin_presentations_new();
            let at = Destination { lifetime: margin_presentations_open(core), pane: 0 };
            let guest = Guest { launch: 5, pid: 6, window: 7 };
            let generation = margin_presentations_claim(core, at, guest);
            let shown = margin_presentations_reserve(core, at, guest);
            assert!(margin_presentations_confirm(core, at, shown, guest));
            let pending = margin_presentations_reserve(core, at, Guest { window: 8, ..guest });
            let reject = |p| margin_presentations_reject_and_restore(p, at, pending, shown, guest, generation);
            assert!(!reject(std::ptr::null_mut()));
            assert!(reject(core));
            assert!(!reject(core));
            assert!(margin_presentations_retire(core, at, shown));
            margin_presentations_free(core);
        }
    }

    #[test]
    fn claims_outlive_requests_and_reject_stale_releases() {
        // SAFETY: calls use the single live coordinator until its one free.
        unsafe {
            let core = margin_presentations_new();
            let at = Destination { lifetime: margin_presentations_open(core), pane: 1 };
            let other = Destination { pane: 0, ..at };
            let guest = Guest { launch: 500, pid: 6, window: 9 };
            let generation = margin_presentations_claim(core, at, guest);
            assert_ne!(generation, 0);
            let ticket = margin_presentations_reserve(core, at, guest);
            assert!(margin_presentations_confirm(core, at, ticket, guest));
            assert!(!margin_presentations_can_detach(std::ptr::null(), at, guest, generation, ticket));
            assert!(!margin_presentations_can_detach(core, at, guest, generation, ticket));
            let resized = margin_presentations_resize_shown(core, at, ticket, guest, generation);
            assert_eq!(resized, Ticket { layout: ticket.layout + 1, ..ticket });
            assert_eq!(
                margin_presentations_resize_shown(std::ptr::null_mut(), at, resized, guest, generation),
                Ticket::default()
            );
            assert!(!margin_presentations_retire(core, at, ticket));
            assert!(margin_presentations_retire(core, at, resized));
            assert_eq!(margin_presentations_claim(core, other, guest), 0);
            assert_eq!(margin_presentations_reserve(core, other, guest), Ticket::default());
            assert!(!margin_presentations_release(core, other, guest, generation));
            assert!(margin_presentations_release(core, at, guest, generation));
            let next = margin_presentations_claim(core, at, guest);
            assert_ne!(next, 0);
            assert!(!margin_presentations_release(core, at, guest, generation));
            margin_presentations_close(core, at.lifetime);
            assert!(!margin_presentations_release(core, at, guest, next));
            assert_eq!(margin_presentations_claim(core, at, guest), 0);
            margin_presentations_free(core);
        }
    }

    #[test]
    fn late_or_null_calls_cannot_change_another_presentation() {
        // SAFETY: calls use null or the single live coordinator until its one free.
        unsafe {
            let null = std::ptr::null_mut();
            let core = margin_presentations_new();
            let at = Destination { lifetime: margin_presentations_open(core), pane: 3 };
            let g = Guest { launch: 500, pid: 6, window: 9 };
            let ticket = margin_presentations_reserve(core, at, g);
            let latest = margin_presentations_resize(core, at, ticket);
            assert!(!margin_presentations_confirm(core, at, ticket, g));
            assert!(margin_presentations_confirm(core, at, latest, g));
            margin_presentations_close(core, at.lifetime);
            assert!(!margin_presentations_retire(core, at, latest));
            margin_presentations_free(core);
            assert_eq!(margin_presentations_open(null), 0);
            assert_eq!(margin_presentations_claim(null, at, g), 0);
            assert!(!margin_presentations_release(null, at, g, 1));
            assert_eq!(margin_presentations_reserve(null, at, g), Ticket::default());
            assert_eq!(margin_presentations_resize(null, at, latest), Ticket::default());
            assert!(!margin_presentations_confirm(null, at, latest, g));
            assert!(!margin_presentations_retire(null, at, latest));
            margin_presentations_close(null, 0);
            margin_presentations_free(null);
        }
    }
}
