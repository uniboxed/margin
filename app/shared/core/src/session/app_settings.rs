//! Margin's own settings, theme settings and site icons, kept in the library's set (docs/DATA.md's shapes: `settings`,
//! one item per setting by its name; `themeSettings`, one per theme by its id; `siteIcons`, one per origin, `{ data,
//! href, at }`), the one place hosted mode keeps them on every OS (overlay retirement's C, 2026-12-02). Until then a
//! draw's settings were a browser profile's set with what was changed in Margin's window laid over them (the Mac's
//! defaults, Windows' `window-settings.json`), and its icons the profile set's.
//!
//! - A draw's settings are the store's alone; a setting deleted (its tombstone) is drawn as the UI's default.
//! - A change (`updateSettings`, `updateThemeSettings`) is kept by window_source.rs' rules, only what changed written.
//! - Site icons are taken in when newer than the one kept, sniffed by their bytes, within a budget.
//! - The settings drawn before this store are seeded once (`imports.settings`), only from a profile's set that's really
//!   there, never over what the store already had.
//!
//! They reach the UI through the state's tail. The library reads the profile's theme and the names of themes made here
//! (`LibState::theme_of`). A change of the profile's theme changes the spaces' backgrounds in the same save (`spaces_in`).

use std::collections::BTreeMap;

use base64::Engine;
use serde_json::{Map, Value};

use super::window_source::{
    clean_settings, clean_theme_settings, drawn_settings, update_settings, update_theme_settings,
};
use crate::data::store::{DataProfile, DataStore};
use crate::json::Object;
use crate::library::model::spaces;
use crate::library::state::profile_theme;
use crate::library::values::{self, Change};
use crate::library::{Library, changes, fields, made_themes};

pub const SETTINGS: &str = "settings";
pub const THEME_SETTINGS: &str = "themeSettings";
pub const SITE_ICONS: &str = "siteIcons";
/// The themes made here, one per theme by its id (`made-…`): `{ name, base, … }`, `base` the built-in one it's drawn with
/// (`Library::base_of`; library/made_themes.rs).
pub const MADE_THEMES: &str = "madeThemes";
/// The seed's marker: `imports.settings` (the import's own is `imports.done`).
pub const IMPORTS: &str = "imports";
pub const SEEDED: &str = "settings";
/// A site icon's image at most (its bytes, decoded): a real favicon is a few KB; 24 KB takes every icon the extension
/// keeps (extension/shared/icons.ts `MAX_STORED`, 24 KB of data: URL).
pub const ICON_BYTES: usize = 24 * 1024;
/// Every site icon's `data` together at most (the tail goes out with each draw): the oldest (`at`) out first.
pub const ICONS_BUDGET: usize = 4 * 1024 * 1024;
/// An icon's `href` kept at most (characters; longer: kept empty).
const HREF_MAX: usize = 2048;
/// Settings never kept: the OS's own, read at each draw (the default browser as macOS has it; opening at sign-in as the
/// OS has it registered: sign_in.rs; on the Mac, the browser web pages open in, kept in the app's own defaults, and what
/// each browser needs as the app read it: Settings › Browsers; what macOS is being asked: `defaultBrowserPending`; Margin's
/// own updates, and what was asked of them: updates/mod.rs keeps its own; whether its error reports are sent, which is this
/// computer's alone: ErrorReports.swift).
const NEVER_KEPT: [&str; 10] = [
    "defaultBrowser",
    "defaultBrowserPending",
    super::sign_in::SETTING,
    super::sign_in::TURNED_OFF,
    "webBrowser",
    "browserSetup",
    "updates",
    "updateChannel",
    "updateDownloads",
    "errorReports",
];

/// The settings a window draws: the store's, each theme's under `themes` (keys in their ids' order, `themes` last).
pub fn drawn(lib: &Library) -> Object {
    let mut s = lib.live(SETTINGS);
    s.remove("themes");
    s.insert("themes".into(), Value::Object(lib.live(THEME_SETTINGS)));
    s
}

