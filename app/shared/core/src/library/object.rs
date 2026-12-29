//! The library object (docs/CORE-REFACTOR.md step 4 part 7): Library.swift's `Library` (L:89-286) over the store
//! (`LibraryStore`, data/library.rs) with the rules in the core. One per app; Windows uses it directly, the Mac through
//! margin-ffi's `margin_library_*`.
//!
//! - **Its state** is read from the store's set once per revision (`stateOf`, kept with the snapshot's text): a
//!   perform works on that state, a snapshot is the kept text. Only the object writes the set, so its own count of
//!   saves is the revision.
//! - **A perform** (L:205-227): the env asked of the host (`now` and the ids: Swift's `now` and `randomIds`), the
//!   action run, its changes timed at the host's `now` (asked again, as L:233), merged and stored, the host told the
//!   collections that changed (Swift's observers, in their order), the requests kept (the last 100) and each given to
//!   the sink (the session) at the point L:225 gave them to the delegate. With no sink the caller hands them on.
//! - **Re-entrant** as the session is: every entry takes `&self`, the state is in `Cell`/`RefCell`, and no borrow is
//!   held across a call out (the host's env, its clock, its observers, the sink), because a call out comes back in: an
//!   observer is Margin's window redrawing (a snapshot), a request handled by the session reads the library.
//! - **The import** once (L:249-276, [`Library::import_once`]): the sets and the person's order read by the caller
//!   ([`super::import::sources`]), the import's changes stored, its line said.
//! - [`call`]: library.js's entry (LT:939-952, `marginLibrary.call(name, argsJSON)`) over values given whole, the same
//!   functions with the same answers: the shared vectors run through it (with the platform's sorter in margin-ffi's
//!   tests).

use std::cell::{Cell, RefCell};
use std::collections::{BTreeSet, HashSet, VecDeque};
use std::io;
use std::rc::{Rc, Weak};

use serde_json::{Map, Value};

use super::actions::undo::{self, Undo};
use super::actions::{self, ACTION_NAMES, Env, Outcome, Request};
#[path = "easels.rs"]
mod easels;

use super::changes;
use super::history::{self, HistoryStore, Seen};
use super::import::{self, Counts, ImportSet};
use super::js::{self, LocaleCompare};
use super::learned::LearnedStore;
use super::model::spaces;
use super::snapshot::{self, Parts};
use super::state::{self, LibState};
use super::values::{self, Change};
use crate::data::Note;
use crate::data::backgrounds::BackgroundStore;
use crate::data::library::{Applied, LibraryStore, key};
use crate::data::store::SaveError;
use crate::data::themes::BUILTINS;
use crate::session::app_settings::{MADE_THEMES, THEME_SETTINGS};

