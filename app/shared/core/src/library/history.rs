//! Margin's own browsing history (docs/ARC-COMMAND-BAR.md Part 3 step 7; decided with Tirth, 2026-12-01): the pages
//! visited in the tabs Margin hosts, from the moment Margin is used. Never Safari's (that would take Full Disk Access
//! or a pick of its folder), never imported: Margin's own.
//!
//! **What a visit is**: an address, the page's title, the time, and the item and space it was in when known. Recorded
//! only as the session says (session/visits.rs: a page load a hosted item's copy reported, its item open in Margin,
//! "Keep history" on), and only at an address this module takes ([`address`]): an `http`/`https` page with a host and
//! no user name or password, at most [`URL_MAX`] bytes, its fragment dropped (one page per address). So never
//! about:, data:, blob:, file:, javascript:, an extension's page or one of Margin's own (`margin://…`).
//!
//! - **One visit for repeated loads**: a load of a page (the same address, a last `/` aside) within [`SAME_VISIT`] of
//!   that page's last load, in any tab, is that visit again (its time moved to now, its item and space the latest),
//!   not a new one: a reload, a page that says it loaded twice (a same-page address change and its load), going back
//!   to it. A load after that is a new visit.
//! - **The title**: a load's title, and a title said for the page within [`TITLE_FILL`] of its last load (the title
//!   a page settles on as it loads); later ones (a chat's unread count) aren't history. Never emptied.
//! - **Bounded**: visits older than [`MAX_AGE`] go (looked at most once an hour, and as it's read), and at most
//!   [`KEEP`] visits are kept: past that, the oldest go first, down to [`KEEP_AFTER`] (so it isn't done each visit).
//!
//! **Where**: Margin.app's own folder, beside the library (macOS: `~/Library/Application Support/Margin/data/app/
//! history/visits.jsonl`; Windows: Margin's data folder), on this machine only: never in the library's set (so never
//! synced to a browser's copy), never in a window's state (the page asks for what matches what's typed: [`search`]),
//! never in the log (counts only). Readable by its user only.
//!
//! **How it's written** (never on the caller's turn, which may be a switch's): a thread of its own takes what's to be
//! written in order. Each visit, merge and title is one line appended (several waiting go in one write); the file is
//! written whole (a temporary file, flushed, renamed: never half) when it's read with lines to drop, when it has
//! grown past twice its visits, and at once after a delete or a clear, so what was removed isn't left in it. The file
//! is read on that thread too, as Margin starts; the first use waits for it if it isn't read yet.
//!
//! **Searching** ([`HistoryStore::search`]): every page whose title or address has each typed word (a cheap test
//! first), scored by the command bar's rule (ranking.rs, `Kind::History`: its match, the history prior, its visits
//! and its last visit's recency, an exact domain, what was learned), the pages the caller already offers left out
//! (its tabs, pins, favourites, archived pages: [`page_key`]), the best [`ANSWER`].

use std::collections::{HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

use serde_json::{Value, json};

use super::ranking::{self, Candidate, Kind, Learned, Lowered, Typed, Weights};

/// The file, inside the library's folder.
pub const FILE: &str = "history/visits.jsonl";
const HEADER: &str = "[\"margin-history\",1]";
const DAY: f64 = 86_400_000.0;
const HOUR: f64 = 3_600_000.0;
/// A visit older than this goes (ms): 90 days.
pub const MAX_AGE: f64 = 90.0 * DAY;
/// The visits kept, at most.
pub const KEEP: usize = 50_000;
/// What's left once the oldest went past KEEP (1% under it).
pub const KEEP_AFTER: usize = KEEP - KEEP / 100;
/// A load of a page within this of its last load is that visit again (ms): ten minutes.
pub const SAME_VISIT: f64 = 10.0 * 60_000.0;
/// A page's title said within this of its last load fills it in (ms): a minute.
pub const TITLE_FILL: f64 = 60_000.0;
/// The longest address recorded (bytes, as written).
pub const URL_MAX: usize = 2048;
/// The longest title kept (characters).
pub const TITLE_MAX: usize = 300;
/// The longest item or space id kept.
const ID_MAX: usize = 256;
/// The pages an answer has, at most.
pub const ANSWER: usize = 8;
/// The longest text searched (characters): a longer one isn't being typed.
pub const QUERY_MAX: usize = 100;

// ---- addresses ----------------------------------------------------------------------------------------------------

/// The address a visit is recorded at, or None (never recorded): an `http` or `https` page with a host, no user name
/// or password, as the WHATWG parser writes it (the scheme and host in lower case, a default port dropped), its
/// fragment dropped, at most URL_MAX bytes.
pub fn address(url: &str) -> Option<String> {
    if url.is_empty() || url.len() > 4 * URL_MAX {
        return None;
    }
    let mut u = url::Url::parse(url).ok()?;
    if !matches!(u.scheme(), "http" | "https") || u.host_str().is_none_or(str::is_empty) {
        return None;
    }
    if !u.username().is_empty() || u.password().is_some() {
        return None;
    }
    u.set_fragment(None);
    let s: String = u.into();
    (s.len() <= URL_MAX).then_some(s)
}

/// A page's key: its [`address`] without a last `/`. Two addresses with the same key are one page (here, and for
/// leaving out the pages the bar already offers: a tab's, a pin's). None: not a page that's recorded.
pub fn page_key(url: &str) -> Option<String> {
    let a = address(url)?;
    Some(match a.strip_suffix('/') {
        Some(s) => s.to_string(),
        None => a,
    })
}

/// A page's key for learning what's picked (learned.rs): `hist:` and 16 hex digits of the page's key (FNV-1a, 64
/// bits, over its UTF-8), so no address is in what's learned.
pub fn pick_key(key: &str) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in key.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("hist:{h:016x}")
}

