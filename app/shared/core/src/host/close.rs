//! A host's close (docs/CORE-REFACTOR.md step 2 part 7): what's given back and in what order, whether its app is quit
//! and how its window goes first, and what Margin's quit couldn't finish for the next launch's recovery (the marker
//! keeps it). Only the decisions: every step (the freeze, the frame given back, out of full screen, the close button,
//! the quit, the moves) is the OS side's, and each decision is asked at the point the Mac's `closeNow` makes it,
//! between the same waits, with the host's facts as they are then (a step before may have changed them).
//!
//! Pure: no state, nothing allocated. The FFI hands the facts as bits (`Facts::from_bits`).

/// How the close waits for its app's exit: a failed open (waited), a row closed (watched in the background), or
/// Margin's quit (every host at once, nothing waited for).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Exit {
    Waited,
    Watched,
    AtQuit,
}

/// A host's facts at a point of its close (each the OS side's, read then).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Facts {
    /// An app Margin started (never the person's).
    pub launched_by_margin: bool,
    /// A Safari window a profile's copy made for Margin.
    pub copy_window: bool,
    /// Its app is asking something (a sheet or an alert of its own on screen).
    pub asking: bool,
    /// Another host shares its app.
    pub shares_app: bool,
    /// An app's window (not a Safari window's host).
    pub an_app: bool,
    /// Shown now.
    pub shown: bool,
    pub window_mode: bool,
    /// Margin set its frame and hasn't put it back yet.
    pub frame_changed: bool,
    /// A full-screen member.
    pub member: bool,
    /// Taken in and out of full screen through its Safari copy.
    pub via_copy: bool,
    /// Its window has a full-screen Space of its own.
    pub own_space: bool,
    /// An app the person opened.
    pub person: bool,
    /// Its window is in a private Space Margin made.
    pub private_space: bool,
    /// A Safari window Margin made (not through a copy).
    pub made_by_margin: bool,
    /// A Safari window's host.
    pub safari: bool,
    /// Accessibility didn't take its frame as it was given back.
    pub ax_refused: bool,
    /// Its last exit from full screen wasn't confirmed.
    pub exit_unconfirmed: bool,
    /// Out of sight already, Margin's window over it wherever its close puts it now: a row's close hid it first
    /// (`hides_first`), Margin's place is where the OS acts, and its window is in Margin's place already (behind
    /// Margin's window and behind whatever comes in after it, the next item's window) or nothing shows through
    /// Margin's page area. The Mac: Margin's Space current; a window brought in from a private Space comes in front
    /// of the others there, so a parked one brought in while something is shown isn't covered.
    pub covered: bool,
    /// Another window of its app's is open in a user Space, not hosted (the person's work in it: another profile's
    /// window in Safari, one they opened in it). Read for a Safari window's host only.
    pub others_open: bool,
    /// Quit to be opened again at once, its item kept (a redock: with no Dock icon again): its window kept for that
    /// start, as its app restores it.
    pub reopens: bool,
}

impl Facts {
    /// From the FFI's bits (bit i: the i-th field above, in order).
    pub fn from_bits(b: u32) -> Facts {
        let on = |i: u32| b & (1 << i) != 0;
        Facts {
            launched_by_margin: on(0),
            copy_window: on(1),
            asking: on(2),
            shares_app: on(3),
            an_app: on(4),
            shown: on(5),
            window_mode: on(6),
            frame_changed: on(7),
            member: on(8),
            via_copy: on(9),
            own_space: on(10),
            person: on(11),
            private_space: on(12),
            made_by_margin: on(13),
            safari: on(14),
            ax_refused: on(15),
            exit_unconfirmed: on(16),
            covered: on(17),
            others_open: on(18),
            reopens: on(19),
        }
    }
}

/// A row's close of an app asking something (a sheet, an alert, a dialog of its own up): its window revealed, in front
/// of Margin with its keys, so the person answers what it asks; never hidden first (closing.rs `Reveal`). Hidden with
/// its question up, its app would run on unseen with what it holds (Windows: the next item's show parked it, its
/// dialog left alone on the screen; the Mac: the next switch parks it too). Not Margin's quit, nor a failed open's.
pub fn reveals(exit: Exit, f: &Facts) -> bool {
    hides_first(exit, f) && f.asking
}