/// The state's tail (`Library::state_text_for`): `"settings":{…},"favicons":{…}`, `extra` laid over the settings and
/// never kept (the Mac's `defaultBrowser`).
pub fn tail(lib: &Library, extra: &Object) -> String {
    format!("{},{}", settings_tail(lib, extra), icons_tail(lib))
}

/// Its settings (`"settings":{…}`, and the themes made here, when there are any: `"madeThemes":[…]`): the Mac says the icons apart, only when they changed (MarginWindowController `sendState`).
pub fn settings_tail(lib: &Library, extra: &Object) -> String {
    let mut s = drawn(lib);
    for (k, v) in extra {
        if k != "themes" {
            s.insert(k.clone(), v.clone());
        }
    }
    let made = made_themes::listed(lib);
    if made.is_empty() {
        return format!("\"settings\":{}", Value::Object(s));
    }
    format!("\"settings\":{},\"madeThemes\":{}", Value::Object(s), Value::Array(made))
}

/// As Margin opens, after [`seed_once`] and once what can be changed of a theme is known (library/fields.rs `set`): the
/// themes' lists and their settings brought into line (library/changes.rs `start`). True: something was written.
pub fn start(lib: &Library) -> bool {
    changes::start(lib)
}

/// Its site icons (`"favicons":{…}`).
pub fn icons_tail(lib: &Library) -> String {
    format!("\"favicons\":{}", Value::Object(lib.live(SITE_ICONS)))
}

/// A change made in Margin's Settings (`updateSettings { patch }`, `updateThemeSettings { themeId, patch }`), kept at
/// `at` (ms): only the items that changed written; a setting the rules drop (a null, a value past their limits) is
/// deleted, so it's drawn as its default. Another theme: the spaces with none of their own change to it in the same
/// save, each with the background it had there (library/model/spaces.rs `wear`). Each setting is also a row
/// of the list of changes, taken back there or with Margin's undo (library/changes.rs; `by: "asked"`, `wish`, `chat`
/// in the payload: Ask's). True: something changed. Any other
/// kind: nothing.
pub fn perform(lib: &Library, kind: &str, payload: &Value, at: f64) -> bool {
    let patch = payload.get("patch").and_then(Value::as_object).cloned().unwrap_or_default();
    let table = fields::now();
    let entries = match kind {
        "updateSettings" => {
            // A page may change preferences, never the start decision or what the app already asked macOS.
            let mut now = lib.live(SETTINGS);
            now.remove("firstStart");
            // Undo on a card can come much later. Keep anything changed since, just as the list and ⌘Z do.
            let after = payload.get("after").and_then(Value::as_object);
            let still = |k: &str| {
                after.is_none_or(|a| a.get(k).is_some_and(|v| fields::same(now.get(k).unwrap_or(&Value::Null), v)))
            };
            let patch: Object = patch
                .into_iter()
                .filter(|(k, _)| k != "firstStart" && !NEVER_KEPT.contains(&k.as_str()) && still(k))
                .collect();
            if patch.is_empty() {
                return false;
            }
            let next = update_settings(&now, &patch);
            let mut entries = diff(SETTINGS, &now, &next);
            if entries.is_empty() {
                return false;
            }
            let (rows, undo) = changes::settings_by_hand(lib, table.as_deref(), &now, &next, payload, at);
            entries.extend(rows);
            if now.get("theme") != next.get("theme") {
                entries.extend(spaces_in(lib, next.get("theme")).iter().map(Change::to_json));
            }
            if lib.apply(&entries, at).changed.is_empty() {
                return false;
            }
            if let Some(undo) = undo {
                lib.keep_undo(undo, "", payload, at);
            }
            return true;
        }
        "updateThemeSettings" => {
            let Some(theme) = payload.get("themeId").and_then(Value::as_str).filter(|t| !t.is_empty()) else {
                return false;
            };
            // (Undo on a card, as above: what's been changed since is kept.)
            let now = lib.live(THEME_SETTINGS);
            let its = now.get(theme);
            let after = payload.get("after").and_then(Value::as_object);
            let kept = |k: &str| its.and_then(|t| t.get(k)).unwrap_or(&Value::Null);
            let patch: Object =
                patch.into_iter().filter(|(k, _)| after.is_none_or(|a| a.get(k) == Some(kept(k)))).collect();
            // (Its options are its list's: the change is a row there, and these are what the rows make.)
            if let Some(t) = table {
                return changes::by_hand(lib, t, theme, &patch, payload, at);
            }
            diff(THEME_SETTINGS, &now, &update_theme_settings(&now, theme, &patch))
        }
        _ => return false,
    };
    !entries.is_empty() && !lib.apply(&entries, at).changed.is_empty()
}