/// Whether an address is a page of a search engine's results (shared/search.ts `searchEngineOf`'s hosts and paths:
/// Google, Bing, DuckDuckGo, Ecosia, Yahoo, Brave Search), lowered in the bar as a tab of one is.
pub fn search_page(url: &str) -> bool {
    let Ok(u) = url::Url::parse(url) else { return false };
    let host = u.host_str().unwrap_or("");
    let path = u.path();
    let tld = |rest: &str| {
        // `(\.[a-z]{2,3}){1,2}$`
        let parts: Vec<&str> = rest.split('.').collect();
        rest.starts_with('.')
            && (2..=3).contains(&parts.len())
            && parts[1..].iter().all(|p| (2..=3).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_lowercase()))
    };
    if let Some(rest) = host.strip_prefix("www.google") {
        return tld(rest) && path == "/search";
    }
    if host == "www.bing.com" || host == "www.ecosia.org" || host == "search.brave.com" {
        return path == "/search";
    }
    if host == "duckduckgo.com" {
        return path == "/";
    }
    // `^([a-z]{2,10}\.)?search\.yahoo(\.[a-z]{2,3}){1,2}$`, `^/search(;[^/]*)?$`
    let yahoo = host.find("search.yahoo").is_some_and(|at| {
        let lead = &host[..at];
        let lead_ok = lead.is_empty()
            || (lead.ends_with('.')
                && (2..=10).contains(&(lead.len() - 1))
                && lead[..lead.len() - 1].bytes().all(|b| b.is_ascii_lowercase()));
        lead_ok && tld(&host[at + "search.yahoo".len()..])
    });
    yahoo && (path == "/search" || path.strip_prefix("/search;").is_some_and(|r| !r.contains('/')))
}

/// A page's site, its host with no `www.` (shared/search.ts `siteOf`).
fn site_of(url: &str) -> String {
    let host = url::Url::parse(url).ok().and_then(|u| u.host_str().map(str::to_string)).unwrap_or_default();
    match host.strip_prefix("www.") {
        Some(h) => h.to_string(),
        None => host,
    }
}

