//! Margin's files for the lasting data (docs/DATA.md "The app's files"; app/platforms/macos/shell/DataStore.swift): one data set per
//! browser and profile, one file per collection, so a change to a space doesn't rewrite every site icon. Under
//! the root (macOS: `~/Library/Application Support/Margin/data`; Windows: `%LOCALAPPDATA%\Margin\data`):
//!
//! ```text
//! <browser>/<profile>/set.json                 { format, browser, profile, acked, rev, savedAt }
//! <browser>/<profile>/items/<collection>.json  { format, collection, items }
//! ```
//!
//! Each file is written whole to a temporary file beside it (flushed to the disk), the version it replaces is
//! kept as `<file>.bak` (a hard link, so the file itself is never missing), and the new one is renamed over it.
//! `set.json` is written last: a profile without one has no data set. Reading takes a file's backup when the file
//! can't be read, and removes temporary files a crash left. The names on disk are the browser's and profile's
//! with everything but a–z, 0–9, `_` and `-` written as `%XX` (so no name can be `..`, and two that differ only
//! in case don't meet on a case-insensitive disk, as NTFS and APFS both are); Margin's own collections keep their
//! names, any other is written out the same way after `x-`. The real names are inside the files.
//!
//! **Writing.** The data sets are kept in memory once read. [`DataStore::submit`] changes the memory at once and hands
//! the files to a writer that writes them in order; each one's result waits in a done queue the owner drains
//! ([`DataStore::take_done`]) and acts on (the link confirms a change only then). Made with
//! [`DataStore::background`], the writer is a thread of its own, which wakes the owner after each save (the Mac: a hop
//! to its main thread; a write never holds the UI up); made with [`DataStore::new`], it writes at once, in the
//! caller's thread (the tests, the Windows shell for now). [`DataStore::save`] is a submit that waits for its own
//! result. A background store may be made to gather ([`DataStore::gathering`], the Mac's library): a save is written at
//! once, the ones that come within that time after it wait for each other and are written as one, so a page whose title
//! never stops changing isn't five flushes of the disk for each; whoever waits for the writes ends the wait (a quit, sleep,
//! a load, an archive). `flat` ([`DataStore::flat`]): one data set in the root itself (Margin.app's library: `data/app/set.json`
//! and `items/`), not one per browser and profile under it.
//!
//! On Windows: `std::fs::rename` over an existing file replaces it (MoveFileExW with REPLACE_EXISTING), and
//! `hard_link` works on NTFS (where it doesn't, the backup is a copy). A folder can't be flushed there
//! (`FlushFileBuffers` needs a file handle), so the renames' lasting is NTFS's journal's; the folders are
//! flushed on unix only.

mod transaction;

use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};

use super::set::{DataSet, FORMAT, TOMBSTONE_CAP, TOMBSTONE_MS};
use super::{Note, number, random_hex, sorted_json};
use crate::json::{self, Object};

/// A browser profile's data set, known by its browser and profile ids. Sorted by `browser:profile`, as Swift.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct DataProfile {
    pub browser: String,
    pub profile: String,
}

impl DataProfile {
    pub fn new(browser: impl Into<String>, profile: impl Into<String>) -> Self {
        Self { browser: browser.into(), profile: profile.into() }
    }
    pub fn key(&self) -> String {
        format!("{}:{}", self.browser, self.profile)
    }
}

impl Ord for DataProfile {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        self.key().cmp(&other.key())
    }
}

impl PartialOrd for DataProfile {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

impl std::fmt::Display for DataProfile {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}:{}", self.browser, self.profile)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Stored {
    pub set: DataSet,
    /// The newest `updatedAt` of the extension's changes the app has confirmed (`data.ack`) to this profile.
    pub acked: f64,
    /// The set's revision: new at every save that changes it (its number, then random hex, so a set restored from
    /// a backup or another computer's never has a rev a copy knows for something else). `save` sets it.
    pub rev: String,
}

impl Stored {
    pub fn new(set: DataSet, acked: f64) -> Self {
        Self { set, acked, rev: String::new() }
    }
}

#[derive(Debug)]
pub enum SaveError {
    /// The profile's files are of a later format: never written over.
    LaterFormat,
    /// A test's crash: the store stopped as the app would if it died (nothing more written or said).
    Crashed,
    Io(io::Error),
}

impl std::fmt::Display for SaveError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SaveError::LaterFormat => write!(f, "its data is of a later format"),
            SaveError::Crashed => write!(f, "the store stopped mid-write"),
            SaveError::Io(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for SaveError {}

impl From<io::Error> for SaveError {
    fn from(e: io::Error) -> Self {
        SaveError::Io(e)
    }
}

/// Margin's own collections (docs/DATA.md), which differ in more than case, keep their names on disk.
pub const KNOWN_COLLECTIONS: [&str; 12] = [
    "spaces",
    "pins",
    "favorites",
    "airTraffic",
    "splits",
    "folders",
    "tabs",
    "archive",
    "settings",
    "themeSettings",
    "siteIcons",
    "userThemes",
];

/// A save handed to the writer ([`DataStore::submit`]); its [`Done`] says the same.
pub type Ticket = u64;

/// How a save's files went.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Outcome {
    /// All on disk.
    Saved,
    /// A test's crash stopped the store mid-write: nothing more is said.
    Crashed,
    /// A write failed (the memory was dropped: the next load reads the files).
    Failed(String),
}

/// A save written (or not), as the owner drains it ([`DataStore::take_done`]): its ticket, profile, the rev it wrote.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Done {
    pub ticket: Ticket,
    pub profile: DataProfile,
    pub rev: String,
    pub outcome: Outcome,
}

/// One save's files for the writer, or several saves of one profile made one while they waited ([`Job::merge`]).
/// `set.json` is made as it's written: first (when the set has one already and a collection changes) with the new rev
/// and the acked from before, then the collections, then last with the new acked.
struct Job {
    /// The saves it writes, in order: each one's ticket and the rev it gave the set.
    saves: Vec<(Ticket, String)>,
    profile: DataProfile,
    /// `set.json`'s path; the folders made and synced (`items/`, the set's own).
    set_json: PathBuf,
    dirs: Vec<PathBuf>,
    /// The set had a `set.json` on disk before the first of the saves (without one it's written only last).
    had_set: bool,
    /// The acked `set.json` is written with first, beside the new rev (None: no such first write: a first set, or no
    /// collection changed).
    first_acked: Option<f64>,
    /// The newest save's rev, acked and time, as `set.json` has them last.
    rev: String,
    acked: f64,
    saved_at: f64,
    /// The changed collections' files, each once, with its newest text.
    collections: Vec<(PathBuf, Vec<u8>)>,
    allowed: Option<usize>,
    /// The library's import record and what it names must survive a stop together.
    whole: bool,
}

/// A job written, and how many of its files were: each of its saves' results (the same for all).
struct Finished {
    done: Vec<Done>,
    written: usize,
}

impl Job {
    /// `set.json`'s text: the set's format, browser, profile, acked, rev and time.
    fn manifest(&self, acked: f64) -> Vec<u8> {
        sorted_json(&json!({
            "format": FORMAT, "browser": self.profile.browser, "profile": self.profile.profile,
            "acked": number(acked), "rev": self.rev, "savedAt": number(self.saved_at),
        }))
    }

    /// A later save of the same profile handed over while this one still waits for the writer, made part of it, as
    /// if the two had been one save from this one's start: `set.json` first (if it is) with the newest rev and the
    /// acked from before this one (or, after a save that changed no collection, the acked it wrote), each collection
    /// once with its newest text, `set.json` last as the later save has it. What's on disk once it's written is what
    /// the two would have left; no save's text is kept that a later one replaces.
    fn merge(&mut self, later: Job) {
        if self.first_acked.is_none() && self.had_set {
            self.first_acked = later.first_acked;
        }
        for (path, text) in later.collections {
            match self.collections.iter_mut().find(|(p, _)| *p == path) {
                Some(slot) => slot.1 = text,
                None => self.collections.push((path, text)),
            }
        }
        self.whole |= later.whole;
        self.rev = later.rev;
        self.acked = later.acked;
        self.saved_at = later.saved_at;
        self.saves.extend(later.saves);
    }

    fn run(self) -> Finished {
        let mut written = 0;
        let dirs: Vec<&Path> = self.dirs.iter().map(PathBuf::as_path).collect();
        let mut files: Vec<(PathBuf, Vec<u8>)> = Vec::with_capacity(self.collections.len() + 2);
        // The new rev first (not for a first set: without set.json, a profile has none).
        if let Some(acked) = self.first_acked {
            files.push((self.set_json.clone(), self.manifest(acked)));
        }
        let last = (self.set_json.clone(), self.manifest(self.acked));
        files.extend(self.collections);
        files.push(last);
        let result = if self.whole {
            transaction::write(self.set_json.parent().unwrap(), &files, &dirs, self.allowed, &mut written)
        } else {
            write_all(&files, &dirs, self.allowed, &mut written)
        };
        let outcome = match result {
            Ok(true) => Outcome::Saved,
            Ok(false) => Outcome::Crashed,
            Err(e) => Outcome::Failed(e.to_string()),
        };
        let profile = self.profile;
        let done = self
            .saves
            .into_iter()
            .map(|(ticket, rev)| Done { ticket, profile: profile.clone(), rev, outcome: outcome.clone() })
            .collect();
        Finished { done, written }
    }
}

