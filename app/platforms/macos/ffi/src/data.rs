//! The lasting data (margin-core's `data`: the profiles' sets the copies kept before, read only since their sync with
//! Margin.app went (2026-12-02), and the app's library) for the Mac app's Swift (docs/CORE-REFACTOR.md step 1.2-1.3,
//! step 4 part 7). Two objects, each with one JSON call: the sets (`margin_data_*`, DataSets.swift: read for the
//! import and the settings' seed) and the library (`margin_library_*`: margin-core's `library::Library`, its store and
//! its rules, with the Mac's sorter, collation.rs). The library's store writes on a thread of its own and wakes the
//! Swift side after each save (a C callback on that thread: it hops to the main thread). The library's other callbacks are called during a call, on its thread, and are free to call back in (every library
//! entry takes the object shared: `env`, an action's time and ids; `now`, its changes' time; `changed`, the
//! collections an edit changed, as JSON). Nothing here panics on what it's given: a bad request is `{"error": …}`.

use margin_core::data::Note;
use margin_core::data::library::LibraryStore;
use margin_core::data::set::DataSet;
use margin_core::data::store::{DataProfile, DataStore, Stored};
use margin_core::library::actions::Env;
use margin_core::library::{self, Library, LibraryHost};
use margin_core::session::app_settings;
use serde_json::{Map, Value, json};
use std::collections::BTreeSet;
use std::ffi::c_void;

use crate::collation::SystemCollation;

/// The writer's wake (on its own thread).
pub type MarginDataWake = extern "C" fn(ctx: *mut c_void);

/// The Swift side's object, as the callbacks get it (it lives as long as the data object: the caller's contract).
#[derive(Clone, Copy)]
struct Ctx(*mut c_void);
// SAFETY: only passed back to the Swift side's callbacks, which hop to its main thread themselves.
unsafe impl Send for Ctx {}
unsafe impl Sync for Ctx {}

impl Ctx {
    /// The pointer (a method, so a closure takes the whole `Ctx`, which is `Send`, not its field).
    fn ptr(self) -> *mut c_void {
        self.0
    }
}

pub struct MarginData {
    store: DataStore,
}

pub struct MarginLibrary {
    pub(crate) library: Library,
    pub(crate) bring: std::cell::RefCell<margin_core::session::bring::Bring>,
}

/// An action's env (`Library.now` and `randomIds`): its time (ms) answered, its ids given back through
/// [`margin_library_env_id`] during the call.
pub type MarginLibraryEnv = extern "C" fn(ctx: *mut c_void, out: *mut MarginLibraryEnvOut) -> f64;
/// The time (ms) an edit's changes are stored at.
pub type MarginLibraryNow = extern "C" fn(ctx: *mut c_void) -> f64;
/// The collections an edit changed (a JSON array of names), once stored: the observers, in their order.
pub type MarginLibraryChanged = extern "C" fn(ctx: *mut c_void, collections: *const u8, len: usize);

/// The ids an env callback gives (in order).
#[derive(Default)]
pub struct MarginLibraryEnvOut {
    ids: Vec<String>,
}

/// One id of an action's env (`out` from the call).
///
/// # Safety
/// `out` as the env callback was given it, during its call; `ptr` points at `len` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_env_id(out: *mut MarginLibraryEnvOut, ptr: *const u8, len: usize) {
    // SAFETY: the callback's `out`, alive for its call (the caller's contract).
    if let (Some(out), Some(t)) = (unsafe { out.as_mut() }, text(ptr, len)) {
        out.ids.push(t.to_owned());
    }
}

/// The Swift side's env, clock and observers; with none, Library.swift's defaults: the wall clock in ms (rounded), 4
/// random ids of 10 letters, no observer.
struct SwiftHost {
    ctx: Ctx,
    env: Option<MarginLibraryEnv>,
    now: Option<MarginLibraryNow>,
    changed: Option<MarginLibraryChanged>,
}

fn wall_ms() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0.0, |d| (d.as_secs_f64() * 1000.0).round())
}