fn clip(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

fn id_of(v: Option<&str>) -> Option<Box<str>> {
    v.filter(|s| !s.is_empty() && s.len() <= ID_MAX).map(Box::from)
}

// ---- the book -----------------------------------------------------------------------------------------------------

/// A bounded page summary for a single space. No item ids or visits outside the requested interval.
pub(crate) struct RecentPage {
    pub url: String,
    pub title: String,
    pub last: f64,
    pub visits: usize,
}

/// One visit: when (its last load, ms), the item and space it was in (when known).
#[derive(Clone, Debug, PartialEq)]
pub struct Visit {
    pub at: f64,
    pub item: Option<Box<str>>,
    pub space: Option<Box<str>>,
    // Playback, explicit download requests and the page surface on this visit, never a second browsing log.
    pub activity: u8,
}

/// One page and its visits (oldest first). Its row as the ranking reads it (`row`: the title, the address, the site,
/// its last visit, how many) is kept with it, and its title and address in lower case for the cheap test.
#[derive(Clone, Debug)]
struct Page {
    row: Candidate,
    visits: Vec<Visit>,
    title_lc: Lowered,
    url_lc: Lowered,
}

impl Page {
    fn new(key: &str, url: &str) -> Page {
        let row = Candidate {
            key: pick_key(key),
            kind: Kind::History,
            title: String::new(),
            address: url.to_string(),
            host: site_of(url),
            words: Vec::new(),
            of: String::new(),
            here: false,
            open: false,
            current: false,
            disabled: false,
            search_page: search_page(url),
            closes: false,
            used: 0.0,
            visits: 0,
        };
        Page { url_lc: Lowered::new(url), row, visits: Vec::new(), title_lc: Lowered::default() }
    }

    fn set_url(&mut self, url: &str) {
        if self.row.address != url {
            self.row.address = url.to_string();
            self.row.host = site_of(url);
            self.row.search_page = search_page(url);
            self.url_lc = Lowered::new(url);
        }
    }

    fn set_title(&mut self, title: &str) {
        self.row.title = clip(title, TITLE_MAX);
        self.title_lc = Lowered::new(&self.row.title);
    }

    /// Its row's visits and last visit, as they are now.
    fn settle(&mut self) {
        self.row.visits = self.visits.len().min(u32::MAX as usize) as u32;
        self.row.used = self.visits.last().map_or(0.0, |v| v.at);
    }
}

/// The pages by key, and how many visits in all.
#[derive(Debug, Default)]
struct Book {
    pages: HashMap<String, Page>,
    visits: usize,
}

impl Book {
    fn page(&mut self, key: &str, url: &str) -> &mut Page {
        self.pages.entry(key.to_string()).or_insert_with(|| Page::new(key, url))
    }

    /// A new visit (kept in time order).
    fn add(&mut self, key: &str, url: &str, title: &str, v: Visit) {
        let p = self.page(key, url);
        p.set_url(url);
        if !title.is_empty() {
            p.set_title(title);
        }
        let at = p.visits.partition_point(|x| x.at <= v.at);
        p.visits.insert(at, v);
        p.settle();
        self.visits += 1;
    }

    /// The page's last visit moved to `v` (a load again within SAME_VISIT).
    fn merge(&mut self, key: &str, url: &str, title: &str, v: Visit) {
        let Some(p) = self.pages.get_mut(key) else { return self.add(key, url, title, v) };
        p.set_url(url);
        if !title.is_empty() {
            p.set_title(title);
        }
        match p.visits.last_mut() {
            Some(last) if v.at >= last.at => {
                let activity = last.activity | v.activity;
                *last = Visit { activity, ..v };
            }
            _ => {
                let at = p.visits.partition_point(|x| x.at <= v.at);
                p.visits.insert(at, v);
                self.visits += 1;
            }
        }
        p.settle();
    }

    /// The visits for which `gone` says true removed (pages left with none too): how many.
    fn remove(&mut self, mut gone: impl FnMut(&str, &Visit) -> bool) -> usize {
        let mut n = 0;
        self.pages.retain(|key, p| {
            let before = p.visits.len();
            p.visits.retain(|v| !gone(key, v));
            n += before - p.visits.len();
            p.settle();
            !p.visits.is_empty()
        });
        self.visits -= n;
        n
    }

    fn oldest(&self) -> Option<f64> {
        self.pages.values().filter_map(|p| p.visits.first().map(|v| v.at)).min_by(f64::total_cmp)
    }

    /// The visits older than MAX_AGE removed, then the oldest beyond KEEP (down to KEEP_AFTER): how many.
    fn prune(&mut self, now: f64) -> usize {
        let cut = now - MAX_AGE;
        let mut n = if self.oldest().is_some_and(|o| o < cut) { self.remove(|_, v| v.at < cut) } else { 0 };
        if self.visits > KEEP {
            let mut times: Vec<f64> = self.pages.values().flat_map(|p| p.visits.iter().map(|v| v.at)).collect();
            let drop = self.visits - KEEP_AFTER;
            let (_, nth, _) = times.select_nth_unstable_by(drop - 1, f64::total_cmp);
            let edge = *nth;
            // (The oldest `drop`: every one before `edge`, and as many at `edge` as it takes.)
            let mut before = times.iter().filter(|t| **t < edge).count();
            n += self.remove(|_, v| {
                if v.at < edge {
                    return true;
                }
                if v.at == edge && before < drop {
                    before += 1;
                    return true;
                }
                false
            });
        }
        n
    }

    /// The whole file's text: its header, then one line per page (`["p", url, title, [[at, item, space]…]]`).
    fn text(&self) -> String {
        let mut out = String::with_capacity(64 + self.pages.len() * 160);
        out.push_str(HEADER);
        out.push('\n');
        let mut pages: Vec<&Page> = self.pages.values().collect();
        pages.sort_by(|a, b| a.row.used.total_cmp(&b.row.used));
        for p in pages {
            let visits: Vec<Value> = p
                .visits
                .iter()
                .map(|v| {
                    if v.activity == 0 {
                        json!([v.at, v.item, v.space])
                    } else {
                        json!([v.at, v.item, v.space, v.activity])
                    }
                })
                .collect();
            out.push_str(&json!(["p", p.row.address, p.row.title, visits]).to_string());
            out.push('\n');
        }
        out
    }

    /// One line of the file read (`p`, `v`, `m`, `t`); false: not one of these.
    fn replay(&mut self, line: &Value) -> bool {
        let Some(l) = line.as_array() else { return false };
        let s = |i: usize| l.get(i).and_then(Value::as_str);
        let f = |i: usize| l.get(i).and_then(Value::as_f64).filter(|t| t.is_finite());
        let visit = |at: f64, item: Option<&Value>, space: Option<&Value>, flags: Option<&Value>| Visit {
            activity: flags.and_then(Value::as_u64).filter(|v| *v < 32).unwrap_or(0) as u8,
            at,
            item: id_of(item.and_then(Value::as_str)),
            space: id_of(space.and_then(Value::as_str)),
        };
        let Some(url) = s(1) else { return false };
        let Some(key) = page_key(url) else { return false };
        match s(0) {
            Some("p") => {
                let (Some(title), Some(list)) = (s(2), l.get(3).and_then(Value::as_array)) else { return false };
                for v in list {
                    let Some(v) = v.as_array() else { continue };
                    let Some(at) = v.first().and_then(Value::as_f64).filter(|t| t.is_finite()) else { continue };
                    self.add(&key, url, title, visit(at, v.get(1), v.get(2), v.get(3)));
                }
                true
            }
            // ["v", url, at, title, item, space]: a new visit.
            Some("v") => match (f(2), s(3)) {
                (Some(at), Some(title)) => {
                    self.add(&key, url, title, visit(at, l.get(4), l.get(5), l.get(6)));
                    true
                }
                _ => false,
            },
            // ["m", url, at, title, item, space]: its last visit again.
            Some("m") => match (f(2), s(3)) {
                (Some(at), Some(title)) => {
                    self.merge(&key, url, title, visit(at, l.get(4), l.get(5), l.get(6)));
                    true
                }
                _ => false,
            },
            Some("a") => {
                if let (Some(p), Some(at), Some(flags)) =
                    (self.pages.get_mut(&key), f(2), l.get(3).and_then(Value::as_u64))
                    && flags < 32
                    && let Some(v) = p.visits.last_mut()
                    && v.at == at
                {
                    v.activity = flags as u8;
                }
                true
            }
            // ["t", url, title]: its title.
            Some("t") => match (s(2), self.pages.get_mut(&key)) {
                (Some(title), Some(p)) if !title.is_empty() => {
                    p.set_title(title);
                    true
                }
                (Some(_), _) => true,
                _ => false,
            },
            _ => false,
        }
    }
}

/// The file read: its pages, its lines, the ones that weren't one of Margin's (a line cut short as Margin stopped).
struct Loaded {
    book: Book,
    lines: usize,
    bad: usize,
    /// None: read (or none yet); Some: why it was left unread (not Margin's file, not readable).
    unread: Option<String>,
}

fn read(path: &Path) -> Loaded {
    let mut out = Loaded { book: Book::default(), lines: 0, bad: 0, unread: None };
    let text = match fs::read_to_string(path) {
        Ok(t) => t,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return out,
        Err(e) => {
            out.unread = Some(format!("isn't readable ({})", e.kind()));
            return out;
        }
    };
    let mut lines = text.lines();
    if lines.next() != Some(HEADER) {
        out.unread = Some("isn't one of Margin's files".into());
        return out;
    }
    for line in lines {
        if line.is_empty() {
            continue;
        }
        out.lines += 1;
        match serde_json::from_str::<Value>(line) {
            Ok(v) if out.book.replay(&v) => {}
            _ => out.bad += 1,
        }
    }
    out
}

// ---- the writer -----------------------------------------------------------------------------------------------------

enum Job {
    Load(Sender<Loaded>),
    Append(String),
    Write(String),
    Remove,
    Flush(Sender<()>),
}

/// The thread that reads and writes the file, in order; what went wrong, for the log (kinds only).
struct Writer {
    jobs: Option<Sender<Job>>,
    thread: Option<JoinHandle<()>>,
    failed: Arc<Mutex<Vec<String>>>,
}

impl Writer {
    fn start(path: PathBuf) -> Option<Writer> {
        let (tx, rx) = mpsc::channel::<Job>();
        let failed = Arc::new(Mutex::new(Vec::new()));
        let f = failed.clone();
        let thread =
            std::thread::Builder::new().name("margin-history".into()).spawn(move || run(&path, &rx, &f)).ok()?;
        Some(Writer { jobs: Some(tx), thread: Some(thread), failed })
    }

    fn send(&self, job: Job) -> bool {
        self.jobs.as_ref().is_some_and(|j| j.send(job).is_ok())
    }
}

impl Drop for Writer {
    // Everything handed over is written before it goes (Margin quitting).
    fn drop(&mut self) {
        self.jobs = None;
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

fn run(path: &Path, jobs: &Receiver<Job>, failed: &Mutex<Vec<String>>) {
    let fail = |what: &str, e: io::Error| {
        if let Ok(mut f) = failed.lock() {
            f.push(format!("{what} ({})", e.kind()));
        }
    };
    let mut lines = String::new();
    let mut next = jobs.recv().ok();
    while let Some(job) = next.take() {
        match job {
            Job::Append(line) => lines.push_str(&line),
            other => {
                if !lines.is_empty() {
                    if let Err(e) = append(path, &lines) {
                        fail("not written", e);
                    }
                    lines.clear();
                }
                match other {
                    Job::Load(back) => {
                        let _ = back.send(read(path));
                    }
                    Job::Write(text) => {
                        if let Err(e) = write_whole(path, text.as_bytes()) {
                            fail("not written", e);
                        }
                    }
                    Job::Remove => {
                        if let Err(e) = fs::remove_file(path)
                            && e.kind() != io::ErrorKind::NotFound
                        {
                            fail("its file not removed", e);
                        }
                    }
                    Job::Flush(back) => {
                        let _ = back.send(());
                    }
                    Job::Append(_) => {}
                }
            }
        }
        // (What's waiting already goes in the same write; else wait for the next.)
        next = jobs.try_recv().ok();
        if next.is_none() {
            if !lines.is_empty() {
                if let Err(e) = append(path, &lines) {
                    fail("not written", e);
                }
                lines.clear();
            }
            next = jobs.recv().ok();
        }
    }
}

fn private_options() -> OpenOptions {
    #[cfg(unix)]
    {
        let mut o = OpenOptions::new();
        std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
        o
    }
    #[cfg(not(unix))]
    OpenOptions::new()
}

/// Lines added at the end (the header first, for a file that isn't there yet).
fn append(path: &Path, lines: &str) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut f = private_options().append(true).create(true).open(path)?;
    if f.metadata()?.len() == 0 {
        f.write_all(format!("{HEADER}\n{lines}").as_bytes())
    } else {
        f.write_all(lines.as_bytes())
    }
}

/// The file written whole: a temporary file beside it (readable by its user only), flushed, renamed over it. No copy
/// of the one before is kept (what was cleared stays cleared).
fn write_whole(path: &Path, data: &[u8]) -> io::Result<()> {
    let dir = path.parent().ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "no folder"))?;
    fs::create_dir_all(dir)?;
    let tmp = dir.join(format!(".visits.{}.tmp", crate::data::random_hex(4)));
    let mut f = private_options().write(true).create_new(true).open(&tmp)?;
    if let Err(e) = f.write_all(data).and_then(|_| f.sync_all()) {
        drop(f);
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    drop(f);
    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    crate::data::store::sync_directory(dir);
    Ok(())
}

// ---- the store --------------------------------------------------------------------------------------------------------

/// A page load or title the session says (session/visits.rs, its rules met).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Seen {
    pub url: String,
    pub title: String,
    pub item: Option<String>,
    pub space: Option<String>,
    /// A load (a visit); false: the page's title only.
    pub load: bool,
}

