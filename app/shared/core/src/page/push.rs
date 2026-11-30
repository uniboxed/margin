//! What Margin's window pushes to its page (MarginWindowController.swift's pushes, their bytes): the page card's state,
//! and the envelopes around the texts the session and the window already make (the library's state, the windows, the
//! theme, the themes, Margin's own page). Only the ones Windows' hosted window sends yet; the rest come with the branch
//! that needs each.
//!
//! The Mac's MarginWindowController builds these in Swift until it switches (refactor/core-window-source).

use super::Page;
use super::hello::ns_string;

impl Page {
    /// The page card's state for its page (MarginWindowController `pageStateJSON`): its state, the loader's words
    /// (null: none), the loader's app (`bundleId`, only with one), `starting` while Margin starts, what's wrong at the
    /// start (`stuck`, only while starting), and `slow` while the browser's copy is slow.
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::page::{Pace, PageState};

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