/// The writer's side shared with the owner: saves handed over and not written yet, and the ones written.
#[derive(Default)]
struct Shared {
    /// Jobs handed over and not written yet (a merged one counts once).
    pending: usize,
    /// Jobs handed over and not taken by the writer yet, in order; a save of the profile the last one is for made part
    /// of it ([`Job::merge`]), so a burst of saves while the writer is behind keeps one text of each file waiting.
    queue: VecDeque<Job>,
    /// A writer thread is running (it takes the queue's jobs in order until it's empty, then ends).
    running: bool,
    /// When the last job was taken: the next one waits for `gather` after it, unless somebody waits for it (`hurry`).
    taken: Option<Instant>,
    hurry: bool,
    finished: VecDeque<Finished>,
}

impl Shared {
    /// How much longer the job in front is gathered (None: it's taken now, or there's none).
    fn gathers(&self, time: Duration) -> Option<Duration> {
        if self.hurry || self.queue.is_empty() {
            return None;
        }
        time.checked_sub(self.taken?.elapsed()).filter(|left| !left.is_zero())
    }
}

/// The background writer: a thread started when a save is handed over and none is running, which takes the jobs in
/// order and ends once the queue is empty (no thread waits while nothing is written).
struct Writer {
    shared: Arc<(Mutex<Shared>, Condvar)>,
    wake: Arc<dyn Fn() + Send + Sync>,
    /// How long after one job was taken the next one's saves are gathered (zero: each taken as soon as it can be).
    gather: Duration,
    /// The last thread started, joined when the store goes.
    thread: Option<JoinHandle<()>>,
}

pub struct DataStore {
    root: PathBuf,
    /// One data set in the root itself (the app's library), not one per browser and profile.
    flat: bool,
    /// The background writer (`None`: written at once, in the caller's thread).
    writer: Option<Writer>,
    next_ticket: Ticket,
    /// Written at once (no writer), waiting to be drained as the writer's are.
    inline: VecDeque<Finished>,
    /// Drained from the writer, waiting for `take_done`.
    done: VecDeque<Done>,
    /// Milliseconds since 1970 (the tombstones' age, `savedAt`, an archived folder's name).
    pub now: Box<dyn Fn() -> f64 + Send>,
    /// A test's crash: the number of files written before the store stops as the app would if it died (the next
    /// file left as a temporary file, nothing more written or said).
    pub crash_after_writes: Option<usize>,
    crashed: bool,
    /// Files read from their backup, and temporary files removed (tests, the log).
    recovered: Vec<String>,
    removed_temps: usize,
    writes: usize,
    scheduled: usize,
    cache: HashMap<DataProfile, Stored>,
    /// A later format's: read nothing, write nothing.
    unusable: HashSet<DataProfile>,
    /// An interrupted import couldn't be put back. Leave the library alone until the next start.
    recovery_error: Option<String>,
    log: Vec<Note>,
}