/// What a [`Seen`] did.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Recorded {
    /// A new visit.
    Visit,
    /// A load within SAME_VISIT of the page's last: that visit again.
    Again,
    /// Its title filled in.
    Title,
    /// Nothing (an address not recorded, a title too late or for a page never loaded, the same title).
    Nothing,
}

/// One page of an answer.
#[derive(Clone, Debug, PartialEq)]
pub struct Hit {
    pub url: String,
    pub title: String,
    /// What a pick of it is learned by ([`pick_key`]).
    pub key: String,
    pub visits: u32,
    pub last: f64,
    pub search_page: bool,
    pub score: f64,
}

impl Hit {
    /// As the page takes it (`{ url, title, key, visits, last, searchPage }`).
    pub fn to_json(&self) -> Value {
        json!({ "url": self.url, "title": self.title, "key": self.key, "visits": self.visits, "last": self.last, "searchPage": self.search_page })
    }
}

/// Margin's history: its pages, its file (None: in memory only, a test's) and the thread that writes it.
pub struct HistoryStore {
    path: Option<PathBuf>,
    book: Book,
    /// The file's read on its way (taken at the first use).
    loading: Option<Receiver<Loaded>>,
    writer: Option<Writer>,
    /// The file's lines after its header (for when to write it whole).
    lines: usize,
    /// When the age was last looked at.
    pruned_at: f64,
    log: Vec<String>,
}

