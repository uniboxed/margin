//! An app's windows other than the hosted one, as every OS reads them (HostEngine `situation`): the one host speaking
//! for an app's leftovers and strips, which leftover may be closed, and the replacement main window a shown host
//! adopts. Pure rules over plain facts; macOS's own ideas (Margin's Space being the current one, Accessibility's
//! listing, window numbers in the order they were made) come in as facts each OS answers.

use serde::Deserialize;

use super::kinds::WindowPlace;
use super::reconciler::Other;

/// One host of an app, for the speaker: its id (the shell's), whether it's the one shown (shown, and the focused one),
/// whether it's visible in Margin's page area.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Speaking<'a> {
    pub id: &'a str,
    pub shown: bool,
    pub visible: bool,
}

/// The one host of an app that speaks for its leftovers and strips (only one acts on them, never two at once): the
/// one shown, else the visible one with the lowest id, else the one with the lowest id. None: no host.
pub fn speaker<'a>(hosts: impl IntoIterator<Item = Speaking<'a>>) -> Option<&'a str> {
    let mut visible: Option<&'a str> = None;
    let mut any: Option<&'a str> = None;
    for h in hosts {
        if h.shown {
            return Some(h.id);
        }
        let lower =
            |was: Option<&'a str>| Some(was.map_or(h.id, |w| if h.id.as_bytes() < w.as_bytes() { h.id } else { w }));
        if h.visible {
            visible = lower(visible);
        }
        any = lower(any);
    }
    visible.or(any)
}

/// A leftover window of the hosted app's (kinds' `leftover`), not another host's, not parked by Margin already.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Leftover {
    pub number: i64,
    pub place: WindowPlace,
    #[serde(default)]
    pub on_screen: Option<bool>,
    /// Made before the window Margin hosts (restored at its app's launch). The Mac answers by window number (a lower
    /// one made earlier); an OS whose handles aren't ordered so answers from its own record of when each appeared.
    pub made_before: bool,
    /// Read by the OS's accessibility layer (the Mac's Accessibility: on the current Space only), so its close is
    /// pressed, not guessed.
    pub accessible: bool,
    /// One Margin opened only to wake its app: its own close's (the Mac's HostedSession closes it, parkWoken parks it).
    #[serde(default)]
    pub woken: bool,
}

/// A leftover's close needs whether its app keeps its windows at quit, not read yet: the shell reads it and asks again
/// (read only when a leftover could be closed otherwise: the Mac reads it from the app's preferences on disk).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AskKeeps;

/// The leftovers the reconciler acts on, in the order given (one woken by Margin left out), each closable only when
/// that's harmless and surely not the window the person wants: made before the hosted one, in Margin's Space, Margin's
/// Space the current one (`margin_current`), read by accessibility, its app discarding its windows at quit (`keeps`:
/// None, not read). Any other is parked: a twin, a launch window, one that may be the app's real main window.
pub fn leftovers(list: &[Leftover], margin_current: bool, keeps: Option<bool>) -> Result<Vec<Other>, AskKeeps> {
    let list = || list.iter().filter(|l| !l.woken);
    // (Every condition but its app's own, so its app is read only when a close turns on it.)
    let could = |l: &Leftover| l.made_before && l.place == WindowPlace::Margin && margin_current && l.accessible;
    let discards = match keeps {
        Some(k) => !k,
        None if list().any(could) => return Err(AskKeeps),
        None => false,
    };
    Ok(list()
        .map(|l| Other {
            number: l.number,
            place: l.place,
            on_screen: l.on_screen,
            closable: could(l) && discards,
            home: None,
            toolbar_of: None,
        })
        .collect())
}

/// Another main window of the hosted app's (not its hosted one, not another host's or its tile's), in the OS's order.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Main {
    pub number: i64,
    pub place: WindowPlace,
    #[serde(default)]
    pub on_screen: Option<bool>,
}

