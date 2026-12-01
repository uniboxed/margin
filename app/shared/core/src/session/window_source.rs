//! What Margin's own window draws from (docs/CORE-REFACTOR.md; moved from the Mac's ShellHosted.swift
//! `hostedProfile`/`hostedTheme` and its `DataSetWindowSource`, SettingsKeeper and ThemeSettingsKeeper, 2026-11-30, so
//! Windows' margin.exe draws by the same rules): which browser profile's set the window's settings come from, which
//! theme it draws, and its settings: the set's with what was changed in Margin's own Settings laid over them, kept
//! across launches within limits. The platform reads the sets, the links and the themes it has, and keeps the changed
//! settings where it keeps things (the Mac: its defaults); every choice here is the core's.

use serde_json::{Map, Value};

use crate::json::Object;

/// A browser profile's lasting data set as the platform has it: its browser, its profile, whether it has spaces.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SetProfile {
    pub browser: String,
    pub profile: String,
    pub has_spaces: bool,
}

impl SetProfile {
    fn key(&self) -> String {
        format!("{}:{}", self.browser, self.profile)
    }
}

/// The profile whose set Margin's window draws: of those with spaces (in their keys' order, `browser:profile`), a linked
/// copy's first; else the browser Margin was last linked with; else the first; None: none has spaces.
pub fn hosted_profile<'a>(
    sets: &'a [SetProfile],
    linked: &[(String, String)],
    last_browser: Option<&str>,
) -> Option<&'a SetProfile> {
    let mut with: Vec<&SetProfile> = sets.iter().filter(|s| s.has_spaces).collect();
    with.sort_by_key(|s| s.key());
    if let Some(p) = with.iter().find(|s| linked.iter().any(|(b, p)| *b == s.browser && *p == s.profile)) {
        return Some(p);
    }
    with.iter().find(|s| Some(s.browser.as_str()) == last_browser).or(with.first()).copied()
}

/// The theme Margin's window draws, as a choice of where its package comes from (the platform loads it).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ThemePick {
    /// A theme Margin has (imported or built in), by its id.
    Has(String),
    /// A linked copy's package (its link's key): nothing chosen that Margin has.
    Linked(String),
    /// Arcadia, bundled with the page.
    Arcadia,
}

/// Which theme: the window's space's own (`space`), when Margin has it; else the one chosen in Margin's Settings
/// (`chosen`), else the profile's set's (`profile`), when Margin has it; else the first linked copy's package (its key in
/// order) when one has one; else Arcadia. (Never "nothing": a window that drew another space's theme must be told to
/// draw Arcadia again.) `has`: whether Margin has a theme of that id; `linked`: each linked copy's key, whether it sent
/// a theme package.
pub fn hosted_theme(
    space: Option<&str>,
    chosen: Option<&str>,
    profile: Option<&str>,
    has: &dyn Fn(&str) -> bool,
    linked: &[(String, bool)],
) -> ThemePick {
    if let Some(own) = space.filter(|t| has(t)) {
        return ThemePick::Has(own.to_string());
    }
    if let Some(c) = chosen.or(profile).filter(|t| has(t)) {
        return ThemePick::Has(c.to_string());
    }
    let mut keys: Vec<&(String, bool)> = linked.iter().filter(|(_, sent)| *sent).collect();
    keys.sort_by(|a, b| a.0.cmp(&b.0));
    keys.first().map_or(ThemePick::Arcadia, |(k, _)| ThemePick::Linked(k.clone()))
}

/// Whose key settings Margin's keys follow while it hosts: of the browsers' copies linked now (their link's key, up,
/// whether they sent any), the first by key that's up and sent some; None: the defaults.
pub fn keys_copy(copies: &[(String, bool, bool)]) -> Option<&str> {
    let mut up: Vec<&(String, bool, bool)> = copies.iter().filter(|(_, up, has)| *up && *has).collect();
    up.sort_by(|a, b| a.0.cmp(&b.0));
    up.first().map(|(k, _, _)| k.as_str())
}