/// The spaces' entries once the profile's theme is `theme` (`None`: Arcadia); none when it is already.
pub(crate) fn spaces_in(lib: &Library, value: Option<&Value>) -> Vec<Change> {
    let theme = profile_theme(value);
    let s = lib.state();
    if s.theme == theme {
        return Vec::new();
    }
    values::diff(&s, &spaces::set_profile_theme(&s, theme))
}

/// The entries that make `now` into `next`: each value that's new or different, each id gone deleted.
fn diff(collection: &str, now: &Object, next: &Object) -> Vec<Value> {
    let mut out = Vec::new();
    for (id, v) in next {
        if now.get(id) != Some(v) {
            out.push(serde_json::json!({ "collection": collection, "id": id, "value": v }));
        }
    }
    for id in now.keys().filter(|id| !next.contains_key(*id)) {
        out.push(serde_json::json!({ "collection": collection, "id": id, "deleted": true }));
    }
    out
}

// ---- site icons ----

/// An image's type from its bytes (extension/shared/icons.ts `sniffType`): png, ico, gif, jpeg, webp, svg; None: not an
/// image (a server's HTML error page sent as an icon).
pub fn sniff(bytes: &[u8]) -> Option<&'static str> {
    let starts = |sig: &[u8]| bytes.starts_with(sig);
    if starts(&[0x89, 0x50, 0x4e, 0x47]) {
        return Some("image/png");
    }
    if starts(&[0x00, 0x00, 0x01, 0x00]) {
        return Some("image/x-icon");
    }
    if starts(&[0x47, 0x49, 0x46, 0x38]) {
        return Some("image/gif");
    }
    if starts(&[0xff, 0xd8, 0xff]) {
        return Some("image/jpeg");
    }
    if starts(&[0x52, 0x49, 0x46, 0x46]) && bytes.get(8..12) == Some(b"WEBP") {
        return Some("image/webp");
    }
    // Text: a UTF-8 byte-order mark and whitespace skipped (its first 256 bytes, as the extension reads them).
    let head = &bytes[..bytes.len().min(256)];
    let head = head.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(head);
    let head: String = head.iter().map(|b| char::from(*b)).collect::<String>().trim_start().to_lowercase();
    (head.starts_with("<svg") || (head.starts_with("<?xml") && head.contains("<svg"))).then_some("image/svg+xml")
}

/// A `data:image/…` URL's bytes (base64, or percent-encoded text), at most [`ICON_BYTES`]; None: not one.
fn data_bytes(url: &str) -> Option<Vec<u8>> {
    let rest = url.get(..11).filter(|p| p.eq_ignore_ascii_case("data:image/")).map(|_| &url[11..])?;
    let (meta, body) = rest.split_once(',')?;
    let bytes = if meta.to_ascii_lowercase().ends_with(";base64") {
        // (A body far past the cap is never decoded.)
        if body.len() > ICON_BYTES * 4 / 3 + 4 {
            return None;
        }
        base64::engine::general_purpose::STANDARD.decode(body.trim_end()).ok()?
    } else {
        percent_decoded(body)?
    };
    (bytes.len() <= ICON_BYTES).then_some(bytes)
}

fn percent_decoded(s: &str) -> Option<Vec<u8>> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if out.len() > ICON_BYTES {
            return None;
        }
        if b[i] == b'%' {
            let hex = std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    Some(out)
}

