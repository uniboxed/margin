//! Safari's own chrome over a hosted window, and what Margin does about it (Tirth, 2026-11-29: Safari's toolbar must
//! never show; its own dialogs and find bar drawn in Margin's theme instead). Any OS's rules; the platform reads the
//! facts (the Mac: Accessibility and the window server) and does what's decided (gives the page the keys, presses
//! Safari's buttons for Margin's), the page draws the covers (ui/behaviors/chrome.ts).
//!
//! What brings Safari's full-screen toolbar down, read on the real screen (2026-11-29, Safari 27.2, macOS 27.2): the
//! keys in its address field (a window Safari made keeps them there) and a sheet (Print, Save As, Export as PDF: the
//! window's toolbar is forced visible while one is up, AppKit's `_enableFullScreenForceVisibleForToolbar:`, no
//! setting). Not `alert`, `confirm`, `prompt` (a card in its tab), the leave-page question (an alert window of its
//! app's) nor Find (a banner at the page's top). So:
//! - the keys in the address field are never left there: the page is given them (Margin's address field, ⌘L and the
//!   palette are Margin's; one in Safari's is always an accident). Only for the window whose keys are read there (its
//!   app's key window): never for one whose keys are `Elsewhere` (another window of its app's is key), whatever its
//!   toolbar does. Giving that one's page the keys makes it key and its sibling the elsewhere one, so two Safari panes of
//!   a split took them from each other at ~30 Hz (the real Mac, 2026-12-19 22:56:21 for 28.8 s and 23:38:24 for 48.1 s,
//!   a clear strip over each read as its toolbar out). Not while a sheet or a dialog holds the window (the field can't
//!   have them then), and at most `FOCUS_TRIES` times in a row (an app that keeps taking them back isn't fought), the
//!   count started again only once they've been read out of its address field for `FOCUS_TRY_HOLD` on end
//!   (`Chrome::tries_reset`): a read of its page between two of the field's never does, so keys going back and forth
//!   run the tries out;
//! - a sheet up (Print, Save As, Export as PDF; from ⌘P or ⌘S, the page's own `print()`, Safari's menu): Margin's
//!   backdrop over the whole page area (every pane of a split), opaque, in its theme's look, with one hole at the
//!   sheet's own box (the window server's read), so only Safari's panel shows, the toolbar it brought down under the
//!   backdrop (Tirth, 2026-11-30: neither Safari's toolbar nor a bar of Margin's). Until the sheet's box is read, the
//!   backdrop whole. A window moved for its sheet (sheet.rs) is put back by the engine's own placing once it's gone,
//!   under the backdrop;
//! - the toolbar down for anything else is covered by Margin's bar, its height: a reason not known yet, and while the
//!   keys are being handed from the address field to the page (it slides back up a moment after); never once that's
//!   given up on (what's typed would go to a field no one sees);
//! - a page dialog Safari draws (`alert`, `confirm`, `prompt`, leave-page) and the find banner: Margin's card and find
//!   bar over them, when Margin's window can cover them (the platform says: a window of a higher level can't be);
//! - Margin's window lifted above Safari's while its backdrop or bar is up or the leave-page question is: a sheet raises Safari's
//!   window and toolbar to the modal panels' level, above Margin's own, as is that question's window;
//!   Safari's own keep the keys, so Return, Escape and typing are Safari's own.
//!
//! Safari only: other apps' toolbars are theirs (docs/MARGIN-APP.md). Nothing for a host that isn't visible.

use serde::{Deserialize, Serialize};

use super::kinds::STRIP_MAX_HEIGHT;

/// Times in a row the page is given the keys back while the address field keeps taking them; then left.
pub const FOCUS_TRIES: u32 = 3;

/// How long a window's keys must be read out of its address field on end before its tries start again (s): a read of its
/// page in between two of the field's (the keys moving back and forth) never starts the count again, so the tries run
/// out.
pub const FOCUS_TRY_HOLD: f64 = 2.0;

/// Where a hosted window's keys are, as its app says.
#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Focus {
    /// Its page (or nothing in particular of it).
    Page,
    /// Its toolbar's address field.
    Address,
    /// A page dialog's (its text field or itself).
    Dialog,
    /// Its find banner's field.
    Find,
    /// Something else of its own (a sheet's field, a button).
    Other,
    /// In another window of its app's: this one's own isn't readable (a window not key keeps its first responder; one
    /// whose toolbar is down with no sheet has it in its address field).
    Elsewhere,
    /// Not read.
    #[default]
    Unread,
}