/// The window a host adopts when its own is replaced (`hosted_main`: its window still its app's main one) or gone: the
/// first other main window that's placed somewhere or on screen.
pub fn replacement(hosted_main: bool, gone: bool, mains: &[Main]) -> Option<i64> {
    if hosted_main && !gone {
        return None;
    }
    // (The first other main window, as the app's model lists them, and only if it's placed or on screen: never one
    // further down the list, as HostEngine's `situation` always chose.)
    mains.first().filter(|m| m.place.placed() || m.on_screen == Some(true)).map(|m| m.number)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn h(id: &str, shown: bool, visible: bool) -> Speaking<'_> {
        Speaking { id, shown, visible }
    }

    #[test]
    fn the_one_shown_speaks_for_its_app() {
        let hosts = [h("a", false, true), h("c", true, true), h("b", false, false)];
        assert_eq!(speaker(hosts), Some("c"));
    }

    #[test]
    fn else_the_visible_one_with_the_lowest_id_then_the_lowest_id() {
        assert_eq!(speaker([h("h3", false, false), h("h2", false, true), h("h9", false, true)]), Some("h2"));
        assert_eq!(speaker([h("h3", false, false), h("h1", false, false), h("h2", false, false)]), Some("h1"));
        assert_eq!(
            speaker([h("b", false, false), h("a", false, false), h("c", false, true)]),
            Some("c"),
            "visible first"
        );
        assert_eq!(speaker(std::iter::empty()), None);
        assert_eq!(speaker([h("x", false, false)]), Some("x"), "alone: it speaks");
    }

    #[test]
    fn ids_tie_by_their_bytes_as_the_shell_orders_them() {
        assert_eq!(
            speaker([h("h10", false, true), h("h9", false, true)]),
            Some("h10"),
            "a string's order, not a number's"
        );
        assert_eq!(speaker([h("B", false, false), h("a", false, false)]), Some("B"));
    }

    fn left(number: i64) -> Leftover {
        Leftover {
            number,
            place: WindowPlace::Margin,
            on_screen: Some(true),
            made_before: true,
            accessible: true,
            woken: false,
        }
    }

    fn closable(list: &[Leftover], current: bool, keeps: Option<bool>) -> Vec<(i64, bool)> {
        leftovers(list, current, keeps).unwrap().iter().map(|o| (o.number, o.closable)).collect()
    }

    #[test]
    fn a_leftover_is_closed_only_when_every_condition_holds() {
        assert_eq!(closable(&[left(4)], true, Some(false)), vec![(4, true)]);
        let later = Leftover { made_before: false, ..left(4) };
        assert_eq!(closable(&[later], true, Some(false)), vec![(4, false)], "made later: never closed");
        let away = Leftover { place: WindowPlace::Desktop, ..left(4) };
        assert_eq!(closable(&[away], true, Some(false)), vec![(4, false)], "not in Margin's Space");
        assert_eq!(closable(&[left(4)], false, Some(false)), vec![(4, false)], "Margin's Space not the current one");
        let unread = Leftover { accessible: false, ..left(4) };
        assert_eq!(closable(&[unread], true, Some(false)), vec![(4, false)], "not read by accessibility");
        assert_eq!(closable(&[left(4)], true, Some(true)), vec![(4, false)], "its app keeps its windows at quit");
    }

    #[test]
    fn a_leftover_keeps_its_facts_and_order_and_one_woken_is_left_out() {
        let woken = Leftover { woken: true, ..left(3) };
        let parked = Leftover { place: WindowPlace::Nowhere, on_screen: None, ..left(9) };
        let got = leftovers(&[left(5), woken, parked], true, Some(false)).unwrap();
        assert_eq!(
            got,
            vec![
                Other {
                    number: 5,
                    place: WindowPlace::Margin,
                    on_screen: Some(true),
                    closable: true,
                    home: None,
                    toolbar_of: None
                },
                Other {
                    number: 9,
                    place: WindowPlace::Nowhere,
                    on_screen: None,
                    closable: false,
                    home: None,
                    toolbar_of: None
                },
            ]
        );
    }

    #[test]
    fn whether_its_app_keeps_windows_is_asked_only_when_a_close_turns_on_it() {
        assert_eq!(leftovers(&[left(4)], true, None), Err(AskKeeps));
        let later = Leftover { made_before: false, ..left(4) };
        let unread = Leftover { accessible: false, ..left(5) };
        assert_eq!(closable(&[later, unread], true, None), vec![(4, false), (5, false)], "nothing to ask");
        assert_eq!(closable(&[left(4)], false, None), vec![(4, false)], "not current: nothing to ask");
        let woken = Leftover { woken: true, ..left(6) };
        assert_eq!(closable(&[woken], true, None), vec![], "a woken one asks nothing");
        assert_eq!(closable(&[], true, None), vec![]);
    }

    fn main(number: i64, place: WindowPlace, on_screen: Option<bool>) -> Main {
        Main { number, place, on_screen }
    }

    #[test]
    fn a_replaced_or_gone_window_is_replaced_by_the_first_main_when_its_placed() {
        let mains = [
            main(8, WindowPlace::Desktop, None),
            main(7, WindowPlace::Nowhere, None),
            main(9, WindowPlace::Margin, None),
        ];
        assert_eq!(replacement(false, false, &mains), Some(8), "not main any more: the first, placed");
        assert_eq!(replacement(true, true, &mains), Some(8), "gone");
        assert_eq!(replacement(true, false, &mains), None, "still its app's main window");
        let unplaced_on_screen = [main(7, WindowPlace::Unread, Some(true))];
        assert_eq!(replacement(false, true, &unplaced_on_screen), Some(7), "on screen counts");
        let none = [main(7, WindowPlace::Unread, Some(false)), main(8, WindowPlace::Nowhere, None)];
        assert_eq!(replacement(false, true, &none), None, "none placed nor on screen");
        assert_eq!(replacement(false, true, &[]), None);
    }

    #[test]
    fn the_replacement_is_the_first_other_main_window_only_never_one_further_down() {
        let unplaced = Main { number: 5, place: WindowPlace::Unread, on_screen: Some(false) };
        let placed = Main { number: 6, place: WindowPlace::Margin, on_screen: Some(true) };
        assert_eq!(replacement(false, true, &[placed, unplaced]), Some(6));
        assert_eq!(replacement(false, true, &[unplaced, placed]), None, "the first isn't placed: none");
    }
}
