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

/// Themes with settings of their own kept at most (31 built in, and as many made and imported as anyone has), and the
/// entries of one of [`STRING_MAPS`] (`sidebarSides` has one a theme).
pub const THEMES_MAX: usize = 200;
/// Settings kept of one theme at most.
pub const THEME_KEYS_MAX: usize = 80;

/// A change of Margin's Settings (`updateSettings`'s patch) over what was changed before: its keys, `themes` never
/// (each theme's are `update_theme_settings`'). Kept: `clean_settings`'; a map with one entry too many is refused, the
/// one before it stays.
pub fn update_settings(ui: &Object, patch: &Object) -> Object {
    let mut out = ui.clone();
    for (k, v) in patch {
        let full = STRING_MAPS.contains(&k.as_str()) && v.as_object().is_some_and(|m| m.len() > THEMES_MAX);
        if k != "themes" && !full {
            out.insert(k.clone(), v.clone());
        }
    }
    clean_settings(&out)
}

/// A change of a theme's own settings (`updateThemeSettings`) over what was changed before. Kept: `theme_values`'. Only
/// that theme's are touched: past [`THEMES_MAX`] a new one is refused, never another's dropped for it.
pub fn update_theme_settings(ui_themes: &Map<String, Value>, theme: &str, patch: &Object) -> Map<String, Value> {
    let mut out = ui_themes.clone();
    let mut own = match out.remove(theme) {
        Some(Value::Object(o)) => o,
        _ if out.len() >= THEMES_MAX || chars(theme) > 60 => return ui_themes.clone(),
        _ => Map::new(),
    };
    for (k, v) in patch {
        if drawing_key(k) {
            continue; // Only Ask's checked row can write a drawing.
        }
        // (A new one past the limit: refused, as a theme is. A null only takes one away.)
        if own.contains_key(k) || own.len() < THEME_KEYS_MAX && theme_value(k, v) {
            own.insert(k.clone(), v.clone());
        }
    }
    let own = theme_values(&own);
    if !own.is_empty() {
        out.insert(theme.to_string(), Value::Object(own));
    }
    out
}

fn chars(s: &str) -> usize {
    s.chars().count()
}

/// Settings whose value is an object of strings: Settings' keyboard shortcuts (app/shared/ui/settings-form.ts), each a
/// field's id → its combination ('' turned off); each theme's own sidebar side (`sidebarSides`, a theme's id →
/// 'left' or 'right': app/shared/ui/sidebar-side.ts).
const STRING_MAPS: [&str; 3] = ["shortcuts", "appKeys", "sidebarSides"];