impl LibraryHost for SwiftHost {
    fn env(&self) -> Env {
        match self.env {
            Some(env) => {
                let mut out = MarginLibraryEnvOut::default();
                let now = env(self.ctx.ptr(), &mut out);
                Env { now, ids: out.ids }
            }
            None => Env { now: wall_ms(), ids: (0..4).map(|_| library::js::random_letters(10)).collect() },
        }
    }
    fn now(&self) -> f64 {
        self.now.map_or_else(wall_ms, |now| now(self.ctx.ptr()))
    }
    fn changed(&self, collections: &BTreeSet<String>) {
        if let Some(changed) = self.changed {
            let names = Value::Array(collections.iter().map(|c| Value::String(c.clone())).collect()).to_string();
            changed(self.ctx.ptr(), names.as_ptr(), names.len());
        }
    }
}

pub(crate) fn answer(value: &Value, out_len: *mut usize) -> *mut u8 {
    if out_len.is_null() {
        return std::ptr::null_mut();
    }
    let boxed = value.to_string().into_bytes().into_boxed_slice();
    // SAFETY: out_len is writable (checked non-null; the caller's contract).
    unsafe { *out_len = boxed.len() };
    Box::into_raw(boxed) as *mut u8
}

pub(crate) fn text<'a>(ptr: *const u8, len: usize) -> Option<&'a str> {
    if ptr.is_null() {
        return None;
    }
    // SAFETY: the caller passes `len` readable bytes at `ptr`.
    std::str::from_utf8(unsafe { std::slice::from_raw_parts(ptr, len) }).ok()
}

fn s<'a>(o: &'a Map<String, Value>, k: &str) -> &'a str {
    o.get(k).and_then(Value::as_str).unwrap_or("")
}

fn profile_of(o: &Map<String, Value>, browser: &str, profile: &str) -> DataProfile {
    DataProfile::new(s(o, browser), s(o, profile))
}

fn profile_json(p: &DataProfile) -> Value {
    json!({ "browser": p.browser, "profile": p.profile })
}

pub(crate) fn log_json(log: &[Note]) -> Value {
    Value::Array(log.iter().map(|n| json!({ "warn": n.warn, "text": n.text })).collect())
}

/// A name as the store writes it on disk (`DataStore::file_name`: a–z, 0–9, `_`, `-` as they are, the rest `%XX`).
///
/// # Safety
/// `name` null or `len` readable bytes; `out_len` null (no answer) or writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_data_file_name(name: *const u8, len: usize, out_len: *mut usize) -> *mut u8 {
    answer(&Value::String(DataStore::file_name(text(name, len).unwrap_or(""))), out_len)
}

/// The sets' reader over the store at `root` (UTF-8 path): read only (nothing writes them since the copies' sync
/// went), but for a test's `put`.
///
/// # Safety
/// `root` points to `len` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_data_new(root: *const u8, len: usize) -> *mut MarginData {
    let Some(root) = text(root, len) else { return std::ptr::null_mut() };
    Box::into_raw(Box::new(MarginData { store: DataStore::new(root) }))
}

/// # Safety
/// `data` from [`margin_data_new`], not freed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_data_free(data: *mut MarginData) {
    if !data.is_null() {
        // SAFETY: made by Box::into_raw in margin_data_new and not freed (the caller's contract).
        drop(unsafe { Box::from_raw(data) });
    }
}

/// One request (`{ type, … }`) → its answer. Reads: `profiles` (browser?), `set` (browser, profile: `{ set, acked,
/// rev }` or `{ set: null }`), `values` (collection, browser, profile), `root`. Tests: `put` (browser, profile, `set`:
/// `{ format, items }`, written as a copy's first set was), `configure` (`now`: a fixed ms clock).
///
/// # Safety
/// `data` from [`margin_data_new`], not freed; `request` points to `len` readable bytes; one call at a time.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_data_call(
    data: *mut MarginData,
    request: *const u8,
    len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    // SAFETY: from margin_data_new and not freed (the caller's contract); one call at a time (its thread).
    let Some(d) = (!data.is_null()).then(|| unsafe { &mut *data }) else {
        return answer(&json!({ "error": "no data object" }), out_len);
    };
    let Some(req) = text(request, len).and_then(|t| serde_json::from_str::<Value>(t).ok()) else {
        return answer(&json!({ "error": "bad request: not JSON" }), out_len);
    };
    let Some(o) = req.as_object() else { return answer(&json!({ "error": "bad request: not an object" }), out_len) };
    let store = &mut d.store;
    let out = match s(o, "type") {
        "profiles" => {
            let browser = o.get("browser").and_then(Value::as_str);
            json!({ "profiles": store.profiles(browser).iter().map(profile_json).collect::<Vec<_>>() })
        }
        "set" => {
            let p = profile_of(o, "browser", "profile");
            match store.load(&p) {
                Some(stored) => json!({ "set": stored.set.items_json(), "acked": stored.acked, "rev": stored.rev }),
                None => json!({ "set": null }),
            }
        }
        "values" => {
            let p = profile_of(o, "browser", "profile");
            json!({ "values": store.values(s(o, "collection"), &p) })
        }
        "root" => json!({ "root": store.root().to_string_lossy() }),
        "put" => {
            let p = profile_of(o, "browser", "profile");
            match store.save(&p, Stored::new(DataSet::from_json(o.get("set")), 0.0), None) {
                Ok(rev) => json!({ "rev": rev }),
                Err(e) => json!({ "error": format!("not saved: {e:?}") }),
            }
        }
        "configure" => {
            if let Some(now) = o.get("now").and_then(Value::as_f64) {
                store.now = Box::new(move || now);
            }
            json!({})
        }
        other => json!({ "error": format!("bad request: {other:?} isn't one") }),
    };
    answer(&out, out_len)
}

