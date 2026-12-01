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
    /// Its app's other windows on screen at its window's raised layer while it's raised (the window server's read: the
    /// sheet, the toolbar it forced down), each (x, y, width, height) pt from its box's top left (its pane, else the page
    /// area).
    pub raised: Vec<[f64; 4]>,
    /// The print or save key's run for it (sheet.rs).
    pub sheet_key: SheetKey,
    /// Its window moved for its sheet (sheet.rs `centre_for_sheet`), not put back yet.
    pub moved_for_sheet: bool,
}

/// Margin's backdrop over the whole page area while a sheet is up, opaque, with one hole at the sheet's own box (x, y,
/// width, height, pt from its window's box's top left); none yet: whole.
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
    /// Margin's backdrop over the whole page area, a sheet up (or a window moved for one, not back yet); never with the
    /// bar.
    pub backdrop: Option<Backdrop>,
    /// The sheet the print or save key's run saw is gone (or the window moved for it has no sheet any more): its run's
    /// hold let go.
    pub sheet_over: bool,
    /// Its window, moved for a sheet that's gone, put back where the layout says (the engine's own placing), under the
    /// backdrop.
    pub put_back: bool,
}

impl Chrome {
    /// Nothing drawn over the window (the page given the keys or not).
    pub fn covers_nothing(&self) -> bool {
        self.bar.is_none() && self.dialog.is_none() && self.find.is_none() && self.backdrop.is_none()
    }
}

