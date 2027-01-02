//! What can be changed of a theme, and what each change is called: the page's own table (app/shared/ui/theme-fields.ts),
//! as the build puts it into what Margin knows about itself (chat/facts.rs `FILE`: fields, colors and themes), and the
//! settings' names from the same file. The app hands it over at its start ([`set`]). The list of changes
//! (library/changes.rs) works by it; without it there is no list, and a theme's options are kept as they were before.
//!
//! The four small rules here (a value that fits, a step on, what a change is called) are the page's, held to its answers
//! by tests/fixtures/theme-fields.json.

use std::sync::Arc;

use indexmap::IndexMap;
use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Choice,
    Color,
    Steps,
    Px,
}

/// One of a field's values: what a change to it is called (`say`), or its name.
#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct FieldValue {
    pub value: String,
    pub name: String,
    #[serde(default)]
    pub say: Option<String>,
}

/// One thing of a theme that can be changed: `id` in a change (`what`), `key` in the theme's settings.
#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct Field {
    pub id: String,
    pub key: String,
    pub name: String,
    pub kind: Kind,
    #[serde(default)]
    pub values: Vec<FieldValue>,
    #[serde(default)]
    pub min: i64,
    #[serde(default)]
    pub max: i64,
    /// The theme's own: kept nowhere, so a theme's update shows.
    pub own: Value,
    #[serde(default)]
    pub up: Option<String>,
    #[serde(default)]
    pub down: Option<String>,
    #[serde(default)]
    pub say: Option<String>,
    /// What of a space's lies over it (`background`: a space with a background of its own hides the theme's).
    #[serde(default)]
    pub covered: Option<String>,
}

/// A step on a size, in px (as the page's).
const PX_STEP: i64 = 4;

impl Field {
    /// A value as it's kept, none: one this field doesn't have.
    pub fn value(&self, v: &Value, colors: &[String]) -> Option<Value> {
        match self.kind {
            Kind::Px | Kind::Steps => {
                let n = v.as_f64().filter(|n| n.is_finite())?;
                Some(Value::from(((n + 0.5).floor() as i64).clamp(self.min, self.max)))
            }
            Kind::Choice | Kind::Color => {
                let s = v.as_str()?;
                if self.values.iter().any(|x| x.value == s) {
                    return Some(v.clone());
                }
                let color = self.kind == Kind::Color && (is_hex(s) || colors.iter().any(|c| c == s));
                color.then(|| Value::String(s.to_lowercase()))
            }
        }
    }

    /// `by` steps on from `now` (none: the theme's own), held to what the field has. A color has no steps.
    pub fn step(&self, now: Option<&Value>, by: i64) -> Value {
        let from = now.unwrap_or(&self.own);
        let number = || from.as_f64().unwrap_or(0.0) as i64;
        match self.kind {
            Kind::Px => Value::from((number() + by * PX_STEP).clamp(self.min, self.max)),
            Kind::Steps => Value::from((number() + by).clamp(self.min, self.max)),
            Kind::Color => from.clone(),
            Kind::Choice => {
                let at = self.values.iter().position(|x| Some(x.value.as_str()) == from.as_str()).unwrap_or(0);
                let last = self.values.len().saturating_sub(1);
                let to = (at as i64 + by).clamp(0, last as i64) as usize;
                self.values.get(to).map_or_else(|| from.clone(), |x| Value::String(x.value.clone()))
            }
        }
    }

    /// What a change is called: by so many steps, or to a value.
    pub fn say(&self, to: Option<&Value>, by: i64) -> String {
        let way = |up: bool| {
            let said = if up { &self.up } else { &self.down };
            said.clone().unwrap_or_else(|| self.name.clone())
        };
        if by != 0 {
            return way(by > 0);
        }
        let Some(to) = to else { return self.name.clone() };
        match self.kind {
            Kind::Steps => match to.as_f64().unwrap_or(0.0) {
                0.0 => format!("{} as it came", self.name),
                n => way(n > 0.0),
            },
            Kind::Px => format!("{}: {}", self.name, plain(to)),
            Kind::Choice | Kind::Color => {
                if let Some(x) = self.values.iter().find(|x| Some(x.value.as_str()) == to.as_str()) {
                    return x.say.clone().unwrap_or_else(|| format!("{}: {}", self.name, x.name));
                }
                let color = plain(to);
                let said = if color.starts_with('#') { color.to_uppercase() } else { capital(&color) };
                self.say.clone().unwrap_or_else(|| format!("{}: {{}}", self.name)).replace("{}", &said)
            }
        }
    }