/// A page dialog Safari draws: `alert`, `confirm`, `prompt` (a card in its tab) or the leave-page question (an alert
/// window of its app's).
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Dialog {
    /// "alert", "confirm", "prompt" or "leave".
    pub kind: String,
    /// Safari's line naming the page that asks ("From “example.com”:"), shown as it is: a page can't pass for Margin.
    pub from: String,
    pub message: String,
    /// A prompt's text, as typed so far.
    pub value: Option<String>,
    /// Its buttons' titles, in Safari's order (the last its default).
    pub buttons: Vec<String>,
    /// Safari's own dialog's box (x, y, width, height, pt from the window's top left): Margin's card covers it whole.
    pub rect: Option<[f64; 4]>,
    /// Margin's window can draw over it (the platform's read: not in a window above the level Margin's can be lifted to).
    pub coverable: bool,
    /// In a window above Margin's own level (the leave-page question is a modal panel's): covered only with Margin's
    /// window lifted.
    pub raised: bool,
}

/// Safari's find banner over the page's top.
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Find {
    pub value: String,
    /// Safari's own count ("1 match", "Not found"), as it says it; empty: none yet.
    pub matches: String,
    /// Its height (pt) from the window's top.
    pub height: f64,
}

/// Where the print or save key's run is for this window (sheet.rs): none, its key passed and its sheet awaited, or its
/// sheet seen (until it's gone).
#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SheetKey {
    #[default]
    None,
    Awaited,
    Up,
}

/// What the platform read of one visible host's window.
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Facts {
    /// A Safari window (the rules here are Safari's).
    pub safari: bool,
    /// Shown in Margin's window now.
    pub visible: bool,
    /// Its full-screen toolbar is out over its window (the window server's read).
    pub toolbar_out: bool,
    /// That toolbar's height (pt).
    pub toolbar_height: f64,
    /// A sheet is up on it.
    pub sheet: bool,
    /// Its window raised above Margin's own level (the window server's read: a sheet raises it to the modal panels'
    /// level, Accessibility can't say so then, Safari busy drawing a print preview).
    pub window_raised: bool,
    pub focus: Focus,
    pub dialog: Option<Dialog>,
    pub find: Option<Find>,
    /// Times in a row its page was just given the keys and its address field took them back.
    pub focus_tries: u32,
    /// Seconds its keys have been read out of its address field (anywhere but there and `Elsewhere`) on end, from the
    /// first such read after the last one there; none: not read out since (or never tried).
    pub out_for: Option<f64>,
    /// Its app's other windows on screen, at any layer (the window server's read: the sheet, the toolbar it forced
    /// down; a sheet stays at its window's own layer when Safari doesn't raise it, the real screen 2026-11-30 22:04),
    /// each (x, y, width, height) pt from its box's top left (its pane, else the page area); Margin's hosted windows
    /// left out.
    pub others: Vec<[f64; 4]>,
    /// Its own window's box, the same way (the sheet hangs from its top).
    pub window: Option<[f64; 4]>,
    /// The print or save key's run for it (sheet.rs).
    pub sheet_key: SheetKey,
    /// Its window moved for its sheet (sheet.rs `centre_for_sheet`), not put back yet.
    pub moved_for_sheet: bool,
}

/// Margin's backdrop over the whole page area while a sheet is up, opaque, with one hole at the sheet's own box (x, y,
/// width, height, pt from its window's box's top left). Only ever drawn with its hole: a backdrop that can't say where
/// the sheet is would hide it (the real screen, 2026-11-30 22:04: the print panel under a whole backdrop).
#[derive(Clone, Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Backdrop {
    pub hole: Option<[f64; 4]>,
}

