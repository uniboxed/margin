use super::*;

const NOW: f64 = 1_800_000_000_000.0;
const HOUR: f64 = 60.0 * MINUTE;

fn v(text: &str) -> Version {
    Version::read(text).unwrap()
}
fn kept(value: Value) -> Object {
    value.as_object().cloned().unwrap_or_default()
}
/// One that ran before, on 0.2.0.
fn margin(more: Value) -> Updates {
    let mut k = kept(json!({ "ran": "0.2.0" }));
    k.extend(kept(more));
    let mut u = Updates::new(v("0.2.0"), None, &k);
    assert_eq!(u.happened(Event::Started, NOW), []);
    u
}
fn looking(more: Value) -> Updates {
    let mut u = margin(more);
    assert_eq!(u.happened(Event::Asked, NOW), [Do::Look]);
    u
}
fn ready(more: Value) -> Updates {
    let mut u = looking(more);
    assert_eq!(u.happened(Event::Found(v("0.2.1"), false), NOW), [Do::Download]);
    assert_eq!(u.happened(Event::Staged(v("0.2.1")), NOW), [Do::Say]);
    u
}

#[test]
fn it_comes_in_by_itself_and_is_said_once() {
    let mut u = margin(json!({}));
    assert_eq!(u.happened(Event::Tick, NOW + 10_000.0), [], "not while it's starting");
    assert_eq!(u.happened(Event::Tick, NOW + AFTER_START), [Do::Look]);
    assert_eq!(u.happened(Event::Tick, NOW + HOUR * 9.0), [], "one look at a time");
    assert_eq!(u.happened(Event::Found(v("0.2.1"), false), NOW), [Do::Download]);
    u.happened(Event::Progress(45), NOW);
    assert_eq!(u.view()["part"], 45);
    assert_eq!((u.view()["state"].clone(), u.view()["next"].clone()), (json!("coming"), json!("0.2.1")));
    u.happened(Event::Unpacking, NOW);
    assert_eq!(u.state(), State::Checking(v("0.2.1")));
    assert_eq!(u.happened(Event::Staged(v("0.2.1")), NOW), [Do::Say]);
    // Later is respected: whatever time goes by, it's not said again, nor looked for.
    for hours in 1..200 {
        assert_eq!(u.happened(Event::Tick, NOW + HOUR * f64::from(hours)), []);
    }
    assert_eq!(u.happened(Event::Asked, NOW), [], "it's ready: the page says so");
    assert_eq!(u.happened(Event::Restart, NOW), [Do::Restart]);
    assert_eq!(u.happened(Event::Restart, NOW), [], "pressed twice");
    u.happened(Event::Stayed, NOW);
    assert_eq!(u.state(), State::Ready(v("0.2.1")), "an app that wouldn't close: it still waits");
}

