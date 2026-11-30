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
//! - the keys in the address field are never left there (nor a toolbar down with no sheet over a window whose keys
//!   aren't readable, one not key: its address field has them): the page is given them (Margin's address field, ⌘L and the
//!   palette are Margin's; one in Safari's is always an accident). Not while a sheet or a dialog holds the window (the
//!   field can't have them then), and at most `FOCUS_TRIES` times in a row (an app that keeps taking them back isn't
//!   fought);
//! - the toolbar down is covered by Margin's bar, its height: for a sheet, a reason not known yet, and while the keys
//!   are being handed from the address field to the page (it slides back up a moment after); never once that's given
//!   up on (what's typed would go to a field no one sees);
//! - a page dialog Safari draws (`alert`, `confirm`, `prompt`, leave-page) and the find banner: Margin's card and find
//!   bar over them, when Margin's window can cover them (the platform says: a window of a higher level can't be);
//! - Margin's window lifted above Safari's while its bar is up or the leave-page question is: a sheet raises Safari's
//!   window and toolbar to the modal panels' level, above Margin's own, as is that question's window;
//!   Safari's own keep the keys, so Return, Escape and typing are Safari's own.
//!
//! Safari only: other apps' toolbars are theirs (docs/MARGIN-APP.md). Nothing for a host that isn't visible.

use serde::{Deserialize, Serialize};

/// Times in a row the page is given the keys back while the address field keeps taking them; then left.
pub const FOCUS_TRIES: u32 = 3;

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
}

impl Chrome {
    /// Nothing drawn over the window (the page given the keys or not).
    pub fn covers_nothing(&self) -> bool {
        self.bar.is_none() && self.dialog.is_none() && self.find.is_none()
    }
}

pub fn decide(f: &Facts) -> Chrome {
    if !f.safari || !f.visible {
        return Chrome::default();
    }
    let held = f.sheet || f.window_raised || f.dialog.is_some();
    let address = !held && (f.focus == Focus::Address || f.focus == Focus::Elsewhere && f.toolbar_out);
    let height = if f.toolbar_height > 0.0 { f.toolbar_height } else { 52.0 };
    let focus_page = address && f.focus_tries < FOCUS_TRIES;
    // (Covered while its keys are being handed to its page too: its toolbar takes a moment to slide back up after (the
    // real screen, 2026-11-29 20:33:59: 0.16 s shown again); never once that's given up on.)
    let bar = (f.toolbar_out && (!address || focus_page)).then_some(height);
    let dialog = f.dialog.clone().filter(|d| d.coverable && !d.kind.is_empty());
    Chrome {
        focus_page,
        lift: bar.is_some() || f.window_raised || dialog.as_ref().is_some_and(|d| d.raised),
        bar,
        dialog,
        find: f.find.clone(),
    }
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
        // (A sheet or a dialog holds the window: the field can't have the keys; the toolbar the sheet brought is covered.)
        let f = Facts { focus: Focus::Address, toolbar_out: true, sheet: true, ..safari() };
        assert_eq!(decide(&f), Chrome { bar: Some(52.0), lift: true, ..Chrome::default() });
        // (A window not key: its toolbar down with no sheet is its address field's doing; at rest, nothing.)
        let f = Facts { focus: Focus::Elsewhere, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome { focus_page: true, bar: Some(52.0), lift: true, ..Chrome::default() });
        assert_eq!(decide(&Facts { focus: Focus::Elsewhere, ..safari() }), Chrome::default());
    }

    #[test]
    fn a_toolbar_down_for_a_sheet_or_anything_else_is_covered_its_height() {
        let f = Facts {
            toolbar_out: true,
            sheet: true,
            focus: Focus::Other,
            toolbar_height: 50.0,
            window_raised: true,
            ..safari()
        };
        assert_eq!(
            (decide(&f).bar, decide(&f).lift),
            (Some(50.0), true),
            "a sheet's: Margin's window lifted over Safari's raised one"
        );
        // (The sheet unread, Safari busy drawing its preview: its window raised is enough; its keys never moved then, even
        // read in its address field.)
        let f = Facts { toolbar_out: true, focus: Focus::Unread, window_raised: true, ..safari() };
        assert_eq!((decide(&f).bar, decide(&f).lift), (Some(52.0), true));
        let f = Facts { toolbar_out: true, focus: Focus::Address, window_raised: true, ..safari() };
        assert_eq!(decide(&f), Chrome { bar: Some(52.0), lift: true, ..Chrome::default() });
        // (Down for a reason not known: covered too; no height read: 52.)
        let f = Facts { toolbar_out: true, toolbar_height: 0.0, ..safari() };
        assert_eq!(
            (decide(&f).bar, decide(&f).lift),
            (Some(52.0), true),
            "no sheet: lifted with the bar all the same (Safari raises its window a moment after its toolbar starts down)"
        );
        assert_eq!(decide(&safari()), Chrome::default(), "at rest: nothing");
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
        let f = Facts { visible: false, focus: Focus::Address, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome::default());
    }

    #[test]
    fn facts_read_from_the_platforms_json() {
        let f: Facts = serde_json::from_str(
            r#"{"safari":true,"visible":true,"toolbarOut":true,"toolbarHeight":52,"focus":"address","focusTries":1}"#,
        )
        .unwrap();
        assert_eq!((f.focus, f.toolbar_out, f.focus_tries), (Focus::Address, true, 1));
        assert!(decide(&f).focus_page);
        let out = serde_json::to_value(decide(&Facts { toolbar_out: true, ..safari() })).unwrap();
        assert_eq!(out["bar"], 52.0);
        assert_eq!(out["focusPage"], false);
    }
}