/// A row's close of an app hides it first and lets the engine's queue go (closing.rs `Hide`, `Detach`): what the
/// person sees is the next item at once, whatever its app's close and quit take (Music: 0.7-1.1 s, 2026-11-30). Not a
/// Safari window's host nor a copy's window (their copies close them, the session after), not Margin's quit (every host
/// at once already) nor a failed open's (waited for).
pub fn hides_first(exit: Exit, f: &Facts) -> bool {
    exit == Exit::Watched && f.an_app && !f.copy_window
}

/// Whether its giving back is seen (a window-mode window shown or moved, a member out of full screen on the current
/// Space): under the freeze. Never once it's covered (Margin's window over it, hidden first): the screen stays live for
/// the next item's show.
pub fn freeze(f: &Facts) -> bool {
    !f.covered && ((f.shown && f.window_mode) || (f.window_mode && f.frame_changed) || (f.member && !f.via_copy))
}

/// At Margin's quit, a copy's window: under the freeze from before its exit from full screen to its close. Leaving full
/// screen where it's parked, Safari's window is drawn over the display's Desktop at the display's size from the ask to
/// its close (2026-12-10 23:32:05, the window server: each listed on screen from its ask to its close; the real screen:
/// Safari's pages over another app for ~0.6 s). Not once it's covered.
pub fn quit_exit_freeze(exit: Exit, f: &Facts) -> bool {
    exit == Exit::AtQuit && f.copy_window && !f.covered
}

/// Whether its window, brought where its close button is pressed and pressed, would be seen: under the freeze from its
/// start to its end. Not once it's covered.
pub fn press_freeze(f: &Facts) -> bool {
    !f.covered
}

/// What's given back first.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GiveBack {
    Nothing,
    /// A window-mode window: its frame as it was.
    Frame,
    /// Out of full screen (a member, the one shown, or one mid-way in its own Space).
    OutOfFullScreen,
}

pub fn give_back(f: &Facts) -> GiveBack {
    if f.window_mode {
        GiveBack::Frame
    } else if (!f.via_copy && (f.member || f.shown || f.own_space)) || (f.via_copy && f.own_space) {
        // (Through its copy only one mid-way in its own Space now: a member is made normal later, through its copy.)
        GiveBack::OutOfFullScreen
    } else {
        GiveBack::Nothing
    }
}

/// Whether its app is quit: an app Margin started that no other host shares. A Safari Margin started is never quit while
/// another of its windows is open (`others_open`): quitting Safari closes every profile's windows, the person's too
/// (a failed open quit it on the real Mac, 2026-12-05 17:18:00, with Safari's other profile linked).
pub fn quits(f: &Facts) -> bool {
    f.launched_by_margin && !f.shares_app && !(f.safari && f.others_open)
}

/// Whether its window may be closed by its close button before its quit, asked of its app (does it keep its windows
/// across a quit: the OS side reads that only when this says so). Never a window Accessibility didn't take a frame
/// for (it wouldn't press its button either), nor one quit to be opened again at once (`reopens`): an app keeping its
/// windows across a quit would restore none, and start with no window (Calculator, 2026-12-07: 1.5 s, then Margin's
/// reopen).
pub fn close_first_asks(quits: bool, f: &Facts) -> bool {
    quits && f.an_app && !f.copy_window && !f.ax_refused && !f.reopens
}

/// Not closed first: a window-mode one and the person's go home.
pub fn home_after(closed: bool, f: &Facts) -> bool {
    !closed && (f.window_mode || f.person)
}

/// A row's close that asked its app to quit with its window still open (kept across the quit and taken home first, or
/// not closed by its press): its app's answer watched until its exit or `quit`. A question it answers with (unsaved
/// work: "Do you want to keep this new document?", a save sheet, an alert) is revealed where the person is, as one up
/// at the close's start (`reveals`): on the Mac it came up on the window's Desktop, out of sight, its app running on
/// unseen with no Dock icon (TextEdit, the real Mac, 2026-12-18 06:04:58). Not Margin's quit (the person lands on that
/// Desktop as Margin's Space goes) nor a failed open's (waited for), nor a copy's window (its copy closes it).
pub fn watches_answer(exit: Exit, closed: bool, f: &Facts) -> bool {
    hides_first(exit, f) && !closed
}