/// An extension ahead of the app, as browsers update theirs by their own clock.
#[test]
fn an_extension_that_needs_a_newer_margin_is_said_and_looked_for_once() {
    let met = |u: &mut Updates, browser: &str, needs: Needs| {
        u.happened(Event::Met(browsers::get(browser).unwrap(), needs), NOW)
    };
    let behind = |u: &Updates| u.view().get("behind").cloned();
    let needs = |text: &str| Needs::This(v(text));
    let mut u = margin(json!({}));
    // Today's extensions name none, and one made for this version or an older one is fine.
    for fine in [Needs::Any, needs("0.2.0"), needs("0.1.0")] {
        assert_eq!(met(&mut u, "chrome", fine), []);
        assert_eq!(behind(&u), None);
    }
    assert_eq!(met(&mut u, "chrome", needs("0.3.0")), [Do::Look]);
    assert_eq!(behind(&u), Some(json!([{ "id": "chrome", "name": "Chrome" }])));
    // The feed hasn't it yet. The browser starts its extension again all day: not looked for again, and no notice.
    u.happened(Event::Nothing, NOW);
    assert_eq!(met(&mut u, "chrome", needs("0.3.0")), []);
    assert_eq!(met(&mut u, "firefox", Needs::Newer), []);
    assert_eq!(behind(&u).map(|b| b.as_array().map_or(0, Vec::len)), Some(2));
    // One that does well with this Margin again isn't spoken of any more.
    met(&mut u, "chrome", Needs::Any);
    met(&mut u, "firefox", needs("0.2.0"));
    assert_eq!(behind(&u), None);
    // It doesn't last: the next start says it only if it's still so.
    met(&mut u, "chrome", needs("0.3.0"));
    assert!(!u.kept().to_string().contains("behind"));

    // A nightly is older than the stable version after it, by the same count as the updates'.
    let mut nightly = Updates::new(v("0.2.0.14"), None, &kept(json!({ "ran": "0.2.0.14" })));
    assert_eq!(met(&mut nightly, "edge", needs("0.2.0.14")), []);
    assert_eq!(met(&mut nightly, "edge", needs("0.2.1")), [Do::Look]);

    // The new version waits for the quit already: nothing to look for.
    let mut u = ready(json!({}));
    assert_eq!(met(&mut u, "chrome", needs("0.2.1")), []);
    assert!(behind(&u).is_some() && u.state() == State::Ready(v("0.2.1")));
    // A copy built by hand can't update itself: it only says so.
    let mut own = Updates::new(v("0.2.0"), Some(Fixed::Own), &kept(json!({})));
    assert_eq!(met(&mut own, "chrome", Needs::Newer), []);
    assert!(behind(&own).is_some() && own.view()["state"] == "own");

    // As an app says it.
    let read = |o: Value| Event::read(&kept(o));
    let chrome = browsers::get("chrome").unwrap();
    for (said, its) in [
        (json!({ "is": "met", "browser": "chrome", "needs": "0.3.0" }), Needs::This(v("0.3.0"))),
        (json!({ "is": "met", "browser": "chrome" }), Needs::Any),
        (json!({ "is": "met", "browser": "chrome", "needs": "later" }), Needs::Any),
        (json!({ "is": "met", "browser": "chrome", "newer": true }), Needs::Newer),
    ] {
        assert_eq!(read(said), Some(Event::Met(chrome, its)));
    }
    assert_eq!(read(json!({ "is": "met", "browser": "netscape", "newer": true })), None);
}

#[test]
fn its_card_put_away_stays_away_for_a_day() {
    let mut u = looking(json!({}));
    u.happened(Event::Hide, NOW);
    u.happened(Event::Found(v("0.2.1"), false), NOW);
    u.happened(Event::Staged(v("0.2.1")), NOW);
    let hidden = |u: &Updates| u.view().get("hidden").is_some();
    assert!(!hidden(&u), "nothing was there yet to put away");
    assert_eq!(u.happened(Event::Hide, NOW), []);
    assert!(hidden(&u) && u.state() == State::Ready(v("0.2.1")), "it still goes in place at the next quit");
    assert_eq!(u.happened(Event::Tick, NOW + AWAY - 1.0), []);
    assert!(hidden(&u));
    assert_eq!(u.happened(Event::Tick, NOW + AWAY), [], "back, without a word");
    assert!(!hidden(&u));
    // A clock set back doesn't keep it away for longer.
    u.happened(Event::Hide, NOW + 100.0 * AWAY);
    u.happened(Event::Tick, NOW);
    assert!(!hidden(&u));
    // Another version is another card.
    let mut u = looking(json!({ "channel": "nightly" }));
    u.happened(Event::Found(v("0.2.0.5"), false), NOW);
    u.happened(Event::Staged(v("0.2.0.5")), NOW);
    u.happened(Event::Hide, NOW);
    assert!(hidden(&u));
    assert_eq!(u.happened(Event::Channel(Channel::Stable), NOW), [Do::Drop, Do::Look]);
    u.happened(Event::Found(v("0.2.1"), false), NOW);
    u.happened(Event::Staged(v("0.2.1")), NOW);
    assert!(!hidden(&u) && u.state() == State::Ready(v("0.2.1")));
}

#[test]
fn a_version_said_before_a_start_isnt_said_after_it() {
    let u = ready(json!({}));
    let mut next = Updates::new(v("0.2.0"), None, &kept(u.kept()));
    assert_eq!(next.happened(Event::Started, NOW), [], "the same version ran before");
    next.happened(Event::Asked, NOW);
    next.happened(Event::Found(v("0.2.1"), false), NOW);
    assert_eq!(next.happened(Event::Staged(v("0.2.1")), NOW), [], "it was said");
    assert_eq!(next.view()["state"], "ready", "and can still be found");
}

#[test]
fn never_an_older_one_whatever_the_feed_says() {
    for (running, found) in [("0.2.0", "0.1.0"), ("0.2.0", "0.2.0"), ("0.2.0.14", "0.2.0"), ("0.2.0.14", "0.2.0.13")] {
        let mut u = Updates::new(v(running), None, &kept(json!({ "channel": "nightly" })));
        u.happened(Event::Started, NOW);
        u.happened(Event::Asked, NOW);
        assert_eq!(u.happened(Event::Found(v(found), false), NOW), [Do::Stop], "{running} → {found}");
        assert_eq!(u.state(), State::Newest);
        // Nor one that got as far as being ready.
        u.happened(Event::Asked, NOW);
        assert_eq!(u.happened(Event::Staged(v(found)), NOW), [Do::Drop], "{running} → {found}");
    }
}