/// The sheet's own box among the windows its app raised with its window (`Facts::raised`): the largest that isn't a
/// strip (its toolbar, at most `STRIP_MAX_HEIGHT` tall); none: not read yet (the sheet slides down a moment after the
/// window is raised).
pub fn sheet_rect(f: &Facts) -> Option<[f64; 4]> {
    if !f.window_raised {
        return None;
    }
    f.raised
        .iter()
        .filter(|r| r.iter().all(|v| v.is_finite()) && r[2] > 0.0 && r[3] > STRIP_MAX_HEIGHT)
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
    let address = !held && (f.focus == Focus::Address || f.focus == Focus::Elsewhere && f.toolbar_out);
    let height = if f.toolbar_height > 0.0 { f.toolbar_height } else { 52.0 };
    let focus_page = address && f.focus_tries < FOCUS_TRIES;
    let backdrop = (sheet || f.moved_for_sheet).then_some(Backdrop { hole });
    // (Covered while its keys are being handed to its page too: its toolbar takes a moment to slide back up after (the
    // real screen, 2026-11-29 20:33:59: 0.16 s shown again); never once that's given up on. Never a bar for a sheet, nor
    // while its key's sheet is awaited: the screen is frozen then, the backdrop next.)
    let bar = (backdrop.is_none() && !awaited && f.toolbar_out && (!address || focus_page)).then_some(height);
    let dialog = f.dialog.clone().filter(|d| d.coverable && !d.kind.is_empty());
    Chrome {
        focus_page,
        lift: backdrop.is_some() || bar.is_some() || f.window_raised || dialog.as_ref().is_some_and(|d| d.raised),
        bar,
        dialog,
        find: f.find.clone(),
        backdrop,
        sheet_over: (f.sheet_key == SheetKey::Up || f.moved_for_sheet) && !sheet,
        put_back: f.moved_for_sheet && !sheet,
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
        // (A sheet or a dialog holds the window: the field can't have the keys; the toolbar the sheet brought is under
        // Margin's backdrop.)
        let f = Facts { focus: Focus::Address, toolbar_out: true, sheet: true, ..safari() };
        assert_eq!(decide(&f), Chrome { backdrop: Some(Backdrop { hole: None }), lift: true, ..Chrome::default() });
        // (A window not key: its toolbar down with no sheet is its address field's doing; at rest, nothing.)
        let f = Facts { focus: Focus::Elsewhere, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome { focus_page: true, bar: Some(52.0), lift: true, ..Chrome::default() });
        assert_eq!(decide(&Facts { focus: Focus::Elsewhere, ..safari() }), Chrome::default());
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
    fn a_sheet_is_never_a_bar_but_the_backdrop_whole_until_its_box_is_read_then_with_its_hole() {
        // (Accessibility's word, Safari's toolbar down: no bar, the backdrop whole, Margin's window lifted.)
        let f = Facts { toolbar_out: true, sheet: true, focus: Focus::Other, toolbar_height: 50.0, ..safari() };
        assert_eq!(decide(&f), Chrome { backdrop: Some(Backdrop { hole: None }), lift: true, ..Chrome::default() });
        // (Its window raised, Accessibility silent (Safari drawing its preview), the sheet not listed yet: whole; its keys
        // never moved, even read in its address field.)
        let f = Facts { toolbar_out: true, focus: Focus::Address, window_raised: true, ..safari() };
        assert_eq!(decide(&f), Chrome { backdrop: Some(Backdrop { hole: None }), lift: true, ..Chrome::default() });
        // (The sheet listed at the raised layer with the toolbar strip: the hole at the sheet's box only, the strip never.)
        let sheet = [104.0, 52.0, 520.0, 610.0];
        let f = Facts {
            toolbar_out: true,
            window_raised: true,
            focus: Focus::Unread,
            raised: vec![[0.0, 0.0, 728.0, 52.0], sheet, [300.0, 0.0, 20.0, 0.0]],
            ..safari()
        };
        let c = decide(&f);
        assert_eq!(c.backdrop, Some(Backdrop { hole: Some(sheet) }));
        assert_eq!((c.bar, c.lift, c.focus_page, c.sheet_over, c.put_back), (None, true, false, false, false));
        // (Its box read while its window isn't raised (a window of another level): not a sheet's.)
        let f = Facts { raised: vec![sheet], ..safari() };
        assert_eq!(decide(&f), Chrome::default());
    }

    #[test]
    fn the_print_or_save_keys_run_draws_no_bar_and_the_backdrop_from_its_toolbar_down() {
        // (Its key passed, the sheet awaited (the screen frozen): nothing drawn, its keys left where they are.)
        let f = Facts { sheet_key: SheetKey::Awaited, focus: Focus::Address, ..safari() };
        assert_eq!(decide(&f), Chrome::default());
        // (Its toolbar down right after: the sheet's, the backdrop whole, never the bar.)
        let f = Facts { sheet_key: SheetKey::Awaited, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f), Chrome { backdrop: Some(Backdrop { hole: None }), lift: true, ..Chrome::default() });
        let f = Facts { sheet_key: SheetKey::Up, toolbar_out: true, ..safari() };
        assert_eq!(decide(&f).backdrop, Some(Backdrop { hole: None }));
        // (Its sheet gone, its toolbar back up: its hold let go; a window moved for it put back under the backdrop.)
        let f = Facts { sheet_key: SheetKey::Up, ..safari() };
        assert_eq!(decide(&f), Chrome { sheet_over: true, ..Chrome::default() });
        let f = Facts { sheet_key: SheetKey::Up, moved_for_sheet: true, ..safari() };
        assert_eq!(
            decide(&f),
            Chrome {
                backdrop: Some(Backdrop { hole: None }),
                lift: true,
                sheet_over: true,
                put_back: true,
                ..Chrome::default()
            },
            "moved: the backdrop kept while it's put back"
        );
        // (Still up: nothing let go.)
        let f = Facts {
            sheet_key: SheetKey::Up,
            moved_for_sheet: true,
            toolbar_out: true,
            window_raised: true,
            ..safari()
        };
        assert_eq!((decide(&f).sheet_over, decide(&f).put_back), (false, false));
        // (Awaited, not seen: never over, whatever's read.)
        assert!(!decide(&Facts { sheet_key: SheetKey::Awaited, ..safari() }).sheet_over);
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
            raised: vec![[0.0, 0.0, 500.0, 400.0]],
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
        assert_eq!((f.focus, f.toolbar_out, f.focus_tries), (Focus::Address, true, 1));
        assert!(decide(&f).focus_page);
        let out = serde_json::to_value(decide(&Facts { toolbar_out: true, ..safari() })).unwrap();
        assert_eq!(out["bar"], 52.0);
        assert_eq!(out["focusPage"], false);
        assert_eq!(out["backdrop"], serde_json::Value::Null);
        let f: Facts = serde_json::from_str(
            r#"{"safari":true,"visible":true,"windowRaised":true,"raised":[[10,52,500,400]],"sheetKey":"up","movedForSheet":true}"#,
        )
        .unwrap();
        assert_eq!((f.sheet_key, f.moved_for_sheet), (SheetKey::Up, true));
        let out = serde_json::to_value(decide(&f)).unwrap();
        assert_eq!(out["backdrop"], serde_json::json!({ "hole": [10.0, 52.0, 500.0, 400.0] }));
        assert_eq!((out["sheetOver"].clone(), out["putBack"].clone()), (false.into(), false.into()));
    }
}