/// The library's saves within this long after one are written as one: at most so much is lost if Margin crashes (a quit and
/// sleep write what waits, `flush`).
const LIBRARY_GATHERS: std::time::Duration = std::time::Duration::from_secs(2);

/// The library over the flat store at `root` (UTF-8 path); `background` and `wake` as [`margin_data_new`]'s; `env`,
/// `now` and `changed` the Swift side's (each null: Library.swift's default, none observed); the person's sorter
/// (collation.rs: JSC's default locale).
///
/// # Safety
/// `root` points to `len` readable bytes; `ctx` lives as long as the object.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn margin_library_new(
    root: *const u8,
    len: usize,
    background: bool,
    ctx: *mut c_void,
    wake: Option<MarginDataWake>,
    env: Option<MarginLibraryEnv>,
    now: Option<MarginLibraryNow>,
    changed: Option<MarginLibraryChanged>,
) -> *mut MarginLibrary {
    let Some(root) = text(root, len) else { return std::ptr::null_mut() };
    let ctx = Ctx(ctx);
    let store = match (background, wake) {
        (true, Some(wake)) => DataStore::background(root, move || wake(ctx.ptr())).gathering(LIBRARY_GATHERS),
        _ => DataStore::new(root),
    };
    let host = SwiftHost { ctx, env, now, changed };
    let library = Library::new(LibraryStore::new(store.flat()), Box::new(host), Box::new(SystemCollation::preferred()));
    Box::into_raw(Box::new(MarginLibrary { library, bring: Default::default() }))
}

/// # Safety
/// `library` from [`margin_library_new`], not freed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_free(library: *mut MarginLibrary) {
    if !library.is_null() {
        // SAFETY: made by Box::into_raw in margin_library_new and not freed (the caller's contract).
        drop(unsafe { Box::from_raw(library) });
    }
}

pub(crate) fn library<'a>(library: *const MarginLibrary) -> Option<&'a Library> {
    // SAFETY: from margin_library_new and not freed (the caller's contract); shared, so a call inside another (a
    // callback calling back in) is sound: the object's state is in cells, no borrow held across a call out.
    (!library.is_null()).then(|| unsafe { &(*library).library })
}

