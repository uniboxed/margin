//! What Margin's window pushes to its page (MarginWindowController.swift's pushes, their bytes): the page card's state,
//! the envelopes around the texts the session and the window already make (the library's state, the windows, the
//! theme, the themes, Margin's own page), whether the page area hosts and may slide, the hosted windows' frames, and
//! the pointer's (where it is and left, its hover, a press outside), numbers as Swift writes a `Double`. Only the ones
//! Windows' hosted window sends; the rest come with the branch that needs each.
//!
//! The Mac's MarginWindowController builds the pointer's and the hosted frames' in Swift until it switches (wave 3).

use super::hello::ns_string;
use super::{Page, role};
use crate::geometry::Rect;

impl Page {
    /// The page card's state for its page (MarginWindowController `pageStateJSON`): its state, the loader's words
    /// (null: none), the loader's app (`bundleId`, only with one), `starting` while Margin starts, what's wrong at the
    /// start (`stuck`, only while starting), `slow` while the browser's copy is slow, and `why` on the outside and the
    /// failed card.
    pub fn state_message(&self) -> String {
        let starting = self.starting();
        let mut o = String::with_capacity(128);
        o.push_str("{\"type\":\"pageState\",\"state\":\"");
        o.push_str(self.state().as_str());
        o.push_str("\",\"label\":");
        match self.loader() {
            Some(l) => ns_string(&mut o, l),
            None => o.push_str("null"),
        }
        if let Some(app) = self.loader_app() {
            o.push_str(",\"bundleId\":");
            ns_string(&mut o, app);
        }
        if starting {
            o.push_str(",\"starting\":true");
            if let Some(why) = self.stuck() {
                o.push_str(",\"stuck\":");
                ns_string(&mut o, why);
            }
        }
        if self.copy_slow() {
            o.push_str(",\"slow\":true");
        }
        if self.minimized_restorable() {
            o.push_str(",\"restorable\":true");
        }
        if let Some(why) = self.card_why() {
            o.push_str(",\"why\":");
            ns_string(&mut o, why);
        }
        o.push('}');
        o
    }
}

/// `{"type":<kind>,"<key>":<json>}`: a text already JSON (the theme's package, the themes' list, the windows' list)
/// handed to the page as it is (MarginWindowController's `theme` l.1878 and l.1887, `themes` l.2156, `windows`
/// l.1494).
pub fn envelope(kind: &str, key: &str, json: &str) -> String {
    let mut o = String::with_capacity(kind.len() + key.len() + json.len() + 16);
    o.push_str("{\"type\":\"");
    o.push_str(kind);
    o.push_str("\",\"");
    o.push_str(key);
    o.push_str("\":");
    o.push_str(json);
    o.push('}');
    o
}

/// What the window draws (MarginWindowController l.1875): the library's state (the session's `state_text`) and the
/// windows' list, both JSON.
pub fn state(state: &str, windows: &str) -> String {
    let mut o = String::with_capacity(state.len() + windows.len() + 40);
    o.push_str("{\"type\":\"state\",\"state\":");
    o.push_str(state);
    o.push_str(",\"windows\":");
    o.push_str(windows);
    o.push('}');
    o
}

/// One Margin window as its page lists it (MarginWindowController `windowsJSON`, l.1483: a list of the one window, its
/// id twice, `fullscreen` or `normal`, whether it has the keys). The Swift's dictionary wrote its keys in a new order each
/// launch; here always this one.
pub fn windows_list(window: i64, full_screen: bool, focused: bool) -> String {
    format!(
        "[{{\"windowId\":{window},\"id\":{window},\"state\":\"{}\",\"focused\":{focused}}}]",
        if full_screen { "fullscreen" } else { "normal" }
    )
}

/// Margin's own page in the page area (MarginWindowController l.179), null: none (the launcher).
pub fn margin_page(page: Option<&str>) -> String {
    let mut o = String::with_capacity(48);
    o.push_str("{\"type\":\"marginPage\",\"page\":");
    match page {
        Some(p) => ns_string(&mut o, p),
        None => o.push_str("null"),
    }
    o.push('}');
    o
}

/// One of Margin's own pages it has (library/state.rs `MARGIN_PAGES`), else none (the launcher drawn).
pub fn known_margin_page(page: Option<&str>) -> Option<&str> {
    page.filter(|p| crate::library::state::margin_page_title(p).is_some())
}

/// A window's known minimum (a split pane's, an app's), rounded up to whole points: what's kept and compared.
pub fn round_minimum(width: f64, height: f64) -> (f64, f64) {
    (width.ceil(), height.ceil())
}