/// What's done for it: the page given the keys, and the covers Margin's page draws over its box.
#[derive(Clone, Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Chrome {
    pub focus_page: bool,
    /// Margin's bar over the toolbar's band, its height (pt); none: not covered.
    pub bar: Option<f64>,
    pub dialog: Option<Dialog>,
    pub find: Option<Find>,
    /// Margin's window lifted above Safari's own while this holds: a sheet raises Safari's window, its toolbar and the
    /// sheet to the modal panels' level (the real screen, 2026-11-29: layer 8, over Margin's 1), as does the leave-page
    /// question's own window. With the bar from its first moment: Safari raises its window a moment after its toolbar
    /// starts down (19:55: the bar drawn under it for 0.2 s); the page area is a hole, so what's under it still shows.
    pub lift: bool,
    /// Margin's backdrop over the item's own box (its pane in a split, else the page area), a sheet up with Safari's
    /// toolbar down under it (or a window moved for one, not back yet); never with the bar. A sheet with nothing of
    /// Safari's to hide (its windows have no toolbar: SafariBare) has none: the page and a split's other panes stay in
    /// sight (Tirth, 2026-12-20: ⌘S in a split hid every pane but its sheet).
    pub backdrop: Option<Backdrop>,
    /// The sheet's own box while one is up (x, y, width, height, pt from the item's box's top left), read: nothing of
    /// Margin's page is drawn over it (a split's dividers, its panes' rings, loaders and arrows), so a sheet wider or
    /// taller than its pane is never cut by the split's lines (the real Mac, 2026-12-20 16:58:05: Print's panel crossed
    /// by a divider).
    pub sheet: Option<[f64; 4]>,
    /// The sheet the print or save key's run saw is gone (or the window moved for it has no sheet any more): its run's
    /// hold let go.
    pub sheet_over: bool,
    /// Its window, moved for a sheet that's gone, put back where the layout says (the engine's own placing), under the
    /// backdrop.
    pub put_back: bool,
    /// Its tries start again (before this answer's try, if any): its keys read out of its address field for
    /// `FOCUS_TRY_HOLD` on end.
    pub tries_reset: bool,
}

impl Chrome {
    /// Nothing drawn over the window (the page given the keys or not).
    pub fn covers_nothing(&self) -> bool {
        self.bar.is_none()
            && self.dialog.is_none()
            && self.find.is_none()
            && self.backdrop.is_none()
            && self.sheet.is_none()
    }
}

/// How far below its window's top a sheet's top may be (pt): it hangs from the window's top area, below the toolbar the
/// sheet forced down (the real screen, 2026-11-30 22:38: Print's top 156 pt below its window's, 780×623; measured on the
/// recording, 2 px a point).
pub const SHEET_TOP_WITHIN: f64 = 240.0;

/// How far a sheet's middle may be from its window's (pt): AppKit hangs it centred.
pub const SHEET_CENTRED_WITHIN: f64 = 2.0;

/// The sheet's own box among its app's other windows (`Facts::others`): one hanging from its window's top area (its top
/// within `SHEET_TOP_WITHIN` below the window's, its middle within the window's width), taller than a strip (the toolbar
/// is one, at most `STRIP_MAX_HEIGHT`) and shorter than its window (a window its app is making, a pane coming in, is as
/// tall: the real screen, 2026-11-30 22:38:07, taken for a sheet a moment), the largest of those; only while something
/// says a sheet is up (its toolbar forced down, Accessibility's sheet, its window raised, its print or save key's run: a
/// page's own dialog window hangs there too and is Margin's card). None: not read yet.
pub fn sheet_rect(f: &Facts) -> Option<[f64; 4]> {
    // (Its print or save key's run, awaited or its sheet up, says so too: a Safari with no toolbar keeps its tile's layer
    // and Accessibility can't answer while Safari draws a print preview, so its sheet read as gone between two looks and
    // back 27 ms later, Margin's lines over it a moment (the real Mac, 2026-12-20 17:44:38). Only windows new since its
    // key are listed then.)
    if !(f.toolbar_out || f.sheet || f.window_raised || f.sheet_key != SheetKey::None) {
        return None;
    }
    let w = f.window?;
    f.others
        .iter()
        // (As tall as its window or taller only when centred on it, as AppKit hangs a sheet: a pane's window shorter
        // than its sheet (the real Mac, 2026-12-20 16:58:05: Print's panel 490 pt under a 445-pt pane) still has one; a
        // window its app is making is placed anywhere.)
        .filter(|r| {
            let centred = ((r[0] + r[2] / 2.0) - (w[0] + w[2] / 2.0)).abs() <= SHEET_CENTRED_WITHIN;
            r.iter().all(|v| v.is_finite())
                && r[2] > 0.0
                && r[3] > STRIP_MAX_HEIGHT
                && (r[3] < w[3] * 0.9 || centred && r[2] < w[2])
        })
        .filter(|r| {
            let middle = r[0] + r[2] / 2.0;
            middle >= w[0] && middle <= w[0] + w[2] && r[1] >= w[1] - 2.0 && r[1] <= w[1] + SHEET_TOP_WITHIN
        })
        .max_by(|a, b| (a[2] * a[3]).total_cmp(&(b[2] * b[3])))
        .copied()
}