/// One request → its answer, each with the log since (`log`): `values` (`{ values: { collection: { id: value } } }`;
/// with `collection`, that one's `{ id: value }`), `themes` (`ids`, the installed imported themes),
/// `apply` (`entries`, `at` ms: `{ changed, values }`, stored as given, no rule run, no observer), `written`, `flush` (every save on disk now), `rev`
/// (`{ rev }`, the set's, or null); the rules: `perform` (`action`, `payload`: `{ ok, result, error?, changed,
/// requests }`, its observers and the sink inside the call), `snapshot` (`{ snapshot }`, what the UI draws), `actions`,
/// `item` (`collection`, `id`: `{ value }`, null: none), `requests` (the last 100), `imported`; Margin's own
/// settings and site icons (session/app_settings.rs): `settings.drawn` (`extra`: laid over, never kept: `{ settings }`),
/// `settings.tail` (`extra`) and `icons.tail` (`{ tail }`, the state's tail text), `settings.perform` (`kind`, `payload`, `at`:
/// `{ changed }`), `icons.merge` (`icons`, `at`: `{ taken }`), `settings.seeded` (`{ seeded }`), `settings.start` (once the
/// seed ran and what Margin knows was handed over: the themes' changes brought into line, `{ changed }`).
///
/// # Safety
/// `library` from [`margin_library_new`], not freed; `request` points to `len` readable bytes; on its thread.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_call(
    library: *const MarginLibrary,
    request: *const u8,
    len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    let Some(lib) = self::library(library) else {
        return answer(&json!({ "error": "no library" }), out_len);
    };
    let Some(req) = text(request, len).and_then(|t| serde_json::from_str::<Value>(t).ok()) else {
        return answer(&json!({ "error": "bad request: not JSON" }), out_len);
    };
    let Some(o) = req.as_object() else { return answer(&json!({ "error": "bad request: not an object" }), out_len) };
    let mut log: Vec<Note> = Vec::new();
    let mut out = match s(o, "type") {
        "values" => match o.get("collection").and_then(Value::as_str) {
            Some(c) => json!({ "values": lib.live(c) }),
            None => json!({ "values": lib.values() }),
        },
        "apply" => {
            let entries = o.get("entries").and_then(Value::as_array).cloned().unwrap_or_default();
            let at = o.get("at").and_then(Value::as_f64).unwrap_or(0.0);
            let a = lib.apply(&entries, at);
            json!({ "changed": a.changed, "values": a.values })
        }
        "written" => {
            log = lib.written();
            json!({})
        }
        "flush" => {
            lib.flush();
            log = lib.written();
            json!({})
        }
        "rev" => json!({ "rev": lib.stored_rev() }),
        "themes" => {
            if let Some(ids) = o.get("ids").and_then(Value::as_array) {
                lib.set_themes(ids.iter().filter_map(Value::as_str));
            }
            json!({})
        }
        "perform" => {
            let payload = o.get("payload").cloned().unwrap_or_else(|| Value::Object(Map::new()));
            lib.perform(s(o, "action"), &payload).to_json()
        }
        "brief.digest" | "brief.source" => lib.local_brief(
            o.get("window").and_then(Value::as_i64).unwrap_or_default(),
            o.get("at").and_then(Value::as_f64).unwrap_or_default(),
            &req,
        ),
        "brief.preview" => margin_core::brief::local::preview(
            &lib.state(),
            o.get("window").and_then(Value::as_i64).unwrap_or_default(),
            o.get("at").and_then(Value::as_f64).unwrap_or_default(),
            s(o, "space"),
            s(o, "stamp"),
            o.get("answer"),
        ),
        "snapshot" => {
            // (The kept text as it is, not parsed and written again; the tests' and the start's: a draw is
            // margin_session_state.)
            let parts = lib.snapshot();
            log.extend(lib.take_log());
            return bytes(format!("{{\"snapshot\":{},\"log\":{}}}", parts.text, log_json(&log)), out_len);
        }
        "actions" => json!({ "actions": Library::actions() }),
        "item" => json!({ "value": lib.item(s(o, "collection"), s(o, "id")) }),
        "requests" => json!({ "requests": lib.requests() }),
        "imported" => json!({ "imported": lib.is_imported() }),
        "settings.drawn" => {
            let mut drawn = app_settings::drawn(lib);
            for (k, v) in o.get("extra").and_then(Value::as_object).into_iter().flatten() {
                if k != "themes" {
                    drawn.insert(k.clone(), v.clone());
                }
            }
            json!({ "settings": drawn })
        }
        "settings.tail" => {
            let extra = o.get("extra").and_then(Value::as_object).cloned().unwrap_or_default();
            json!({ "tail": app_settings::settings_tail(lib, &extra) })
        }
        "icons.tail" => json!({ "tail": app_settings::icons_tail(lib) }),
        "settings.perform" => {
            let payload = o.get("payload").cloned().unwrap_or_else(|| Value::Object(Map::new()));
            let at = o.get("at").and_then(Value::as_f64).unwrap_or(0.0);
            json!({ "changed": app_settings::perform(lib, s(o, "kind"), &payload, at) })
        }
        "icons.merge" => {
            let icons = o.get("icons").and_then(Value::as_object).cloned().unwrap_or_default();
            let at = o.get("at").and_then(Value::as_f64).unwrap_or(0.0);
            json!({ "taken": app_settings::merge_icons(lib, &icons, at) })
        }
        "settings.seeded" => json!({ "seeded": app_settings::is_seeded(lib) }),
        "settings.start" => json!({ "changed": app_settings::start(lib) }),
        other => json!({ "error": format!("bad request: {other:?} isn't one") }),
    };
    log.extend(lib.take_log());
    if let Value::Object(m) = &mut out {
        m.insert("log".into(), log_json(&log));
    }
    answer(&out, out_len)
}