impl std::fmt::Debug for HistoryStore {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "HistoryStore({} visit(s) of {} page(s))", self.book.visits, self.book.pages.len())
    }
}

impl HistoryStore {
    /// The store whose file is in `root` (the library's folder): read at once on its own thread.
    pub fn beside(root: &Path) -> HistoryStore {
        let path = root.join(FILE);
        let writer = Writer::start(path.clone());
        let mut loading = None;
        if let Some(w) = &writer {
            let (tx, rx) = mpsc::channel();
            if w.send(Job::Load(tx)) {
                loading = Some(rx);
            }
        }
        let mut s = HistoryStore {
            path: Some(path),
            book: Book::default(),
            loading,
            writer,
            lines: 0,
            pruned_at: f64::NEG_INFINITY,
            log: Vec::new(),
        };
        if s.writer.is_none() {
            s.log.push("history: its writer didn't start: kept in memory only".into());
        }
        s
    }

    /// One kept in memory only.
    pub fn in_memory() -> HistoryStore {
        HistoryStore {
            path: None,
            book: Book::default(),
            loading: None,
            writer: None,
            lines: 0,
            pruned_at: f64::NEG_INFINITY,
            log: Vec::new(),
        }
    }

    pub fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    /// The file's read taken, once (waiting for it if it isn't over): what's too old or too many dropped, and the
    /// file written whole if that dropped any, a line wasn't read, or it has grown past twice its visits. The log told
    /// counts only.
    fn ready(&mut self, now: f64) {
        let Some(rx) = self.loading.take() else { return };
        let mut whole = false;
        match rx.recv() {
            Ok(l) => match &l.unread {
                Some(why) => {
                    self.log.push(format!("history: its file {why}: left unread, a new one started"));
                    // (Not Margin's: set aside, never written over.)
                    if let Some(p) = &self.path
                        && why == "isn't one of Margin's files"
                    {
                        let _ = fs::rename(p, p.with_extension("jsonl.unread"));
                    }
                }
                None => {
                    self.book = l.book;
                    self.lines = l.lines;
                    whole = l.bad > 0;
                    if self.book.visits > 0 || l.bad > 0 {
                        let bad = if l.bad > 0 { format!(", {} line(s) not read", l.bad) } else { String::new() };
                        self.log.push(format!(
                            "history: {} visit(s) of {} page(s) read{bad}",
                            self.book.visits,
                            self.book.pages.len()
                        ));
                    }
                }
            },
            Err(_) => self.log.push("history: its file wasn't read".into()),
        }
        self.pruned_at = f64::NEG_INFINITY;
        self.upkeep(now, whole);
    }

