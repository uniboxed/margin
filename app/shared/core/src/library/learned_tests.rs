// learned.rs: a pick learned and written, its weight as it ages, the last pick for a text first, bounds, the file
// read back, a bad one left unread, clearing; and the library object's path (palettePicked, paletteForget).

use serde_json::{Value, json};

use super::*;

const NOW: f64 = 1_764_590_400_000.0;
const DAY: f64 = 86_400_000.0;

fn said_now(store: &mut LearnedStore, now: f64) -> Value {
    store
        .text(now)
        .map(|t| serde_json::from_str::<Value>(&format!("{{{t}}}")).unwrap()["learned"].clone())
        .unwrap_or(Value::Null)
}

#[test]
fn a_pick_learned_said_and_read_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = LearnedStore::beside(dir.path());
    assert_eq!(store.text(NOW), None, "nothing learned: nothing said");
    let line = store.pick("  GI ", "pin:p-lab", NOW).unwrap();
    assert!(line.contains("1 kept") && !line.contains("gi") && !line.contains("p-lab"), "counts only: {line}");
    let v = said_now(&mut store, NOW);
    assert_eq!(v["picks"], json!([["gi", "pin:p-lab", 1.0]]), "lower case, its words one space apart");
    assert_eq!(v["often"], json!({ "pin:p-lab": 0.25 }), "N / (N + 3)");
    // Again: counted, its weight a little higher.
    store.pick("gi", "pin:p-lab", NOW).unwrap();
    assert_eq!(said_now(&mut store, NOW)["picks"], json!([["gi", "pin:p-lab", 1.1]]));
    // Written, readable by its user only, and read back by another store.
    let path = dir.path().join(FILE);
    assert!(path.exists());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
    }
    let mut again = LearnedStore::beside(dir.path());
    assert_eq!(again.picks(), &[Pick { query: "gi".into(), key: "pin:p-lab".into(), count: 2, at: NOW }]);
}

#[test]
fn the_last_pick_for_a_text_first_and_weights_decay() {
    let mut store = LearnedStore::in_memory();
    for _ in 0..5 {
        store.pick("gi", "tab:t-gh", NOW - 2.0 * DAY).unwrap();
    }
    store.pick("gi", "pin:p-lab", NOW).unwrap();
    let v = said_now(&mut store, NOW);
    // The last pick for "gi" (GitLab, once) above the older one picked five times (halved as not the last, decayed).
    let picks = v["picks"].as_array().unwrap();
    assert_eq!(picks[0], json!(["gi", "pin:p-lab", 1.0]));
    let gh = picks[1][2].as_f64().unwrap();
    assert!(gh < 1.0 && gh > 0.5, "{gh}");
    // Two weeks on: halved; months on: forgotten.
    let later = said_now(&mut store, NOW + 14.0 * DAY);
    assert_eq!(later["picks"][0], json!(["gi", "pin:p-lab", 0.5]));
    assert_eq!(said_now(&mut store, NOW + 200.0 * DAY), Value::Null);
}

#[test]
fn bounds_and_refusals() {
    let mut store = LearnedStore::in_memory();
    assert_eq!(store.pick("   ", "tab:t-a", NOW), Err("nothing typed"));
    assert_eq!(store.pick(&"x".repeat(QUERY_MAX + 1), "tab:t-a", NOW), Err("too long to learn"));
    assert_eq!(store.pick("gi", "javascript:alert(1)", NOW), Err("not a row"));
    assert_eq!(store.pick("gi", "tab:", NOW), Err("not a row"));
    assert!(store.pick("figma", "fav:f-1", NOW).is_ok(), "a favorite's row");
    assert_eq!(store.pick("gi", "tab:a b", NOW), Err("not a row"));
    assert!(store.pick("gi", "go", NOW).is_ok(), "the search itself");
    assert!(store.pick("gi", "app:com:apple:mail", NOW).is_ok());
    assert!(store.pick("work", "cmd:focus-space:work", NOW).is_ok());
    // A page of Margin's history: by its key (`hist:` and 16 hex digits, history.rs pick_key), never its address.
    assert!(store.pick("rust", "hist:0123456789abcdef", NOW).is_ok());
    assert_eq!(store.pick("rust", "hist:https://a.example/", NOW), Err("not a row"));
    assert_eq!(store.pick("rust", "hist:0123", NOW), Err("not a row"));
    // At most KEEP: the oldest go first.
    let mut store = LearnedStore::in_memory();
    for i in 0..(KEEP + 20) {
        store.pick(&format!("q{i}"), "tab:t-a", NOW + i as f64).unwrap();
    }
    assert_eq!(store.picks().len(), KEEP);
    assert!(!store.picks().iter().any(|p| p.query == "q0"), "the oldest gone");
    assert!(store.picks().iter().any(|p| p.query == format!("q{}", KEEP + 19)));
}