#[test]
fn a_nightly_only_for_who_asked_for_them() {
    let mut u = looking(json!({}));
    assert_eq!(u.happened(Event::Found(v("0.2.0.14"), false), NOW), [Do::Stop]);
    let mut u = looking(json!({ "channel": "nightly" }));
    assert_eq!(u.happened(Event::Found(v("0.2.0.14"), false), NOW), [Do::Download]);
    let mut u = looking(json!({ "channel": "nightly" }));
    assert_eq!(u.happened(Event::Found(v("0.2.1"), false), NOW), [Do::Download], "and the stable one after them");
    // Taken by hand, with nothing chosen yet: a nightly's reader gets the next.
    assert_eq!(Updates::new(v("0.2.0.3"), None, &Object::new()).channel(), Channel::Nightly);
    assert_eq!(Updates::new(v("0.2.0"), None, &Object::new()).channel(), Channel::Stable);
}

#[test]
fn another_channel_lets_go_of_what_isnt_its() {
    let nightly = Event::Channel(Channel::Nightly);
    let stable = Event::Channel(Channel::Stable);
    let mut u = margin(json!({}));
    assert_eq!(u.happened(nightly, NOW), [Do::Look]);
    u.happened(Event::Found(v("0.2.0.14"), false), NOW);
    assert_eq!(u.happened(stable, NOW), [Do::Stop, Do::Look], "on its way");
    u.happened(nightly, NOW);
    u.happened(Event::Found(v("0.2.0.14"), false), NOW);
    u.happened(Event::Staged(v("0.2.0.14")), NOW);
    assert_eq!(u.happened(stable, NOW), [Do::Drop, Do::Look], "ready: never put in place at the quit");
    // A stable one that's ready is both channels'.
    let mut u = ready(json!({}));
    assert_eq!(u.happened(nightly, NOW), []);
    assert_eq!(u.state(), State::Ready(v("0.2.1")));
    assert_eq!(u.happened(nightly, NOW), [], "the same again");
}

#[test]
fn back_to_stable_stays_until_a_newer_one() {
    let mut u = Updates::new(v("0.2.0.14"), None, &kept(json!({ "ran": "0.2.0.14", "channel": "stable" })));
    u.happened(Event::Started, NOW);
    u.happened(Event::Asked, NOW);
    u.happened(Event::Nothing, NOW);
    let view = u.view();
    assert_eq!(
        (&view["nightly"], &view["channel"], &view["state"]),
        (&json!(true), &json!("stable"), &json!("newest"))
    );
    u.happened(Event::Asked, NOW);
    assert_eq!(u.happened(Event::Found(v("0.2.1"), false), NOW), [Do::Download]);
}

#[test]
fn not_by_itself_waits_for_the_persons_word() {
    let mut u = looking(json!({ "byItself": false }));
    assert_eq!(u.happened(Event::Found(v("0.2.1"), false), NOW), [Do::Stop, Do::SayThere]);
    assert_eq!(u.state(), State::There(v("0.2.1")));
    assert_eq!(u.happened(Event::Tick, NOW + EVERY), [Do::Look], "a newer one may come meanwhile");
    assert_eq!(u.happened(Event::Found(v("0.2.1"), false), NOW), [Do::Stop], "said once");
    assert_eq!(u.happened(Event::Fetch, NOW), [Do::Download]);
    assert_eq!(u.happened(Event::ByItself(false), NOW), [], "asked for: it goes on");
    assert_eq!(u.happened(Event::Staged(v("0.2.1")), NOW), [Do::Say]);
    // Turned off while one comes in by itself; turned on with one waiting.
    let mut u = looking(json!({}));
    u.happened(Event::Found(v("0.2.1"), false), NOW);
    assert_eq!(u.happened(Event::ByItself(false), NOW), [Do::Stop]);
    assert_eq!(u.happened(Event::ByItself(true), NOW), [Do::Look]);
    // An administrator's password is never asked for out of nowhere.
    let mut u = looking(json!({}));
    assert_eq!(u.happened(Event::Found(v("0.2.1"), true), NOW), [Do::Stop, Do::SayThere]);
}