/// The import, once (Library.swift `importOnce`): every profile's set `data` has and each browser's spaces in the
/// person's order (read first, then let go: the import's observers may call the data object), into the library.
/// `{ imported, counts?, log }`: false when it had run already.
///
/// # Safety
/// `library` from [`margin_library_new`] and `data` from [`margin_data_new`] (or null: no sets), neither freed,
/// `data` not inside a call of its own (it's read here, then not touched again); on their thread.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_import(
    library: *const MarginLibrary,
    data: *mut MarginData,
    out_len: *mut usize,
) -> *mut u8 {
    let Some(lib) = self::library(library) else { return answer(&json!({ "error": "no library" }), out_len) };
    if lib.is_imported() {
        return answer(&json!({ "imported": false, "log": [] }), out_len);
    }
    let (sets, order) = if data.is_null() {
        (Vec::new(), Vec::new())
    } else {
        // SAFETY: from margin_data_new and not freed, not in a call of its own (the caller's contract); this borrow
        // ends before the library calls out.
        let store = unsafe { &mut (*data).store };
        library::import::sources(store)
    };
    let counts = lib.import_once(&sets, &order);
    let log = log_json(&lib.take_log());
    answer(
        &match counts {
            Some(c) => json!({ "imported": true, "counts": c.to_json(), "log": log }),
            None => json!({ "imported": false, "log": log }),
        },
        out_len,
    )
}

/// Margin's own settings seeded once (ShellHosted.swift `DataSetWindowSource`; session/app_settings.rs
/// `seed_from_sets`): `request` `{ picked: { browser, profile } | null, ui, uiThemes, at }`, the picked profile's set
/// read from `data`'s store (not readable now: nothing, tried again later), every set's site icons. `{ seeded, counts?,
/// log }`: false when it ran already or the set isn't read yet.
///
/// # Safety
/// `library` from [`margin_library_new`] and `data` from [`margin_data_new`] (or null: no sets), neither freed,
/// `data` not inside a call of its own; `request` points to `len` readable bytes; on their thread.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_seed_settings(
    library: *const MarginLibrary,
    data: *mut MarginData,
    request: *const u8,
    len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    let Some(lib) = self::library(library) else { return answer(&json!({ "error": "no library" }), out_len) };
    let req = text(request, len).and_then(|t| serde_json::from_str::<Value>(t).ok()).unwrap_or(Value::Null);
    let picked = req.get("picked").and_then(Value::as_object).map(|p| profile_of(p, "browser", "profile"));
    let ui = req.get("ui").and_then(Value::as_object).cloned().unwrap_or_default();
    let ui_themes = req.get("uiThemes").and_then(Value::as_object).cloned().unwrap_or_default();
    let at = req.get("at").and_then(Value::as_f64).unwrap_or(0.0);
    let seeded = if data.is_null() {
        let chosen = if picked.is_some() { app_settings::Picked::Loading } else { app_settings::Picked::None };
        app_settings::seed_once(lib, chosen, &ui, &ui_themes, &[], at)
    } else {
        // SAFETY: from margin_data_new and not freed, not in a call of its own (the caller's contract); this borrow
        // ends with the seed, which never calls out.
        let store = unsafe { &mut (*data).store };
        app_settings::seed_from_sets(lib, store, picked.as_ref(), &ui, &ui_themes, at)
    };
    let log = log_json(&lib.take_log());
    answer(
        &match seeded {
            Some(c) => {
                json!({ "seeded": true, "counts": { "settings": c.settings, "themes": c.themes, "icons": c.icons }, "log": log })
            }
            None => json!({ "seeded": false, "log": log }),
        },
        out_len,
    )
}