/// A site's origin as an icon's id: `http(s)://host[:port]`, nothing after it.
fn origin_ok(o: &str) -> bool {
    let rest = o.strip_prefix("https://").or_else(|| o.strip_prefix("http://"));
    rest.is_some_and(|r| !r.is_empty() && !r.contains(['/', '?', '#', ' ']) && o.chars().count() <= 256)
}

/// An icon as it's kept (`{ data, href, at }`), None: not one (its bytes not an image, past its cap, no time).
fn icon(v: &Value) -> Option<(Value, f64)> {
    let data = v.get("data").and_then(Value::as_str)?;
    let at = v.get("at").and_then(Value::as_f64).filter(|a| a.is_finite() && *a >= 0.0)?;
    sniff(&data_bytes(data)?)?;
    let href = v.get("href").and_then(Value::as_str).filter(|h| h.chars().count() <= HREF_MAX).unwrap_or("");
    Some((serde_json::json!({ "data": data, "href": href, "at": at }), at))
}

fn icon_at(v: &Value) -> f64 {
    v.get("at").and_then(Value::as_f64).unwrap_or(0.0)
}

fn icon_size(v: &Value) -> usize {
    v.get("data").and_then(Value::as_str).map_or(0, str::len)
}

/// Site icons (`{ origin: { data, href, at } }`, a linked copy's or a profile set's) taken in at `at` (ms): each one
/// newer (`at`) than the one kept, or than its deletion; then, past [`ICONS_BUDGET`], the oldest out (deleted) first.
/// How many were taken.
pub fn merge_icons(lib: &Library, icons: &Map<String, Value>, at: f64) -> usize {
    let mut all: BTreeMap<String, Value> = lib.live(SITE_ICONS).into_iter().collect();
    let mut taken: BTreeMap<String, Value> = BTreeMap::new();
    for (origin, v) in icons {
        if !origin_ok(origin) {
            continue;
        }
        let Some((kept, when)) = icon(v) else { continue };
        let newer = match all.get(origin) {
            Some(old) => when > icon_at(old),
            // (Deleted: only an icon fetched after its deletion comes back.)
            None => lib.item_time(SITE_ICONS, origin).is_none_or(|t| when > t),
        };
        if newer {
            all.insert(origin.clone(), kept.clone());
            taken.insert(origin.clone(), kept);
        }
    }
    let mut total: usize = all.values().map(icon_size).sum();
    let mut out: Vec<String> = Vec::new();
    if total > ICONS_BUDGET {
        let mut by_age: Vec<(&String, &Value)> = all.iter().collect();
        by_age.sort_by(|a, b| icon_at(a.1).total_cmp(&icon_at(b.1)).then_with(|| a.0.cmp(b.0)));
        for (origin, v) in by_age {
            if total <= ICONS_BUDGET {
                break;
            }
            total -= icon_size(v);
            out.push(origin.clone());
        }
    }
    let mut entries: Vec<Value> = Vec::new();
    for (origin, v) in &taken {
        if !out.contains(origin) {
            entries.push(serde_json::json!({ "collection": SITE_ICONS, "id": origin, "value": v }));
        }
    }
    for origin in out.iter().filter(|o| !taken.contains_key(*o)) {
        entries.push(serde_json::json!({ "collection": SITE_ICONS, "id": origin, "deleted": true }));
    }
    let count = taken.keys().filter(|o| !out.contains(o)).count();
    if !entries.is_empty() {
        lib.apply(&entries, at);
    }
    count
}

// ---- the seed ----

/// The browser profile whose set a window drew its settings from before this store (window_source.rs
/// `hosted_profile`), as the platform has it at the seed.
pub enum Picked<'a> {
    /// A set exists but isn't read yet (the Mac's DataSets before its first read; a set that couldn't be read): no
    /// seed now, so a start that can't see the person's settings never stands in for them.
    Loading,
    /// No set to draw from (a fresh install, or none with spaces): what was changed in Margin's window alone.
    None,
    /// The picked set's `settings` and `themeSettings`, read.
    Loaded { settings: &'a Object, theme_settings: &'a Object },
}