#[test]
fn looks_every_few_hours_after_sleep_and_later_after_a_failure() {
    let mut u = looking(json!({}));
    u.happened(Event::Nothing, NOW);
    assert_eq!(u.happened(Event::Tick, NOW + EVERY - 1.0), []);
    // Asleep over it: a moment after waking, the network back.
    let woke = NOW + HOUR * 30.0;
    u.happened(Event::Woke, woke);
    assert_eq!(u.happened(Event::Tick, woke + 1_000.0), []);
    assert_eq!(u.happened(Event::Tick, woke + AFTER_WAKE), [Do::Look]);
    // Woken long before it: nothing changes.
    let mut early = margin(json!({ "readAt": NOW - 1.0 }));
    early.happened(Event::Woke, NOW);
    assert_eq!(early.happened(Event::Tick, NOW + AFTER_WAKE), [], "looked a moment before this start");
    assert_eq!(early.happened(Event::Tick, NOW + HOUR), [Do::Look]);

    let mut at = NOW;
    for minutes in [30.0, 60.0, 120.0, 240.0, 240.0] {
        u.happened(Event::Failed(Why::Offline), at);
        assert_eq!(u.view()["why"], "offline");
        assert_eq!(u.happened(Event::Tick, at + minutes * MINUTE - 1.0), [], "{minutes}");
        at += minutes * MINUTE;
        assert_eq!(u.happened(Event::Tick, at), [Do::Look], "{minutes}");
    }
    u.happened(Event::Nothing, at);
    assert_eq!(u.happened(Event::Tick, at + EVERY), [Do::Look], "back to every few hours");
}

#[test]
fn a_clock_that_jumps_never_stops_it() {
    let mut u = margin(json!({ "readAt": NOW + HOUR * 9000.0 }));
    assert_eq!(u.happened(Event::Tick, NOW + AFTER_START), [Do::Look]);
    u.happened(Event::Nothing, NOW + HOUR * 9000.0);
    assert_eq!(u.happened(Event::Tick, NOW), []);
    assert_eq!(u.happened(Event::Tick, NOW + EVERY), [Do::Look]);
}

#[test]
fn the_first_start_of_a_new_version_is_told() {
    let mut u = Updates::new(v("0.2.1"), None, &kept(json!({ "ran": "0.2.0", "said": "0.2.1" })));
    assert_eq!(u.happened(Event::Started, NOW), [Do::Updated]);
    assert_eq!(u.view()["from"], "0.2.0");
    assert_eq!(u.kept()["ran"], "0.2.1");
    // The very first start of all: nothing to say it came from. An older copy put there by hand neither.
    // The very first looks at once, for what the feed says of the store.
    for (ran, todo) in [(json!({}), vec![Do::Updated, Do::Look]), (json!({ "ran": "0.3.0" }), vec![Do::Updated])] {
        let mut u = Updates::new(v("0.2.1"), None, &kept(ran));
        assert_eq!(u.happened(Event::Started, NOW), todo);
        assert_eq!(u.view().get("from"), None);
    }
}

/// The first steps in Chrome, Edge and Brave go by it, so it lasts from one start to the next, and goes when the feed says so.
#[test]
fn the_store_is_offered_once_it_has_an_extension_that_works() {
    let mut u = looking(json!({}));
    for (said, offered) in
        [("0.1.0", false), ("0.2.1", false), ("0.2.2", true), ("0.3.1", true), ("0.2.2.4", false), ("", false)]
    {
        let event = Event::read(&kept(json!({ "is": "store", "version": said }))).unwrap();
        assert_eq!(u.happened(event, NOW), [], "nothing to do for it");
        assert_eq!(u.view().get("store"), offered.then_some(&json!(true)), "{said}");
        let its = Some(said).filter(|v| !v.is_empty() && v.split('.').count() == 3); // (no nightly goes there)
        assert_eq!(u.view().get("storeVersion"), its.map(|v| json!(v)).as_ref(), "{said}");
        let again = Updates::new(v("0.2.0"), None, &kept(u.kept()));
        assert_eq!(again.view().get("store"), u.view().get("store"), "{said}, after a start");
    }
    assert_eq!(u.state(), State::Looking, "the look goes on");
    u.happened(Event::Store(Some(v("0.2.2"))), NOW);
    u.happened(Event::Failed(Why::Offline), NOW);
    assert_eq!(u.view()["store"], true, "a look that failed says nothing of it");
    for fixed in [Fixed::Own, Fixed::Place] {
        assert_eq!(
            Updates::new(v("0.2.0"), Some(fixed), &kept(u.kept())).view().get("store"),
            None,
            "its folder fits it"
        );
    }
}

