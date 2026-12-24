//! The hosting core as a host app's shell calls it (Margin.app's Swift; the Windows shell is Rust and calls the core
//! itself): one object, one call that takes a request and returns its answer, both JSON. Sans IO: the caller passes
//! every fact; the core never reads the OS, a file or the time.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::choice::{self, ChoiceRule};
use crate::geometry::Rect;
use crate::system::ServerWindow;

/// A window server window as the caller sends it (system.rs `ServerWindow`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerWin {
    pub number: i64,
    pub pid: u32,
    #[serde(default)]
    pub layer: i32,
    pub bounds: Rect,
    #[serde(default = "yes")]
    pub on_screen: bool,
    #[serde(default = "one")]
    pub alpha: f64,
    #[serde(default)]
    pub order: usize,
}

fn yes() -> bool {
    true
}
fn one() -> f64 {
    1.0
}

impl From<&ServerWin> for ServerWindow {
    fn from(w: &ServerWin) -> Self {
        ServerWindow {
            number: w.number,
            pid: w.pid,
            layer: w.layer,
            bounds: w.bounds,
            on_screen: w.on_screen,
            alpha: w.alpha,
            order: w.order,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Request {
    /// Which window to host (choice.rs): from `server` (all of the app's, front to back), the pid, and the excluded.
    #[serde(rename_all = "camelCase")]
    Choose {
        server: Vec<ServerWin>,
        pid: u32,
        #[serde(default)]
        excluded: Vec<i64>,
        #[serde(default)]
        in_space: Vec<i64>,
        main: Option<i64>,
        focused: Option<i64>,
        #[serde(default)]
        standard: Vec<i64>,
        server_allowed: bool,
    },
    /// The windows of `pid` Margin could host, front first (choice.rs `candidates`).
    #[serde(rename_all = "camelCase")]
    Candidates {
        server: Vec<ServerWin>,
        pid: u32,
        #[serde(default)]
        excluded: Vec<i64>,
        /// The windows read as ordered out, those in a user Space, and whether the app is hidden: a window drawn nowhere
        /// is never a candidate (choice.rs `drawn_nowhere`). Absent: none read.
        #[serde(default)]
        ordered_out: Vec<i64>,
        #[serde(default)]
        in_space: Vec<i64>,
        #[serde(default)]
        hidden: Option<bool>,
    },
    /// How long the engine waits for each thing it asks of the OS (waits.rs).
    Constants,
}

/// The hosting core behind its call (no state: each request brings its facts).
#[derive(Debug, Default)]
pub struct HostCore {}

impl HostCore {
    pub fn new() -> Self {
        Self::default()
    }

    /// One request (JSON) → its answer (JSON). Never panics on bad input: `{"error": …}`.
    pub fn call(&mut self, request: &str) -> String {
        match serde_json::from_str::<Request>(request) {
            Ok(r) => Self::handle(r).to_string(),
            Err(e) => json!({ "error": format!("bad request: {e}") }).to_string(),
        }
    }

    fn handle(r: Request) -> Value {
        match r {
            Request::Choose { server, pid, excluded, in_space, main, focused, standard, server_allowed } => {
                let list: Vec<ServerWindow> = server.iter().map(ServerWindow::from).collect();
                let excluded: BTreeSet<i64> = excluded.into_iter().collect();
                let candidates = choice::candidates(&list, pid, |n| excluded.contains(&n));
                let in_space: BTreeSet<i64> = in_space.into_iter().collect();
                let got: Option<(i64, ChoiceRule)> =
                    choice::choose(&candidates, &in_space, main, focused, &standard, server_allowed);
                let numbers: Vec<i64> = candidates.iter().map(|w| w.number).collect();
                json!({
                    "candidates": numbers,
                    "choice": got.map(|(n, rule)| json!({ "number": n, "rule": rule, "text": rule.text() })),
                })
            }
            Request::Candidates { server, pid, excluded, ordered_out, in_space, hidden } => {
                let list: Vec<ServerWindow> = server.iter().map(ServerWindow::from).collect();
                let excluded: BTreeSet<i64> = excluded.into_iter().collect();
                let out: BTreeSet<i64> = ordered_out.into_iter().collect();
                let spaced: BTreeSet<i64> = in_space.into_iter().collect();
                let drawn_nowhere =
                    |n: i64| choice::drawn_nowhere(Some(!out.contains(&n)), spaced.contains(&n), hidden);
                let numbers: Vec<i64> = choice::candidates(&list, pid, |n| excluded.contains(&n) || drawn_nowhere(n))
                    .iter()
                    .map(|w| w.number)
                    .collect();
                json!({ "candidates": numbers })
            }
            Request::Constants => json!({ "waits": super::waits::Waits::default().json() }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn call(core: &mut HostCore, v: Value) -> Value {
        serde_json::from_str(&core.call(&v.to_string())).unwrap()
    }

    #[test]
    fn choose_through_a_call() {
        let mut core = HostCore::new();
        let w = |n: i64, on: bool, order: usize| json!({ "number": n, "pid": 7, "bounds": { "x": 0, "y": 0, "width": 1292, "height": 888 }, "onScreen": on, "order": order });
        let got = call(
            &mut core,
            json!({ "type": "choose", "server": [w(10, false, 0), w(13, true, 1)], "pid": 7, "main": 10, "focused": null, "serverAllowed": true }),
        );
        assert_eq!(got["choice"]["number"], 13);
        assert_eq!(got["choice"]["rule"], "onScreen");
    }

    #[test]
    fn constants_and_candidates() {
        let mut core = HostCore::new();
        let c = call(&mut core, json!({ "type": "constants" }));
        assert_eq!(c["waits"]["launchWait"], json!(super::super::waits::Waits::default().launch));
        let w = |n: i64, pid: u32, width: f64| json!({ "number": n, "pid": pid, "bounds": { "x": 0, "y": 0, "width": width, "height": 500 }, "order": n });
        let got = call(
            &mut core,
            json!({ "type": "candidates", "server": [w(3, 7, 800.0), w(1, 7, 800.0), w(2, 8, 800.0), w(4, 7, 50.0)], "pid": 7, "excluded": [3] }),
        );
        assert_eq!(got["candidates"], json!([1]));
        // FaceTime's closed windows (ordered out in their Desktop, its app not hidden): never candidates. Ordered out in
        // no Space (the Phone's window until it's activated, a spare): kept, as a hidden app's.
        let got = call(
            &mut core,
            json!({ "type": "candidates", "server": [w(1, 7, 800.0), w(5, 7, 800.0), w(6, 7, 800.0), w(8, 7, 800.0)], "pid": 7,
                    "orderedOut": [5, 6, 8], "inSpace": [1, 5, 6], "hidden": false }),
        );
        assert_eq!(got["candidates"], json!([1, 8]));
        let got = call(
            &mut core,
            json!({ "type": "candidates", "server": [w(5, 7, 800.0), w(6, 7, 800.0)], "pid": 7, "orderedOut": [5, 6], "inSpace": [5, 6], "hidden": true }),
        );
        assert_eq!(got["candidates"], json!([5, 6]));
    }

    #[test]
    fn bad_input_is_an_error_never_a_panic() {
        let mut core = HostCore::new();
        for bad in ["", "{", "null", r#"{"type":"nope"}"#, r#"{"type":"choose"}"#, r#"{"type":"candidates","pid":"x"}"#]
        {
            let v: Value = serde_json::from_str(&core.call(bad)).unwrap();
            assert!(v["error"].is_string(), "{bad}: {v}");
        }
    }
}