impl DataStore {
    /// A store that writes at once, in the caller's thread.
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self {
            root: root.into(),
            flat: false,
            writer: None,
            next_ticket: 1,
            inline: VecDeque::new(),
            done: VecDeque::new(),
            now: Box::new(crate::time::now_ms),
            crash_after_writes: None,
            crashed: false,
            recovered: Vec::new(),
            removed_temps: 0,
            writes: 0,
            scheduled: 0,
            cache: HashMap::new(),
            unusable: HashSet::new(),
            recovery_error: None,
            log: Vec::new(),
        }
    }

    /// A store whose files are written by a thread of its own, in order; `wake` runs on that thread after each save
    /// is written (the owner then drains [`DataStore::take_done`] on its own thread).
    pub fn background(root: impl Into<PathBuf>, wake: impl Fn() + Send + Sync + 'static) -> Self {
        let mut store = Self::new(root);
        store.writer =
            Some(Writer { shared: Arc::default(), wake: Arc::new(wake), gather: Duration::ZERO, thread: None });
        store
    }

    /// A background store that writes a save at once and gathers the ones within `time` after it into one.
    pub fn gathering(mut self, time: Duration) -> Self {
        if let Some(w) = &mut self.writer {
            w.gather = time;
        }
        self
    }

    /// `job` to the writer: queued (made part of the last one waiting if that's the same profile's and `merge`), and a
    /// writer thread started if none is running (it ends once the queue is empty). False if a thread couldn't be
    /// started (the job is then the caller's to write).
    fn hand_over(w: &mut Writer, job: Job, merge: bool) -> Result<(), Box<Job>> {
        let start = {
            let mut s = w.shared.0.lock().unwrap_or_else(|e| e.into_inner());
            match s.queue.back_mut() {
                Some(last) if merge && last.profile == job.profile => last.merge(job),
                _ => {
                    s.pending += 1;
                    s.queue.push_back(job);
                }
            }
            !std::mem::replace(&mut s.running, true)
        };
        if !start {
            return Ok(());
        }
        let (shared, wake, gather) = (Arc::clone(&w.shared), Arc::clone(&w.wake), w.gather);
        let spawned = std::thread::Builder::new().name("margin-data".into()).spawn(move || {
            loop {
                let job = {
                    let mut s = shared.0.lock().unwrap_or_else(|e| e.into_inner());
                    while let Some(left) = s.gathers(gather) {
                        s = shared.1.wait_timeout(s, left).unwrap_or_else(|e| e.into_inner()).0;
                    }
                    match s.queue.pop_front() {
                        Some(job) => {
                            s.taken = Some(Instant::now());
                            job
                        }
                        None => {
                            s.running = false;
                            return;
                        }
                    }
                };
                let finished = job.run();
                {
                    let mut s = shared.0.lock().unwrap_or_else(|e| e.into_inner());
                    s.finished.push_back(finished);
                    s.pending = s.pending.saturating_sub(1);
                }
                shared.1.notify_all();
                wake();
            }
        });
        match spawned {
            Ok(handle) => {
                if let Some(old) = w.thread.replace(handle) {
                    let _ = old.join(); // (ended already: it set `running` false before this one started)
                }
                Ok(())
            }
            Err(_) => {
                let mut s = w.shared.0.lock().unwrap_or_else(|e| e.into_inner());
                s.running = false;
                s.pending -= 1;
                s.queue.pop_back().map_or(Ok(()), |job| Err(Box::new(job)))
            }
        }
    }

    /// The store as one data set in its root (the app's library).
    pub fn flat(mut self) -> Self {
        self.flat = true;
        self
    }

    pub fn root(&self) -> &Path {
        &self.root
    }
    pub fn crashed(&self) -> bool {
        self.crashed
    }
    pub fn recovered(&self) -> &[String] {
        &self.recovered
    }
    pub fn removed_temps(&self) -> usize {
        self.removed_temps
    }
    pub fn writes(&self) -> usize {
        self.writes
    }
    /// What the store would have logged since the last call.
    pub fn take_log(&mut self) -> Vec<Note> {
        std::mem::take(&mut self.log)
    }

    /// The next revision after `rev`: its number plus one, a dash, 5 random bytes as hex (`12-3f9a0c1b7e`).
    pub fn next_rev(rev: Option<&str>) -> String {
        let n = rev.and_then(|r| r.split('-').next()).and_then(|n| n.parse::<i64>().ok()).unwrap_or(0);
        format!("{}-{}", n.saturating_add(1), random_hex(5))
    }

    // ---- names ----

    /// A name as it's written on disk: a–z, 0–9, `_` and `-` as they are, every other byte of its UTF-8 as `%XX`.
    /// A long name (a later format's collection), or an empty one: `~` and its SHA-256.
    pub fn file_name(name: &str) -> String {
        let mut out = String::new();
        for b in name.bytes() {
            match b {
                b'a'..=b'z' | b'0'..=b'9' | b'_' | b'-' => out.push(b as char),
                _ => out.push_str(&format!("%{b:02X}")),
            }
        }
        if out.is_empty() || out.len() > 200 {
            return format!("~{}", hex::encode(Sha256::digest(name.as_bytes())));
        }
        out
    }

    pub fn collection_file_name(name: &str) -> String {
        if KNOWN_COLLECTIONS.contains(&name) { name.to_string() } else { format!("x-{}", Self::file_name(name)) }
    }

    pub fn directory(&self, p: &DataProfile) -> PathBuf {
        if self.flat {
            return self.root.clone();
        }
        self.root.join(Self::file_name(&p.browser)).join(Self::file_name(&p.profile))
    }

    // ---- reading ----

    /// A collection's live values in the profile's set: `{ id: value }` (none without a set).
    pub fn values(&mut self, collection: &str, p: &DataProfile) -> Map<String, Value> {
        self.load(p).map(|s| s.set.live_values(collection)).unwrap_or_default()
    }

    /// The profile's data set, or `None` if it has none (never linked, or the first set's write didn't finish)
    /// or it's a later format's.
    pub fn load(&mut self, p: &DataProfile) -> Option<&Stored> {
        if !self.cache.contains_key(p) {
            self.wait_for_writes(); // (the files as the saves handed over left them)
            let stored = self.read(p)?;
            self.cache.insert(p.clone(), stored);
        }
        self.cache.get(p)
    }

    /// Before the app seeds or imports anything. An empty directory is a new library. A directory we
    /// could not enumerate, a failed manifest or a lost spaces collection must never look like one.
    pub(crate) fn readable_library(&mut self, p: &DataProfile) -> bool {
        // Opening the store first rolls back an interrupted import. Inspect the files as restored,
        // never the empty or half-written directory it may have left behind.
        let _ = self.load(p);
        if self.recovery_error.is_some() || self.unusable.contains(p) {
            return false;
        }
        let dir = self.directory(p);
        let items = dir.join("items");
        let exists = |path: &Path| path.try_exists().unwrap_or(true);
        let manifest = dir.join("set.json");
        let mut any = exists(&manifest) || exists(&bak_of(&manifest));
        let mut named_spaces = false;
        let mut has_content = false;
        match fs::read_dir(&items) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => (),
            Err(_) => return false,
            Ok(files) => {
                for entry in files {
                    let Ok(entry) = entry else { return false };
                    let name = entry.file_name();
                    let name = name.to_string_lossy();
                    let Some(key) = name.trim_end_matches(".bak").strip_suffix(".json") else { continue };
                    any = true;
                    named_spaces |= key == "spaces";
                    has_content |= matches!(key, "pins" | "folders" | "tabs" | "favorites");
                }
            }
        }
        if !any {
            return true;
        }
        let Some(stored) = self.load(p) else { return false };
        (!named_spaces && !has_content) || stored.set.collections().iter().any(|c| c == "spaces")
    }

    pub(crate) fn different_format(&self, p: &DataProfile) -> bool {
        self.unusable.contains(p)
    }

    fn read(&mut self, p: &DataProfile) -> Option<Stored> {
        if self.unusable.contains(p) || self.recovery_error.is_some() {
            return None;
        }
        let dir = self.directory(p);
        let items = dir.join("items");
        if self.flat {
            if let Err(e) = transaction::recover(&dir) {
                let reason = format!("couldn't restore the previous library: {e}");
                self.log.push(Note::warn(format!("{p}: {reason}: left alone")));
                self.recovery_error = Some(reason);
                return None;
            }
        }
        self.remove_temps(&dir);
        self.remove_temps(&items);
        let manifest = self.read_object(&dir.join("set.json"))?;
        if json::int(manifest.get("format")) != Some(FORMAT) {
            self.unusable.insert(p.clone());
            self.log
                .push(Note::warn(format!("{p}: its data is of format {}: left alone", shown(manifest.get("format")))));
            return None;
        }
        let mut collections = Object::new();
        let mut files = BTreeSet::new();
        for name in list_names(&items) {
            if name.ends_with(".json") {
                files.insert(name);
            } else if let Some(file) = name.strip_suffix(".bak").filter(|n| n.ends_with(".json")) {
                files.insert(file.to_string()); // a backup whose file is gone
            }
        }
        for name in files {
            let Some(o) = self.read_object(&items.join(&name)) else { continue };
            if json::int(o.get("format")) != Some(FORMAT) {
                self.unusable.insert(p.clone());
                self.log.push(Note::warn(format!(
                    "{p}: {name} is of format {}: the profile's data left alone",
                    shown(o.get("format"))
                )));
                return None;
            }
            let (Some(collection), Some(list)) = (json::string(o.get("collection")), json::object(o.get("items")))
            else {
                continue;
            };
            collections.insert(collection.to_string(), Value::Object(list.clone()));
        }
        // A set.json with no rev (none before the revisions) gets one no copy knows.
        let rev = json::string(manifest.get("rev")).map_or_else(|| Self::next_rev(None), str::to_string);
        let stored = Stored {
            set: DataSet::from_items(&collections),
            acked: json::num(manifest.get("acked")).unwrap_or(0.0),
            rev,
        };
        self.log.push(Note::note(format!("{p}: data read ({} collections)", collections.len())));
        Some(stored)
    }

    /// A file's object, else its backup's (noted in `recovered`).
    fn read_object(&mut self, path: &Path) -> Option<Object> {
        if let Some(o) = object_at(path) {
            return Some(o);
        }
        let o = object_at(&bak_of(path))?;
        let name = file_name_of(path);
        self.log.push(Note::warn(format!("{name} couldn't be read: its backup taken")));
        self.recovered.push(name);
        Some(o)
    }

    fn remove_temps(&mut self, dir: &Path) {
        for name in list_names(dir) {
            if name.ends_with(".tmp") && fs::remove_file(dir.join(&name)).is_ok() {
                self.removed_temps += 1;
            }
        }
    }

    /// Every profile with a data set, of one browser or all, by its real ids.
    pub fn profiles(&self, browser: Option<&str>) -> Vec<DataProfile> {
        let mut out: BTreeSet<DataProfile> =
            self.cache.keys().filter(|p| browser.is_none_or(|b| p.browser == b)).cloned().collect();
        let browsers = match browser {
            Some(b) => vec![Self::file_name(b)],
            None => list_names(&self.root),
        };
        for b in browsers {
            let dir = self.root.join(b);
            for name in list_names(&dir) {
                let set = dir.join(name).join("set.json");
                let Some(o) = object_at(&set).or_else(|| object_at(&bak_of(&set))) else { continue };
                if let (Some(br), Some(pr)) = (json::string(o.get("browser")), json::string(o.get("profile"))) {
                    out.insert(DataProfile::new(br, pr));
                }
            }
        }
        out.into_iter().collect()
    }

    // ---- writing ----

    /// The profile's set and acked as they are now: in memory at once, then the files of the `changed`
    /// collections (`None`: all) and `set.json`. Tombstones past their time (60 days, 2,000 a collection) go
    /// first. A save that changes anything gives the set a new `rev` (`stored.rev` is ignored), written to
    /// `set.json` before the collections too (with the acked from before), so a crash between them never leaves
    /// new items under the rev a copy has. The rev written, once it's all on disk; an error if a write failed
    /// (the memory is dropped: it's read again from the files). A submit that waits for its own result.
    pub fn save(
        &mut self,
        p: &DataProfile,
        stored: Stored,
        changed: Option<&BTreeSet<String>>,
    ) -> Result<String, SaveError> {
        let ticket = self.submit(p, stored, changed)?;
        self.wait_for_writes();
        self.collect();
        let at = self.done.iter().position(|d| d.ticket == ticket).ok_or(SaveError::Crashed)?;
        let done = self.done.remove(at).ok_or(SaveError::Crashed)?;
        match done.outcome {
            Outcome::Saved => Ok(done.rev),
            Outcome::Crashed => Err(SaveError::Crashed),
            Outcome::Failed(e) => Err(SaveError::Io(io::Error::other(e))),
        }
    }

    /// The profile's set and acked as they are now, as [`DataStore::save`]: in memory at once, its files handed to
    /// the writer. Its ticket (the result comes in [`DataStore::take_done`]); an error at once if the store has
    /// crashed or the profile's data is of a later format.
    pub fn submit(
        &mut self,
        p: &DataProfile,
        stored: Stored,
        changed: Option<&BTreeSet<String>>,
    ) -> Result<Ticket, SaveError> {
        if self.crashed {
            return Err(SaveError::Crashed); // a dead app says nothing
        }
        if self.unusable.contains(p) {
            return Err(SaveError::LaterFormat);
        }
        let mut stored = stored;
        let before = self.load(p).map(|b| (b.rev.clone(), b.acked));
        if let Some(reason) = &self.recovery_error {
            return Err(SaveError::Io(io::Error::other(reason.clone())));
        }
        if self.unusable.contains(p) {
            return Err(SaveError::LaterFormat); // found so by that read
        }
        let pruned = stored.set.prune_tombstones((self.now)() - TOMBSTONE_MS, TOMBSTONE_CAP);
        let collections: BTreeSet<String> = match changed {
            Some(c) => c.union(&pruned).cloned().collect(),
            None => stored.set.items.keys().cloned().collect(),
        };
        let bumped = before.is_none() || !collections.is_empty();
        stored.rev = match &before {
            Some((rev, _)) if !bumped => rev.clone(),
            _ => Self::next_rev(before.as_ref().map(|b| b.0.as_str())),
        };
        let dir = self.directory(p);
        let items = dir.join("items");
        let mut files: Vec<(PathBuf, Vec<u8>)> = Vec::new();
        for collection in &collections {
            let list = stored.set.items.get(collection).map(DataSet::list_json).unwrap_or_else(|| json!({}));
            let body = json!({ "format": FORMAT, "collection": collection, "items": list });
            files.push((items.join(format!("{}.json", Self::collection_file_name(collection))), sorted_json(&body)));
        }
        let ticket = self.next_ticket;
        self.next_ticket += 1;
        let first_acked = before.as_ref().filter(|_| bumped).map(|b| b.1);
        let job = Job {
            saves: vec![(ticket, stored.rev.clone())],
            profile: p.clone(),
            set_json: dir.join("set.json"),
            had_set: before.is_some(),
            first_acked,
            rev: stored.rev.clone(),
            acked: stored.acked,
            saved_at: (self.now)(),
            collections: files,
            whole: self.flat && collections.contains("imports"),
            allowed: self.crash_after_writes.map(|n| n.saturating_sub(self.scheduled)),
            dirs: vec![items, dir],
        };
        self.scheduled += job.collections.len() + 1 + usize::from(first_acked.is_some());
        self.cache.insert(p.clone(), stored);
        // (A test's crash counts the files as they'd be written one save at a time: nothing merged then.)
        let merge = self.crash_after_writes.is_none();
        match self.writer.as_mut() {
            Some(w) => {
                if let Err(job) = Self::hand_over(w, job, merge) {
                    self.inline.push_back(job.run()); // (no thread could be started: written here instead)
                }
            }
            None => self.inline.push_back(job.run()),
        }
        Ok(ticket)
    }

    /// Waits until every save handed to the writer is written, none gathered any longer (before a load from the disk, an
    /// archive, a quit, a test).
    pub fn wait_for_writes(&self) {
        let Some(w) = &self.writer else { return };
        let (lock, ready) = &*w.shared;
        let mut s = lock.lock().unwrap_or_else(|e| e.into_inner());
        s.hurry = true;
        ready.notify_all();
        while s.pending > 0 {
            s = ready.wait(s).unwrap_or_else(|e| e.into_inner());
        }
        s.hurry = false;
    }

    /// The saves written since the last call, in order (a failed one has dropped its profile's memory already;
    /// the log says each).
    pub fn take_done(&mut self) -> Vec<Done> {
        self.collect();
        self.done.drain(..).collect()
    }

    /// The writer's results into `done`, each one's bookkeeping done (the counts, a crash, a failure).
    fn collect(&mut self) {
        let mut finished: Vec<Finished> = self.inline.drain(..).collect();
        if let Some(w) = &self.writer {
            finished.extend(w.shared.0.lock().unwrap_or_else(|e| e.into_inner()).finished.drain(..));
        }
        for f in finished {
            self.writes += f.written;
            for done in f.done {
                let p = &done.profile;
                match &done.outcome {
                    Outcome::Saved => {}
                    Outcome::Crashed => {
                        if self.flat {
                            self.cache.remove(p);
                        }
                        if !self.crashed {
                            self.log.push(Note::warn(format!("{p}: the store stopped mid-write (a test's crash)")));
                        }
                        self.crashed = true;
                    }
                    Outcome::Failed(e) => {
                        self.log.push(Note::warn(format!("{p}: data not saved: {e}")));
                        self.cache.remove(p);
                    }
                }
                self.done.push_back(done);
            }
        }
    }

    /// The memory dropped: the next load reads the files.
    pub fn forget(&mut self, p: &DataProfile) {
        self.cache.remove(p);
    }

    /// A profile's set put away, whole and as it was (carried to another id, while the copies' sync ran): its folder
    /// renamed to `<browser>/.archived/<profile>-<ms>`, where `profiles` never looks, so the profile has no set
    /// any more. Nothing is deleted. Where it went, or `None` if it had no folder or the rename failed.
    pub fn archive(&mut self, p: &DataProfile) -> Option<PathBuf> {
        self.wait_for_writes();
        let dir = self.directory(p);
        if !dir.exists() {
            return None;
        }
        let into = self.root.join(Self::file_name(&p.browser)).join(".archived");
        let to = into.join(format!("{}-{}", Self::file_name(&p.profile), (self.now)() as i64));
        if let Err(e) = fs::create_dir_all(&into).and_then(|_| fs::rename(&dir, &to)) {
            self.log.push(Note::warn(format!("{p}: its data set not put away: {e}")));
            return None;
        }
        self.cache.remove(p);
        Some(to)
    }
}