pub fn decide(f: &Facts) -> Chrome {
    if !f.safari || !f.visible {
        return Chrome::default();
    }
    let hole = sheet_rect(f);
    // (A sheet up: Accessibility's word, its window raised (the window server's: Accessibility can't answer while Safari
    // draws a print preview), its box read, or its toolbar down right after its print or save key was passed.)
    let sheet = f.sheet || f.window_raised || hole.is_some() || f.sheet_key != SheetKey::None && f.toolbar_out;
    let awaited = f.sheet_key == SheetKey::Awaited;
    let held = sheet || awaited || f.dialog.is_some();
    // (Its own keys read in its address field only: a window whose keys are elsewhere isn't its app's key one, and
    // giving its page them would take them from the window that is.)
    let address = !held && f.focus == Focus::Address;
    let height = if f.toolbar_height > 0.0 { f.toolbar_height } else { 52.0 };
    let reset = tries_reset(f);
    let focus_page = address && (if reset { 0 } else { f.focus_tries }) < FOCUS_TRIES;
    // (The backdrop only with its hole: never over a sheet it can't place. Till then, Margin's bar over the toolbar. Only
    // while Safari's toolbar is down under the sheet, or its window moved for it isn't back: nothing else of Safari's to
    // hide, the page stays in sight, the sheet's box kept clear of Margin's lines.)
    let sheet_box = hole.filter(|_| sheet || f.moved_for_sheet);
    let backdrop = sheet_box.filter(|_| f.toolbar_out || f.moved_for_sheet).map(|h| Backdrop { hole: Some(h) });
    // (Covered while its keys are being handed to its page too: its toolbar takes a moment to slide back up after (the
    // real screen, 2026-11-29 20:33:59: 0.16 s shown again); never once that's given up on. Never a bar for a sheet, nor
    // while its key's sheet is awaited: the screen is frozen then, the backdrop next.)
    let bar = (backdrop.is_none() && !awaited && f.toolbar_out && (!address || focus_page)).then_some(height);
    let dialog = f.dialog.clone().filter(|d| d.coverable && !d.kind.is_empty());
    Chrome {
        focus_page,
        // (A sheet raised with nothing to cover: Safari's own above Margin's window, as it raises it; never Margin's
        // window over it, which would hide what's outside the page's holes.)
        lift: backdrop.is_some()
            || bar.is_some()
            || f.window_raised && !(sheet && f.dialog.is_none())
            || dialog.as_ref().is_some_and(|d| d.raised),
        bar,
        dialog,
        find: f.find.clone(),
        backdrop,
        sheet: sheet_box,
        sheet_over: (f.sheet_key == SheetKey::Up || f.moved_for_sheet) && !sheet,
        put_back: f.moved_for_sheet && !sheet,
        tries_reset: reset,
    }
}

