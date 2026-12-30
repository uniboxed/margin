//! Ask Margin (margin-core's `chat`) for the Mac app's Swift: one object for the app's run, holding the machine
//! (`chat::turn::Machine`) with its choice and its talks (`ai.json`, `chats/` under the app's data folder). What happened
//! goes in, what to do comes out ([`Machine::take`] says both); Swift starts the programs, sends the requests, carries
//! out what it's told to and says what came of it. One JSON call; nothing panics on what it's given: a bad request is
//! `{"error": …}`. A key never crosses here.
//!
//! Calls (`type`):
//! - `take` { events: [ … ], window, now, live?, theme?, language?, lists? } → `{ out: [ … ] }`: each event in its order,
//!   what each asks for one after another. Beside them what the machine can't know: the window it's asked from, the time
//!   (ms), that window's open rows (`{ item, number, index, active, visible, audible, muted }`), the theme it wears
//!   (`{ id, name, fields, changes }`), the language the person writes in ("English"), and what only the app has a list of
//!   (`{ downloads, apps, media }`).
//! - `state` → where it stands, for a report of a trouble: nobody's words in it.

use std::path::PathBuf;

use margin_core::chat::choice::ChoiceStore;
use margin_core::chat::log::Log;
use margin_core::chat::providers::{FOLDERS, System};
use margin_core::chat::turn::{Here, Machine};
use margin_core::chat::world::{Change, Theme, World};
use margin_core::chat::{APP_NAME, facts};
use margin_core::json;
use margin_core::library::{Library, changes, fields};
use margin_core::session::{LiveRow, Session};
use serde_json::{Value, json};

use crate::data::{MarginLibrary, answer, text};

pub struct MarginChat {
    machine: Machine,
    lists: json::Object,
}

fn live_row(v: &Value) -> Option<LiveRow> {
    let o = v.as_object()?;
    let is = |k: &str| json::boolean(o.get(k)) == Some(true);
    Some(LiveRow {
        item: json::string(o.get("item"))?.to_owned(),
        number: json::int(o.get("number")).unwrap_or_default(),
        index: json::int(o.get("index")).unwrap_or_default(),
        active: is("active"),
        visible: is("visible"),
        audible: is("audible"),
        muted: is("muted"),
    })
}

// Read the same rows as the Changes page, without asking it to repair settings in the middle
// of a call. A turn records an undo, and the first look of a made theme is never undoable.
fn edits(all: &json::Object, id: &str) -> Vec<Change> {
    changes::rows_of(all, &format!("{}{id}", changes::THEME))
        .into_iter()
        .filter(|row| !row.is_made() && !row.is_turn())
        .map(|row| Change {
            name: row.name().into(),
            by_hand: row.by_hand(),
            on: row.is_on(),
            at: row.at,
            id: row.id,
            parts: row.parts.into_iter().map(|p| p.what).collect(),
        })
        .collect()
}

fn worn(library: &Library, facts: &facts::Facts, id: &str) -> Theme {
    let made = library.item("madeThemes", id);
    let name = made.as_ref().and_then(|v| v["name"].as_str()).or_else(|| facts.theme(id).map(|f| f.name.as_str()));
    let mut theme = Theme {
        id: id.into(),
        name: name.unwrap_or(id).into(),
        changes: edits(&library.live(changes::CHANGES), id),
        ..Theme::default()
    };
    // Stored by key, but the question and the steps use the shared table's field ids.
    if let Some(table) = fields::now() {
        let stored = library.item("themeSettings", id);
        for f in table.of(&library.base_of(id)).values() {
            let v = stored.as_ref().and_then(|s| s.get(&f.key)).unwrap_or(&f.own);
            theme.fields.push((f.id.clone(), fields::plain(v)));
        }
    }
    theme
}