/// Whether where its window is before the quit matters (the OS side reads whether it's in Margin's Space then).
pub fn before_quit_asks(quits: bool, closed: bool, f: &Facts) -> bool {
    quits && !closed && f.an_app && !f.copy_window
}

/// Where its window goes before its app is asked to quit.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BeforeQuit {
    Nothing,
    /// Not waiting for the app: on its Desktop first, out of Margin's Spaces (one that doesn't quit is the person's
    /// there).
    Home,
    /// Waiting for it, its window in Margin's Space: out of sight in a private Space until its quit is done.
    OutOfSight,
}

pub fn before_quit(exit: Exit, in_margin: bool, f: &Facts) -> BeforeQuit {
    let waits = exit == Exit::Waited;
    if !waits && (in_margin || f.private_space) {
        BeforeQuit::Home
    } else if waits && in_margin && !f.private_space {
        BeforeQuit::OutOfSight
    } else {
        BeforeQuit::Nothing
    }
}

/// A copy's window its copy didn't close: on the Desktop meanwhile (closed later), unless Margin waits for its
/// Safari's quit, or Margin's quit keeps it out of sight for its Safari's exit (`copy_window_left_parked`); only from
/// a private Space.
pub fn copy_window_to_desktop(closed: bool, quits: bool, exit: Exit, f: &Facts) -> bool {
    !closed && (!quits || exit != Exit::Waited) && f.private_space && !copy_window_left_parked(closed, exit, f)
}

/// At Margin's quit, a copy's window is made a normal window and closed by its copy where it's parked (a private
/// Space), never on the Desktop first: the Desktop may be the one on screen (Margin quit from another Space, or as
/// its own Space goes), and the window showed there over the person's work while it left full screen and closed
/// (2026-12-10 22:50:16, the real screen: Safari's page over another app for ~0.7 s). Its copy closes a normal window
/// in a private Space as it closes a woken one there.
pub fn copy_close_in_place(exit: Exit) -> bool {
    exit == Exit::AtQuit
}

/// At Margin's quit, a copy's window its copy didn't close (its copy stalled: 2026-12-10 21:06:23, 6 s unanswered,
/// the quit held that long), its Safari one Margin started (asked to quit by this quit): left where it's parked, out
/// of sight; the quit waits for that Safari's exit, which takes the window with it (closing.rs `QuitAllRun`), and only
/// a Safari still running then has it put on the Desktop. Never left parked when Margin goes first: macOS drops a
/// window out of a private Space whose maker is gone, onto the screen.
pub fn copy_window_left_parked(closed: bool, exit: Exit, f: &Facts) -> bool {
    !closed && exit == Exit::AtQuit && f.copy_window && f.launched_by_margin && f.private_space
}

/// A Safari window not made by a copy for Margin (one Margin made, or a Safari another host shares): not Margin's to
/// close, left to the person on the Desktop, from a private Space.
pub fn left_to_the_person(f: &Facts) -> bool {
    (f.made_by_margin || (f.safari && f.shares_app)) && f.private_space
}

/// What Margin's quit couldn't finish for the marker (`in_margin`: its window in Margin's Space, as read then): None,
/// done; Some(as_member), kept: its frame not given back, its exit from full screen not confirmed, or its window left
/// in Margin's Space or a private Space (`as_member`: its exit not confirmed, so the next launch takes it out of full
/// screen on the current Space). Asked only of a window still open.
pub fn unfinished(in_margin: bool, f: &Facts) -> Option<bool> {
    let stranded = f.private_space || in_margin;
    let still_full = f.exit_unconfirmed && !f.via_copy;
    let keep = (f.frame_changed && (f.window_mode || f.person)) || ((stranded || still_full) && !f.copy_window);
    keep.then_some(still_full)
}

/// A window a row's close revealed and left to the person (closing.rs `Left`: its question unanswered at `quit`, or
/// cancelled), gone since (the person answered later, or closed it): that close finishes as it would have, its app
/// asked to quit (watched) when the close would have quit it (Margin started it, no other host has its app now) and no
/// other window of its app is open (`others_open`: the person's work in it, another revealed one). An app Margin started
/// has no Dock icon on the Mac: left running with no window, nobody sees it again until Margin quits. The OS side reads
/// the facts as it sees the window gone.
pub fn left_gone_quits(f: &Facts, others_open: bool) -> bool {
    quits(f) && !others_open
}

#[cfg(test)]
mod tests;