/// What the seed brought (its marker's counts).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Seeded {
    pub settings: usize,
    pub themes: usize,
    pub icons: usize,
}

/// Whether the seed ran (`imports.settings` is there).
pub fn is_seeded(lib: &Library) -> bool {
    lib.item(IMPORTS, SEEDED).is_some_and(|v| v.is_object())
}

/// The settings as a window drew them before this store, seeded into it once at `at` (ms): the picked set's with what
/// was changed in Margin's window over them (`ui`, `ui_themes`), each kept by the rules' limits, only where the store
/// never had that setting (a change made since, or a deletion, stays); every set's icons (`icons`, by [`merge_icons`]);
/// its marker last, with the settings. None: it ran already, or the set isn't read yet ([`Picked::Loading`]).
pub fn seed_once(
    lib: &Library,
    picked: Picked,
    ui: &Object,
    ui_themes: &Map<String, Value>,
    icons: &[Map<String, Value>],
    at: f64,
) -> Option<Seeded> {
    if is_seeded(lib) {
        return None;
    }
    let empty = Object::new();
    let (set, set_themes, from) = match picked {
        Picked::Loading => return None,
        Picked::None => (&empty, &empty, "none"),
        Picked::Loaded { settings, theme_settings } => (settings, theme_settings, "set"),
    };
    let mut seen = Seeded::default();
    for list in icons {
        seen.icons += merge_icons(lib, list, at);
    }
    let mut drawn = drawn_settings(set, set_themes, ui, ui_themes);
    let themes = clean_theme_settings(&drawn.remove("themes").unwrap_or(Value::Null));
    let drawn: Object = drawn.into_iter().filter(|(k, _)| !NEVER_KEPT.contains(&k.as_str())).collect();
    let settings = clean_settings(&drawn);
    let mut entries: Vec<Value> = Vec::new();
    for (collection, values, n) in
        [(SETTINGS, &settings, &mut seen.settings), (THEME_SETTINGS, &themes, &mut seen.themes)]
    {
        for (id, v) in values {
            if lib.item_time(collection, id).is_none() {
                entries.push(serde_json::json!({ "collection": collection, "id": id, "value": v }));
                *n += 1;
            }
        }
    }
    entries.push(serde_json::json!({
        "collection": IMPORTS, "id": SEEDED,
        "value": { "at": at, "from": from, "settings": seen.settings, "themes": seen.themes, "icons": seen.icons },
    }));
    lib.apply(&entries, at);
    Some(seen)
}

/// [`seed_once`] over the profiles' sets as the platform keeps them (`sets`: Windows' data root, the Mac's DataSets
/// store): the picked one (`picked`, `window_source::hosted_profile`'s; None: none) read for its settings, or
/// [`Picked::Loading`] when it can't be read now; every set's site icons.
pub fn seed_from_sets(
    lib: &Library,
    sets: &mut DataStore,
    picked: Option<&DataProfile>,
    ui: &Object,
    ui_themes: &Map<String, Value>,
    at: f64,
) -> Option<Seeded> {
    if is_seeded(lib) {
        return None;
    }
    let read = picked.map(|p| sets.load(p).map(|s| (s.set.live_values(SETTINGS), s.set.live_values(THEME_SETTINGS))));
    let icons: Vec<Map<String, Value>> = sets
        .profiles(None)
        .iter()
        .filter_map(|p| sets.load(p).map(|s| s.set.live_values(SITE_ICONS)))
        .filter(|m| !m.is_empty())
        .collect();
    let chosen = match &read {
        None => Picked::None,
        Some(None) => Picked::Loading,
        Some(Some((settings, theme_settings))) => Picked::Loaded { settings, theme_settings },
    };
    seed_once(lib, chosen, ui, ui_themes, &icons, at)
}

#[cfg(test)]
#[path = "app_settings_tests.rs"]
mod tests;