/// The minimums its page reads (`{"<key>":[w,h],…}`, in key order, whole points), for `paneMin`'s `items`, `appMin`'s
/// `apps` and the hello.
pub fn minimums_json(minimums: &std::collections::BTreeMap<String, (f64, f64)>) -> String {
    let mut o = String::with_capacity(2 + minimums.len() * 24);
    o.push('{');
    for (i, (k, (w, h))) in minimums.iter().enumerate() {
        if i > 0 {
            o.push(',');
        }
        ns_string(&mut o, k);
        o.push_str(&format!(":[{},{}]", *w as i64, *h as i64));
    }
    o.push('}');
    o
}

/// A split's panes' minimums and floors as its page reads them (`paneMin`'s `items`, the hello's `paneMin`): a pane's
/// window's minimum `[w,h]` (the arrow that opens its pane to fit), its floor `[w,h,1]` (docs/PEEK-SPLIT.md §4c: a
/// window-mode window's own size, its pane never laid out below it), both `[w,h,floor w,floor h]`. In key order, whole
/// points.
pub fn pane_minimums_json(
    minimums: &std::collections::BTreeMap<String, (f64, f64)>,
    floors: &std::collections::BTreeMap<String, (f64, f64)>,
) -> String {
    let all: std::collections::BTreeSet<&String> = minimums.keys().chain(floors.keys()).collect();
    let mut o = String::with_capacity(2 + all.len() * 26);
    o.push('{');
    for (i, k) in all.into_iter().enumerate() {
        if i > 0 {
            o.push(',');
        }
        ns_string(&mut o, k);
        let whole = |(w, h): &(f64, f64)| format!("{},{}", *w as i64, *h as i64);
        o.push_str(&match (minimums.get(k), floors.get(k)) {
            (Some(m), Some(f)) => format!(":[{},{}]", whole(m), whole(f)),
            (Some(m), None) => format!(":[{}]", whole(m)),
            (None, f) => format!(":[{},1]", whole(f.unwrap_or(&(0.0, 0.0)))),
        });
    }
    o.push('}');
    o
}

/// A `Double` as Swift's string interpolation writes it (its `description`): the shortest text that reads back as it,
/// with `.0` on a whole number, in exponent form (`1e-05`, `1e+16`) below 1e-4 and from 1e16, `nan`, `inf`.
pub fn swift_double(x: f64) -> String {
    if x.is_nan() {
        return "nan".into();
    }
    if x.is_infinite() {
        return if x > 0.0 { "inf" } else { "-inf" }.into();
    }
    let a = x.abs();
    if a == 0.0 || (1e-4..1e16).contains(&a) {
        // (Rust's shortest text that reads back as it, never in exponent form: Swift's digits.)
        let s = format!("{x}");
        return if s.contains('.') { s } else { s + ".0" };
    }
    let e = format!("{x:e}");
    let (mantissa, exp) = e.split_once('e').unwrap_or((&e, "0"));
    let exp: i32 = exp.parse().unwrap_or(0);
    format!("{mantissa}e{}{:02}", if exp < 0 { '-' } else { '+' }, exp.abs())
}

/// Whether the page area is hosting (MarginWindowController l.538) and whether it may pass the window's edge (l.554).
pub fn page_hosted(on: bool) -> String {
    format!("{{\"type\":\"pageHosted\",\"on\":{on}}}")
}
/// The covered route's strip the page draws at the page area's top (host/layout.rs `covered_strip`), points; 0: none.
pub fn host_strip(height: f64) -> String {
    let height = if height.is_finite() { height.max(0.0) } else { 0.0 };
    format!("{{\"type\":\"hostStrip\",\"height\":{height}}}")
}
/// The band the page draws above a Chrome or Edge pane stacked below another (`Page::set_pane_band`), points; 0: none
/// (Safari's toolbar band, the page's own).
pub fn host_band(height: f64) -> String {
    let height = if height.is_finite() { height.max(0.0) } else { 0.0 };
    format!("{{\"type\":\"hostBand\",\"height\":{height}}}")
}
pub fn page_slides(on: bool) -> String {
    format!("{{\"type\":\"pageSlides\",\"on\":{on}}}")
}