    pub fn is_own(&self, v: &Value) -> bool {
        same(v, &self.own)
    }
}

fn is_hex(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

/// The same value, a number whichever way it's written (`5`, `5.0`).
pub fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => a.as_f64() == b.as_f64(),
        _ => a == b,
    }
}

/// A value as a word: a text without its quotes.
pub fn plain(v: &Value) -> String {
    v.as_str().map_or_else(|| v.to_string(), str::to_owned)
}

/// Its first letter a capital.
pub fn capital(s: &str) -> String {
    let mut c = s.chars();
    c.next().map_or_else(String::new, |first| first.to_uppercase().chain(c).collect())
}

/// One of Margin's settings, as it's said: `key` its name in `settings`.
#[derive(Clone, Debug, PartialEq)]
pub struct Setting {
    pub key: String,
    pub name: String,
    pub values: Vec<(Value, String)>,
}

impl Setting {
    /// What a change of it is called.
    pub fn say(&self, to: Option<&Value>) -> String {
        let named = to.and_then(|to| self.values.iter().find(|(v, _)| same(v, to)));
        match (named, to) {
            (Some((_, name)), _) => format!("{}: {name}", self.name),
            (None, None) => format!("{} as it came", self.name),
            (None, Some(Value::Bool(on))) => format!("{}: {}", self.name, if *on { "On" } else { "Off" }),
            (None, Some(n @ Value::Number(_))) => format!("{}: {n}", self.name),
            _ => self.name.clone(),
        }
    }
}

/// A theme's fields, by `what`, in the page's order.
pub type Fields = IndexMap<String, Arc<Field>>;

#[derive(Clone, Debug, Default)]
pub struct Table {
    /// The names a color may have (app/shared/ui/palette.ts).
    pub colors: Vec<String>,
    /// Every field a theme can have.
    all: Fields,
    /// Each theme's own: those it has, with the values, sizes and own value that are different in it.
    themes: IndexMap<String, Fields>,
    /// The themes whose window has a toolbar of its own: always, or where a field has a value (a made one's window).
    toolbars: IndexMap<String, Option<(String, String)>>,
    settings: IndexMap<String, Setting>,
}

#[derive(Deserialize)]
struct File {
    #[serde(default, rename = "themeFields")]
    table: Option<RawTable>,
    #[serde(flatten)]
    flat: Option<RawTable>,
    #[serde(default)]
    lines: Vec<Value>,
}

#[derive(Deserialize)]
struct RawTable {
    colors: Vec<String>,
    fields: Vec<Field>,
    /// `{ <theme>: { fields: { <what>: { own, … } }, toolbar: true or { <what>: <value> } } }`
    themes: Map<String, Value>,
}

/// The file's table; none: it has none, or can't be read.
pub fn read(file: &[u8]) -> Option<Table> {
    let file: File = serde_json::from_slice(file).ok()?;
    // The build spreads fieldTable() into facts. A file with the table under its own name works too.
    let raw = file.table.or(file.flat)?;
    if raw.fields.is_empty() || raw.themes.is_empty() || raw.fields.iter().any(|f| f.min > f.max) {
        return None;
    }
    let all: Fields = raw.fields.into_iter().map(|f| (f.id.clone(), Arc::new(f))).collect();
    let (mut themes, mut toolbars) = (IndexMap::new(), IndexMap::new());
    for (id, theme) in &raw.themes {
        let mut fields = Fields::new();
        for (what, own) in theme.get("fields")?.as_object()? {
            let field = match all.get(what) {
                Some(base) => theme_field(base, own.as_object()?)?,
                // (One only this theme has: whole.)
                None => serde_json::from_value(own.clone()).ok()?,
            };
            if field.min > field.max || field.id != *what {
                return None;
            }
            fields.insert(what.clone(), Arc::new(field));
        }
        match theme.get("toolbar") {
            Some(Value::Bool(true)) => drop(toolbars.insert(id.clone(), None)),
            Some(Value::Object(o)) => {
                let (what, value) = o.iter().next()?;
                toolbars.insert(id.clone(), Some((fields.get(what)?.key.clone(), value.as_str()?.to_owned())));
            }
            _ => {}
        }
        themes.insert(id.clone(), fields);
    }
    let settings = file.lines.iter().filter_map(setting).map(|s| (s.key.clone(), s)).collect();
    Some(Table { colors: raw.colors, all, themes, toolbars, settings })
}

