//! ApplicationFrameHost's processes, watched while anything is hosted or opened: a packaged app's window is its frame
//! (`ApplicationFrameWindow`), and a frame it swaps is heard only from its process. Finding them takes a snapshot of
//! every process (13 ms median on the PC), so the runner keeps them and reads them again only when this says so: an
//! open starting (its frame may come from a host started since), or one of them ended (ApplicationFrameHost started
//! again under another pid). Never at a look or a pump at rest. OS-neutral, tested here.

/// Whether the kept frame hosts are read again now: never read yet; an open starting (`opening_now` after
/// `was_opening` false); one of the kept ones heard ended. A pump, a look, another process's end: no.
pub fn refresh(kept: Option<&[u32]>, was_opening: bool, opening_now: bool, ended: &[u32]) -> bool {
    let Some(kept) = kept else { return true };
    (opening_now && !was_opening) || kept.iter().any(|p| ended.contains(p))
}

#[cfg(test)]
mod tests {
    use super::refresh;

    #[test]
    fn read_first_then_at_an_opens_start_and_when_one_kept_ended_never_at_rest() {
        assert!(refresh(None, false, false, &[]), "never read yet");
        let kept: &[u32] = &[900];
        assert!(refresh(Some(kept), false, true, &[]), "an open starts");
        assert!(!refresh(Some(kept), true, true, &[]), "a pump during the open");
        assert!(!refresh(Some(kept), false, false, &[]), "a look at rest");
        assert!(!refresh(Some(kept), true, false, &[]), "the open over");
        assert!(refresh(Some(kept), false, false, &[900]), "the kept one ended (started again under another pid)");
        assert!(!refresh(Some(kept), false, false, &[42]), "another process ended");
        assert!(refresh(Some(&[]), false, true, &[]), "none kept (none ran): read again at an open's start");
    }
}