/// Where the pointer is, in the page's coordinates, while the page wants it (l.1133), and where it left (l.1134).
/// `held`: a button is down (said only then).
pub fn pointer(x: f64, y: f64, held: bool) -> String {
    let held = if held { ",\"held\":true" } else { "" };
    format!("{{\"type\":\"pointer\",\"x\":{},\"y\":{}{held}}}", swift_double(x), swift_double(y))
}
/// (NaN: it isn't over the window any more, wherever it is.)
pub fn pointer_left(x: f64, y: f64, held: bool) -> String {
    if x.is_nan() {
        return "{\"type\":\"pointerLeft\",\"gone\":true}".into();
    }
    let held = if held { ",\"held\":true" } else { "" };
    format!("{{\"type\":\"pointerLeft\",\"x\":{},\"y\":{}{held}}}", swift_double(x), swift_double(y))
}

/// Where the pointer hovers over what's under the page (l.1176), None: nowhere any more (l.1180).
pub fn hover_at(at: Option<(f64, f64)>) -> String {
    match at {
        Some((x, y)) => format!("{{\"type\":\"hoverAt\",\"x\":{},\"y\":{}}}", swift_double(x), swift_double(y)),
        None => "{\"type\":\"hoverAt\"}".into(),
    }
}

/// A press outside the page (l.1222): its menus and fields let go.
pub fn press_outside() -> String {
    "{\"type\":\"pressOutside\"}".into()
}

impl Page {
    /// The hosted window's frame in the page's coordinates (l.1013: `[x, y, w, h]` rounded, from the content's top
    /// left), `null`: none hosted. Its push is `envelope("hostedFrame", "rect", …)`.
    pub fn hosted_frame_json(&self, content: Rect) -> String {
        self.hosted_frame().map_or_else(|| "null".into(), |f| frame_rect(f, content))
    }

    /// Every visible host's window while several are (l.741: role, focused, z, rect as the hosted frame's, each one's
    /// frame read, else its rect). Its push is `envelope("hostedFrames", "frames", …)`.
    pub fn hosted_frames_json(&self, content: Rect) -> String {
        let items: Vec<String> = self
            .visible()
            .iter()
            .map(|v| {
                let f = self.frame(v.window).unwrap_or(v.rect);
                let role = match v.role {
                    role::PANE => "pane",
                    role::CARD => "card",
                    _ => "main",
                };
                format!(
                    "{{\"role\":\"{role}\",\"focused\":{},\"z\":{},\"rect\":{}}}",
                    v.focused,
                    v.z,
                    frame_rect(f, content)
                )
            })
            .collect();
        format!("[{}]", items.join(","))
    }
}