/// library.js's entry (`marginLibrary.call(name, argsJSON)`, LT:939) answered by the core: `name`'s function
/// (`perform`, `snapshot`, `importValues`, `actions`) on the arguments' JSON text, LT's answer's text (`{ value }` or
/// `{ error }`). With the library's sorter, or (null) the person's made for the call. For the tests: the shared vectors
/// with the Mac's sorter (library_tests.rs).
///
/// # Safety
/// `library` null or from [`margin_library_new`], not freed; `name` and `args` point at their lengths' readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_rules(
    library: *const MarginLibrary,
    name: *const u8,
    name_len: usize,
    args: *const u8,
    args_len: usize,
    out_len: *mut usize,
) -> *mut u8 {
    let (name, args) = (text(name, name_len).unwrap_or(""), text(args, args_len).unwrap_or("[]"));
    let out = match self::library(library) {
        Some(lib) => library::object::call(name, args, lib.compare()),
        None => library::object::call(name, args, &SystemCollation::preferred()),
    };
    bytes(out, out_len)
}

/// The theme of the space a Margin window shows (`window`'s space, else the first space's: `Library::space_theme`),
/// typed (a draw's), into `buf`: its length (over `cap`: nothing written, ask again; a theme id is at most 41 bytes),
/// -1: none (no spaces, or that space has no theme of its own: the profile's), or a null library.
///
/// # Safety
/// `library` null or from [`margin_library_new`], not freed; `buf` `cap` writable bytes (or null with `cap` 0).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_space_theme(
    library: *const MarginLibrary,
    window: i64,
    buf: *mut u8,
    cap: usize,
) -> isize {
    let Some(theme) = self::library(library).and_then(|l| l.space_theme(window)) else { return -1 };
    if theme.len() <= cap && !buf.is_null() {
        // SAFETY: `cap` writable bytes (the contract).
        unsafe { std::ptr::copy_nonoverlapping(theme.as_ptr(), buf, theme.len()) };
    }
    theme.len() as isize
}

/// The theme `id` is drawn with (`Library::base_of`: a theme made here is drawn with the built-in one it was made of; any
/// other is itself), into `buf` as [`margin_library_space_theme`] gives a theme; -1: a null library, or `id` not text.
///
/// # Safety
/// `library` null or from [`margin_library_new`], not freed; `id` points at `len` readable bytes; `buf` `cap` writable
/// bytes (or null with `cap` 0).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_theme_base(
    library: *const MarginLibrary,
    id: *const u8,
    len: usize,
    buf: *mut u8,
    cap: usize,
) -> isize {
    let Some(base) = self::library(library).zip(text(id, len)).map(|(l, id)| l.base_of(id)) else { return -1 };
    if base.len() <= cap && !buf.is_null() {
        // SAFETY: `cap` writable bytes (the contract).
        unsafe { std::ptr::copy_nonoverlapping(base.as_ptr(), buf, base.len()) };
    }
    base.len() as isize
}

/// The appearance of the space a Margin window shows (M2.9 step 3: `Library::space_appearance`, the space found as its
/// theme is): 1 light, 2 dark, 0 none (the system's: no spaces, no background, or one that follows the system), or a
/// null library.
///
/// # Safety
/// `library` null or from [`margin_library_new`], not freed.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_library_space_appearance(library: *const MarginLibrary, window: i64) -> i32 {
    match self::library(library).and_then(|l| l.space_appearance(window)) {
        Some("light") => 1,
        Some("dark") => 2,
        _ => 0,
    }
}

/// A text answer's bytes (freed with `margin_buffer_free`).
pub(crate) fn bytes(text: String, out_len: *mut usize) -> *mut u8 {
    if out_len.is_null() {
        return std::ptr::null_mut();
    }
    let boxed = text.into_bytes().into_boxed_slice();
    // SAFETY: out_len is writable (checked non-null; the caller's contract).
    unsafe { *out_len = boxed.len() };
    Box::into_raw(boxed) as *mut u8
}

#[cfg(test)]
mod tests {
    use super::*;

    fn call(d: *mut MarginData, req: Value) -> Value {
        let t = req.to_string();
        let mut len = 0;
        // SAFETY: d from margin_data_new, the request's bytes.
        let out = unsafe { margin_data_call(d, t.as_ptr(), t.len(), &mut len) };
        // SAFETY: a buffer margin_data_call made, `len` bytes.
        let v = serde_json::from_slice(unsafe { std::slice::from_raw_parts(out, len) }).unwrap_or(Value::Null);
        // SAFETY: margin_buffer_free's contract.
        unsafe { crate::margin_buffer_free(out, len) };
        v
    }

