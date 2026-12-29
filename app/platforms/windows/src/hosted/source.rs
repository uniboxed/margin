//! What Margin's window draws from on Windows (the Mac's DataSetWindowSource and ShellHosted's `hostedProfile` and
//! `hostedTheme`, whose rules are margin-core's `session::window_source` and `session::app_settings`): Margin's own
//! settings, theme settings and site icons in the library's set (`app_settings`), seeded once from what a window drew
//! before (the browser profiles' lasting sets under the data root, read, with what was changed in Margin's Settings
//! over them: the kept file's, read once, left as it was), and the themes Margin has (imported: the core's
//! `ThemeStore`; built in: the packages beside the page, `BuiltinThemes`). The kept file still keeps the theme's
//! ground and asking before quit. Every choice is the core's. OS-neutral.

use std::path::{Path, PathBuf};

use margin_core::data::store::{DataProfile, DataStore, write_atomically};
use margin_core::data::themes::{BuiltinThemes, ThemeStore};
use margin_core::json::Object;
use margin_core::library::Library;
use margin_core::page::fill::{self, Rgba};
use margin_core::session::app_settings;
use margin_core::session::window_source::{self as ws, SetProfile, ThemePick};
use margin_core::shortcuts::{self, Bindings, Os};
use serde_json::{Map, Value, json};

/// The file the theme's ground and asking before quit are kept in, under Margin's folder (and, until the library's set
/// had them, the settings changed in Margin's Settings: read once for the seed, written back as they were read).
pub const KEPT: &str = "window-settings.json";

pub struct Source {
    sets: DataStore,
    kept: PathBuf,
    /// The settings changed in Margin's Settings before the library's set had them (the seed's), as read.
    ui: Object,
    ui_themes: Map<String, Value>,
    /// The theme's ground last known (kept beside the settings, as CSS the core's `fill::color` reads back exactly).
    ground: Option<Rgba>,
    /// Margin's quit asks first (the Mac's `MarginAskBeforeQuit`): on until Always quit is chosen.
    ask_before_quit: bool,
    themes: ThemeStore,
    builtin: BuiltinThemes,
}