    /// Too old or too many dropped (the age looked at once an hour), and the file written whole when that dropped
    /// any, when `whole`, or when it has grown past twice its visits.
    fn upkeep(&mut self, now: f64, whole: bool) {
        let mut dropped = 0;
        if now - self.pruned_at >= HOUR || self.book.visits > KEEP {
            self.pruned_at = now;
            dropped = self.book.prune(now);
            if dropped > 0 {
                self.log.push(format!("history: {dropped} old visit(s) dropped ({} kept)", self.book.visits));
            }
        }
        if whole || dropped > 0 || self.lines > 2 * self.book.visits + 1000 {
            self.write_whole();
        }
    }

    fn write_whole(&mut self) {
        if self.writer.is_none() {
            return;
        }
        if self.book.visits == 0 {
            self.send(Job::Remove);
            self.lines = 0;
            return;
        }
        let text = self.book.text();
        self.lines = self.book.pages.len();
        self.send(Job::Write(text));
    }

    fn send(&mut self, job: Job) {
        if let Some(w) = &self.writer
            && !w.send(job)
        {
            self.log.push("history: its writer stopped: kept in memory only".into());
            self.writer = None;
        }
    }

    fn append(&mut self, line: Value) {
        if self.writer.is_some() {
            self.lines += 1;
            self.send(Job::Append(format!("{line}\n")));
        }
    }

    /// A page load or a title (`now` ms): recorded as the rules say (the module's words).
    pub fn seen(&mut self, s: &Seen, now: f64) -> Recorded {
        self.seen_on(s, now, "")
    }