/// What the cleanup of spaces' pictures did ([`Library::prune_pictures`]).
#[derive(Clone, Debug, PartialEq)]
pub enum PicturesPruned {
    /// The files no space names removed (how many).
    Removed(usize),
    /// Nothing removed: the library can't say which pictures its spaces name (why, for the log).
    LeftAlone(&'static str),
}

/// The requests kept (L:93 `requestsKept`).
pub const REQUESTS_KEPT: usize = 100;

/// What the library asks of the app around an edit (Library.swift's `now`, `randomIds` and `observe`).
pub trait LibraryHost {
    /// An action's env: the time (ms) and the ids to use first (L:206: `now()` and 4 random letters; a test's own).
    fn env(&self) -> Env;
    /// The time (ms) an edit's changes are stored at (L:233's second read of `now`).
    fn now(&self) -> f64;
    /// The collections an edit changed, once they're stored (L:238: every observer, in their order). Free to call back
    /// in.
    fn changed(&self, collections: &BTreeSet<String>);
}

/// Who handles the library's requests (the session: HostedSession's `library(_:wants:)`, the session's
/// `library_request`), given each one inside the perform that made it. Free to call back in.
pub trait RequestSink {
    fn request(&self, request: &Request);
    /// The collections an edit changed, once they're stored (after the host's observers, `LibraryHost::changed`). Free
    /// to call back in. (The session: a split or a page gone may leave a pane window needed by nothing.)
    fn changed(&self, _collections: &BTreeSet<String>) {}
}

/// A perform's outcome as Library.swift's `LibraryOutcome` has it: the rules' (`ok`, `result`, `error`, the changes,
/// the requests) and the collections the store changed.
#[derive(Clone, Debug, PartialEq)]
pub struct Performed {
    pub outcome: Outcome,
    pub changed: BTreeSet<String>,
}

impl Performed {
    /// `{ ok, result, error?, changed, requests }` (the facade's).
    pub fn to_json(&self) -> Value {
        let mut o = Map::new();
        o.insert("ok".into(), Value::Bool(self.outcome.ok));
        o.insert("result".into(), self.outcome.result.clone());
        if let Some(e) = &self.outcome.error {
            o.insert("error".into(), Value::String(e.clone()));
        }
        o.insert("changed".into(), Value::Array(self.changed.iter().map(|c| Value::String(c.clone())).collect()));
        o.insert("requests".into(), Value::Array(self.outcome.requests.iter().cloned().map(Value::Object).collect()));
        Value::Object(o)
    }
}

/// The state read at a revision of the set, and what's made of it once (part 6's `Cached`).
struct Cached {
    rev: u64,
    state: Rc<LibState>,
    imported: bool,
    snapshot: Option<Rc<Parts>>,
    /// The state's `picks` and `splitLimits` (picks.rs `text`).
    picks: Option<Rc<str>>,
}

pub struct Library {
    store: RefCell<LibraryStore>,
    host: Box<dyn LibraryHost>,
    compare: Box<dyn LocaleCompare>,
    sink: RefCell<Option<Weak<dyn RequestSink>>>,
    /// The object's saves of the set (only it writes it): the cache's key.
    rev: Cell<u64>,
    cached: RefCell<Option<Cached>>,
    requests: RefCell<VecDeque<Request>>,
    log: RefCell<Vec<Note>>,
    /// What the command bar learned (learned.rs): beside the library's files, never in its set.
    learned: RefCell<LearnedStore>,
    /// Margin's own browsing history (history.rs): beside the library's files, never in its set.
    history: RefCell<HistoryStore>,
    /// The person's last changes, each to be undone (actions/undo.rs): while Margin runs, never written.
    undo: RefCell<Undo>,
    /// The themes people added that Margin has ([`Library::set_themes`]); `None`: not said yet.
    themes: RefCell<Option<Rc<BTreeSet<Rc<str>>>>>,
    press: RefCell<Option<Box<crate::chat::turn::pressed::Press>>>,
}

/// A row picked in the command bar (`{ query, key }`): learned (learned.rs). Margin.app's own: not one of the library's
/// rules (library.ts has none), never in its set.
pub const LEARN_PICK: &str = "palettePicked";
/// Settings' "Clear what the command bar learned".
pub const LEARN_FORGET: &str = "paletteForget";
/// The collection name the observers are told for either (Margin's windows draw again).
pub const LEARNED: &str = "learned";
/// A page load or title in a tab Margin hosts (`{ url, title, item?, space?, load }`), the session's only
/// (session/visits.rs: its rules met; a page's request of this name is refused there): recorded (history.rs). No
/// observer told: nothing a window draws changed.
pub const HISTORY_VISIT: &str = "historyVisit";
/// The command bar's search of the history (`{ query }`): `{ query, rows: [{ url, title, key, visits, last,
/// searchPage }] }`, the best [`history::ANSWER`], the pages the bar already offers (its tabs, pins, favourites and
/// archived pages) left out.
pub const HISTORY_SEARCH: &str = "history.search";
/// A history row's ✕ ("Delete Suggestion", `{ url }`): every visit of that page removed. `{ removed }`.
pub const HISTORY_DELETE: &str = "historyDelete";
/// Settings' "Clear History…" (`{ range: "hour" | "today" | "all", since? }`: "today" since the page's local midnight,
/// `since`, within the last 25 hours): the visits since then removed. `{ removed }`.
pub const HISTORY_CLEAR: &str = "historyClear";
/// A hosted page's site icon as its copy fetched it (`{ origin, data, href }`), the session's only (route.rs
/// `site_icon`: from a window Margin hosts; a page's request of this name is refused there): taken into `siteIcons` by
/// session/app_settings.rs `merge_icons` (sniffed, newer than the one kept, within the budget), stamped now. The
/// observers told `siteIcons` when it was taken (the windows draw it). `true`: taken.
pub const SITE_ICON: &str = "siteIconSeen";
/// A copy's set as it answered the session's `importSet` (`{ browser, profile, values }`), the session's only
/// (session/copy_set.rs; a page's request of this name is refused): imported on its own ([`Library::import_set`]).
/// Its counts, or null: imported already, or not a set.
pub const COPY_SET: &str = "copySetImport";
/// A copy linked as `browser` whose set was imported under another browser's name (`{ browser, profile }`), the session's
/// only as [`COPY_SET`]: what the library has of it is that browser's from now on ([`Library::copy_browser`]).
pub const COPY_BROWSER: &str = "copyBrowserIs";

impl Library {
    /// The library over its store (`LibraryStore` over a flat `DataStore`), the host's env and observers, and the
    /// system's sorter for `localeCompare` (the Mac's libicucore, Windows' icu.dll).
    pub fn new(mut store: LibraryStore, host: Box<dyn LibraryHost>, compare: Box<dyn LocaleCompare>) -> Library {
        let learned = LearnedStore::beside(store.store_mut().root());
        let history = HistoryStore::beside(store.store_mut().root());
        Library {
            learned: RefCell::new(learned),
            history: RefCell::new(history),
            undo: RefCell::new(Undo::default()),
            themes: RefCell::new(None),
            press: RefCell::new(None),
            store: RefCell::new(store),
            host,
            compare,
            sink: RefCell::new(None),
            rev: Cell::new(0),
            cached: RefCell::new(None),
            requests: RefCell::new(VecDeque::new()),
            log: RefCell::new(Vec::new()),
        }
    }

    /// Called before importing old profiles or seeding a first space.
    pub fn readable(&self) -> bool {
        self.store.borrow_mut().store_mut().readable_library(&key())
    }

    pub fn different_format(&self) -> bool {
        self.store.borrow_mut().store_mut().different_format(&key())
    }

    /// Who handles the requests from now on (the session), held weakly: it holds the library.
    pub fn set_sink(&self, sink: Option<Weak<dyn RequestSink>>) {
        *self.sink.borrow_mut() = sink;
    }

    /// The themes people added that Margin has now, the app's to say as it starts and at each change of them: a space (or
    /// the profile) that names another isn't in it, and what it's drawn with is its theme (`LibState::theme_of`).
    /// One that's back, or gone, is another theme for the spaces that name it. (Said the first time: they are as they were.)
    pub fn set_themes<'a>(&self, ids: impl IntoIterator<Item = &'a str>) {
        let themes: Rc<BTreeSet<Rc<str>>> = Rc::new(ids.into_iter().map(Rc::from).collect());
        if self.themes.borrow().as_ref() == Some(&themes) {
            return;
        }
        // At launch the first read already uses this list. Only a later change needs a before and an after.
        let before = self.themes.borrow().is_some().then(|| self.state());
        *self.themes.borrow_mut() = Some(themes.clone());
        *self.cached.borrow_mut() = None;
        let Some(before) = before else { return };
        self.commit(&values::diff(&before, &spaces::set_added(&before, themes)));
    }

    pub fn compare(&self) -> &dyn LocaleCompare {
        &*self.compare
    }

    // ---- reading ----