impl Drop for DataStore {
    /// Every save handed over is written before the store goes (the writer ends with its queue).
    fn drop(&mut self) {
        self.wait_for_writes();
        if let Some(w) = &mut self.writer {
            if let Some(t) = w.thread.take() {
                let _ = t.join();
            }
        }
    }
}

/// One small file written the same way (a temporary file, flushed, `.bak`, rename), at once: `browser.json`, the
/// themes' files.
pub fn write_atomically(data: &[u8], path: &Path) -> io::Result<()> {
    let dir = path.parent().ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "no folder"))?;
    fs::create_dir_all(dir)?;
    take_place(&write_beside(data, path)?, path)?;
    sync_directory(dir);
    Ok(())
}

/// The files in order, each whole or not at all. All of them are written beside their places first, then each takes its
/// place: a save that can't be finished (a full disk) changes none, so half of what belongs together is never there.
/// `Ok(false)`: a test's crash stopped it (the next file left as a temporary file).
fn write_all(
    files: &[(PathBuf, Vec<u8>)],
    dirs: &[&Path],
    allowed: Option<usize>,
    written: &mut usize,
) -> io::Result<bool> {
    for dir in dirs {
        fs::create_dir_all(dir)?;
    }
    // (The crash: one more written beside its place than may take it.)
    let places = allowed.map_or(files.len(), |a| a.saturating_sub(*written).min(files.len()));
    let mut beside: Vec<PathBuf> = Vec::with_capacity(files.len());
    let failed = files.iter().take(places + 1).find_map(|(path, data)| match write_beside(data, path) {
        Ok(tmp) => {
            beside.push(tmp);
            None
        }
        Err(e) => Some(e),
    });
    if let Some(e) = failed {
        beside.iter().for_each(|tmp| drop(fs::remove_file(tmp)));
        return Err(e);
    }
    let mut were: Vec<Was> = Vec::with_capacity(places);
    for (i, (path, _)) in files.iter().take(places).enumerate() {
        match take_place(&beside[i], path) {
            Ok(was) => were.push(was),
            Err(e) => {
                beside[i..].iter().for_each(|tmp| drop(fs::remove_file(tmp)));
                // The ones that took theirs already back to what they replaced.
                for ((path, _), was) in files.iter().zip(&were).rev() {
                    let _ = match was {
                        Was::Kept => fs::rename(bak_of(path), path),
                        Was::Nothing => fs::remove_file(path),
                    };
                }
                return Err(e);
            }
        }
        *written += 1;
    }
    if places < files.len() {
        return Ok(false);
    }
    for dir in dirs {
        sync_directory(dir);
    }
    Ok(true)
}

/// `data` to `.<name>.<random>.tmp` beside `path`, flushed: that file.
fn write_beside(data: &[u8], path: &Path) -> io::Result<PathBuf> {
    let name = file_name_of(path);
    let dir = path.parent().ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "no folder"))?;
    let tmp = dir.join(format!(".{name}.{}.tmp", random_hex(4)));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut file = options.open(&tmp).map_err(|e| context(&name, "open", e))?;
    if let Err(e) = file.write_all(data).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(&tmp);
        return Err(context(&name, "write", e));
    }
    Ok(tmp)
}

/// What a file replaced.
enum Was {
    Nothing,
    /// It's `<name>.bak` now.
    Kept,
}

/// The file `tmp` renamed over `path`, the one it replaces linked as `<name>.bak` first.
fn take_place(tmp: &Path, path: &Path) -> io::Result<Was> {
    let mut was = Was::Nothing;
    // The version it replaces, kept: a hard link (the file stays where it is throughout), else a copy.
    if path.try_exists()? {
        let bak = bak_of(path);
        let bak_tmp = PathBuf::from(format!("{}.tmp", bak.display()));
        let _ = fs::remove_file(&bak_tmp);
        let backup = fs::hard_link(path, &bak_tmp)
            .or_else(|_| fs::copy(path, &bak_tmp).map(drop))
            .and_then(|()| fs::rename(&bak_tmp, &bak));
        if let Err(e) = backup {
            let _ = fs::remove_file(&bak_tmp);
            let _ = fs::remove_file(tmp);
            return Err(context(&file_name_of(path), "backup", e));
        }
        was = Was::Kept;
    }
    if let Err(e) = fs::rename(tmp, path) {
        let _ = fs::remove_file(tmp);
        return Err(context(&file_name_of(path), "rename", e));
    }
    Ok(was)
}

