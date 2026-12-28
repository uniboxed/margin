use super::*;

const C: Rect = Rect { x: 0.0, y: 0.0, width: 1512.0, height: 982.0 };
const PAGE: Rect = Rect { x: 248.0, y: 8.0, width: 1256.0, height: 966.0 };

fn layout(hosted: bool) -> Vec<u8> {
    format!(
        r#"{{"insets":{{"left":248,"top":8,"right":8,"bottom":8}},"radius":10,"radii":[10,10,10,10],"container":{{"width":1512,"height":982}},"mode":"fullscreen","pageHosted":{hosted},"fills":["rgb(240, 236, 228)","rgb(240, 236, 228)","rgb(17, 17, 17)","rgb(240, 236, 228)"]}}"#
    )
    .into_bytes()
}

// A page hosting in full screen, its page area measured.
fn hosting() -> Page {
    let mut p = Page::new(0.12, "Getting you started");
    p.set_full_screen(true);
    assert!(p.set_layout_bytes(&layout(true)).taken);
    assert_eq!(p.set_hosting(true), Some(false));
    assert_eq!(p.update_page(C, Some(C)), Some((Some(PAGE), 10.0)));
    p
}

#[test]
fn the_states_and_the_grace() {
    let mut p = hosting();
    // Hosting, nothing hosted yet, a show not known to be slow: the grace (from empty), its deadline.
    assert!(p.set_showing(Some("Notes"), Some("com.apple.Notes"), Pace::Usual));
    assert!(!p.set_showing(Some("Notes"), Some("com.apple.Notes"), Pace::Usual), "the same: nothing new");
    assert_eq!(p.settle(5.0), Settled::Grace { hole_again: false });
    assert_eq!(p.grace_until(), Some(5.12));
    assert_eq!(p.state(), PageState::Empty, "what's drawn stays meanwhile");
    // Still not ready when it's over: the loader, with the item's name and app.
    assert_eq!(p.grace_over(), Applied { changed: true, shown: false });
    assert_eq!((p.state(), p.loader(), p.loader_app()), (PageState::Loading, Some("Notes"), Some("com.apple.Notes")));
    // Its window hosted and the show over: shown.
    assert_eq!(p.set_hosted(Some(42)), HostedSaid::Changed);
    assert_eq!(p.set_hosted(Some(42)), HostedSaid::Moved);
    assert!(p.set_showing(None, None, Pace::Usual));
    assert_eq!(p.settle(6.0), Settled::Applied(Applied { changed: true, shown: true }));
    assert_eq!((p.state(), p.loader()), (PageState::Shown, None));
    // From shown, another show: the grace, the hole placed again meanwhile.
    p.set_showing(Some("Mail"), None, Pace::Usual);
    assert_eq!(p.settle(7.0), Settled::Grace { hole_again: true });
    // The engine's slow step: loading at once (the grace dropped).
    p.set_loading(Some("Mail"), Some("com.apple.mail"));
    assert_eq!(p.settle(7.05), Settled::Applied(Applied { changed: true, shown: false }));
    assert_eq!((p.grace_until(), p.loader_app()), (None, Some("com.apple.mail")));
    // A slow show (the last item at launch): the loader at once, its start's look.
    let mut q = hosting();
    q.set_showing(Some("Getting you started"), None, Pace::Slow);
    assert!(matches!(q.settle(1.0), Settled::Applied(Applied { changed: true, .. })));
    assert!(q.starting());
    // Not hosting: elsewhere's card, or the launcher.
    let mut e = Page::new(0.12, "x");
    assert!(e.set_elsewhere(Some("Notes"), Some("n")));
    assert!(matches!(e.settle(1.0), Settled::Applied(_)));
    assert_eq!(e.state(), PageState::Elsewhere);
    // ...and from elsewhere back hosting: the loader at once, no grace.
    e.set_hosting(true);
    e.set_showing(Some("Notes"), None, Pace::Usual);
    assert!(matches!(e.settle(2.0), Settled::Applied(_)));
    assert_eq!(e.state(), PageState::Loading);
    // No grace configured: at once.
    let mut z = Page::new(0.0, "");
    z.set_hosting(true);
    assert!(matches!(z.settle(1.0), Settled::Applied(_)));
}

#[test]
fn a_quick_switch_keeps_what_is_drawn_for_the_switch_grace() {
    // (Tirth, 2026-11-25: a switch from Safari to Mail "blinks", the loader's 120 ms flash; a switch to an item whose
    // host is open already keeps the page drawn for the switch grace, 0.4 s, before any loader.)
    assert_eq!((LOADER_GRACE, SWITCH_GRACE), (0.12, 0.4));
    let shown = || {
        let mut p = hosting();
        p.set_showing(Some("Notes"), Some("com.apple.Notes"), Pace::Usual);
        p.settle(1.0);
        p.set_hosted(Some(7));
        p.set_showing(None, None, Pace::Usual);
        p.settle(1.05);
        assert_eq!(p.state(), PageState::Shown);
        p
    };
    // A quick switch: its grace the switch grace, from shown (the hole placed again meanwhile).
    let mut p = shown();
    p.set_showing(Some("Mail"), Some("com.apple.mail"), Pace::Quick);
    assert_eq!(p.settle(5.0), Settled::Grace { hole_again: true });
    assert_eq!(p.grace_until(), Some(5.0 + SWITCH_GRACE));
    // Shown within it: the loader never drawn.
    p.set_hosted(Some(8));
    p.set_showing(None, None, Pace::Usual);
    p.settle(5.2);
    assert_eq!((p.state(), p.loader()), (PageState::Shown, None));
    // Not within it: the loader then, as for any show.
    let mut p = shown();
    p.set_showing(Some("Mail"), Some("com.apple.mail"), Pace::Quick);
    p.settle(5.0);
    p.set_hosted(None);
    p.grace_over();
    assert_eq!((p.state(), p.loader()), (PageState::Loading, Some("Mail")));
    // A first open as before: the loader's grace.
    let mut p = shown();
    p.set_showing(Some("Maps"), Some("com.apple.Maps"), Pace::Usual);
    p.settle(5.0);
    assert_eq!(p.grace_until(), Some(5.0 + LOADER_GRACE));
    // The same item, slow now: no grace, the loader at once.
    let mut p = shown();
    p.set_showing(Some("Mail"), Some("com.apple.mail"), Pace::Quick);
    p.settle(5.0);
    assert!(p.set_showing(Some("Mail"), Some("com.apple.mail"), Pace::Slow), "slow now: new");
    assert!(matches!(p.settle(5.1), Settled::Applied(_)));
    assert_eq!(p.state(), PageState::Loading);
    // Configured: each grace as given (0: none); negative, the core's own.
    let mut p = shown();
    p.configure(0.12, 0.0, "", Mechanism::Order, 1, 0);
    p.set_showing(Some("Mail"), None, Pace::Quick);
    assert!(matches!(p.settle(5.0), Settled::Applied(_)), "no switch grace configured: at once");
    let mut p = shown();
    p.configure(-1.0, -1.0, "", Mechanism::Order, 1, 0);
    p.set_showing(Some("Mail"), None, Pace::Quick);
    p.settle(5.0);
    assert_eq!(p.grace_until(), Some(5.0 + SWITCH_GRACE));
    p.set_showing(Some("Maps"), None, Pace::Usual);
    p.settle(6.0);
    assert_eq!(p.grace_until(), Some(6.0 + LOADER_GRACE), "the loader's grace: the core's own");
}