/// A field as one theme has it: its own value there, the values it offers, how far its size goes.
fn theme_field(base: &Field, own: &Map<String, Value>) -> Option<Field> {
    let mut f = base.clone();
    f.own = own.get("own")?.clone();
    if let Some(offered) = own.get("values").and_then(Value::as_array) {
        f.values.retain(|x| offered.iter().any(|v| v.as_str() == Some(&x.value)));
    }
    for (key, size) in [("min", &mut f.min), ("max", &mut f.max)] {
        if let Some(n) = own.get(key).and_then(Value::as_i64) {
            *size = n;
        }
    }
    Some(f)
}

/// A line of the file about a setting: its key is its place in `settings` (`path`'s first), or its id.
fn setting(line: &Value) -> Option<Setting> {
    let text = |v: Option<&Value>| v.and_then(Value::as_str).map(str::to_owned);
    if line.get("kind")?.as_str()? != "setting" {
        return None;
    }
    let key = text(line.pointer("/path/0")).or_else(|| text(line.get("id")))?;
    let values = line.get("values").and_then(Value::as_array).into_iter().flatten();
    let values = values.filter_map(|v| Some((v.get("value")?.clone(), text(v.get("name"))?))).collect();
    // (One of several in the same place: its own values aren't the whole one's.)
    let part = line.pointer("/path/1").is_some();
    Some(Setting { key, name: text(line.get("name"))?, values: if part { Vec::new() } else { values } })
}

impl Table {
    /// The fields a theme drawn with `base` has. (One that isn't in the table, an imported one: every field.)
    pub fn of(&self, base: &str) -> &Fields {
        self.themes.get(base).unwrap_or(&self.all)
    }

    pub fn field(&self, base: &str, what: &str) -> Option<&Arc<Field>> {
        self.of(base).get(what)
    }

    /// The field kept under `key` in the settings of a theme drawn with `base`.
    pub fn by_key(&self, base: &str, key: &str) -> Option<&Arc<Field>> {
        self.of(base).values().find(|f| f.key == key)
    }

    /// Where a change of `what` is kept in the theme's settings, whether or not this version knows it.
    pub fn key(&self, base: &str, what: &str) -> String {
        match self.field(base, what).or_else(|| self.all.get(what)) {
            Some(f) => f.key.clone(),
            None => {
                let parts = what.strip_prefix("only.").unwrap_or(what).split('.').map(capital);
                std::iter::once("margin".to_owned()).chain(parts).collect()
            }
        }
    }

    /// Whether the window of a theme drawn with `base`, its settings `own`, has a toolbar of its own.
    pub fn own_toolbar(&self, base: &str, own: Option<&Value>) -> bool {
        self.toolbars.get(base).is_some_and(|when| {
            when.as_ref().is_none_or(|(key, v)| own.and_then(|o| o.get(key)).and_then(Value::as_str) == Some(v))
        })
    }

    pub fn has_theme(&self, id: &str) -> bool {
        self.themes.contains_key(id)
    }

    pub fn setting(&self, key: &str) -> Option<&Setting> {
        self.settings.get(key)
    }
}

/// The app hands the file over (after chat/facts.rs `set`). False: it has no table, and what was known stays.
pub fn set(file: &[u8]) -> bool {
    let Some(table) = read(file) else { return false };
    held::put(Some(Arc::new(table)));
    true
}

/// The table now; none before the app has handed one over.
pub fn now() -> Option<Arc<Table>> {
    held::get()
}

