//! What a run brought, kept in the library's collection `imports` (`run:<ms>-<letters>`), in the same save as the things
//! themselves: a second import goes by it, and taking out. Ids and counts only.

use std::collections::{BTreeMap, HashSet};

use serde_json::{Map, Value, json};

use super::plan::{Left, LeftWhy};
use crate::browsers;
use crate::library::js;
use crate::library::state::LibState;
use crate::protocol::number;

/// A run's id begins with this, among the collection's other marks.
const RUN: &str = "run:";
const VERSION: i64 = 1;

/// The ids of what a run made, by collection.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Made {
    pub spaces: Vec<String>,
    pub folders: Vec<String>,
    pub pins: Vec<String>,
    pub favorites: Vec<String>,
    pub rules: Vec<String>,
    pub archive: Vec<String>,
}

impl Made {
    fn lists(&self) -> [(&'static str, &Vec<String>); 6] {
        [
            ("spaces", &self.spaces),
            ("folders", &self.folders),
            ("pins", &self.pins),
            ("favorites", &self.favorites),
            ("rules", &self.rules),
            ("archive", &self.archive),
        ]
    }

    pub fn is_empty(&self) -> bool {
        self.lists().iter().all(|(_, l)| l.is_empty())
    }

    pub fn counts(&self) -> Counts {
        Counts {
            spaces: self.spaces.len(),
            pins: self.pins.len(),
            folders: self.folders.len(),
            favorites: self.favorites.len(),
            rules: self.rules.len(),
            archive: self.archive.len(),
        }
    }

    /// Every id, with its collection's name before it: the same id can be a favorite's and, without room, a pin's.
    pub(crate) fn ids(&self) -> impl Iterator<Item = (&'static str, &str)> {
        self.lists().into_iter().flat_map(|(c, l)| l.iter().map(move |id| (c, id.as_str())))
    }

    /// Restored by another run: taking this one out must no longer affect them.
    pub(crate) fn release(&mut self, restored: &HashSet<(&str, &str)>) {
        self.spaces.retain(|id| !restored.contains(&("spaces", id.as_str())));
        self.folders.retain(|id| !restored.contains(&("folders", id.as_str())));
        self.pins.retain(|id| !restored.contains(&("pins", id.as_str())));
        self.favorites.retain(|id| !restored.contains(&("favorites", id.as_str())));
        self.rules.retain(|id| !restored.contains(&("rules", id.as_str())));
        self.archive.retain(|id| !restored.contains(&("archive", id.as_str())));
    }

    /// Those that are in the library now.
    pub(crate) fn still_in(&self, s: &LibState) -> Made {
        fn keep<'a>(ids: &[String], there: impl Iterator<Item = &'a str>) -> Vec<String> {
            let there: HashSet<&str> = there.collect();
            ids.iter().filter(|id| there.contains(id.as_str())).cloned().collect()
        }
        Made {
            spaces: keep(&self.spaces, s.spaces.iter().map(|x| &*x.id)),
            folders: keep(&self.folders, s.folders.iter().map(|x| &*x.id)),
            pins: keep(&self.pins, s.pins.iter().map(|x| &*x.id)),
            favorites: keep(&self.favorites, s.favorites.iter().map(|x| &*x.id)),
            rules: keep(&self.rules, s.air_traffic.iter().map(|x| &*x.id)),
            archive: keep(&self.archive, s.archive.iter().map(|x| &*x.id)),
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Counts {
    pub spaces: usize,
    pub pins: usize,
    pub folders: usize,
    pub favorites: usize,
    pub rules: usize,
    pub archive: usize,
}

impl Counts {
    pub fn to_json(self) -> Value {
        json!({ "spaces": self.spaces, "pins": self.pins, "folders": self.folders,
                "favorites": self.favorites, "rules": self.rules, "archive": self.archive })
    }

    pub fn is_empty(self) -> bool {
        self == Counts::default()
    }

    /// For the log: `spaces 4, pins 37, …`.
    pub fn line(self) -> String {
        format!(
            "spaces {}, pins {}, folders {}, favorites {}, rules {}, archive {}",
            self.spaces, self.pins, self.folders, self.favorites, self.rules, self.archive
        )
    }
}

/// Margin's own first space, untouched, that went as the first ones came: taking out puts it back when no other is left.
#[derive(Clone, Debug, PartialEq)]
pub struct Went {
    pub id: String,
    pub browser: String,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Run {
    /// Where it came from (`browsers::sources`, or [`super::FROM_FILE`]).
    pub app: String,
    /// ms since 1970.
    pub at: f64,
    pub made: Made,
    /// Chosen spaces, including those already here from a previous run. Only the ones in `made` belong to this run.
    pub chosen: Vec<String>,
    /// Other bookmarks offered after this run, including when the person changes the browser.
    pub other: usize,
    /// The browser its spaces, pins and favorites open in.
    pub opens_in: String,
    /// The profile (its folder's name) each space belongs to, by the space's id, when it came from a browser Margin shows
    /// pages with and there were several: a space gets it once Margin's copy is linked there. It counts only while the
    /// run opens in that browser.
    pub waits: BTreeMap<String, String>,
    pub left: Left,
    pub went: Option<Went>,
    /// When it was taken out.
    pub undone: Option<f64>,
}

impl Run {
    /// After Take Out only the fact that it already happened is needed. Don't keep thousands of ids for
    /// every change of choice, or let this record claim things a later run brings back.
    pub(crate) fn taken_out(&self, now: f64) -> Run {
        Run { app: self.app.clone(), at: self.at, opens_in: self.opens_in.clone(), undone: Some(now), ..Run::default() }
    }

    /// The spaces that still wait for their profile, as [`Run::waits`].
    pub fn waiting(&self) -> BTreeMap<String, String> {
        if self.opens_in == self.app { self.waits.clone() } else { BTreeMap::new() }
    }

    pub fn to_json(&self) -> Value {
        let made: Map<String, Value> = self.made.lists().iter().map(|(c, l)| ((*c).to_owned(), json!(l))).collect();
        let left: Map<String, Value> = self.left.groups().map(|(w, g)| (w.word().to_owned(), json!(g.n))).collect();
        let mut o = json!({
            "v": VERSION, "app": self.app, "at": number(self.at), "made": made, "opensIn": self.opens_in,
            "chosen": self.chosen, "other": self.other,
            "waits": self.waits, "left": left, "undone": self.undone.and_then(number),
        });
        if let (Some(w), Value::Object(o)) = (&self.went, &mut o) {
            o.insert("went".into(), json!({ "id": w.id, "browser": w.browser }));
        }
        o
    }

    /// A record as stored. None: not one (or a later Margin's: left as it is).
    pub fn from_json(v: &Value) -> Option<Run> {
        let o = v.as_object()?;
        if o.get("v").and_then(Value::as_i64) != Some(VERSION) {
            return None;
        }
        let text = |v: Option<&Value>| v.and_then(Value::as_str).unwrap_or_default().to_owned();
        let made = o.get("made").and_then(Value::as_object)?;
        let ids = |c: &str| -> Vec<String> {
            let list = made.get(c).and_then(Value::as_array).into_iter().flatten();
            list.filter_map(|id| id.as_str().map(str::to_owned)).collect()
        };
        let mut left = Left::default();
        for why in LeftWhy::ALL {
            let n = o.get("left").and_then(|l| l.get(why.word())).and_then(Value::as_u64).unwrap_or(0);
            left.count(why, usize::try_from(n).unwrap_or(usize::MAX));
        }
        let waits = o.get("waits").and_then(Value::as_object).into_iter().flatten();
        let opens_in = text(o.get("opensIn"));
        Some(Run {
            app: text(o.get("app")),
            at: js::finite(o.get("at"))?,
            chosen: o
                .get("chosen")
                .and_then(Value::as_array)
                .map_or_else(|| ids("spaces"), |l| l.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect()),
            other: o.get("other").and_then(Value::as_u64).and_then(|n| n.try_into().ok()).unwrap_or_default(),
            made: Made {
                spaces: ids("spaces"),
                folders: ids("folders"),
                pins: ids("pins"),
                favorites: ids("favorites"),
                rules: ids("rules"),
                archive: ids("archive"),
            },
            opens_in: if browsers::known(&opens_in) { opens_in } else { browsers::DEFAULT.to_owned() },
            waits: waits.filter_map(|(space, p)| Some((space.clone(), p.as_str()?.to_owned()))).collect(),
            left,
            went: o
                .get("went")
                .and_then(Value::as_object)
                .and_then(|w| Some(Went { id: w.get("id")?.as_str()?.to_owned(), browser: text(w.get("browser")) })),
            undone: js::finite(o.get("undone")),
        })
    }
}

/// A new run's id.
pub fn run_id(at: f64, letters: &str) -> String {
    format!("{RUN}{}-{letters}", js::number_string(at.max(0.0).floor()))
}

/// The runs in the library's marks, oldest first.
pub fn runs(imports: &Map<String, Value>) -> Vec<(String, Run)> {
    let mut out: Vec<(String, Run)> = imports
        .iter()
        .filter(|(id, _)| id.starts_with(RUN))
        .filter_map(|(id, v)| Some((id.clone(), Run::from_json(v)?)))
        .collect();
    out.sort_by(|a, b| a.1.at.total_cmp(&b.1.at).then_with(|| a.0.cmp(&b.0)));
    out
}

/// What was ever brought from that source and not taken out as a whole since, by collection and id: one that isn't in the
/// library any more was removed by the person.
pub(crate) fn brought(runs: &[(String, Run)], app: &str) -> HashSet<(&'static str, String)> {
    runs.iter()
        .filter(|(_, r)| r.app == app && r.undone.is_none())
        .flat_map(|(_, r)| r.made.ids().map(|(c, id)| (c, id.to_owned())))
        .collect()
}