    /// Only the explicit local Brief action reads visit summaries. The tab preview stays separate.
    pub fn local_brief(&self, window: i64, at: f64, request: &Value) -> Value {
        crate::brief::local::digest(&self.state(), &mut self.history.borrow_mut(), window, at, request)
    }

    /// The state at the set's revision now (read once per revision).
    pub fn state(&self) -> Rc<LibState> {
        self.cached(|c| c.state.clone())
    }

    fn cached<T>(&self, f: impl FnOnce(&mut Cached) -> T) -> T {
        let rev = self.rev.get();
        let mut cached = self.cached.borrow_mut();
        if cached.as_ref().is_none_or(|c| c.rev != rev) {
            let mut store = self.store.borrow_mut();
            let (mut state, imported) = match store.store_mut().load(&key()) {
                Some(stored) => (state::state_of(&stored.set, &*self.compare), state::is_imported(&stored.set)),
                None => (state::state_of(&Map::new(), &*self.compare), false),
            };
            state.added = self.themes.borrow().clone();
            *cached = Some(Cached { rev, state: Rc::new(state), imported, snapshot: None, picks: None });
        }
        f(cached.as_mut().expect("just made"))
    }

    /// What the UI draws (LT:839 `snapshot`, L:142), as its text with its places for a window's state: made once per
    /// revision.
    pub fn snapshot(&self) -> Rc<Parts> {
        self.cached(|c| c.snapshot.get_or_insert_with(|| Rc::new(Parts::of(&c.state, c.imported))).clone())
    }

    /// What a Margin window draws (step 4 part 6): the kept snapshot with the session's open items as tabs (`open`,
    /// the session's `live_plan`, asked with [`Library::keeps`]), the items the actions would pick and the split's
    /// limits (picks.rs `text`: the page draws a click with them ahead of its answer), the command bar's commands for
    /// that window (commands.rs `text`), then the profile's settings and icons (`tail`), as [`Parts::state_text`]
    /// writes it. The session's own is
    /// [`crate::session::Session::state_text`].
    pub fn state_text(&self, open: Option<(i64, &[crate::session::LiveRow])>, tail: &str) -> String {
        self.state_text_for(open, tail, super::commands::Platform::default())
    }

    /// [`Library::state_text`] on a platform that can't open another Margin window, or whose window can be in full screen
    /// (commands.rs `Platform`: New Window greyed, Full Page called Full Screen).
    pub fn state_text_for(
        &self,
        open: Option<(i64, &[crate::session::LiveRow])>,
        tail: &str,
        platform: super::commands::Platform,
    ) -> String {
        let compare = &*self.compare;
        let (state, parts, picks) = self.cached(|c| {
            let parts = c.snapshot.get_or_insert_with(|| Rc::new(Parts::of(&c.state, c.imported))).clone();
            let picks = c.picks.get_or_insert_with(|| Rc::from(super::picks::text(&c.state, compare))).clone();
            (c.state.clone(), parts, picks)
        });
        // (The command bar's commands for the window drawn: its space, the item in front, its rows' sound.)
        let rows: Vec<(&crate::session::LiveRow, &super::state::Item)> = open
            .map(|(_, rows)| rows.iter().filter_map(|r| state.kept.get(&r.item).map(|k| (r, &**k))).collect())
            .unwrap_or_default();
        let commands = super::commands::text_for(&state, open.map(|(w, _)| w), &rows, platform);
        // (What the command bar learned, for the page's ranking, its weights at the clock's now: only when there's
        // something. The clock, not the host's: a draw calls nothing out.)
        let learned = self.learned.borrow_mut().text(crate::time::now_ms());
        let undo = self.undo.borrow().text();
        let mut after = String::with_capacity(picks.len() + commands.len() + 2 + tail.len());
        after.push_str(&picks);
        after.push(',');
        after.push_str(&commands);
        let add_ons = super::add_ons::list(self);
        if !add_ons.is_empty() {
            after.push_str(",\"addOns\":");
            after.push_str(&Value::Array(add_ons).to_string());
        }
        if let Some(l) = learned {
            after.push(',');
            after.push_str(&l);
        }
        if let Some(u) = undo {
            after.push(',');
            after.push_str(&u);
        }
        if !tail.is_empty() {
            after.push(',');
            after.push_str(tail);
        }
        parts.state_text(&state, open, &after)
    }

    /// Whether the snapshot keeps an item as a tab in a space (the session's `live_plan` asks it of each open item).
    pub fn keeps(&self, item: &str) -> bool {
        self.cached(|c| c.state.kept.contains_key(item))
    }

    /// The theme of the space a Margin window shows (MarginWindowController `spaceTheme` until step 4's commit 7): its
    /// space's (`activeSpaceByWindow`), else the first space's (a window with none of its own, or one gone, shows the
    /// first: state/model.ts activeSpaceId); None: no spaces, or that space has no theme of its own (the profile's).
    pub fn space_theme(&self, window: i64) -> Option<Rc<str>> {
        self.cached(|c| {
            let s = &c.state;
            let id = s.windows.get(&window.to_string());
            let space = s.spaces.iter().find(|sp| Some(&sp.id) == id).or_else(|| s.spaces.first())?;
            space.theme.clone()
        })
    }