#[test]
fn a_file_not_margins_is_left_unread_and_clear_removes_it() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(FILE);
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(&path, b"{\"version\":2,\"picks\":[]}").unwrap();
    let mut store = LearnedStore::beside(dir.path());
    assert!(store.picks().is_empty());
    // A good file with a bad row: the bad row left out.
    std::fs::write(
        &path,
        serde_json::to_vec(&json!({ "version": 1, "picks": [
            { "q": "gi", "key": "pin:p-lab", "n": 2, "t": NOW },
            { "q": "x", "key": "<script>", "n": 1, "t": NOW },
            { "q": "", "key": "tab:t-a", "n": 1, "t": NOW },
        ] }))
        .unwrap(),
    )
    .unwrap();
    let mut store = LearnedStore::beside(dir.path());
    assert_eq!(store.picks().len(), 1);
    // A pick (written, its backup kept beside), then cleared: both files gone, nothing said.
    store.pick("ca", "pin:p-cal", NOW).unwrap();
    store.pick("ca", "pin:p-cal", NOW).unwrap();
    assert!(crate::data::store::bak_of(&path).exists(), "the backup a write keeps");
    let line = store.clear();
    assert!(line.contains("2 pick(s)") && !line.contains("ca"), "{line}");
    assert!(!path.exists() && !crate::data::store::bak_of(&path).exists());
    assert_eq!(store.text(NOW), None);
    assert!(LearnedStore::beside(dir.path()).picks().is_empty());
}

/// The library object's path: `palettePicked` learned (the observers told, the set untouched), said in a window's
/// state; `paletteForget` clears it; a bad pick refused.
#[test]
fn through_the_library_object() {
    use crate::data::library::LibraryStore;
    use crate::data::store::DataStore;
    use crate::library::actions::Env;
    use crate::library::js::CodePointOrder;
    use crate::library::{Library, LibraryHost};
    use std::cell::RefCell;
    use std::collections::BTreeSet;
    use std::rc::Rc;

    struct Host(Rc<RefCell<Vec<BTreeSet<String>>>>);
    impl LibraryHost for Host {
        fn env(&self) -> Env {
            Env { now: crate::time::now_ms(), ids: vec!["aaaa".into()] }
        }
        fn now(&self) -> f64 {
            crate::time::now_ms()
        }
        fn changed(&self, c: &BTreeSet<String>) {
            self.0.borrow_mut().push(c.clone());
        }
    }
    let dir = tempfile::tempdir().unwrap();
    let told = Rc::new(RefCell::new(Vec::new()));
    let lib = Library::new(
        LibraryStore::new(DataStore::new(dir.path()).flat()),
        Box::new(Host(told.clone())),
        Box::new(CodePointOrder),
    );
    let before = lib.state_text(None, "");
    assert!(!before.contains("\"learned\""), "nothing learned: no key");
    let done = lib.perform("palettePicked", &json!({ "query": "Cal", "key": "pin:p-cal" }));
    assert!(done.outcome.ok && done.outcome.changes.is_empty() && done.outcome.requests.is_empty());
    assert_eq!(told.borrow().last().map(|c| c.iter().cloned().collect::<Vec<_>>()), Some(vec!["learned".to_string()]));
    assert_eq!(lib.learned_count(), 1);
    assert!(lib.stored_rev().is_none(), "the library's set untouched");
    let v: Value = serde_json::from_str(&lib.state_text(None, "")).unwrap();
    assert_eq!(v["learned"]["picks"], json!([["cal", "pin:p-cal", 1.0]]));
    assert!(dir.path().join(FILE).exists(), "beside the library's files");
    let log: Vec<String> = lib.take_log().into_iter().map(|n| n.text).collect();
    assert!(log.iter().any(|l| l.contains("a pick learned")) && !log.iter().any(|l| l.contains("cal")), "{log:?}");
    let bad = lib.perform("palettePicked", &json!({ "query": "", "key": "pin:p-cal" }));
    assert_eq!((bad.outcome.ok, bad.outcome.error.as_deref()), (false, Some("nothing typed")));
    let cleared = lib.perform("paletteForget", &json!({}));
    assert!(cleared.outcome.ok);
    assert_eq!(lib.learned_count(), 0);
    assert!(!lib.state_text(None, "").contains("\"learned\""));
    assert!(!dir.path().join(FILE).exists());
}