    fn lib_call(l: *mut MarginLibrary, req: Value) -> Value {
        let t = req.to_string();
        let mut len = 0;
        // SAFETY: l from margin_library_new, the request's bytes.
        let out = unsafe { margin_library_call(l, t.as_ptr(), t.len(), &mut len) };
        // SAFETY: as above.
        let v = serde_json::from_slice(unsafe { std::slice::from_raw_parts(out, len) }).unwrap_or(Value::Null);
        // SAFETY: as above.
        unsafe { crate::margin_buffer_free(out, len) };
        v
    }

    #[test]
    fn the_data_through_the_ffi() {
        let dir = tempfile::tempdir().expect("a folder");
        let root = dir.path().to_string_lossy().to_string();
        // SAFETY: the root's bytes.
        let d = unsafe { margin_data_new(root.as_ptr(), root.len()) };
        assert_eq!(call(d, json!({ "type": "configure", "now": 1000 })), json!({}));
        assert_eq!(call(d, json!({ "type": "profiles" }))["profiles"], json!([]), "nothing stored: no profiles");
        let set =
            json!({ "format": 1, "items": { "spaces": { "s1": { "updatedAt": 5, "value": { "name": "Home" } } } } });
        let put = call(d, json!({ "type": "put", "browser": "safari", "profile": "P1", "set": set }));
        assert!(put["rev"].as_str().is_some(), "{put}");
        assert_eq!(
            call(d, json!({ "type": "values", "collection": "spaces", "browser": "safari", "profile": "P1" }))["values"]
                ["s1"]["name"],
            json!("Home")
        );
        assert_eq!(
            call(d, json!({ "type": "profiles", "browser": "safari" }))["profiles"],
            json!([{ "browser": "safari", "profile": "P1" }])
        );
        assert!(call(d, json!({ "type": "set", "browser": "safari", "profile": "P1" }))["rev"].as_str().is_some());
        assert_eq!(call(d, json!({ "type": "set", "browser": "safari", "profile": "NONE" }))["set"], Value::Null);
        assert_eq!(call(d, json!({ "type": "root" }))["root"], json!(root));
        assert!(call(d, json!({ "type": "received" }))["error"].is_string(), "the sync's requests are gone");
        assert!(call(d, json!({ "type": "nonsense" }))["error"].is_string());
        // SAFETY: from margin_data_new, freed once.
        unsafe { margin_data_free(d) };
        // A reader made again reads what's on disk.
        // SAFETY: as above.
        let again = unsafe { margin_data_new(root.as_ptr(), root.len()) };
        assert_eq!(
            call(again, json!({ "type": "values", "collection": "spaces", "browser": "safari", "profile": "P1" }))["values"]
                ["s1"]["name"],
            json!("Home")
        );
        // SAFETY: as above.
        unsafe { margin_data_free(again) };

        // The library: entries applied, values back, read again by a new object.
        let lroot = dir.path().join("app").to_string_lossy().to_string();
        // SAFETY: as above.
        let l = unsafe {
            margin_library_new(lroot.as_ptr(), lroot.len(), false, std::ptr::null_mut(), None, None, None, None)
        };
        let a = lib_call(
            l,
            json!({ "type": "apply", "at": 50, "entries": [{ "collection": "tabs", "id": "t1", "value": { "url": "https://a" } }] }),
        );
        assert_eq!(a["changed"], json!(["tabs"]));
        assert_eq!(a["values"]["tabs"]["t1"]["url"], json!("https://a"));
        // SAFETY: from margin_library_new, freed once.
        unsafe { margin_library_free(l) };
        // SAFETY: as above.
        let l2 = unsafe {
            margin_library_new(lroot.as_ptr(), lroot.len(), true, std::ptr::null_mut(), None, None, None, None)
        };
        assert_eq!(lib_call(l2, json!({ "type": "values" }))["values"]["tabs"]["t1"]["url"], json!("https://a"));
        // SAFETY: as above.
        unsafe { margin_library_free(l2) };
    }