    /// The appearance of the space a Margin window shows (M2.9 step 3: its web view's, MarginWindowController), the
    /// space as [`Self::space_theme`] finds it: its background's when that's `light` or `dark`; else the one its theme
    /// was given in the theme store ([`Self::theme_scheme`]); None (the system's): no spaces, or neither says one.
    pub fn space_appearance(&self, window: i64) -> Option<&'static str> {
        let (own, theme) = self.cached(|c| {
            let s = &c.state;
            let id = s.windows.get(&window.to_string());
            let space = s.spaces.iter().find(|sp| Some(&sp.id) == id).or_else(|| s.spaces.first())?;
            let own = space.background.as_ref().map(|b| b.appearance).filter(|a| *a == "light" || *a == "dark");
            Some((own, s.theme_of(space)))
        })?;
        own.or_else(|| self.theme_scheme(&theme))
    }

    /// The theme `id` is drawn with (app/shared/ui/theme-names.ts): for one made here, the built-in one it was made of
    /// (Arcadia, if that one isn't built in any more); any other is drawn as itself. What's kept for a theme (its
    /// settings, its sidebar's side) is always under `id`.
    pub fn base_of(&self, id: &str) -> String {
        let Some(made) = id.starts_with("made-").then(|| self.item(MADE_THEMES, id)).flatten() else {
            return id.into();
        };
        let base = made.get("base").and_then(Value::as_str).filter(|b| BUILTINS.contains(b));
        base.unwrap_or(BUILTINS[0]).into()
    }

    /// A theme's own light or dark (its settings' `marginScheme`, app/shared/ui/theme-options.ts).
    /// Only one drawn with a built-in theme has one.
    fn theme_scheme(&self, id: &str) -> Option<&'static str> {
        let themes = self.live(THEME_SETTINGS);
        if themes.is_empty() {
            return None;
        }
        let own = themes.get(id).filter(|_| BUILTINS.contains(&self.base_of(id).as_str()))?;
        match own.get("marginScheme")?.as_str()? {
            "light" => Some("light"),
            "dark" => Some("dark"),
            _ => None,
        }
    }

    /// The cleanup of spaces' pictures as Margin opens (M2.9 step 7, docs/SPACE-BACKGROUNDS.md §7: not as a space
    /// changes, so Edit Theme Color's ⌘Z and Escape can bring one back while Margin runs): each file in `pictures` no
    /// space names, in its theme or in one it has left, removed; a space's picture read as the state reads its
    /// background (`background_of`: an id that isn't one names nothing). Only when the library can say which they are: its set loaded (not a later format's,
    /// left alone; not none yet) and its spaces read (their file and its backup not both unreadable). Otherwise
    /// nothing goes: a picture kept for nothing costs a file, one removed while a space still names it is lost.
    pub fn prune_pictures(&self, pictures: &BackgroundStore) -> io::Result<PicturesPruned> {
        let read = {
            let mut store = self.store.borrow_mut();
            match store.store_mut().load(&key()) {
                None => Err("the library's data isn't read (none yet, or a later format's)"),
                Some(stored) if !stored.set.collections().iter().any(|c| c == "spaces") => {
                    Err("the library's spaces aren't read")
                }
                Some(_) => Ok(()),
            }
        };
        if let Err(why) = read {
            return Ok(PicturesPruned::LeftAlone(why));
        }
        let named: HashSet<String> = self
            .state()
            .spaces
            .iter()
            .flat_map(|s| std::iter::once(&s.background).chain(s.looks.iter().map(|l| &l.background)))
            .filter_map(|b| b.as_ref()?.image.as_ref().map(|i| i.id.to_string()))
            .collect();
        pictures.prune(&named).map(PicturesPruned::Removed)
    }

    /// The import ran (L:126 `isImported`: `imports.done` is there).
    pub fn is_imported(&self) -> bool {
        self.cached(|c| c.imported)
    }

    /// One live item's value by its id (the session's reads: a lookup, never a collection built).
    pub fn item(&self, collection: &str, id: &str) -> Option<Value> {
        self.store.borrow_mut().item(collection, id)
    }

    /// When this item was last changed (ms), live or deleted (its tombstone kept); None: the set never had it.
    pub fn item_time(&self, collection: &str, id: &str) -> Option<f64> {
        self.store.borrow_mut().item_time(collection, id)
    }

    /// A collection's live values (`{ id: value }`).
    pub fn live(&self, collection: &str) -> Map<String, Value> {
        self.store.borrow_mut().live(collection)
    }

    /// Every collection's live values (`{ collection: { id: value } }`).
    pub fn values(&self) -> Map<String, Value> {
        self.store.borrow_mut().values()
    }

    /// The requests made, oldest first (the last 100).
    pub fn requests(&self) -> Vec<Request> {
        self.requests.borrow().iter().cloned().collect()
    }

    /// The actions [`Library::perform`] takes (LT:810).
    pub fn actions() -> &'static [&'static str] {
        &ACTION_NAMES
    }

    /// The store's lines and the library's own since the last call.
    pub fn take_log(&self) -> Vec<Note> {
        let mut log = std::mem::take(&mut *self.log.borrow_mut());
        log.extend(self.history.borrow_mut().take_log().into_iter().map(Note::note));
        log.extend(self.store.borrow_mut().take_log());
        log
    }

    /// The saves written since (the writer's wake): what the log says (a failed one).
    pub fn written(&self) -> Vec<Note> {
        self.store.borrow_mut().written()
    }

    /// Every save on disk now (`LibraryStore::flush`).
    pub fn flush(&self) {
        self.store.borrow().flush();
    }

    /// The set's revision as the store writes it (`rev`), None: never stored.
    pub fn stored_rev(&self) -> Option<String> {
        self.store.borrow_mut().store_mut().load(&key()).map(|s| s.rev.clone())
    }

    // ---- editing ----

    /// One action with its payload (L:205 `perform`): the rules on the state now, the changes stored, the observers
    /// told, then the requests kept and given to the sink, each in turn. A failure changes nothing and asks nothing.
    pub fn perform(&self, action: &str, payload: &Value) -> Performed {
        if matches!(action, "addOn.run" | "addOn.next") {
            let now = self.host.now();
            let result = crate::chat::turn::pressed::pressed(&mut self.press.borrow_mut(), self, action, payload, now);
            return Performed {
                outcome: Outcome { ok: true, result, error: None, changes: vec![], requests: vec![] },
                changed: BTreeSet::new(),
            };
        }
        if action == LEARN_PICK || action == LEARN_FORGET {
            return self.learn(action, payload);
        }
        if matches!(action, HISTORY_VISIT | HISTORY_SEARCH | HISTORY_DELETE | HISTORY_CLEAR | "history.activity") {
            return self.history(action, payload);
        }
        if matches!(action, "easel.list" | "easel.read" | "easel.save" | "easel.delete") {
            return self.easel(action, payload);
        }
        if action == SITE_ICON {
            return self.site_icon(payload);
        }
        if action == COPY_SET || action == COPY_BROWSER {
            let result = if action == COPY_SET {
                ImportSet::from_json(payload).and_then(|set| self.import_set(&set)).map(|c| c.to_json())
            } else {
                let said = |key: &str| payload.get(key).and_then(Value::as_str).unwrap_or_default();
                self.copy_browser(said("browser"), said("profile")).map(Value::from)
            };
            return Performed {
                outcome: actions::Outcome {
                    ok: true,
                    result: result.unwrap_or(Value::Null),
                    error: None,
                    changes: Vec::new(),
                    requests: Vec::new(),
                },
                changed: BTreeSet::new(),
            };
        }
        if changes::NAMES.contains(&action) {
            return self.theme(action, payload);
        }
        if action == undo::UNDO {
            return self.undo(payload);
        }
        let state = self.state();
        let env = self.host.env();
        let at = env.now;
        let outcome = match action {
            "addOn.save" | "addOn.remove" | "addOn.read" | "addOn.choices" => {
                super::add_ons::perform(self, action, payload, at)
            }
            "archive.noticed" => actions::Outcome {
                ok: true,
                result: Value::Null,
                error: None,
                changes: vec![Change::Set {
                    collection: "imports",
                    id: "archiveNoticed".into(),
                    value: Value::Bool(true),
                }],
                requests: Vec::new(),
            },
            "browser.move" | "browser.replace" => {
                actions::move_saved(&state, payload, action == "browser.replace", self.item("imports", "webPages"))
            }
            "browser.remember" | "browser.choose" => {
                actions::choose_browser(&state, payload, action == "browser.remember", self.item("imports", "webPages"))
            }
            "createSpace" | "renameSpace" | "setSpaceProfile"
                if payload.is_object()
                    && (payload.get("ownBrowser") == Some(&Value::Bool(false))
                        || action == "createSpace"
                            && payload.get("browser").is_none()
                            && payload.get("profile").is_none()) =>
            {
                let mut request = payload.clone();
                if let Some(choice) = self.item("imports", "webPages") {
                    request["browser"] = choice["browser"].clone();
                    request["profile"] = choice["profile"].clone();
                }
                actions::perform(&state, action, &request, env, &*self.compare)
            }
            _ => actions::perform(&state, action, payload, env, &*self.compare),
        };
        if outcome.ok {
            let before = |c: &str, id: &str| self.item(c, id);
            self.undo.borrow_mut().keep(&state, (action, payload), &outcome, &before, at, &*self.compare);
        }
        drop(state);
        self.carry_out(outcome)
    }

    /// The person's last change undone (actions/undo.rs), on the library as it is now.
    fn undo(&self, payload: &Value) -> Performed {
        let state = self.state();
        let values = self.values();
        let now = self.host.now();
        // (Nothing in it calls out: the undo is held.)
        let own = |own: &Value| changes::own_back(self, own, now);
        let outcome = self.undo.borrow_mut().perform(&state, &values, payload, now, &*self.compare, &own);
        drop(state);
        self.carry_out(outcome)
    }

    /// A change that isn't one of the rules' (a theme's, a setting's: changes.rs) kept for Margin's undo: `own` is what
    /// `changes::own_back` takes it back with, the window as the payload names it.
    pub(crate) fn keep_undo(&self, own: Value, words: &str, payload: &Value, at: f64) {
        self.undo.borrow_mut().keep_own(own, words, payload.get("windowId"), at);
    }

    /// The host's now.
    pub(super) fn clock(&self) -> f64 {
        self.host.now()
    }

    /// Whether the space a window shows has a background of its own: it lies over its theme's.
    pub(super) fn has_background(&self, window: i64) -> bool {
        let s = self.state();
        let id = s.windows.get(&window.to_string());
        s.spaces
            .iter()
            .find(|sp| Some(&sp.id) == id)
            .or_else(|| s.spaces.first())
            .is_some_and(|sp| sp.background.is_some())
    }

    /// An action's outcome: its changes stored, the observers told, then its requests kept and given to the sink. A
    /// failure changes nothing and asks nothing.
    pub(super) fn carry_out(&self, outcome: Outcome) -> Performed {
        if !outcome.ok {
            return Performed { outcome, changed: BTreeSet::new() };
        }
        let changed = self.commit(&outcome.changes);
        {
            let mut kept = self.requests.borrow_mut();
            for r in &outcome.requests {
                kept.push_back(r.clone());
            }
            while kept.len() > REQUESTS_KEPT {
                kept.pop_front();
            }
        }
        let sink = self.sink.borrow().as_ref().and_then(Weak::upgrade);
        if let Some(sink) = sink {
            for r in &outcome.requests {
                sink.request(r);
            }
        }
        Performed { outcome, changed }
    }

    /// The command bar's pick learned, or everything it learned forgotten (learned.rs): its file written, the log told
    /// counts only, the observers told `learned` (Margin's windows draw the state again, with it). No change to the set.
    fn learn(&self, action: &str, payload: &Value) -> Performed {
        let done = if action == LEARN_FORGET {
            Ok(self.learned.borrow_mut().clear())
        } else {
            let query = payload.get("query").and_then(Value::as_str).unwrap_or("");
            let key = payload.get("key").and_then(Value::as_str).unwrap_or("");
            self.learned.borrow_mut().pick(query, key, self.host.now())
        };
        match done {
            Ok(line) => {
                self.log.borrow_mut().push(Note::note(line));
                let changed: BTreeSet<String> = std::iter::once(LEARNED.to_string()).collect();
                self.host.changed(&changed);
                let outcome = actions::Outcome {
                    ok: true,
                    result: Value::Bool(true),
                    error: None,
                    changes: Vec::new(),
                    requests: Vec::new(),
                };
                Performed { outcome, changed }
            }
            Err(why) => Performed {
                outcome: actions::Outcome {
                    ok: false,
                    result: Value::Null,
                    error: Some(why.into()),
                    changes: Vec::new(),
                    requests: Vec::new(),
                },
                changed: BTreeSet::new(),
            },
        }
    }

    /// A hosted page's site icon ([`SITE_ICON`]): merged into `siteIcons` at now, its observers told when taken.
    fn site_icon(&self, payload: &Value) -> Performed {
        let now = self.host.now();
        let origin = payload.get("origin").and_then(Value::as_str).unwrap_or("");
        let mut one = serde_json::Map::new();
        one.insert(
            origin.to_string(),
            serde_json::json!({
                "data": payload.get("data").cloned().unwrap_or(Value::Null),
                "href": payload.get("href").and_then(Value::as_str).unwrap_or(""),
                "at": now,
            }),
        );
        let taken = crate::session::app_settings::merge_icons(self, &one, now) > 0;
        let mut changed = BTreeSet::new();
        if taken {
            changed.insert(crate::session::app_settings::SITE_ICONS.to_string());
            self.host.changed(&changed);
        }
        Performed {
            outcome: actions::Outcome {
                ok: true,
                result: Value::Bool(taken),
                error: None,
                changes: Vec::new(),
                requests: Vec::new(),
            },
            changed,
        }
    }

    /// Margin's history (history.rs): a visit recorded, the bar's search answered, a page deleted, a range cleared. No
    /// change to the set, no observer told (nothing a window draws is in it).
    fn history(&self, action: &str, payload: &Value) -> Performed {
        let text = |k: &str| payload.get(k).and_then(Value::as_str).unwrap_or("");
        let now = self.host.now();
        let answer = |result: Value| Performed {
            outcome: actions::Outcome { ok: true, result, error: None, changes: Vec::new(), requests: Vec::new() },
            changed: BTreeSet::new(),
        };
        let refuse = |why: &str| Performed {
            outcome: actions::Outcome {
                ok: false,
                result: Value::Null,
                error: Some(why.into()),
                changes: Vec::new(),
                requests: Vec::new(),
            },
            changed: BTreeSet::new(),
        };
        match action {
            "history.activity" => {
                let rows = self.history.borrow_mut().activity(text("kind"), text("query"), now);
                answer(serde_json::json!({"rows": rows}))
            }
            HISTORY_VISIT => {
                if let Some(kind) = payload.get("activity").and_then(Value::as_str) {
                    return answer(Value::Bool(self.history.borrow_mut().mark_activity(
                        text("url"),
                        text("item"),
                        kind,
                        now,
                    )));
                }
                let seen = Seen {
                    url: text("url").into(),
                    title: text("title").into(),
                    item: payload.get("item").and_then(Value::as_str).map(str::to_string),
                    space: payload.get("space").and_then(Value::as_str).map(str::to_string),
                    load: payload.get("load").and_then(Value::as_bool) == Some(true),
                };
                let done = if text("surface").is_empty() {
                    self.history.borrow_mut().seen(&seen, now)
                } else {
                    self.history.borrow_mut().seen_on(&seen, now, text("surface"))
                };
                answer(Value::Bool(done != history::Recorded::Nothing))
            }
            HISTORY_SEARCH => {
                let query = text("query");
                let offered = self.offered();
                let learned = {
                    let mut l = self.learned.borrow_mut();
                    let picks = l.picks().to_vec();
                    super::ranking::Learned::from_json(super::learned::said(&picks, now).as_ref())
                };
                let hits = self.history.borrow_mut().search(query, now, &offered, &learned, history::ANSWER);
                let rows: Vec<Value> = hits.iter().map(history::Hit::to_json).collect();
                answer(serde_json::json!({ "query": query, "rows": rows }))
            }
            HISTORY_DELETE => {
                let n = self.history.borrow_mut().delete(text("url"), now);
                answer(serde_json::json!({ "removed": n }))
            }
            _ => {
                let since = match text("range") {
                    "hour" => Some(now - 3_600_000.0),
                    "today" => match payload.get("since").and_then(Value::as_f64) {
                        Some(t) if t.is_finite() && t <= now && now - t <= 25.0 * 3_600_000.0 => Some(t),
                        _ => return refuse("not today's start"),
                    },
                    "all" => None,
                    _ => return refuse("no such range"),
                };
                let n = self.history.borrow_mut().clear(since, now);
                answer(serde_json::json!({ "removed": n }))
            }
        }
    }

    /// The pages the bar already offers (history.rs `page_key`): every item's (open or kept), pin's, favourite's and
    /// archived page's. A history row of one of them isn't offered: its own row is (an open tab beats its history).
    fn offered(&self) -> HashSet<String> {
        let state = self.state();
        let urls = state
            .kept
            .values()
            .map(|k| &*k.url)
            .chain(state.pins.iter().map(|p| &*p.url))
            .chain(state.favorites.iter().map(|f| &*f.url))
            .chain(state.archive.iter().map(|a| &*a.url));
        urls.filter_map(history::page_key).collect()
    }

    /// Margin's history's visits and pages (tests, diagnostics: counts).
    pub fn history_counts(&self) -> (usize, usize) {
        self.history.borrow_mut().counts(self.host.now())
    }

    /// The command bar's learned picks as the store keeps them (tests, diagnostics: counts).
    pub fn learned_count(&self) -> usize {
        self.learned.borrow_mut().picks().len()
    }

    /// The rules' changes stored (L:230 `apply`): timed at the host's now, merged, the cache's revision moved on, then
    /// the observers told. The collections changed (none: nothing told).
    pub(super) fn commit(&self, changes: &[Change]) -> BTreeSet<String> {
        if changes.is_empty() {
            return BTreeSet::new();
        }
        let entries: Vec<Value> = changes.iter().map(Change::to_json).collect();
        let at = self.host.now();
        let applied = self.apply(&entries, at);
        self.tell(&applied.changed);
        applied.changed
    }

    /// The observers told the collections that changed: the host's, then the sink.
    fn tell(&self, changed: &BTreeSet<String>) {
        if changed.is_empty() {
            return;
        }
        self.host.changed(changed);
        let sink = self.sink.borrow().as_ref().and_then(Weak::upgrade);
        if let Some(sink) = sink {
            sink.changed(changed);
        }
    }

    /// Changes stored and waited for, as one save, the observers told once it's on disk (an import's: `bring/library.rs`).
    /// An error: nothing of them is left, in memory or in the files, and nobody was told.
    pub(crate) fn commit_saved(&self, changes: &[Change]) -> Result<BTreeSet<String>, SaveError> {
        let entries: Vec<Value> = changes.iter().map(Change::to_json).collect();
        let at = self.host.now();
        let saved = self.store.borrow_mut().apply_saved(&entries, at);
        // (Failed too: the store dropped its memory, so the state is read again as the files have it.)
        self.rev.set(self.rev.get() + 1);
        let changed = saved?.changed;
        self.tell(&changed);
        Ok(changed)
    }

    /// The host's env: the time, and a few ids to use first.
    pub(crate) fn ask_env(&self) -> Env {
        self.host.env()
    }

    /// A line for the log: counts and ids, no title or address.
    pub(crate) fn say(&self, line: String) {
        self.log.borrow_mut().push(Note::note(line));
    }

    /// Entries (`{ collection, id, value }` or `{ …, deleted: true }`) stored at `at` as they are, no rule run and no
    /// observer told (the store's own `apply`: the tests' libraries made as given).
    pub fn apply(&self, entries: &[Value], at: f64) -> Applied {
        let applied = self.store.borrow_mut().apply(entries, at);
        if !applied.changed.is_empty() {
            self.rev.set(self.rev.get() + 1);
        }
        applied
    }

    /// The import, once (L:249 `importOnce`): the sets and the person's order (each `[browser, profile, space]`,
    /// [`import::sources`]) into the library, its marker in the same save, the counts' line said. None: it had run
    /// already.
    pub fn import_once(&self, sets: &[ImportSet], order: &[(String, String, String)]) -> Option<Counts> {
        if self.is_imported() {
            return None;
        }
        let current = self.values();
        let now = self.host.now();
        let (changes, counts) = import::import_changes(&current, sets, order, now, &*self.compare);
        self.commit(&changes);
        let mut said: Vec<(&str, u32)> = counts.entries().to_vec();
        said.sort_by_key(|(k, _)| *k);
        let said: Vec<String> = said.iter().map(|(k, n)| format!("{k} {n}")).collect();
        self.log.borrow_mut().push(Note::note(format!(
            "library: imported {} profile set(s): {}",
            sets.len(),
            said.join(", ")
        )));
        Some(counts)
    }

    /// Whether a profile's set was imported: by the first import (`imports.done.sets`) or on its own since
    /// (`imports.sets`, [`Self::import_set`]).
    pub fn set_imported(&self, browser: &str, profile: &str) -> bool {
        import::imported_in(
            self.item("imports", "done").as_ref(),
            self.item("imports", "sets").as_ref(),
            browser,
            profile,
        )
    }

    /// One copy's set (asked of it once, read only: session/import_set.rs), imported on its own (docs: the TS copy's
    /// retirement, step c): the same import as the first's ([`import::import_changes`], its spaces after the library's
    /// own), its own marker (`imports.sets[<browser>:<profile>]`: its counts, `at`) in the same save, `imports.done` as it
    /// was. A set that's only the extension's untouched defaults ([`import::untouched`]) imports nothing, marked all the
    /// same. The line said: the counts, or "nothing of the person's". None: imported already.
    pub fn import_set(&self, set: &ImportSet) -> Option<Counts> {
        if self.set_imported(&set.browser, &set.profile) {
            return None;
        }
        let key = import::set_key(&set.browser, &set.profile);
        let now = self.host.now();
        let fresh = import::untouched(&set.values);
        let (mut changes, counts) = if fresh {
            (Vec::new(), Counts::default())
        } else {
            let current = self.values();
            let (changes, counts) =
                import::import_changes(&current, std::slice::from_ref(set), &[], now, &*self.compare);
            (changes.into_iter().filter(|c| !(c.collection() == "imports" && c.id() == "done")).collect(), counts)
        };
        let mut marks = self.item("imports", "sets").and_then(|v| v.as_object().cloned()).unwrap_or_default();
        let mut mark = counts.to_json();
        if let Value::Object(m) = &mut mark {
            m.insert("at".into(), crate::protocol::number(now).unwrap_or(Value::Null));
            if fresh {
                m.insert("nothing".into(), Value::Bool(true));
            }
        }
        marks.insert(key.clone(), mark);
        changes.push(super::values::Change::Set {
            collection: "imports",
            id: "sets".into(),
            value: Value::Object(marks),
        });
        self.commit(&changes);
        let line = if fresh {
            format!("library: {key}: nothing of the person's")
        } else {
            let mut said: Vec<(&str, u32)> = counts.entries().to_vec();
            said.sort_by_key(|(k, _)| *k);
            let said: Vec<String> = said.iter().map(|(k, n)| format!("{k} {n}")).collect();
            format!("library: imported {key}: {}", said.join(", "))
        };
        self.log.borrow_mut().push(Note::note(line));
        Some(counts)
    }
}