#[test]
fn the_copy_slow_and_slow_alone_are_new_states() {
    // (docs/LINK-RESILIENCE.md §1 rule 8: the loader while a show waits for a slow copy.)
    let mut p = hosting();
    p.set_hosted(Some(42));
    p.set_showing(None, None, Pace::Usual);
    p.settle(1.0);
    assert!(!p.set_copy_slow(true), "nothing being shown: not slow");
    // A quick tab switch: the grace, the hole as it was.
    assert!(p.set_showing(Some("Docs"), Some("com.apple.Safari"), Pace::Usual));
    assert_eq!(p.settle(2.0), Settled::Grace { hole_again: true });
    // Its copy slow: new, the grace over at once, the loader, saying so.
    assert!(p.set_copy_slow(true));
    assert!(!p.set_copy_slow(true), "the same: nothing new");
    assert_eq!(p.settle(2.05), Settled::Applied(Applied { changed: true, shown: false }));
    assert!(p.copy_slow() && p.state() == PageState::Loading);
    // Reading again: no longer said; the item shown: gone with it.
    assert!(p.set_copy_slow(false));
    assert!(!p.copy_slow());
    p.set_copy_slow(true);
    assert!(p.set_showing(Some("Other"), Some("com.apple.Safari"), Pace::Usual));
    assert!(!p.copy_slow(), "another item: the slowness said for the one before goes");
    p.set_copy_slow(true);
    p.set_showing(None, None, Pace::Usual);
    p.settle(3.0);
    assert!(!p.copy_slow() && p.state() == PageState::Shown);
    // `slow` alone changed for the same item: a change (known slow now: no grace).
    assert!(p.set_showing(Some("Docs"), Some("com.apple.Safari"), Pace::Usual));
    assert!(p.set_showing(Some("Docs"), Some("com.apple.Safari"), Pace::Slow), "slow alone: new");
    assert!(!p.set_showing(Some("Docs"), Some("com.apple.Safari"), Pace::Slow));
    assert!(matches!(p.settle(4.0), Settled::Applied(_)), "no grace once it's known slow");
    // The engine's slow step or the start: never said as the copy's.
    let mut q = hosting();
    q.set_showing(Some("Getting you started"), None, Pace::Slow);
    q.set_copy_slow(true);
    q.settle(1.0);
    assert!(q.starting() && !q.copy_slow());
}

#[test]
fn one_hosts_hole() {
    let mut p = hosting();
    p.set_hosted(Some(42));
    p.set_hosted_frame(Some(Rect::new(300.0, 8.0, 900.0, 966.0)));
    p.settle(1.0);
    let placed = p.place_hole(C);
    assert_eq!(placed.ground, Ground::One);
    assert_eq!(p.hole(), Some(Rect::new(300.0, 8.0, 900.0, 966.0)), "a window-mode window smaller than the page area");
    assert_eq!(p.ground_hole().radii, [0.0, 0.0, 0.0, 0.0], "its corners not the card's");
    assert_eq!(placed.fill, fill::color("rgb(240, 236, 228)"), "the colour most corners have");
    assert!(placed.placed.slot && p.pointer.slot().is_some());
    // Followed live: the page area.
    p.set_following(true);
    p.place_hole(C);
    assert_eq!((p.hole(), p.ground_hole().radii), (Some(PAGE), [10.0; 4]));
    // Its bounds unread: the page area too.
    p.set_following(false);
    p.set_hosted_frame(None);
    p.place_hole(C);
    assert_eq!(p.holes(), &[PAGE]);
    // A bounds outside the page area, or under a point: no hole; the panel filled.
    p.set_hosted_frame(Some(Rect::new(0.0, 0.0, 248.5, 900.0)));
    assert_eq!(p.place_hole(C).ground, Ground::None);
    assert_eq!(p.hole(), None);
    // Not shown: none, the pointer Margin's.
    p.set_hosted_frame(Some(PAGE));
    p.set_loading(Some("x"), None);
    p.settle(2.0);
    assert_eq!((p.place_hole(C).ground, p.pointer.slot().is_none()), (Ground::None, true));
    // Not hosting: no ground colour.
    p.set_hosting(false);
    assert_eq!(p.place_hole(C).fill, None);
}

#[test]
fn a_followed_windows_hole_is_where_its_window_is_read_each_frame_never_ahead_of_it() {
    // A switch into Material (2026-12-10): its page area grows left 34 pt as the card moves, Safari's window a frame or
    // more behind it; the hole the page area, what was between the card's edge and the window was the backdrop, dark.
    let mut p = hosting();
    p.set_hosted(Some(42));
    p.set_hosted_frame(Some(PAGE));
    p.settle(1.0);
    p.set_following(true);
    // Its frame not read in the follow (a platform that reads none): the page area, as before.
    p.place_hole(C);
    assert_eq!(p.hole(), Some(PAGE));
    // Read behind the card: the hole is where the window is, the ground in the theme's colour in the gap.
    let behind = Rect::new(282.0, 8.0, 1222.0, 966.0);
    p.set_follow_frame(Some(behind));
    assert_eq!(p.place_hole(C).ground, Ground::One);
    assert_eq!(p.hole(), Some(behind));
    assert_eq!(p.ground_hole().radii, [0.0, 10.0, 10.0, 0.0], "its left corners the window's (square), not the card's");
    assert!(p.backdrop_ground(), "short of the page area: the page's colour behind it too");
    // Ahead of the card (a page area shrinking): the page area, the window cut there.
    p.set_follow_frame(Some(Rect::new(200.0, 8.0, 1304.0, 966.0)));
    p.place_hole(C);
    assert_eq!((p.hole(), p.ground_hole().radii), (Some(PAGE), [10.0; 4]));
    // The follow over: its frame read then is the hole's, never one read in the follow.
    p.set_follow_frame(Some(behind));
    p.set_following(false);
    p.set_hosted_frame(Some(PAGE));
    p.place_hole(C);
    assert_eq!(p.hole(), Some(PAGE));
    // A new follow begins with none read yet: the page area, not the last follow's.
    p.set_following(true);
    p.place_hole(C);
    assert_eq!(p.hole(), Some(PAGE));
}