/// Whether a window's tries start again (`Chrome::tries_reset`): only once its keys have been read out of its address
/// field for `FOCUS_TRY_HOLD` on end (the read now may be the field's again: a person's next accidental click, minutes
/// on). Any window, any app: the count, and how long they've been out, are the platform's.
pub fn tries_reset(f: &Facts) -> bool {
    f.focus_tries > 0 && f.out_for.is_some_and(|s| s >= FOCUS_TRY_HOLD)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn safari() -> Facts {
        Facts { safari: true, visible: true, focus: Focus::Page, toolbar_height: 52.0, ..Facts::default() }
    }

    fn dialog(kind: &str, coverable: bool) -> Dialog {
        Dialog {
            kind: kind.into(),
            from: "From “example.com”:".into(),
            message: "Delete this?".into(),
            value: None,
            buttons: vec!["Cancel".into(), "OK".into()],
            rect: Some([397.0, 417.0, 440.0, 99.0]),
            coverable,
            raised: false,
        }
    }

    #[test]
    fn the_address_field_never_keeps_the_keys_covered_only_while_theyre_handed_back() {
        let f = Facts { focus: Focus::Address, toolbar_out: true, ..safari() };
        assert_eq!(
            decide(&f),
            Chrome { focus_page: true, bar: Some(52.0), lift: true, ..Chrome::default() },
            "the page given the keys, its toolbar covered meanwhile (it slides back up a moment after)"
        );
        // (One that keeps taking them back: left after FOCUS_TRIES, then never covered: what's typed shows.)
        let f = Facts { focus_tries: FOCUS_TRIES, ..f };
        assert_eq!(decide(&f), Chrome::default());
        // (A sheet or a dialog holds the window: the field can't have the keys; the toolbar the sheet brought under
        // Margin's bar till the sheet's box is read.)
        let f = Facts { focus: Focus::Address, toolbar_out: true, sheet: true, ..safari() };
        assert_eq!(decide(&f), Chrome { bar: Some(52.0), lift: true, ..Chrome::default() });
        // (A window not key, its toolbar down: never its page given the keys (they'd be taken from the key window); its
        // toolbar covered as one down for a reason not known; at rest, nothing.)
        let f = Facts { focus: Focus::Elsewhere, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome { bar: Some(52.0), lift: true, ..Chrome::default() });
        assert_eq!(decide(&Facts { focus: Focus::Elsewhere, ..safari() }), Chrome::default());
    }

    /// Two Safari panes of one split, each with a strip read as its toolbar out (the real Mac, 2026-12-19 22:56:21: a
    /// clear 32-pt one), the keys moving between them as a page given them makes its window key. Played as the platform
    /// plays it: each look reads both, the one whose page is given the keys becomes key, and the platform hands them back
    /// (or doesn't: its read can race the move). Before, the one not key (`Elsewhere`) had its page given them, so they
    /// went back and forth for good; a try's count started again at every read of its page.
    #[test]
    fn two_panes_never_take_the_keys_from_each_other() {
        let mut key = 0usize;
        let mut tries = [0u32; 2];
        let mut given = 0;
        for _ in 0..200 {
            let facts: Vec<Facts> = (0..2)
                .map(|i| Facts {
                    focus: if i == key { Focus::Page } else { Focus::Elsewhere },
                    toolbar_out: true,
                    focus_tries: tries[i],
                    ..safari()
                })
                .collect();
            for (i, f) in facts.iter().enumerate() {
                let c = decide(f);
                if c.focus_page {
                    tries[i] += 1;
                    given += 1;
                    key = i; // (its window made key; the hand-back raced and lost)
                } else if c.tries_reset {
                    tries[i] = 0;
                }
            }
        }
        assert_eq!(given, 0, "a pane whose keys are elsewhere never has its page given them");
    }

    /// The keys read in its address field and in its page in turn, ~33 ms apart (something putting them back each
    /// time), played as the platform keeps the count: its page given them `FOCUS_TRIES` times, then left for good. Before,
    /// each read of its page started the count again, so they were given 1 961 times in the real Mac's 77 s.
    #[test]
    fn a_window_whose_keys_go_back_and_forth_is_tried_focus_tries_times_then_left() {
        // (The platform's part: the count, and since when the keys have been read out of the field.)
        struct Platform {
            tries: u32,
            out_at: Option<f64>,
            given: Vec<f64>,
        }
        impl Platform {
            fn read(&mut self, t: f64, focus: Focus) {
                let f = Facts {
                    focus,
                    toolbar_out: focus == Focus::Address,
                    focus_tries: self.tries,
                    out_for: self.out_at.map(|at| t - at),
                    ..safari()
                };
                let c = decide(&f);
                if c.tries_reset {
                    self.tries = 0;
                }
                if c.focus_page {
                    self.tries += 1;
                    self.given.push(t);
                }
                if matches!(focus, Focus::Address | Focus::Elsewhere) {
                    self.out_at = None;
                } else if self.out_at.is_none() {
                    self.out_at = Some(t);
                }
            }
        }
        let mut p = Platform { tries: 0, out_at: None, given: vec![] };
        let mut t = 0.0;
        for n in 0..3000 {
            p.read(t, if n % 2 == 0 { Focus::Address } else { Focus::Page });
            t += 0.033;
        }
        assert_eq!(p.given.len(), FOCUS_TRIES as usize, "{:?}", p.given);
        // (Given up, the keys left in the field (a person typing there): never taken again, however long.)
        for _ in 0..100 {
            p.read(t, Focus::Address);
            t += 5.0;
        }
        assert_eq!(p.given.len(), FOCUS_TRIES as usize);
        // (Out of the field for the hold on end, then back in it (a person's next accidental click, minutes on): tried
        // again, the count started over.)
        p.read(t, Focus::Page);
        t += 300.0;
        p.read(t, Focus::Address);
        assert_eq!((p.given.len(), p.tries), (FOCUS_TRIES as usize + 1, 1));
        // (The rule itself.)
        let f = Facts { focus: Focus::Page, focus_tries: FOCUS_TRIES, out_for: Some(FOCUS_TRY_HOLD), ..safari() };
        assert!(decide(&f).tries_reset);
        assert!(
            !decide(&Facts { out_for: Some(FOCUS_TRY_HOLD - 0.01), ..f.clone() }).tries_reset,
            "out for less: kept"
        );
        assert!(!decide(&Facts { out_for: None, ..f.clone() }).tries_reset, "not read out since: kept");
        let back = decide(&Facts { focus: Focus::Address, toolbar_out: true, ..f.clone() });
        assert!(back.tries_reset && back.focus_page, "back in the field after the hold: tried again at once");
        assert!(!decide(&Facts { focus_tries: 0, ..f }).tries_reset, "nothing to start again");
    }

    #[test]
    fn a_toolbar_down_for_a_reason_not_known_is_covered_its_height() {
        // (Down for a reason not known (no sheet read, its window not raised, its keys not in its address field): covered
        // by the bar; no height read: 52.)
        let f = Facts { toolbar_out: true, toolbar_height: 0.0, ..safari() };
        assert_eq!(
            (decide(&f).bar, decide(&f).lift, decide(&f).backdrop),
            (Some(52.0), true, None),
            "no sheet: lifted with the bar all the same (Safari raises its window a moment after its toolbar starts down)"
        );
        let f = Facts { toolbar_out: true, toolbar_height: 50.0, ..safari() };
        assert_eq!(decide(&f).bar, Some(50.0));
        assert_eq!(decide(&safari()), Chrome::default(), "at rest: nothing");
    }

    #[test]
    fn a_sheet_gets_the_backdrop_only_with_its_hole_till_then_the_bar() {
        // (A sheet up, its box not read yet: never a backdrop that would hide it; Margin's bar over the toolbar.)
        let f = Facts { toolbar_out: true, sheet: true, focus: Focus::Other, toolbar_height: 50.0, ..safari() };
        assert_eq!(decide(&f), Chrome { bar: Some(50.0), lift: true, ..Chrome::default() });
        let f = Facts { toolbar_out: true, focus: Focus::Address, window_raised: true, ..safari() };
        assert_eq!(decide(&f), Chrome { bar: Some(52.0), lift: true, ..Chrome::default() }, "its keys never moved");
        // (The real screen, 2026-11-30 22:04: its window 270,41 1234×933 and the print panel 780×623 below the toolbar,
        // both at the normal layer, never raised: the hole at the panel, the toolbar strip never the sheet.)
        let window = [10.0, 0.0, 1234.0, 933.0];
        let panel = [237.0, 52.0, 780.0, 623.0];
        let f = Facts {
            toolbar_out: true,
            focus: Focus::Unread,
            window: Some(window),
            others: vec![[10.0, 0.0, 1234.0, 52.0], panel, [300.0, 0.0, 20.0, 0.0]],
            ..safari()
        };
        let c = decide(&f);
        assert_eq!(c.backdrop, Some(Backdrop { hole: Some(panel) }));
        assert_eq!((c.bar, c.lift, c.focus_page, c.sheet_over, c.put_back), (None, true, false, false, false));
        // (Raised to the modal layer, as Safari does for some: the same.)
        let f = Facts { window_raised: true, ..f };
        assert_eq!(decide(&f).backdrop, Some(Backdrop { hole: Some(panel) }));
    }

    /// Safari's windows with no toolbar (SafariBare), a pane of a split: Print's panel hangs from its window's top, its
    /// toolbar never comes down (the real Mac, 2026-12-20 16:58:05). Nothing of Safari's to hide: no backdrop (it hid
    /// every pane but the sheet), Margin's window not lifted over it, its box said so the page keeps its lines off it.
    #[test]
    fn a_sheet_with_no_toolbar_down_keeps_the_page_in_sight_and_its_box_clear() {
        let window = [0.0, 0.0, 1412.0, 445.0];
        let panel = [316.0, 0.0, 780.0, 490.0];
        let f = Facts { sheet: true, focus: Focus::Other, window: Some(window), others: vec![panel], ..safari() };
        let c = decide(&f);
        assert!(!c.covers_nothing());
        assert_eq!((c.backdrop, c.sheet, c.bar, c.lift), (None, Some(panel), None, false));
        // (Raised to the modal layer by Safari: still Safari's own above, Margin's window not lifted over it.)
        let c = decide(&Facts { window_raised: true, sheet: false, ..f.clone() });
        assert_eq!((c.backdrop, c.sheet, c.lift), (None, Some(panel), false));
        // (Its toolbar down under it, as before: the backdrop with its hole, lifted.)
        let c = decide(&Facts { toolbar_out: true, ..f.clone() });
        assert_eq!((c.backdrop, c.sheet, c.lift), (Some(Backdrop { hole: Some(panel) }), Some(panel), true));
        // (Its print key's sheet up, nothing else saying so (Accessibility can't while Safari draws its print preview, the
        // real Mac 2026-12-20 17:44:38): its box still read, never gone between two looks.)
        let c = decide(&Facts { sheet: false, sheet_key: SheetKey::Up, ..f.clone() });
        assert_eq!((c.sheet, c.sheet_over, c.lift), (Some(panel), false, false));
        // (Gone: nothing, and the run's hold let go.)
        let c = decide(&Facts { sheet: false, others: vec![], sheet_key: SheetKey::Up, ..f });
        assert_eq!((c.sheet, c.sheet_over, c.lift), (None, true, false));
        // (Raised, its box not read yet, no toolbar down: Safari's own above, nothing drawn; the leave-page question's
        // raised window: covered, lifted as before.)
        assert_eq!(decide(&Facts { window_raised: true, ..safari() }), Chrome::default());
        let leave = Dialog { raised: true, ..dialog("leave", true) };
        assert!(decide(&Facts { window_raised: true, focus: Focus::Dialog, dialog: Some(leave), ..safari() }).lift);
    }

    #[test]
    fn the_sheets_box_is_the_window_hanging_from_its_windows_top_only_while_a_sheet_is_up() {
        let window = [10.0, 0.0, 1234.0, 933.0];
        let panel = [237.0, 52.0, 780.0, 623.0];
        let up = Facts { toolbar_out: true, window: Some(window), others: vec![panel], ..safari() };
        assert_eq!(sheet_rect(&up), Some(panel));
        // (Nothing says a sheet is up: a page's own dialog window hangs there too, Margin's card's.)
        assert_eq!(sheet_rect(&Facts { toolbar_out: false, ..up.clone() }), None);
        // (The real screen, 2026-11-30 22:38: Print's top 156 pt below its window's: its sheet.)
        let real = [227.0, 156.0, 780.0, 623.0];
        assert_eq!(sheet_rect(&Facts { others: vec![real], ..up.clone() }), Some(real));
        // (Not hanging from its top area: further down, or beside its window.)
        assert_eq!(sheet_rect(&Facts { others: vec![[237.0, 300.0, 780.0, 500.0]], ..up.clone() }), None);
        // (As tall as its window: a window its app is making (a pane coming in), never a sheet.)
        assert_eq!(sheet_rect(&Facts { others: vec![[0.0, 0.0, 613.0, 933.0]], ..up.clone() }), None);
        assert_eq!(sheet_rect(&Facts { others: vec![[1300.0, 52.0, 400.0, 400.0]], ..up.clone() }), None);
        // (A strip isn't one; with no box of its own window: none.)
        assert_eq!(sheet_rect(&Facts { others: vec![[10.0, 0.0, 1234.0, 52.0]], ..up.clone() }), None);
        assert_eq!(sheet_rect(&Facts { window: None, ..up.clone() }), None);
        // (Taller than its window, centred on it, narrower: a short pane's sheet (the real Mac, 2026-12-20); as tall and
        // off its middle, or as wide: never.)
        let short = [0.0, 0.0, 1412.0, 445.0];
        let print = [316.0, 3.0, 780.0, 490.0];
        assert_eq!(sheet_rect(&Facts { window: Some(short), others: vec![print], ..up.clone() }), Some(print));
        assert_eq!(
            sheet_rect(&Facts { window: Some(short), others: vec![[100.0, 3.0, 780.0, 490.0]], ..up.clone() }),
            None
        );
        assert_eq!(
            sheet_rect(&Facts { window: Some(short), others: vec![[0.0, 0.0, 1412.0, 445.0]], ..up.clone() }),
            None
        );
        // (Of two hanging there: the larger.)
        let small = [500.0, 52.0, 200.0, 100.0];
        assert_eq!(sheet_rect(&Facts { others: vec![small, panel], ..up }), Some(panel));
    }

    #[test]
    fn the_print_or_save_keys_run_draws_nothing_while_awaited_and_the_bar_till_its_box_is_read() {
        // (Its key passed, the sheet awaited (the screen frozen): nothing drawn, its keys left where they are.)
        let f = Facts { sheet_key: SheetKey::Awaited, focus: Focus::Address, ..safari() };
        assert_eq!(decide(&f), Chrome::default());
        let f = Facts { sheet_key: SheetKey::Awaited, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome::default(), "still awaited: the screen frozen, nothing drawn yet");
        // (Up, its box not read: the bar; read: the backdrop with its hole.)
        let f = Facts { sheet_key: SheetKey::Up, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome { bar: Some(52.0), lift: true, ..Chrome::default() });
        let f = Facts { window: Some([0.0, 0.0, 800.0, 900.0]), others: vec![[100.0, 52.0, 600.0, 500.0]], ..f };
        assert_eq!(decide(&f).backdrop, Some(Backdrop { hole: Some([100.0, 52.0, 600.0, 500.0]) }));
    }

    #[test]
    fn the_address_fields_bar_is_unchanged_by_the_sheet_rules() {
        let f = Facts { focus: Focus::Address, toolbar_out: true, ..safari() };
        let c = decide(&f);
        assert_eq!(
            (c.bar, c.backdrop, c.focus_page),
            (Some(52.0), None, true),
            "the address field's own: the bar, no backdrop"
        );
    }

    #[test]
    fn page_dialogs_and_find_are_drawn_by_margin_only_where_it_can_cover_them() {
        let d = dialog("confirm", true);
        let f = Facts { focus: Focus::Dialog, dialog: Some(d.clone()), ..safari() };
        assert_eq!(decide(&f).dialog, Some(d));
        assert!(!decide(&f).lift);
        let f = Facts { focus: Focus::Dialog, dialog: Some(dialog("leave", false)), ..safari() };
        assert_eq!(decide(&f).dialog, None, "in a window above where Margin's can be lifted: Safari's own");
        let leave = Dialog { raised: true, ..dialog("leave", true) };
        let f = Facts { focus: Focus::Dialog, dialog: Some(leave.clone()), ..safari() };
        assert_eq!(
            (decide(&f).dialog, decide(&f).lift),
            (Some(leave), true),
            "a modal panel's: covered, Margin's window lifted"
        );
        let find = Find { value: "abc".into(), matches: "1 match".into(), height: 43.0 };
        let f = Facts { focus: Focus::Find, find: Some(find.clone()), ..safari() };
        assert_eq!(decide(&f), Chrome { find: Some(find), ..Chrome::default() });
    }

    #[test]
    fn nothing_for_other_apps_or_a_window_not_shown() {
        let f = Facts { safari: false, focus: Focus::Address, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome::default());
        let sheet = Facts {
            safari: false,
            sheet: true,
            window_raised: true,
            window: Some([0.0, 0.0, 600.0, 800.0]),
            others: vec![[0.0, 52.0, 500.0, 400.0]],
            sheet_key: SheetKey::Up,
            moved_for_sheet: true,
            ..safari()
        };
        assert_eq!(decide(&sheet), Chrome::default(), "another app's sheet: its own");
        assert_eq!(decide(&Facts { visible: false, safari: true, ..sheet }), Chrome::default());
        let f = Facts { visible: false, focus: Focus::Address, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome::default());
    }

    #[test]
    fn facts_read_from_the_platforms_json() {
        let f: Facts = serde_json::from_str(
            r#"{"safari":true,"visible":true,"toolbarOut":true,"toolbarHeight":52,"focus":"address","focusTries":1}"#,
        )
        .unwrap();
        assert_eq!((f.focus, f.toolbar_out, f.focus_tries, f.out_for), (Focus::Address, true, 1, None));
        assert!(decide(&f).focus_page);
        let f: Facts =
            serde_json::from_str(r#"{"safari":true,"visible":true,"focus":"page","focusTries":2,"outFor":2.5}"#)
                .unwrap();
        assert_eq!(f.out_for, Some(2.5));
        assert_eq!(serde_json::to_value(decide(&f)).unwrap()["triesReset"], true);
        let out = serde_json::to_value(decide(&Facts { toolbar_out: true, ..safari() })).unwrap();
        assert_eq!(out["bar"], 52.0);
        assert_eq!(out["focusPage"], false);
        assert_eq!(out["backdrop"], serde_json::Value::Null);
        let f: Facts = serde_json::from_str(
            r#"{"safari":true,"visible":true,"windowRaised":true,"window":[0,0,600,900],"others":[[10,52,500,400]],"sheetKey":"up","movedForSheet":true}"#,
        )
        .unwrap();
        assert_eq!((f.sheet_key, f.moved_for_sheet), (SheetKey::Up, true));
        let out = serde_json::to_value(decide(&f)).unwrap();
        assert_eq!(out["backdrop"], serde_json::json!({ "hole": [10.0, 52.0, 500.0, 400.0] }));
        assert_eq!((out["sheetOver"].clone(), out["putBack"].clone()), (false.into(), false.into()));
    }
}