/// One of [`STRING_MAPS`]' values as it's kept: at most [`THEMES_MAX`] entries, keys up to 60 characters, strings up to
/// 200; None: not that shape (dropped whole).
fn string_map(v: &Value) -> Option<Value> {
    let Value::Object(map) = v else { return None };
    let ok = map.len() <= THEMES_MAX
        && map.iter().all(|(k, v)| chars(k) <= 60 && v.as_str().is_some_and(|s| chars(s) <= 200));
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

/// An individually switchable theme drawing. The suffix is the row's time, in milliseconds.
pub(crate) fn drawing_key(key: &str) -> bool {
    key.strip_prefix("marginDrawing").is_some_and(|n| n.len() == 13 && n.bytes().all(|c| c.is_ascii_digit()))
}

/// A drawing has its own byte limit. Other theme settings still take at most 200 characters.
pub(crate) fn theme_value(key: &str, value: &Value) -> bool {
    if drawing_key(key) {
        return value.as_str().is_some_and(|s| s.len() <= 64 * 1024);
    }
    chars(key) <= 60
        && match value {
            Value::Number(_) | Value::Bool(_) => true,
            Value::String(s) => chars(s) <= 200,
            _ => false,
        }
}

/// One theme's own settings as they're kept ([`theme_value`]): at most [`THEME_KEYS_MAX`], by key.
fn theme_values(raw: &Map<String, Value>) -> Map<String, Value> {
    let mut keys: Vec<&String> = raw.iter().filter(|(k, v)| theme_value(k, v)).map(|(k, _)| k).collect();
    keys.sort();
    keys.into_iter().take(THEME_KEYS_MAX).map(|k| (k.clone(), raw[k].clone())).collect()
}

/// Each theme's own settings changed in Margin's window as they're kept, read whole (a file's, a seed's): at most
/// [`THEMES_MAX`] themes (by id, ids up to 60 characters), each [`theme_values`]'. A theme left with none is dropped.
pub fn clean_theme_settings(raw: &Value) -> Map<String, Value> {
    let Value::Object(raw) = raw else { return Map::new() };
    let mut ids: Vec<&String> = raw.keys().filter(|id| chars(id) <= 60).collect();
    ids.sort();
    let kept = ids.into_iter().filter_map(|id| {
        let own = theme_values(raw[id].as_object()?);
        (!own.is_empty()).then(|| (id.clone(), Value::Object(own)))
    });
    kept.take(THEMES_MAX).collect()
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
        // Each theme's own sidebar side: an object of strings, kept as the shortcuts are; any other shape dropped.
        let sides = clean_settings(&obj(json!({ "sidebarSides": { "arcadia": "right", "pixel": "left" } })));
        assert_eq!(Value::Object(sides), json!({ "sidebarSides": { "arcadia": "right", "pixel": "left" } }));
        assert!(clean_settings(&obj(json!({ "sidebarSides": { "arcadia": 1 } }))).is_empty(), "not strings: dropped");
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
        let keys =
            |n: usize| -> Map<String, Value> { (0..n).map(|i| (format!("k{i:03}"), json!("Meta+KeyA"))).collect() };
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
            Value::Object(keys(201)),
        ] {
            assert!(clean_settings(&obj(json!({ "shortcuts": bad.clone() }))).is_empty(), "{bad}");
        }
        assert_eq!(
            clean_settings(&obj(json!({ "appKeys": Value::Object(keys(200)) })))["appKeys"].as_object().map(Map::len),
            Some(200)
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
        let many = Value::Object((0..210).map(|i| (format!("t{i:03}"), json!({ "a": i }))).collect());
        assert_eq!(clean_theme_settings(&many).len(), 200, "at most 200 themes");
    }

    #[test]
    fn a_theme_a_setting_and_a_side_too_many_are_refused_and_none_is_dropped_for_them() {
        let themes =
            |n: usize| -> Map<String, Value> { (0..n).map(|i| (format!("t{i:03}"), json!({ "a": i }))).collect() };
        let w = obj(json!({ "w": 1 }));
        // The 51st theme with a setting of its own: the last by name kept its own (it lost them).
        let up = update_theme_settings(&themes(50), "arcadia", &w);
        assert_eq!((up.len(), &up["t049"], &up["arcadia"]), (51, &json!({ "a": 49 }), &json!({ "w": 1 })));
        // Full: a new one refused, one that's there changed, one taken back makes room.
        let full = themes(200);
        assert_eq!(update_theme_settings(&full, "arcadia", &w), full);
        assert_eq!(update_theme_settings(&full, "t199", &w)["t199"], json!({ "a": 199, "w": 1 }));
        let less = update_theme_settings(&full, "t000", &obj(json!({ "a": null })));
        assert_eq!(less.len(), 199);
        assert_eq!(update_theme_settings(&less, "arcadia", &w).len(), 200);
        // More than that kept already (a newer Margin's): a change of one leaves the others.
        assert_eq!(update_theme_settings(&themes(230), "t001", &w).len(), 230);
        // A theme's own settings the same way.
        let own: Map<String, Value> = (0..THEME_KEYS_MAX).map(|i| (format!("k{i:03}"), json!(i))).collect();
        let all = obj(json!({ "arcadia": own }));
        assert_eq!(update_theme_settings(&all, "arcadia", &obj(json!({ "a": 1 }))), all, "refused, k079 stays");
        assert_eq!(update_theme_settings(&all, "arcadia", &obj(json!({ "k001": 9 })))["arcadia"]["k001"], 9);
        // Each theme's own sidebar side: 200, and the one after them leaves the map as it was (it was dropped whole).
        let sides =
            |n: usize| -> Value { Value::Object((0..n).map(|i| (format!("t{i:03}"), json!("left"))).collect()) };
        let at = |n: usize| obj(json!({ "sidebarSides": sides(n) }));
        assert_eq!(update_settings(&at(50), &at(51)), at(51));
        assert_eq!(update_settings(&at(200), &at(201)), at(200));
    }
}
