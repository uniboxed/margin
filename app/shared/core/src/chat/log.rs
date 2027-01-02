//! The talks on disk: `chats/<id>.json`, one each, and `chats/index.json` for the list of earlier ones.
//!
//! - A talk is written **before** its question goes out and after each step, whole and swapped in: a crash loses the last
//!   words of an answer at most, never what was asked nor what was done.
//! - Titles and sites stand in them, so they follow the history's rules: 90 days, gone with Clear History, none from a
//!   private window. They're never in the library's set, and never leave this Mac.
//! - The list is made from the files when it's missing or broken. No earlier state of a file is kept beside it: what's
//!   deleted is gone.

use std::io;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use crate::data::store::write_atomically;
use crate::json::{self, Object};

use super::cut;

pub const FOLDER: &str = "chats";
const INDEX: &str = "index.json";
/// A talk is forgotten this long after its last word (ms).
pub const KEPT_FOR: f64 = 90.0 * 86_400_000.0;
/// This many at most, the oldest go first; this big at most, its oldest turns go first.
pub const TALKS: usize = 200;
pub const TALK_MAX: usize = 256 * 1024;

/// Something an AI did in a turn, as it's kept.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Did {
    /// `d4`, the chat's own count.
    pub id: String,
    pub step: String,
    /// "Closed 3 tabs".
    pub say: String,
    pub things: Vec<String>,
    /// `asked`, `done`, `refused`, `undone`.
    pub state: String,
    /// How it's taken back: requests, and whether the library's undo knows it (as long as Margin runs: `run`).
    pub back: Vec<(String, Value)>,
    pub group: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Turn {
    pub n: u64,
    /// `person`, or the AI's id.
    pub who: String,
    pub model: Option<String>,
    pub model_name: Option<String>,
    pub thinking: Option<String>,
    pub text: String,
    pub about: Vec<String>,
    pub did: Vec<Did>,
    /// How it ended: `done`, `stopped`, a trouble's name; none: it hasn't (Margin quit in the middle).
    pub end: Option<String>,
    pub at: f64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Talk {
    pub id: String,
    pub name: String,
    pub at: f64,
    pub turns: Vec<Turn>,
    /// A page was read here. Ask before sending search words from it, even after reopening the talk.
    pub read: bool,
}

impl Talk {
    pub fn new(now: f64) -> Talk {
        Talk { id: format!("c-{}", super::random_word(8)), name: String::new(), at: now, turns: vec![], read: false }
    }

    pub fn next(&self) -> u64 {
        self.turns.last().map_or(1, |t| t.n + 1)
    }

    pub fn to_json(&self) -> Value {
        let turns: Vec<Value> = self
            .turns
            .iter()
            .map(|t| {
                let did: Vec<Value> = t
                    .did
                    .iter()
                    .map(|d| {
                        let back: Vec<Value> = d.back.iter().map(|(k, p)| json!({ "type": k, "payload": p })).collect();
                        json!({ "id": d.id, "do": d.step, "say": d.say, "things": d.things, "state": d.state, "back": back, "group": d.group })
                    })
                    .collect();
                json!({ "n": t.n, "who": t.who, "model": t.model, "modelName": t.model_name, "thinking": t.thinking, "text": t.text, "about": t.about, "did": did, "end": t.end, "at": crate::protocol::number(t.at) })
            })
            .collect();
        json!({ "id": self.id, "name": self.name, "at": crate::protocol::number(self.at), "turns": turns, "read": self.read })
    }

    pub fn from_json(v: &Value) -> Option<Talk> {
        let text = |o: &Object, k: &str| json::string(o.get(k)).unwrap_or("").to_owned();
        let texts = |o: &Object, k: &str| -> Vec<String> {
            json::array(o.get(k)).into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect()
        };
        let o = v.as_object()?;
        let id = text(o, "id");
        if !id_ok(&id) {
            return None;
        }
        let did = |v: &Value| -> Option<Did> {
            let o = v.as_object()?;
            Some(Did {
                id: text(o, "id"),
                step: text(o, "do"),
                say: text(o, "say"),
                things: texts(o, "things"),
                state: text(o, "state"),
                back: json::array(o.get("back"))
                    .into_iter()
                    .flatten()
                    .filter_map(|b| {
                        Some((json::string(b.get("type"))?.to_owned(), b.get("payload").cloned().unwrap_or_default()))
                    })
                    .collect(),
                group: json::string(o.get("group")).map(str::to_owned),
            })
        };
        let turn = |v: &Value| -> Option<Turn> {
            let o = v.as_object()?;
            Some(Turn {
                n: json::int(o.get("n")).and_then(|n| u64::try_from(n).ok())?,
                who: text(o, "who"),
                model: json::string(o.get("model")).map(str::to_owned),
                model_name: json::string(o.get("modelName")).map(str::to_owned),
                thinking: json::string(o.get("thinking")).map(str::to_owned),
                text: text(o, "text"),
                about: texts(o, "about"),
                did: json::array(o.get("did")).into_iter().flatten().filter_map(did).collect(),
                end: json::string(o.get("end")).map(str::to_owned),
                at: json::num(o.get("at")).unwrap_or(0.0),
            })
        };
        Some(Talk {
            id,
            read: json::boolean(o.get("read")).unwrap_or(true),
            name: text(o, "name"),
            at: json::num(o.get("at")).unwrap_or(0.0),
            turns: json::array(o.get("turns")).into_iter().flatten().filter_map(turn).collect(),
        })
    }

    /// Its name in the list: the first thing asked, short.
    pub fn named(&self) -> String {
        if !self.name.is_empty() {
            return self.name.clone();
        }
        let first = self.turns.iter().find(|t| t.who == "person").map_or("", |t| t.text.as_str());
        cut(&first.split_whitespace().collect::<Vec<_>>().join(" "), 60)
    }
}

/// An id that can be a file's name and nothing else.
fn id_ok(id: &str) -> bool {
    id.strip_prefix("c-").is_some_and(|r| (4..=40).contains(&r.len()) && r.bytes().all(|b| b.is_ascii_alphanumeric()))
}

pub struct Log {
    /// None: in memory only (a test, a private window).
    dir: Option<PathBuf>,
    /// The list, newest first: id, name, last word.
    index: Vec<(String, String, f64)>,
    kept: Vec<Talk>,
}

impl Log {
    pub fn beside(root: &Path, now: f64) -> Log {
        let dir = root.join(FOLDER);
        let mut log = Log { index: read_index(&dir), dir: Some(dir), kept: vec![] };
        log.tidy(now);
        log.sweep();
        log
    }

    pub fn in_memory() -> Log {
        Log { dir: None, index: vec![], kept: vec![] }
    }

    pub fn list(&self) -> &[(String, String, f64)] {
        &self.index
    }

    pub fn read(&self, id: &str) -> Option<Talk> {
        if !id_ok(id) {
            return None;
        }
        match &self.dir {
            None => self.kept.iter().find(|t| t.id == id).cloned(),
            Some(dir) => {
                let text = std::fs::read_to_string(dir.join(format!("{id}.json"))).ok()?;
                Talk::from_json(&serde_json::from_str(&text).ok()?).filter(|t| t.id == id)
            }
        }
    }

    /// Kept as it is now, the list with it.
    pub fn write(&mut self, talk: &mut Talk) -> io::Result<()> {
        if !id_ok(&talk.id) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "Invalid chat id"));
        }
        let mut text = talk.to_json().to_string();
        while text.len() > TALK_MAX {
            if talk.turns.len() > 2 {
                talk.turns.remove(0);
            } else if let Some(t) = talk.turns.iter_mut().filter(|t| t.text.len() > 4).max_by_key(|t| t.text.len()) {
                // Escapes and long letters can put even the last answer over the byte limit. Keep the steps and Undo.
                let keep = t.text.len().saturating_sub(text.len() - TALK_MAX + '…'.len_utf8());
                t.text.truncate(super::whole_bytes(&t.text, keep));
                t.text.push('…');
            } else {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "Chat too large"));
            }
            text = talk.to_json().to_string();
        }
        let row = (talk.id.clone(), talk.named(), talk.at);
        self.index.retain(|(id, ..)| *id != talk.id);
        self.index.push(row);
        self.index.sort_by(|a, b| b.2.total_cmp(&a.2).then(a.0.cmp(&b.0)));
        match &self.dir {
            None => {
                self.kept.retain(|t| t.id != talk.id);
                self.kept.push(talk.clone());
            }
            Some(dir) => {
                swap_in(text.as_bytes(), &dir.join(format!("{}.json", talk.id)))?;
            }
        }
        self.tidy(talk.at);
        self.write_index()
    }

    pub fn delete(&mut self, id: &str) {
        self.index.retain(|(i, ..)| i != id);
        self.kept.retain(|t| t.id != id);
        if let Some(dir) = self.dir.as_ref().filter(|_| id_ok(id)) {
            let _ = std::fs::remove_file(dir.join(format!("{id}.json")));
        }
        let _ = self.write_index();
    }

    /// A limited Clear History removes talks used in that time, leaving earlier ones in place.
    pub fn clear_since(&mut self, since: f64) {
        self.index.retain(|(_, _, at)| *at < since);
        self.kept.retain(|t| t.at < since);
        self.sweep();
        let _ = self.write_index();
    }

    /// All of them, with the history.
    pub fn clear(&mut self) {
        self.index.clear();
        self.kept.clear();
        if let Some(dir) = &self.dir {
            let _ = std::fs::remove_dir_all(dir);
        }
    }

    /// Any file the list doesn't know, gone: a broken talk, what a crash left half written.
    fn sweep(&self) {
        let Some(dir) = &self.dir else { return };
        for file in std::fs::read_dir(dir).into_iter().flatten().filter_map(Result::ok) {
            let name = file.file_name().to_string_lossy().into_owned();
            let known = name.strip_suffix(".json").is_some_and(|id| self.index.iter().any(|(i, ..)| i == id));
            if !known && name != INDEX {
                let _ = std::fs::remove_file(file.path());
            }
        }
    }

    /// The ones past their time, and past the number kept, gone.
    fn tidy(&mut self, now: f64) {
        let old: Vec<String> = self
            .index
            .iter()
            .enumerate()
            .filter(|(i, (_, _, at))| *i >= TALKS || now - at > KEPT_FOR)
            .map(|(_, (id, ..))| id.clone())
            .collect();
        for id in old {
            self.delete(&id);
        }
    }

    fn write_index(&self) -> io::Result<()> {
        let Some(dir) = self.dir.as_ref().filter(|d| d.exists()) else { return Ok(()) };
        let rows: Vec<Value> = self
            .index
            .iter()
            .map(|(id, name, at)| json!({ "id": id, "name": name, "at": crate::protocol::number(*at) }))
            .collect();
        swap_in(json!({ "version": 1, "talks": rows }).to_string().as_bytes(), &dir.join(INDEX))
    }
}