impl Source {
    /// Over the data root (the profiles' sets), the kept file, the imported themes' folder and the built-in packages'.
    pub fn open(data: &Path, kept: PathBuf, themes: &Path, builtin: Option<PathBuf>) -> Source {
        let read: Value =
            std::fs::read(&kept).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null);
        let ui = read.get("settings").and_then(Value::as_object).map(ws::clean_settings).unwrap_or_default();
        let ui_themes = read.get("themes").map(ws::clean_theme_settings).unwrap_or_default();
        let ground = read.get("ground").and_then(Value::as_str).and_then(fill::color);
        let ask_before_quit = read.get("askBeforeQuit").and_then(Value::as_bool).unwrap_or(true);
        Source {
            sets: DataStore::new(data),
            kept,
            ui,
            ui_themes,
            ground,
            ask_before_quit,
            themes: ThemeStore::new(themes),
            builtin: BuiltinThemes::new(builtin),
        }
    }

    /// The profile whose set a window drew its settings from before the library's set had them
    /// (`window_source::hosted_profile`): the seed's.
    pub fn profile(&mut self) -> Option<DataProfile> {
        let list = self.sets.profiles(None);
        let sets: Vec<SetProfile> = list
            .iter()
            .map(|p| SetProfile {
                browser: p.browser.clone(),
                profile: p.profile.clone(),
                has_spaces: !self.values("spaces", p).is_empty(),
            })
            .collect();
        ws::hosted_profile(&sets, &[], None).map(|s| DataProfile::new(s.browser.as_str(), s.profile.as_str()))
    }

    fn values(&mut self, collection: &str, p: &DataProfile) -> Map<String, Value> {
        self.sets.load(p).map(|s| s.set.live_values(collection)).unwrap_or_default()
    }

    /// The settings seeded into the library's set once (`app_settings::seed_from_sets`): the picked profile's with the
    /// kept file's changes over them, every set's site icons. Said in the log; a set that can't be read now waits for a
    /// later start.
    pub fn seed(&mut self, lib: &Library, at: f64, say: &dyn Fn(&str)) {
        if app_settings::is_seeded(lib) {
            return;
        }
        let picked = self.profile();
        match app_settings::seed_from_sets(lib, &mut self.sets, picked.as_ref(), &self.ui, &self.ui_themes, at) {
            Some(n) => say(&format!(
                "settings seeded into Margin's own store from {}: {} setting(s), {} theme(s), {} site icon(s)",
                picked.map_or("Margin's own changes alone".to_owned(), |p| format!("{}'s set", p.browser)),
                n.settings,
                n.themes,
                n.icons
            )),
            None => say("settings not seeded yet: the profile's set couldn't be read"),
        }
    }

    /// The settings the window draws (`app_settings::drawn`: the library's set alone).
    pub fn settings(&self, lib: &Library) -> Object {
        app_settings::drawn(lib)
    }

    /// The keys Margin holds, from these settings (the ones its Settings page shows and edits): margin-core's
    /// `settings_bindings` for Windows, every rule there. Read at start and again at each change of them.
    pub fn key_bindings(&self, lib: &Library) -> Bindings {
        shortcuts::settings_bindings(&self.settings(lib), Os::Windows)
    }

    /// What each draw splices into the library's state: the settings and the site icons (`app_settings::tail`), with
    /// what Windows says now laid over the settings, never kept (`extra`: opening at sign-in).
    pub fn tail(&self, lib: &Library, extra: &Object) -> String {
        app_settings::tail(lib, extra)
    }

    /// The theme's package the window draws (`window_source::hosted_theme`), for the space it shows (`space`: that
    /// space's own theme). No copy's package on Windows: never a linked copy's.
    pub fn theme(&mut self, lib: &Library, space: Option<&str>) -> Option<String> {
        let chosen = self.settings(lib).get("theme").and_then(Value::as_str).map(str::to_owned);
        // (Which of the candidates Margin has, asked first: a built-in's package is read to know.)
        let candidates = [space, chosen.as_deref()];
        let had: Vec<&str> = candidates
            .into_iter()
            .flatten()
            .filter(|id| self.themes.has(id) || self.builtin.message(&lib.base_of(id)).is_some())
            .collect();
        let has = |id: &str| had.contains(&id);
        let pick = ws::hosted_theme(space, chosen.as_deref(), None, &has, &[]);
        match pick {
            ThemePick::Has(id) => self.themes.message(&id).or_else(|| self.builtin.message(&lib.base_of(&id))),
            ThemePick::Linked(_) => None,
            ThemePick::Arcadia => self.builtin.message("arcadia"),
        }
    }

    /// The themes Margin has, as Settings lists them.
    pub fn themes_list(&self) -> String {
        serde_json::to_string(&self.themes.list()).unwrap_or_else(|_| "[]".into())
    }

    /// The library told which imported themes there are (`Library::set_themes`), at start and as they change.
    pub fn say_themes(&self, lib: &Library) {
        let list = self.themes.list();
        lib.set_themes(list.iter().filter_map(|t| t.get("id")?.as_str()));
    }

    /// A theme the page checked and the person chose to use (`theme.save`), stored (the core's `ThemeStore::save`): its
    /// id and size; else why not, in words for the page.
    pub fn save_theme(&mut self, value: &Object, now_ms: f64) -> Result<(String, i64), String> {
        let entry = self.themes.save(value, now_ms).map_err(|e| e.to_string())?;
        let id = entry.get("id").and_then(Value::as_str).unwrap_or("").to_owned();
        Ok((id, entry.get("bytes").and_then(Value::as_i64).unwrap_or(0)))
    }

    /// A theme removed (`theme.remove`): whether one was; Margin's settings set back to Arcadia when it was the theme
    /// chosen (true then: what's drawn changed), and a space whose own it was to Margin's (`forgetTheme`).
    pub fn remove_theme(
        &mut self,
        lib: &Library,
        id: &str,
        at: f64,
        say: &dyn Fn(&str),
    ) -> Result<(bool, bool), String> {
        if !self.themes.remove(id).map_err(|e| e.to_string())? {
            return Ok((false, false));
        }
        let chosen = self.settings(lib).get("theme").and_then(Value::as_str) == Some(id);
        if chosen {
            let patch = serde_json::json!({ "patch": { "theme": "arcadia" } });
            self.perform(lib, "updateSettings", patch.as_object().unwrap_or(&Object::new()), at, say);
        }
        lib.perform("forgetTheme", &serde_json::json!({ "themeId": id }));
        Ok((true, chosen))
    }

    /// A settings request of the UI's (the core's `settings` route), kept in the library's set at `at` (ms)
    /// (`app_settings::perform`): true when what's drawn changed. Margin as the default browser (`defaultBrowser`) is
    /// Windows' own setting, asked of Windows (win32.rs `default_browser_asked`), never kept here.
    pub fn perform(&mut self, lib: &Library, kind: &str, payload: &Object, at: f64, _say: &dyn Fn(&str)) -> bool {
        app_settings::perform(lib, kind, &Value::Object(payload.clone()), at)
    }

    /// The theme's ground last known, from the last run (None: none known yet, a first launch).
    pub fn kept_ground(&self) -> Option<Rgba> {
        self.ground
    }

    /// The theme's ground as the core read it from the page's layout: kept for the next launch.
    pub fn keep_ground(&mut self, colour: Rgba, say: &dyn Fn(&str)) {
        self.ground = Some(colour);
        self.keep(say);
    }

    pub fn asks_before_quit(&self) -> bool {
        self.ask_before_quit
    }

    /// Always quit chosen: Margin's quit key quits at once from now on, kept.
    pub fn stop_asking(&mut self, say: &dyn Fn(&str)) {
        self.ask_before_quit = false;
        self.keep(say);
    }

    /// The file written whole: the ground and asking before quit (and the settings changed before the library's set
    /// had them, as they were read: never changed here).
    fn keep(&self, say: &dyn Fn(&str)) {
        let mut o = json!({ "settings": self.ui, "themes": self.ui_themes, "askBeforeQuit": self.ask_before_quit });
        // (As `color(srgb r g b / a)`, each component as Rust writes an f64: read back by `fill::color` exactly.)
        if let Some(c) = self.ground {
            o["ground"] = Value::String(format!("color(srgb {} {} {} / {})", c.r, c.g, c.b, c.a));
        }
        if let Err(e) = write_atomically(o.to_string().as_bytes(), &self.kept) {
            say(&format!("what Margin's window keeps wasn't written: {e}"));
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use margin_core::data::library::LibraryStore;
    use margin_core::data::set::{DataChange, DataItem, DataSet};
    use margin_core::data::store::Stored;
    use margin_core::library::LibraryHost;
    use margin_core::library::actions::Env;
    use margin_core::library::js::CodePointOrder;

    use super::*;

    const AT: f64 = 1_800_000_000_000.0;

    struct Host;

    impl LibraryHost for Host {
        fn env(&self) -> Env {
            Env { now: AT, ids: Vec::new() }
        }
        fn now(&self) -> f64 {
            AT
        }
        fn changed(&self, _collections: &BTreeSet<String>) {}
    }

    fn package(id: &str) -> String {
        json!({ "id": id, "manifest": "{}", "html": "<p>", "css": "", "files": {} }).to_string()
    }

    fn obj(v: Value) -> Object {
        v.as_object().cloned().unwrap()
    }

    fn source(dir: &Path) -> Source {
        let builtin = dir.join("app");
        std::fs::create_dir_all(&builtin).unwrap();
        std::fs::write(builtin.join("theme.arcadia.json"), package("arcadia")).unwrap();
        std::fs::write(builtin.join("theme.pixel.json"), package("pixel")).unwrap();
        Source::open(&dir.join("data"), dir.join(KEPT), &dir.join("themes"), Some(builtin))
    }

    /// The library's set as the runner opens it (`data\app`), written at once.
    fn library(dir: &Path) -> Library {
        let mut store = DataStore::new(dir.join("data").join("app")).flat();
        store.now = Box::new(|| AT);
        Library::new(LibraryStore::new(store), Box::new(Host), Box::new(CodePointOrder))
    }

    #[test]
    fn with_nothing_chosen_arcadia_and_no_settings() {
        let dir = tempfile::tempdir().unwrap();
        let (mut s, lib) = (source(dir.path()), library(dir.path()));
        assert_eq!(s.profile(), None);
        assert_eq!(s.settings(&lib), obj(json!({ "themes": {} })));
        assert_eq!(s.tail(&lib, &Object::new()), r#""settings":{"themes":{}},"favicons":{}"#);
        assert_eq!(s.theme(&lib, None), Some(package("arcadia")));
        assert_eq!(s.themes_list(), "[]");
    }

    #[test]
    fn a_change_of_settings_is_drawn_and_kept_in_the_librarys_set() {
        let dir = tempfile::tempdir().unwrap();
        let said = std::cell::RefCell::new(Vec::new());
        let say = |t: &str| said.borrow_mut().push(t.to_owned());
        let (mut s, lib) = (source(dir.path()), library(dir.path()));
        let patch = obj(json!({ "patch": { "theme": "pixel", "defaultBrowser": true } }));
        assert!(s.perform(&lib, "updateSettings", &patch, AT, &say));
        let theme = obj(json!({ "themeId": "pixel", "patch": { "scale": 2 } }));
        assert!(s.perform(&lib, "updateThemeSettings", &theme, AT, &say));
        assert!(!s.perform(&lib, "updateSettings", &obj(json!({ "patch": { "defaultBrowser": false } })), AT, &say));
        assert!(said.borrow().is_empty(), "Windows' own setting: asked of Windows by the runner, never kept here");
        assert_eq!(s.settings(&lib), obj(json!({ "theme": "pixel", "themes": { "pixel": { "scale": 2 } } })));
        // (The one chosen in Margin's Settings, a built-in Margin has.)
        assert_eq!(s.theme(&lib, None), Some(package("pixel")));
        // (A space's own theme first, when Margin has it; one it doesn't have: the chosen one.)
        assert_eq!(s.theme(&lib, Some("arcadia")), Some(package("arcadia")));
        assert_eq!(s.theme(&lib, Some("gone")), Some(package("pixel")));
        assert_eq!(source(dir.path()).settings(&library(dir.path())), s.settings(&lib), "kept across launches");
        assert!(!dir.path().join(KEPT).exists(), "never in the kept file");
    }

    // A theme removed: a space that had it as its own has Margin's from then on, what it wore in the theme gone kept for
    // it, should it come back (margin-core `forget_theme`).
    #[test]
    fn a_theme_removed_and_a_space_that_had_it_as_its_own() {
        let dir = tempfile::tempdir().unwrap();
        let (mut s, lib) = (source(dir.path()), library(dir.path()));
        let mine =
            json!({ "format": 2, "id": "mine", "manifest": r#"{"id":"mine"}"#, "html": "<p>", "css": "", "files": {} });
        s.save_theme(&obj(mine), AT).unwrap();
        let worn = json!({ "colors": ["#ff0000"], "wheel": "analogous", "intensity": 0.5, "texture": "grain", "amount": 0, "appearance": "auto" });
        let home =
            json!({ "name": "Home", "emoji": "", "color": "#ff0000", "order": 0, "theme": "mine", "background": worn });
        lib.apply(&[json!({ "collection": "spaces", "id": "s-1", "value": home })], AT);
        assert_eq!(s.remove_theme(&lib, "mine", AT + 1.0, &|_| {}), Ok((true, false)), "not the one chosen");
        let space = lib.live("spaces")["s-1"].clone();
        assert_eq!((space.get("theme"), space.get("background")), (None, None), "Margin's, with no background");
        assert_eq!(space["backgrounds"][0]["theme"], json!("mine"));
        assert_eq!(space["backgrounds"][0]["background"]["colors"], json!(["#ff0000"]));
    }

    // The keys Margin holds come from its own settings, the ones Settings edits (2026-12-01: Windows held the
    // defaults whatever was changed there): a key changed held, the old let go; kept across launches; Reset (`appKeys:
    // {}` and the Windows defaults) the defaults again.
    #[test]
    fn the_keys_held_follow_margins_own_settings() {
        use margin_core::shortcuts::{AppCommand, Combo, default_bindings};
        let dir = tempfile::tempdir().unwrap();
        let (mut s, lib) = (source(dir.path()), library(dir.path()));
        let command = |b: &Bindings, t: &str| Combo::parse(t).and_then(|c| b.get(&c).copied());
        assert_eq!(s.key_bindings(&lib), default_bindings(Os::Windows), "nothing changed: Windows' defaults");
        let nav = json!({ "nextTab": "Ctrl+Shift+KeyJ", "prevTab": "Ctrl+Alt+ArrowUp", "nextSpace": "Ctrl+Alt+ArrowRight", "prevSpace": "Ctrl+Alt+ArrowLeft" });
        assert!(s.perform(&lib, "updateSettings", &obj(json!({ "patch": { "shortcuts": nav } })), AT, &|_| {}));
        assert!(s.perform(
            &lib,
            "updateSettings",
            &obj(json!({ "patch": { "sidebarShortcut": "Alt+KeyK" } })),
            AT,
            &|_| {}
        ));
        let b = s.key_bindings(&lib);
        assert_eq!(command(&b, "Ctrl+Shift+KeyJ"), Some(AppCommand::NextTab), "the one changed: held");
        assert_eq!(command(&b, "Ctrl+Alt+ArrowDown"), None, "its default let go");
        assert_eq!(command(&b, "Alt+KeyK"), Some(AppCommand::ToggleSidebar));
        assert_eq!(command(&b, "Alt+KeyS"), None);
        assert_eq!(command(&b, "Ctrl+KeyT"), Some(AppCommand::Palette), "the palette's own");
        assert_eq!(source(dir.path()).key_bindings(&library(dir.path())), b, "kept across launches");
        let win = json!({ "nextTab": "Ctrl+Alt+ArrowDown", "prevTab": "Ctrl+Alt+ArrowUp", "nextSpace": "Ctrl+Alt+ArrowRight", "prevSpace": "Ctrl+Alt+ArrowLeft" });
        let reset = obj(json!({ "patch": { "sidebarShortcut": "Alt+KeyS", "shortcuts": win, "appKeys": {} } }));
        assert!(s.perform(&lib, "updateSettings", &reset, AT, &|_| {}));
        assert_eq!(s.key_bindings(&lib), default_bindings(Os::Windows), "Reset: the defaults again");
    }

    // Overlay retirement's C: the settings a window drew before (the picked profile's set with the kept file's changes
    // over them) seeded into the library's set once; the kept file left as it was.
    #[test]
    fn the_settings_drawn_before_are_seeded_once_and_the_kept_file_left_as_it_was() {
        let dir = tempfile::tempdir().unwrap();
        let kept = json!({ "settings": { "archiveAfterHours": 24 }, "themes": { "arcadia": { "sidebarWidth": 280 } }, "askBeforeQuit": true });
        std::fs::write(dir.path().join(KEPT), kept.to_string()).unwrap();
        {
            let mut sets = DataStore::new(dir.path().join("data"));
            let mut set = DataSet::new();
            let items = [
                ("spaces", "home", json!({ "name": "Home" })),
                ("settings", "theme", json!("pixel")),
                ("settings", "archiveAfterHours", json!(6)),
                (
                    "siteIcons",
                    "https://a.test",
                    json!({ "data": "data:image/png;base64,iVBORw0KGgoAAAA=", "href": "", "at": 5 }),
                ),
            ];
            let changes: Vec<DataChange> =
                items.iter().map(|(c, id, v)| DataChange::new(*c, *id, DataItem::live(5.0, v.clone()))).collect();
            set.merge(&changes);
            sets.save(&DataProfile::new("edge", "p-home"), Stored::new(set, 0.0), None).unwrap();
        }
        let said = std::cell::RefCell::new(Vec::new());
        let say = |t: &str| said.borrow_mut().push(t.to_owned());
        let (mut s, lib) = (source(dir.path()), library(dir.path()));
        s.seed(&lib, AT, &say);
        assert_eq!(
            s.settings(&lib),
            obj(json!({ "archiveAfterHours": 24, "theme": "pixel", "themes": { "arcadia": { "sidebarWidth": 280 } } }))
        );
        assert!(s.tail(&lib, &Object::new()).contains(r#""favicons":{"https://a.test""#), "every set's icons");
        assert_eq!(s.theme(&lib, None), Some(package("pixel")), "the set's theme, drawn as before");
        assert!(said.borrow()[0].contains("1 site icon(s)"), "{:?}", said.borrow());
        s.seed(&lib, AT, &say);
        assert_eq!(said.borrow().len(), 1, "once");
        // A change after: the library's; the kept file's settings as they were read.
        s.perform(&lib, "updateSettings", &obj(json!({ "patch": { "archiveAfterHours": 2 } })), AT + 1.0, &say);
        s.stop_asking(&say);
        let read: Value = serde_json::from_slice(&std::fs::read(dir.path().join(KEPT)).unwrap()).unwrap();
        assert_eq!(read["settings"], json!({ "archiveAfterHours": 24 }));
        assert_eq!(read["askBeforeQuit"], json!(false));
    }

    #[test]
    fn the_last_ground_kept_across_launches_beside_the_settings() {
        let dir = tempfile::tempdir().unwrap();
        let mut s = source(dir.path());
        assert_eq!(s.kept_ground(), None, "nothing known on a first launch");
        // (Not whole bytes: read back exactly, so the next launch's first layout isn't taken for a change.)
        let c = margin_core::page::fill::Rgba { r: 0.788_235_294_117_647_1, g: 0.123_456_789, b: 0.937_254_9, a: 1.0 };
        s.keep_ground(c, &|_| {});
        let again = source(dir.path());
        assert_eq!(again.kept_ground(), Some(c), "read back by the core's own colour reader");
    }

    #[test]
    fn asking_before_quit_on_until_always_quit_then_kept_off() {
        let dir = tempfile::tempdir().unwrap();
        let mut s = source(dir.path());
        assert!(s.asks_before_quit(), "on by default");
        s.stop_asking(&|_| {});
        assert!(!s.asks_before_quit());
        assert!(!source(dir.path()).asks_before_quit(), "kept across launches");
    }

    #[test]
    fn a_kept_file_read_within_the_cores_limits() {
        let dir = tempfile::tempdir().unwrap();
        let long = "x".repeat(600);
        std::fs::write(
            dir.path().join(KEPT),
            json!({ "settings": { "ok": 1, "themes": {}, "long": long }, "themes": "not an object" }).to_string(),
        )
        .unwrap();
        let s = source(dir.path());
        assert_eq!(s.ui, obj(json!({ "ok": 1 })));
        assert!(s.ui_themes.is_empty());
    }
}