#[test]
fn a_window_mode_windows_hole_has_its_own_rounded_corners_and_the_page_is_told_the_holes() {
    let mut p = hosting();
    p.set_hosted(Some(42));
    // VoiceOver Utility on the real Mac (2026-12-06): 857 × 553 centred in the page area, 16 pt corners.
    let window = Rect::new(459.0, 231.0, 857.0, 553.0);
    p.set_hosted_frame(Some(window));
    p.set_hosted_corners(Some([16.0; 4]));
    p.settle(1.0);
    assert_eq!(p.place_hole(C).ground, Ground::One);
    assert_eq!((p.hole(), p.ground_hole().radii), (Some(window), [16.0; 4]), "the window's own corners");
    assert!(p.backdrop_ground(), "short of the page area: the page's colour behind it");
    assert_eq!(
        p.ground_holes_message(),
        r#"{"type":"groundHoles","holes":[{"rect":[459,231,857,553],"radii":[16,16,16,16]}]}"#
    );
    // Bigger than the page area on the right: the hole's right corners are the page area's edge, square; its left
    // ones the window's.
    p.set_hosted_frame(Some(Rect::new(400.0, 100.0, 1200.0, 500.0)));
    p.place_hole(C);
    assert_eq!(p.ground_hole().radii, [16.0, 0.0, 0.0, 16.0]);
    // The page area exactly (a full-screen window, its corners 0): the card's corners, as before.
    p.set_hosted_frame(Some(PAGE));
    p.set_hosted_corners(Some([0.0; 4]));
    p.place_hole(C);
    assert_eq!(p.ground_hole().radii, [10.0; 4]);
    assert!(!p.backdrop_ground(), "the page area: the plain grey behind a full-screen app's glass");
    // A full-screen window's 0 never takes the card's away, and a radius that isn't one reads as square.
    p.set_hosted_corners(Some([f64::NAN, -3.0, f64::INFINITY, 0.0]));
    p.set_hosted_frame(Some(window));
    p.place_hole(C);
    assert_eq!(p.ground_hole().radii, [0.0; 4]);
    // Followed live: the page area, the card's corners only.
    p.set_hosted_corners(Some([16.0; 4]));
    p.set_following(true);
    p.place_hole(C);
    assert_eq!((p.hole(), p.ground_hole().radii), (Some(PAGE), [10.0; 4]));
    p.set_following(false);
    // Not shown: no hole, the page told none.
    p.set_loading(Some("x"), None);
    p.settle(2.0);
    assert_eq!(p.place_hole(C).ground, Ground::None);
    assert_eq!(p.ground_holes_message(), r#"{"type":"groundHoles","holes":[]}"#);
    assert!(!p.backdrop_ground());
}

/// Everything a placing of the holes leaves, to compare two pages' (the Mac's guard below).
fn placing(p: &mut Page) -> String {
    let placed = p.place_hole(C);
    format!(
        "{placed:?} {:?} {:?} {:?} {:?} {:?} {:?}",
        p.hole(),
        p.holes(),
        p.ground_hole(),
        p.ground_holes(),
        p.pane_holes(),
        p.pointer.slot()
    )
}

#[test]
fn no_caption_buttons_leave_the_holes_as_before() {
    // The Mac never reads caption buttons: a page told none, and one never told, place the same holes, ground and
    // pointer, one host or several.
    let (mut told, mut never) = (hosting(), hosting());
    for p in [&mut told, &mut never] {
        p.set_hosted(Some(42));
        p.set_hosted_frame(Some(Rect::new(300.0, 8.0, 900.0, 966.0)));
        p.settle(1.0);
    }
    assert!(!told.set_hosted_buttons(None), "none, as before: no change");
    told.set_buttons([]);
    assert_eq!(placing(&mut told), placing(&mut never));
    let shown = [
        Shown { window: 1, rect: Rect::new(248.0, 8.0, 620.0, 966.0), z: 0, role: role::MAIN, focused: false },
        Shown { window: 2, rect: Rect::new(876.0, 8.0, 628.0, 966.0), z: 1, role: role::PANE, focused: true },
    ];
    for p in [&mut told, &mut never] {
        p.set_visible(&shown);
        p.set_frames([(1, shown[0].rect), (2, shown[1].rect)]);
    }
    assert_eq!(placing(&mut told), placing(&mut never));
}

#[test]
fn a_hosted_windows_caption_buttons_are_cut_from_its_hole() {
    let mut p = hosting();
    p.set_hosted(Some(42));
    p.set_hosted_frame(Some(PAGE));
    p.settle(1.0);
    // Its minimize, maximize and close at its top right (Windows' own caption on a window at the page area).
    let buttons = Rect::new(PAGE.x + PAGE.width - 138.0, PAGE.y, 138.0, 29.0);
    assert!(p.set_hosted_buttons(Some(buttons)));
    assert!(!p.set_hosted_buttons(Some(buttons)), "the same: no change");
    let placed = p.place_hole(C);
    assert_eq!(placed.ground, Ground::Several, "the notch the ground's");
    let left = Rect::new(PAGE.x, PAGE.y, PAGE.width - 138.0, PAGE.height);
    let below = Rect::new(buttons.x, buttons.y + 29.0, 138.0, PAGE.height - 29.0);
    assert_eq!(p.holes(), &[left, below], "the window shows through these");
    assert_eq!(p.hole(), Some(PAGE), "the hole itself: uncut");
    let radii: Vec<[f64; 4]> = p.ground_holes().iter().map(|g| g.radii).collect();
    assert_eq!(radii, [[10.0, 10.0, 0.0, 10.0], [0.0, 10.0, 10.0, 0.0]], "the notch turns as the card's corner");
    assert_eq!(p.ground_holes()[0].rect, left, "the ground's cut-outs in the content (its top left at 0, 0)");
    assert_eq!(
        p.pointer.slot().and_then(|s| s.holes).map(<[Rect]>::to_vec),
        Some(vec![left, below]),
        "a press on the notch is Margin's"
    );
    // A drag followed live: the page area whole.
    p.set_following(true);
    assert_eq!(p.place_hole(C).ground, Ground::One);
    assert_eq!(p.holes(), &[PAGE]);
    p.set_following(false);
    // The buttons gone (none read): the hole whole again.
    assert!(p.set_hosted_buttons(None));
    assert_eq!(p.place_hole(C).ground, Ground::One);
}

#[test]
fn a_panes_caption_buttons_are_cut_from_its_own_hole() {
    let mut p = hosting();
    p.set_hosted(Some(1));
    p.settle(1.0);
    let left = Rect::new(248.0, 8.0, 620.0, 966.0);
    let right = Rect::new(876.0, 8.0, 628.0, 966.0);
    p.set_visible(&[
        Shown { window: 1, rect: left, z: 0, role: role::MAIN, focused: false },
        Shown { window: 2, rect: right, z: 1, role: role::PANE, focused: true },
    ]);
    p.set_frames([(1, left), (2, right)]);
    // The right pane's window: its buttons at its top right, at the card's top-right corner.
    p.set_buttons([(2, Rect::new(1504.0 - 138.0, 8.0, 138.0, 29.0))]);
    assert_eq!(p.place_hole(C).ground, Ground::Several);
    assert_eq!(
        p.holes(),
        &[left, Rect::new(876.0, 8.0, 628.0 - 138.0, 966.0), Rect::new(1504.0 - 138.0, 37.0, 138.0, 937.0)]
    );
    let radii: Vec<[f64; 4]> = p.ground_holes().iter().map(|g| g.radii).collect();
    assert_eq!(radii, [[10.0, 0.0, 0.0, 10.0], [0.0, 10.0, 0.0, 0.0], [0.0, 10.0, 10.0, 0.0]]);
    assert_eq!(p.pane_holes().len(), 3, "each piece the pane click tap's, with its window");
    assert!(p.pane_holes().iter().skip(1).all(|h| h.window == 2));
}

#[test]
fn the_grace_keeps_the_old_hole() {
    let mut p = hosting();
    p.set_hosted(Some(42));
    p.settle(1.0);
    p.place_hole(C);
    assert_eq!(p.hole(), Some(PAGE));
    // A switch: the hosted window dropped (the next one not in yet) while the grace runs: the hole as it was.
    p.set_hosted(None);
    assert!(matches!(p.settle(2.0), Settled::Grace { hole_again: true }));
    p.place_hole(C);
    assert_eq!(p.hole(), Some(PAGE));
}

#[test]
fn a_closed_window_s_hole_is_never_kept_by_the_grace() {
    // (Tirth's screen, 2026-12-01 01:49:35: Calculator, a window-mode app centred in the page area, closed from its row;
    // its hole kept by the grace while the next layout was drawn see-through over it: Calculator seen in the split's
    // boxes for 100 ms.)
    let calc = Rect::new(600.0, 300.0, 230.0, 408.0);
    let mut p = hosting();
    p.set_hosted(Some(42));
    p.set_hosted_frame(Some(calc));
    p.settle(1.0);
    p.place_hole(C);
    assert_eq!(p.hole(), Some(calc));
    // Its row's close: said closed while it's still the one hosted, its hole closed at once (the ground over it).
    assert!(p.hosted_closed(42), "its hole was open: placed again");
    assert_eq!((p.place_hole(C).ground, p.hole()), (Ground::None, None), "closed at once");
    // Then no longer hosted, the grace begun (a show not known to be slow): the hole as it was is not kept for it.
    assert_eq!(p.set_hosted(None), HostedSaid::Changed);
    assert!(matches!(p.settle(2.0), Settled::Grace { hole_again: true }));
    assert_eq!((p.place_hole(C).ground, p.hole()), (Ground::None, None), "never kept by the grace");
    // The next window hosted: its hole, the closed one forgotten (a switch's grace keeps a hole again).
    p.set_hosted(Some(43));
    p.set_hosted_frame(Some(PAGE));
    p.set_showing(None, None, Pace::Usual);
    p.settle(3.0);
    p.place_hole(C);
    assert_eq!((p.hole(), p.closed()), (Some(PAGE), None));
    p.set_hosted(None);
    p.settle(4.0);
    p.place_hole(C);
    assert_eq!(p.hole(), Some(PAGE), "a switch's grace keeps the hole as before");
    // A closed window taken back (its close refused, the app reused): hosted again, its hole again.
    let mut q = hosting();
    q.set_hosted(Some(42));
    q.settle(1.0);
    q.hosted_closed(42);
    q.set_hosted(None);
    q.set_hosted(Some(42));
    q.settle(2.0);
    q.place_hole(C);
    assert_eq!(q.hole(), Some(PAGE));
}

#[test]
fn a_closed_pane_s_hole_is_never_among_the_holes() {
    let mut p = hosting();
    p.set_hosted(Some(2));
    p.settle(1.0);
    let (a, b, c) = (
        Rect::new(248.0, 8.0, 410.0, 966.0),
        Rect::new(666.0, 8.0, 410.0, 966.0),
        Rect::new(1084.0, 8.0, 420.0, 966.0),
    );
    let shown = |w: i64, r: Rect, z: i64| Shown { window: w, rect: r, z, role: role::PANE, focused: w == 2 };
    p.set_visible(&[shown(1, a, 0), shown(2, b, 1), shown(3, c, 2)]);
    p.place_hole(C);
    assert_eq!(p.holes().len(), 3);
    // Pane 3's row closed: out of the holes at once, before the engine says the others alone.
    assert!(p.hosted_closed(3));
    p.place_hole(C);
    assert_eq!(p.holes(), &[a, b]);
    // Said visible again (taken back): its hole again.
    p.set_visible(&[shown(1, a, 0), shown(2, b, 1), shown(3, c, 2)]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[a, b, c]);
}

#[test]
fn several_hosts_holes() {
    let mut p = hosting();
    p.set_hosted(Some(1));
    p.settle(1.0);
    let left = Rect::new(248.0, 8.0, 620.0, 966.0);
    let right = Rect::new(876.0, 8.0, 628.0, 966.0);
    let card = Rect::new(400.0, 100.0, 700.0, 700.0);
    let shown = [
        Shown { window: 1, rect: left, z: 0, role: role::MAIN, focused: false },
        Shown { window: 2, rect: right, z: 1, role: role::PANE, focused: true },
    ];
    assert!(p.set_visible(&shown));
    assert!(!p.set_visible(&shown), "the same shape");
    p.set_frames([(1, left), (2, Rect::new(876.0, 8.0, 628.0, 900.0))]);
    let placed = p.place_hole(C);
    assert_eq!(placed.ground, Ground::Several);
    assert_eq!(p.holes(), &[left, Rect::new(876.0, 8.0, 628.0, 900.0)]);
    assert_eq!(p.hole(), Some(Rect::new(876.0, 8.0, 628.0, 900.0)), "the focused one's");
    assert_eq!(p.ground_holes()[0].radii, [10.0, 0.0, 0.0, 10.0]);
    assert_eq!(p.pane_holes().len(), 2);
    // A card over them: its whole rect a cut, the pointer through its content only.
    let mut with_card = shown.to_vec();
    with_card.push(Shown { window: 3, rect: card, z: 2, role: role::CARD, focused: false });
    p.set_visible(&with_card);
    p.set_frames([(1, left), (2, right), (3, Rect::new(400.0, 100.0, 700.0, 10.0))]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[left, right, card], "the card's whole page box cut out");
    assert_eq!(
        p.pointer.slot().and_then(|s| s.holes).map(<[Rect]>::to_vec),
        Some(vec![Rect::new(400.0, 100.0, 700.0, 10.0)])
    );
    assert_eq!(p.pane_holes(), &[PaneHole { rect: Rect::new(400.0, 100.0, 700.0, 10.0), window: 3, card: true }]);
    assert!(p.ground_holes().iter().filter(|h| !h.has_radii).count() > 0, "the card in pieces around the panes");
    // One that reaches over the page's toolbar, above the page area: cut and the pointer's there too.
    let high = Rect::new(400.0, 2.0, 700.0, 700.0);
    with_card[2].rect = high;
    p.set_visible(&with_card);
    p.set_frames([(1, left), (2, right), (3, Rect::new(400.0, -16.0, 700.0, 718.0))]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[left, right, high]);
    assert_eq!(p.pane_holes(), &[PaneHole { rect: high, window: 3, card: true }]);
    let slot = p.pointer.slot().expect("a slot");
    assert!(crate::passthrough::PassThrough::gets::<crate::passthrough::Cg>(
        crate::geometry::Point::new(500.0, 4.0),
        Some(slot)
    ));
    assert!(!crate::passthrough::PassThrough::gets::<crate::passthrough::Cg>(
        crate::geometry::Point::new(300.0, 4.0),
        Some(slot)
    ));
    // In front: ordered above the focused one.
    assert_eq!(p.front_target(), Some(2));
}

#[test]
fn a_splits_followed_holes_are_where_its_windows_are_read_never_ahead_of_them() {
    // A split's divider dragged (the real Mac, 2026-12-20): each pane's hole moved with the page's frame, its window a tick
    // behind; a growing pane showed what was under Margin's page, a shrinking one's window past its neighbour's edge.
    let mut p = hosting();
    p.set_hosted(Some(1));
    p.settle(1.0);
    let left = Rect::new(248.0, 8.0, 620.0, 966.0);
    let right = Rect::new(876.0, 8.0, 628.0, 966.0);
    let shown = [
        Shown { window: 1, rect: left, z: 0, role: role::MAIN, focused: true },
        Shown { window: 2, rect: right, z: 1, role: role::PANE, focused: false },
    ];
    p.set_visible(&shown);
    p.set_frames([(1, left), (2, right)]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[left, right]);
    // The follow begins, the divider 40 pt right: the page's new rects, the windows not read in it yet: the rects.
    p.set_following(true);
    let wide = Rect::new(248.0, 8.0, 660.0, 966.0);
    let narrow = Rect::new(916.0, 8.0, 588.0, 966.0);
    let moved = [
        Shown { window: 1, rect: wide, z: 0, role: role::MAIN, focused: true },
        Shown { window: 2, rect: narrow, z: 1, role: role::PANE, focused: false },
    ];
    p.set_visible(&moved);
    p.place_hole(C);
    assert_eq!(p.holes(), &[wide, narrow], "none read in the follow: never the bounds read before it");
    // Read a tick behind: the growing pane's hole is its window, the ground beside it; the shrinking one's, its pane's
    // rect, its window's overhang under the ground.
    p.set_frames([(1, left), (2, right)]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[left, narrow], "each hole where its window is, never ahead of it");
    p.set_frames([(2, narrow)]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[narrow], "a missing live window never opens the ground");
    p.set_frames([]);
    p.place_hole(C);
    assert!(p.holes().is_empty() && p.hole().is_none());
    // Landed: the rects.
    p.set_frames([(1, wide), (2, narrow)]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[wide, narrow]);
    // A new follow: none read in it yet, the rects again.
    p.set_following(false);
    p.set_following(true);
    p.set_visible(&shown);
    p.place_hole(C);
    assert_eq!(p.holes(), &[left, right]);
}

#[test]
fn layout_reports() {
    let mut p = Page::default();
    assert!(!p.set_layout_bytes(b"{\"insets\":1}").taken);
    assert!(!p.set_layout_bytes(b"not json").taken);
    assert!(!p.set_layout_bytes(b"[1]").taken);
    let first = p.set_layout_bytes(&layout(false));
    assert_eq!(first, LayoutSaid { taken: true, panes_changed: true }, "the first: its panes new");
    assert!(!p.set_layout_bytes(&layout(true)).panes_changed);
    let split = br#"{"insets":{"left":248,"top":8,"right":8,"bottom":8},"container":{"width":1512,"height":982},"split":"s","panes":[{"id":"a","rect":[0,0,620,966]},{"id":"b","rect":[628,0,628,966]}],"pageHosted":true}"#;
    assert!(p.set_layout_bytes(split).panes_changed);
    assert!(p.panes(C).is_none(), "not hosting: none");
    p.set_hosting(true);
    let (id, panes) = p.panes(Rect::new(0.0, 0.0, 1512.0, 982.0)).expect("a split");
    assert_eq!(
        (id, panes.collect::<Vec<_>>()),
        ("s", vec![("a", Rect::new(0.0, 0.0, 620.0, 966.0)), ("b", Rect::new(628.0, 0.0, 628.0, 966.0))])
    );
    assert!(!p.set_layout_bytes(split).panes_changed);
    // The Library's slide (the page area moved right, its width kept): a pane wholly past the display kept a point on
    // it, so its full-screen window's tile can stay in Margin's Space (2026-12-06: Music fell out of full screen).
    let slid = br#"{"insets":{"left":1456,"top":8,"right":-1198,"bottom":8},"container":{"width":1512,"height":982},"split":"s","panes":[{"id":"a","rect":[1456,8,266,966]},{"id":"b","rect":[1730,8,980,966]}],"pageHosted":true}"#;
    p.set_layout_bytes(slid);
    let (_, panes) = p.panes(Rect::new(0.0, 0.0, 1512.0, 982.0)).expect("a split");
    assert_eq!(
        panes.collect::<Vec<_>>(),
        vec![("a", Rect::new(1456.0, 8.0, 266.0, 966.0)), ("b", Rect::new(1511.0, 8.0, 980.0, 966.0))]
    );
}

#[test]
fn the_page_area_and_its_placements() {
    let mut p = Page::default();
    assert_eq!(p.update_page(C, Some(C)), Some((None, 0.0)), "no layout: none");
    p.set_layout_bytes(&layout(false));
    p.set_full_screen(true);
    assert_eq!(p.update_page(C, Some(C)), Some((Some(PAGE), 10.0)), "the launcher's page area");
    assert_eq!(
        p.update_page(Rect::new(0.0, 0.0, 1200.0, 800.0), None),
        None,
        "a layout from before a resize: as it was"
    );
    assert_eq!(p.idle_placement(C).map(|p| p.page), Some(PAGE));
    p.set_hosting(true);
    assert_eq!(p.update_page(C, Some(C)), Some((None, 10.0)), "hosting: no placement from the launcher's layout");
    p.set_layout_bytes(&layout(true));
    assert_eq!(p.update_page(C, Some(C)), Some((Some(PAGE), 10.0)));
    assert_eq!(p.hosted_placement(C, Some(C)).map(|p| p.display), Some(C));
    assert_eq!(p.update_page(Rect::new(0.0, 0.0, 756.0, 982.0), Some(C)), None, "narrowed: as it was");
}

#[test]
fn kept_in_front_by_its_page() {
    let mut p = hosting();
    p.configure(0.12, 0.4, "", Mechanism::Order, 1, 0);
    p.set_hosted(Some(42));
    let k = p.keep_front(0);
    assert_eq!(k, KeepFront { level: None, above: Some(42), below: None }, "the order's way: above the hosted window");
    assert!(p.front.set_covering(Some(9)));
    p.set_hosted(None);
    assert_eq!(p.keep_front(0).above, Some(9), "nothing hosted: the window it covers");
}

// A window that hosts as it is (Windows: windowed or maximized, never the Mac's full screen): its page area from a
// windowed layout drawn hosting; the Mac's page, unchanged, has none windowed.
#[test]
fn a_window_that_hosts_as_it_is_places_from_its_windowed_layout() {
    let windowed = String::from_utf8(layout(true)).unwrap().replace("\"fullscreen\"", "\"windowed\"").into_bytes();
    let mut mac = Page::default();
    mac.set_layout_bytes(&windowed);
    mac.set_hosting(true);
    assert_eq!(mac.hosted_placement(C, None), None, "the Mac's: full screen only");
    let mut p = Page::default();
    p.set_hosts_windowed(true);
    p.set_layout_bytes(&windowed);
    assert_eq!(p.hosted_placement(C, None), None, "not hosting");
    p.set_hosting(true);
    assert_eq!(p.hosted_placement(C, None).map(|p| p.page), Some(PAGE));
    assert_eq!(p.update_page(C, None), Some((Some(PAGE), 10.0)));
}

// Whether the page area may pass the window's edge (`page_slides`, the theme's `m-page-slides`): Margin's own page; a
// hosted window can't, so the theme makes room instead.
#[test]
fn the_page_slides_past_the_windows_edge_only_where_its_window_can() {
    let mut p = Page::new(0.12, "Getting you started");
    assert!(p.page_slides(), "Margin's own page");
    assert_eq!(p.slides_change(), None, "as the page was told at first");
    assert_eq!(p.set_hosting(true), Some(false));
    assert!(p.page_slides(), "hosting, nothing shown yet: Margin's loader");
    let _ = p.set_hosted(Some(7));
    assert!(!p.page_slides(), "a hosted window: made room for");
    assert_eq!(p.slides_change(), Some(false));
    assert_eq!(p.slides_change(), None, "said once");
    assert_eq!(p.set_hosting(false), Some(false));
    assert_eq!(p.slides_change(), Some(true), "hosting nothing: Margin's own page again");
}

// A split's layout report (panes a | b in the page area), hosting.
fn split_hosting() -> (Page, Rect, Rect) {
    let mut p = hosting();
    let split = br#"{"insets":{"left":248,"top":8,"right":8,"bottom":8},"radius":10,"radii":[10,10,10,10],"container":{"width":1512,"height":982},"mode":"fullscreen","pageHosted":true,"split":"s","panes":[{"id":"a","rect":[248,8,624,966]},{"id":"b","rect":[880,8,624,966]}]}"#;
    assert!(p.set_layout_bytes(split).taken);
    (p, Rect::new(248.0, 8.0, 624.0, 966.0), Rect::new(880.0, 8.0, 624.0, 966.0))
}

#[test]
fn a_window_alone_in_a_split_is_seen_in_its_own_pane_only() {
    // The other pane's app didn't open. A window reaches a few points past its pane (an app's 4, a page's title bar up to
    // 33 above a lower one): it stood in the gap between the two (2026-12-23).
    let (mut p, a, b) = split_hosting();
    p.set_hosted(Some(5));
    p.settle(1.0);
    for (frame, hole, radii) in [
        (Rect::new(244.0, 4.0, 632.0, 974.0), a, [10.0, 0.0, 0.0, 10.0]),
        (Rect::new(876.0, 4.0, 632.0, 974.0), b, [0.0, 10.0, 10.0, 0.0]),
        // One smaller than its pane: where it is.
        (Rect::new(1000.0, 200.0, 300.0, 400.0), Rect::new(1000.0, 200.0, 300.0, 400.0), [0.0; 4]),
        // One that still fills the page area, the split just laid out: not cut in two.
        (PAGE, PAGE, [10.0; 4]),
    ] {
        p.set_hosted_frame(Some(frame));
        assert_eq!(p.place_hole(C).ground, Ground::One);
        assert_eq!((p.hole(), p.ground_hole().radii), (Some(hole), radii), "{frame:?}");
    }
    // Followed live: the page area, as before.
    p.set_hosted_frame(Some(Rect::new(876.0, 4.0, 632.0, 974.0)));
    p.set_following(true);
    p.place_hole(C);
    assert_eq!(p.hole(), Some(PAGE));
}

fn covered(items: &[(&str, bool)]) -> Vec<cover::CoverPane> {
    items
        .iter()
        .map(|(i, hold)| cover::CoverPane {
            item: (*i).into(),
            label: format!("{i}!"),
            app: None,
            hold: *hold,
            ..Default::default()
        })
        .collect()
}

fn loading(p: &Page) -> Vec<String> {
    p.panes_cover().map(|c| c.loading().map(|x| x.item.clone()).collect()).unwrap_or_default()
}

#[test]
fn a_splits_panes_covered_open_pane_by_pane_never_the_page_areas_loader() {
    // (Tirth, 2026-12-01: "When it first loads, it shows one loader with no split view and then loads the split view.")
    let (mut p, a, b) = split_hosting();
    // Calculator shown alone at the page area before: its hole open.
    p.set_hosted(Some(9));
    p.set_hosted_frame(Some(PAGE));
    p.settle(1.0);
    p.place_hole(C);
    assert_eq!(p.holes(), &[PAGE]);
    // The split picked, neither window open: its panes covered. The page card shown (its split drawn), no hole: nothing of
    // the window before, the ground opaque under the panes' loaders.
    assert!(p.set_panes_cover(covered(&[("a", false), ("b", false)])));
    assert!(!p.set_panes_cover(covered(&[("a", false), ("b", false)])), "the same: nothing new");
    assert_eq!(p.settle(1.01), Settled::Applied(Applied { changed: false, shown: true }));
    assert_eq!(p.place_hole(C).ground, Ground::None);
    assert!(p.holes().is_empty() && p.pointer.slot().is_none(), "nothing of Calculator: {:?}", p.holes());
    assert_eq!(loading(&p), ["a", "b"]);
    // The engine's slow step for main, a show said: still never the page area's loader.
    p.set_loading(Some("Notes"), Some("com.apple.Notes"));
    p.set_showing(Some("Notes"), None, Pace::Slow);
    assert!(matches!(p.settle(1.1), Settled::Applied(Applied { shown: true, .. })));
    assert_eq!((p.state(), p.loader()), (PageState::Shown, None));
    // Calculator's frame read again (parked, or still there): never let through.
    p.set_hosted_frame(Some(PAGE));
    p.place_hole(C);
    assert!(p.holes().is_empty());
    // Main's window in place in pane a: its hole, a's loader gone; b still loading.
    p.set_hosted(Some(1));
    p.set_hosted_frame(Some(a));
    assert_eq!(p.place_hole(C).ground, Ground::Several);
    assert_eq!((p.holes(), loading(&p)), (&[a][..], vec!["b".to_string()]));
    assert_eq!(p.ground_holes()[0].radii, [10.0, 0.0, 0.0, 10.0], "the card's corners where they meet");
    assert_eq!(p.pane_holes(), &[PaneHole { rect: a, window: 1, card: false }]);
    // The next pane's window said hosted: both holes (a's kept, though it's no longer the one hosted).
    p.set_hosted(Some(2));
    p.set_hosted_frame(Some(b));
    p.place_hole(C);
    assert_eq!((p.holes(), loading(&p)), (&[a, b][..], Vec::<String>::new()));
    // A window across both panes (its frame not placed yet): let through only inside the pane it lies most in, never
    // in the gap or the other pane.
    p.set_hosted(Some(3));
    p.set_hosted_frame(Some(Rect::new(300.0, 8.0, 1100.0, 966.0)));
    p.place_hole(C);
    assert!(
        p.holes()
            .iter()
            .all(|h| Cg::intersection(h, &Rect::new(872.0, 8.0, 8.0, 966.0)).is_none_or(|x| x.width < 0.01))
    );
    assert!(p.holes().contains(&Rect::new(880.0, 8.0, 624.0, 966.0)));
    // Closed by its row: never.
    p.hosted_closed(3);
    p.place_hole(C);
    assert_eq!(p.holes(), &[a, b]);
    // Over: the holes as before (one hosted: its own).
    assert!(p.set_panes_cover(Vec::new()));
    assert!(!p.set_panes_cover(Vec::new()));
    p.set_loading(None, None);
    p.set_showing(None, None, Pace::Usual);
    p.set_hosted(Some(2));
    p.set_hosted_frame(Some(b));
    p.settle(2.0);
    p.place_hole(C);
    assert_eq!(p.holes(), &[b]);
}

#[test]
fn a_covered_panes_hold_the_layout_before_and_the_page_not_laid_out_yet() {
    let (mut p, a, b) = split_hosting();
    // Split → split: its two windows visible, then the cover: neither let through until the engine says them again.
    let shown = |w: i64, r: Rect| Shown { window: w, rect: r, z: w, role: role::PANE, focused: false };
    p.set_hosted(Some(5));
    p.set_visible(&[shown(5, a), shown(6, b)]);
    p.set_frames([(5, a), (6, b)]);
    p.settle(1.0);
    p.place_hole(C);
    assert_eq!(p.holes().len(), 2);
    p.set_panes_cover(covered(&[("a", false), ("b", true)]));
    p.place_hole(C);
    assert!(p.holes().is_empty(), "the layout before's windows: covered");
    // The new layout said (5 stays in a, 7 comes in b): both let through; b's loader held until the end.
    p.set_visible(&[shown(5, a), shown(7, b)]);
    p.set_frames([(5, a), (7, b)]);
    p.place_hole(C);
    assert_eq!((p.holes(), loading(&p)), (&[a, b][..], vec!["b".to_string()]));
    let message = p.panes_cover_message();
    assert_eq!(message, r#"{"type":"panesCover","panes":[{"item":"b","label":"b!","bundleId":null}]}"#);
    // Another split picked meanwhile (other panes): what was said for this one is the layout before's now.
    let mut r = split_hosting().0;
    r.set_hosted(Some(1));
    r.set_panes_cover(covered(&[("a", false), ("b", false)]));
    r.set_hosted(Some(2));
    r.set_hosted_frame(Some(b));
    r.settle(1.0);
    r.place_hole(C);
    assert_eq!(r.holes(), &[b]);
    r.set_panes_cover(covered(&[("a", true), ("b", true)]));
    r.place_hole(C);
    assert_eq!(r.holes(), &[b], "the same panes (a word or a hold changed): kept");
    r.set_panes_cover(covered(&[("b", false), ("c", false)]));
    r.place_hole(C);
    assert!(r.holes().is_empty(), "other panes: nothing said for the split before let through");
    // Its page's layout not the split's (its panes not laid out yet): no hole at all.
    assert!(p.set_layout_bytes(&layout(true)).taken);
    p.place_hole(C);
    assert!(p.holes().is_empty());
    // Not hosting (a pick from the launcher): its page as before until hosting.
    let mut q = Page::new(0.12, "");
    q.set_panes_cover(covered(&[("a", false)]));
    q.settle(1.0);
    assert_eq!(q.state(), PageState::Empty);
    assert_eq!(Page::default().panes_cover_message(), r#"{"type":"panesCover","panes":[]}"#);
}

// The covered route (Windows' Chrome and Edge, host/layout.rs `covered_strip`): the shown window's top band lies under
// Margin's window above the page area; what doesn't fit in the page area's top inset is a strip Margin's page draws at
// the page area's top, and the window's page (its placement) and its hole are below it. No band (an app, not covered):
// none.
#[test]
fn a_covered_windows_band_past_the_page_areas_top_inset_is_a_strip_its_page_and_hole_below_it() {
    let windowed = String::from_utf8(layout(true)).unwrap().replace("\"fullscreen\"", "\"windowed\"").into_bytes();
    let mut p = Page::default();
    p.set_hosts_windowed(true);
    p.set_layout_bytes(&windowed);
    p.set_hosting(true);
    assert_eq!(p.update_page(C, None), Some((Some(PAGE), 10.0)));
    p.set_hosted(Some(42));
    p.settle(1.0);
    assert_eq!(p.strip(), 0.0, "no band: none");
    assert!(p.set_band(Some(80.0)), "a band past the top inset (8): a strip");
    assert_eq!(p.strip(), 72.0);
    let below = Rect::new(248.0, 80.0, 1256.0, 894.0);
    assert_eq!(p.hosted_placement(C, None).map(|x| x.page), Some(below), "the window's page below the strip");
    assert_eq!(p.page_rect(), Some(PAGE), "the page area itself as it is: the strip is the page's to draw");
    // (The window placed: its frame from the content's top, its band under Margin's window.)
    p.set_hosted_frame(Some(Rect::new(248.0, 0.0, 1256.0, 974.0)));
    p.place_hole(C);
    assert_eq!(p.hole(), Some(below), "its hole below the strip, never over it");
    // (The page laid out again, the band on: the page area itself still whole, the strip taken once.)
    assert_eq!(p.update_page(C, None), Some((Some(PAGE), 10.0)));
    assert_eq!(p.page_rect(), Some(PAGE));
    assert_eq!(p.hosted_placement(C, None).map(|x| x.page), Some(below));
    p.place_hole(C);
    assert_eq!(p.hole(), Some(below), "never taken twice");
    assert!(!p.set_band(Some(80.0)), "the same band: no change");
    assert!(p.set_band(Some(6.0)), "a band the top inset holds: no strip");
    assert_eq!((p.strip(), p.hosted_placement(C, None).map(|x| x.page)), (0.0, Some(PAGE)));
    assert!(!p.set_band(None), "none: the same (no strip)");
    p.set_band(Some(80.0));
    p.set_hosting(false);
    assert_eq!(p.strip(), 0.0, "not hosting: none");
}

// The band drawn above a stacked Chrome or Edge pane: their windows' band, at a whole point up; told once a change.
#[test]
fn a_stacked_panes_band_is_the_windows_band_at_a_whole_point() {
    let mut p = Page::default();
    assert_eq!(p.pane_band(), None);
    assert!(p.set_pane_band(Some(69.6)));
    assert_eq!(p.pane_band(), Some(70.0));
    assert!(!p.set_pane_band(Some(69.9)), "the same whole point: no change");
    assert!(!p.set_pane_band(Some(f64::NAN)) || p.pane_band().is_none());
    assert!(p.set_pane_band(Some(87.0)));
    assert!(p.set_pane_band(None));
    assert_eq!(p.pane_band(), None);
    assert_eq!(push::host_band(70.0), r#"{"type":"hostBand","height":70}"#);
}

// A split's panes along the page area's top, side by side, with a covered window's strip drawn (Windows' Chrome and
// Edge): each pane below the strip as the page area itself is (its placement), so no pane reaches past it.
#[test]
fn a_splits_panes_along_the_top_are_below_the_covered_strip() {
    let windowed = String::from_utf8(layout(true)).unwrap().replace("\"fullscreen\"", "\"windowed\"");
    let mut v: serde_json::Value = serde_json::from_str(&windowed).unwrap();
    v["split"] = serde_json::json!("sp");
    v["panes"] = serde_json::json!([
        { "id": "a", "rect": [248, 8, 600, 966] },
        { "id": "b", "rect": [856, 8, 648, 966] }
    ]);
    let mut p = Page::default();
    p.set_hosts_windowed(true);
    p.set_layout_bytes(v.to_string().as_bytes());
    p.set_hosting(true);
    p.update_page(C, None);
    let before: Vec<(String, Rect)> = p.panes(C).unwrap().1.map(|(i, r)| (i.to_string(), r)).collect();
    p.set_band(Some(29.0));
    let (_, panes) = p.panes(C).expect("a split laid out");
    let after: Vec<(String, Rect)> = panes.map(|(i, r)| (i.to_string(), r)).collect();
    for ((i, b), (_, a)) in before.iter().zip(&after) {
        assert_eq!((a.y, a.height), (b.y + 21.0, b.height - 21.0), "{i}: below the strip (29 less the inset 8)");
    }
}

#[test]
fn an_app_with_only_minimized_windows_has_its_card_with_a_way_back_when_it_can_be_restored() {
    // (Tirth, 2026-12-03: an app whose window opens minimized: the page area says so, with a click to bring it back
    // when its window can be restored, else that it can't be shown here.)
    let mut p = Page::new(0.12, "x");
    assert!(p.set_minimized(Some("TextEdit"), Some("com.apple.TextEdit"), true));
    assert!(!p.set_minimized(Some("TextEdit"), Some("com.apple.TextEdit"), true), "nothing new");
    assert!(matches!(p.settle(1.0), Settled::Applied(Applied { changed: true, shown: false })));
    assert_eq!(
        (p.state(), p.loader(), p.loader_app()),
        (PageState::Minimized, Some("TextEdit"), Some("com.apple.TextEdit"))
    );
    assert!(p.minimized_restorable());
    assert!(p.hello(&hello::HelloFacts::default()).contains("\"pageState\":\"minimized\""));
    assert!(p.hello(&hello::HelloFacts::default()).contains("\"pageRestorable\":true"));
    // Its window can't be brought back: the card alone, no click (its change alone told the page: Margin.app's glue
    // check, 2026-12-03, the same card and words with the click left drawn).
    assert!(p.set_minimized(Some("TextEdit"), Some("com.apple.TextEdit"), false));
    assert!(
        matches!(p.settle(1.5), Settled::Applied(Applied { changed: true, .. })),
        "the way back's change alone is news"
    );
    assert_eq!(p.state(), PageState::Minimized);
    assert!(!p.minimized_restorable());
    assert!(!p.hello(&hello::HelloFacts::default()).contains("pageRestorable"));
    // Another item in another window's card (elsewhere) comes first; and once the card is dropped, the launcher.
    p.set_elsewhere(Some("Notes"), Some("n"));
    p.settle(2.0);
    assert_eq!(p.state(), PageState::Elsewhere);
    p.set_elsewhere(None, None);
    assert!(p.set_minimized(None, None, true));
    assert!(!p.minimized_restorable(), "no card: nothing to bring back");
    p.settle(2.5);
    assert_eq!(p.state(), PageState::Empty);
    // From the card back hosting (the item picked again): the loader at once, no grace, as from elsewhere's.
    p.set_minimized(Some("TextEdit"), None, true);
    p.settle(3.0);
    p.set_hosting(true);
    p.set_showing(Some("TextEdit"), None, Pace::Usual);
    assert!(matches!(p.settle(3.1), Settled::Applied(_)));
    assert_eq!(p.state(), PageState::Loading);
}

#[test]
fn an_app_open_outside_margin_has_its_card_with_open_in_margin() {
    // (Tirth, 2026-12-07: an app the person has open with a window of theirs: the page area says so, with Open in
    // Margin; nothing taken until then.)
    let mut p = Page::new(0.12, "x");
    assert!(p.set_outside(Some("Notes"), Some("com.apple.Notes"), None));
    assert!(!p.set_outside(Some("Notes"), Some("com.apple.Notes"), None), "nothing new");
    assert!(matches!(p.settle(1.0), Settled::Applied(Applied { changed: true, shown: false })));
    assert_eq!((p.state(), p.loader(), p.loader_app()), (PageState::Outside, Some("Notes"), Some("com.apple.Notes")));
    assert!(p.hello(&hello::HelloFacts::default()).contains("\"pageState\":\"outside\""));
    assert!(p.state_message().contains("\"state\":\"outside\""));
    assert!(!p.state_message().contains("restorable"), "its button always there: no way back to say");
    // Another item in another window's card (elsewhere) and a minimized card come first; dropped, the launcher.
    p.set_minimized(Some("TextEdit"), None, true);
    p.settle(1.5);
    assert_eq!(p.state(), PageState::Minimized);
    p.set_minimized(None, None, false);
    p.settle(2.0);
    assert_eq!(p.state(), PageState::Outside);
    assert!(p.set_outside(None, None, None));
    p.settle(2.5);
    assert_eq!(p.state(), PageState::Empty);
    // Its Open in Margin clicked (the item shown again): the loader at once, no grace, as from the other cards.
    p.set_outside(Some("Notes"), None, None);
    p.settle(3.0);
    p.set_hosting(true);
    p.set_showing(Some("Notes"), None, Pace::Usual);
    assert!(matches!(p.settle(3.1), Settled::Applied(_)));
    assert_eq!(p.state(), PageState::Loading);
}

#[test]
fn an_item_that_couldnt_be_shown_has_its_card_and_why() {
    let mut p = Page::new(0.12, "x");
    assert!(p.set_failed(Some("Notes"), Some("com.apple.Notes"), Some("window")));
    assert!(!p.set_failed(Some("Notes"), Some("com.apple.Notes"), Some("window")), "nothing new");
    assert!(matches!(p.settle(1.0), Settled::Applied(Applied { changed: true, shown: false })));
    assert_eq!((p.state(), p.loader(), p.card_why()), (PageState::Failed, Some("Notes"), Some("window")));
    let hello = p.hello(&hello::HelloFacts::default());
    assert!(hello.contains("\"pageState\":\"failed\"") && hello.contains("\"pageWhy\":\"window\""));
    // Another why alone is news; the outside card, which knows better, comes first, with a why of its own.
    assert!(p.set_failed(Some("Notes"), Some("com.apple.Notes"), None));
    assert!(matches!(p.settle(1.5), Settled::Applied(Applied { changed: true, .. })));
    assert_eq!(p.card_why(), None);
    p.set_outside(Some("Chrome"), None, None);
    p.settle(2.0);
    assert_eq!((p.state(), p.card_why()), (PageState::Outside, None));
    p.set_outside(Some("Chrome"), None, Some("quitting"));
    assert!(matches!(p.settle(2.1), Settled::Applied(Applied { changed: true, .. })), "what its quit waits for");
    assert!(p.state_message().contains("\"why\":\"quitting\""));
    p.set_outside(None, None, None);
    // Its Try Again (the item shown again): the loader at once, no grace, and no why with it.
    p.settle(3.0);
    assert_eq!(p.state(), PageState::Failed);
    p.set_hosting(true);
    p.set_showing(Some("Notes"), None, Pace::Usual);
    assert!(matches!(p.settle(3.1), Settled::Applied(_)));
    assert_eq!((p.state(), p.card_why()), (PageState::Loading, None));
}

#[test]
fn while_an_item_opens_the_ground_under_the_page_area_is_its_loaders_colour() {
    // (2026-12-09: a swipe landed on a space whose tab was still opening, the page area black a frame or two (the
    // frame's colour, a theme's ink) before the page drew its loader; the loader's own colour now.)
    let frame = Some(Rgba { r: 240.0 / 255.0, g: 236.0 / 255.0, b: 228.0 / 255.0, a: 1.0 });
    let sheet = Some(Rgba { r: 250.0 / 255.0, g: 246.0 / 255.0, b: 238.0 / 255.0, a: 1.0 });
    let with_under = |under: &str| {
        let text = String::from_utf8(layout(true)).unwrap();
        text.replacen(r#""fills":"#, &format!(r#""under":{under},"fills":"#), 1).into_bytes()
    };
    let mut p = hosting();
    assert!(p.set_layout_bytes(&with_under(r#""rgb(250, 246, 238)""#)).taken);
    p.set_hosted(Some(42));
    p.set_hosted_frame(Some(PAGE));
    p.settle(1.0);
    // Shown: the hole, the frame's colour around it (most corners').
    let shown = p.place_hole(C);
    assert_eq!((shown.ground, shown.fill), (Ground::One, frame));
    // An item opening: no hole, the loader's colour under the page area.
    p.set_loading(Some("hell"), None);
    p.settle(2.0);
    let loading = p.place_hole(C);
    assert_eq!((loading.ground, loading.fill), (Ground::None, sheet));
    // Not said, or not a colour: the frame's, as before.
    assert!(p.set_layout_bytes(&layout(true)).taken);
    assert_eq!(p.place_hole(C).fill, frame);
    assert!(p.set_layout_bytes(&with_under(r#""Canvas""#)).taken);
    assert_eq!(p.place_hole(C).fill, frame);
    // Shown again: the frame's around the hole, never the loader's.
    assert!(p.set_layout_bytes(&with_under(r#""rgb(250, 246, 238)""#)).taken);
    p.set_loading(None, None);
    p.settle(3.0);
    assert_eq!(p.state(), PageState::Shown);
    assert_eq!(p.place_hole(C).fill, frame);
}

// A row dropped beside the page seen (fix/split-drop-smooth, 2026-12-20): the page seen, hosted alone and kept in its
// own window as the split's pane (`stays`), is never covered by a loader while the new pane's window is made: its hole
// stays inside its own pane (by its item, wherever its frame lies most), its loader gone at once; the new pane's loader
// alone stays. Said in the new layout, it's placed as any other. Without `stays` (another split, or the page seen in no
// window of the split): covered as the layout before's, as ever.
#[test]
fn the_page_seen_kept_in_its_window_stays_seen_in_its_pane_only_the_new_pane_loads() {
    let (mut p, a, b) = split_hosting();
    let stays = |items: &[(&str, bool, bool)]| -> Vec<cover::CoverPane> {
        items
            .iter()
            .map(|(i, hold, stays)| cover::CoverPane {
                item: (*i).into(),
                label: format!("{i}!"),
                app: None,
                hold: *hold,
                stays: *stays,
                ..Default::default()
            })
            .collect()
    };
    // The page seen alone at the page area: its window 9.
    p.set_hosted(Some(9));
    p.set_hosted_frame(Some(PAGE));
    p.settle(1.0);
    p.place_hole(C);
    assert_eq!(p.holes(), &[PAGE]);
    // A row dropped on its left: the split `[d, v]`, v the page seen (pane b), d's window to make (held).
    assert!(p.set_panes_cover(stays(&[("a", true, false), ("b", false, true)])));
    assert_eq!(p.place_hole(C).ground, Ground::Several);
    assert_eq!(
        p.holes(),
        &[b],
        "the page seen, inside its own pane only: never in a's, though its frame is both halves"
    );
    assert_eq!(loading(&p), ["a"], "only the new pane loads");
    assert_eq!(p.pane_holes(), &[PaneHole { rect: b, window: 9, card: false }]);
    assert!(p.backdrop_ground(), "alone in its pane: what's round it there is its own, as with nothing loading");
    // The new pane's window said hosted at its rect: both holes; its loader held until the end.
    p.set_hosted(Some(2));
    p.set_hosted_frame(Some(a));
    p.place_hole(C);
    assert_eq!(p.holes(), &[b, a]);
    assert!(!p.backdrop_ground());
    // The new layout said (9 at its pane, 2 at its own): as any other.
    let shown = |w: i64, r: Rect| Shown { window: w, rect: r, z: w, role: role::PANE, focused: false };
    p.set_visible(&[shown(9, b), shown(2, a)]);
    p.set_frames([(9, b), (2, a)]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[b, a]);
    assert!(p.panes_cover().is_some_and(|c| c.stays.is_empty()), "said in the new layout: placed by where it lies");

    // Not said to stay (the page seen not one of the split's windows): covered, as the layout before's.
    let (mut q, _, _) = split_hosting();
    q.set_hosted(Some(9));
    q.set_hosted_frame(Some(PAGE));
    q.settle(1.0);
    q.set_panes_cover(stays(&[("a", true, false), ("b", false, false)]));
    q.place_hole(C);
    assert!(q.holes().is_empty(), "{:?}", q.holes());
    // Several visible as it began (a split's windows), no window named: which is which isn't the page's to say: covered.
    let (mut r, a2, b2) = split_hosting();
    r.set_hosted(Some(5));
    r.set_visible(&[shown(5, a2), shown(6, b2)]);
    r.set_frames([(5, a2), (6, b2)]);
    r.settle(1.0);
    r.set_panes_cover(stays(&[("a", false, true), ("b", true, false)]));
    r.place_hole(C);
    assert!(r.holes().is_empty(), "{:?}", r.holes());
    // Closed by its row as the cover began: never.
    let (mut t, _, _) = split_hosting();
    t.set_hosted(Some(9));
    t.set_hosted_frame(Some(PAGE));
    t.settle(1.0);
    t.hosted_closed(9);
    t.set_panes_cover(stays(&[("a", true, false), ("b", false, true)]));
    t.place_hole(C);
    assert!(t.holes().is_empty(), "{:?}", t.holes());
}

// A split grown by a pane (Tirth, 2026-12-20: "it loaded all split tabs for some reason, when the other 2 should've just
// resized"): each pane it had, said to stay with its window named, keeps that window seen inside its own pane, wherever
// its frame lies; only the new pane loads. A window named that isn't seen now, or closed, is covered as before.
#[test]
fn a_split_grown_keeps_the_panes_it_had_seen_only_the_new_one_loads() {
    let (mut p, a, b) = split_hosting();
    let shown = |w: i64, r: Rect| Shown { window: w, rect: r, z: w, role: role::PANE, focused: false };
    // The split [a | b] shown: windows 5 and 6.
    p.set_hosted(Some(6));
    p.set_visible(&[shown(5, a), shown(6, b)]);
    p.set_frames([(5, a), (6, b)]);
    p.settle(1.0);
    p.place_hole(C);
    assert_eq!(p.holes().len(), 2);
    let pane = |item: &str, hold: bool, window: Option<i64>| cover::CoverPane {
        item: item.into(),
        label: format!("{item}!"),
        hold,
        stays: window.is_some(),
        host: window.map(|w| format!("safari:x#{w}")),
        window,
        ..Default::default()
    };
    // c added on the right: a and b stay in windows 5 and 6, c's window to make (held).
    assert!(p.set_panes_cover(vec![pane("a", false, Some(5)), pane("b", false, Some(6)), pane("c", true, None)]));
    p.place_hole(C);
    assert_eq!(p.holes(), &[a, b], "the panes it had, seen as they were");
    assert_eq!(loading(&p), ["c"], "only the new pane loads");
    // The page's split laid out with c (each a third): each window kept inside its own pane, though its frame is wider.
    let third = br#"{"insets":{"left":248,"top":8,"right":8,"bottom":8},"radius":10,"radii":[10,10,10,10],"container":{"width":1512,"height":982},"mode":"fullscreen","pageHosted":true,"split":"s","panes":[{"id":"a","rect":[248,8,412,966]},{"id":"b","rect":[668,8,412,966]},{"id":"c","rect":[1088,8,416,966]}]}"#;
    assert!(p.set_layout_bytes(third).taken);
    p.place_hole(C);
    let (a3, b3) = (Rect::new(248.0, 8.0, 412.0, 966.0), Rect::new(880.0, 8.0, 200.0, 966.0));
    assert_eq!(
        p.holes(),
        &[a3, b3],
        "a in its own pane; b's window (still at its old rect) only where it meets b's pane"
    );
    assert_eq!(loading(&p), ["c"]);
    // The new layout said: placed as any other.
    let c3 = Rect::new(1088.0, 8.0, 416.0, 966.0);
    let b3 = Rect::new(668.0, 8.0, 412.0, 966.0);
    p.set_visible(&[shown(5, a3), shown(6, b3), shown(7, c3)]);
    p.set_frames([(5, a3), (6, b3), (7, c3)]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[a3, b3, c3]);
    assert!(p.panes_cover().is_some_and(|c| c.stays.is_empty()));
    // A narrow pane's window cut (wider than its pane, lying mostly over the pane beside it): its hole still its own
    // pane's, as said, never its neighbour's (the real Mac, 2026-12-20: the narrow pane a loader, a strip of ground
    // beside the wide one).
    let narrow = br#"{"insets":{"left":248,"top":8,"right":8,"bottom":8},"radius":10,"radii":[10,10,10,10],"container":{"width":1512,"height":982},"mode":"fullscreen","pageHosted":true,"split":"s","panes":[{"id":"a","rect":[248,8,826,966]},{"id":"b","rect":[1080,8,200,966]},{"id":"c","rect":[1286,8,218,966]}]}"#;
    assert!(p.set_layout_bytes(narrow).taken);
    let (a4, b4, c4) = (
        Rect::new(248.0, 8.0, 826.0, 966.0),
        Rect::new(1080.0, 8.0, 200.0, 966.0),
        Rect::new(1286.0, 8.0, 218.0, 966.0),
    );
    p.set_visible(&[shown(5, a4), shown(6, b4), shown(7, c4)]);
    // (b's window 574 wide, right-aligned on its pane: 706 to 1280, most of it over a.)
    p.set_frames([(5, a4), (6, Rect::new(706.0, 8.0, 574.0, 966.0)), (7, c4)]);
    p.place_hole(C);
    assert_eq!(p.holes(), &[a4, b4, c4], "each hole its own pane's");
    assert_eq!(loading(&p), ["c"], "(c held until the cover ends)");

    // A window named that isn't seen now (another layout's): covered, as the layout before's.
    let (mut q, a, b) = split_hosting();
    q.set_hosted(Some(6));
    q.set_visible(&[shown(5, a), shown(6, b)]);
    q.set_frames([(5, a), (6, b)]);
    q.settle(1.0);
    q.set_panes_cover(vec![pane("a", false, Some(8)), pane("b", false, Some(6)), pane("c", true, None)]);
    q.place_hole(C);
    assert_eq!(q.holes(), &[b], "only b's window, seen, stays");
    assert_eq!(loading(&q), ["a", "c"]);
}