/// The settings Margin's window draws: the set's (`set`, with each theme's own from the set under `themes`:
/// `set_themes`) with what was changed in Margin's Settings over them (`ui`, and each theme's: `ui_themes`).
pub fn drawn_settings(set: &Object, set_themes: &Object, ui: &Object, ui_themes: &Map<String, Value>) -> Object {
    let mut s = set.clone();
    s.insert("themes".into(), Value::Object(set_themes.clone()));
    if ui.is_empty() && ui_themes.is_empty() {
        return s;
    }
    for (k, v) in ui {
        s.insert(k.clone(), v.clone());
    }
    let mut themes = match s.remove("themes") {
        Some(Value::Object(t)) => t,
        _ => Map::new(),
    };
    for (id, patch) in ui_themes {
        let Value::Object(patch) = patch else { continue };
        let mut own = match themes.remove(id) {
            Some(Value::Object(o)) => o,
            _ => Map::new(),
        };
        for (k, v) in patch {
            own.insert(k.clone(), v.clone());
        }
        themes.insert(id.clone(), Value::Object(own));
    }
    s.insert("themes".into(), Value::Object(themes));
    s
}

/// A change of Margin's Settings (`updateSettings`'s patch) over what was changed before: its keys, `themes` never
/// (each theme's are `update_theme_settings`'). Kept: `clean_settings`'.
pub fn update_settings(ui: &Object, patch: &Object) -> Object {
    let mut out = ui.clone();
    for (k, v) in patch {
        if k != "themes" {
            out.insert(k.clone(), v.clone());
        }
    }
    clean_settings(&out)
}

/// A change of a theme's own settings (`updateThemeSettings`) over what was changed before. Kept:
/// `clean_theme_settings`'.
pub fn update_theme_settings(ui_themes: &Map<String, Value>, theme: &str, patch: &Object) -> Map<String, Value> {
    let mut out = ui_themes.clone();
    let mut own = match out.remove(theme) {
        Some(Value::Object(o)) => o,
        _ => Map::new(),
    };
    for (k, v) in patch {
        own.insert(k.clone(), v.clone());
    }
    out.insert(theme.to_string(), Value::Object(own));
    clean_theme_settings(&Value::Object(out))
}

fn chars(s: &str) -> usize {
    s.chars().count()
}

/// Settings whose value is an object of strings: Settings' keyboard shortcuts (app/shared/ui/settings-form.ts), each a
/// field's id → its combination ('' an app key off).
const STRING_MAPS: [&str; 2] = ["shortcuts", "appKeys"];

/// One of [`STRING_MAPS`]' values as it's kept: at most 50 entries, keys up to 60 characters, strings up to 200; None:
/// not that shape (dropped whole).
fn string_map(v: &Value) -> Option<Value> {
    let Value::Object(map) = v else { return None };
    let ok = map.len() <= 50 && map.iter().all(|(k, v)| chars(k) <= 60 && v.as_str().is_some_and(|s| chars(s) <= 200));
    ok.then(|| v.clone())
}

/// The settings changed in Margin's Settings as they're kept: at most 100 (by key), keys up to 60 characters, never
/// `themes`; numbers and switches, strings up to 500 characters, lists of up to 500 such strings; and the shortcuts
/// (`shortcuts`, `appKeys`: [`string_map`]).
pub fn clean_settings(raw: &Object) -> Object {
    let mut keys: Vec<&String> = raw.keys().collect();
    keys.sort();
    let mut out = Object::new();
    for k in keys.into_iter().take(100) {
        if chars(k) > 60 || k == "themes" {
            continue;
        }
        let kept = match &raw[k] {
            // (The shortcuts: only their own shape.)
            v if STRING_MAPS.contains(&k.as_str()) => string_map(v),
            v @ (Value::Number(_) | Value::Bool(_)) => Some(v.clone()),
            Value::String(s) if chars(s) <= 500 => Some(Value::String(s.clone())),
            Value::Array(list) => {
                let strings: Vec<&str> = list.iter().filter_map(Value::as_str).filter(|s| chars(s) <= 500).collect();
                (strings.len() == list.len() && strings.len() <= 500)
                    .then(|| Value::Array(strings.into_iter().map(|s| Value::String(s.to_string())).collect()))
            }
            _ => None,
        };
        if let Some(v) = kept {
            out.insert(k.clone(), v);
        }
    }
    out
}