    pub fn seen_on(&mut self, s: &Seen, now: f64, surface: &str) -> Recorded {
        self.ready(now);
        let Some(key) = page_key(&s.url) else { return Recorded::Nothing };
        let Some(url) = address(&s.url) else { return Recorded::Nothing };
        let title = clip(s.title.trim(), TITLE_MAX);
        if !s.load {
            let Some(p) = self.book.pages.get_mut(&key) else { return Recorded::Nothing };
            if title.is_empty() || title == p.row.title || now - p.row.used > TITLE_FILL || now < p.row.used {
                return Recorded::Nothing;
            }
            p.set_title(&title);
            self.append(json!(["t", url, title]));
            return Recorded::Title;
        }
        let activity = match surface {
            "preview" => 8,
            "quick" => 16,
            _ => 0,
        };
        let visit = Visit { activity, at: now, item: id_of(s.item.as_deref()), space: id_of(s.space.as_deref()) };
        let again = self.book.pages.get(&key).is_some_and(|p| (now - p.row.used).abs() <= SAME_VISIT);
        let mut line = json!([if again { "m" } else { "v" }, url, now, title, visit.item, visit.space]);
        if activity != 0
            && let Some(fields) = line.as_array_mut()
        {
            fields.push(json!(activity));
        }
        if again {
            self.book.merge(&key, &url, &title, visit);
        } else {
            self.book.add(&key, &url, &title, visit);
        }
        self.append(line);
        self.upkeep(now, false);
        if again { Recorded::Again } else { Recorded::Visit }
    }

    /// An activity signal can only enrich an existing visit to this address by this item.
    pub fn mark_activity(&mut self, url: &str, item: &str, kind: &str, now: f64) -> bool {
        let bit = match kind {
            "audio" => 1,
            "video" => 2,
            "download" => 4,
            _ => return false,
        };
        self.ready(now);
        let Some(key) = page_key(url) else { return false };
        let Some(p) = self.book.pages.get_mut(&key) else { return false };
        let Some(v) = p.visits.last_mut() else { return false };
        if v.item.as_deref() != Some(item) || v.activity & bit != 0 || now - v.at > MAX_AGE {
            return false;
        }
        v.activity |= bit;
        let line = json!(["a", p.row.address, v.at, v.activity]);
        self.append(line);
        true
    }

    /// The panel's list of a section, newest first (ui/behaviors/activity.ts): each page's latest visit that was one
    /// (`pages`: every page's), those with every word typed in their title or address.
    pub fn activity(&mut self, section: &str, query: &str, now: f64) -> Vec<Value> {
        self.ready(now);
        let q = clip(query.trim(), QUERY_MAX).to_lowercase();
        let words: Vec<&str> = q.split_whitespace().collect();
        let mask = match section {
            "pages" => 0,
            "downloads" => 4,
            "media" => 3,
            "preview" => 8,
            "quick" => 16,
            _ => return Vec::new(),
        };
        let mut matches: Vec<_> = self
            .book
            .pages
            .values()
            .filter_map(|p| {
                let its = |v: &&Visit| (mask == 0 || v.activity & mask != 0) && now - v.at <= MAX_AGE;
                let v = p.visits.iter().rev().find(its)?;
                let found = words.iter().all(|t| p.title_lc.as_str().contains(t) || p.url_lc.as_str().contains(t));
                found.then_some((v, &p.row))
            })
            .collect();
        matches.sort_by(|a, b| b.0.at.total_cmp(&a.0.at).then(a.1.address.cmp(&b.1.address)));
        matches
            .into_iter()
            .take(if mask == 0 { 500 } else { 200 })
            .map(|(v, row)| {
                let kind = if mask == 0 {
                    "page"
                } else if mask >= 8 {
                    section
                } else if section == "downloads" {
                    "request"
                } else if v.activity & 2 != 0 {
                    "video"
                } else {
                    "audio"
                };
                json!({"title": row.title, "url": row.address, "at": v.at, "kind": kind})
            })
            .collect()
    }