impl Library {
    /// A copy linked as `browser` whose set was imported under another's name ([`import::named_before`]): its spaces, items,
    /// pins and archive are that browser's now, its set counted imported under both names (an earlier Margin goes by
    /// the first). How many records changed; None: nothing to do.
    pub fn copy_browser(&self, browser: &str, profile: &str) -> Option<usize> {
        let (done, sets) = (self.item("imports", "done"), self.item("imports", "sets"));
        let from = import::named_before(done.as_ref(), sets.as_ref(), browser, profile)?;
        let mut changes = import::renamed(&self.values(), from, browser, profile);
        let n = changes.len();
        let mut marks = sets.and_then(|v| v.as_object().cloned()).unwrap_or_default();
        let mut mark = Map::new();
        mark.insert("at".into(), crate::protocol::number(self.host.now()).unwrap_or(Value::Null));
        mark.insert("was".into(), from.into());
        marks.insert(import::set_key(browser, profile), Value::Object(mark));
        changes.push(super::values::Change::Set {
            collection: "imports",
            id: "sets".into(),
            value: Value::Object(marks),
        });
        self.commit(&changes);
        self.log.borrow_mut().push(Note::note(format!("library: {from}:{profile} is {browser}'s: {n} changed")));
        Some(n)
    }
}