/// Written whole and swapped in, without the copy of what was there before that the library's files keep.
fn swap_in(data: &[u8], path: &Path) -> io::Result<()> {
    write_atomically(data, path)?;
    let mut old = path.as_os_str().to_owned();
    old.push(".bak");
    match std::fs::remove_file(old) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// The list; missing, broken or not of the files that are there: made anew from them.
fn read_index(dir: &Path) -> Vec<(String, String, f64)> {
    let mut files: Vec<String> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".json")).map(str::to_owned))
        .filter(|id| id_ok(id))
        .collect();
    files.sort();
    let listed: Vec<(String, String, f64)> = std::fs::read_to_string(dir.join(INDEX))
        .ok()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .map(|v| {
            json::array(v.get("talks"))
                .into_iter()
                .flatten()
                .filter_map(|r| {
                    let id = json::string(r.get("id")).filter(|id| id_ok(id))?;
                    Some((id.to_owned(), json::string(r.get("name")).unwrap_or("").to_owned(), json::num(r.get("at"))?))
                })
                .collect()
        })
        .unwrap_or_default();
    let mut known: Vec<String> = listed.iter().map(|r| r.0.clone()).collect();
    known.sort();
    if known == files {
        return listed;
    }
    let mut rows: Vec<(String, String, f64)> = files
        .iter()
        .filter_map(|id| {
            let text = std::fs::read_to_string(dir.join(format!("{id}.json"))).ok()?;
            let talk = Talk::from_json(&serde_json::from_str(&text).ok()?)?;
            Some((id.clone(), talk.named(), talk.at))
        })
        .collect();
    rows.sort_by(|a, b| b.2.total_cmp(&a.2).then(a.0.cmp(&b.0)));
    rows
}

#[cfg(test)]
#[path = "log_tests.rs"]
mod tests;