#[cfg(not(test))]
mod held {
    use super::{Arc, Table};
    use std::sync::RwLock;
    static NOW: RwLock<Option<Arc<Table>>> = RwLock::new(None);
    pub fn put(t: Option<Arc<Table>>) {
        // (A lock whose writer failed still holds what was there.)
        *NOW.write().unwrap_or_else(|e| e.into_inner()) = t;
    }
    pub fn get() -> Option<Arc<Table>> {
        NOW.read().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

/// (Each test's own: they run beside each other, some with a table and some without.)
#[cfg(test)]
mod held {
    use super::{Arc, Table};
    use std::cell::RefCell;
    thread_local! { static NOW: RefCell<Option<Arc<Table>>> = const { RefCell::new(None) } }
    pub fn put(t: Option<Arc<Table>>) {
        NOW.with(|n| *n.borrow_mut() = t);
    }
    pub fn get() -> Option<Arc<Table>> {
        NOW.with(|n| n.borrow().clone())
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// Six themes' part of the table, and what the page's functions answer, as they made it.
    pub(crate) const FIXTURE: &[u8] = include_bytes!("../../../../../tests/fixtures/theme-fields.json");

    #[test]
    fn values_steps_and_names_are_the_pages() {
        let t = read(FIXTURE).unwrap();
        let file: Value = serde_json::from_slice(FIXTURE).unwrap();
        let cases = |kind: &str| file["cases"][kind].as_array().unwrap().clone();
        let field = |c: &Value| t.field(c[0].as_str().unwrap(), c[1].as_str().unwrap()).unwrap().clone();
        for c in cases("value") {
            let kept = field(&c).value(&c[2], &t.colors).unwrap_or(Value::Null);
            assert!(same(&kept, &c[3]), "{c}: {kept}");
        }
        for c in cases("step") {
            let to = field(&c).step(Some(&c[2]).filter(|v| !v.is_null()), c[3].as_i64().unwrap());
            assert!(same(&to, &c[4]), "{c}: {to}");
        }
        for c in cases("say") {
            let said = field(&c).say(c[2].get("to"), c[2].get("by").and_then(Value::as_i64).unwrap_or(0));
            assert_eq!(said, c[3], "{c}");
        }
        assert!(cases("value").len() > 200 && cases("step").len() > 200 && cases("say").len() > 200);
    }

    #[test]
    fn a_themes_own_values_and_the_keys_they_are_kept_under() {
        let t = read(FIXTURE).unwrap();
        assert_eq!(t.field("arcadia", "gap").unwrap().own, 8);
        assert_eq!(t.field("arcadia", "font").unwrap().values.len(), 4, "the letters Arcadia offers");
        assert!(t.field("luna", "ground").is_none() && t.field("luna", "only.palette").is_some());
        assert!(t.field("someones-own", "ground").is_some(), "an imported theme: what every theme can have");
        assert_eq!(t.by_key("arcadia", "marginLessRed").unwrap().id, "less.red");
        assert_eq!(t.by_key("arcadia", "marginScheme").unwrap().id, "light");
        assert!(t.by_key("arcadia", "sidebarWidth").is_none() && t.by_key("luna", "marginGround").is_none());
        assert_eq!(t.key("luna", "ground"), "marginGround", "a field this theme hasn't: where another keeps it");
        assert_eq!(t.key("arcadia", "less.gold"), "marginLessGold");
        assert_eq!(t.key("arcadia", "only.sparkle"), "marginSparkle");
        let all = t.themes.values().flat_map(|f| f.values()).chain(t.all.values());
        for f in all {
            assert_eq!(f.values.is_empty(), matches!(f.kind, Kind::Px | Kind::Steps), "{}", f.id);
            assert!(f.value(&f.own, &t.colors).is_some(), "{}: its own value is one of its values", f.id);
        }
    }

    #[test]
    fn a_settings_name_and_what_its_change_is_called() {
        let t = read(FIXTURE).unwrap();
        let say = |key: &str, to: Value| t.setting(key).unwrap().say(Some(&to));
        assert_eq!(say("sidebarSide", "right".into()), "Sidebar side: Right");
        assert_eq!(say("archiveAfter", 24.0.into()), "Archive tabs after: 24 hours");
        assert_eq!(say("archiveAfter", 5.into()), "Archive tabs after: 5");
        assert_eq!(say("newTabHint", false.into()), "Hint in a new tab: Off");
        assert_eq!(say("peek", serde_json::json!({ "size": 70 })), "Preview size");
        assert_eq!(t.setting("sidebarSide").unwrap().say(None), "Sidebar side as it came");
        assert!(t.setting("archive").is_none(), "a thing isn't a setting");
    }

    #[test]
    fn the_fields_beside_the_lines_in_the_builds_file() {
        let mut file: Value = serde_json::from_slice(FIXTURE).unwrap();
        let table = file.as_object_mut().unwrap().shift_remove("themeFields").unwrap();
        file.as_object_mut().unwrap().extend(table.as_object().unwrap().clone());
        let t = read(file.to_string().as_bytes()).unwrap();
        assert_eq!(t.field("arcadia", "gap").unwrap().own, 8);
        assert_eq!(t.setting("sidebarSide").unwrap().name, "Sidebar side");
        file["themes"]["arcadia"]["fields"]["gap"]["min"] = 100.into();
        assert!(read(file.to_string().as_bytes()).is_none(), "an empty range can't take steps");
    }

    #[test]
    fn a_file_without_the_table_or_a_broken_one_changes_nothing() {
        assert!(now().is_none());
        assert!(set(FIXTURE) && now().is_some());
        let broken =
            [&b""[..], b"{", br#"{"v":1,"lines":[]}"#, br#"{"themeFields":{"colors":[],"fields":[{}],"themes":{}}}"#];
        for bad in broken {
            assert!(!set(bad));
        }
        assert!(now().unwrap().has_theme("luna"));
    }
}