    /// The pages that match what's typed, best first (at most `most`), scored by the bar's rule with what was learned,
    /// the ones whose key is in `offered` (the bar's own rows) left out. Nothing typed, or too long: none.
    pub fn search(
        &mut self,
        query: &str,
        now: f64,
        offered: &HashSet<String>,
        learned: &Learned,
        most: usize,
    ) -> Vec<Hit> {
        self.ready(now);
        if query.chars().count() > QUERY_MAX || most == 0 {
            return Vec::new();
        }
        let typed = Typed::new(query);
        if typed.text().is_empty() {
            return Vec::new();
        }
        let words: Vec<&str> = typed.words().collect();
        let w: &Weights = &ranking::WEIGHTS;
        let mut best: Vec<(f64, &str, &Page)> = Vec::new();
        for (key, p) in &self.book.pages {
            // (Each word in its title or address: no match without it. Then the rule's own score.)
            if !words.iter().all(|t| p.title_lc.as_str().contains(t) || p.url_lc.as_str().contains(t))
                || offered.contains(key)
            {
                continue;
            }
            let lower = Some((&p.title_lc, &p.url_lc));
            let Some(score) = ranking::score_one(&p.row, w, &typed, now, learned, lower) else { continue };
            best.push((score, key, p));
        }
        let order = |a: &(f64, &str, &Page), b: &(f64, &str, &Page)| {
            b.0.total_cmp(&a.0).then(b.2.row.used.total_cmp(&a.2.row.used)).then(a.1.cmp(b.1))
        };
        if best.len() > most {
            best.select_nth_unstable_by(most - 1, order);
            best.truncate(most);
        }
        best.sort_by(order);
        best.into_iter()
            .map(|(score, _, p)| Hit {
                url: p.row.address.clone(),
                title: p.row.title.clone(),
                key: p.row.key.clone(),
                visits: p.row.visits,
                last: p.row.used,
                search_page: p.row.search_page,
                score,
            })
            .collect()
    }

    /// A page's visits removed (the row's ✕, "Delete Suggestion"), the file written whole: how many.
    pub fn delete(&mut self, url: &str, now: f64) -> usize {
        self.ready(now);
        let Some(key) = page_key(url) else { return 0 };
        let n = self.book.remove(|k, _| k == key.as_str());
        if n > 0 {
            self.log.push(format!("history: a page's {n} visit(s) deleted ({} kept)", self.book.visits));
            self.write_whole();
        }
        n
    }

    /// The visits since `since` (ms; None: every one) removed, the file written whole (none left: removed): how many.
    pub fn clear(&mut self, since: Option<f64>, now: f64) -> usize {
        self.ready(now);
        let n = match since {
            Some(t) => self.book.remove(|_, v| v.at >= t),
            None => {
                let n = self.book.visits;
                self.book = Book::default();
                n
            }
        };
        let what = if since.is_some() { "since then" } else { "all" };
        self.log.push(format!("history: cleared, {what}: {n} visit(s) ({} kept)", self.book.visits));
        self.write_whole();
        n
    }

    /// Only a page's latest title is stored, so leave out pages shared between spaces.
    /// Pick the newest candidates before copying any strings, even with a full history file.
    pub(crate) fn recent_in_space(&mut self, space: &str, since: f64, now: f64, limit: usize) -> Vec<RecentPage> {
        self.ready(now);
        let mut pages: Vec<_> = self
            .book
            .pages
            .values()
            .filter(|p| {
                (since..=now).contains(&p.row.used)
                    && !p.row.search_page
                    && !p.row.title.trim().is_empty()
                    && !p.row.title.contains("://")
                    && p.visits.iter().all(|v| v.space.as_deref() == Some(space))
            })
            .collect();
        let newest =
            |a: &&Page, b: &&Page| b.row.used.total_cmp(&a.row.used).then_with(|| a.row.address.cmp(&b.row.address));
        if pages.len() > limit {
            pages.select_nth_unstable_by(limit, newest);
            pages.truncate(limit);
        }
        pages.sort_unstable_by(newest);
        pages
            .into_iter()
            .map(|p| RecentPage {
                url: p.row.address.clone(),
                title: p.row.title.clone(),
                last: p.row.used,
                visits: p.visits.len() - p.visits.partition_point(|v| v.at < since),
            })
            .collect()
    }

    /// Every visit, then pages (counts: tests, diagnostics).
    pub fn counts(&mut self, now: f64) -> (usize, usize) {
        self.ready(now);
        (self.book.visits, self.book.pages.len())
    }

    /// A page's visits (oldest first) and title, by its address (tests).
    pub fn page(&mut self, url: &str, now: f64) -> Option<(String, Vec<Visit>)> {
        self.ready(now);
        let p = self.book.pages.get(&page_key(url)?)?;
        Some((p.row.title.clone(), p.visits.clone()))
    }

    /// Waits until everything handed to the writer is written (tests; Margin quitting writes it too).
    pub fn flush(&mut self) {
        let Some(w) = &self.writer else { return };
        let (tx, rx) = mpsc::channel();
        if w.send(Job::Flush(tx)) {
            let _ = rx.recv();
        }
    }

    /// The log's lines since the last call (counts only), the writer's failures among them.
    pub fn take_log(&mut self) -> Vec<String> {
        if let Some(w) = &self.writer
            && let Ok(mut f) = w.failed.lock()
        {
            for e in f.drain(..) {
                self.log.push(format!("history: its file {e}"));
            }
        }
        std::mem::take(&mut self.log)
    }
}

#[cfg(test)]
#[path = "history_tests.rs"]
mod tests;
