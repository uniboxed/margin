use super::*;

#[test]
fn moments_are_read_however_theyre_said() {
    assert_eq!(iso("1970-01-01T00:00:00Z"), Some(0.0));
    assert_eq!(iso("2026-12-29T14:00:00Z"), Some(1_798_552_800_000.0));
    assert_eq!(iso("2026-12-29T14:00:00.512+02:00"), Some(1_798_545_600_000.0));
    assert_eq!(iso("2024-02-29T00:00:00-0530"), Some(1_709_184_600_000.0));
    assert_eq!(iso("soon"), None);
    assert_eq!(iso("2026-02-29T00:00:00Z"), None);
    assert_eq!(iso("2026-12-29T14:00:00+03:64"), None);
    assert_eq!(iso("2026-12-29T14:00:00-999999999999999999"), None);
    assert_eq!(moment(Some(&json!(1_798_552_800))), Some(1_798_552_800_000.0));
    assert_eq!(moment(Some(&json!(1_798_552_800_000i64))), Some(1_798_552_800_000.0));
    assert_eq!(moment(Some(&json!(null))), None);
}

#[test]
fn a_window_thats_over_says_nothing() {
    let bar = |span, used, resets| Bar { span, models: None, used, resets };
    let mut u = Usage::default();
    assert!(u.is_old(0.0));
    u.merge(vec![bar(Span::FiveHours, 82.0, Some(1000.0)), bar(Span::Week, 12.0, None)], 500.0);
    assert_eq!(u.nearest(600.0).map(|b| b.span), Some(Span::FiveHours));
    assert_eq!(u.nearest(1000.0).map(|b| b.span), Some(Span::Week));
    assert_eq!(u.to_json(1000.0)["windows"].as_array().map(Vec::len), Some(1));
    // (Only what changed is said anew.)
    u.merge(vec![bar(Span::Week, 13.0, None)], 700.0);
    assert_eq!(u.bars.len(), 2);
    assert!(!u.is_old(700.0 + EVERY - 1.0) && u.is_old(700.0 + EVERY));
    // (Nothing said: said so, no zero.)
    let mut none = Usage::default();
    none.merge(vec![], 1.0);
    assert_eq!(none.to_json(1.0)["state"], "not_given");
}

#[test]
fn windows_are_named_by_their_length() {
    assert_eq!(
        (Span::of_minutes(300), Span::of_minutes(10_080), Span::of_minutes(43_200)),
        (Span::FiveHours, Span::Week, Span::Month)
    );
    assert_eq!(Span::of_minutes(1440).words(), "1 day");
    assert_eq!(Span::of_minutes(180).words(), "3 hours");
    assert_eq!(percent(Some(&json!(0.82)), true), Some(82.0));
    assert_eq!(percent(Some(&json!(140)), false), Some(100.0));
}