impl MarginChat {
    fn new(about: &json::Object) -> Option<MarginChat> {
        let said = |k: &str| json::string(about.get(k)).unwrap_or("").to_owned();
        let root = PathBuf::from(json::string(about.get("root")).filter(|r| !r.is_empty())?);
        let now = json::num(about.get("now"))?;
        let here = Here {
            home: said("home").into(),
            user: said("user"),
            folders: json::array(about.get("folders")).map_or_else(
                || FOLDERS.map(str::to_owned).to_vec(),
                |given| given.iter().filter_map(Value::as_str).map(str::to_owned).collect(),
            ),
            system: System::Mac,
            version: said("version"),
            versions: said("versions"),
            app: APP_NAME.into(),
            root: root.clone(),
        };
        Some(MarginChat {
            machine: Machine::new(here, ChoiceStore::beside(&root), Log::beside(&root, now), now),
            lists: json::Object::new(),
        })
    }

    fn call(&mut self, library: Option<&Library>, session: Option<&Session>, o: &json::Object) -> Value {
        match json::string(o.get("type")).unwrap_or("") {
            "take" => {
                let Some(library) = library else { return json!({ "error": "no library object" }) };
                let (Some(window), Some(now)) = (json::int(o.get("window")), json::num(o.get("now"))) else {
                    return json!({ "error": "bad request: no window or no time" });
                };
                let facts = facts::now();
                // The same rows, numbers, split and playing state as this window's sidebar. No round
                // trip of the library, site icons or page addresses through the shell on each word.
                let live = match session {
                    Some(session) => session
                        .live_plan(Some(window), &mut |id| library.keeps(id))
                        .map(|(_, rows)| rows)
                        .unwrap_or_default(),
                    None => json::array(o.get("live")).into_iter().flatten().filter_map(live_row).collect(),
                };
                let theme = match json::string(o.get("worn")) {
                    Some(id) => worn(library, &facts, id),
                    None => Theme::from_json(o.get("theme")),
                };
                // The app sends its lists at the start of a question or a press. Keep them
                // here, so a streamed answer never has to send all the apps again for each word.
                if let Some(lists) = json::object(o.get("lists")) {
                    self.lists.clone_from(lists);
                }
                self.lists.remove("beforeLink");
                if let Some(item) = session.and_then(|s| s.before_link(window)).filter(|id| library.keeps(id)) {
                    self.lists.insert("beforeLink".into(), item.into());
                }
                let world = World {
                    library,
                    facts: &facts,
                    window,
                    live,
                    now,
                    theme,
                    language: json::string(o.get("language")).map(str::to_owned),
                    lists: std::mem::take(&mut self.lists),
                };
                let mut out = Vec::new();
                for event in json::array(o.get("events")).into_iter().flatten().filter_map(Value::as_object) {
                    out.append(&mut self.machine.take(event, &world));
                }
                self.lists = world.lists;
                json!({ "out": out })
            }
            "state" => self.machine.state(),
            other => json!({ "error": format!("bad request: no call {other:?}") }),
        }
    }
}

/// The object for this run. `about`: `{ root, now, home, user, version, versions, folders? }` as JSON: the app's data
/// folder (`~/Library/Application Support/Margin/data/app`), the time (ms), the person's folder and short name, this
/// version, "Margin 1.2, macOS 27.3" for a report, and where the AIs' programs are looked for, if not in the usual
/// folders (a test). Null: no folder, or no time.
///
/// # Safety
/// `about` points to `len` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_chat_new(about: *const u8, len: usize) -> *mut MarginChat {
    let about = text(about, len).and_then(|t| serde_json::from_str::<Value>(t).ok());
    match about.as_ref().and_then(Value::as_object).and_then(MarginChat::new) {
        Some(chat) => Box::into_raw(Box::new(chat)),
        None => std::ptr::null_mut(),
    }
}

/// # Safety
/// `chat` from [`margin_chat_new`], not freed yet (or null).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_chat_free(chat: *mut MarginChat) {
    if !chat.is_null() {
        // SAFETY: made by Box::into_raw in margin_chat_new and not freed (the caller's contract).
        drop(unsafe { Box::from_raw(chat) });
    }
}

