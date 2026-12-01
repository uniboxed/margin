//! The windows a Safari Margin started restored from its last session, closed (the Mac's SafariWaker `sweep` and
//! `closeRestored` ask it; Tirth, 2026-11-15: they'd come back next time, a full-screen one as its own Space).
//!
//! Safari restores its windows as it starts, before any copy of Margin's extension runs, so a profile's restored windows
//! are the ones its copy lists at its FIRST link in that run of Safari, and only then. A later link of the same run (the
//! copy's background started again: "closed by the extension (1001 going away)"; a press of Safari's menu; a link from
//! another app opening a window of a profile that had none) lists Margin's own windows and the person's, none restored:
//! nothing of it is closed. Swept on every new link, the profile's second link at 2026-12-01 00:12:06.629 (its first at
//! 00:12:04.748, swept then) closed two windows at 00:12:06.658: the window Margin had just opened for the split's main
//! pane (81382) was gone 1.65 s later, the split broken with it. Margin's own windows (every role's, every window it
//! made) and the ones opened to wake the profile are never among them either.

/// What the sweep knows of one linked profile at a look.
#[derive(Clone, Debug, Default)]
pub struct Look<'a> {
    /// The epoch of the link it has now.
    pub epoch: &'a str,
    /// The epoch of its first link in this run of Safari (the run Margin started), as the waker noted it.
    pub first: Option<&'a str>,
    /// Swept already in this run.
    pub swept: bool,
    /// The windows its copy lists now (None: its first look since the link not come yet).
    pub listed: Option<&'a [i64]>,
    /// Margin's own windows of it (every role's, every one Margin made) and the ones opened to wake it.
    pub ours: &'a [i64],
}

/// What the sweep does for the profile now.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Sweep {
    /// Nothing yet: its first link's first look hasn't come.
    Wait,
    /// Never in this run: it's swept, or this isn't its first link of the run.
    Never,
    /// Swept now (marked so), these closed (none: nothing restored).
    Close(Vec<i64>),
}

/// The profile's restored windows to close at this look.
pub fn sweep(look: &Look<'_>) -> Sweep {
    if look.swept || look.first.is_some_and(|f| f != look.epoch) {
        return Sweep::Never;
    }
    let Some(listed) = look.listed else { return Sweep::Wait };
    Sweep::Close(listed.iter().copied().filter(|id| !look.ours.contains(id)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn look<'a>(epoch: &'a str, first: Option<&'a str>, listed: Option<&'a [i64]>, ours: &'a [i64]) -> Look<'a> {
        Look { epoch, first, swept: false, listed, ours }
    }

    #[test]
    fn the_first_link_of_the_run_swept_once_less_margins_own() {
        assert_eq!(sweep(&look("e1", Some("e1"), Some(&[5, 6, 90]), &[90])), Sweep::Close(vec![5, 6]));
        assert_eq!(
            sweep(&look("e1", None, Some(&[5]), &[])),
            Sweep::Close(vec![5]),
            "its first link, noted as it's looked at"
        );
        assert_eq!(
            sweep(&look("e1", Some("e1"), Some(&[90]), &[90])),
            Sweep::Close(vec![]),
            "nothing restored: swept all the same"
        );
        assert_eq!(sweep(&look("e1", Some("e1"), None, &[])), Sweep::Wait, "its copy's first look not come yet");
        let mut swept = look("e1", Some("e1"), Some(&[5]), &[]);
        swept.swept = true;
        assert_eq!(sweep(&swept), Sweep::Never, "once");
    }

    #[test]
    fn a_later_link_of_the_same_run_never_swept() {
        // (2026-12-01 00:12:06.629: the copy's background started again; the split's main window, Margin's, and the
        // window a press opened listed; neither Safari's restored. Swept, Margin's window was closed.)
        assert_eq!(sweep(&look("e2", Some("e1"), Some(&[142, 219]), &[])), Sweep::Never);
        assert_eq!(sweep(&look("e2", Some("e1"), None, &[])), Sweep::Never);
        // (A link from another app opening a window of a profile that had none: the person's window.)
        assert_eq!(sweep(&look("e3", Some("e1"), Some(&[300]), &[90])), Sweep::Never);
    }
}