#[test]
fn a_copy_that_cant_be_replaced_never_looks() {
    for (fixed, state) in [(Fixed::Own, "own"), (Fixed::Place, "place")] {
        let mut u = Updates::new(v("0.2.0"), Some(fixed), &Object::new());
        u.happened(Event::Started, NOW);
        assert_eq!(u.happened(Event::Tick, NOW + EVERY * 9.0), []);
        assert_eq!(u.happened(Event::Asked, NOW), []);
        assert_eq!(u.view()["state"], state);
    }
}

#[test]
fn a_late_word_changes_nothing() {
    let mut u = margin(json!({}));
    for event in [
        Event::Failed(Why::Download),
        Event::Progress(3),
        Event::Unpacking,
        Event::Staged(v("0.2.1")),
        Event::Found(v("0.2.1"), false),
        Event::Restart,
        Event::Fetch,
        Event::Nothing,
        Event::Stayed,
    ] {
        assert_eq!(u.happened(event, NOW), [], "{event:?}");
        assert_eq!(u.state(), State::Idle, "{event:?}");
    }
    // One that's ready stays so.
    let mut u = ready(json!({}));
    for event in [Event::Progress(3), Event::Nothing, Event::Found(v("0.2.1"), false)] {
        u.happened(event, NOW);
        assert_eq!(u.state(), State::Ready(v("0.2.1")), "{event:?}");
    }
    // The feed's version is gone again as the person asks for it.
    let mut u = looking(json!({ "byItself": false }));
    u.happened(Event::Found(v("0.2.1"), false), NOW);
    u.happened(Event::Fetch, NOW);
    u.happened(Event::Nothing, NOW);
    assert_eq!(u.state(), State::Newest);
}

#[test]
fn what_an_app_says_is_read() {
    let read = |value: Value| Event::read(&kept(value));
    assert_eq!(read(json!({ "is": "found", "version": "0.2.1" })), Some(Event::Found(v("0.2.1"), false)));
    assert_eq!(
        read(json!({ "is": "found", "version": "0.2.1", "password": true })),
        Some(Event::Found(v("0.2.1"), true))
    );
    assert_eq!(read(json!({ "is": "found", "version": "nope" })), Some(Event::Unreadable));
    assert_eq!(read(json!({ "is": "progress", "part": 250 })), Some(Event::Progress(100)));
    assert_eq!(read(json!({ "is": "failed", "why": "space" })), Some(Event::Failed(Why::Space)));
    assert_eq!(read(json!({ "is": "channel", "channel": "beta" })), None);
    assert_eq!(read(json!({ "is": "byItself", "on": false })), Some(Event::ByItself(false)));
    assert_eq!(read(json!({ "is": "hide" })), Some(Event::Hide));
    assert_eq!(read(json!({ "is": "what" })), None);
    for why in Why::ALL {
        assert_eq!(Why::read(why.name()), Some(why));
    }
    let mut u = margin(json!({}));
    let said = answer(&mut u, read(json!({ "is": "asked" })), NOW);
    assert_eq!(
        (&said["do"], &said["view"]["state"], &said["kept"]["channel"]),
        (&json!(["look"]), &json!("looking"), &json!("stable"))
    );
}

#[test]
fn a_newer_one_this_system_is_too_old_for_is_said_so() {
    let mut u = looking(json!({}));
    assert_eq!(u.happened(Event::read(&kept(json!({ "is": "tooNew" }))).unwrap(), NOW), []);
    assert_eq!((u.state(), u.view()["state"].clone()), (State::System, json!("system")));
    assert_eq!(u.happened(Event::Asked, NOW), [Do::Look], "asked again");
    u.happened(Event::TooNew, NOW);
    assert_eq!(u.happened(Event::Tick, NOW + EVERY), [Do::Look], "and by itself, as ever");
}

#[test]
fn a_feed_that_names_no_version_ends_the_look() {
    for version in [json!("9.9.9-evil"), json!(""), json!(3), Value::Null, json!("1.2")] {
        for is in ["found", "staged"] {
            let mut u = looking(json!({}));
            let event = Event::read(&kept(json!({ "is": is, "version": version }))).unwrap();
            assert_eq!(u.happened(event, NOW), [Do::Stop], "{is} {version}");
            assert_eq!(u.state(), State::Failed(Why::Feed));
            assert!(u.view().get("next").is_none());
        }
    }
}
