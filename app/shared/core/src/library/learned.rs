//! What the command bar learned (docs/ARC-COMMAND-BAR.md Part 3 step 6; Arc's `queriesToSelectedArchetypes` and
//! `typeTravelUsage`, its `StorableCommandBarAdditionalRanking.json`): for each text typed, the row picked, how many
//! times and when. Typing that text again puts last time's pick first (library/ranking.rs `learned`), less as time
//! goes by.
//!
//! Kept by Margin.app beside its library, on this Mac (or PC) only (macOS:
//! `~/Library/Application Support/Margin/data/app/command-bar/learned.json`), written as the data sets' files are (a
//! temporary file, flushed, renamed; readable by its user only). Never in the library's set, so never synced to a
//! browser's copy of the extension; said only to Margin's own windows (the state's `learned`). Typed text is private:
//! the log says counts, never a query or a row. Bounded: the last [`KEEP`] picks, and none older than its weight
//! allows ([`FLOOR`]). Settings' "Clear what the command bar learned" removes the file and its backup.
//!
//! **Weights** (the core's; the page gets them as numbers): a pick's weight now is
//! `0.5^(age / HALF_LIFE) × (1 + 0.1 × min(n − 1, 5)) × (1 if it's its text's last pick, else 0.5)`; a row's `often`
//! is `N / (N + 3)`, N its picks' counts each × `0.5^(age / HALF_LIFE)`.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use super::ranking::typed_text;
use crate::data::store::write_atomically;

/// The picks kept, at most (the oldest go first).
pub const KEEP: usize = 500;
/// A pick's weight halves in this long (ms): two weeks.
pub const HALF_LIFE: f64 = 14.0 * 86_400_000.0;
/// A pick whose weight is below this now is forgotten (about 11 weeks for one pick).
pub const FLOOR: f64 = 0.02;
/// The longest text learned (UTF-16 units, as the page counts them); a longer one isn't.
pub const QUERY_MAX: usize = 64;
/// The file, inside the library's folder.
pub const FILE: &str = "command-bar/learned.json";

/// One pick: the text typed (lower case, its words one space apart), the row's key, how many times, the last time (ms).
#[derive(Clone, Debug, PartialEq)]
pub struct Pick {
    pub query: String,
    pub key: String,
    pub count: u32,
    pub at: f64,
}

/// Whether a key names a row the bar can offer (`tab:…`, `pin:…`, `fav:…`, `archive:…`, `app:…`, `cmd:…`, `go`, or a page of
/// Margin's history: `hist:` and 16 hex digits, history.rs `pick_key`, never its address): its letters those of the
/// page's ids.
pub fn key_ok(key: &str) -> bool {
    let ok_char = |c: char| c.is_ascii_alphanumeric() || matches!(c, '_' | ':' | '-' | '.');
    let hist = key
        .strip_prefix("hist:")
        .is_some_and(|h| h.len() == 16 && h.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')));
    hist || key == super::ranking::GO_KEY
        || (key.len() <= 120
            && key.chars().all(ok_char)
            && ["tab:", "pin:", "fav:", "archive:", "app:", "app-", "cmd:"]
                .iter()
                .any(|p| key.starts_with(p) && key.len() > p.len()))
}

/// The learned picks, and their file (None: kept in memory only, a test's).
#[derive(Debug, Default)]
pub struct LearnedStore {
    path: Option<PathBuf>,
    picks: Vec<Pick>,
    read: bool,
}

impl LearnedStore {
    /// The store whose file is in `root` (the library's folder), read when first needed.
    pub fn beside(root: &Path) -> LearnedStore {
        LearnedStore { path: Some(root.join(FILE)), picks: Vec::new(), read: false }
    }

    /// One kept in memory only.
    pub fn in_memory() -> LearnedStore {
        LearnedStore { path: None, picks: Vec::new(), read: true }
    }

    pub fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    /// Its file read once (none, or not one of these: nothing learned). The log's line, counts only.
    fn ensure_read(&mut self) -> Option<String> {
        if self.read {
            return None;
        }
        self.read = true;
        let path = self.path.as_ref()?;
        let bytes = match fs::read(path) {
            Ok(b) => b,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return None,
            Err(e) => return Some(format!("command bar: what it learned isn't readable ({})", e.kind())),
        };
        match serde_json::from_slice::<Value>(&bytes).ok().and_then(|v| picks_of(&v)) {
            Some(picks) => {
                self.picks = picks;
                Some(format!("command bar: {} pick(s) learned read", self.picks.len()))
            }
            None => Some("command bar: what it learned isn't one of Margin's files: left unread".into()),
        }
    }

    /// The picks now (read first if need be).
    pub fn picks(&mut self) -> &[Pick] {
        self.ensure_read();
        &self.picks
    }

    /// A row picked for a text typed (`now` ms): learned, and the file written. Refused (Err, its words): nothing
    /// typed, too long, a key the bar can't offer. Ok: the log's line, counts only.
    pub fn pick(&mut self, query: &str, key: &str, now: f64) -> Result<String, &'static str> {
        let read = self.ensure_read();
        let q = typed_text(query);
        if q.is_empty() {
            return Err("nothing typed");
        }
        if q.encode_utf16().count() > QUERY_MAX {
            return Err("too long to learn");
        }
        if !key_ok(key) {
            return Err("not a row");
        }
        match self.picks.iter_mut().find(|p| p.query == q && p.key == key) {
            Some(p) => {
                p.count = p.count.saturating_add(1);
                p.at = now;
            }
            None => self.picks.push(Pick { query: q, key: key.to_string(), count: 1, at: now }),
        }
        self.prune(now);
        let saved = self.save();
        let mut line = format!("command bar: a pick learned ({} kept)", self.picks.len());
        if let Err(e) = saved {
            line = format!("{line}; not written ({})", e.kind());
        }
        if let Some(r) = read {
            line = format!("{r}; {line}");
        }
        Ok(line)
    }

    /// Everything learned forgotten: the file and its backup removed. The log's line (how many).
    pub fn clear(&mut self) -> String {
        self.ensure_read();
        let n = self.picks.len();
        self.picks.clear();
        let mut failed = None;
        if let Some(path) = &self.path {
            for p in [path.clone(), crate::data::store::bak_of(path)] {
                if let Err(e) = fs::remove_file(&p)
                    && e.kind() != io::ErrorKind::NotFound
                {
                    failed = Some(e.kind());
                }
            }
        }
        match failed {
            Some(k) => format!("command bar: what it learned cleared ({n} pick(s)); its file not removed ({k})"),
            None => format!("command bar: what it learned cleared ({n} pick(s))"),
        }
    }

    /// The forgotten ones gone (below FLOOR now), then the oldest beyond KEEP.
    fn prune(&mut self, now: f64) {
        self.picks.retain(|p| decay(now - p.at) * freq(p.count) >= FLOOR);
        if self.picks.len() > KEEP {
            self.picks.sort_by(|a, b| b.at.total_cmp(&a.at));
            self.picks.truncate(KEEP);
        }
    }

    fn save(&self) -> io::Result<()> {
        let Some(path) = &self.path else { return Ok(()) };
        let list: Vec<Value> =
            self.picks.iter().map(|p| json!({ "q": p.query, "key": p.key, "n": p.count, "t": p.at })).collect();
        let body = json!({ "version": 1, "picks": list });
        write_atomically(&crate::data::sorted_json(&body), path)
    }

    /// What the page ranks with (library/ranking.rs `Learned`), as the state says it (`"learned":{…}`, no braces
    /// around); None: nothing learned.
    pub fn text(&mut self, now: f64) -> Option<String> {
        self.ensure_read();
        let v = said(&self.picks, now)?;
        Some(format!("\"learned\":{v}"))
    }
}