    // Margin's own settings and site icons (session/app_settings.rs) as Swift calls them: the seed over a data
    // object's sets (not read yet: nothing), a change, the drawn settings and the tail, an icon taken.
    #[test]
    fn margins_own_settings_through_the_ffi() {
        let read = |out: *mut u8, len: usize| -> Value {
            // SAFETY: a buffer a library call made, `len` bytes.
            let v = serde_json::from_slice(unsafe { std::slice::from_raw_parts(out, len) }).unwrap_or(Value::Null);
            // SAFETY: margin_buffer_free's contract.
            unsafe { crate::margin_buffer_free(out, len) };
            v
        };
        let dir = tempfile::tempdir().expect("a folder");
        let lib_root = dir.path().join("app").to_string_lossy().to_string();
        let data_root = dir.path().join("data").to_string_lossy().to_string();
        // SAFETY: the roots' bytes; no callbacks.
        let l = unsafe {
            margin_library_new(lib_root.as_ptr(), lib_root.len(), false, std::ptr::null_mut(), None, None, None, None)
        };
        // SAFETY: as above.
        let d = unsafe { margin_data_new(data_root.as_ptr(), data_root.len()) };
        let p = DataProfile::new("safari", "s-default");
        {
            let mut store = DataStore::new(dir.path().join("data"));
            let items = json!({ "settings": { "theme": "pixel", "archiveAfterHours": 6 } });
            let set = margin_core::library::vectors::data_set(items.as_object().expect("an object"));
            store.save(&p, margin_core::data::store::Stored::new(set, 0.0), None).expect("saved");
        }
        let seed = |picked: Value| {
            let ui = json!({ "archiveAfterHours": 24 });
            let themes = json!({ "arcadia": { "sidebarWidth": 280 } });
            let req = json!({ "picked": picked, "ui": ui, "uiThemes": themes, "at": 1.8e12 }).to_string();
            let mut n = 0;
            // SAFETY: the live library and data objects, the request's bytes.
            read(unsafe { margin_library_seed_settings(l, d, req.as_ptr(), req.len(), &mut n) }, n)
        };
        let gone = seed(json!({ "browser": "safari", "profile": "s-gone" }));
        assert_eq!(gone["seeded"], json!(false), "not read: not yet");
        assert_eq!(lib_call(l, json!({ "type": "settings.seeded" }))["seeded"], json!(false));
        let seeded = seed(json!({ "browser": "safari", "profile": "s-default" }));
        assert_eq!(seeded["counts"], json!({ "settings": 2, "themes": 1, "icons": 0 }), "{seeded}");
        assert_eq!(lib_call(l, json!({ "type": "settings.seeded" }))["seeded"], json!(true));
        assert_eq!(seed(Value::Null)["seeded"], json!(false), "once");
        let patch = json!({ "patch": { "theme": "material" } });
        let changed = lib_call(
            l,
            json!({ "type": "settings.perform", "kind": "updateSettings", "payload": patch, "at": 1.8e12 + 1.0 }),
        );
        assert_eq!(changed["changed"], json!(true));
        let drawn = lib_call(l, json!({ "type": "settings.drawn", "extra": { "defaultBrowser": false } }));
        let want = json!({ "archiveAfterHours": 24, "theme": "material", "themes": { "arcadia": { "sidebarWidth": 280 } }, "defaultBrowser": false });
        assert_eq!(drawn["settings"], want);
        let icons =
            json!({ "https://a.test": { "data": "data:image/png;base64,iVBORw0KGgoAAAA=", "href": "", "at": 5 } });
        assert_eq!(
            lib_call(l, json!({ "type": "icons.merge", "icons": icons, "at": 1.8e12 + 2.0 }))["taken"],
            json!(1)
        );
        let tail = lib_call(l, json!({ "type": "settings.tail" }));
        assert!(
            tail["tail"].as_str().is_some_and(|t| t.starts_with(r#""settings":{"#) && !t.contains("favicons")),
            "{tail}"
        );
        let tail = lib_call(l, json!({ "type": "icons.tail" }));
        assert!(tail["tail"].as_str().is_some_and(|t| t.starts_with(r#""favicons":{"https://a.test""#)), "{tail}");
        // SAFETY: from their news, freed once.
        unsafe {
            margin_data_free(d);
            margin_library_free(l);
        }
    }
}

// (With the Mac's sorter, libicucore's: on the Mac.)
#[cfg(all(test, target_os = "macos"))]
#[path = "library_tests.rs"]
mod library_tests;