/// Each theme's own settings changed in Margin's window as they're kept: at most 50 themes (by id, ids up to 60
/// characters) of at most 50 settings each (by key, keys up to 60): numbers, switches, strings up to 200 characters.
/// A theme left with none is dropped.
pub fn clean_theme_settings(raw: &Value) -> Map<String, Value> {
    let Value::Object(raw) = raw else { return Map::new() };
    let mut ids: Vec<&String> = raw.keys().collect();
    ids.sort();
    let mut out = Map::new();
    for id in ids.into_iter().take(50) {
        let Value::Object(values) = &raw[id] else { continue };
        if chars(id) > 60 {
            continue;
        }
        let mut keys: Vec<&String> = values
            .iter()
            .filter(|(k, v)| {
                chars(k) <= 60
                    && match v {
                        Value::Number(_) | Value::Bool(_) => true,
                        Value::String(s) => chars(s) <= 200,
                        _ => false,
                    }
            })
            .map(|(k, _)| k)
            .collect();
        keys.sort();
        let kept: Map<String, Value> = keys.into_iter().take(50).map(|k| (k.clone(), values[k].clone())).collect();
        if !kept.is_empty() {
            out.insert(id.clone(), Value::Object(kept));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn obj(v: Value) -> Object {
        v.as_object().cloned().unwrap_or_default()
    }

    fn set(b: &str, p: &str, spaces: bool) -> SetProfile {
        SetProfile { browser: b.into(), profile: p.into(), has_spaces: spaces }
    }

    #[test]
    fn the_window_draws_a_linked_copys_set_else_the_last_browsers_else_the_first_with_spaces() {
        let sets = [
            set("safari", "P2", true),
            set("chrome", "Default", true),
            set("safari", "P1", true),
            set("edge", "E", false),
        ];
        let pick = |linked: &[(&str, &str)], last: Option<&str>| {
            let linked: Vec<(String, String)> = linked.iter().map(|(b, p)| (b.to_string(), p.to_string())).collect();
            hosted_profile(&sets, &linked, last).map(SetProfile::key)
        };
        assert_eq!(pick(&[("safari", "P2")], Some("chrome")).as_deref(), Some("safari:P2"), "a linked copy's first");
        assert_eq!(
            pick(&[("safari", "P2"), ("safari", "P1")], None).as_deref(),
            Some("safari:P1"),
            "in the keys' order"
        );
        assert_eq!(pick(&[("edge", "E")], Some("safari")).as_deref(), Some("safari:P1"), "a set with no spaces never");
        assert_eq!(pick(&[], Some("chrome")).as_deref(), Some("chrome:Default"), "the browser last linked");
        assert_eq!(pick(&[], None).as_deref(), Some("chrome:Default"), "else the first");
        assert_eq!(hosted_profile(&[set("edge", "E", false)], &[], None), None, "none with spaces");
    }

    #[test]
    fn the_theme_is_the_spaces_else_the_chosen_else_a_linked_copys_else_arcadia() {
        let has = |t: &str| ["pixel", "material", "mine"].contains(&t);
        let linked =
            [("safari:P2".to_string(), true), ("safari:P1".to_string(), true), ("chrome:D".to_string(), false)];
        let pick =
            |space, chosen, profile, linked: &[(String, bool)]| hosted_theme(space, chosen, profile, &has, linked);
        assert_eq!(
            pick(Some("pixel"), Some("material"), None, &linked),
            ThemePick::Has("pixel".into()),
            "the space's own"
        );
        assert_eq!(
            pick(Some("gone"), Some("material"), None, &linked),
            ThemePick::Has("material".into()),
            "removed since: the next down"
        );
        assert_eq!(pick(None, None, Some("mine"), &linked), ThemePick::Has("mine".into()), "the profile's set's");
        assert_eq!(
            pick(None, Some("gone"), Some("mine"), &linked),
            ThemePick::Linked("safari:P1".into()),
            "the chosen one gone: a linked copy's, by key"
        );
        assert_eq!(
            pick(None, None, None, &[("chrome:D".into(), false)]),
            ThemePick::Arcadia,
            "nothing: Arcadia, never none"
        );
    }

    #[test]
    fn margins_keys_follow_the_first_linked_copy_by_key_that_sent_some() {
        let c = |k: &str, up: bool, has: bool| (k.to_string(), up, has);
        assert_eq!(keys_copy(&[c("safari:b", true, true), c("safari:a", true, true)]), Some("safari:a"));
        assert_eq!(
            keys_copy(&[c("safari:a", false, true), c("safari:b", true, true)]),
            Some("safari:b"),
            "a link down: not it"
        );
        assert_eq!(
            keys_copy(&[c("safari:a", true, false), c("chrome:b", true, true)]),
            Some("chrome:b"),
            "none sent: not it"
        );
        assert_eq!(keys_copy(&[]), None);
    }

    #[test]
    fn the_drawn_settings_are_the_sets_with_margins_own_changes_over_them() {
        let s = drawn_settings(
            &obj(json!({ "sidebarPinnedOpen": true, "theme": "arcadia" })),
            &obj(json!({ "arcadia": { "sidebarWidth": 260, "x": 1 } })),
            &obj(json!({ "sidebarPinnedOpen": false })),
            &obj(json!({ "arcadia": { "sidebarWidth": 300 }, "pixel": { "y": "z" } })),
        );
        assert_eq!(
            Value::Object(s),
            json!({ "sidebarPinnedOpen": false, "theme": "arcadia", "themes": { "arcadia": { "sidebarWidth": 300, "x": 1 }, "pixel": { "y": "z" } } })
        );
        let plain = drawn_settings(&obj(json!({ "a": 1 })), &Map::new(), &Map::new(), &Map::new());
        assert_eq!(
            Value::Object(plain),
            json!({ "a": 1, "themes": {} }),
            "nothing changed: the set's, with its themes"
        );
    }

    #[test]
    fn settings_changed_are_kept_within_their_limits() {
        let raw = obj(json!({
            "ok": true, "n": 3.5, "s": "x".repeat(500), "long": "x".repeat(501), "themes": { "a": 1 },
            "list": ["a", "b"], "badList": ["a", 1], "obj": { "a": 1 }, "k".repeat(61): 1,
        }));
        let kept = clean_settings(&raw);
        let mut keys: Vec<&str> = kept.keys().map(String::as_str).collect();
        keys.sort();
        assert_eq!(keys, ["list", "n", "ok", "s"]);
        let many = obj(Value::Object((0..120).map(|i| (format!("k{i:03}"), json!(i))).collect()));
        assert_eq!(clean_settings(&many).len(), 100, "at most 100, the first by key");
        assert!(clean_settings(&many).contains_key("k099") && !clean_settings(&many).contains_key("k100"));
        let up = update_settings(&obj(json!({ "a": 1 })), &obj(json!({ "b": 2, "themes": { "x": 1 } })));
        assert_eq!(Value::Object(up), json!({ "a": 1, "b": 2 }), "a patch's themes never");
    }

    // Settings' keyboard shortcuts (app/shared/ui/settings-form.ts saveField, Reset shortcuts): `shortcuts` and `appKeys`,
    // each an object of a field's id → its combination ('' an app key off; `{}` all back to their defaults), kept.
    #[test]
    fn shortcuts_changed_in_settings_are_kept() {
        let nav = json!({ "nextTab": "Ctrl+Alt+KeyN", "prevTab": "Alt+Meta+ArrowUp", "nextSpace": "Alt+Meta+ArrowRight", "prevSpace": "Alt+Meta+ArrowLeft" });
        let app = json!({ "togglePin": "", "itemDigits": "Alt+Meta+Digit1", "copyUrl": "Shift+Meta+KeyC" });
        let ui = update_settings(&obj(json!({ "sidebarPinnedOpen": true })), &obj(json!({ "shortcuts": nav })));
        let ui = update_settings(&ui, &obj(json!({ "appKeys": app })));
        assert_eq!(ui["shortcuts"], nav, "the navigation keys, read back");
        assert_eq!(ui["appKeys"], app, "Margin.app's own, one turned off");
        let drawn = drawn_settings(
            &obj(json!({ "shortcuts": { "nextTab": "Alt+Meta+ArrowDown" } })),
            &Map::new(),
            &ui,
            &Map::new(),
        );
        assert_eq!(drawn["shortcuts"]["nextTab"], "Ctrl+Alt+KeyN", "drawn over the set's");
        // Kept across launches (the platform keeps what clean_settings gives) and reset: an empty one kept.
        assert_eq!(clean_settings(&ui), ui);
        let reset = update_settings(&ui, &obj(json!({ "appKeys": {} })));
        assert_eq!(reset["appKeys"], json!({}), "Reset shortcuts on Windows: all back to their defaults");
    }

    #[test]
    fn shortcuts_of_a_bad_shape_are_dropped() {
        let many: Map<String, Value> = (0..51).map(|i| (format!("k{i:02}"), json!("Meta+KeyA"))).collect();
        let raw = obj(json!({
            "shortcuts": { "nextTab": 3 },
            "appKeys": ["Meta+KeyD"],
            "nested": { "a": "b" },
        }));
        let kept = clean_settings(&raw);
        assert!(kept.is_empty(), "a value not a string, a list, any other object: dropped ({kept:?})");
        for bad in [
            json!({ "nextTab": "x".repeat(201) }),
            json!({ "k".repeat(61): "Meta+KeyA" }),
            json!({ "nextTab": { "a": 1 } }),
            Value::Object(many),
        ] {
            assert!(clean_settings(&obj(json!({ "shortcuts": bad.clone() }))).is_empty(), "{bad}");
        }
        let fifty: Map<String, Value> = (0..50).map(|i| (format!("k{i:02}"), json!("Meta+KeyA"))).collect();
        assert_eq!(
            clean_settings(&obj(json!({ "appKeys": Value::Object(fifty) })))["appKeys"].as_object().map(Map::len),
            Some(50)
        );
    }

    #[test]
    fn each_themes_settings_are_kept_within_their_limits() {
        let raw = json!({
            "arcadia": { "w": 300, "on": true, "s": "x".repeat(200), "long": "x".repeat(201), "o": {} },
            "empty": { "o": [] }, "notObj": 3, "t".repeat(61): { "a": 1 },
        });
        assert_eq!(
            Value::Object(clean_theme_settings(&raw)),
            json!({ "arcadia": { "w": 300, "on": true, "s": "x".repeat(200) } })
        );
        let up = update_theme_settings(
            &obj(json!({ "arcadia": { "w": 260, "h": 1 } })),
            "arcadia",
            &obj(json!({ "w": 300 })),
        );
        assert_eq!(Value::Object(up), json!({ "arcadia": { "w": 300, "h": 1 } }));
        let many = Value::Object((0..60).map(|i| (format!("t{i:02}"), json!({ "a": i }))).collect());
        assert_eq!(clean_theme_settings(&many).len(), 50, "at most 50 themes");
    }
}