/// A frame in the page's coordinates, `[x, y, w, h]`, each rounded as Swift's `rounded()` (half away from zero).
fn frame_rect(f: Rect, c: Rect) -> String {
    let n = |v: f64| v.round() as i64;
    format!("[{},{},{},{}]", n(f.x - c.x), n(f.y - c.y), n(f.width), n(f.height))
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::page::{Pace, PageState, Shown};

    // Each vector is the text MarginWindowController's line makes for the same facts (its `jsonString`:
    // JSONSerialization with `.fragmentsAllowed`, which writes `/` as `\/` and keeps other letters as they are).

    const START: &str = "Starting Margin…";

    fn hosting() -> Page {
        let mut p = Page::new(0.12, START);
        p.set_hosting(true);
        p
    }

    #[test]
    fn the_page_state_as_page_state_json_writes_it() {
        // (l.980: nothing shown, no loader: the launcher.)
        let p = Page::new(0.12, START);
        assert_eq!(p.state(), PageState::Empty);
        assert_eq!(p.state_message(), r#"{"type":"pageState","state":"empty","label":null}"#);

        // (The engine's slow step: `loading` at once, with its words and the app's id; `/` as `\/`.)
        let mut p = hosting();
        assert!(p.set_loading(Some("Opening TextEdit/Notes"), Some("com.apple.TextEdit")));
        p.settle(1.0);
        assert_eq!(p.state(), PageState::Loading);
        assert_eq!(
            p.state_message(),
            r#"{"type":"pageState","state":"loading","label":"Opening TextEdit\/Notes","bundleId":"com.apple.TextEdit"}"#
        );

        // (`slow`: a slow show's copy said slow, l.982's last part.)
        let mut p = hosting();
        p.set_showing(Some("Notes"), Some("com.apple.Notes"), Pace::Slow);
        p.settle(1.0);
        assert!(p.set_copy_slow(true) && p.copy_slow());
        assert_eq!(
            p.state_message(),
            r#"{"type":"pageState","state":"loading","label":"Notes","bundleId":"com.apple.Notes","slow":true}"#
        );

        // (Its app open outside Margin: `outside`, its name and app, never `restorable`.)
        let mut p = Page::new(0.12, START);
        assert!(p.set_outside(Some("Notes"), Some("com.apple.Notes"), None));
        p.settle(1.0);
        assert_eq!(
            p.state_message(),
            r#"{"type":"pageState","state":"outside","label":"Notes","bundleId":"com.apple.Notes"}"#
        );

        // (Couldn't be shown: `failed`, its name and app, and why, a code the page has the words for.)
        let mut p = Page::new(0.12, START);
        assert!(p.set_failed(Some("Notes"), Some("com.apple.Notes"), Some("window")));
        p.settle(1.0);
        assert_eq!(
            p.state_message(),
            r#"{"type":"pageState","state":"failed","label":"Notes","bundleId":"com.apple.Notes","why":"window"}"#
        );
    }

    #[test]
    fn stuck_only_while_starting() {
        // (Not starting: what's wrong is kept, never said.)
        let mut p = Page::new(0.12, START);
        p.set_stuck(Some("Safari isn't answering"));
        assert_eq!(p.state_message(), r#"{"type":"pageState","state":"empty","label":null}"#);

        // (Starting: the start's loader, `starting`, and what's wrong after it; no app, no `bundleId`.)
        let mut p = hosting();
        p.set_showing(Some(START), None, Pace::Slow);
        p.settle(1.0);
        assert!(p.starting());
        p.set_stuck(Some("Safari isn't answering"));
        assert_eq!(
            p.state_message(),
            r#"{"type":"pageState","state":"loading","label":"Starting Margin…","starting":true,"stuck":"Safari isn't answering"}"#
        );
        p.set_stuck(None);
        assert_eq!(
            p.state_message(),
            r#"{"type":"pageState","state":"loading","label":"Starting Margin…","starting":true}"#
        );
    }

    #[test]
    fn a_label_escaped_as_json_serialization_does() {
        let mut p = hosting();
        p.set_showing(Some("A \"quoted\"\tname\\"), None, Pace::Slow);
        p.settle(1.0);
        assert_eq!(p.state_message(), r#"{"type":"pageState","state":"loading","label":"A \"quoted\"\tname\\"}"#);
    }

    #[test]
    fn doubles_as_swift_writes_them() {
        // (Swift's `"\(x)"` for a Double: these are its outputs.)
        for (x, s) in [
            (12.0, "12.0"),
            (12.5, "12.5"),
            (-3.0, "-3.0"),
            (0.0, "0.0"),
            (-0.0, "-0.0"),
            (0.1, "0.1"),
            (467.25, "467.25"),
            (0.0001, "0.0001"),
            (0.00001, "1e-05"),
            (1.5e-7, "1.5e-07"),
            (9_007_199_254_740_992.0, "9007199254740992.0"),
            (1e16, "1e+16"),
            (1.25e20, "1.25e+20"),
            (f64::NAN, "nan"),
            (f64::INFINITY, "inf"),
            (f64::NEG_INFINITY, "-inf"),
        ] {
            assert_eq!(swift_double(x), s, "{x:?}");
        }
    }

    #[test]
    fn the_pointer_and_page_pushes_as_the_swift_writes_them() {
        assert_eq!(page_hosted(true), r#"{"type":"pageHosted","on":true}"#);
        assert_eq!(page_slides(false), r#"{"type":"pageSlides","on":false}"#);
        assert_eq!(pointer(10.0, 467.5, false), r#"{"type":"pointer","x":10.0,"y":467.5}"#);
        assert_eq!(pointer(10.0, 467.5, true), r#"{"type":"pointer","x":10.0,"y":467.5,"held":true}"#);
        assert_eq!(pointer_left(f64::NAN, 0.0, false), r#"{"type":"pointerLeft","gone":true}"#);
        assert_eq!(pointer_left(-1.0, 0.0, false), r#"{"type":"pointerLeft","x":-1.0,"y":0.0}"#);
        assert_eq!(pointer_left(-1.0, 0.0, true), r#"{"type":"pointerLeft","x":-1.0,"y":0.0,"held":true}"#);
        assert_eq!(hover_at(Some((3.0, 4.25))), r#"{"type":"hoverAt","x":3.0,"y":4.25}"#);
        assert_eq!(hover_at(None), r#"{"type":"hoverAt"}"#);
        assert_eq!(press_outside(), r#"{"type":"pressOutside"}"#);
    }

    #[test]
    fn the_hosted_frames_in_the_pages_coordinates_rounded() {
        let content = Rect { x: 100.0, y: 50.0, width: 1200.0, height: 800.0 };
        let mut p = hosting();
        assert_eq!(p.hosted_frame_json(content), "null", "none hosted");
        p.set_hosted_frame(Some(Rect { x: 360.5, y: 58.4, width: 931.5, height: 783.49 }));
        // (Swift's `rounded()`: half away from zero.)
        assert_eq!(p.hosted_frame_json(content), "[261,8,932,783]");
        assert_eq!(
            envelope("hostedFrame", "rect", &p.hosted_frame_json(content)),
            r#"{"type":"hostedFrame","rect":[261,8,932,783]}"#
        );
        assert_eq!(p.hosted_frames_json(content), "[]", "none visible");
        p.set_visible(&[
            Shown {
                window: 7,
                rect: Rect { x: 360.0, y: 58.0, width: 400.0, height: 780.0 },
                z: 0,
                role: crate::page::role::PANE,
                focused: false,
            },
            Shown {
                window: 8,
                rect: Rect { x: 770.0, y: 58.0, width: 520.0, height: 780.0 },
                z: 1,
                role: crate::page::role::CARD,
                focused: true,
            },
        ]);
        // (A frame read wins over the rect; one not read: its rect.)
        p.set_frames([(7, Rect { x: 361.0, y: 59.0, width: 398.0, height: 778.0 })]);
        assert_eq!(
            p.hosted_frames_json(content),
            r#"[{"role":"pane","focused":false,"z":0,"rect":[261,9,398,778]},{"role":"card","focused":true,"z":1,"rect":[670,8,520,780]}]"#
        );
    }

    #[test]
    fn the_envelopes_as_the_swift_writes_them() {
        // (l.1878/l.1887, l.2156, l.1494: the texts handed on as they are.)
        assert_eq!(envelope("theme", "theme", r#"{"id":"arcadia"}"#), r#"{"type":"theme","theme":{"id":"arcadia"}}"#);
        assert_eq!(envelope("themes", "list", "[]"), r#"{"type":"themes","list":[]}"#);
        assert_eq!(envelope("windows", "list", r#"[{"id":1}]"#), r#"{"type":"windows","list":[{"id":1}]}"#);
        // (l.1875.)
        assert_eq!(state(r#"{"spaces":[]}"#, "[]"), r#"{"type":"state","state":{"spaces":[]},"windows":[]}"#);
        // (l.1483: the one window, its keys as written here.)
        assert_eq!(windows_list(3, false, true), r#"[{"windowId":3,"id":3,"state":"normal","focused":true}]"#);
        assert_eq!(windows_list(4, true, false), r#"[{"windowId":4,"id":4,"state":"fullscreen","focused":false}]"#);
        // (l.179: a string, or null for the launcher.)
        assert_eq!(margin_page(Some("settings")), r#"{"type":"marginPage","page":"settings"}"#);
        assert_eq!(margin_page(None), r#"{"type":"marginPage","page":null}"#);
        assert_eq!(margin_page(Some("a/b")), r#"{"type":"marginPage","page":"a\/b"}"#);
    }
}

#[cfg(test)]
mod minimums_tests {
    use super::*;
    use std::collections::BTreeMap;

    #[test]
    fn margin_pages_it_has_minimums_rounded_up_and_written_in_key_order() {
        assert_eq!(known_margin_page(Some("settings")), Some("settings"));
        assert_eq!(known_margin_page(Some("nope")), None);
        assert_eq!(known_margin_page(None), None);
        assert_eq!(round_minimum(220.2, 300.0), (221.0, 300.0));
        let m: BTreeMap<String, (f64, f64)> =
            [("b".to_string(), (221.0, 300.0)), ("a/\"x".to_string(), (500.0, 400.0))].into_iter().collect();
        assert_eq!(minimums_json(&m), r#"{"a\/\"x":[500,400],"b":[221,300]}"#);
        assert_eq!(minimums_json(&BTreeMap::new()), "{}");
        let f = BTreeMap::from([("b".to_string(), (857.0, 553.0)), ("c".to_string(), (640.0, 0.0))]);
        assert_eq!(
            pane_minimums_json(&m, &f),
            r#"{"a\/\"x":[500,400],"b":[221,300,857,553],"c":[640,0,1]}"#,
            "a minimum and a floor of the same pane"
        );
        assert_eq!(pane_minimums_json(&m, &BTreeMap::new()), minimums_json(&m));
    }
}