/// A pick's weight for its age (ms).
fn decay(age: f64) -> f64 {
    0.5f64.powf(age.max(0.0) / HALF_LIFE)
}

fn freq(count: u32) -> f64 {
    1.0 + 0.1 * f64::from(count.saturating_sub(1).min(5))
}

fn round3(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}

/// The picks as the page takes them (`{ picks: [[query, key, weight]], often: { key: f } }`), weights now, the ones
/// under FLOOR left out, the most recent first; None: none.
pub fn said(picks: &[Pick], now: f64) -> Option<Value> {
    // (Each text's last pick: the one it means now.)
    let mut last: BTreeMap<&str, f64> = BTreeMap::new();
    for p in picks {
        let at = last.entry(p.query.as_str()).or_insert(p.at);
        if p.at > *at {
            *at = p.at;
        }
    }
    let mut sorted: Vec<&Pick> = picks.iter().collect();
    sorted.sort_by(|a, b| b.at.total_cmp(&a.at));
    let mut list = Vec::new();
    let mut counts: BTreeMap<&str, f64> = BTreeMap::new();
    for p in sorted {
        let d = decay(now - p.at);
        let newest = last.get(p.query.as_str()).is_some_and(|&t| t == p.at);
        let w = round3(d * freq(p.count) * if newest { 1.0 } else { 0.5 });
        *counts.entry(p.key.as_str()).or_insert(0.0) += f64::from(p.count) * d;
        if w >= FLOOR {
            list.push(json!([p.query, p.key, w]));
        }
    }
    if list.is_empty() {
        return None;
    }
    let often: Map<String, Value> = counts
        .into_iter()
        .map(|(k, n)| (k.to_string(), json!(round3(n / (n + 3.0)))))
        .filter(|(_, f)| f.as_f64().is_some_and(|f| f > 0.0))
        .collect();
    Some(json!({ "picks": list, "often": often }))
}

/// A file's picks (`{ version: 1, picks: [{ q, key, n, t }] }`), each checked; None: not one of these.
fn picks_of(v: &Value) -> Option<Vec<Pick>> {
    let o = v.as_object()?;
    if o.get("version").and_then(Value::as_u64) != Some(1) {
        return None;
    }
    let list = o.get("picks")?.as_array()?;
    let mut out = Vec::with_capacity(list.len().min(KEEP));
    for p in list.iter().take(KEEP) {
        let Some(p) = p.as_object() else { continue };
        let (Some(q), Some(key), Some(n), Some(t)) = (
            p.get("q").and_then(Value::as_str),
            p.get("key").and_then(Value::as_str),
            p.get("n").and_then(Value::as_u64),
            p.get("t").and_then(Value::as_f64),
        ) else {
            continue;
        };
        let q = typed_text(q);
        if q.is_empty() || q.encode_utf16().count() > QUERY_MAX || !key_ok(key) || !t.is_finite() || n == 0 {
            continue;
        }
        out.push(Pick { query: q, key: key.to_string(), count: n.min(u64::from(u32::MAX)) as u32, at: t });
    }
    Some(out)
}

#[cfg(test)]
#[path = "learned_tests.rs"]
mod tests;