impl crate::session::LibraryView for Library {
    fn item(&self, collection: &str, id: &str) -> Option<Value> {
        Library::item(self, collection, id)
    }
    fn collection(&self, collection: &str) -> Map<String, Value> {
        self.live(collection)
    }
}

/// The session's edits (step 4 part 7): the perform, its requests given to the sink inside it, the outcome as the
/// session reads it (a refusal with no words: "refused", as Library.swift's `LibraryOutcome` had it).
impl crate::session::LibraryEdit for Library {
    fn perform(&self, action: &str, payload: &Map<String, Value>) -> crate::session::Performed {
        Library::perform(self, action, &Value::Object(payload.clone())).session()
    }
}

impl Performed {
    /// The outcome as the session reads it (`ok`, `result`, `error`).
    pub fn session(&self) -> crate::session::Performed {
        let o = &self.outcome;
        crate::session::Performed {
            ok: o.ok,
            result: if o.ok { o.result.clone() } else { Value::Null },
            error: (!o.ok).then(|| o.error.clone().unwrap_or_else(|| "refused".into())),
        }
    }
}

// ---- library.js's entry ----------------------------------------------------------------------------------------------

/// LT:939 `call(name, args)`: one of library.js's functions (`perform`, `snapshot`, `importValues`, `actions`) on the
/// JSON arguments it's given, its answer as LT's text (`{ value }`, or `{ error }`), each value of the shape LT's
/// function gives (a failed perform has no `result`). The values are read as given, the ids in their order.
pub fn call(name: &str, args: &str, compare: &dyn LocaleCompare) -> String {
    let list = match serde_json::from_str::<Value>(args) {
        Ok(Value::Array(list)) => list,
        Ok(_) => Vec::new(),
        Err(e) => return error(&e.to_string()),
    };
    let arg = |i: usize| list.get(i).unwrap_or(&Value::Null);
    let empty = Map::new();
    let values = |i: usize| arg(i).as_object().unwrap_or(&empty);
    let value = match name {
        "perform" => {
            let payload = list.get(2).cloned().unwrap_or_else(|| Value::Object(Map::new()));
            let s = state::state_of(values(0), compare);
            let out = actions::perform(&s, arg(1).as_str().unwrap_or("undefined"), &payload, env_of(arg(3)), compare);
            outcome_json(&out)
        }
        "snapshot" => {
            return format!("{{\"value\":{}}}", snapshot::snapshot(values(0), compare));
        }
        "importValues" => {
            let sets: Vec<ImportSet> =
                arg(1).as_array().map(|l| l.iter().filter_map(ImportSet::from_json).collect()).unwrap_or_default();
            let order: Vec<(String, String, String)> = arg(2)
                .as_array()
                .map(|l| {
                    l.iter()
                        .filter_map(|e| {
                            let e = e.as_array()?;
                            let part =
                                |i: usize| e.get(i).map_or_else(|| "undefined".into(), |v| js::to_string(v).into());
                            Some((part(0), part(1), part(2)))
                        })
                        .collect()
                })
                .unwrap_or_default();
            let now = js::finite(arg(3).get("now")).unwrap_or(0.0);
            let (changes, counts) = import::import_changes(values(0), &sets, &order, now, compare);
            let mut o = Map::new();
            o.insert("changes".into(), Value::Array(changes.iter().map(Change::to_json).collect()));
            o.insert("counts".into(), counts.to_json());
            Value::Object(o)
        }
        "actions" => Value::Array(ACTION_NAMES.iter().map(|&n| Value::String(n.into())).collect()),
        other => return error(&format!("no function {other}")),
    };
    let mut o = Map::new();
    o.insert("value".into(), value);
    Value::Object(o).to_string()
}

fn error(words: &str) -> String {
    let mut o = Map::new();
    o.insert("error".into(), Value::String(words.into()));
    Value::Object(o).to_string()
}

/// `env` as LT reads it (`finite(env?.now)`, `idMaker(env)`): an id that isn't a string is used up as one that
/// doesn't pass.
fn env_of(v: &Value) -> Env {
    let ids = v
        .get("ids")
        .and_then(Value::as_array)
        .map_or_else(Vec::new, |l| l.iter().map(|id| id.as_str().map_or_else(String::new, str::to_owned)).collect());
    Env { now: js::finite(v.get("now")).unwrap_or(0.0), ids }
}

/// LT:816's answer: `{ ok, result, changes, requests }`, a failure `{ ok, error, changes, requests }`.
fn outcome_json(out: &Outcome) -> Value {
    let mut v = out.to_json();
    if let Value::Object(o) = &mut v
        && !out.ok
    {
        o.remove("result");
    }
    v
}

#[cfg(test)]
#[path = "object_tests.rs"]
mod tests;
