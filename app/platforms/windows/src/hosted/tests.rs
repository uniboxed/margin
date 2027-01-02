//! `--hosted`'s OS-neutral half with margin-core's real session and library (over a temporary folder) and a stand-in
//! for Margin's window: what Windows tells the session, in its order, and what reaches the window.

use std::cell::RefCell;
use std::collections::BTreeSet;
use std::rc::Rc;

use margin_core::data::library::LibraryStore;
use margin_core::data::store::DataStore;
use margin_core::geometry::Rect;
use margin_core::library::actions::Env;
use margin_core::library::js::CodePointOrder;
use margin_core::library::{Library, LibraryHost};
use margin_core::page::fill::Rgba;
use margin_core::session::{Out, Session};
use serde_json::{Value, json};

use super::answers;
use super::ports::{Desk, LibRef, WinPorts};
use super::window::{Facts, Heard, MarginWindow, Surface};

#[derive(Default)]
struct Fake {
    pushed: RefCell<Vec<String>>,
}

impl Surface for Rc<Fake> {
    fn push(&self, json: &str) {
        self.pushed.borrow_mut().push(json.to_owned());
    }
    fn show(&self) {}
    fn content(&self) -> Rect {
        Rect { x: 0.0, y: 0.0, width: 1100.0, height: 680.0 }
    }
    fn full_screen(&self) -> bool {
        false
    }
    fn focused(&self) -> bool {
        true
    }
    fn set_chrome(&self, _controls: Option<Rect>, _drags: &[Rect]) {}
    fn keyboard(&self, _on: bool) {}
    fn grace(&self, _until: Option<f64>) {}
    fn ground(&self, _colour: Rgba) {}
    fn holes(&self, _holes: &[(Rect, [f64; 4])], _fills: &[Rect]) {}
}

struct Host;

impl LibraryHost for Host {
    fn env(&self) -> Env {
        Env { now: 1_800_000_000_000.0, ids: vec!["aaaaaaaaaa".into(), "bbbbbbbbbb".into()] }
    }
    fn now(&self) -> f64 {
        1_800_000_000_000.0
    }
    fn changed(&self, _collections: &BTreeSet<String>) {}
}

/// An answer carried out as the runner does (win32.rs `drive`): each command answered at once, then `tick`.
fn drive(s: &Session, out: Out) {
    let mut next = out;
    for _ in 0..100 {
        if next.start.is_empty() && !next.ready {
            return;
        }
        for (id, c) in std::mem::take(&mut next.start) {
            let (v, _) = answers::answer(&c);
            drive(s, s.answer(id, v));
        }
        next = s.tick(0.0);
    }
    panic!("the session never settled");
}

struct Rig {
    library: Rc<Library>,
    session: Session,
    window: Rc<MarginWindow<Rc<Fake>>>,
    fake: Rc<Fake>,
}

fn rig(dir: &std::path::Path) -> Rig {
    let library =
        Rc::new(Library::new(LibraryStore::new(DataStore::new(dir).flat()), Box::new(Host), Box::new(CodePointOrder)));
    let desk = Rc::new(Desk::new(|| {}, |_, _| {}));
    let fake = Rc::new(Fake::default());
    let window = Rc::new(MarginWindow::new(1, fake.clone(), "Getting you started"));
    desk.windows.borrow_mut().push(window.clone());
    let options = json!({ "resumesLast": false, "preparesBrowser": false });
    let session = Session::new(Box::new(WinPorts(desk)), Box::new(LibRef(library.clone())), &options);
    library.set_sink(Some(session.sink()));
    Rig { library, session, window, fake }
}

fn hello(r: &Rig) -> Value {
    let state = r.session.state_text(&r.library, "", Some(r.window.id));
    serde_json::from_str(&r.window.hello(&Facts { state: &state, themes: "[]", apps: "[]", theme: None, browser: "" }))
        .unwrap()
}

fn edits(r: &Rig) -> Vec<String> {
    r.fake.pushed.borrow().iter().filter(|m| m.contains("\"edit-space\"")).cloned().collect()
}

#[test]
fn a_first_launch_makes_a_space_and_opens_its_editor_once_drawn_once() {
    let dir = tempfile::tempdir().unwrap();
    let r = rig(dir.path());
    for v in super::launch_inputs(1) {
        drive(&r.session, r.session.input(&v));
    }
    // (Its page's state has a space before it draws: the page draws only a state with one.)
    let spaces = hello(&r)["state"]["spaces"].clone();
    assert_eq!(spaces.as_array().map(Vec::len), Some(1), "{spaces}");
    assert!(edits(&r).is_empty(), "nothing opened before its page is drawn");
    assert_eq!(r.window.said("ready", b"{}"), Heard::Ready);
    drive(&r.session, r.session.input(&super::page_drawn(1)));
    let opened = edits(&r);
    assert_eq!(opened.len(), 1, "{opened:?}");
    let space = spaces[0]["id"].as_str().unwrap();
    assert!(opened[0].contains(space), "the space made, by its id: {}", opened[0]);
    drive(&r.session, r.session.input(&super::page_drawn(1)));
    assert_eq!(edits(&r).len(), 1, "the first time only");
}

#[test]
fn a_library_with_a_space_is_left_as_it_is() {
    let dir = tempfile::tempdir().unwrap();
    {
        let r = rig(dir.path());
        for v in super::launch_inputs(1) {
            drive(&r.session, r.session.input(&v));
        }
    }
    let r = rig(dir.path());
    for v in super::launch_inputs(1) {
        drive(&r.session, r.session.input(&v));
    }
    assert_eq!(hello(&r)["state"]["spaces"].as_array().map(Vec::len), Some(1), "no second space");
    r.window.said("ready", b"{}");
    drive(&r.session, r.session.input(&super::page_drawn(1)));
    assert!(edits(&r).is_empty(), "no editor opened on a later launch");
}