fn context(name: &str, what: &str, e: io::Error) -> io::Error {
    io::Error::new(e.kind(), format!("{name}: {what}: {e}"))
}

/// The renames made lasting (unix only: Windows can't open a folder as a file to flush it).
pub(crate) fn sync_directory(dir: &Path) {
    #[cfg(unix)]
    if let Ok(d) = fs::File::open(dir) {
        let _ = d.sync_all();
    }
    #[cfg(not(unix))]
    let _ = dir;
}

pub(crate) fn bak_of(path: &Path) -> PathBuf {
    PathBuf::from(format!("{}.bak", path.display()))
}

fn file_name_of(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// A file's JSON object, if it reads and is one.
pub(crate) fn object_at(path: &Path) -> Option<Object> {
    let data = fs::read(path).ok()?;
    match serde_json::from_slice(&data).ok()? {
        Value::Object(o) => Some(o),
        _ => None,
    }
}

/// The names in a folder (none if it can't be read), names that aren't Unicode left out (Margin writes none).
fn list_names(dir: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    entries.filter_map(|e| e.ok()?.file_name().into_string().ok()).collect()
}

fn shown(v: Option<&Value>) -> String {
    v.map_or_else(|| "?".to_string(), Value::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::set::{DataChange, DataItem};
    use crate::data::testing::{same, temp};

    pub(crate) fn test_store(root: &Path) -> DataStore {
        let mut s = DataStore::new(root);
        s.now = Box::new(|| 1000.0); // the tests' times are small: no tombstone is old
        s
    }

    fn space(name: &str) -> Value {
        json!({ "name": name, "emoji": "", "color": "#000", "order": 0 })
    }

    fn change(c: &str, id: &str, at: f64, value: Option<Value>) -> DataChange {
        DataChange::new(c, id, value.map_or_else(|| DataItem::tombstone(at), |v| DataItem::live(at, v)))
    }

    fn set_of(changes: &[DataChange]) -> DataSet {
        let mut set = DataSet::new();
        set.merge(changes);
        set
    }

    fn name_of(store: &mut DataStore, p: &DataProfile, c: &str, id: &str) -> Option<String> {
        store.load(p)?.set.live_values(c).get(id)?.get("name")?.as_str().map(str::to_string)
    }

    #[test]
    fn the_newer_collections_and_the_flat_library() {
        for c in ["favorites", "airTraffic", "splits"] {
            assert_eq!(DataStore::collection_file_name(c), c, "Margin's own: its name on disk");
        }
        assert_eq!(DataStore::collection_file_name("windows"), "x-windows", "the library's own, as the Mac wrote it");
        let dir = temp();
        let root = dir.path().to_path_buf();
        let mut lib = test_store(&root).flat();
        let p = DataProfile::new("app", "library");
        lib.save(&p, Stored::new(set_of(&[change("spaces", "s1", 1.0, Some(space("Home")))]), 0.0), None)
            .expect("saved");
        assert!(
            root.join("set.json").exists() && root.join("items").join("spaces.json").exists(),
            "in the root itself"
        );
        assert!(!root.join("app").exists(), "no browser or profile folders");
        let mut again = test_store(&root).flat();
        assert_eq!(name_of(&mut again, &p, "spaces", "s1").as_deref(), Some("Home"), "read back from the root");
    }

    #[test]
    fn written_in_the_background_in_order() {
        let dir = temp();
        let root = dir.path().to_path_buf();
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        let tx = Mutex::new(tx);
        let mut store = DataStore::background(&root, move || {
            let _ = tx.lock().map(|t| t.send(()));
        });
        store.now = Box::new(|| 1000.0);
        let p = DataProfile::new("safari", "P1");
        let mut tickets = Vec::new();
        for (i, name) in ["One", "Two", "Three"].into_iter().enumerate() {
            let at = 1.0 + i as f64;
            let set = set_of(&[change("spaces", "s1", at, Some(space(name)))]);
            tickets.push(store.submit(&p, Stored::new(set, 0.0), None).expect("handed over"));
            assert_eq!(name_of(&mut store, &p, "spaces", "s1").as_deref(), Some(name), "in memory at once");
        }
        rx.recv_timeout(std::time::Duration::from_secs(10)).expect("woken once a save is written");
        // (Saves that came while one was being written are written together: a wake each written job, not each save.)
        store.wait_for_writes();
        let done = store.take_done();
        assert_eq!(done.iter().map(|d| d.ticket).collect::<Vec<_>>(), tickets, "in order");
        assert!(done.iter().all(|d| d.outcome == Outcome::Saved && d.profile == p));
        assert!(store.take_done().is_empty(), "each once");
        let mut fresh = test_store(&root);
        assert_eq!(name_of(&mut fresh, &p, "spaces", "s1").as_deref(), Some("Three"), "the last one on disk");
        // A failed write: its result says so and the memory is dropped (read again from the files).
        let q = DataProfile::new("safari", "P2");
        fs::create_dir_all(root.join("safari")).expect("made");
        fs::write(root.join("safari").join(DataStore::file_name("P2")), b"a file, not a folder").expect("made");
        store
            .submit(&q, Stored::new(set_of(&[change("spaces", "s1", 1.0, Some(space("X")))]), 0.0), None)
            .expect("handed over");
        store.wait_for_writes();
        let failed = store.take_done();
        assert!(matches!(failed.as_slice(), [Done { outcome: Outcome::Failed(_), .. }]), "{failed:?}");
        assert!(store.take_log().iter().any(|n| n.text.contains("data not saved")));
        assert!(store.load(&q).is_none(), "the memory dropped: nothing on disk");
        // save() waits for its own, whatever else is waiting.
        store
            .submit(&p, Stored::new(set_of(&[change("spaces", "s2", 9.0, Some(space("Four")))]), 0.0), None)
            .expect("handed over");
        let rev = store.save(&p, Stored::new(set_of(&[change("spaces", "s3", 10.0, Some(space("Five")))]), 0.0), None);
        assert!(rev.is_ok());
        assert_eq!(store.take_done().len(), 1, "the other save's result still there for its owner");
        drop(store);
    }

    /// A writer that waits at its wake while the gate is shut (after each save it writes), so the saves handed over
    /// meanwhile wait in the queue.
    fn gated_writer(root: &Path) -> (DataStore, Arc<(Mutex<bool>, Condvar)>) {
        let gate: Arc<(Mutex<bool>, Condvar)> = Arc::new((Mutex::new(true), Condvar::new()));
        let held = Arc::clone(&gate);
        let store = DataStore::background(root, move || {
            let (open, turn) = &*held;
            let mut open = open.lock().unwrap_or_else(|e| e.into_inner());
            while !*open {
                open = turn.wait(open).unwrap_or_else(|e| e.into_inner());
            }
        });
        (store, gate)
    }

    /// The gate opened when it goes (a failed check mustn't leave the store's drop waiting for a writer held shut).
    struct Opens(Arc<(Mutex<bool>, Condvar)>);
    impl Drop for Opens {
        fn drop(&mut self) {
            set_gate(&self.0, true);
        }
    }

    fn set_gate(gate: &(Mutex<bool>, Condvar), open: bool) {
        *gate.0.lock().unwrap_or_else(|e| e.into_inner()) = open;
        gate.1.notify_all();
    }

    /// Until the writer thread has ended (its last wake passed): a gate shut while it's still between a write and its wake
    /// would hold it there with `running` set, and the next save would queue behind a thread that never comes back.
    fn writer_idle(store: &DataStore) {
        let w = store.writer.as_ref().expect("a writer");
        while w.shared.0.lock().unwrap_or_else(|e| e.into_inner()).running {
            std::thread::yield_now();
        }
    }

    fn queued(store: &DataStore) -> Vec<Vec<Ticket>> {
        let w = store.writer.as_ref().expect("a writer");
        let s = w.shared.0.lock().unwrap_or_else(|e| e.into_inner());
        s.queue.iter().map(|j| j.saves.iter().map(|(t, _)| *t).collect()).collect()
    }

    #[test]
    fn saves_waiting_for_the_writer_are_written_together() {
        // A burst of saves while the writer is behind (the library's edits, each its changed collection's whole file):
        // the ones waiting are one job, each file's newest text only, so what waits doesn't grow with the burst; what's
        // on disk after is what one save at a time leaves, and each save's result comes, in order, once it's written.
        let dir = temp();
        let root = dir.path().to_path_buf();
        let (mut store, gate) = gated_writer(&root);
        let _opens = Opens(Arc::clone(&gate));
        store.now = Box::new(|| 1000.0);
        let (p, q) = (DataProfile::new("safari", "P1"), DataProfile::new("safari", "P2"));
        // Both profiles have a set on disk (written one at a time, the gate open).
        store
            .save(&p, Stored::new(set_of(&[change("spaces", "s1", 1.0, Some(space("One")))]), 0.0), None)
            .expect("saved");
        store
            .save(&q, Stored::new(set_of(&[change("spaces", "s9", 1.0, Some(space("Nine")))]), 0.0), None)
            .expect("saved");
        let writes_before = store.writes();
        // (The set-up's writer gone before the gate shuts: under load it can still be at its wake after the last write.)
        writer_idle(&store);
        set_gate(&gate, false);
        let mut set = store.load(&p).cloned().expect("in memory").set;
        let mut tickets = Vec::new();
        for i in 0..21 {
            let at = 2.0 + f64::from(i);
            set.merge(&[change("tabs", "t1", at, Some(json!({ "url": format!("https://{i}.example/") })))]);
            if i == 10 {
                set.merge(&[change("pins", "p1", at, Some(json!({ "url": "https://pin.example/" })))]);
            }
            let changed: BTreeSet<String> =
                if i == 10 { ["tabs", "pins"].map(String::from).into() } else { ["tabs".to_string()].into() };
            tickets
                .push(store.submit(&p, Stored::new(set.clone(), f64::from(i)), Some(&changed)).expect("handed over"));
            if i == 0 {
                // (The writer takes the first and waits at its wake after writing it: the rest queue behind it.)
                while !queued(&store).is_empty() {
                    std::thread::yield_now();
                }
            }
        }
        assert_eq!(queued(&store), [tickets[1..].to_vec()], "the 20 saves waiting are one job");
        {
            let w = store.writer.as_ref().expect("a writer");
            let s = w.shared.0.lock().unwrap_or_else(|e| e.into_inner());
            let job = s.queue.front().expect("one job");
            let names: Vec<String> = job.collections.iter().map(|(path, _)| file_name_of(path)).collect();
            assert_eq!(names, ["tabs.json", "pins.json"], "each file once, in the order first changed");
            assert_eq!(
                (job.first_acked, job.acked),
                (Some(0.0), 20.0),
                "set.json first with the acked from before them"
            );
            assert!(s.pending <= 2, "the first (written, or being written) and one job waiting, not 21: {}", s.pending);
        }
        // Another profile's save after them: a job of its own, behind (the order across profiles kept).
        let theirs = store
            .submit(&q, Stored::new(set_of(&[change("spaces", "s9", 5.0, Some(space("Other")))]), 0.0), None)
            .expect("handed over");
        assert_eq!(queued(&store), [tickets[1..].to_vec(), vec![theirs]]);
        set_gate(&gate, true);
        store.wait_for_writes();
        let done = store.take_done();
        tickets.push(theirs);
        assert_eq!(done.iter().map(|d| d.ticket).collect::<Vec<_>>(), tickets, "each save's result, in order");
        assert!(done.iter().all(|d| d.outcome == Outcome::Saved));
        let revs: Vec<&str> = done[..21].iter().map(|d| d.rev.as_str()).collect();
        assert_eq!(revs.iter().collect::<HashSet<_>>().len(), 21, "each its own rev, as handed out");
        // On disk: the newest of each file, the newest rev and acked; written as 3 + 4 + 3 files, not 21 × 3 + 3.
        let mut fresh = test_store(&root);
        let stored = fresh.load(&p).cloned().expect("on disk");
        assert_eq!((stored.rev.as_str(), stored.acked), (revs[20], 20.0), "the last save's rev and acked");
        assert_eq!(
            stored.set.item("tabs", "t1").and_then(|i| i.value.clone()),
            Some(json!({ "url": "https://20.example/" }))
        );
        assert!(stored.set.item("pins", "p1").is_some() && stored.set.item("spaces", "s1").is_some());
        assert_eq!(name_of(&mut fresh, &q, "spaces", "s9").as_deref(), Some("Other"));
        assert_eq!(
            store.writes() - writes_before,
            3 + 4 + 3,
            "the first save's 3 files, the merged job's 4, the other's 3"
        );
        drop(store);
    }

    #[test]
    fn saves_soon_after_one_another_are_gathered() {
        // (A page's title that never stops changing: 2026-12-28.) The first save is written at once; the ones after it wait
        // for each other as long as the store gathers, here for good, and are one job; waiting for the writes ends it.
        let dir = temp();
        let root = dir.path().to_path_buf();
        let mut store = DataStore::background(&root, || {}).gathering(Duration::from_secs(3600));
        store.now = Box::new(|| 1000.0);
        let p = DataProfile::new("safari", "P1");
        let mut set = set_of(&[change("spaces", "s1", 1.0, Some(space("One")))]);
        store.submit(&p, Stored::new(set.clone(), 0.0), None).expect("handed over");
        let written = |store: &DataStore| {
            let w = store.writer.as_ref().expect("a writer");
            let s = w.shared.0.lock().unwrap_or_else(|e| e.into_inner());
            s.pending == 0
        };
        while !written(&store) {
            std::thread::yield_now(); // (nobody waits for it: written by itself)
        }
        let changed: BTreeSet<String> = ["tabs".to_string()].into();
        let mut tickets = Vec::new();
        for i in 0..20 {
            set.merge(&[change("tabs", "t1", 2.0 + f64::from(i), Some(json!({ "title": i })))]);
            tickets.push(store.submit(&p, Stored::new(set.clone(), 0.0), Some(&changed)).expect("handed over"));
        }
        assert_eq!(queued(&store), [tickets.clone()], "20 titles, one job, not taken yet");
        assert_eq!(store.take_done().len(), 1, "the first alone is written");
        assert_eq!(store.writes(), 2, "its file and set.json");
        store.wait_for_writes();
        assert_eq!(store.take_done().iter().map(|d| d.ticket).collect::<Vec<_>>(), tickets, "each save's result");
        assert_eq!(store.writes(), 2 + 3, "20 saves: set.json, tabs.json once, set.json");
        let mut fresh = test_store(&root);
        let title = fresh.load(&p).and_then(|s| s.set.item("tabs", "t1")).and_then(|i| i.value.clone());
        assert_eq!(title, Some(json!({ "title": 19 })), "the last one on disk");
        // Gathered saves are written as the store goes, too.
        set.merge(&[change("tabs", "t1", 50.0, Some(json!({ "title": "last" })))]);
        store.submit(&p, Stored::new(set, 0.0), Some(&changed)).expect("handed over");
        drop(store);
        let mut fresh = test_store(&root);
        let title = fresh.load(&p).and_then(|s| s.set.item("tabs", "t1")).and_then(|i| i.value.clone());
        assert_eq!(title, Some(json!({ "title": "last" })));
    }

    #[test]
    fn a_test_crash_merges_nothing() {
        // (A test's crash counts files as one save at a time writes them: with it set, nothing is merged.)
        let dir = temp();
        let (mut store, gate) = gated_writer(dir.path());
        let _opens = Opens(Arc::clone(&gate));
        let p = DataProfile::new("safari", "P1");
        store
            .save(&p, Stored::new(set_of(&[change("spaces", "s1", 1.0, Some(space("One")))]), 0.0), None)
            .expect("saved");
        store.crash_after_writes = Some(1000);
        writer_idle(&store);
        set_gate(&gate, false);
        let mut set = store.load(&p).cloned().expect("in memory").set;
        let changed: BTreeSet<String> = ["tabs".to_string()].into();
        for i in 0..3 {
            set.merge(&[change("tabs", "t1", 2.0 + f64::from(i), Some(json!({ "n": i })))]);
            store.submit(&p, Stored::new(set.clone(), 0.0), Some(&changed)).expect("handed over");
            if i == 0 {
                while !queued(&store).is_empty() {
                    std::thread::yield_now();
                }
            }
        }
        assert_eq!(queued(&store).len(), 2, "each its own job");
        set_gate(&gate, true);
        store.wait_for_writes();
        assert_eq!(store.take_done().len(), 3);
    }

    #[test]
    fn a_merged_save_writes_set_json_as_one_save_would() {
        // The first write of set.json (the new rev with the acked from before, so no copy's rev ever names new items)
        // is kept as the saves made one have it: after a first set, none (no set.json till last); after a save that
        // changed no collection (an acked alone), the later save's own first.
        let p = DataProfile::new("safari", "P1");
        let job = |saves: u64, had_set: bool, first: Option<f64>, acked: f64, files: &[&str]| Job {
            saves: vec![(saves, format!("rev{saves}"))],
            profile: p.clone(),
            set_json: PathBuf::from("set.json"),
            dirs: vec![],
            had_set,
            first_acked: first,
            rev: format!("rev{saves}"),
            acked,
            saved_at: 1.0,
            collections: files.iter().map(|f| (PathBuf::from(*f), f.as_bytes().to_vec())).collect(),
            whole: false,
            allowed: None,
        };
        let mut a = job(1, false, None, 1.0, &["tabs.json"]);
        a.merge(job(2, true, Some(1.0), 2.0, &["tabs.json", "pins.json"]));
        assert_eq!(
            (a.first_acked, a.acked, a.rev.as_str(), a.collections.len()),
            (None, 2.0, "rev2", 2),
            "after a first set"
        );
        let mut b = job(1, true, None, 5.0, &[]);
        b.merge(job(2, true, Some(5.0), 6.0, &["tabs.json"]));
        assert_eq!((b.first_acked, b.acked), (Some(5.0), 6.0), "after an acked alone: the later save's first");
        let mut c = job(1, true, Some(3.0), 4.0, &["tabs.json"]);
        c.merge(job(2, true, None, 7.0, &[]));
        assert_eq!(
            (c.first_acked, c.acked, c.saves.len()),
            (Some(3.0), 7.0, 2),
            "an acked alone after: its acked last"
        );
        let manifest: Value = serde_json::from_slice(&c.manifest(c.acked)).expect("json");
        assert_eq!((manifest["rev"].clone(), manifest["acked"].clone()), (json!("rev2"), json!(7)));
    }

    #[test]
    fn names_on_disk() {
        assert_eq!(DataStore::file_name(".."), "%2E%2E");
        assert_eq!(DataStore::file_name("Ab:c.d"), "%41b%3Ac%2Ed");
        assert_eq!(DataStore::file_name("p-1_x"), "p-1_x");
        assert_eq!(DataStore::file_name("P1"), "%501");
        let long = DataStore::file_name(&"é".repeat(100));
        assert!(long.starts_with('~') && long.len() == 65, "a long name: its hash");
        assert!(DataStore::file_name("").starts_with('~'), "an empty name: its hash");
        assert_eq!(DataStore::collection_file_name("themeSettings"), "themeSettings");
        assert_eq!(DataStore::collection_file_name("Spaces"), "x-%53paces");
        assert_eq!(DataStore::collection_file_name("laterThing"), "x-later%54hing");
    }

    #[test]
    fn revisions() {
        assert_ne!(DataStore::next_rev(Some("4-aa")), DataStore::next_rev(Some("4-aa")), "random after the number");
        assert!(DataStore::next_rev(Some("4-aa")).starts_with("5-"));
        assert!(DataStore::next_rev(None).starts_with("1-"));
        assert!(DataStore::next_rev(Some("junk")).starts_with("1-"));
        assert_eq!(DataStore::next_rev(None).len(), 12, "1- and 10 hex");
    }

    #[test]
    fn the_vectors_through_the_files() {
        let root = temp();
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../tests/fixtures/data-merge");
        for entry in fs::read_dir(&dir).expect("vectors") {
            let name = entry.expect("an entry").file_name().into_string().expect("a name");
            if !name.ends_with(".json") {
                continue;
            }
            let v: Value = serde_json::from_slice(&fs::read(dir.join(&name)).expect("a vector")).expect("JSON");
            let got = DataSet::merge_json(v.get("base").filter(|b| !b.is_null()), v.get("changes"));
            let p = DataProfile::new("safari", name.as_str());
            let mut store = DataStore::new(root.path());
            store.now = Box::new(|| 0.0);
            store.save(&p, Stored::new(got, 0.0), None).expect("saved");
            let back = DataStore::new(root.path()).load(&p).map(|s| s.set.to_json());
            assert!(back.is_some_and(|b| same(&b, &v["expected"])), "vector {name} through the files");
        }
    }

    #[test]
    fn files_backups_crashes_formats() {
        let root = temp();
        let root = root.path();
        let p1 = DataProfile::new("safari", "P1");
        let mut store = test_store(root);
        assert!(store.load(&p1).is_none(), "no data set for a profile never linked");
        let mut set = set_of(&[
            change("spaces", "a", 10.0, Some(space("A"))),
            change("pins", "p", 11.0, Some(json!({ "url": "https://p.test/" }))),
            change("pins", "gone", 12.0, None),
        ]);
        assert!(store.save(&p1, Stored::new(set.clone(), 12.0), None).is_ok());
        let dir = store.directory(&p1);
        assert!(
            dir.join("set.json").exists()
                && dir.join("items/spaces.json").exists()
                && dir.join("items/pins.json").exists()
        );
        assert!(dir.starts_with(root.join("safari")), "inside the root");
        assert!(dir.ends_with("safari/%501"));
        let again = test_store(root).load(&p1).cloned().expect("read back");
        assert!(
            same(&again.set.to_json(), &set.to_json()) && again.acked == 12.0,
            "a relaunch: the same set and acked"
        );

        // A change to one collection: the version before kept as its backup, the others left alone.
        let spaces_file = dir.join("items/spaces.json");
        let before = fs::read(&spaces_file).expect("spaces");
        let pins_before = fs::metadata(dir.join("items/pins.json")).and_then(|m| m.modified()).ok();
        set.merge(&[change("spaces", "a", 20.0, Some(space("A2")))]);
        store.save(&p1, Stored::new(set.clone(), 20.0), Some(&BTreeSet::from(["spaces".into()]))).expect("saved");
        assert_eq!(fs::read(bak_of(&spaces_file)).ok(), Some(before), "the version before kept as its backup");
        assert_eq!(fs::metadata(dir.join("items/pins.json")).and_then(|m| m.modified()).ok(), pins_before);
        assert!(!dir.join("items/pins.json.bak").exists(), "and the other collections' files left alone");

        // A file damaged: its backup is read; a temporary file left over is removed.
        fs::write(&spaces_file, "{\"format\":1,\"coll").expect("damaged");
        fs::write(dir.join("items/.spaces.json.1234.tmp"), "half").expect("a temp");
        let mut fresh = test_store(root);
        let recovered = fresh.load(&p1).cloned().expect("read");
        assert_eq!(fresh.recovered(), ["spaces.json"]);
        assert_eq!(recovered.set.live_values("spaces")["a"]["name"], "A", "a damaged file: its backup read instead");
        assert_eq!(fresh.removed_temps(), 1);
        assert!(!dir.join("items/.spaces.json.1234.tmp").exists());
        assert!(
            recovered.set.item("pins", "gone").is_some_and(DataItem::deleted) && recovered.acked == 20.0,
            "the rest as saved"
        );

        // Revisions: new at every save that changes the set, not otherwise; kept in set.json.
        let mut revs = test_store(root);
        let r = revs.load(&p1).cloned().expect("a set");
        let r0 = r.rev.clone();
        revs.save(&p1, r.clone(), Some(&BTreeSet::new())).expect("saved");
        assert_eq!(
            revs.load(&p1).map(|s| s.rev.clone()),
            Some(r0.clone()),
            "a save that changes nothing: the same rev"
        );
        let mut r = r;
        r.set.merge(&[change("folders", "f", 25.0, Some(json!({ "name": "F" })))]);
        let r1 = revs.save(&p1, r, Some(&BTreeSet::from(["folders".into()]))).expect("saved");
        let n = |r: &str| r.split('-').next().and_then(|n| n.parse::<i64>().ok()).unwrap_or(-9);
        assert!(r1 != r0 && n(&r1) == n(&r0) + 1, "a new rev, numbered on");
        assert_eq!(test_store(root).load(&p1).map(|s| s.rev.clone()), Some(r1), "the rev read back from set.json");

        // A crash mid-write: set.json's new rev, one file, the next left as a temporary file.
        test_store(root).save(&p1, recovered, None).expect("the damaged file written whole again");
        let mut crashy = test_store(root);
        let mut base = crashy.load(&p1).cloned().expect("loaded");
        let rev_before = base.rev.clone();
        base.set.merge(&[
            change("pins", "p", 30.0, Some(json!({ "url": "https://p2.test/" }))),
            change("spaces", "a", 30.0, Some(space("A3"))),
        ]);
        base.acked = 30.0;
        crashy.crash_after_writes = Some(2);
        let result = crashy.save(&p1, base, Some(&BTreeSet::from(["pins".into(), "spaces".into()])));
        assert!(matches!(result, Err(SaveError::Crashed)) && crashy.crashed(), "a crash: nothing said after it");
        let mut after = test_store(root);
        let read = after.load(&p1).cloned().expect("read");
        assert_eq!(read.set.live_values("pins")["p"]["url"], "https://p2.test/", "the one written new");
        assert_eq!(read.set.live_values("spaces")["a"]["name"], "A", "the next as it was");
        assert!(after.recovered().is_empty());
        assert!(
            read.acked == 20.0 && read.rev != rev_before && !read.rev.is_empty(),
            "acked as it was, the rev already new"
        );
        assert_eq!(after.removed_temps(), 1, "its temporary file removed");
        let p3 = DataProfile::new("safari", "P3");
        let mut first_crash = test_store(root);
        first_crash.crash_after_writes = Some(1);
        let _ = first_crash.save(&p3, Stored::new(set.clone(), 1.0), None);
        assert!(test_store(root).load(&p3).is_none(), "a crash during a profile's first write: no data set");

        // Tombstones past their time go as it's saved.
        let mut pruner = test_store(root);
        let day = 24.0 * 3600.0 * 1000.0;
        pruner.now = Box::new(move || 100.0 * day);
        let old = set_of(&[change("pins", "ancient", 1.0, None), change("pins", "recent", 99.0 * day, None)]);
        let p4 = DataProfile::new("safari", "P4");
        pruner.save(&p4, Stored::new(old, 0.0), Some(&BTreeSet::new())).expect("saved");
        assert!(pruner.load(&p4).is_some_and(|s| s.set.item("pins", "ancient").is_none()));
        let mut reread = test_store(root);
        let s4 = reread.load(&p4).expect("read");
        assert!(s4.set.item("pins", "recent").is_some() && s4.set.item("pins", "ancient").is_none(), "in the file too");

        // A later format's data is left alone.
        let p5 = DataProfile::new("safari", "P5");
        let mut later = test_store(root);
        later.save(&p5, Stored::new(set.clone(), 1.0), None).expect("saved");
        let manifest = later.directory(&p5).join("set.json");
        let text = r#"{"format":2,"browser":"safari","profile":"P5","acked":1}"#;
        fs::write(&manifest, text).expect("later");
        let mut reader = test_store(root);
        assert!(reader.load(&p5).is_none(), "a later format's set: not read");
        assert!(matches!(reader.save(&p5, Stored::new(set.clone(), 2.0), None), Err(SaveError::LaterFormat)));
        assert_eq!(fs::read_to_string(&manifest).ok().as_deref(), Some(text), "and never written over");
        let mut fresh_reader = test_store(root);
        assert!(
            matches!(fresh_reader.save(&p5, Stored::new(set.clone(), 2.0), None), Err(SaveError::LaterFormat)),
            "found on the save's own read"
        );
        assert_eq!(fs::read_to_string(&manifest).ok().as_deref(), Some(text));

        let odd = DataProfile::new("safari", "..");
        reader.save(&odd, Stored::new(set.clone(), 1.0), None).expect("saved");
        assert!(root.join("safari/%2E%2E/set.json").exists(), "a profile called ..: a folder of its own");
        reader.save(&DataProfile::new("chrome", "P1"), Stored::new(set, 1.0), None).expect("saved");
        let listed: Vec<String> = test_store(root).profiles(None).iter().map(DataProfile::key).collect();
        assert_eq!(listed, ["chrome:P1", "safari:..", "safari:P1", "safari:P4", "safari:P5"]);
        let chrome: Vec<String> = test_store(root).profiles(Some("chrome")).iter().map(DataProfile::key).collect();
        assert_eq!(chrome, ["chrome:P1"], "of one browser");
    }

    #[test]
    fn a_later_collection_file_and_archive() {
        let root = temp();
        let p = DataProfile::new("chrome", "p-1");
        let mut store = test_store(root.path());
        let set = set_of(&[change("Later", "x", 1.0, Some(json!(1))), change("spaces", "a", 1.0, Some(space("A")))]);
        store.save(&p, Stored::new(set, 0.0), None).expect("saved");
        let dir = store.directory(&p);
        assert!(dir.join("items/x-%4Cater.json").exists(), "another collection after x-");
        assert_eq!(
            test_store(root.path()).load(&p).map(|s| s.set.collections()),
            Some(vec!["Later".into(), "spaces".into()])
        );
        assert_eq!(name_of(&mut store, &p, "spaces", "a").as_deref(), Some("A"));
        let to = store.archive(&p).expect("put away");
        assert!(to.starts_with(root.path().join("chrome/.archived")) && to.join("set.json").exists() && !dir.exists());
        assert!(store.profiles(None).is_empty() && store.load(&p).is_none(), "out of the profiles");
        assert!(store.archive(&p).is_none(), "nothing to put away");
    }

    #[test]
    fn a_save_that_fails_changes_no_file() {
        let root = temp();
        let p = DataProfile::new("safari", "P");
        let mut store = test_store(root.path());
        let first = set_of(&[change("pins", "p", 1.0, Some(json!(1))), change("spaces", "a", 1.0, Some(space("A")))]);
        store.save(&p, Stored::new(first.clone(), 0.0), None).expect("saved");
        let items = store.directory(&p).join("items");
        let mut more = first;
        more.merge(&[
            change("folders", "f", 2.0, Some(json!(1))),
            change("pins", "q", 2.0, Some(json!(2))),
            change("spaces", "b", 2.0, Some(space("B"))),
        ]);
        let all = BTreeSet::from(["folders".into(), "pins".into(), "spaces".into()]);
        // The spaces' file can't take its place: a folder is in it.
        let at = items.join("spaces.json");
        let own = fs::read(&at).expect("read");
        fs::remove_file(&at).expect("moved away");
        fs::create_dir_all(at.join("x")).expect("in its place");
        let result = store.save(&p, Stored::new(more.clone(), 0.0), Some(&all));
        fs::remove_dir_all(&at).expect("gone again");
        fs::write(&at, own).expect("as it was");
        assert!(matches!(result, Err(SaveError::Io(_))), "it says so");
        let mut after = test_store(root.path());
        let read = after.load(&p).expect("read").set.clone();
        assert_eq!(read.live_values("pins").len(), 1, "what took its place already is back");
        assert_eq!(read.live_values("spaces").len(), 1);
        assert!(read.live_values("folders").is_empty(), "a file that wasn't there isn't there");
        assert_eq!(after.removed_temps(), 0, "nothing left lying");
        assert_eq!(store.load(&p).map(|s| s.set.live_values("pins").len()), Some(1), "nor in memory");
        store.save(&p, Stored::new(more, 0.0), Some(&all)).expect("saved now");
        assert_eq!(test_store(root.path()).load(&p).map(|s| s.set.live_values("folders").len()), Some(1));
    }

    #[test]
    fn a_stop_outside_the_import_leaves_the_library_and_no_spare_copies() {
        let root = temp();
        let p = DataProfile::new("app", "library");
        let home = Stored::new(set_of(&[change("spaces", "s", 1.0, Some(space("Home")))]), 0.0);
        test_store(root.path()).flat().save(&p, home, None).unwrap();
        let stage = root.path().join(".import-stage");
        fs::create_dir(&stage).unwrap();
        fs::write(stage.join("set.json"), b"old").unwrap();
        let mut next = test_store(root.path()).flat();
        assert_eq!(name_of(&mut next, &p, "spaces", "s").as_deref(), Some("Home"));
        assert!(!stage.exists());
    }

    #[test]
    fn an_incomplete_recovery_blocks_writes_until_the_library_can_be_restored() {
        let root = temp();
        let p = DataProfile::new("app", "library");
        let home = Stored::new(set_of(&[change("spaces", "s", 1.0, Some(space("Home")))]), 0.0);
        test_store(root.path()).flat().save(&p, home.clone(), None).unwrap();
        let rollback = root.path().join(".import-rollback");
        fs::create_dir(&rollback).unwrap();
        fs::rename(root.path().join("set.json"), rollback.join("set.json")).unwrap();
        let mut stuck = test_store(root.path()).flat();
        assert!(matches!(stuck.save(&p, home, None), Err(SaveError::Io(_))));
        assert!(!root.path().join("set.json").exists());
        assert!(rollback.join("set.json").is_file());
        fs::create_dir(rollback.join("items")).unwrap();
        let mut next = test_store(root.path()).flat();
        assert_eq!(name_of(&mut next, &p, "spaces", "s").as_deref(), Some("Home"));
        assert!(!rollback.exists());
    }

    #[test]
    fn a_missing_backup_cannot_leave_half_a_save() {
        let root = temp();
        let dir = root.path();
        let first = dir.join("first.json");
        let second = dir.join("second.json");
        fs::write(&first, b"before").unwrap();
        fs::create_dir(bak_of(&first)).unwrap();
        fs::create_dir(&second).unwrap();
        let files = [(first.clone(), b"after".to_vec()), (second, Vec::new())];
        assert!(write_all(&files, &[dir], None, &mut 0).is_err());
        assert_eq!(fs::read(&first).unwrap(), b"before");
        assert!(!list_names(dir).iter().any(|name| name.ends_with(".tmp")));
    }

    #[test]
    fn writes_atomically() {
        let root = temp();
        let path = root.path().join("a/b/file.json");
        write_atomically(b"one", &path).expect("written");
        assert!(!bak_of(&path).exists(), "no backup for a first write");
        write_atomically(b"two", &path).expect("written");
        assert_eq!(fs::read(&path).ok().as_deref(), Some(&b"two"[..]));
        assert_eq!(fs::read(bak_of(&path)).ok().as_deref(), Some(&b"one"[..]), "the one it replaced kept");
        let names = list_names(path.parent().expect("a folder"));
        assert!(names.iter().all(|n| !n.ends_with(".tmp")), "no temporary file left: {names:?}");
        assert!(write_atomically(b"x", Path::new("")).is_err());
    }
}