/// One call → its answer (UTF-8 JSON, freed with `margin_buffer_free`).
///
/// # Safety
/// `chat` from [`margin_chat_new`], not freed; `library` from `margin_library_new`, not freed (null: for the calls that
/// need none); `request` points to `len` readable bytes; one call at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_chat_call(
    chat: *mut MarginChat,
    library: *const MarginLibrary,
    request: *const u8,
    len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    // SAFETY: from margin_chat_new and not freed (the caller's contract); one call at a time.
    let Some(c) = (!chat.is_null()).then(|| unsafe { &mut *chat }) else {
        return answer(&json!({ "error": "no chat object" }), out_len);
    };
    // SAFETY: null, or from margin_library_new and not freed (the caller's contract); only read here.
    let library = unsafe { library.as_ref() }.map(|l| &l.library);
    let Some(req) = text(request, len).and_then(|t| serde_json::from_str::<Value>(t).ok()) else {
        return answer(&json!({ "error": "bad request: not JSON" }), out_len);
    };
    let Some(o) = req.as_object() else { return answer(&json!({ "error": "bad request: not an object" }), out_len) };
    answer(&c.call(library, None, o), out_len)
}

/// A call from a window: its rows come from the session that draws it.
///
/// # Safety
/// As for [`margin_chat_call`], with a live session made over that library.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_chat_window(
    chat: *mut MarginChat,
    session: *const crate::session::MarginSession,
    request: *const u8,
    len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    // SAFETY: both objects live; one call at a time (the caller's contract).
    let (Some(chat), Some(session)) = (unsafe { chat.as_mut() }, unsafe { session.as_ref() }) else {
        return answer(&json!({ "error": "no chat or session" }), out_len);
    };
    let Some(o) = text(request, len).and_then(|t| serde_json::from_str::<json::Object>(t).ok()) else {
        return answer(&json!({ "error": "bad request" }), out_len);
    };
    answer(&chat.call(crate::data::library(session.library), Some(&session.session), &o), out_len)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::margin_buffer_free;

    fn call(chat: *mut MarginChat, library: *const MarginLibrary, v: &Value) -> Value {
        let request = v.to_string();
        let mut len = 0;
        // SAFETY: both objects are alive, the request too; the answer is read and freed once.
        unsafe {
            let out = margin_chat_call(chat, library, request.as_ptr(), request.len(), &mut len);
            let v = serde_json::from_slice(std::slice::from_raw_parts(out, len)).unwrap();
            margin_buffer_free(out, len);
            v
        }
    }

    #[test]
    fn the_same_edits_as_the_changes_page() {
        let all = json!({
            "fixed": { "of": "theme:blue", "kind": "made" },
            "mark": { "of": "theme:blue", "kind": "mark" },
            "undo": { "of": "theme:blue", "kind": "turn" },
            "other": { "of": "theme:red" },
            "second": { "of": "theme:blue", "at": 2, "parts": [{ "what": "rows", "by": 1, "on": false }] },
            "first": { "of": "theme:blue", "at": 1, "by": "hand", "parts": [{ "what": "accent", "to": "mint" }] }
        });
        let rows = edits(all.as_object().unwrap(), "blue");
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].id, "first");
        assert!(rows[0].on && rows[0].by_hand);
        assert_eq!(rows[1].parts, ["rows"]);
        assert!(!rows[1].on);
    }

    #[test]
    fn a_question_goes_through_the_c_interface() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().to_str().unwrap();
        // SAFETY: a readable path; no callbacks (the library's own clock and ids).
        let library = unsafe {
            crate::margin_library_new(root.as_ptr(), root.len(), false, std::ptr::null_mut(), None, None, None, None)
        };
        let about =
            json!({ "root": root, "now": 1.0e12, "home": root, "user": "mia", "version": "1.0", "folders": [] })
                .to_string();
        // SAFETY: a readable text; not freed twice below.
        let chat = unsafe { margin_chat_new(about.as_ptr(), about.len()) };
        assert!(!chat.is_null());

        // A real window takes its live rows from the session over the same library.
        let request = json!({ "type": "take", "window": 1, "now": 1.0e12, "worn": "arcadia",
            "events": [{ "page": "ask.open" }] })
        .to_string();
        // SAFETY: session and chat share the live library above. No callbacks, one call at a time.
        unsafe {
            let session = crate::margin_session_new(library, b"{}".as_ptr(), 2, std::ptr::null_mut(), None, None, None);
            let mut len = 0;
            let out = margin_chat_window(chat, session, request.as_ptr(), request.len(), &mut len);
            let reply: Value = serde_json::from_slice(std::slice::from_raw_parts(out, len)).unwrap();
            margin_buffer_free(out, len);
            crate::margin_session_free(session);
            assert!(reply["out"].as_array().unwrap().iter().any(|o| o["page"]["type"] == "ask"));
        }

        let facts = json!({ "v": 1, "lines": [{ "kind": "setting", "id": "keepHistory", "name": "Keep history", "form": "toggle", "default": true }] });
        // The feature test hands facts to the whole app. Don't replace them under that test.
        assert!(facts::read(facts.to_string().as_bytes()).is_some());
        let take = |events: Value| {
            call(chat, library, &json!({ "type": "take", "window": 1, "now": 1.0e12, "events": events }))
        };
        let out = take(json!([{ "page": "ask.open" }, { "page": "ai.list" }]));
        let kinds: Vec<&str> =
            out["out"].as_array().unwrap().iter().filter_map(|o| o["page"]["type"].as_str()).collect();
        assert!(kinds.contains(&"ask") && kinds.contains(&"ai"), "{out}");
        // Nothing is chosen: the question stays, and the person is asked which AI.
        let out = take(json!([{ "page": "ask.send", "text": "why do my tabs disappear?" }]));
        let add = out["out"][0]["page"]["add"].as_array().unwrap();
        assert_eq!(add[0]["turn"]["text"], "why do my tabs disappear?");
        let card = add.iter().find_map(|a| a.get("card")).unwrap();
        assert_eq!(card["kind"], "connect");
        assert_eq!(card["title"], "Which AI do you use?");
        let local = card["more"].as_array().unwrap().iter().find(|ai| ai["id"] == "local").unwrap();
        assert_eq!(local["key"], false);
        assert_eq!(local["line"], "On this Mac");
        assert!(card["items"].as_array().is_some_and(|items| !items.is_empty()));
        assert_eq!(call(chat, library, &json!({ "type": "state" }))["open"], Value::Null);

        for (bad, why) in [
            (json!([]), "not an object"),
            (json!({ "type": "nope" }), "no call"),
            (json!({ "type": "take" }), "no window"),
        ] {
            assert!(call(chat, library, &bad)["error"].as_str().unwrap().contains(why));
        }
        assert!(call(chat, std::ptr::null(), &json!({ "type": "take" }))["error"].is_string());
        assert!(call(std::ptr::null_mut(), library, &json!({}))["error"].is_string());
        // The app restarted during Get. Opening Ask in two windows must request one
        // signature check, and must not start the unverified program in either window.
        std::fs::create_dir_all(dir.path().join("Chat")).unwrap();
        std::fs::write(dir.path().join("Chat/get-claude.verify"), []).unwrap();
        std::fs::write(dir.path().join("claude"), "#!/bin/sh\n").unwrap();
        let again = json!({ "root": root, "now": 1.0e12, "home": root, "folders": [root] }).to_string();
        // SAFETY: readable JSON, freed once below.
        let again = unsafe { margin_chat_new(again.as_ptr(), again.len()) };
        let open = |window: i32| {
            call(
                again,
                library,
                &json!({ "type": "take", "window": window, "now": 1.0e12, "events": [{ "page": "ask.open" }] }),
            )
        };
        let programs: Vec<Value> = [open(1), open(2)]
            .iter()
            .flat_map(|reply| reply["out"].as_array().unwrap())
            .filter_map(|o| o.get("program").cloned())
            .collect();
        assert_eq!(programs, vec![json!("/usr/bin/codesign")]);

        // SAFETY: made above, freed once.
        unsafe {
            margin_chat_free(again);
            assert!(margin_chat_new(b"{}".as_ptr(), 2).is_null());
            margin_chat_free(chat);
            crate::margin_library_free(library);
        }
    }
}
